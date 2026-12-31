import { Facet, StateEffect, StateField, Transaction, type EditorState, type Extension, type Range, type Text } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { isolateHistory } from "@codemirror/commands";
import type { Tree } from "@lezer/common";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { isEscaped, markdownStructuralTree, parseMarkdown, type CachedMetadata, type SourceRange } from "./markdown";
import { mountMath } from "./math";
import { MAX_MATH_PER_VIEW, scanMath } from "./math-syntax";
import { openMarkdownLink, openTagSearch, ReadingView } from "./reading";
import { reportError } from "./dom";
import type { MarkdownView, WorkspaceLeaf } from "./workspace";
import { BaseEmbed } from "./base-embed";
import { baseCodeBlocks, type BaseCodeBlock } from "./base-code-blocks";
import { newEmbedScope, type EmbedScope } from "./note-embed";
import { captureReadingCallouts, MAX_READING_CALLOUTS, readingCalloutCurrent, readingCalloutExpanded, ReadingCalloutMotion, type ReadingCalloutFold } from "./reading-callout-folding";
import { calloutSources } from "./callout-source";
import { LiveCalloutFoldState } from "./live-callout-fold-state";
import { foldStatePort } from "./fold-state-storage";
import { editorSearchHighlightedRanges } from "./editor-search";
import { codeBlockCopySource, mountCodeBlockControl } from "./code-block-controls";
import { liveCodeBlockEditing, liveCodeBlockPlan, type LiveCodeBlockPlan } from "./live-code-blocks";
import { Notice } from "./ui";
import { editorOption } from "./editor-options";
import { tableRenderSource, tableSources, type TablePlan } from "./table-source";
import { captureTableOwner, RenderedTableAuthoring, tableAuthoringExtension, tableFocusEffect, tableFocusState, tableTransaction, type TableFocus } from "./table-authoring";

export interface LivePreviewContext {
  readonly leaf: WorkspaceLeaf;
  readonly path: string;
  readonly root: string;
  readonly isCurrent: () => boolean;
  readonly isFocused?: () => boolean;
}

const metadata = new WeakMap<Text, CachedMetadata>();
const markdownTrees = new WeakMap<Text, Tree>();
const inlineStyles: Readonly<Record<string, string>> = { StrongEmphasis: "cm-live-strong", Emphasis: "cm-live-emphasis", Strikethrough: "cm-live-strike" };
// CodeMirror can replace equivalent widget instances while retaining their DOM.
const widgetCleanups = new WeakMap<HTMLElement, () => void>();
const embedScopes = new WeakMap<LivePreviewContext, EmbedScope>();
const calloutUpdates = new WeakMap<HTMLElement, (next: CalloutWidget, view: EditorView) => boolean>();
const calloutInstances = new WeakMap<HTMLElement, () => CalloutWidget>();
const calloutRoots = new WeakMap<HTMLElement, HTMLElement>();
const calloutSelections = new WeakMap<HTMLElement, (target: Element) => { anchor: number; head?: number } | null>();
const calloutIntents = new WeakMap<LivePreviewContext, LiveCalloutFoldState>();
const tableWidgetDoms = new WeakMap<EditorView, Set<HTMLElement>>();
const tableWidgetRetirements = new WeakMap<HTMLElement, object>();
const tableMetadataOwners = new WeakMap<HTMLElement, (focus?: TableFocus) => CalloutWidget | null>();
const metadataContext = Facet.define<LivePreviewContext, LivePreviewContext | null>({ combine: values => values.length === 1 ? values[0] : null });
const presentationChanged = StateEffect.define<LivePreviewContext>();
const metadataRefresh = StateEffect.define<{ context: LivePreviewContext; retained: ReadonlyMap<number, WeakRef<HTMLElement>> }>();
const metadataState = StateField.define<{ revision: number; retained: ReadonlyMap<number, WeakRef<HTMLElement>> }>({
  create: () => ({ revision: 0, retained: new Map() }),
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(metadataRefresh) && effect.value.context === transaction.state.facet(metadataContext)) { return { revision: value.revision + 1, retained: effect.value.retained }; }
    }
    return transaction.reconfigured && value.retained.size ? { revision: value.revision, retained: new Map() } : value;
  },
});

/** Recalculate display-only YAML ranges while preserving widget context/revision and history. */
export function refreshLivePreviewPreferences(view: EditorView): boolean {
  const context = view.state.facet(metadataContext);
  if (!context || !context.isCurrent()) { return false; }
  view.dispatch({ effects: presentationChanged.of(context), annotations: Transaction.addToHistory.of(false) });
  return true;
}

/** Refresh only the currently mounted LP presentation; generic configuration still retires its widgets. */
export function refreshLivePreviewMetadata(view: EditorView): boolean {
  const context = view.state.facet(metadataContext), state = view.state;
  if (!context || !state.field(metadataState, false) || !context.isCurrent()) { return false; }
  const owner = context.leaf.view as MarkdownView;
  if (owner?.file?.path !== context.path || context.leaf.app.vault.rootPath !== context.root
    || !captureTableOwner(view, context.leaf, () => ({ doc: state.doc, source: state.sliceDoc() }))()) { return false; }
  const retained = new Map<number, WeakRef<HTMLElement>>();
  for (const dom of tableWidgetDoms.get(view) ?? []) {
    const content = dom.firstElementChild as HTMLElement | null, widget = content && tableMetadataOwners.get(content)?.();
    if (content && widget?.canRetainMetadata(state, context, widget.from, widget.to)) { retained.set(widget.from, new WeakRef(content)); }
  }
  const effects: StateEffect<unknown>[] = [metadataRefresh.of({ context, retained })], focus = state.field(tableFocusState, false);
  if (focus && ![...retained.values()].some(reference => { const content = reference.deref(); return content && tableMetadataOwners.get(content)?.(focus); })) {
    effects.push(tableFocusEffect.of({ ...focus, editing: false }));
  }
  view.dispatch({ effects, annotations: Transaction.addToHistory.of(false) });
  return true;
}

function destroyWidget(dom: HTMLElement): void {
  const cleanup = widgetCleanups.get(dom);
  widgetCleanups.delete(dom);
  cleanup?.();
}

function cacheFor(state: EditorState): CachedMetadata {
  let cache = metadata.get(state.doc);
  if (!cache) {
    cache = parseMarkdown(state.doc.toString());
    metadata.set(state.doc, cache);
  }
  return cache;
}

export function markdownTagDecorations(state: EditorState): DecorationSet {
  const text = state.doc.toString();
  const ranges: Range<Decoration>[] = [];
  for (const { tag, position } of cacheFor(state).tags) {
    const from = position.start.offset, to = position.end.offset;
    // Native editor tags require whitespace; Reading also tokenizes nested inline labels.
    if (from > 0 && !/\s/u.test(text[from - 1])) { continue; }
    const attributes = { "data-markdown-tag": tag, spellcheck: "false" };
    const tagClass = "cm-tag-" + tag.slice(1).replace(/[^\w-]/g, "");
    ranges.push(Decoration.mark({
      class: "cm-formatting cm-formatting-hashtag cm-hashtag cm-hashtag-begin cm-meta " + tagClass, attributes,
    }).range(from, from + 1));
    ranges.push(Decoration.mark({ class: "cm-hashtag cm-hashtag-end cm-meta " + tagClass, attributes }).range(from + 1, to));
  }
  return Decoration.set(ranges, true);
}

/** Share the existing document metadata for source headings and tag chips in both editing modes. */
export function markdownSourceDecorations(state: EditorState): DecorationSet {
  const cache = cacheFor(state), headings = cache.headings.map(heading => Decoration.line({
    class: "HyperMD-header HyperMD-header-" + heading.level,
  }).range(state.doc.line(heading.position.start.line + 1).from));
  if (cache.frontmatterPosition) {
    const end = cache.frontmatterPosition.end.offset;
    for (let number = 1; number <= state.doc.lines && state.doc.line(number).from < end; number++) {
      headings.push(Decoration.line({ class: "cm-hmd-frontmatter" }).range(state.doc.line(number).from));
    }
  }
  const codeLines = new Set<number>();
  const containers: SourceRange[] = [];
  for (const section of cache.sections.filter(section => ["blockquote", "bulletlist", "orderedlist"].includes(section.type))
    .sort((left, right) => left.position.start.offset - right.position.start.offset)) {
    const previous = containers.at(-1), from = section.position.start.offset, to = section.position.end.offset;
    if (previous && previous.to >= from) { previous.to = Math.max(previous.to, to); }
    else { containers.push({ from, to }); }
  }
  for (const section of cache.sections) {
    if (section.type !== "code") { continue; }
    const first = section.position.start.line + 1, last = section.position.end.line + 1;
    // Container markers retain their original inset instead of acquiring a second code inset.
    let low = 0, high = containers.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (containers[middle].from <= section.position.start.offset) { low = middle + 1; } else { high = middle; }
    }
    const nested = low > 0 && containers[low - 1].to >= section.position.end.offset;
    for (let number = first; number <= last; number++) {
      if (codeLines.has(number)) { continue; }
      codeLines.add(number);
      const classes = ["HyperMD-codeblock"];
      if (number === first) { classes.push("HyperMD-codeblock-begin"); }
      if (number === last) { classes.push("HyperMD-codeblock-end"); }
      if (nested) { classes.push("HyperMD-codeblock-container"); }
      headings.push(Decoration.line({ class: classes.join(" ") }).range(state.doc.line(number).from));
    }
  }
  return markdownTagDecorations(state).update({ add: headings, sort: true });
}

