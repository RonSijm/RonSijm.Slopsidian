import type { App } from "./app";
import { reportError } from "./dom";
import { ExplorerSelection, MAX_EXPLORER_SELECTION, type ExplorerSelectionItem } from "./file-explorer-model";
import { selectedFilesMenu } from "./file-selection-menu";
import { iconButton } from "./icons";
import type { Menu } from "./menu";
import { TAbstractFile, TFolder } from "./vault";
import { EXPLORER_FILE_DRAG, currentExplorerNoteDrag, retireExplorerNoteDrag, type ExplorerNoteDrag } from "./explorer-note-drag";
import { beginMixedExplorerDrag, captureExplorerDropTarget, eligibleExplorerDropFolder, explorerFileDropAction } from "./explorer-file-drag";
import { SidebarTreeKeyboard } from "./sidebar-tree-keyboard";
import { fileTreeEditableTarget, fileTreeTypeaheadKey, FileTreeTypeahead } from "./file-tree-keyboard";

const LEGACY_NOTE_DRAG = "application/x-slopsidian-selected-notes";

/** Selection belongs to the existing Razor tree; its rows and normal open handlers are retained. */
export class SidebarFileSelection {
  private mode = false;
  private nativeMode = false;
  private epoch = 0;
  private readonly selection = new ExplorerSelection<TAbstractFile>({singular:"file or folder",plural:"files and folders"});
  private readonly controls: HTMLElement;
  private readonly count: HTMLElement;
  private readonly actions: HTMLButtonElement;
  private readonly clear: HTMLButtonElement;
  private context: Menu | null = null;
  private focused: HTMLElement | null = null;
  private readonly navigation: SidebarTreeKeyboard;
  private typeahead?: FileTreeTypeahead<TAbstractFile>;
  private stamp: (()=>boolean) | null = null;
  private readonly written = new Map<HTMLElement,Map<string,string|null>>();
  private drag: ExplorerNoteDrag | null = null;
  private dragRows: HTMLElement[] = [];
  private hover: {drag:ExplorerNoteDrag;row:HTMLElement;folder:TFolder;timer:ReturnType<typeof setTimeout>|null;cleanup:()=>void} | null = null;
  constructor(private readonly app: App,private readonly tree: HTMLElement,host: HTMLElement,private readonly owner: ()=>boolean){
    const doc=tree.ownerDocument;
    this.navigation=new SidebarTreeKeyboard(app,tree,()=>!this.mode&&this.targetOwned()&&!app.workspace.isChangingFiles);
    this.controls=doc.createElement("div");this.controls.className="file-explorer-selection-controls sidebar-file-selection-controls";this.controls.hidden=true;
    this.controls.setAttribute("role","group");this.controls.setAttribute("aria-label","Selected file actions");
    this.actions=iconButton("more","Selected file actions",event=>this.showMenu(event));this.actions.dataset.sidebarSelectionAction="actions";
    this.clear=iconButton("close","Clear file selection",()=>{this.epoch++;this.selection.clear();if(this.nativeMode)this.setNativeMode(false);this.sync()});this.clear.dataset.sidebarSelectionAction="clear";
    const exit=iconButton("x","Exit file selection",()=>this.setMode(false));exit.dataset.sidebarSelectionAction="exit";
    this.count=doc.createElement("div");this.count.className="file-explorer-selection-status";this.count.setAttribute("role","status");this.count.setAttribute("aria-live","polite");
    this.controls.append(this.actions,this.clear,exit,this.count);host.append(this.controls);
    tree.addEventListener("click",event=>{
      if(!this.targetOwned()||this.mode&&!this.current())return;const row=this.row(event.target);if(!row)return;
      if(row.tagName==="SUMMARY"&&event.target instanceof Element&&event.target.closest("svg")){this.epoch++;return}
      if(!this.mode||this.nativeMode){
        const file=this.file(row);if(!file)return;this.epoch++;
        const result=this.selection.pointer(this.items(),{path:file.path,file},{altKey:event.altKey,shiftKey:event.shiftKey,ctrlKey:event.ctrlKey,metaKey:event.metaKey,active:this.app.workspace.getActiveFile()===file});
        if(!result.handled){if(this.nativeMode)this.setNativeMode(false);return;}
        event.preventDefault();event.stopImmediatePropagation();this.setNativeMode(this.selection.size>0);this.focused=row;this.sync();if(result.message)this.count.textContent=result.message;row.focus();return;
      }
      event.preventDefault();event.stopImmediatePropagation();this.choose(row,event.ctrlKey||event.metaKey,event.shiftKey);
    },true);
    tree.addEventListener("contextmenu",event=>{if(!this.mode||!this.current())return;const row=this.row(event.target);if(!row)return;event.preventDefault();event.stopImmediatePropagation();const file=this.file(row);if(file&&!this.selection.has(file.path,file))this.choose(row);this.showMenu(event)},true);
    tree.addEventListener("keydown",event=>{
      if(!this.mode&&this.targetOwned()&&!event.defaultPrevented&&!event.altKey&&!event.isComposing&&!fileTreeEditableTarget(event.target)&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="a"){
        event.preventDefault();event.stopImmediatePropagation();this.epoch++;const error=this.selection.chooseAll(this.items());this.setNativeMode(this.selection.size>0);this.sync();if(error)this.count.textContent=error;return;
      }
      if(this.mode)this.key(event)
    },true);
    tree.addEventListener("focusin",event=>{if(!this.mode||!this.current())return;const row=this.row(event.target);if(row){this.focused=row;this.sync()}});
    tree.addEventListener("focusout",event=>{if(!(event.relatedTarget instanceof Node)||!tree.contains(event.relatedTarget))this.typeahead?.reset()});
    tree.addEventListener("compositionstart",()=>this.typeahead?.reset());
    tree.addEventListener("dragstart",event=>{
      const row=this.row(event.target);if(!this.mode&&(!row||!(this.file(row) instanceof TFolder)))return;
      if(!row||!event.dataTransfer||!this.beginDrag(row,event.dataTransfer))event.preventDefault();else event.stopImmediatePropagation();
    },true);
    tree.addEventListener("dragover",event=>{
      const transfer=event.dataTransfer;if(!transfer?.types.some(type=>type===EXPLORER_FILE_DRAG||type===LEGACY_NOTE_DRAG))return;
      event.preventDefault();const row=this.row(event.target)??(event.target===tree?tree:null),folder=row&&this.dropFolder(row);transfer.dropEffect=folder?transfer.types.includes(EXPLORER_FILE_DRAG)?explorerFileDropAction(event):"move":"none";
      if(row&&folder)this.hoverFolder(row,folder);else this.clearHover();
    },true);
    tree.addEventListener("dragleave",event=>{if(this.hover&&(!(event.relatedTarget instanceof Node)||!this.hover.row.contains(event.relatedTarget)))this.clearHover()},true);
    tree.addEventListener("drop",event=>{
      const transfer=event.dataTransfer;if(!transfer?.types.some(type=>type===EXPLORER_FILE_DRAG||type===LEGACY_NOTE_DRAG))return;
      event.preventDefault();event.stopImmediatePropagation();const row=this.row(event.target)??(event.target===tree?tree:null);if(row)this.drop(row,transfer,explorerFileDropAction(event));else{retireExplorerNoteDrag(app);this.clearHover()}
    },true);
    tree.addEventListener("dragend",()=>this.clearDrag(),true);
    doc.addEventListener("keydown",event=>{if(event.key!=="Escape"||event.isComposing)return;const active=currentExplorerNoteDrag(app);if(active&&(this.drag===active||this.hover?.drag===active)){event.preventDefault();event.stopPropagation();retireExplorerNoteDrag(app)}},true);
    doc.defaultView?.addEventListener("blur",()=>{this.clearDrag();this.typeahead?.reset()});doc.addEventListener("visibilitychange",()=>{if(doc.hidden){this.clearDrag();this.typeahead?.reset()}});
  }
  get enabled(): boolean { return this.mode; }
  retireDrag(): void { this.clearDrag(); }
  setMode(enabled: boolean): void {
    if(enabled&&!this.owner())return;
    this.typeahead?.reset();if(enabled)this.navigation.pause();
    this.clearDrag();
    this.epoch++;this.context?.hide();this.context=null;this.selection.clear();this.mode=enabled;this.nativeMode=false;
    if(enabled){
      this.stamp=this.captureOwner();
    }else{
      this.stamp=null;this.restore();this.focused=null;
      this.navigation.resume();
    }
    this.tree.dataset.filesSelectionMode=String(enabled);this.sync();
  }
  private captureOwner():()=>boolean{
    const vault=this.app.vault,root=vault.rootPath,node=vault.getRoot(),adapter=vault.adapter,adapterOwner=vault.getAdapterOwner(),configDir=vault.configDir,plugin=this.app.core.getPluginById("file-explorer"),doc=this.tree.ownerDocument,win=doc.defaultView;
    return()=>this.app.vault===vault&&vault.rootPath===root&&vault.getRoot()===node&&vault.adapter===adapter&&vault.getAdapterOwner()===adapterOwner&&vault.configDir===configDir&&this.app.core.getPluginById("file-explorer")===plugin&&this.tree.ownerDocument===doc&&doc.defaultView===win&&Boolean(win)&&!win?.closed;
  }
  private setNativeMode(enabled:boolean):void{
    if(enabled){if(!this.mode){this.navigation.pause();this.stamp=this.captureOwner();}this.mode=true;this.nativeMode=true;}
    else if(this.nativeMode){this.mode=false;this.nativeMode=false;this.stamp=null;this.restore();this.navigation.resume();}
    this.tree.dataset.filesSelectionMode=String(this.mode);
  }
  retireOffers(): void { this.epoch++; }
  reset(): void { this.navigation.reset();this.setMode(false); }
  private current(): boolean { return this.mode&&this.owner()&&Boolean(this.stamp?.())&&this.tree.isConnected&&this.tree.checkVisibility(); }
  private targetOwned(): boolean {const win=this.tree.ownerDocument.defaultView;return this.owner()&&this.tree.isConnected&&this.tree.checkVisibility()&&Boolean(win)&&!win?.closed;}
  private beginDrag(row: HTMLElement,transfer: DataTransfer): boolean {
    this.clearDrag();if(!(this.mode?this.current():this.targetOwned())||this.app.vault.readOnly||this.app.workspace.isChangingFiles)return false;
    const file=this.file(row);if(!file||this.mode&&!this.selection.has(file.path,file)||!this.mode&&!(file instanceof TFolder))return false;
    const selectedMode=this.mode,plan=this.mode?this.selection.snapshot(this.items()):{revision:this.epoch,items:[{path:file.path,file}]};if(typeof plan==="string"){this.count.textContent=plan;return false}
    const epoch=this.epoch,stamp=this.stamp??this.captureOwner();let drag:ExplorerNoteDrag|null=null;
    const current=():boolean=>this.mode===selectedMode&&this.epoch===epoch&&stamp()&&this.targetOwned()&&(!selectedMode||this.current());
    drag=beginMixedExplorerDrag(this.app,transfer,{source:this,plan,document:this.tree.ownerDocument,
      gestureCurrent:()=>this.drag===drag&&current()&&(!selectedMode||this.selection.current(plan,this.items()))&&this.tree.contains(row),
      leaseCurrent:current,
      refused:message=>{if(this.epoch===epoch&&(this.mode?this.current():this.targetOwned()))this.count.textContent=message}});
    if(!drag)return false;this.drag=drag;this.dragRows=selectedMode?this.rows().filter(row=>{const file=this.file(row);return file&&this.selection.has(file.path,file)}):[row];
    for(const entry of this.dragRows)entry.classList.add("is-note-dragging");drag.cleanups.add(()=>{if(this.drag===drag)this.clearDrag()});return true;
  }
  private clearHover(): void {
    const hover=this.hover;this.hover=null;if(!hover)return;
    if(hover.timer!==null)clearTimeout(hover.timer);hover.drag.cleanups.delete(hover.cleanup);hover.row.classList.remove("is-note-drop-target","is-root-drop-target");
  }
  private clearDrag(): void {
    const drag=this.drag??this.hover?.drag;this.drag=null;
    if(drag)retireExplorerNoteDrag(this.app,drag);this.clearHover();for(const row of this.dragRows)row.classList.remove("is-note-dragging");this.dragRows=[];
  }
  private dropFolder(row: HTMLElement): TFolder|null {
    const drag=currentExplorerNoteDrag(this.app),folder=row===this.tree?this.app.vault.getRoot():this.file(row);
    return drag&&this.targetOwned()&&!this.app.workspace.isChangingFiles&&folder instanceof TFolder&&eligibleExplorerDropFolder(this.app,drag,folder)?folder:null;
  }
  private hoverFolder(row: HTMLElement,folder:TFolder): void {
    const drag=currentExplorerNoteDrag(this.app);if(!drag||this.dropFolder(row)!==folder){this.clearHover();return}
    if(this.hover?.drag===drag&&this.hover.row===row&&this.hover.folder===folder)return;this.clearHover();
    const hover={drag,row,folder,timer:null as ReturnType<typeof setTimeout>|null,cleanup:()=>{if(this.hover===hover)this.clearHover()}};this.hover=hover;drag.cleanups.add(hover.cleanup);row.classList.add("is-note-drop-target");
    if(row===this.tree){row.classList.add("is-root-drop-target");return}
    if(row.tagName!=="SUMMARY"||(row.parentElement as HTMLDetailsElement).open||!folder.children.length)return;
    hover.timer=setTimeout(()=>{hover.timer=null;if(this.hover!==hover||currentExplorerNoteDrag(this.app)!==drag||this.dropFolder(row)!==folder)return;(row.parentElement as HTMLDetailsElement).open=true;this.sync()},750);
  }
  private drop(row: HTMLElement,transfer:DataTransfer,action:"move"|"copy"="move"): boolean {
    const drag=currentExplorerNoteDrag(this.app),folder=this.dropFolder(row);
    const current=folder?captureExplorerDropTarget(this.app,folder,this.tree,()=>this.targetOwned()):()=>false;
    const accepted=Boolean(drag&&folder&&transfer.getData(drag.mime??LEGACY_NOTE_DRAG)===drag.token&&(!drag.acceptDrop||drag.acceptDrop(folder,current,action)));
    retireExplorerNoteDrag(this.app);this.clearHover();if(!accepted||!drag||!folder)return false;
    const operation=Promise.resolve().then(()=>{if(!current())return;drag.review(folder,current)});this.app.workspace.track(operation).catch(reportError);return true;
  }
  private row(target: EventTarget|null): HTMLElement|null {
    if(!(target instanceof Element))return null;
    const row=target.closest<HTMLElement>("button[data-note-path],summary.nav-folder-title");return row&&this.tree.contains(row)?row:null;
  }
  private path(row: HTMLElement): string { return row.dataset.notePath??row.parentElement?.dataset.folderPath??""; }
  private file(row: HTMLElement): TAbstractFile|null { const file=this.app.vault.getAbstractFileByPath(this.path(row));return file&&!(file instanceof TFolder&&file.isRoot())?file:null; }
  private rows(): HTMLElement[] { return [...this.tree.querySelectorAll<HTMLElement>("button[data-note-path],summary.nav-folder-title")].filter(row=>row.checkVisibility()&&this.file(row)); }
  private items(): ExplorerSelectionItem<TAbstractFile>[] { return this.rows().flatMap(row=>{const file=this.file(row);return file?[{path:file.path,file}]:[]}); }
  private choose(row: HTMLElement,toggle=false,range=false): void {
    if(!this.current())return;const file=this.file(row);if(!file)return;
    this.epoch++;this.focused=row;const error=this.selection.choose(this.items(),{path:file.path,file},toggle,range);this.sync();if(error)this.count.textContent=error;row.focus();
  }
  private write(row: HTMLElement,name: string,value: string|null): void {
    let attributes=this.written.get(row);if(!attributes){attributes=new Map();this.written.set(row,attributes)}if(!attributes.has(name))attributes.set(name,row.getAttribute(name));
    if(row.getAttribute(name)!==value){if(value===null)row.removeAttribute(name);else row.setAttribute(name,value)}
  }
  private restore(): void {
    for(const[row,attributes]of this.written){for(const[name,value]of attributes){if(value===null)row.removeAttribute(name);else row.setAttribute(name,value)}row.classList.remove("is-selected");delete row.dataset.sidebarFileSelected}this.written.clear();
  }
  sync(): void {
    if(this.mode&&(!this.owner()||!this.stamp?.())){this.setMode(false);return}
    this.controls.hidden=!this.mode;if(!this.mode){this.navigation.sync();for(const row of this.rows())if(this.file(row) instanceof TFolder)this.write(row,"draggable",String(!this.app.vault.readOnly&&!this.app.workspace.isChangingFiles&&this.targetOwned()));if(this.drag&&!this.drag.current())this.clearDrag();return}
    const rows=this.rows(),present=new Set(rows);this.selection.reconcile(this.items());
    if(!this.focused||!present.has(this.focused))this.focused=rows[0]??null;
    this.write(this.tree,"role","tree");this.write(this.tree,"aria-multiselectable","true");
    for(const row of rows){
      const file=this.file(row)!,selected=this.selection.has(file.path,file);this.write(row,"role","treeitem");this.write(row,"aria-selected",String(selected));this.write(row,"tabindex",row===this.focused?"0":"-1");
      let level=1,parent=row.parentElement;while(parent&&parent!==this.tree){if(parent.classList.contains("nav-folder-children"))level++;parent=parent.parentElement}this.write(row,"aria-level",String(level));
      if(row.tagName==="SUMMARY")this.write(row,"aria-expanded",file instanceof TFolder&&file.children.length?String((row.parentElement as HTMLDetailsElement).open):null);
      this.write(row,"draggable",String(selected&&!this.app.vault.readOnly&&!this.app.workspace.isChangingFiles&&this.current()));
      row.classList.toggle("is-selected",selected);row.dataset.sidebarFileSelected=String(selected);
    }
    this.actions.disabled=this.clear.disabled=!this.selection.size||!this.current();
    this.count.textContent=this.selection.size+(this.selection.size===1?" file or folder":" files and folders")+" selected (up to "+MAX_EXPLORER_SELECTION+"). "+(this.nativeMode?"Alt toggles; Shift adds a visible range. Click another entry to browse. ":"Ctrl/⌘ or Space toggles; Shift selects a visible range. ")+"Right-click or use Selected file actions to copy, move, rename or review removal. Drag onto a folder or empty tree space to review a move; hold Ctrl to review copies (Option on macOS). Empty space targets the vault root. Folder arrows keep browsing.";
    if(this.drag&&!this.drag.current())this.clearDrag();
  }
  private showMenu(event: MouseEvent): void {
    if(!this.current())return;const plan=this.selection.snapshot(this.items());if(typeof plan==="string"){this.count.textContent=plan;return}
    this.epoch++;const epoch=this.epoch;this.context?.hide();
    try{
      const menu=this.context=selectedFilesMenu(this.app,plan.items.map(item=>item.file),this.tree.ownerDocument,()=>this.current()&&this.epoch===epoch);
      if(event.type==="contextmenu")menu.showAtMouseEvent(event);else{const r=this.actions.getBoundingClientRect();menu.showAtPosition({x:r.left,y:r.bottom},this.tree.ownerDocument)}
    }catch(error){reportError(error)}
  }
  private key(event: KeyboardEvent): void {
    if(!this.current()||event.altKey||event.isComposing||event.keyCode===229||event.defaultPrevented||fileTreeEditableTarget(event.target)){this.typeahead?.reset();return}
    const row=this.row(event.target),rows=this.rows(),index=row?rows.indexOf(row):-1;let target:HTMLElement|undefined;
    if(fileTreeTypeaheadKey(event)){
      const entries=rows.flatMap(element=>{const file=this.file(element);return file?[{file,path:file.path,label:element.querySelector("span")?.textContent??file.name}]:[]});
      const match=(this.typeahead??=new FileTreeTypeahead()).search(event.key,entries,row?this.path(row):null);event.preventDefault();event.stopImmediatePropagation();
      if(match){target=rows.find(element=>this.file(element)===match.file&&this.path(element)===match.path);if(target){this.focused=target;this.sync();target.focus();target.scrollIntoView({block:"nearest",inline:"nearest"})}}return;
    }
    this.typeahead?.reset();
    if(event.key==="Escape"){event.preventDefault();event.stopImmediatePropagation();if(this.selection.size){this.epoch++;this.selection.clear();if(this.nativeMode)this.setNativeMode(false);this.sync()}else this.setMode(false);return}
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="a"){event.preventDefault();event.stopImmediatePropagation();this.epoch++;const error=this.selection.chooseAll(this.items());this.sync();if(error)this.count.textContent=error;return}
    if(row&&(event.key==="ContextMenu"||event.key==="F10"&&event.shiftKey)){event.preventDefault();event.stopImmediatePropagation();const file=this.file(row);if(file&&!this.selection.has(file.path,file))this.choose(row);const r=row.getBoundingClientRect();this.showMenu(new MouseEvent("contextmenu",{clientX:r.left,clientY:r.bottom}));return}
    if(row&&(event.key===" "||event.key==="Enter")){event.preventDefault();event.stopImmediatePropagation();this.choose(row,event.ctrlKey||event.metaKey||event.key===" "&&!event.shiftKey,event.shiftKey);return}
    if(event.key==="ArrowDown")target=rows[Math.min(index+1,rows.length-1)];else if(event.key==="ArrowUp")target=rows[Math.max(index-1,0)];else if(event.key==="Home")target=rows[0];else if(event.key==="End")target=rows.at(-1);
    else if(row&&event.key==="ArrowRight"&&row.tagName==="SUMMARY"){
      const folder=row.parentElement as HTMLDetailsElement;if(row.getAttribute("aria-expanded")==="false"){this.epoch++;folder.open=true;this.sync()}else if(row.getAttribute("aria-expanded")==="true"&&Number(rows[index+1]?.getAttribute("aria-level"))>Number(row.getAttribute("aria-level")))target=rows[index+1];
    }else if(row&&event.key==="ArrowLeft"){
      if(row.tagName==="SUMMARY"&&row.getAttribute("aria-expanded")==="true"){this.epoch++;(row.parentElement as HTMLDetailsElement).open=false;this.sync()}
      else target=row.closest(".nav-folder-children")?.parentElement?.querySelector<HTMLElement>(":scope > summary")??undefined;
    }else return;
    event.preventDefault();event.stopImmediatePropagation();if(target){if(event.shiftKey)this.choose(target,event.ctrlKey||event.metaKey,true);else{this.focused=target;this.sync();target.focus()}}
  }
}

