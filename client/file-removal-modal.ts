import type { CapturedFileMove } from "./file-move";
import { FileRemovalOperation } from "./file-removal";
import type { FileRemovalMode } from "./file-removal-model";
import { Modal } from "./ui";

const opened=new WeakMap<Document,SelectedFilesRemovalModal>();
export function openSelectedFilesRemoval(captured:CapturedFileMove):void{
  const previous=opened.get(captured.document);if(previous?.operation.pending)throw new Error("Wait for the current removal to finish.");previous?.close();
  const modal=new SelectedFilesRemovalModal(captured);opened.set(captured.document,modal);
  try{modal.open(captured.document)}catch(error){if(opened.get(captured.document)===modal)opened.delete(captured.document);throw error}
}

/** Separate review and confirmation default to recoverable vault trash on every opening. */
export class SelectedFilesRemovalModal extends Modal {
  readonly operation:FileRemovalOperation;
  private readonly mode:HTMLSelectElement;
  private readonly acknowledge:HTMLInputElement;
  private readonly acknowledgement:HTMLLabelElement;
  private readonly preview:HTMLUListElement;
  private readonly progress:HTMLDivElement;
  private readonly status:HTMLParagraphElement;
  private readonly reviewButton:HTMLButtonElement;
  private readonly confirmButton:HTMLButtonElement;
  private readonly cancelButton:HTMLButtonElement;
  private task:Promise<void>|null=null;
  private release:(()=>void)|null=null;
  constructor(private readonly captured:CapturedFileMove){
    super(captured.app);const doc=captured.document;
    this.setTitle("Remove "+captured.entries.length+(captured.entries.length===1?" item":" items"));this.containerEl.dataset.selectedFilesRemoval="";this.modalEl.classList.add("selected-files-removal-modal");
    const explanation=doc.createElement("p");explanation.textContent="Review the complete selection before removing saved contents. Selected folder descendants are included once. Selected dirty files must be saved or reloaded; unrelated drafts stay unsaved.";
    const label=doc.createElement("label");label.textContent="Removal method ";this.mode=doc.createElement("select");this.mode.dataset.fileRemovalMode="";this.mode.setAttribute("aria-label","Removal method");
    for(const[value,title]of [["vault","Vault trash (.trash)"],...(this.app.vault.supportsSystemTrash?[["system","System trash (Recycle Bin)"]]:[]),["permanent","Delete permanently"]]){const option=doc.createElement("option");option.value=value;option.textContent=title;this.mode.append(option)}label.append(this.mode);
    const recovery=doc.createElement("p");recovery.className="setting-item-description";recovery.textContent="Vault trash keeps saved bytes and folder structure. Folders and binary attachments currently require manual recovery from .trash; Recover trash notes supports Markdown notes only. Permanent deletion bypasses both trash locations.";
    this.acknowledgement=doc.createElement("label");this.acknowledge=doc.createElement("input");this.acknowledge.type="checkbox";this.acknowledge.dataset.fileRemovalAcknowledge="";this.acknowledgement.append(this.acknowledge,doc.createTextNode(" I understand that permanent deletion cannot be undone or recovered from trash."));
    this.preview=doc.createElement("ul");this.preview.dataset.fileRemovalPreview="";
    this.progress=doc.createElement("div");this.progress.dataset.fileRemovalProgress="";this.progress.setAttribute("role","status");
    this.status=doc.createElement("p");this.status.dataset.fileRemovalStatus="";this.status.setAttribute("role","status");
    const buttons=doc.createElement("div");buttons.className="modal-button-container";
    const button=(name:string,title:string):HTMLButtonElement=>{const b=doc.createElement("button");b.type="button";b.dataset.fileRemovalAction=name;b.textContent=title;buttons.append(b);return b};
    this.reviewButton=button("review","Review removal");this.confirmButton=button("confirm","Move items to vault trash");this.cancelButton=button("cancel","Cancel");this.confirmButton.className="mod-warning";
    this.operation=new FileRemovalOperation(captured,()=>this.isOpen&&this.containerEl.isConnected&&this.containerEl.ownerDocument===doc&&[...doc.querySelectorAll(".modal-container")].at(-1)===this.containerEl,()=>this.showProgress());
    this.mode.addEventListener("change",()=>{this.operation.invalidate();this.acknowledge.checked=false;this.preview.replaceChildren();this.status.textContent="Review the remaining selection for this removal method.";this.render()});
    this.acknowledge.addEventListener("change",()=>this.render());
    this.reviewButton.addEventListener("click",()=>this.run(async()=>{
      this.status.textContent="Reading current saved versions…";const plans=await this.operation.review(this.selectedMode());this.preview.replaceChildren();
      for(const plan of plans){const row=doc.createElement("li");row.textContent=plan.entry.path+" → "+this.destination();this.preview.append(row)}
      this.status.textContent=plans.length+(plans.length===1?" saved item reviewed. ":" saved items reviewed. ")+"Confirmation is required; nothing was removed.";
    }));
    this.confirmButton.addEventListener("click",()=>this.run(async()=>{
      const result=await this.operation.confirm(this.selectedMode(),this.acknowledge.checked);this.showProgress();
      this.status.textContent=result.error??"All reviewed removals were acknowledged.";
      if(!result.error&&result.remaining===0)super.close();
    }));this.cancelButton.addEventListener("click",()=>this.close());
    this.contentEl.append(explanation,label,recovery,this.acknowledgement,this.preview,this.progress,this.status,buttons);this.render();
  }
  override onOpen():void{this.release=this.app.registerLeaveGuard(async()=>{this.operation.retire();await this.task;this.close()})}
  override onClose():void{this.operation.retire();this.release?.();this.release=null;if(opened.get(this.captured.document)===this)opened.delete(this.captured.document)}
  override close():void{if(!this.task&&!this.operation.pending)super.close()}
  private selectedMode():FileRemovalMode{return this.mode.value as FileRemovalMode}
  private destination():string{return this.mode.value==="vault"?"vault trash (.trash)":this.mode.value==="system"?"system trash":"permanent deletion"}
  private showProgress():void{
    this.progress.replaceChildren();for(const receipt of this.operation.completed.values()){const row=this.captured.document.createElement("p");row.dataset.removalSource=receipt.path;row.dataset.removalStoredPath=receipt.storedPath??"";row.textContent="Removed: "+receipt.path+" → "+(receipt.storedPath??(receipt.mode==="system"?"system trash":"permanent deletion"));this.progress.append(row)}
  }
  private render():void{
    const pending=!!this.task||this.operation.pending;this.containerEl.setAttribute("aria-busy",String(pending));this.mode.disabled=this.acknowledge.disabled=this.reviewButton.disabled=this.cancelButton.disabled=pending;
    this.acknowledgement.hidden=this.mode.value!=="permanent";
    this.confirmButton.textContent=this.operation.completed.size?"Confirm remaining removals":this.mode.value==="permanent"?"Delete items permanently":this.mode.value==="system"?"Move items to system trash":"Move items to vault trash";
    this.confirmButton.disabled=pending||!this.operation.canConfirm||this.operation.reviewedMode!==this.mode.value||this.mode.value==="permanent"&&!this.acknowledge.checked;
  }
  private run(action:()=>Promise<void>):void{
    if(this.task)return;const task=Promise.resolve().then(action).catch(error=>{this.status.textContent=error instanceof Error?error.message:String(error)});this.task=task;this.render();
    void task.finally(()=>{if(this.task===task)this.task=null;this.render()});
  }
}
