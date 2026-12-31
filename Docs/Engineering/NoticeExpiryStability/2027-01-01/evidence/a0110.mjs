import assert from 'node:assert/strict';
import {before,after,afterEach,test} from 'node:test';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
let mountNotice,syncNoticeLayout,Notice,directory;
before(async()=>{directory=await mkdtemp(join(process.cwd(),'.runtime/notice-layout-tests-'));const outfile=join(directory,'notice.mjs');await build({stdin:{contents:'export * from "./client/notice-layout";export {Notice} from "./client/ui";',resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',packages:'external',outfile,logLevel:'silent'});({mountNotice,syncNoticeLayout,Notice}=await import(pathToFileURL(outfile).href))});
after(async()=>{assert.ok(resolve(directory).startsWith(resolve('.runtime')+(process.platform==='win32'?'\\':'/')));await rm(directory,{recursive:true,force:true})});
const descriptors=new Map(['document','window'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
afterEach(()=>{for(const[k,v]of descriptors){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]}});

// Ownership/event model only. Browser smoke tests separately prove real layout, focus and iframe state.
class Element {
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.nodeType=1;this.ownerDocument=doc;this.parentElement=null;this.children=[];this.dataset={};this.attributes=new Map();this.classes=new Set();this.moveCalls=0;this.listeners=new Map();const values=new Map();this.style={getPropertyValue:k=>values.get(k)?.value??'',getPropertyPriority:k=>values.get(k)?.priority??'',setProperty:(k,v,priority='')=>values.set(k,{value:String(v),priority}),removeProperty:k=>{const before=values.get(k)?.value??'';values.delete(k);return before}};this.classList={add:(...v)=>v.forEach(x=>this.classes.add(x)),remove:(...v)=>v.forEach(x=>this.classes.delete(x)),contains:x=>this.classes.has(x)}}
 get childElementCount(){return this.children.filter(n=>n.nodeType===1).length}get isConnected(){return this===this.ownerDocument.body||!!this.parentElement?.isConnected}
 get open(){return this.attributes.has('open')}set open(v){v?this.setAttribute('open',''):this.attributes.delete('open')}
 set className(v){this.classes=new Set(v.split(/\s+/).filter(Boolean))}get className(){return[...this.classes].join(' ')}
 setAttribute(k,v){this.attributes.set(k,String(v))}getAttribute(k){return this.attributes.get(k)??null}
 appendChild(n){if(n===this||n.contains?.(this))throw Error('Hierarchy cycle');if(n.parentElement)n.parentElement.children=n.parentElement.children.filter(x=>x!==n);n.parentElement=this;n.ownerDocument=this.ownerDocument;this.children.push(n);return n}
 insertBefore(n,reference){if(reference===null)return this.appendChild(n);const index=this.children.indexOf(reference);assert.ok(index>=0);this.appendChild(n);this.children.pop();this.children.splice(index,0,n);return n}
 append(...nodes){for(const n of nodes)this.appendChild(typeof n==='string'?{nodeType:3,textContent:n,ownerDocument:this.ownerDocument,parentElement:null}:n)}
 moveBefore(n,reference){assert.equal(n.ownerDocument,this.ownerDocument);this.moveCalls++;return this.insertBefore(n,reference)}
 replaceChildren(...nodes){for(const n of this.children)n.parentElement=null;this.children=[];this.append(...nodes)}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null}
 contains(n){return n===this||this.children.some(c=>c.contains?.(n))}
 get textContent(){return this.children.map(n=>n.textContent).join('')}set textContent(v){this.replaceChildren(String(v))}
 matches(selector){return selector.split(',').some(s=>{s=s.trim();if(s==='dialog[open]')return this.tagName==='DIALOG'&&this.open;if(s==='dialog')return this.tagName==='DIALOG';return s.startsWith('.')&&this.classes.has(s.slice(1))})}
 closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)??null}
 all(){return this.children.filter(n=>n.nodeType===1).flatMap(n=>[n,...n.all()])}
 querySelectorAll(selector){return this.all().filter(n=>selector==='.modal-container > .modal'?n.classes.has('modal')&&n.parentElement?.classes.has('modal-container'):n.matches(selector))}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null}
 addEventListener(k,f){const s=this.listeners.get(k)??new Set();s.add(f);this.listeners.set(k,s)}
 click(){for(const f of this.listeners.get('click')??[])f()}
}
function fixture({noticeHeight=0,cap=220}={}){
 const observers=[],listeners=new Map(),timers=new Map(),cancelled=[],doc={activeElement:null};let nextTimer=0;
 const geometry={noticeHeight,cap};
 const win={closed:false,document:doc,getComputedStyle:node=>({height:String(Math.min(geometry.cap,Math.max(node.children.filter(child=>child.classes?.has('notice')).length*geometry.noticeHeight,Number.parseFloat(node.parentElement?.style.getPropertyValue('--notice-shelf-reserved-size')??'')||0)))+'px'}),MutationObserver:class{constructor(callback){this.callback=callback;this.disconnected=false;observers.push(this)}observe(body,options){this.body=body;this.options=options}disconnect(){this.disconnected=true}},addEventListener:(k,f)=>{const s=listeners.get(k)??new Set();s.add(f);listeners.set(k,s)},removeEventListener:(k,f)=>listeners.get(k)?.delete(f),setTimeout:(f,ms)=>{const id=++nextTimer;timers.set(id,{f,ms});return id},clearTimeout:id=>{cancelled.push(id);timers.delete(id)}};
 Object.assign(doc,{defaultView:win,createElement:tag=>new Element(tag,doc),addEventListener:win.addEventListener,removeEventListener:win.removeEventListener,querySelectorAll:s=>doc.body.querySelectorAll(s),querySelector:s=>doc.body.querySelector(s)});doc.body=new Element('body',doc);doc.activeElement=doc.body;
 return{doc,win,timers,cancelled,observers,geometry,emit:records=>{for(const o of observers)if(!o.disconnected)o.callback(records)},event:(k,event={})=>{for(const f of[...listeners.get(k)??[]])f(event)},node:(tag='div')=>doc.createElement(tag),modal:()=>{const wrap=doc.createElement('div'),modal=doc.createElement('div');wrap.className='modal-container';modal.className='modal';wrap.appendChild(modal);doc.body.appendChild(wrap);return{wrap,modal}}};
}
function notice(f,text='Literal <notice> Ω'){const n=f.node();n.className='notice';n.textContent=text;const release=mountNotice(f.doc,n);return{n,release,container:n.parentElement}}
test('one document keeps the same ordered live region, literal text and nodes',()=>{const f=fixture(),a=notice(f),b=notice(f,'Second');assert.equal(a.container,b.container);assert.deepEqual(a.container.children,[a.n,b.n]);assert.equal(a.n.textContent,'Literal <notice> Ω');assert.equal(a.container.getAttribute('aria-live'),'polite');assert.equal(a.container.parentElement,f.doc.body);a.release();a.release();assert.deepEqual(b.container.children,[b.n])});
test('a notice-free Modal is unchanged and does not create observers or a region',()=>{const f=fixture(),{modal}=f.modal();syncNoticeLayout(f.doc);assert.equal(modal.classList.contains('mod-has-notice-shelf'),false);assert.equal(f.observers.length,0);assert.equal(f.doc.querySelector('.notice-container'),null)});
test('existing and later notices share the active Modal shelf without recreating a message',()=>{const f=fixture(),a=notice(f),{modal}=f.modal();syncNoticeLayout(f.doc);const b=notice(f,'Later');assert.equal(a.container.parentElement,modal);assert.equal(b.container,a.container);assert.equal(modal.classList.contains('mod-has-notice-shelf'),true);assert.equal(modal.moveCalls,1);a.release();b.release();assert.equal(modal.classList.contains('mod-has-notice-shelf'),false);assert.equal(a.container.parentElement,f.doc.body)});
test('nested Modal close returns the same nodes to the preceding live owner',()=>{const f=fixture(),a=f.modal(),n=notice(f),b=f.modal();syncNoticeLayout(f.doc);assert.equal(n.container.parentElement,b.modal);syncNoticeLayout(f.doc,b.modal);b.wrap.remove();assert.equal(n.container.parentElement,a.modal);assert.equal(b.modal.classList.contains('mod-has-notice-shelf'),false);syncNoticeLayout(f.doc,a.modal);a.wrap.remove();assert.equal(n.container.parentElement,f.doc.body);assert.equal(n.n.textContent,'Literal <notice> Ω')});
test('a native dialog open/close moves the live region before top-layer clipping can hide it',()=>{const f=fixture(),n=notice(f),d=f.node('dialog');f.doc.body.appendChild(d);d.open=true;f.doc.activeElement=d;f.emit([{type:'attributes',target:d,oldValue:null}]);assert.equal(n.container.parentElement,d);d.open=false;f.event('close');assert.equal(n.container.parentElement,f.doc.body)});
test('native beforetoggle returns connected messages before immediate dialog removal',()=>{const f=fixture(),under=f.node('dialog'),top=f.node('dialog');under.open=true;top.open=true;f.doc.body.append(under,top);f.doc.activeElement=top;const n=notice(f);assert.equal(n.container.parentElement,top);f.event('beforetoggle',{target:top,newState:'closed'});assert.equal(top.open,true);assert.equal(n.container.parentElement,under);assert.equal(n.container.isConnected,true);assert.equal(under.moveCalls,1);assert.equal(top.classList.contains('mod-has-notice-shelf'),false);top.open=false;top.remove();assert.equal(n.container.isConnected,true);assert.equal(n.container.children[0],n.n)});
test('unrelated/opening toggles do not retire a notice owner and pagehide removes the close hook',()=>{const f=fixture(),d=f.node('dialog');d.open=true;f.doc.body.appendChild(d);const n=notice(f);f.event('beforetoggle',{target:d,newState:'open'});f.event('beforetoggle',{target:f.node('div'),newState:'closed'});assert.equal(n.container.parentElement,d);f.event('pagehide');f.event('beforetoggle',{target:d,newState:'closed'});assert.equal(n.container.parentElement,d)});
test('the last native dialog opened wins even when it occurs earlier in document order',()=>{const f=fixture(),a=f.node('dialog'),b=f.node('dialog');f.doc.body.append(a,b);b.open=true;f.doc.activeElement=b;const n=notice(f);a.open=true;f.doc.activeElement=a;f.emit([{type:'attributes',target:a,oldValue:null}]);assert.equal(n.container.parentElement,a);a.open=false;f.event('close');assert.equal(n.container.parentElement,b)});
test('a hidden Modal under another native dialog cannot capture the visible shelf',()=>{const f=fixture(),a=f.node('dialog');a.open=true;f.doc.body.appendChild(a);const hidden=f.modal();a.appendChild(hidden.wrap);const n=notice(f),b=f.node('dialog');b.open=true;f.doc.body.appendChild(b);f.doc.activeElement=b;f.emit([{type:'attributes',target:b,oldValue:null}]);assert.equal(n.container.parentElement,b);assert.equal(hidden.modal.classList.contains('mod-has-notice-shelf'),false)});
test('dialog markup inside a notification is never treated as its own shelf owner',()=>{const f=fixture(),n=notice(f),inner=f.node('dialog');inner.open=true;n.n.appendChild(inner);f.emit([{type:'childList',addedNodes:[inner],removedNodes:[]}]);assert.equal(n.container.parentElement,f.doc.body);const m=f.modal();syncNoticeLayout(f.doc);assert.equal(n.container.parentElement,m.modal)});
test('native removal and replacement retain messages without adopting a new document',()=>{const f=fixture(),d=f.node('dialog');d.open=true;f.doc.body.appendChild(d);const n=notice(f);d.remove();f.emit([{type:'childList',addedNodes:[],removedNodes:[d]}]);assert.equal(n.container.parentElement,f.doc.body);const other=fixture(),x=notice(other);assert.notEqual(x.container,n.container);assert.equal(n.n.ownerDocument,f.doc)});
test('fragment action handlers and focused controls survive connected state-preserving moves',()=>{const f=fixture(),n=notice(f),button=f.node('button');let calls=0;button.addEventListener('click',()=>calls++);n.n.appendChild(button);f.doc.activeElement=button;const{modal}=f.modal();syncNoticeLayout(f.doc);assert.equal(f.doc.activeElement,button);button.click();assert.equal(calls,1);assert.equal(n.container.parentElement,modal);assert.equal(modal.moveCalls,1)});
test('a browser without moveBefore retains text and action identities through the normal DOM fallback',()=>{const f=fixture(),n=notice(f),{modal}=f.modal();modal.moveBefore=undefined;syncNoticeLayout(f.doc);assert.equal(n.container.parentElement,modal);assert.equal(n.container.children[0],n.n);assert.equal(n.n.textContent,'Literal <notice> Ω')});
test('pagehide disconnects the observer and late cleanup never mounts into a newer owner',()=>{const f=fixture(),n=notice(f);f.event('pagehide');assert.equal(f.observers[0].disconnected,true);const{modal}=f.modal();syncNoticeLayout(f.doc);assert.equal(modal.classList.contains('mod-has-notice-shelf'),false);n.release();assert.equal(n.n.isConnected,false)});
test('a replaced body starts a new region while old messages stay retired',()=>{const f=fixture(),n=notice(f),oldBody=f.doc.body;f.doc.body=f.node('body');syncNoticeLayout(f.doc);const fresh=notice(f,'New owner');assert.notEqual(fresh.container,n.container);assert.equal(n.container.parentElement,oldBody);n.release();assert.equal(fresh.n.textContent,'New owner')});
test('the real Notice API uses its source window clock and does not reset expiry on layout changes',()=>{const f=fixture();globalThis.window=f.win;globalThis.document=f.doc;const n=new Notice('Timed Ω',1234),entry=[...f.timers.values()][0];assert.equal(entry.ms,1234);const{modal}=f.modal();syncNoticeLayout(f.doc);assert.equal(n.noticeEl.parentElement.parentElement,modal);assert.equal(f.timers.size,1);entry.f();assert.equal(n.noticeEl.isConnected,false);assert.equal(f.cancelled.length,1)});
test('setMessage keeps the public root, persistent notices and explicit hide semantics',()=>{const f=fixture();globalThis.window=f.win;globalThis.document=f.doc;const n=new Notice('First',0),root=n.noticeEl;assert.equal(n.messageEl,root);assert.equal(n.setMessage('Updated <literal> Ω'),n);assert.equal(root.textContent,'Updated <literal> Ω');assert.equal(f.timers.size,0);n.hide();n.hide();assert.equal(root.isConnected,false)});
test('hiding a timed notice after its popup closes does not call the retired window clock',()=>{const f=fixture();globalThis.window=f.win;globalThis.document=f.doc;const n=new Notice('Popup',1000);f.win.closed=true;f.event('pagehide');f.win.clearTimeout=()=>assert.fail('Retired clock');assert.doesNotThrow(()=>n.hide());assert.equal(n.noticeEl.isConnected,false)});

// Declared CSS-height port, not browser layout: the real release/ownership code
// must preserve its measured CSS box size and shelf mode through natural expiry.
const reserved=modal=>Number.parseFloat(modal.style.getPropertyValue('--notice-shelf-reserved-size'))||0;
test('natural default expiry removes the actual message but retains the measured shelf and mode until its exact modal closes',()=>{
 const f=fixture({noticeHeight:52});globalThis.window=f.win;globalThis.document=f.doc;const{modal,wrap}=f.modal(),n=new Notice('Exact default lifetime Ω'),timer=[...f.timers.values()][0],container=n.noticeEl.parentElement;
 assert.equal(timer.ms,5000);assert.equal(f.timers.size,1);timer.f();assert.equal(n.noticeEl.isConnected,false);assert.equal(container.childElementCount,0);assert.equal(container.parentElement===modal,true);assert.equal(modal.classList.contains('mod-has-notice-shelf'),true);assert.equal(reserved(modal),52);assert.equal(f.timers.size,0);
 syncNoticeLayout(f.doc,modal);wrap.remove();assert.equal(modal.classList.contains('mod-has-notice-shelf'),false);assert.equal(reserved(modal),0);assert.equal(container.parentElement===f.doc.body,true);
});
test('earlier notice expiry retains the high-water shelf and never recreates or extends another message',()=>{
 const f=fixture({noticeHeight:47}),{modal}=f.modal(),a=notice(f,'First exact Ω'),b=notice(f,'Second exact λ');a.release();assert.equal(reserved(modal),94);assert.deepEqual(b.container.children,[b.n]);assert.equal(b.n.textContent,'Second exact λ');assert.equal(f.timers.size,0);b.release();assert.equal(reserved(modal),94);assert.equal(b.n.isConnected,false);assert.equal(b.container.parentElement===modal,true);
});
test('nested surfaces retain separate bounded reservations and the same connected live region returns to its former owner',()=>{
 const f=fixture({noticeHeight:60,cap:100}),a=f.modal(),first=notice(f),b=f.modal();syncNoticeLayout(f.doc);const second=notice(f,'Second');first.release();assert.equal(reserved(a.modal),60);assert.equal(reserved(b.modal),100);assert.equal(a.modal.querySelector('.notice-shelf-reservation')!==null,true);second.release();assert.equal(second.container.parentElement===b.modal,true);syncNoticeLayout(f.doc,b.modal);b.wrap.remove();assert.equal(second.container.parentElement===a.modal,true);assert.equal(reserved(a.modal),60);assert.equal(reserved(b.modal),0);assert.equal(b.modal.classList.contains('mod-has-notice-shelf'),false);assert.equal(a.modal.querySelector('.notice-shelf-reservation'),null);
});
test('an unrelated new notice-free modal gets no reservation or shelf while the earlier measured empty shelf remains owned',()=>{
 const f=fixture({noticeHeight:55}),a=f.modal(),n=notice(f);n.release();const b=f.modal();syncNoticeLayout(f.doc);assert.equal(n.container.parentElement===a.modal,true);assert.equal(b.modal.classList.contains('mod-has-notice-shelf'),false);assert.equal(reserved(b.modal),0);assert.equal(b.modal.querySelector('.notice-shelf-reservation'),null);
});
test('native beforetoggle retires its own reservation and returns an existing underlying reservation without carrying height across owners',()=>{
 const f=fixture({noticeHeight:45}),under=f.node('dialog'),top=f.node('dialog');under.open=true;f.doc.body.append(under);const a=notice(f);top.open=true;f.doc.body.append(top);f.doc.activeElement=top;f.emit([{type:'attributes',target:top,oldValue:null}]);const b=notice(f);a.release();b.release();assert.equal(reserved(top),90);assert.equal(reserved(under),45);f.event('beforetoggle',{target:top,newState:'closed'});top.open=false;top.remove();assert.equal(a.container.parentElement===under,true);assert.equal(reserved(top),0);assert.equal(reserved(under),45);
});
test('retirement restores only the owned inline property and preserves a preexisting shelf class and property priority',()=>{
 const f=fixture({noticeHeight:61}),{modal}=f.modal();modal.classList.add('mod-has-notice-shelf');modal.style.setProperty('--notice-shelf-reserved-size','17px','important');const n=notice(f);n.release();assert.equal(reserved(modal),61);syncNoticeLayout(f.doc,modal);assert.equal(modal.classList.contains('mod-has-notice-shelf'),true);assert.equal(modal.style.getPropertyValue('--notice-shelf-reserved-size'),'17px');assert.equal(modal.style.getPropertyPriority('--notice-shelf-reserved-size'),'important');
});
test('a later inline property owner is preserved during late release and modal retirement',()=>{
 const f=fixture({noticeHeight:51}),{modal}=f.modal(),a=notice(f),b=notice(f);a.release();modal.style.setProperty('--notice-shelf-reserved-size','19px','important');b.release();syncNoticeLayout(f.doc,modal);assert.equal(modal.style.getPropertyValue('--notice-shelf-reserved-size'),'19px');assert.equal(modal.style.getPropertyPriority('--notice-shelf-reserved-size'),'important');assert.equal(modal.classList.contains('mod-has-notice-shelf'),false);
});
test('pagehide and body replacement release exact reservations and leave later layout owners intact',()=>{
 for(const retire of['pagehide','body']){const f=fixture({noticeHeight:58}),{modal}=f.modal(),n=notice(f);n.release();assert.equal(reserved(modal),58);if(retire==='pagehide')f.event('pagehide');else{f.doc.body=f.node('body');syncNoticeLayout(f.doc)}assert.equal(reserved(modal),0);assert.equal(modal.classList.contains('mod-has-notice-shelf'),false);const later=f.modal();syncNoticeLayout(f.doc);assert.equal(reserved(later.modal),0);assert.equal(later.modal.classList.contains('mod-has-notice-shelf'),false);}
});
test('retained CSS size remains capped by the same viewport rule when the viewport gets smaller',()=>{
 const f=fixture({noticeHeight:80,cap:130}),{modal}=f.modal(),a=notice(f),b=notice(f);a.release();b.release();assert.equal(reserved(modal),130);f.geometry.cap=75;assert.equal(Number.parseFloat(f.win.getComputedStyle(a.container).height),75);assert.equal(reserved(modal),130);syncNoticeLayout(f.doc);assert.equal(a.container.parentElement===modal,true);assert.equal(f.timers.size,0);
});
const adoptTo=(node,document)=>{node.ownerDocument=document;for(const child of node.children??[])adoptTo(child,document)};
test('adopted exact surface survives late old cleanup and its new owner eventually restores the original baseline',()=>{
 const a=fixture({noticeHeight:54}),b=fixture({noticeHeight:54}),held=a.modal(),old=notice(a);old.release();adoptTo(held.wrap,b.doc);b.doc.body.appendChild(held.wrap);const fresh=notice(b,'New document owner');fresh.release();const before={ownerSame:held.modal.ownerDocument===b.doc,classHeld:held.modal.classList.contains('mod-has-notice-shelf'),size:reserved(held.modal),parentSame:fresh.container.parentElement===held.modal};
 a.event('pagehide');syncNoticeLayout(a.doc);assert.deepEqual({ownerSame:held.modal.ownerDocument===b.doc,classHeld:held.modal.classList.contains('mod-has-notice-shelf'),size:reserved(held.modal),parentSame:fresh.container.parentElement===held.modal},before);assert.equal(before.classHeld,true);assert.equal(before.size,54);syncNoticeLayout(b.doc,held.modal);assert.equal(held.modal.classList.contains('mod-has-notice-shelf'),false);assert.equal(reserved(held.modal),0);assert.equal(fresh.container.parentElement===b.doc.body,true);
});
test('an original notice timer after document adoption reserves only the current owner without moving or unlocking it',()=>{
 const a=fixture({noticeHeight:54}),b=fixture({noticeHeight:54}),held=a.modal();globalThis.window=a.win;globalThis.document=a.doc;const old=new Notice('Original document timer Ω'),timer=[...a.timers.values()][0];adoptTo(held.wrap,b.doc);b.doc.body.appendChild(held.wrap);const fresh=notice(b,'New current message');assert.equal(timer.ms,5000);timer.f();assert.equal(old.noticeEl.isConnected,false);assert.equal(fresh.container.parentElement===held.modal,true);assert.equal(held.modal.classList.contains('mod-has-notice-shelf'),true);assert.equal(reserved(held.modal),108);assert.equal(fresh.n.textContent,'New current message');assert.equal(a.timers.size,0);assert.equal(b.timers.size,0);fresh.release();a.event('pagehide');assert.equal(reserved(held.modal),108);syncNoticeLayout(b.doc,held.modal);assert.equal(reserved(held.modal),0);assert.equal(held.modal.classList.contains('mod-has-notice-shelf'),false);
});
test('late release of a notice adopted away from the shared region does not reserve unrelated current messages',()=>{
 const f=fixture({noticeHeight:54}),held=f.modal(),old=notice(f),foreign=f.node();f.doc.body.append(foreign);foreign.append(old.n);const fresh=notice(f,'Unrelated current message');old.release();assert.equal(old.n.isConnected,false);assert.equal(reserved(held.modal),0);assert.equal(fresh.n.isConnected,true);assert.equal(fresh.n.textContent,'Unrelated current message');fresh.release();assert.equal(reserved(held.modal),54);
});


// CSS cascade port for actual stylesheet selectors, not a browser/layout model.
// Native/browser acceptance separately proves the used shelf/action rectangles.
async function noticeSurfaceStyles(element) {
 const {cssLanguage}=await import('@codemirror/lang-css');
 const {transform}=await import('esbuild');
 const {code}=await transform(await (await import('node:fs/promises')).readFile(process.env.SLOPSIDIAN_NOTICE_CSS??join(process.cwd(),'src/RonSijm.Slopsidian/wwwroot/app.css'),'utf8'),{loader:'css',logLevel:'silent'});
 const winners=new Map(),compare=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
 function compound(selector,node){
  if(!node||! /^(?:\*|[a-zA-Z][\w-]*)?(?:[.#][\w-]+|\[[\w-]+\])*$/.test(selector))return false;
  const tag=selector.match(/^[a-zA-Z][\w-]*/)?.[0];if(tag&&tag!==node.tag)return false;
  return[...selector.matchAll(/([.#])([\w-]+)|\[([\w-]+)\]/g)].every(([,kind,value,attribute])=>attribute?node.attributes.includes(attribute):kind==='#'?node.id===value:node.classes.includes(value));
 }
 function matches(selector,node){const parts=selector.split(/\s*>\s*/);for(let i=parts.length-1;i>=0;i--){if(!compound(parts[i].trim(),node))return false;node=node.parent}return true}
 const tree=cssLanguage.parser.parse(code);
 for(let rule=tree.topNode.firstChild;rule;rule=rule.nextSibling){
  if(rule.name!=='RuleSet')continue;const block=rule.getChild('Block');if(!block)continue;
  for(const selector of code.slice(rule.from,block.from).split(',').map(value=>value.trim())){
   if(!matches(selector,element))continue;
   const specificity=[(selector.match(/#/g)??[]).length,(selector.match(/[.\[]/g)??[]).length,selector.split(/\s*>\s*/).filter(value=>/^[a-zA-Z]/.test(value.trim())).length];
   for(let declaration=block.firstChild;declaration;declaration=declaration.nextSibling){
    if(declaration.name!=='Declaration')continue;const text=code.slice(declaration.from,declaration.to),colon=text.indexOf(':'),name=text.slice(0,colon).trim(),raw=text.slice(colon+1).trim(),important=/!important$/.test(raw),value=raw.replace(/\s*!important$/,'').trim(),prior=winners.get(name);
    if(!prior||Number(important)>Number(prior.important)||important===prior.important&&compare(specificity,prior.specificity)>=0)winners.set(name,{value,selector,specificity,important});
   }
  }
 }
 return new Map([...winners].map(([name,value])=>[name,value.value]));
}
const cssSurface=(tag,classes=[],attributes=[],id='',parent=null)=>({tag,classes,attributes,id,parent});
test('a shelved open Settings dialog keeps flex flow despite the later ordinary Settings block rule',async()=>{
 const surface=cssSurface('dialog',['settings-dialog','mod-has-notice-shelf'],['open'],'settings-dialog'),style=await noticeSurfaceStyles(surface);
 assert.equal(style.get('display'),'flex','The actual final Settings cascade must include the live/reserved shelf inside its fixed-height surface');
 assert.equal(style.get('flex-direction'),'column');assert.equal(style.get('overflow'),'hidden');
 const host=await noticeSurfaceStyles(cssSurface('div',[],[],'settings-dialog-host',surface));
 assert.equal(host.get('min-height'),'0');assert.equal(host.get('flex'),'0 1 auto');assert.equal(host.get('overflow'),'auto');
 const shelf=await noticeSurfaceStyles(cssSurface('div',['notice-container'],[],'',surface));
 assert.equal(shelf.get('position'),'static');assert.equal(shelf.get('flex'),'0 0 auto');assert.equal(shelf.get('overflow'),'auto');
 assert.equal(shelf.get('max-height').replace(/\s/g,''),'min(25vh,220px)');
 assert.match(shelf.get('min-height'),/--notice-shelf-reserved-size/);
});
test('ordinary Settings and generic Modal retain their notice-free and shelved surface modes',async()=>{
 const ordinary=cssSurface('dialog',['settings-dialog'],['open'],'settings-dialog'),plain=await noticeSurfaceStyles(ordinary),host=await noticeSurfaceStyles(cssSurface('div',[],[],'settings-dialog-host',ordinary));
 assert.equal(plain.get('display'),'block');assert.equal(plain.get('padding'),'0');assert.equal(host.get('height'),'100%');assert.equal(host.has('flex'),false);
 const modal=await noticeSurfaceStyles(cssSurface('div',['modal','mod-has-notice-shelf']));assert.equal(modal.get('display'),'flex');assert.equal(modal.get('flex-direction'),'column');
 const closed=await noticeSurfaceStyles(cssSurface('dialog',['settings-dialog','mod-has-notice-shelf'],[],'settings-dialog'));assert.notEqual(closed.get('display'),'flex');
});