export function markdownTags(owner: MarkdownView): Extension {
  const field = StateField.define<DecorationSet>({
    create: markdownSourceDecorations,
    update: (value, transaction) => transaction.docChanged ? markdownSourceDecorations(transaction.state) : value,
    provide: field => EditorView.decorations.from(field),
  });
  const follow = (event: MouseEvent): boolean => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-markdown-tag]") : null;
    if (!target || event.button > 1 || !(owner.getEditingMode() === "live-preview" || event.ctrlKey || event.metaKey || event.button === 1)) { return false; }
    const tag = target.dataset.markdownTag;
    if (!tag) { return false; }
    event.preventDefault();
    openTagSearch(owner.leaf.app, tag).catch(reportError);
    return true;
  };
  return [field, EditorView.domEventHandlers({
    mousedown(event) {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-markdown-tag]") : null;
      if (!target || event.button > 1 || !(owner.getEditingMode() === "live-preview" || event.ctrlKey || event.metaKey || event.button === 1)) { return false; }
      // Keep CodeMirror from moving the caret/reflowing hidden source between
      // pointer down and the tag's click, especially after restoring a note.
      event.preventDefault();
      return true;
    },
    click: follow, auxclick: follow,
  })];
}

class BulletWidget extends WidgetType {
  toDOM(): HTMLElement {
    const bullet = document.createElement("span");
    bullet.className = "cm-live-bullet";
    bullet.textContent = "\u2022";
    bullet.setAttribute("aria-hidden", "true");
    return bullet;
  }
  override eq(other: BulletWidget): boolean { return other instanceof BulletWidget; }
}

function setTaskChecked(view: EditorView, from: number, checked: boolean): boolean {
  const marker = view.state.sliceDoc(from, from + 3);
  if (!/^\[[ xX]\]$/.test(marker)) {
    reportError(new Error("The task changed before its checkbox could be applied. No text was replaced."));
    return false;
  }
  const changes = { from: from + 1, to: from + 2, insert: checked ? "x" : " " };
  const expected = view.state.changes(changes).apply(view.state.doc);
  view.dispatch({
    changes,
    annotations: [Transaction.userEvent.of("input"), isolateHistory.of("full")],
  });
  if (!view.state.doc.eq(expected)) { return false; }
  view.focus();
  return true;
}

class TaskWidget extends WidgetType {
  constructor(readonly checked: boolean, private readonly context: LivePreviewContext) { super(); }
  override eq(other: TaskWidget): boolean { return this.checked === other.checked && this.context === other.context; }
  toDOM(view: EditorView): HTMLElement {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.className = "cm-live-task";
    input.checked = this.checked;
    input.setAttribute("aria-label", this.checked ? "Mark task incomplete" : "Complete task");
    const events = new AbortController();
    widgetCleanups.set(input, () => events.abort());
    input.addEventListener("mousedown", event => event.preventDefault(), { signal: events.signal });
    input.addEventListener("change", () => {
      if (!this.context.isCurrent() || !view.state.facet(EditorView.editable)) {
        input.checked = this.checked;
        return;
      }
      const from = view.posAtDOM(input);
      if (!setTaskChecked(view, from, input.checked)) { input.checked = this.checked; }
    }, { signal: events.signal });
    return input;
  }
  override destroy(dom: HTMLElement): void { destroyWidget(dom); }
}

class MarkdownWidget extends WidgetType {
  constructor(readonly source: string, readonly from: number, readonly to: number, readonly block: boolean, protected readonly context: LivePreviewContext, private readonly metadataRevision = 0) { super(); }
  override eq(other: MarkdownWidget): boolean {
    return this.source === other.source && this.from === other.from && this.to === other.to && this.block === other.block && this.context === other.context && this.metadataRevision === other.metadataRevision;
  }
  toDOM(view: EditorView): HTMLElement {
    const container: HTMLElement = document.createElement(this.tagName);
    container.className = this.block ? "cm-live-widget cm-live-block" : "cm-live-widget cm-live-embed";
    container.dataset.livePreviewWidget = this.block ? "block" : "embed";
    const content: HTMLElement = document.createElement(this.tagName);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "cm-live-edit";
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", "Edit previewed Markdown");
    const events = new AbortController();
    const reveal = (selection = { anchor: this.from } as { anchor: number; head?: number }): void => {
      if (!this.context.isCurrent() || !view.state.facet(EditorView.editable)) { return; }
      if (view.state.doc.sliceString(this.from, this.to) !== this.source) {
        reportError(new Error("This preview no longer matches its source. No selection was changed."));
        return;
      }
      if (selection.anchor < this.from || selection.anchor > this.to || (selection.head ?? selection.anchor) < this.from || (selection.head ?? selection.anchor) > this.to) { return; }
      view.dispatch({ selection, effects: [tableFocusEffect.of(null), EditorView.scrollIntoView(selection.anchor, { y: "nearest" })] });
      view.focus();
    };
    const release = this.populate(content, view, reveal);
    widgetCleanups.set(container, () => { events.abort(); release(); });
    edit.addEventListener("mousedown", event => event.preventDefault(), { signal: events.signal });
    edit.addEventListener("click", () => reveal(), { signal: events.signal });
    content.addEventListener("mousedown", event => {
      if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest("a,input,button,summary,.callout-title,.table-wrapper,audio,video,.bases-embed")) { return; }
      const selection = this.sourceSelection(content, event.target);
      if (!selection) { return; }
      event.preventDefault();
      event.stopPropagation();
      reveal(selection);
    }, { signal: events.signal });
    if (this.tagName === "span" || !this.showEditButton) { container.append(content); } else { container.append(content, edit); }
    return container;
  }
  protected get tagName(): "div" | "span" { return "div"; }
  protected get showEditButton(): boolean { return true; }
  protected sourceSelection(_content: HTMLElement, _target: Element): { anchor: number; head?: number } | null { return { anchor: this.from }; }
  protected createReading(content: HTMLElement): ReadingView {
    const reading = new ReadingView(this.context.leaf, content, true);
    reading.embedScope = embedScopes.get(this.context)!; reading.shareEmbedBudget = true;
    return reading;
  }
  protected renderReading(content: HTMLElement): ReadingView {
    const reading = this.createReading(content);
    reading.render(this.source, this.context.path);
    return reading;
  }
  protected populate(content: HTMLElement, _view?: EditorView, _reveal?: () => void): () => void {
    const reading = this.renderReading(content);
    return () => { reading.clear().catch(reportError); };
  }
  override destroy(dom: HTMLElement): void { destroyWidget(dom); }
}

interface PreviewPathEntry {
  node: HTMLElement;
  parent: HTMLElement;
  line: string | undefined;
  siblings: Map<Element, number>;
}

/** Capture original renderer identities before community processors run. */
function previewPath(node: HTMLElement, root: HTMLElement, snapshots: WeakMap<HTMLElement, Map<Element, number>>): PreviewPathEntry[] | null {
  const path: PreviewPathEntry[] = [];
  for (let current = node; current !== root;) {
    const parent = current.parentElement;
    if (!parent) { return null; }
    let siblings = snapshots.get(parent);
    if (!siblings) { siblings = new Map([...parent.children].map((child, index) => [child, index])); snapshots.set(parent, siblings); }
    path.push({ node: current, parent, line: current.dataset.sourceLine, siblings });
    current = parent;
  }
  return path;
}

function previewPathCurrent(path: readonly PreviewPathEntry[], document: Document, checkedParents = new Set<HTMLElement>()): boolean {
  return path.every(({ node, parent, line, siblings }) => {
    if (node.ownerDocument !== document || node.parentElement !== parent || node.dataset.sourceLine !== line) { return false; }
    if (checkedParents.has(parent)) { return true; }
    checkedParents.add(parent);
    let previous = -1;
    for (const child of parent.children) {
      const index = siblings.get(child);
      if (index === undefined) { continue; }
      if (index <= previous) { return false; }
      previous = index;
    }
    return true;
  });
}

