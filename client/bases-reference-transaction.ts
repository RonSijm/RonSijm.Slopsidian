import type { App } from "./app";
import type { VaultFileEdit } from "./contracts";
import { getVaultSourceEpoch } from "./contracts";
import { TextFileView } from "./views";
import { planBaseReferenceRewrite, type BaseReferenceChange } from "./bases-reference-rewrite";
import { BaseDocument } from "./bases-model";
import { hasBaseReferenceBlocks, rewriteBaseMarkdownReferences } from "./bases-reference-markdown";

export interface BaseReferenceBatch {
  readonly edits: readonly (VaultFileEdit & { version: string })[];
  /** Synchronous intent, provider, configuration and affected-draft check. */
  current(): void;
  /** Recheck every observed version before the existing aggregate writer runs. */
  revalidate(): Promise<void>;
}
type Change = Exclude<BaseReferenceChange, { kind: "formula" }>;
/** Prepare only. FileManager retains its single existing expected-version
 * move/edit transaction and its acknowledged-document adoption path. */
export async function prepareBaseReferenceEdits(app: App, change: Change, intent: () => boolean = () => true, priorEdits: readonly VaultFileEdit[] = []): Promise<BaseReferenceBatch> {
  const vault = app.vault, workspace = app.workspace, files = vault.getFiles(), inline = new Set(app.metadataCache.getDocuments().filter(entry => entry.document.file.extension.toLowerCase() === "md" && hasBaseReferenceBlocks(entry.text)).map(entry => entry.document.file.path));
  const bases = files.filter(file => (file.extension.toLowerCase() === "base" || inline.has(file.path)) && !(change.kind === "property" && app.metadataCache.isUserIgnored(file.path)));
  if (!bases.length) { const current = (): void => { if (!intent()) throw new Error("The reference update owner changed."); }; return { edits: [], current, async revalidate() { current(); } }; }
  if (bases.length > 256 || files.length > 10000) throw new Error("Bases reference updates support 256 base files and a complete catalog of at most 10,000 files. No files were changed.");
  if (vault.lazy && !vault.indexComplete) throw new Error("Wait for the complete vault catalog before rewriting Bases references.");
  const root = vault.rootPath, owner = vault.getAdapterOwner(), config = vault.configDir, epoch = getVaultSourceEpoch(), ignore = app.metadataCache.getUserIgnoreKey(), edits: (VaultFileEdit & { version: string })[] = [];
  const observed: { file: typeof bases[number]; path: string; version: string }[] = [], identities = new Map(files.map(file => [file, file.path]));
  const current = (): void => {
    if (!intent() || app.vault !== vault || app.workspace !== workspace || !root || vault.rootPath !== root || vault.getAdapterOwner() !== owner || vault.configDir !== config || getVaultSourceEpoch() !== epoch || app.changingVault || vault.readOnly || app.metadataCache.getUserIgnoreKey() !== ignore) throw new Error("The vault, provider, configuration or Bases reference owner changed. No new reference transaction was submitted.");
    if (vault.getFiles().length !== identities.size) throw new Error("The complete file catalog changed during Bases reference planning.");
    for (const [file, path] of identities) if (file.path !== path || vault.getFileByPath(path) !== file) throw new Error("The file catalog changed during Bases reference planning: " + path);
    for (const edit of edits) {
      const session = workspace.sessions.get(edit.path); if (session?.dirty || session?.isSaving || session?.isReloading) throw new Error("A Bases reference update would replace an unsaved or pending draft: " + edit.path);
      for (const leaf of workspace.leaves()) if (leaf.view instanceof TextFileView && leaf.view.file?.path === edit.path && (leaf.view.hasUnsavedChanges || leaf.view.isSaving)) throw new Error("A Bases source draft changed. Save or reload it before updating references: " + edit.path);
    }
  };
  current(); let total = 0;
  const planningChange = change.kind === "property" ? { ...change, files: files.map(file => ({ path: file.path })), unrenamedFiles: files.filter(file => file.extension.toLowerCase() === "md" && app.metadataCache.isUserIgnored(file.path)).map(file => file.path) } : change;
  for (const file of bases) {
    const path = file.path, before = await vault.getFileInfo(file); current();
    const document = await vault.readDocument(path); current();
    const after = await vault.getFileInfo(file); current();
    if (!before.version || before.root !== root || after.root !== root || before.file.path !== path || document.file.path !== path || after.file.path !== path || before.version !== document.version || before.version !== after.version) throw new Error("A base changed while its reference source was read: " + path);
    total += document.content.length; if (total > 8 * 1024 * 1024) throw new Error("Bases reference source exceeds the supported 8 MiB aggregate review limit.");
    let content: string;
    try {
      const prior = priorEdits.find(edit => edit.path === path); if (prior && prior.version !== document.version) throw new Error("The composed Markdown edit no longer matches the saved version.");
      const source = prior?.content ?? document.content, reference = planningChange.kind === "files" ? { ...planningChange, sourcePath: path } : planningChange;
      if (file.extension.toLowerCase() === "md") content = rewriteBaseMarkdownReferences(source, reference);
      else { const model = new BaseDocument(source); content = planBaseReferenceRewrite(source, model.views[0].name, reference).source; }
    }
    catch (error) { throw new Error("Cannot prove a source-preserving Bases reference update in “" + path + "”: " + (error instanceof Error ? error.message : String(error))); }
    observed.push({ file, path, version: document.version });
    if (content !== (priorEdits.find(edit => edit.path === path)?.content ?? document.content)) edits.push({ path, version: document.version, content }); current();
  }
  return { edits: Object.freeze(edits), current, async revalidate() { current(); for (const source of observed) { const currentInfo = await vault.getFileInfo(source.file); current(); if (currentInfo.root !== root || currentInfo.file.path !== source.path || currentInfo.version !== source.version) throw new Error("A base's saved version changed after reference review: " + source.path); } current(); } };
}
