import type { App } from "./app";
import { TFile, TFolder, type FolderManifestEntry } from "./vault";
import type { WorkspaceFileMutation } from "./workspace";

export type FileRemovalMode = "vault" | "system" | "permanent";
export interface FileRemovalReceipt { path: string; kind: "file" | "folder"; mode: FileRemovalMode; storedPath: string | null }
export interface ReviewedFileRemoval {
  version?: string;
  manifest?: readonly FolderManifestEntry[];
  folders?: readonly string[];
  current: (mutation: WorkspaceFileMutation) => boolean;
  acknowledged: (receipt: FileRemovalReceipt) => void;
}

/** Review never saves a selected draft, and an unrelated dirty view does not block removal. */
export function requireCleanRemovalSources(app: App, files: readonly TFile[]): void {
  const selected=new Set(files);
  for(const file of files){const session=app.workspace.sessions.get(file.path);if(session&&(session.dirty||session.isSaving||session.isReloading))throw new Error('Save or reload the selected file "'+file.path+'" before reviewing removal. Its draft was retained.');}
  for(const leaf of app.workspace.leaves()){
    const view=leaf.view as {file?:TFile;hasUnsavedChanges?:boolean;isDirty?:boolean;isSaving?:boolean;isReloading?:boolean};
    if(view.file&&selected.has(view.file)&&(view.hasUnsavedChanges||view.isDirty||view.isSaving||view.isReloading))throw new Error('Save or reload the selected file "'+view.file.path+'" before reviewing removal. Its draft was retained.');
  }
}

export function removalFolders(folder: TFolder): string[] {
  return folder.vault.getAllLoadedFiles().filter((file):file is TFolder=>file instanceof TFolder&&file.path.startsWith(folder.path+"/")).map(file=>file.path).sort();
}

export function sameRemovalFolders(left:readonly string[],right:readonly string[]):boolean{return left.length===right.length&&left.every((path,i)=>path===right[i])}
export function sameRemovalManifest(left:readonly FolderManifestEntry[],right:readonly FolderManifestEntry[]):boolean{
  const versions=new Map(left.map(item=>[item.path,item.version]));return versions.size===left.length&&left.length===right.length&&right.every(item=>versions.get(item.path)===item.version);
}