interface PreviewTask { from: number; line: number; checked: boolean }
interface PreviewRelease { (): void; refresh?: () => void }

class CalloutWidget extends MarkdownWidget {
  constructor(source: string, from: number, to: number, context: LivePreviewContext, private readonly document: Text,
    private readonly sourceEditable: boolean, private readonly taskMarkers: readonly PreviewTask[], metadataRevision = 0) { super(source, from, to, true, context, metadataRevision); }
  canRetainMetadata(state: EditorState, context: LivePreviewContext, from: number, to: number): boolean {
    return this.context === context && this.document === state.doc && this.from === from && this.to === to && this.source === state.doc.sliceString(from, to)
      && this.sourceEditable && state.facet(EditorView.editable) && !state.readOnly;
  }
  override eq(other: WidgetType): boolean {
    return other instanceof CalloutWidget && super.eq(other) && this.document === other.document && this.sourceEditable === other.sourceEditable
      && this.taskMarkers.length === other.taskMarkers.length && this.taskMarkers.every((marker, index) => {
        const next = other.taskMarkers[index]; return marker.from === next.from && marker.line === next.line && marker.checked === next.checked;
      });
  }
  override toDOM(view: EditorView): HTMLElement {
    // CM's bounded tile cache may choose toDOM rather than updateDOM. Only a
    // same owned snapshot or staged, checked cell transaction can reclaim DOM.
    for (const dom of tableWidgetDoms.get(view) ?? []) {
      const content = dom.firstElementChild as HTMLElement | null;
      if (content && calloutUpdates.get(content)?.(this, view)) {
        // CM destroys the dropped old tile after creating its replacement,
        // even if both tiles refer to this exact widget instance and DOM.
        const turn = {}; tableWidgetRetirements.set(content, turn);
        queueMicrotask(() => { if (tableWidgetRetirements.get(content) === turn) { tableWidgetRetirements.delete(content); } });
        return dom;
      }
    }
    const container = super.toDOM(view);
    container.classList.add("cm-live-callout");
    const content = container.firstElementChild as HTMLElement;
    calloutRoots.set(content, container);
    if (tableSources(this.source).length) {
      let roots = tableWidgetDoms.get(view); if (!roots) { tableWidgetDoms.set(view, roots = new Set()); } roots.add(container);
    }
    return container;
  }
  override updateDOM(dom: HTMLElement, view: EditorView): boolean {
    const content = dom.firstElementChild;
    return Boolean(content && calloutUpdates.get(content as HTMLElement)?.(this, view));
  }
  override destroy(dom: HTMLElement): void {
    const content = dom.firstElementChild as HTMLElement | null, current = content && calloutInstances.get(content)?.();
    // A cache-miss creates a new tile with the retained DOM, then destroys its
    // old tile. That retired widget cannot tear down the new widget's owner.
    if (content && tableWidgetRetirements.has(content)) { tableWidgetRetirements.delete(content); return; }
    if (current && !this.eq(current)) { return; }
    super.destroy(dom);
  }
  protected override sourceSelection(content: HTMLElement, target: Element): { anchor: number; head?: number } | null {
    return calloutSelections.get(content)?.(target) ?? null;
  }
  protected override populate(content: HTMLElement, view: EditorView): () => void {
    const reading = this.createReading(content), render = reading.render.bind(reading);
    const leaf = this.context.leaf, owner = leaf.view as MarkdownView, file = owner?.file, session = owner?.session;
    const vault = leaf.app.vault;
    let widget: CalloutWidget = this, original = view.state.sliceDoc();
    let closed = false; let release: PreviewRelease = (): void => {};
    const tables: RenderedTableAuthoring[] = [];
    let staged: { plan: TablePlan; transaction: ReturnType<typeof tableTransaction> } | null = null;
    calloutInstances.set(content, () => widget);
    const owns = (): boolean => !closed && view.state.doc === widget.document && view.state.doc.sliceString(widget.from, widget.to) === widget.source
      && leaf.view === owner && owner?.editor?.cm === view && Boolean(file && session) && owner.file === file && file!.path === widget.context.path
      && owner.session === session && leaf.app.vault.rootPath === widget.context.root && session!.originRoot === widget.context.root
      && leaf.app.vault.getFileByPath(widget.context.path) === file && owner.editor.getValue() === original;
    // CM builds widget DOM before its update listener synchronizes the shared
    // session. That one-turn text lag cannot suppress rendering or retire DOM;
    // every interaction still requires the complete source to agree.
    const synchronized = (): boolean => session?.text === original;
    const tableOwner = tableSources(this.source).length ? captureTableOwner(view, leaf, () => ({ doc: widget.document, source: original })) : (): boolean => false;
    const tableCurrent = (): boolean => owns() && synchronized() && tableOwner() && widget.context.isCurrent();
    const tableWritable = (): boolean => tableCurrent() && !leaf.app.vault.readOnly && !view.state.readOnly && view.state.facet(EditorView.editable)
      && !view.composing && !view.compositionStarted;
    const metadataEvents = new AbortController(), metadataDocument = view.dom.ownerDocument, metadataWindow = metadataDocument.defaultView!;
    let metadataPending = false, awaitingClick = false, pointerHeld = false, ownedPointer = false, metadataTimer: number | undefined;
    const heldKeys = new Set<string>();
    const scheduleMetadata = (): void => {
      if (metadataTimer !== undefined || !metadataPending || awaitingClick || pointerHeld || heldKeys.size || closed || tables.some(table => table.hasActiveInteraction)) { return; }
      metadataTimer = metadataWindow.setTimeout(() => {
        metadataTimer = undefined;
        if (closed || !metadataPending || awaitingClick || pointerHeld || heldKeys.size || tables.some(table => table.hasActiveInteraction) || !tableCurrent()) { return; }
        metadataPending = false; refreshLivePreviewMetadata(view);
      }, 0);
    };
    if (tableSources(this.source).length) {
      metadataDocument.addEventListener("pointerdown", event => {
        awaitingClick = true; pointerHeld = true;
        const target = event.target;
        ownedPointer = Boolean(target && "nodeType" in target && content.contains(target as Node));
      }, { capture: true, signal: metadataEvents.signal });
      metadataDocument.addEventListener("pointerup", () => { pointerHeld = false; scheduleMetadata(); }, { capture: true, signal: metadataEvents.signal });
      for (const type of ["click", "auxclick", "contextmenu", "pointercancel", "dragend"]) { metadataDocument.addEventListener(type, () => { awaitingClick = false; ownedPointer = false; if (type === "pointercancel" || type === "dragend") { pointerHeld = false; } scheduleMetadata(); }, { capture: true, signal: metadataEvents.signal }); }
      const physicalKey = (event: KeyboardEvent): string => event.code || event.key.toLowerCase();
      metadataDocument.addEventListener("keydown", event => { heldKeys.add(physicalKey(event)); }, { capture: true, signal: metadataEvents.signal });
      metadataDocument.addEventListener("keyup", event => { heldKeys.delete(physicalKey(event)); scheduleMetadata(); }, { capture: true, signal: metadataEvents.signal });
      metadataWindow.addEventListener("blur", () => { awaitingClick = false; pointerHeld = false; ownedPointer = false; heldKeys.clear(); scheduleMetadata(); }, { signal: metadataEvents.signal });
      tableMetadataOwners.set(content, focus => {
        if (!tableWritable() || !content.isConnected || !view.dom.contains(content) || !tables.length || tables.some(table => table.isDisposed)) { return null; }
        if (focus) { return tables.some(table => table.ownsEditingFocus(focus)) ? widget : null; }
        // The first acknowledgement can arrive after right-mousedown blurs a
        // child, before its contextmenu. It still owns that exact pointer target.
        if (tables.some(table => table.hasActiveInteraction) || ownedPointer && (awaitingClick || pointerHeld)) { metadataPending = true; return widget; }
        return metadataPending && (awaitingClick || pointerHeld || heldKeys.size > 0) ? widget : null;
      });
    }
    const bindTables = (section: HTMLElement): void => {
      if (!tableSources(widget.source).length) { return; }
      const offsetLine = view.state.doc.lineAt(widget.from).number - 1;
      const nodes = new Map<number, HTMLTableElement | null>(), snapshots = new WeakMap<HTMLElement, Map<Element, number>>();
      for (const node of section.querySelectorAll<HTMLTableElement>("table[data-source-line]")) {
        const value = Number(node.dataset.sourceLine);
        if (/^(?:0|[1-9]\d*)$/.test(node.dataset.sourceLine ?? "") && node.closest(".markdown-preview-view") === content) {
          nodes.set(value, nodes.has(value) ? null : node);
        }
      }
      for (const source of tableSources(original)) {
        const node = nodes.get(source.line - offsetLine), parentPath = node?.parentElement && previewPath(node.parentElement, content, snapshots);
        if (!node || !parentPath || source.line < offsetLine) { continue; }
        const current = (): boolean => tableCurrent() && previewPathCurrent(parentPath, view.dom.ownerDocument) && section.parentElement === content;
        const controller = RenderedTableAuthoring.capture(node, source, {
          view, current, writable: () => current() && tableWritable(), onError: reportError, onEditingEnd: scheduleMetadata,
          readOnly: () => closed || leaf.app.vault !== vault || vault.rootPath !== widget.context.root || vault.readOnly
            || view.state.readOnly || !view.state.facet(EditorView.editable),
          renderCell: (host, text) => {
            // Native rerenderCell reparses a one-cell table, so leading list,
            // quote and heading syntax stays inline instead of becoming blocks.
            host.classList.add("table-cell-render");
            const cellReading = widget.createReading(host); cellReading.render(`| ${text} |\n| --- |`, widget.context.path);
            const projection = host.querySelector<HTMLTableElement>(":scope > .markdown-preview-section > table");
            if (projection) {
              projection.setAttribute("role", "presentation");
              for (const group of projection.children) { group.setAttribute("role", "presentation"); }
              for (const row of Array.from(projection.rows)) { row.setAttribute("role", "presentation"); for (const cell of Array.from(row.cells)) { cell.setAttribute("role", "presentation"); } }
            }
            const cell = projection?.rows[0]?.cells[0]; if (cell && !cell.childNodes.length) { cell.append(host.ownerDocument.createElement("br")); }
            return () => { cellReading.clear().catch(reportError); };
          },
          commit: (plan, selection, cellOnly) => {
            if (!current() || !tableWritable() || original !== plan.expected) { return false; }
            const transaction = tableTransaction(view, plan, selection);
            if (!transaction || !current() || !tableWritable()) { return false; }
            staged = cellOnly ? { plan, transaction } : null;
            try {
              view.dispatch(transaction);
              return view.state.doc === transaction.newDoc && view.state.sliceDoc() === plan.result && leaf.view === owner && owner.editor.cm === view
                && owner.file === file && owner.session === session && leaf.app.vault.rootPath === widget.context.root;
            } finally { staged = null; }
          },
        });
        if (controller) { tables.push(controller); }
      }
      reading.whenReady().then(() => { for (const table of tables) { if (!table.isDisposed) { table.refresh(); } } }).catch(reportError);
    };
    calloutUpdates.set(content, (next, nextView) => {
      const transition = staged;
      if (!transition && nextView === view && tables.length && next.eq(widget) && owns() && content.isConnected && view.dom.contains(content)) {
        const models = tableSources(original), offset = view.state.doc.lineAt(next.from).number - 1;
        if (tables.every(table => { const source = models.find(source => source.line === Number(table.table.dataset.sourceLine) + offset); return source && table.canAccept(source); })) { widget = next; return true; }
      }
      if (!transition?.transaction || nextView !== view || !tables.length || !tables.every(table => !table.isDisposed)
        || next.constructor !== widget.constructor || next.context !== widget.context || next.document !== transition.transaction.newDoc || view.state.doc !== next.document
        || view.state.sliceDoc() !== transition.plan.result || next.from !== widget.from
        || !content.isConnected || !view.dom.contains(content) || next.source !== view.state.doc.sliceString(next.from, next.to)) { return false; }
      // Only our checked cell transaction can carry original DOM into another
      // document snapshot. External edits, structural changes and Undo rebuild.
      const models = tableSources(transition.plan.result), section = content.querySelector<HTMLElement>(":scope > .markdown-preview-section");
      const updates = tables.map(table => {
        const line = Number(table.table.dataset.sourceLine) + view.state.doc.lineAt(next.from).number - 1;
        return { table, source: models.find(source => source.line === line) };
      });
      if (!section || updates.some(({ table, source }) => !source || !table.canAccept(source))) { return false; }
      const previous = widget, previousSource = original; widget = next; original = transition.plan.result;
      if (!owns() || updates.some(({ table, source }) => !table.accept(source!))) { widget = previous; original = previousSource; return false; }
      staged = null;
      release.refresh?.();
      return true;
    });
    reading.render = (source, path): void => {
      if (!owns() || source !== widget.source || path !== widget.context.path) { return; }
      const previous = content.querySelector(":scope > .markdown-preview-section");
      render(tableRenderSource(source), path);
      const section = content.querySelector<HTMLElement>(":scope > .markdown-preview-section");
      // A real renderer refresh may follow a missing embed or processor-registry
      // change without a CM transaction. Rebind only its newly generated DOM;
      // a cached render or a plugin's replacement never acquires a bridge.
      if (section !== previous) {
        release(); for (const table of tables.splice(0)) { table.dispose(); }
        release = section ? widget.bindControls(content, section, view, reading, owns, synchronized, session, () => widget.taskMarkers) : (): void => {};
        if (section) { bindTables(section); }
      }
    };
    reading.render(this.source, this.context.path);
    return () => {
      closed = true; staged = null; calloutUpdates.delete(content); calloutInstances.delete(content); tableWidgetRetirements.delete(content);
      tableMetadataOwners.delete(content); metadataEvents.abort(); if (metadataTimer !== undefined) { metadataWindow.clearTimeout(metadataTimer); }
      const root = calloutRoots.get(content), roots = tableWidgetDoms.get(view); if (root) { roots?.delete(root); } if (roots?.size === 0) { tableWidgetDoms.delete(view); } calloutRoots.delete(content);
      release(); for (const table of tables.splice(0)) { table.dispose(); } reading.clear().catch(reportError);
    };
  }
  private bindControls(content: HTMLElement, section: HTMLElement, view: EditorView, reading: ReadingView, owns: () => boolean, synchronized: () => boolean, session: MarkdownView["session"], markers: () => readonly PreviewTask[] = () => this.taskMarkers): PreviewRelease {
    // ReadingView installs sanitized source-mapped DOM synchronously; its
    // postprocessors start in a later microtask. Never adopt their replacements.
    const currentDocument = (): Document => view.dom.ownerDocument;
    const events = new AbortController(), snapshots = new WeakMap<HTMLElement, Map<Element, number>>();
    const leaf = this.context.leaf, sectionPath = previewPath(section, content, snapshots)!;
    let retired = false, attached = false;
    const owned = (): boolean => !retired && owns() && content.ownerDocument === currentDocument() && section.parentElement === content;
    const current = (): boolean => owned() && synchronized() && this.context.isCurrent() && content.isConnected && view.dom.contains(content);
    const writable = (): boolean => current() && !leaf.app.vault.readOnly && !session?.isReloading && view.state.facet(EditorView.editable)
      && !view.state.readOnly && !view.composing && !view.compositionStarted;
    const coordinateSource = view.state.doc.toString(), offsetLine = view.state.doc.lineAt(this.from).number - 1;
    const sourceCallouts = new Map(calloutSources(coordinateSource, markdownStructuralTree(cacheFor(view.state))).filter(source => source.from >= this.from && source.to <= this.to)
      .map(source => [source.line - offsetLine, source]));
    const selectable = new Map([...section.querySelectorAll<HTMLElement>(".callout[data-source-line]")].flatMap(element => {
      const source = sourceCallouts.get(Number(element.dataset.sourceLine)), path = previewPath(element, content, snapshots);
      if (!source || !path || element.tagName !== "DIV" || element.dataset.callout !== source.type || (element.dataset.calloutFold ?? "") !== source.fold
        || element.dataset.calloutMetadata !== source.metadata || !element.children[0]?.classList.contains("callout-title")) { return []; }
      return [[element, { source, path, children: [...element.children], header: coordinateSource.slice(source.headerFrom, source.headerTo), line: Number(element.dataset.sourceLine) }] as const];
    }));
    const selectSource = (target: Element): { anchor: number; head?: number } | null => {
      if (!current() || target.ownerDocument !== currentDocument() || target.closest(".markdown-preview-view") !== content) { return null; }
      const element = target.closest<HTMLElement>(".callout");
      if (!element) { return { anchor: this.from }; }
      const held = selectable.get(element);
      if (!held || !previewPathCurrent(held.path, currentDocument()) || held.children.length !== element.children.length
        || held.children.some((child, index) => element.children[index] !== child)) { return null; }
      const line = held.line + view.state.doc.lineAt(this.from).number - 1, source = view.state.doc.toString();
      const next = calloutSources(source, markdownStructuralTree(cacheFor(view.state))).find(candidate => candidate.line === line);
      if (!next || next.from < this.from || next.to > this.to || next.type !== held.source.type || next.metadata !== held.source.metadata || next.fold !== held.source.fold
        || source.slice(next.headerFrom, next.headerTo) !== held.header || element.dataset.sourceLine !== String(held.line)
        || element.dataset.callout !== next.type || (element.dataset.calloutFold ?? "") !== next.fold || element.dataset.calloutMetadata !== next.metadata) { return null; }
      return { anchor: next.from, head: next.to };
    };
    calloutSelections.set(content, selectSource);
    const mapped = new Map<number, HTMLElement | null>();
    for (const item of section.querySelectorAll<HTMLElement>("li[data-source-line]")) {
      const raw = item.dataset.sourceLine ?? "", number = /^(?:0|[1-9]\d*)$/.test(raw) ? Number(raw) : -1;
      if (number >= 0) { mapped.set(number, mapped.has(number) ? null : item); }
    }
    const tasks: { input: HTMLInputElement; marker: PreviewTask; currentMarker: () => PreviewTask | null; writtenFrom: number; path: PreviewPathEntry[]; originalLabel: string | null; label: string }[] = [];
    for (const marker of this.taskMarkers) {
      const item = mapped.get(marker.line), first = item?.firstElementChild;
      const candidate = first?.tagName === "P" ? first.firstElementChild : first;
      if (!item || candidate?.tagName !== "INPUT" || candidate.closest("li") !== item
        || candidate.closest(".markdown-preview-view") !== content) { continue; }
      const input = candidate as HTMLInputElement, path = previewPath(input, content, snapshots);
      if (!path || input.type !== "checkbox" || !input.disabled || input.indeterminate || input.checked !== marker.checked) { continue; }
      const text = item.querySelector(":scope > .reading-task-label, :scope > p > .reading-task-label")?.textContent?.trim() ?? "";
      const label = (marker.checked ? "Mark task incomplete" : "Complete task") + (text ? ": " + Array.from(text).slice(0, 160).join("") : "");
      const currentMarker = (): PreviewTask | null => { const matches = markers().filter(candidate => candidate.line === marker.line && candidate.checked === marker.checked); return matches.length === 1 ? matches[0] : null; };
      const task = { input, marker, currentMarker, writtenFrom: marker.from, path, originalLabel: input.getAttribute("aria-label"), label };
      tasks.push(task);
      input.dataset.liveQuoteTask = String(marker.from);
      input.setAttribute("aria-label", label);
      input.addEventListener("mousedown", event => event.preventDefault(), { signal: events.signal });
      input.addEventListener("change", () => {
        const nextMarker = currentMarker();
        if (!nextMarker || !writable() || !previewPathCurrent(path, currentDocument()) || input.type !== "checkbox" || input.dataset.liveQuoteTask !== String(task.writtenFrom) || input.disabled
          || path.some(({ node }) => node.inert || node.classList.contains("callout") && node.classList.contains("is-collapsed"))
          || !input.checkVisibility({ checkVisibilityCSS: true }) || !input.getClientRects().length) {
          input.checked = marker.checked; return;
        }
        if (input.checked === marker.checked) { return; }
        if (!setTaskChecked(view, nextMarker.from, input.checked)) { input.checked = marker.checked; }
      }, { signal: events.signal });
    }
    const intentState = calloutIntents.get(this.context);
    const folds = captureReadingCallouts(section, this.source, { headers: sourceCallouts }).entries.map(entry => {
      const source = sourceCallouts.get(entry.line);
      return { entry, path: previewPath(entry.title, content, snapshots), source, intent: source ? intentState?.offer(source) : null };
    });
    const motions = new Map<ReadingCalloutFold, ReadingCalloutMotion>();
    let foldDocument = content.ownerDocument, foldWindow = foldDocument.defaultView!;
    const pendingFolds = new Set<number>();
    const foldCurrent = ({ entry, path }: Pick<typeof folds[number], "entry" | "path">): boolean => Boolean(path && previewPathCurrent(path, currentDocument())
      && entry.element.ownerDocument === currentDocument() && readingCalloutCurrent(entry));
    for (const { entry, path, source, intent } of folds) {
      if (!path) { continue; }
      const motion = new ReadingCalloutMotion(entry, () => owned() && foldCurrent({ entry, path }), () => current() && foldCurrent({ entry, path }));
      motions.set(entry, motion); motion.setExpanded(intent?.expanded ?? readingCalloutExpanded(entry), false);
      const setExpanded = (expanded: boolean): void => {
        if (intentState) {
          // A checked cell-only table handoff can retain this exact DOM while
          // replacing the CM document. Reacquire only from our captured state
          // controller and unchanged header; retired bindings cannot be adopted.
          const coordinate = view.state.doc.toString(), line = entry.line + view.state.doc.lineAt(this.from).number - 1;
          const next = calloutSources(coordinate, markdownStructuralTree(cacheFor(view.state))).find(candidate => candidate.line === line);
          if (!source || !next || next.type !== source.type || next.metadata !== source.metadata || next.fold !== source.fold || next.ownerKind !== source.ownerKind
            || coordinate.slice(next.headerFrom, next.headerTo) !== coordinateSource.slice(source.headerFrom, source.headerTo)
            || !intentState.offer(next)?.setExpanded(expanded)) { return; }
        }
        motions.get(entry)?.setExpanded(expanded);
      };
      const interactive = (event: Event): boolean => {
        const target = event.target as Element | null;
        if (!target || target.nodeType !== 1 || target.ownerDocument !== entry.title.ownerDocument || !entry.title.contains(target)) { return true; }
        const control = target.closest("a,input,button,select,textarea,[contenteditable=true]");
        // The editable CodeMirror ancestor is outside the callout title.
        return Boolean(control && entry.title.contains(control));
      };
      const action = (event: MouseEvent): boolean => {
        return event.button === 0 && !event.defaultPrevented && !interactive(event);
      };
      entry.title.addEventListener("mousedown", event => {
        if (!action(event) || !event.isTrusted) { return; }
        if (!foldCurrent({ entry, path })) { retire(); return; }
        if (!current() || !alignFoldDocument()) { return; }
        // A native caret move next to this CM widget would retire its deferred title click.
        event.preventDefault();
      }, { signal: events.signal });
      entry.fold.addEventListener("mousedown", event => event.preventDefault(), { signal: events.signal });
      entry.title.addEventListener("click", event => {
        if (!action(event)) { return; }
        if (!foldCurrent({ entry, path })) { retire(); return; }
        if (!event.isTrusted || !current() || !alignFoldDocument()) { return; }
        if ((event.target as Element).closest(".callout-fold") === entry.fold) {
          event.preventDefault(); setExpanded(!readingCalloutExpanded(entry)); return;
        }
        // A later title/link handler can still claim the event during bubbling.
        if (pendingFolds.size >= MAX_READING_CALLOUTS) { return; }
        const pressedDocument = entry.title.ownerDocument;
        const timer = foldWindow.setTimeout(() => {
          pendingFolds.delete(timer);
          if (event.defaultPrevented || !current()) { return; }
          if (pressedDocument !== currentDocument()) { alignFoldDocument(); return; }
          if (!foldCurrent({ entry, path })) { retire(); return; }
          event.preventDefault(); setExpanded(!readingCalloutExpanded(entry));
        }, 0);
        pendingFolds.add(timer);
      }, { signal: events.signal });
      let spaceDocument: Document | null = null;
      entry.title.addEventListener("keydown", event => {
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
          || !["Enter", " "].includes(event.key) || interactive(event)) { return; }
        event.preventDefault(); event.stopPropagation();
        if (event.repeat || !event.isTrusted || !current()) { return; }
        if (!foldCurrent({ entry, path })) { retire(); return; }
        if (!alignFoldDocument()) { return; }
        if (event.key === "Enter") { setExpanded(!readingCalloutExpanded(entry)); } else { spaceDocument = currentDocument(); }
      }, { signal: events.signal });
      entry.title.addEventListener("keyup", event => {
        if (event.key !== " ") { return; }
        const armed = spaceDocument; spaceDocument = null;
        if (!armed || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
          || !event.isTrusted || !current() || interactive(event) || currentDocument().activeElement !== entry.title) { return; }
        event.preventDefault(); event.stopPropagation();
        if (!foldCurrent({ entry, path })) { retire(); return; }
        if (!alignFoldDocument() || armed !== currentDocument()) { return; }
        setExpanded(!readingCalloutExpanded(entry));
      }, { signal: events.signal });
      entry.title.addEventListener("blur", () => { spaceDocument = null; }, { signal: events.signal });
    }
    const alignFoldDocument = (): boolean => {
      const document = currentDocument();
      if (document === foldDocument) { return true; }
      // Workspace popouts may adopt an intact CM widget. Keep its current fold
      // choices, but retire every animation and queued event in the old Window.
      if (!owned() || !previewPathCurrent(sectionPath, document) || folds.some(fold => !foldCurrent(fold))) { retire(); return false; }
      const expanded = new Map(folds.map(({ entry }) => [entry, readingCalloutExpanded(entry)]));
      for (const timer of pendingFolds) { foldWindow.clearTimeout(timer); } pendingFolds.clear();
      for (const motion of motions.values()) { motion.dispose(); } motions.clear();
      foldDocument = document; foldWindow = document.defaultView!;
      for (const fold of folds) {
        const motion = new ReadingCalloutMotion(fold.entry, () => owned() && foldCurrent(fold), () => current() && foldCurrent(fold));
        motions.set(fold.entry, motion); motion.setExpanded(expanded.get(fold.entry)!, false);
      }
      return true;
    };
    const retire = (): void => {
      if (retired) { return; }
      if (calloutSelections.get(content) === selectSource) { calloutSelections.delete(content); }
      retired = true; events.abort(); observer.disconnect();
      for (const timer of pendingFolds) { foldWindow.clearTimeout(timer); } pendingFolds.clear();
      for (const motion of motions.values()) { motion.dispose(); } motions.clear();
      for (const { input, writtenFrom, label, originalLabel } of tasks) {
        input.disabled = true;
        if (input.dataset.liveQuoteTask === String(writtenFrom)) { delete input.dataset.liveQuoteTask; }
        if (input.getAttribute("aria-label") === label) {
          if (originalLabel === null) { input.removeAttribute("aria-label"); } else { input.setAttribute("aria-label", originalLabel); }
        }
      }
    };
    const refresh = (): void => {
      if (retired) { return; }
      if (content.isConnected) { attached = true; }
      const checkedParents = new Set<HTMLElement>();
      if (!owned() || attached && !content.isConnected || !previewPathCurrent(sectionPath, currentDocument(), checkedParents)
        || folds.some(fold => !foldCurrent(fold))
        || tasks.some(({ input, writtenFrom, path, currentMarker }) => input.type !== "checkbox" || input.dataset.liveQuoteTask !== String(writtenFrom) || !currentMarker() || !previewPathCurrent(path, currentDocument(), checkedParents))) { retire(); return; }
      if (!alignFoldDocument()) { return; }
      for (const task of tasks) {
        const from = task.currentMarker()!.from;
        if (task.writtenFrom !== from) { task.writtenFrom = from; task.input.dataset.liveQuoteTask = String(from); }
        task.input.disabled = !attached || leaf.app.vault.readOnly || !view.state.facet(EditorView.editable) || view.state.readOnly;
      }
    };
    const observer = new MutationObserver(refresh);
    observer.observe(content, { childList: true, subtree: true, attributes: true, attributeFilter: ["type", "data-source-line", "data-callout", "data-live-quote-task", "class"] });
    queueMicrotask(refresh);
    reading.whenReady().then(refresh).catch(reportError);
    return Object.assign(retire, { refresh });
  }
}

