import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {before, after, test} from 'node:test';
import {build} from 'esbuild';
import {readFile, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {root} from './host.mjs';

class NodeFixture {
 constructor(tag='div',markup=''){this.tagName=tag.toUpperCase();this.markup=markup;this.attrs=new Map();this.dataset={};this.childNodes=[];this.parentElement=null;this.className='';this.hidden=false;this.disabled=false;this.listeners=new Map();this.ownerDocument=document;this.isConnected=true;this.style={};this.textContent='';this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ')},contains:name=>this.className.split(/\s+/).includes(name),remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ')},toggle:(name,force)=>{const add=force??!this.classList.contains(name);if(add)this.classList.add(name);else this.classList.remove(name);return add}}}
 get children(){return this.childNodes}get firstChild(){return this.childNodes[0]??null}get firstElementChild(){return this.firstChild}get childElementCount(){return this.childNodes.length}get nextSibling(){const a=this.parentElement?.childNodes??[],i=a.indexOf(this);return a[i+1]??null}get attributes(){return[...this.attrs].map(([localName,value])=>({localName,value}))}
 setAttribute(name,value){this.attrs.set(name,String(value));if(name==='id')this.id=String(value)}getAttribute(name){return this.attrs.get(name)??null}removeAttribute(name){this.attrs.delete(name)}
 append(...nodes){for(const n of nodes){n.remove();n.parentElement=this;this.childNodes.push(n)}}appendChild(n){this.append(n);return n}
 prepend(...nodes){for(const n of nodes)n.remove();this.childNodes.unshift(...nodes);for(const n of nodes)n.parentElement=this}
 insertBefore(n,next){n.remove();const i=next?this.childNodes.indexOf(next):this.childNodes.length;if(i<0)throw Error('Unknown sibling');this.childNodes.splice(i,0,n);n.parentElement=this;return n}
 removeChild(n){const i=this.childNodes.indexOf(n);if(i<0)throw Error('Unknown child');this.childNodes.splice(i,1);n.parentElement=null;return n}
 remove(){if(this.parentElement)this.parentElement.removeChild(this)}replaceChildren(...nodes){for(const n of[...this.childNodes])n.remove();this.append(...nodes)}replaceWith(n){const p=this.parentElement;if(!p)throw Error('Detached replacement');p.insertBefore(n,this);this.remove()}
 scrollIntoView(options){this.lastScrollIntoView=options}
 cloneNode(deep){const n=this instanceof SvgFixture?new SvgFixture():new NodeFixture(this.tagName,this.markup);n.className=this.className;n.textContent=this.textContent;for(const[k,v]of this.attrs)n.setAttribute(k,v);if(deep)n.append(...this.childNodes.map(child=>child.cloneNode(true)));return n}
 querySelector(selector){if(selector===':scope > .workspace-leaf-content')return this.childNodes.find(n=>n.classList.contains('workspace-leaf-content'))??null;return this.querySelectorAll(selector)[0]??null}
 querySelectorAll(selector){const nodes=this.childNodes.flatMap(n=>[n,...n.querySelectorAll('*')]);if(selector==='*')return nodes;if(selector==='symbol[id]')return nodes.filter(n=>n.tagName==='SYMBOL'&&n.id);if(selector==='parsererror')return[];return nodes.filter(n=>selector.startsWith('.')&&n.classList.contains(selector.slice(1)))}
 addEventListener(type,fn){const list=this.listeners.get(type)??[];list.push(fn);this.listeners.set(type,list)}removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)??[]).filter(v=>v!==fn))}dispatch(type,event={}){for(const fn of this.listeners.get(type)??[])fn({target:this,stopPropagation(){},preventDefault(){},...event})}focus(){document.activeElement=this}
}
class SvgFixture extends NodeFixture {constructor(){super('svg');this.namespaceURI='http://www.w3.org/2000/svg'}}
const previous=Object.fromEntries(['document','DOMParser','SVGSVGElement','__chromeSanitize','fetch'].map(key=>[key,globalThis[key]]));
const document={baseURI:'https://fixture.invalid/ui/',activeElement:null,createElement:tag=>new NodeFixture(tag),createElementNS:(_ns,tag)=>tag==='svg'?new SvgFixture():new NodeFixture(tag),importNode:(node,deep)=>node.cloneNode(deep)};
globalThis.SVGSVGElement=SvgFixture;
globalThis.DOMParser=class {parseFromString(source,type){assert.equal(type,'image/svg+xml');const doc=new NodeFixture('document');for(const match of source.matchAll(/<symbol\b([^>]*)>([\s\S]*?)<\/symbol>/g)){const symbol=new NodeFixture('symbol');for(const attr of match[1].matchAll(/([\w-]+)="([^"]*)"/g))symbol.setAttribute(attr[1],attr[2]);symbol.append(new NodeFixture('path',match[2]));doc.append(symbol)}return doc}};
globalThis.__chromeSanitize=source=>{const svg=new SvgFixture();svg.setAttribute('viewBox','0 0 100 100');svg.append(new NodeFixture('path',source));return{childElementCount:1,firstElementChild:svg}};
let directory,api,sprite,legacy;const spritePath='src/RonSijm.Slopsidian/wwwroot/lucide-icons.svg',legacyPath='src/RonSijm.Slopsidian/wwwroot/icons.svg',markup=svg=>svg?.childNodes.map(n=>n.markup).join('');
before(async()=>{[sprite,legacy]=await Promise.all([readFile(join(root,spritePath),'utf8'),readFile(join(root,legacyPath),'utf8')]);globalThis.fetch=async url=>({ok:true,text:async()=>url.pathname.endsWith('/lucide-icons.svg')?sprite:legacy.replace('</svg>','<symbol id="fixture-fallback" viewBox="0 0 24 24"><path d="M1 1h2"/></symbol></svg>')});await mkdir(join(root,'.runtime'),{recursive:true});directory=await mkdtemp(join(root,'.runtime','ui-chrome-tests-'));const output=join(directory,'feature.mjs');await build({stdin:{contents:'export * from "./client/icons";export {MenuItem} from "./client/menu";export {Workspace,WorkspaceLeaf,WorkspaceTabs,WorkspaceSplit,WorkspaceSidedock,WorkspaceWindow} from "./client/workspace";export {ItemView,FileView} from "./client/views";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[{name:'inert-custom-svg',setup(b){b.onResolve({filter:/^dompurify$/},()=>({path:'dompurify',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default {sanitize:source=>globalThis.__chromeSanitize(source)}'}))}}]});api=await import(pathToFileURL(output).href);globalThis.document=document});
after(async()=>{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value}if(directory){assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/ui-chrome-tests-[^/]+$/);await rm(directory,{recursive:true})}});

