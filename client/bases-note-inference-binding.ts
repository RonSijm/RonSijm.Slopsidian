import type { App } from "./app";
import type { VaultDocument } from "./contracts";
import type { BaseNoteTemplateSeed } from "./bases-note-template";
import type { TFile } from "./vault";

export interface BaseNoteInferenceBaseline {
  readonly path: string; readonly file: TFile | null; readonly document: VaultDocument | null;
  /** Only a captured containing draft may supply unsaved contextual values. */
  readonly draft?: { readonly text: string; current(): boolean };
}
function prototypeTypesKey(types: readonly { readonly name: string; readonly type: string }[]): string {
  return JSON.stringify(types.map(info => [info.name, info.type]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}

/** Saved context/link inputs and all inferred property types stay bound through creation. */
export class BaseNoteInferenceBinding {
  private readonly vault: App["vault"];
  private readonly root: string | null;
  private readonly adapter: App["vault"]["adapter"];
  private readonly types: App["metadataTypeManager"];
  private readonly assigned: readonly { name: string; type: string | null }[];
  private readonly baselines: readonly BaseNoteInferenceBaseline[];
  private readonly refs: ReturnType<App["vault"]["on"]>[] = [];
  private readonly prototypes: string | null;
  private retired = false;
  private constructor(private readonly app: App, readonly seed: BaseNoteTemplateSeed, paths: readonly string[], baselines: readonly BaseNoteInferenceBaseline[], prototypeTypes?: readonly { readonly name: string; readonly type: string }[]) {
    this.vault = app.vault; this.root = this.vault.rootPath; this.adapter = this.vault.adapter; this.types = app.metadataTypeManager;
    this.baselines = paths.map(path => { const matches = baselines.filter(entry => entry.path === path); if (matches.length !== 1 || !matches[0].file || !matches[0].document || matches[0].document.file.path !== path) throw new Error("An inferred value has no saved query-context baseline. Refresh the base before reviewing it."); return { path, file: matches[0].file, document: structuredClone(matches[0].document), draft: matches[0].draft }; });
    this.assigned = seed.names.map(name => ({ name, type: this.types.getAssignedWidget(name) }));
    this.prototypes = prototypeTypes ? prototypeTypesKey(prototypeTypes) : null;
    if (this.prototypes !== null) this.refs.push(this.types.on("changed", () => { if (!this.samePrototypes()) this.retired = true; }));
    for (const event of ["create", "modify", "delete", "rename"] as const) this.refs.push(this.vault.on(event, (changed, oldPath) => {
      if (this.baselines.some(entry => changed === entry.file || oldPath === entry.path || changed && typeof changed === "object" && "path" in changed && changed.path === entry.path)) this.retired = true;
    }));
    this.refs.push(app.workspace.on("editor-change", (_editor, view) => { if (view && typeof view === "object" && "file" in view && this.baselines.some(entry => (view.file as { path?: string } | null)?.path === entry.path)) this.retired = true; }));
  }
  static async load(app: App, seed: BaseNoteTemplateSeed, paths: readonly string[], baselines: readonly BaseNoteInferenceBaseline[], owner: () => boolean, prototypeTypes?: readonly { readonly name: string; readonly type: string }[]): Promise<BaseNoteInferenceBinding> {
    if (!owner()) throw new Error("The inferred query context changed while loading.");
    const binding = new BaseNoteInferenceBinding(app, seed, [...new Set(paths)], baselines, prototypeTypes);
    try { await binding.verify(); if (!owner()) throw new Error("The inferred query context changed while loading."); return binding; }
    catch (error) { binding.close(); throw error; }
  }
  current(): boolean {
    return !this.retired && this.app.vault === this.vault && this.vault.rootPath === this.root && this.vault.adapter === this.adapter && this.app.metadataTypeManager === this.types
      && this.assigned.every(entry => this.types.getAssignedWidget(entry.name) === entry.type)
      && this.samePrototypes()
      && this.baselines.every(entry => { const session = this.app.workspace.sessions.get(entry.path); return entry.file?.path === entry.path && this.vault.getFileByPath(entry.path) === entry.file && !session?.isSaving
        && (entry.draft ? entry.draft.current() && (!session || session.text === entry.draft.text) : !session?.dirty); });
  }
  private samePrototypes(): boolean {
    return this.prototypes === null || this.prototypes === prototypeTypesKey(Object.values(this.types.getAllProperties()).map(info => ({ name: info.name, type: info.widget })));
  }
  async verify(): Promise<void> {
    if (!this.current()) throw new Error("The inferred context, its saved inputs or property types changed. Refresh and review the defaults again.");
    for (const entry of this.baselines) {
      const actual = await this.vault.readDocument(entry.path), expected = entry.document!;
      if (!this.current() || actual.file.path !== entry.path || actual.version !== expected.version || actual.content !== expected.content || actual.hasBom !== expected.hasBom) throw new Error("A physical saved context or link input changed. No note was created; refresh and review its inferred defaults again.");
    }
  }
  close(): void { this.retired = true; this.refs.splice(0).forEach(ref => ref.emitter.offref(ref)); }
}