class TableWidget extends CalloutWidget {
  protected override get showEditButton(): boolean { return false; }
  override toDOM(view: EditorView): HTMLElement {
    const dom = super.toDOM(view); dom.classList.add("cm-live-table"); dom.classList.remove("cm-live-callout"); return dom;
  }
}

/** Inline configuration is bound to this exact CM document and real parent session. */
class BaseCodeWidget extends MarkdownWidget {
  constructor(private readonly fence: BaseCodeBlock, context: LivePreviewContext, private readonly document: Text, metadataRevision = 0) { super(fence.source, fence.from, fence.to, true, context, metadataRevision); }
  override eq(other: WidgetType): boolean { return other instanceof BaseCodeWidget && super.eq(other) && this.document === other.document && this.fence.configuration === other.fence.configuration; }
  protected override get showEditButton(): boolean { return false; }
  protected override populate(content: HTMLElement, view: EditorView, reveal: () => void): () => void {
    const { leaf, path, root } = this.context, owner = leaf.view as MarkdownView, session = owner.session, file = owner.file, document = this.document, parentText = owner.editor.getValue();
    const current = (): boolean => leaf.app.vault.rootPath === root && leaf.view === owner && Boolean(file && session) && owner.file === file && file!.path === path && leaf.app.vault.getFileByPath(path) === file
      && owner.session === session && session!.originRoot === root && owner.editor.cm === view && view.state.doc === document
      && session!.text === parentText && owner.editor.getValue() === parentText && document.sliceString(this.from, this.to) === this.source;
    content.className = "bases-code-block";
    let embed: BaseEmbed | null = null, closed = false;
    // CM attaches widget DOM after toDOM returns. Mount only after that exact
    // attachment, and never let a superseded widget acquire a budget/worker.
    queueMicrotask(() => {
      if (closed || !content.isConnected || !current()) { return; }
      embed = new BaseEmbed({ app: leaf.app, host: content, sourcePath: path, scope: embedScopes.get(this.context)!, owned: current,
        active: () => current() && this.context.isCurrent() && owner.isLoaded && !session?.isReloading && !leaf.workspace.isChangingFiles,
        inline: { text: this.fence.configuration, from: this.from, to: this.to, source: this.source, current,
          reveal: view.state.facet(EditorView.editable) ? reveal : undefined }, relink() {} });
    });
    return () => { closed = true; embed?.dispose().catch(reportError); };
  }
}