test('Preload icon references use the canonical sprite with explicit legacy aliases and do not reinterpret explicit Lucide names',()=>{
 for(const[name,id]of[['settings','settings'],['new-note','square-pen'],['command','square-terminal'],['more','ellipsis-vertical'],['lucide-command','command'],['lucide-edit','square-pen']]){assert.equal(api.iconSpriteReference(name),'lucide-icons.svg#'+id);const svg=api.icon(name);assert.equal(svg.getAttribute('viewBox'),'0 0 24 24');assert.equal(svg.firstChild.getAttribute('href'),'lucide-icons.svg#'+id)}
});
test('Loading both real sprites keeps all 33 canonical Lucide collisions intact and returns independent clones',async()=>{
 const ids=value=>[...value.matchAll(/<symbol\b[^>]*id="([^"]+)"/g)].map(m=>m[1]),canonical=new Set(ids(sprite)),overlap=ids(legacy).filter(name=>canonical.has(name));assert.equal(overlap.length,33);const pending=api.loadBuiltinIcons();assert.equal(api.loadBuiltinIcons(),pending);await pending;
 for(const id of overlap){const symbol=[...new DOMParser().parseFromString(sprite,'image/svg+xml').querySelectorAll('symbol[id]')].find(s=>s.id===id),first=api.getIcon('lucide-'+id),second=api.getIcon('lucide-'+id);assert.ok(first);assert.equal(markup(first),symbol.firstChild.markup,'Canonical glyph: '+id);assert.notEqual(first,second);assert.equal(first.classList.contains('lucide-'+id),true);first.childNodes[0].markup='modified clone';assert.notEqual(markup(api.getIcon('lucide-'+id)),'modified clone')}
});
test('Unprefixed custom IDs retain priority while explicit Lucide names cannot be claimed by custom or fallback icons',()=>{
 api.addIcon('settings','<path d="M7 7h1"/>');api.addIcon('lucide-settings','<path d="M9 9h1"/>');api.addIcon('own-plugin-icon','<path d="M3 3h1"/>');assert.match(markup(api.getIcon('settings')),/M7 7/);assert.doesNotMatch(markup(api.getIcon('lucide-settings')),/M7 7|M9 9/);assert.match(markup(api.getIcon('own-plugin-icon')),/M3 3/);assert.equal(api.getIcon('lucide-new-note'),null);assert.equal(api.getIcon('lucide-fixture-fallback'),null);api.removeIcon('settings');api.removeIcon('lucide-settings');api.removeIcon('own-plugin-icon');assert.equal(markup(api.getIcon('settings')),markup(api.getIcon('lucide-settings')));assert.equal(api.getIcon('own-plugin-icon'),null);
});
test('Legacy aliases and a noncolliding fallback remain usable without inventing Lucide-prefixed fallback IDs',()=>{
 for(const[name,id]of[['new-note','square-pen'],['close','x'],['sync','refresh-cw'],['command','square-terminal'],['collapse','chevrons-down-up'],['outline','list'],['links','link-2'],['edit','square-pen']]){assert.equal(markup(api.getIcon(name)),markup(api.getIcon('lucide-'+id)),name);assert.equal(api.iconSpriteReference(name),'lucide-icons.svg#'+id)}assert.notEqual(markup(api.getIcon('command')),markup(api.getIcon('lucide-command')));assert.match(markup(api.getIcon('fixture-fallback')),/M1 1h2/);assert.equal(api.iconSpriteReference('fixture-fallback'),'icons.svg#fixture-fallback');const ids=api.getIconIds();assert.ok(ids.includes('lucide-settings'));assert.ok(ids.includes('fixture-fallback'));assert.equal(ids.includes('lucide-fixture-fallback'),false);assert.equal(new Set(ids).size,ids.length);
 const button=document.createElement('button'),old=document.createElement('span');button.append(old);api.setIcon(button,'lucide-settings');assert.equal(button.children.length,1);assert.notEqual(button.firstChild,old);assert.equal(button.firstChild.getAttribute('aria-hidden'),'true');
});
test('Every host DesktopIcon call resolves to a real canonical symbol and its explicit legacy mappings agree with the JS renderer',async()=>{
 const source=await readFile(join(root,'src/RonSijm.Slopsidian/Components/DesktopIcon.razor'),'utf8'),home=await readFile(join(root,'src/RonSijm.Slopsidian/Components/Pages/Home.razor'),'utf8'),tree=await readFile(join(root,'src/RonSijm.Slopsidian/Components/FileTree.razor'),'utf8'),ids=new Set([...sprite.matchAll(/<symbol\b[^>]*id="([^"]+)"/g)].map(m=>m[1])),aliases=new Map();assert.match(source,/lucide-icons\.svg#\{IconId\}/);assert.doesNotMatch(source,/(?<!lucide-)icons\.svg#\{Name\}/);for(const match of source.matchAll(/((?:"[^"]+"(?:\s+or\s+)?)+)\s*=>\s*"([^"]+)"/g))for(const name of match[1].matchAll(/"([^"]+)"/g)){assert.ok(ids.has(match[2]));aliases.set(name[1],match[2]);assert.equal(api.iconSpriteReference(name[1]),'lucide-icons.svg#'+match[2])}assert.ok(aliases.has('command')&&aliases.has('new-note')&&aliases.has('close'));for(const match of(home+tree).matchAll(/<DesktopIcon\s+Name="([^"]+)"/g)){const id=aliases.get(match[1])??match[1].replace(/^lucide-/,'');assert.ok(ids.has(id),'Host icon '+match[1]+' must use a canonical symbol')}
});

