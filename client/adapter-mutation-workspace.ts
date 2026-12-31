import type { App } from "./app";
import type { AdapterOperationRequest } from "./adapter-operations";
import { adapterPathVisible } from "./adapter-operations";
import { TFile } from "./vault";
import { FileView, TextFileView } from "./views";
import type { WorkspaceFileMutation } from "./workspace";
import { requireCleanRemovalSources } from "./file-removal-model";

/** Raw adapter namespace changes do not rewrite links or implicitly save unrelated editors. */
export async function mutateAdapterWorkspace(app: App, request: AdapterOperationRequest, mutation: WorkspaceFileMutation): Promise<void> {
  const vault=app.vault,workspace=app.workspace,root=vault.rootPath,owner=vault.getAdapterOwner();
  const operation=await vault.prepareAdapterOperation(request),review=operation.review;
  const sources=vault.adapterSourceEntries(review),files=sources.filter((file):file is TFile=>file instanceof TFile);
  const source=sources.find(entry=>entry.path.toLowerCase()===review.path.toLowerCase())?.path??review.path;
  const renamed=review.operation==="rename"&&review.newPath!==review.path;
  const retaining=renamed&&Boolean(review.newPath&&adapterPathVisible(review.newPath));
  const removing=review.operation!=="mkdir"&&review.operation!=="copy"&&!retaining&&!(review.operation==="rename"&&review.newPath===review.path);
  const paths=new Map(files.map(file=>[file,file.path]));
  const stages:{current():boolean;commit():Promise<void>;rollback():void}[]=[];
  let acknowledged=false;
  const current=():void=>{
    operation.current();
    if(app.vault!==vault||app.workspace!==workspace||vault.rootPath!==root||vault.getAdapterOwner()!==owner||app.changingVault||!workspace.ownsFileMutation(mutation))throw new Error("The adapter operation's workspace or selection changed.");
    for(const[file,path]of paths)if(file.path!==path||vault.getFileByPath(path)!==file)throw new Error("An affected adapter file changed in the workspace.");
    if(removing)requireCleanRemovalSources(app,files);
    if(retaining){
      for(const file of files){
        const path=paths.get(file)!,stored=review.files.find(entry=>entry.path===review.path+path.slice(source.length));
        const session=workspace.sessions.get(path);
        if(session&&(session.isSaving||session.isReloading||session.document.version!==stored?.version))throw new Error("Reload the affected stored file before renaming it; its open draft was retained: "+path);
        const target=review.newPath!+path.slice(source.length),extension=target.split("/").at(-1)!.split(".").slice(1).at(-1)?.toLowerCase()??"";
        for(const leaf of workspace.leaves())if(leaf.view instanceof FileView&&leaf.view.file===file){
          if(!leaf.view.canAcceptExtension(extension))throw new Error("Close views that cannot accept the new extension before renaming this adapter path.");
          if(leaf.view instanceof TextFileView&&(leaf.view.isSaving||leaf.view.savedDocument?.version!==stored?.version))throw new Error("Reload the affected stored text file before renaming it; its draft was retained: "+path);
        }
      }
    }
    for(const stage of stages)if(!stage.current())throw new Error("An affected adapter view changed before the storage operation.");
  };
  try{
    current();
    if(removing){for(const file of files){stages.push(await workspace.prepareFileRemoval(file));current();}}
    current();const result=await operation.commit();acknowledged=true;
    const changes=vault.acceptAdapterNamespace(review,result),errors:unknown[]=[];
    for(const stage of stages){try{await stage.commit();}catch(error){errors.push(error)}}
    for(const move of changes.renamed)if(move.file instanceof TFile){
      const entry=result.snapshot.files.find(entry=>entry.path===move.file.path);
      if(!entry){errors.push(new Error("The acknowledged adapter target is missing from its inventory."));continue;}
      try{workspace.acceptFileRename(move.file,move.oldPath,entry,[]);app.metadataCache.acceptFileMutation(move.file,move.oldPath,entry);}catch(error){errors.push(error)}
      for(const leaf of workspace.leaves())if(leaf.view instanceof FileView&&leaf.view.file===move.file){try{await leaf.view.onRename(move.file);}catch(error){errors.push(error)}}
    }
    for(const entry of changes.removed)if(entry instanceof TFile){try{app.metadataCache.acceptFileMutation(entry,entry.path,null);}catch(error){errors.push(error)}}
    try{await vault.refreshAdapterConfiguration(review);}catch(error){errors.push(error)}
    try{operation.current();vault.publishAdapterChanges(changes,review);workspace.trigger("file-open",workspace.getActiveFile());await vault.notifyAdapterInventory();await app.notifyEditor();operation.current();}catch(error){errors.push(error)}
    if(errors.length)throw new AggregateError(errors,"Adapter storage changed, but one or more view, configuration or inventory updates failed. Inspect source and destination before retrying.");
  }catch(error){
    if(!acknowledged)for(const stage of stages)stage.rollback();
    throw error;
  }
}