class MathWidget extends MarkdownWidget {
  constructor(source: string, from: number, to: number, block: boolean, context: LivePreviewContext, private readonly tex: string, private readonly display: boolean) {
    super(source, from, to, block, context);
  }
  override eq(other: WidgetType): boolean { return other instanceof MathWidget && super.eq(other) && this.tex === other.tex && this.display === other.display; }
  protected override get tagName(): "div" | "span" { return this.block ? "div" : "span"; }
  protected override populate(content: HTMLElement): () => void {
    content.className = "math " + (this.block ? "math-block" : this.display ? "math-display" : "math-inline");
    content.dataset.slopsidianMath = this.display ? "display" : "inline";
    content.dataset.slopsidianTex = this.tex;
    mountMath(content, this.tex, this.display, this.source);
    return () => content.replaceChildren();
  }
}

export class LiveCodeControlWidget extends WidgetType {
  constructor(readonly plan: LiveCodeBlockPlan, private readonly context: LivePreviewContext, private readonly sourceDocument: Text) { super(); }
  override get estimatedHeight(): number { return 0; }
  override eq(other: WidgetType): boolean {
    return other instanceof LiveCodeControlWidget && other.context === this.context && other.sourceDocument === this.sourceDocument
      && other.plan.openingTo === this.plan.openingTo && other.plan.closingTo === this.plan.closingTo;
  }
  toDOM(view: EditorView): HTMLElement {
    const host = view.dom.ownerDocument.createElement("span"); host.className = "cm-code-flair-host";
    const current = (): boolean => this.context.isCurrent() && view.state.doc === this.sourceDocument;
    const control = mountCodeBlockControl({ owner: host, root: view.dom, source: codeBlockCopySource(this.plan.rawBody),
      language: this.plan.language, kind: "live-preview", current,
      onCopied: () => { new Notice("Copied to your clipboard", 4_000); },
      onCopyFailed: () => { new Notice("Could not copy code to the clipboard.", 4_000); },
    });
    widgetCleanups.set(host, () => control.dispose()); return host;
  }
  override ignoreEvent(): boolean { return true; }
  override destroy(dom: HTMLElement): void { destroyWidget(dom); }
}