function workspaceFixture(){
 const workspace=Object.create(api.Workspace.prototype),events=[],app={vault:{readOnly:false},changingVault:false,commands:{executeCommandById:id=>events.push(id)},saveAll(){throw Error('Chrome must not save documents')}};app.workspace=workspace;Object.assign(workspace,{app,tabDrag:{installLeaf(){},installGroup(){}},setActiveLeaf(leaf){workspace.activeLeaf=leaf},activateLeaf:async leaf=>{workspace.activeLeaf=leaf},navigate:async(_leaf,direction)=>events.push(direction),closeLeaf:async leaf=>events.push('close:'+leaf.id),layoutChanged:()=>events.push('layout')});const main=new api.WorkspaceSplit(workspace,null),side=Object.assign(Object.create(api.WorkspaceSidedock.prototype),{parent:null,workspace}),group=new api.WorkspaceTabs(workspace,main,'chrome-tabs'),leaf=new api.WorkspaceLeaf(workspace,group,'chrome-owner');group.children.push(leaf);workspace.activeLeaf=leaf;
 return{workspace,events,main,side,group,leaf};
}
test('Workspace tab chrome follows each view type/icon without replacing a same-view favicon on ordinary header updates',()=>{
 const f=workspaceFixture();assert.equal(f.leaf.tabHeaderEl.dataset.type,'empty');class CustomView extends api.ItemView{getViewType(){return'webviewer'}getDisplayText(){return'Title Ω'}}const view=new CustomView(f.leaf);view.icon='globe';f.leaf.view=view;f.leaf.mountView();f.leaf.updateHeader();assert.equal(f.leaf.tabHeaderEl.dataset.type,'webviewer');assert.equal(f.leaf.tabHeaderInnerIconEl.firstChild.classList.contains('lucide-globe'),true);const favicon=document.createElement('img');f.leaf.tabHeaderInnerIconEl.replaceChildren(favicon);f.leaf.updateHeader();f.leaf.pinned=true;f.leaf.updateHeader();assert.equal(f.leaf.tabHeaderInnerIconEl.firstChild,favicon);assert.equal(f.leaf.tabHeaderEl.getAttribute('aria-label'),'Title Ω (pinned)');view.icon='file';f.leaf.updateHeader();assert.notEqual(f.leaf.tabHeaderInnerIconEl.firstChild,favicon);assert.equal(f.leaf.tabHeaderInnerIconEl.firstChild.classList.contains('lucide-file'),true);assert.equal(f.leaf.view,view);assert.deepEqual(f.events,[]);
});
test('Docked chrome retains exact leaf-owned action nodes and listeners when switching roots; options remain last without source writes',async()=>{
 const f=workspaceFixture(),sourceOwner={doc:{text:'Exact earlier dirty Source Ω'},saved:{content:'Saved Source',version:'v1',hasBom:true},history:{undo:3,redo:1}},calls=[];class ActionsView extends api.ItemView{getViewType(){return'file-properties'}getDisplayText(){return'File properties'}}const view=new ActionsView(f.leaf);view.icon='list';view.sourceOwner=sourceOwner;const add=view.addAction('plus','Add property',()=>calls.push('add')),pin=view.addAction('pin','Pin properties',()=>calls.push('pin'));f.leaf.view=view;f.leaf.mountView();f.leaf.updateHeader();const actions=view.actionsEl,options=f.leaf.optionsButton,header=view.headerEl;assert.equal(header.childNodes.at(-1),options);assert.equal(header.childNodes.at(-2),actions);assert.equal(add.parentElement,actions);assert.equal(pin.parentElement,actions);f.group.render();assert.equal(f.group.containerEl.dataset.workspaceRegion,'main');f.group.parent=f.side;f.group.render();assert.equal(f.group.containerEl.dataset.workspaceRegion,'sidebar');assert.equal(f.leaf.view,view);assert.equal(view.actionsEl,actions);assert.equal(view.headerEl,header);assert.equal(options.parentElement,header);assert.equal(add.parentElement,actions);assert.equal(pin.parentElement,actions);add.dispatch('click');pin.dispatch('click');await Promise.resolve();assert.deepEqual(calls,['add','pin']);assert.equal(view.sourceOwner,sourceOwner);assert.equal(sourceOwner.doc.text,'Exact earlier dirty Source Ω');assert.deepEqual(sourceOwner.history,{undo:3,redo:1});assert.deepEqual(f.events,[]);f.group.parent=f.main;f.group.render();assert.equal(f.group.containerEl.dataset.workspaceRegion,'main');assert.equal(view.actionsEl,actions);
});

