import { autocompletion, closeCompletion, currentCompletions, pickedCompletion, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { isolateHistory } from "@codemirror/commands";
import { EditorState, type Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { App } from "./app";
import type { CorePlugins } from "./core-plugins";
import { reportError } from "./dom";
import { parseMarkdown, type CachedMetadata } from "./markdown";
import { MarkdownView } from "./workspace";
import { commandChoiceUnchanged, commandMatches, commandPaletteOrder } from "./command-palette-model";
import { pickerShortcutLabels } from "./picker-presentation";
import { icon } from "./icons";

interface SlashOffer {
  readonly state: EditorState;
  readonly from: number;
  readonly to: number;
  readonly current: (expected?: EditorState) => boolean;
  used: boolean;
}

export class SlashCommands {
  readonly id = "slash-command";
  private readonly caches = new WeakMap<Text, CachedMetadata>();
  private readonly completions = new WeakMap<Completion, { hotkeys: string[]; pinned: boolean; matches: readonly number[] }>();

  constructor(readonly app: App) {}
  get options(): Record<string, unknown> { return this.app.core.state(this.id).settings; }

  register(core: CorePlugins): void {
    const owner = `core:${this.id}`;
    core.register(this.id, () => {
      this.app.workspace.addEditorExtension(owner, [
        EditorState.languageData.of(() => [{ autocomplete: this.complete }]),
        autocompletion({ addToOptions: [{ position: 90, render: this.renderAuxiliary }] }),
        EditorView.baseTheme({
          ".cm-tooltip-autocomplete .suggestion-aux": { display: "inline-flex", gap: "4px", marginInlineStart: "12px", verticalAlign: "middle", whiteSpace: "normal", maxInlineSize: "45%", overflowWrap: "anywhere" },
          ".cm-tooltip-autocomplete .suggestion-hotkey": { fontFamily: "inherit", whiteSpace: "normal", overflowWrap: "anywhere" },
          ".cm-tooltip-autocomplete .suggestion-flair svg": { inlineSize: "14px", blockSize: "14px" },
        }),
      ]);
      return () => {
        for (const leaf of this.app.workspace.leaves()) {
          if (leaf.view instanceof MarkdownView && currentCompletions(leaf.view.editor.cm.state).some(completion => this.completions.has(completion))) {
            closeCompletion(leaf.view.editor.cm);
          }
        }
        this.app.workspace.removeEditorExtensions(owner);
      };
    }, this);
  }

  private readonly renderAuxiliary = (completion: Completion, _state: EditorState, view: EditorView): Node | null => {
    const value = this.completions.get(completion);
    if (!value) { return null; }
    const doc = view.dom.ownerDocument, auxiliary = doc.createElement("span");
    auxiliary.className = "suggestion-aux";
    for (const text of value.hotkeys) {
      const key = doc.createElement("kbd"); key.className = "suggestion-hotkey"; key.textContent = text; auxiliary.append(key);
    }
    if (value.pinned) {
      const pin = doc.createElement("span"); pin.className = "suggestion-flair"; pin.setAttribute("aria-label", "Pinned"); pin.append(icon("pin")); auxiliary.append(pin);
    }
    return auxiliary;
  };

  private readonly complete = (context: CompletionContext): CompletionResult | null => {
    if (!context.view || !context.view.hasFocus || context.view.state !== context.state || this.app.changingVault || !this.app.core.isEnabled(this.id)
      || this.app.workspace.activeEditor?.editor.cm !== context.view
      || this.app.vault.readOnly || context.state.readOnly || !context.state.facet(EditorView.editable)
      || context.state.selection.ranges.length !== 1 || !context.state.selection.main.empty || context.state.selection.main.head !== context.pos) {
      return null;
    }
    const line = context.state.doc.lineAt(context.pos);
    const match = /(^|\s)\/([^\s/]*)$/.exec(context.state.sliceDoc(line.from, context.pos));
    if (!match) { return null; }
    let cache = this.caches.get(context.state.doc);
    if (!cache) {
      cache = parseMarkdown(context.state.doc.toString());
      this.caches.set(context.state.doc, cache);
    }
    const slash = line.from + match.index + match[1].length;
    if (cache.ignored.some(range => range.from <= slash && slash < range.to)) { return null; }
    const vault = this.app.vault, root = vault.rootPath, adapter = vault.getAdapterOwner(), editor = this.app.workspace.activeEditor;
    if (!root || !editor?.file) { return null; }
    const file = editor.file, path = file.path, state = context.state, view = context.view, doc = view.dom.ownerDocument, win = doc.defaultView;
    const current = (expected = state): boolean => this.app.core.isEnabled(this.id) && !this.app.changingVault && this.app.vault === vault && !vault.readOnly
      && vault.rootPath === root && vault.getAdapterOwner() === adapter && this.app.workspace.activeEditor === editor && editor.editor.cm === view
      && editor.file === file && file.path === path && vault.getFileByPath(path) === file && view.state.doc === expected.doc && view.state.selection === expected.selection
      && view.hasFocus && view.dom.isConnected && view.dom.ownerDocument === doc && Boolean(win && !win.closed) && !view.state.readOnly && view.state.facet(EditorView.editable);
    const offer: SlashOffer = { state, from: slash + 1, to: context.pos, current, used: false };
    const pinned = this.app.core.state("command-palette").settings.pinned;
    const inventory = commandPaletteOrder(this.app.commands.status().filter(command => command.enabled), pinned, this.app.loadLocalStorage("recent-commands"));
    const options = commandMatches(inventory, state.sliceDoc(slash + 1, context.pos), false).flatMap(({ item: command, match }) => {
      const registered = this.app.commands.commands[command.id];
      if (!registered) { return []; }
      const commandCurrent = commandChoiceUnchanged(registered);
      const completion: Completion = {
        label: command.name,
        type: "function",
        apply: (view, chosen, from, to) => { this.execute(view, chosen, from, to, command.id, registered, commandCurrent, offer).catch(reportError); },
      };
      this.completions.set(completion, { hotkeys: pickerShortcutLabels(this.app.hotkeyManager, command.id), pinned: Array.isArray(pinned) && pinned.includes(command.id), matches: match.matches.flat() });
      return [completion];
    });
    if (!current() || !options.length) { return null; }
    return {
      from: slash + 1, to: context.pos, options,
      filter: false,
      getMatch: completion => this.completions.get(completion)?.matches ?? [],
      // Recompute for changed input instead of reusing callbacks for an older query.
      validFor: (_text, from, to, state) => state.doc === offer.state.doc && state.selection === offer.state.selection && from === offer.from && to === offer.to,
    };
  };

  private async execute(view: EditorView, completion: Completion, from: number, to: number, id: string, command: App["commands"]["commands"][string], commandCurrent: () => boolean, offer: SlashOffer): Promise<void> {
    if (offer.used || !commandCurrent() || !offer.current() || !currentCompletions(view.state).includes(completion) || from !== offer.from || to !== offer.to || this.app.commands.commands[id] !== command) {
      throw new Error("This slash-command offer changed. Its current text was retained; type the query again.");
    }
    if (!this.app.commands.status().some(command => command.id === id && command.enabled)) {
      throw new Error("This slash command is no longer available. Its query was retained.");
    }
    if (!commandCurrent() || !offer.current() || this.app.commands.commands[id] !== command || from < 1 || view.state.sliceDoc(from - 1, from) !== "/") {
      throw new Error("The slash-command query changed before selection. Its text was retained.");
    }
    const before = view.state, expected = before.changes({ from: from - 1, to, insert: "" });
    const transaction = before.update({
      changes: { from: from - 1, to, insert: "" },
      selection: { anchor: from - 1 },
      annotations: [pickedCompletion.of(completion), isolateHistory.of("full")],
      userEvent: "input.complete",
    });
    if (view.state !== before || !commandCurrent() || !offer.current() || JSON.stringify(transaction.changes.toJSON()) !== JSON.stringify(expected.toJSON())
      || transaction.newSelection.ranges.length !== 1 || !transaction.newSelection.main.empty || transaction.newSelection.main.head !== from - 1
      || transaction.annotation(isolateHistory) !== "full" || transaction.annotation(pickedCompletion) !== completion) {
      throw new Error("The editor declined the exact slash-query removal. Its text was retained.");
    }
    offer.used = true;
    view.dispatch(transaction);
    if (!commandCurrent() || !offer.current(transaction.state) || this.app.commands.commands[id] !== command) {
      throw new Error("The command context changed after the slash query was removed. The command did not run.");
    }
    await this.app.commands.execute(id, { command, current: () => commandCurrent() && offer.current(transaction.state) });
  }
}