export function livePreviewDecorations(state: EditorState, context: LivePreviewContext, codeFocused = true): DecorationSet {
  if (!embedScopes.has(context)) { embedScopes.set(context, newEmbedScope()); }
  const text = state.doc.toString();
  const metadata = state.field(metadataState, false), revision = metadata?.revision ?? 0;
  const cache = cacheFor(state);
  const ranges: Range<Decoration>[] = [];
  const widgets: SourceRange[] = [];
  const links: SourceRange[] = [];
  const highlights = editorSearchHighlightedRanges(state);
  const tableFocus = state.field(tableFocusState, false);
  const editing = (from: number, to: number): boolean => {
    const tableOwnsSelection = tableFocus?.source === text && from <= tableFocus.from && to >= tableFocus.to;
    if (!tableOwnsSelection && state.selection.ranges.some(range => range.from <= to && range.to >= from)) { return true; }
    // Find owns an independent source range. A sorted lookup also keeps Find all
    // from rescanning every highlight for each formatting token or widget.
    let low = 0, high = highlights.length;
    while (low < high) { const middle = (low + high) >>> 1; if (highlights[middle].to < from) { low = middle + 1; } else { high = middle; } }
    return Boolean(highlights[low] && highlights[low].from <= to);
  };
  const overlaps = (items: readonly SourceRange[], from: number, to: number): boolean => items.some(item => item.from < to && item.to > from);
  const hide = (from: number, to: number): void => { if (to > from) { ranges.push(Decoration.replace({}).range(from, to)); } };
  const mark = (from: number, to: number, className: string): void => {
    if (to > from) { ranges.push(Decoration.mark({ class: className }).range(from, to)); }
  };
  const line = (from: number, className: string): void => {
    ranges.push(Decoration.line({ class: className }).range(state.doc.lineAt(from).from));
  };
  const widget = (from: number, to: number, block: boolean): void => {
    ranges.push(Decoration.replace({ widget: new MarkdownWidget(text.slice(from, to), from, to, block, context, revision), block }).range(from, to));
    widgets.push({ from, to });
  };
  const link = (from: number, to: number, labelFrom: number, labelTo: number, href: string, wiki: boolean): void => {
    if (overlaps(widgets, from, to)) { return; }
    links.push({ from, to });
    if (labelTo <= labelFrom) { return; }
    ranges.push(Decoration.mark({
      class: "cm-live-link internal-link",
      attributes: { "data-live-link": href, "data-live-wiki": String(wiki) },
    }).range(labelFrom, labelTo));
    if (!editing(from, to)) { hide(from, labelFrom); hide(labelTo, to); }
  };
  const frontmatterEnd = cache.frontmatterPosition?.end.offset;
  if (frontmatterEnd && !cache.errors.length) {
    const properties = editorOption("propertiesInDocument", context.leaf?.app.configuration.get("app", "propertiesInDocument")).value;
    if (properties === "hidden" || properties === "visible" && context.leaf?.app.core.isEnabled("properties") === true) {
      // The separate properties editor (Visible), or an explicit Hidden choice,
      // owns this presentation. Source and Undo retain every original YAML byte.
      const to = frontmatterEnd > 0 && text[frontmatterEnd - 1] === "\n" ? frontmatterEnd - 1 : frontmatterEnd;
      ranges.push(Decoration.replace({ block: true }).range(0, to));
      widgets.push({ from: 0, to: frontmatterEnd });
    }
  }
  let tree = syntaxTree(state);
  if (!markdownLanguage.isActiveAt(state, 0)) {
    let parsed = markdownTrees.get(state.doc);
    if (!parsed) { parsed = markdownLanguage.parser.parse(text); markdownTrees.set(state.doc, parsed); }
    tree = parsed;
  }
  const projected: { from: number; to: number; table?: boolean }[] = [];
  for (const source of calloutSources(text, markdownStructuralTree(cache))) {
    if (source.renderFrom >= (frontmatterEnd ?? 0)) { projected.push({ from: source.renderFrom, to: source.renderTo }); }
  }
  for (const table of tableSources(text)) {
    if (table.ownerFrom < (frontmatterEnd ?? 0)) { continue; }
    projected.push({ from: table.ownerFrom, to: table.ownerTo, table: table.ownerKind === "Table" });
  }
  const owners: typeof projected = [];
  for (const next of projected.sort((a, b) => a.from - b.from || b.to - a.to)) {
    const previous = owners.at(-1);
    if (previous && previous.to > next.from) { previous.to = Math.max(previous.to, next.to); previous.table = previous.table && next.table; }
    else { owners.push({ ...next }); }
  }
  for (const owner of owners) {
    if (editing(owner.from, owner.to)) { continue; }
    const tasks: PreviewTask[] = [], firstLine = state.doc.lineAt(owner.from).number;
    tree.iterate({ from: owner.from, to: owner.to, enter(node) {
      if (["FencedCode", "CodeBlock", "InlineCode"].includes(node.name)) { return false; }
      if (node.name === "TaskMarker" && node.from >= owner.from && node.to <= owner.to) {
        tasks.push({ from: node.from, line: state.doc.lineAt(node.from).number - firstLine, checked: text[node.from + 1].toLowerCase() === "x" });
      }
    } });
    const Widget = owner.table ? TableWidget : CalloutWidget;
    const retainedContent = metadata?.retained.get(owner.from)?.deref(), retained = retainedContent && tableMetadataOwners.get(retainedContent)?.();
    const widget = retained?.canRetainMetadata(state, context, owner.from, owner.to) ? retained : new Widget(text.slice(owner.from, owner.to), owner.from, owner.to, context,
      state.doc, state.facet(EditorView.editable) && !state.readOnly, tasks, revision);
    ranges.push(Decoration.replace({ widget, block: true }).range(owner.from, owner.to));
    widgets.push({ from: owner.from, to: owner.to });
  }
  for (const embed of cache.embeds) {
    const from = embed.position.start.offset, to = embed.position.end.offset;
    if (embed.kind !== "reference" && !editing(from, to) && !overlaps(widgets, from, to)) { widget(from, to, false); }
  }
  for (const entry of cache.links.filter(entry => entry.kind === "wiki")) {
    const from = entry.position.start.offset, to = entry.position.end.offset;
    const separator = entry.original.indexOf("|");
    link(from, to, separator < 0 ? from + 2 : from + separator + 1, to - 2, entry.link, true);
  }
  const opaque: SourceRange[] = [];
  tree.iterate({ enter(node) {
    if (node.name === "Table" && node.node.parent?.name === "Document") { opaque.push({ from: node.from, to: node.to }); return false; }
    if (["FencedCode", "CodeBlock", "InlineCode"].includes(node.name)) { return false; }
  } });
  const baseBlocks = new Map(baseCodeBlocks(text, tree).map(block => [block.from, block]));
  let mathCount = 0;
  for (const span of scanMath(text, [...cache.literal, ...widgets, ...links, ...opaque])) {
    if (mathCount >= MAX_MATH_PER_VIEW) { break; }
    if (editing(span.from, span.to)) { continue; }
    mathCount++;
    ranges.push(Decoration.replace({ widget: new MathWidget(span.raw, span.from, span.to, span.block, context, span.tex, span.display), block: span.block }).range(span.from, span.to));
    widgets.push({ from: span.from, to: span.to });
  }
  tree.iterate({ enter(node) {
    if (node.name === "Document") { return; }
    if (node.from < (cache.frontmatterPosition?.end.offset ?? 0) || widgets.some(range => range.from <= node.from && range.to >= node.to)) { return false; }
    if (node.name === "FencedCode" || node.name === "CodeBlock") {
      const info = node.node.getChild("CodeInfo");
      const base = baseBlocks.get(node.from);
      const plan = liveCodeBlockPlan(state.doc, node.node);
      const active = liveCodeBlockEditing(state, plan?.openingFrom ?? node.from, plan?.closingTo ?? node.to, codeFocused);
      if (base && !active) {
        ranges.push(Decoration.replace({ widget: new BaseCodeWidget(base, context, state.doc, revision), block: true }).range(node.from, node.to)); widgets.push({ from: node.from, to: node.to });
      } else if (node.node.parent?.name === "Document" && info && /^mermaid(?:\s|$)/i.test(text.slice(info.from, info.to)) && !active) {
        widget(node.from, node.to, true);
      } else {
        for (let number = state.doc.lineAt(node.from).number; number <= state.doc.lineAt(node.to).number; number++) {
          line(state.doc.line(number).from, "cm-live-code-line");
        }
        if (plan && !active) {
          hide(plan.openingFrom, plan.openingTo); hide(plan.closingFrom, plan.closingTo);
          ranges.push(Decoration.widget({ widget: new LiveCodeControlWidget(plan, context, state.doc), side: 1 }).range(plan.openingTo));
        }
      }
      return false;
    }
    if (node.name === "InlineCode") {
      const markers = node.node.getChildren("CodeMark");
      if (markers.length === 2) {
        mark(markers[0].to, markers[1].from, "cm-live-inline-code");
        if (!editing(node.from, node.to)) { hide(markers[0].from, markers[0].to); hide(markers[1].from, markers[1].to); }
      }
      return false;
    }
    if (cache.ignored.some(range => range.from <= node.from && range.to >= node.to) || node.name === "Image") { return false; }
    if (node.name === "Table" && node.node.parent?.name === "Document" && !editing(node.from, node.to)) {
      widget(node.from, node.to, true);
      return false;
    }
    const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(node.name);
    if (heading) {
      line(node.from, "cm-live-heading cm-live-heading-" + heading[1]);
      if (!editing(node.from, node.to)) {
        for (const marker of node.node.getChildren("HeaderMark")) {
          hide(marker.from, marker.to + (text[marker.to] === " " ? 1 : 0));
        }
      }
    }
    const style = inlineStyles[node.name];
    if (style) {
      const markers = node.node.getChildren(node.name === "Strikethrough" ? "StrikethroughMark" : "EmphasisMark");
      if (markers.length === 2) {
        mark(markers[0].to, markers[1].from, style);
        if (!editing(node.from, node.to)) { hide(markers[0].from, markers[0].to); hide(markers[1].from, markers[1].to); }
      }
    }
    if (node.name === "QuoteMark" && !editing(node.from, state.doc.lineAt(node.to).to)) {
      line(node.from, "cm-live-quote");
      hide(node.from, node.to + (text[node.to] === " " ? 1 : 0));
    }
    if (node.name === "ListMark" && !editing(node.from, node.to)) {
      const task = node.node.parent?.getChild("Task")?.getChild("TaskMarker");
      if (task && !editing(node.from, task.from) && !editing(task.from, task.to)) { hide(node.from, task.from); }
      else if (/^[*+-]$/.test(text.slice(node.from, node.to))) { ranges.push(Decoration.replace({ widget: new BulletWidget() }).range(node.from, node.to)); }
    }
    if (node.name === "TaskMarker" && !editing(node.from, node.to)) {
      const checked = text[node.from + 1].toLowerCase() === "x";
      ranges.push(Decoration.replace({ widget: new TaskWidget(checked, context) }).range(node.from, node.to));
      if (checked) { mark(node.to, node.node.parent?.to ?? node.to, "cm-live-task-done"); }
    }
    if (node.name === "Link" && !overlaps(links, node.from, node.to)) {
      const markers = node.node.getChildren("LinkMark");
      const entry = cache.links.find(entry => entry.position.start.offset === node.from);
      const url = node.node.getChild("URL");
      const href = entry?.link ?? (url ? text.slice(url.from, url.to).replace(/^<|>$/g, "") : "");
      if (markers.length >= 2 && href) { link(node.from, node.to, markers[0].to, markers[1].from, href, false); }
    }
  } });
  for (const match of text.matchAll(/==(\S(?:[^\n]*?\S)?)==/g)) {
    const from = match.index, to = from + match[0].length;
    if (overlaps(cache.ignored, from, to) || overlaps(widgets, from, to) || overlaps(links, from, to) || isEscaped(text, from)) { continue; }
    mark(from + 2, to - 2, "cm-live-highlight");
    if (!editing(from, to)) { hide(from, from + 2); hide(to - 2, to); }
  }
  return Decoration.set(ranges, true);
}