test('Caption reservation remains stable after the tab scrollport shrinks and follows the outer pane after resize, movement and popout exclusion',()=>{
 const oldWindow=globalThis.window,oldFrame=globalThis.requestAnimationFrame,frames=[];
 try{
  globalThis.window={innerWidth:1388};globalThis.requestAnimationFrame=callback=>{frames.push(callback);return frames.length};
  const main={},floating=Object.create(api.WorkspaceWindow.prototype),bounds={top:-2,right:1388};
  const edgeHeader=document.createElement('div');
  // A real margin shortens the header itself; it must not make eligibility oscillate.
  edgeHeader.getBoundingClientRect=()=>({top:bounds.top,right:bounds.right-(edgeHeader.classList.contains('has-window-controls')?40:0)});
  const edge={headerEl:edgeHeader,containerEl:{getBoundingClientRect:()=>({...bounds})},getRoot:()=>main};
  const leftHeader=document.createElement('div'),lowerHeader=document.createElement('div'),popoutHeader=document.createElement('div');
  leftHeader.getBoundingClientRect=()=>({top:-2,right:700});lowerHeader.getBoundingClientRect=()=>({top:200,right:1388});
  const left={headerEl:leftHeader,containerEl:{getBoundingClientRect:()=>({top:-2,right:700})},getRoot:()=>main};
  const lower={headerEl:lowerHeader,containerEl:{getBoundingClientRect:()=>({top:200,right:1388})},getRoot:()=>main};
  popoutHeader.classList.add('has-window-controls');
  const popout={headerEl:popoutHeader,containerEl:{getBoundingClientRect(){throw Error('A separate window must not use the main caption reservation')}},getRoot:()=>floating};
  const owner={groups:()=>[edge,left,lower,popout]},refresh=()=>{api.Workspace.prototype.updateCaptionSpacing.call(owner);assert.equal(frames.length,1);frames.shift()()};
  const states=[];for(let i=0;i<3;i++){refresh();states.push(edgeHeader.classList.contains('has-window-controls'))}
  assert.deepEqual(states,[true,true,true],'Shrinking the scrollport must not repeatedly add/remove its reserved space');
  assert.equal(leftHeader.classList.contains('has-window-controls'),false);assert.equal(lowerHeader.classList.contains('has-window-controls'),false);assert.equal(popoutHeader.classList.contains('has-window-controls'),false);
  globalThis.window.innerWidth=1600;refresh();assert.equal(edgeHeader.classList.contains('has-window-controls'),false);
  bounds.right=1600;refresh();assert.equal(edgeHeader.classList.contains('has-window-controls'),true);
  bounds.top=45;refresh();assert.equal(edgeHeader.classList.contains('has-window-controls'),false);
  bounds.top=0;bounds.right=0;refresh();assert.equal(edgeHeader.classList.contains('has-window-controls'),false);
 }finally{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldFrame===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=oldFrame}
});

