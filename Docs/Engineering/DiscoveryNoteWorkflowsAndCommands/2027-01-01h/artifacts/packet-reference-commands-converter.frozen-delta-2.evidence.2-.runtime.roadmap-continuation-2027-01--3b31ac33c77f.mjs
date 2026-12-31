import {readFile,writeFile,mkdir,cp}from'node:fs/promises';import{resolve,join}from'node:path';import{createHash}from'node:crypto';
const root=resolve('Code'),lane=join(root,'.runtime/roadmap-continuation-2027-01-01h/commands-converter');
await mkdir(join(lane,'composed/client'),{recursive:true});await mkdir(join(lane,'composed/tests'),{recursive:true});await mkdir(join(lane,'composed/preimage/client'),{recursive:true});await mkdir(join(lane,'composed/preimage/tests'),{recursive:true});
const hash=s=>createHash('sha256').update(s).digest('hex');
const replace=(s,a,b)=>{if(!s.includes(a)||s.indexOf(a)!==s.lastIndexOf(a))throw Error('Ambiguous/missing exact hunk: '+a.slice(0,110));return s.replace(a,b)};
function edits(a,b){const x=a.match(/[^\n]*\n|[^\n]+$/g)??[],y=b.match(/[^\n]*\n|[^\n]+$/g)??[],n=x.length,m=y.length,cols=m+1,dp=new Uint32Array((n+1)*cols);for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)dp[i*cols+j]=x[i]===y[j]?dp[(i+1)*cols+j+1]+1:Math.max(dp[(i+1)*cols+j],dp[i*cols+j+1]);let i=0,j=0,from=0,open=null;const out=[];while(i<n||j<m){if(i<n&&j<m&&x[i]===y[j]){if(open){out.push({...open,to:from});open=null}from+=x[i].length;i++;j++}else{open??={from,before:'',after:''};if(j<m&&(i===n||dp[i*cols+j+1]>=dp[(i+1)*cols+j]))open.after+=y[j++];else{open.before+=x[i];from+=x[i++].length}}}if(open)out.push({...open,to:from});return out.map(e=>({...e,prefix:a.slice(Math.max(0,e.from-180),e.from),suffix:a.slice(e.to,e.to+180)}))}
const originalPatches=[];
for(const path of ['client/app.ts','client/file-manager.ts','client/desktop-ui.ts','client/markdown.ts','tests/picker-modal-polish.test.mjs']){
 const oldPath=path==='tests/picker-modal-polish.test.mjs'?'preimage/picker-modal-polish.test.mjs':'preimage/'+path;
 const before=await readFile(join(lane,oldPath),'utf8'),after=await readFile(join(lane,path),'utf8');const list=edits(before,after);
 originalPatches.push({path,beforeSha256:hash(before),afterSha256:hash(after),edits:list});
 let main=await readFile(join(root,path),'utf8');await writeFile(join(lane,'composed/preimage',path),main);
 if(path==='client/desktop-ui.ts'){
  const nl=main.includes('\r\n')?'\r\n':'\n';
  main=replace(main,'import { captureFileMove } from "./file-move";','import { captureFileMove } from "./file-move";'+nl+'import { commandChoiceUnchanged, commandMatches, commandPaletteOrder, rememberCommandChoice } from "./command-palette-model";');
  main=replace(main,'  action: (newTab: PaneType) => Promise<void>;','  commandMatches?: readonly (readonly [number, number])[];'+nl+'  action: (newTab: PaneType) => Promise<void>;');
  main=replace(main,'    if (event.key === "ArrowDown" || event.key === "ArrowUp") {','    if (event.key === "Tab" && this.picker.dataset.picker === "commands") { event.preventDefault(); return; }'+nl+'    if (event.key === "ArrowDown" || event.key === "ArrowUp") {');
  const from=main.indexOf('    this.items = kind === "files"',main.indexOf('  openPicker(')),end=main.indexOf('    this.renderResults();',from);
  const a=after.indexOf('    const vault = this.app.vault, root = vault.rootPath, owner = kind ==='),z=after.indexOf('    this.renderResults();',a);if(Math.min(from,end,a,z)<0)throw Error('picker inventory anchors');
  main=main.slice(0,from)+after.slice(a,z)+main.slice(end);
  main=replace(main,'    const files = this.picker.dataset.picker === "files";','    const files = this.picker.dataset.picker === "files";'+nl+'    const commands = this.picker.dataset.picker === "commands";');
  main=replace(main,'    } else {'+nl+'      const recentOnly = this.picker.dataset.picker === "files" && !query;','    } else if (commands) {'+nl+'      this.visible = commandMatches(this.items, query).slice(0, 100).map(({ item, match }) => {'+nl+'        item.commandMatches = match.matches; return item;'+nl+'      });'+nl+'    } else {'+nl+'      const recentOnly = this.picker.dataset.picker === "files" && !query;');
  main=replace(main,'      const ranges = files ? item.switcherMatch?.matches ?? [] : pickerMatchRanges(ordinary ? `${item.name} ${item.detail}` : item.name, query);','      const ranges = commands ? item.commandMatches ?? [] : files ? item.switcherMatch?.matches ?? [] : pickerMatchRanges(ordinary ? `${item.name} ${item.detail}` : item.name, query);');
  main=replace(main,'      appendPickerText(name, item.name, ranges, files ? item.switcherNameOffset ?? 0 : 0);',[
   '      const colon = commands ? item.name.indexOf(": ") : -1;',
   '      if (colon >= 0) {',
   '        const prefix = document.createElement("span"); prefix.className = "suggestion-prefix";',
   '        appendPickerText(prefix, item.name.slice(0, colon + 2), ranges); name.append(prefix);',
   '        appendPickerText(name, item.name.slice(colon + 2), ranges, colon + 2);',
   '      } else { appendPickerText(name, item.name, ranges, files ? item.switcherNameOffset ?? 0 : 0); }'].join(nl));
  main=replace(main,'        pinned.textContent = "Pinned";','        if (commands) { pinned.classList.add("suggestion-flair"); pinned.setAttribute("aria-label", "Pinned"); pinned.append(icon("pin")); }'+nl+'        else { pinned.textContent = "Pinned"; }');
 }else if(path==='tests/picker-modal-polish.test.mjs'){
   for(const e of list){if(!e.before){if(e.from===before.length)main+=e.after;else main=replace(main,e.prefix+e.suffix,e.prefix+e.after+e.suffix)}else main=replace(main,e.before,e.after)}
 }else{
   for(const e of list){if(!e.before){const left=e.prefix,right=e.suffix;main=replace(main,left+right,left+e.after+right)}else main=replace(main,e.before,e.after)}
 }
 await writeFile(join(lane,'composed',path),main);
}
await writeFile(join(lane,'original-shared-patches.json'),JSON.stringify({scope:'Original-preimage palette/converter-only edits; use composed payload for the current Discovery-integrated Main. Main is not written.',files:originalPatches},null,2)+'\n');
const files=[];for(const path of ['client/app.ts','client/file-manager.ts','client/desktop-ui.ts','client/markdown.ts','tests/picker-modal-polish.test.mjs']){const before=await readFile(join(lane,'composed/preimage',path),'utf8'),after=await readFile(join(lane,'composed',path),'utf8');files.push({path,beforeSha256:hash(before),afterSha256:hash(after),edits:edits(before,after)});}
await writeFile(join(lane,'composed-shared-patches.json'),JSON.stringify({scope:'Exact edits against current Discovery-integrated Main preimages; no Main mutations.',files},null,2)+'\n');
console.log(JSON.stringify(files.map(({path,beforeSha256,afterSha256,edits})=>({path,beforeSha256,afterSha256,edits:edits.length}))));