export const liveCodeFocusChanged = StateEffect.define<boolean>();
export const liveCodePointerChanged = StateEffect.define<boolean>();

export function livePreview(context: LivePreviewContext): Extension {
  const owner = context.leaf?.view as MarkdownView | undefined, app = context.leaf?.app, file = owner?.file, session = owner?.session;
  const currentOwner = (path: string, source: string): boolean => Boolean(owner && app && file && session && context.path === path && context.isCurrent()
    && context.leaf.view === owner && owner.file === file && file.path === path && owner.session === session && !session.isReloading
    && app.vault.rootPath === context.root && app.vault.getFileByPath(path) === file && session.originRoot === context.root && owner.editor.getValue() === source);
  const port = app && typeof app.loadLocalStorage === "function" && typeof app.saveLocalStorage === "function" ? foldStatePort(app, "editor-callouts") : null;
  const intents = new LiveCalloutFoldState(port, currentOwner, (_path, source) => session?.text === source);
  let boundDocument: Text | null = null;
  const bindIntents = (state: EditorState, restore = true): void => {
    const source = state.doc.toString();
    boundDocument = intents.bind(context.path, source, calloutSources(source, markdownStructuralTree(cacheFor(state))), restore, state.sliceDoc()) ? state.doc : null;
  };
  calloutIntents.set(context, intents);
  const intentState = StateField.define<Text>({
    create(state) { bindIntents(state); return state.doc; },
    update(value, transaction) {
      if (!transaction.docChanged) { return value; }
      if (boundDocument !== transaction.startState.doc) { bindIntents(transaction.startState); }
      const source = transaction.state.doc.toString();
      if (intents.update(transaction.startState.doc.toString(), source, transaction.changes,
        calloutSources(source, markdownStructuralTree(cacheFor(transaction.state))), transaction.state.sliceDoc())) { boundDocument = transaction.state.doc; }
      else { bindIntents(transaction.state, false); }
      return transaction.state.doc;
    },
  });
  const intentLifecycle = ViewPlugin.define(view => {
    let closed = false, pending = false;
    calloutIntents.set(context, intents);
    if (boundDocument !== view.state.doc) { bindIntents(view.state); }
    const flush = (): void => {
      if (closed || pending) { return; } pending = true;
      queueMicrotask(() => { pending = false; if (!closed) { intents.synchronize(context.path, view.state.sliceDoc()); } });
    };
    flush();
    return { update(update: ViewUpdate) { if (update.docChanged) { flush(); } }, destroy() {
      closed = true; boundDocument = null; intents.detach();
      if (calloutIntents.get(context) === intents) { calloutIntents.delete(context); }
    } };
  });
  const focus = StateField.define<boolean>({
    create: () => context.isFocused?.() ?? true,
    update(value, transaction) { for (const effect of transaction.effects) { if (effect.is(liveCodeFocusChanged)) { value = effect.value; } } return value; },
  });
  const pointer = StateField.define<boolean>({
    create: () => false,
    update(value, transaction) { for (const effect of transaction.effects) { if (effect.is(liveCodePointerChanged)) { value = effect.value; } } return value; },
  });
  const field = StateField.define<DecorationSet>({
    create: state => livePreviewDecorations(state, context, state.field(focus)),
    update(value, transaction) {
      // Retain the clicked widget until the native mouseup/click sequence finishes.
      // Focus and selection changes during mousedown must not remove their own target.
      if (transaction.state.field(pointer)) { return value.map(transaction.changes); }
      return transaction.docChanged || transaction.selection || syntaxTree(transaction.startState) !== syntaxTree(transaction.state)
        || transaction.effects.some(effect => effect.is(presentationChanged) && effect.value === context)
        || transaction.startState.field(metadataState, false) !== transaction.state.field(metadataState, false)
        || transaction.startState.facet(EditorView.editable) !== transaction.state.facet(EditorView.editable) || transaction.startState.readOnly !== transaction.state.readOnly
        || transaction.startState.field(focus, false) !== transaction.state.field(focus) || transaction.startState.field(pointer, false) !== transaction.state.field(pointer)
        || editorSearchHighlightedRanges(transaction.startState) !== editorSearchHighlightedRanges(transaction.state)
        || transaction.startState.field(tableFocusState, false) !== transaction.state.field(tableFocusState, false)
        ? livePreviewDecorations(transaction.state, context, transaction.state.field(focus)) : value;
    },
    provide: field => EditorView.decorations.from(field),
  });
  const gesture = ViewPlugin.define(view => {
    const events = new AbortController(), document = view.dom.ownerDocument;
    let stopped = false, pending: ReturnType<typeof setTimeout> | undefined;
    const clear = (): void => { if (pending !== undefined) { clearTimeout(pending); pending = undefined; } };
    const start = (event: MouseEvent): void => {
      if (event.button !== 0 || !(event.target as Element | null)?.closest?.(".code-block-flair")) { return; }
      clear();
      if (!stopped && view.state.field(pointer, false) === false) { view.dispatch({ effects: liveCodePointerChanged.of(true) }); }
    };
    const release = (event: Event): void => {
      if (event.type === "mouseup" && (event as MouseEvent).button !== 0) { return; }
      clear();
      if (stopped || view.state.field(pointer, false) !== true) { return; }
      pending = setTimeout(() => {
        pending = undefined;
        if (!stopped && view.state.field(pointer, false) === true) {
          view.dispatch({ effects: [liveCodePointerChanged.of(false), liveCodeFocusChanged.of(view.hasFocus)] });
        }
      }, 50);
    };
    view.scrollDOM.addEventListener("mousedown", start, { capture: true, signal: events.signal });
    for (const type of ["mouseup", "dragstart", "pointercancel"]) { document.addEventListener(type, release, { capture: true, signal: events.signal }); }
    document.defaultView?.addEventListener("blur", release, { signal: events.signal });
    return { destroy() { stopped = true; clear(); events.abort(); } };
  });
  return [metadataContext.of(context), metadataState, intentState, intentLifecycle, tableAuthoringExtension, focus, pointer, field, gesture, EditorView.focusChangeEffect.of((_state, focusing) => liveCodeFocusChanged.of(focusing)), EditorView.domEventHandlers({
    mousedown(event) {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-live-link]") : null;
      if (!target || !(event.ctrlKey || event.metaKey || event.button === 1)) { return false; }
      if (!context.isCurrent()) { return false; }
      event.preventDefault();
      const href = target.dataset.liveLink;
      if (href) { openMarkdownLink(context.leaf, context.path, href, target.dataset.liveWiki === "true", true).catch(reportError); }
      return true;
    },
  })];
}