test('The caption/sidebar safe area reduces the tab scrollport instead of placing overflowed tabs behind an overlay',async()=>{
 const css=await readFile(join(root,'src/RonSijm.Slopsidian/wwwroot/app.css'),'utf8');
 const blocks=[...css.matchAll(/\.workspace-tab-header-container\.has-window-controls\s*\{([^}]+)\}/g)];assert.ok(blocks.length);
 const declarations=Object.fromEntries(blocks.at(-1)[1].split(';').filter(value=>value.includes(':')).map(value=>{const i=value.indexOf(':');return[value.slice(0,i).trim(),value.slice(i+1).trim()]}));
 assert.equal(declarations['margin-inline-end'],'calc(var(--shell-caption-space) + 40px)','Padding alone is inside the horizontally scrollable area');
 assert.equal(declarations['padding-inline-end'],'8px');
 // Browser and native-caption examples use the same reserved outer edge. A
 // right-aligned last tab and its drag point remain entirely before the toggle.
 for(const captionWidth of [0,145]){const viewport=1388,paneLeft=849,paneWidth=539,reserved=captionWidth+40,scrollportRight=paneLeft+paneWidth-reserved,toggleLeft=viewport-captionWidth-40,lastTab={left:scrollportRight-70,right:scrollportRight};assert.equal(scrollportRight,toggleLeft);assert.ok(lastTab.left+35<toggleLeft);assert.ok(lastTab.right<=toggleLeft)}
});

