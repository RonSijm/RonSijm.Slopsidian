import type { App } from "./app";
import { getBrowserHost } from "./contracts";
import type { CapturedFileMove } from "./file-move";
import { requireCleanRemovalSources, removalFolders, sameRemovalFolders, sameRemovalManifest, type FileRemovalMode, type FileRemovalReceipt } from "./file-removal-model";
import { MAX_EXPLORER_SELECTION } from "./file-explorer-model";
import { TFile, TFolder, type FolderManifestEntry } from "./vault";
import type { WorkspaceFileMutation } from "./workspace";

type Entry=CapturedFileMove["entries"][number];
export interface ReviewedRemovalSource { readonly entry:Entry;readonly version?:string;readonly manifest?:readonly FolderManifestEntry[];readonly folders?:readonly string[] }
export interface FileRemovalOutcome { readonly completed:readonly FileRemovalReceipt[];readonly remaining:number;readonly error:string|null;readonly retired:boolean }

/** Review/confirmation owns no alternate storage implementation. Each real FileManager acknowledgement is retained first. */
export class FileRemovalOperation {
  readonly completed=new Map<Entry,FileRemovalReceipt>();
  pending=false;
  private plans:readonly ReviewedRemovalSource[]|null=null;
  private mode:FileRemovalMode="vault";
  private retired=false;
  private mutation:WorkspaceFileMutation|undefined;
  private readonly host=getBrowserHost();
  constructor(readonly captured:CapturedFileMove,private readonly owned:()=>boolean,private readonly acknowledged:()=>void=()=>{}){}
  get app():App{return this.captured.app}
  get remaining():Entry[]{return this.captured.entries.filter(entry=>!this.completed.has(entry))}
  get reviewed():readonly ReviewedRemovalSource[]|null{return this.plans}
  get reviewedMode():FileRemovalMode{return this.mode}
  get canConfirm():boolean{return !this.pending&&!!this.plans&&this.remaining.length>0&&this.current()}
  private supported(mode:FileRemovalMode):boolean{return mode==="vault"||mode==="permanent"||mode==="system"&&this.app.vault.supportsSystemTrash}
  current(mutation?:WorkspaceFileMutation):boolean{
    if(this.retired)return false;
    const current=this.owned()&&getBrowserHost()===this.host&&this.captured.current(mutation);
    if(!current)this.retired=true;return current;
  }
  retire():void{this.retired=true;this.plans=null}
  invalidate():void{this.plans=null;if(this.pending)this.retired=true}
  private requireCurrent():void{if(!this.current(this.mutation))throw new Error("The Files selection, source or owning window changed. Close this review and reopen its actions; completed removals are retained.")}
  private sourceFiles(entries:readonly Entry[]):TFile[]{return entries.flatMap(entry=>entry.file instanceof TFolder?this.app.vault.folderFiles(entry.file):[entry.file as TFile])}
  private clean(entries:readonly Entry[]):void{requireCleanRemovalSources(this.app,this.sourceFiles(entries))}
  private limits(entries:readonly Entry[]):void{
    const files=this.sourceFiles(entries),folders=entries.flatMap(entry=>entry.file instanceof TFolder?[entry.path,...removalFolders(entry.file)]:[]);
    const maximum=(this.host?128:512)*1024*1024;
    if(!entries.length||entries.length>MAX_EXPLORER_SELECTION||files.length>4096||files.length+folders.length>16384||files.reduce((sum,file)=>sum+file.stat.size,0)>maximum)
      throw new Error("Review up to 64 selected roots, 4,096 files, 16,384 entries and "+maximum/1024/1024+" MiB at a time. Nothing was removed.");
  }
  private verifySavedVersions(plan:ReviewedRemovalSource):void{
    const versions=plan.manifest??[{path:plan.entry.path,version:plan.version!}];
    for(const item of versions){const cached=this.app.metadataCache.getDocument(item.path),session=this.app.workspace.sessions.get(item.path);
      if(cached&&cached.document.version!==item.version||session&&session.document.version!==item.version)throw new Error('"'+item.path+'" changed on disk. Reload it before reviewing removal.');
    }
  }
  async review(mode:FileRemovalMode):Promise<readonly ReviewedRemovalSource[]>{
    if(this.pending)throw new Error("Wait for the current removal review.");
    this.pending=true;this.plans=null;
    try{
      this.requireCurrent();if(!this.supported(mode))throw new Error("This removal method is unavailable in the current host.");
      const entries=this.remaining;this.limits(entries);this.clean(entries);const plans:ReviewedRemovalSource[]=[];
      for(const entry of entries){
        this.requireCurrent();const plan:ReviewedRemovalSource=entry.file instanceof TFolder
          ?{entry,manifest:Object.freeze((await this.app.vault.folderManifest(entry.file)).map(item=>Object.freeze({...item}))),folders:Object.freeze(removalFolders(entry.file))}
          :{entry,version:(await this.app.vault.getFileInfo(entry.file as TFile)).version};
        this.requireCurrent();this.clean(entries);this.verifySavedVersions(plan);plans.push(Object.freeze(plan));
      }
      this.requireCurrent();this.mode=mode;this.plans=Object.freeze(plans);return this.plans;
    }finally{this.pending=false}
  }
  async confirm(mode:FileRemovalMode,permanentAcknowledged=false):Promise<FileRemovalOutcome>{
    if(this.pending)return this.outcome("Wait for the current removal.");
    this.pending=true;let preflight=false;
    try{
      this.requireCurrent();
      if(!this.plans||mode!==this.mode||!this.supported(mode)||!this.remaining.length)throw new Error("Review this complete remaining selection and removal method before confirming.");
      if(mode==="permanent"&&!permanentAcknowledged)throw new Error("Acknowledge that permanent deletion cannot be undone before confirming.");
      const plans=this.plans.filter(plan=>!this.completed.has(plan.entry)),entries=plans.map(plan=>plan.entry);this.limits(entries);this.clean(entries);
      // Revalidate the entire remaining group before its first mutation, not just one root at a time.
      for(const plan of plans){
        this.requireCurrent();
        if(plan.entry.file instanceof TFolder){
          const manifest=await this.app.vault.folderManifest(plan.entry.file);
          if(!plan.manifest||!plan.folders||!sameRemovalManifest(plan.manifest,manifest)||!sameRemovalFolders(plan.folders,removalFolders(plan.entry.file)))throw new Error("A reviewed folder changed. Review the remaining selection again; nothing else was removed.");
        }else if((await this.app.vault.getFileInfo(plan.entry.file as TFile)).version!==plan.version)throw new Error("A reviewed file changed. Review the remaining selection again; nothing else was removed.");
        this.requireCurrent();this.clean(entries);this.verifySavedVersions(plan);
      }
      preflight=true;
      for(const plan of plans){
        this.requireCurrent();this.clean(this.remaining);this.mutation=undefined;
        await this.app.fileManager.removeReviewedEntry(plan.entry.file,mode,{
          version:plan.version,manifest:plan.manifest,folders:plan.folders,
          current:mutation=>{this.mutation=mutation;return this.current(mutation)},
          acknowledged:receipt=>{
            if(receipt.path!==plan.entry.path||receipt.kind!==plan.entry.kind||receipt.mode!==mode||this.completed.has(plan.entry)
              ||mode==="vault"&&!receipt.storedPath?.startsWith(".trash/")||mode==="permanent"&&receipt.storedPath!==null)throw new Error("The removal acknowledgement differs from its reviewed source. Inspect both locations before retrying.");
            this.captured.acknowledgeRemoval(plan.entry);this.completed.set(plan.entry,Object.freeze({...receipt}));this.acknowledged();
          },
        });
        if(!this.completed.has(plan.entry))throw new Error("The removal response was not acknowledged. Inspect current locations before retrying.");
        this.mutation=undefined;
      }
      this.plans=null;return this.outcome(null);
    }catch(error){
      if(!preflight)this.plans=null;
      this.current(this.mutation);
      return this.outcome((this.completed.size?"Completed removals were retained and will not be repeated. ":"")+(error instanceof Error?error.message:String(error)));
    }finally{this.pending=false;this.mutation=undefined}
  }
  private outcome(error:string|null):FileRemovalOutcome{return{completed:[...this.completed.values()],remaining:this.remaining.length,error,retired:this.retired}}
}