test('Native custom Backlinks and Outgoing links glyphs fill actual menu icon holders with their exact four-path geometry',async()=>{
 await api.loadBuiltinIcons();
 const expected={"links-coming-in":"aa798d5da1b95493207b7cf1a0075e0dac3ea2d721766cd54f6362712ecab59a","links-going-out":"c42324815120e205f60495e81d23ba907fe9f42bcdfa3c74f9f1a342c3d2ff27"};
 for(const[name,hash]of Object.entries(expected)){
  const svg=api.getIcon(name);assert.ok(svg,'The native custom identifier must resolve after bootstrap: '+name);assert.equal(svg.getAttribute('viewBox'),'0 0 24 24');
  assert.equal(svg.getAttribute('fill'),'none');assert.equal(svg.getAttribute('stroke'),'currentColor');assert.equal(svg.getAttribute('stroke-width'),'2');assert.equal(svg.getAttribute('aria-hidden'),'true');
  assert.equal((markup(svg).match(/<path /g)??[]).length,4);assert.equal(createHash('sha256').update(markup(svg)).digest('hex'),hash,'Exact retained1.15.1 path payload: '+name);
  assert.equal(api.iconSpriteReference(name),'icons.svg#'+name);assert.ok(api.getIconIds().includes(name));assert.equal(api.getIcon('lucide-'+name),null,'The native custom ID must not pretend to be a Lucide icon');
  const item=new api.MenuItem().setTitle(name==='links-coming-in'?'Backlinks':'Outgoing links').setIcon(name).onClick(()=>{});
  const holder=item.dom.querySelector('.menu-item-icon'),rendered=holder?.firstElementChild;assert.ok(rendered instanceof SvgFixture,'The real menu gutter owns a rendered SVG');assert.notEqual(rendered,svg);
  assert.equal(createHash('sha256').update(markup(rendered)).digest('hex'),hash);assert.equal(rendered.getAttribute('aria-hidden'),'true');
  rendered.childNodes[0].markup='modified holder clone';assert.equal(createHash('sha256').update(markup(api.getIcon(name))).digest('hex'),hash,'A rendered menu cannot mutate the registered template');
 }
});
