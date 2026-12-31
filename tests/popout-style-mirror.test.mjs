import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {root} from './host.mjs';
let temporary,mirror,metadata,ready;
before(async()=>{temporary=await mkdtemp(join(root,'.runtime/popout-style-tests-'));const path=join(temporary,'styles.mjs');await build({entryPoints:[join(root,'client/popout-style-mirror.ts')],outfile:path,bundle:true,platform:'browser',format:'esm',logLevel:'silent'});({mirrorPopoutStyles:mirror,popoutStyleMetadata:metadata,waitForPopoutStyles:ready}=await import(pathToFileURL(path).href));});
after(async()=>{if(temporary){assert.ok(resolve(temporary).startsWith(resolve(root,'.runtime')+'/')||resolve(temporary).startsWith(resolve(root,'.runtime')+'\\'));await rm(temporary,{recursive:true});}});
// Declared DOM attachment ports model a linked sheet unloading when detached.
// Actual native CSSStyleSheet identity is verified by the application scenario.
function fixture(){
  const calls=[],document={};
  class Node extends EventTarget {
    constructor(name){super();this.localName=name;this.ownerDocument=document;this.parentNode=null;this.children=[];this.textContent='';this.href='';this.attributes={};this.sheet=null;this.disabled=false;}
    get nextSibling(){return this.parentNode?.children[this.parentNode.children.indexOf(this)+1]??null;}
    setAttribute(key,value){this.attributes[key]=value;}
    getAttribute(key){return this.attributes[key]??null;}
    hasAttribute(key){return key in this.attributes;}
    removeAttribute(key){delete this.attributes[key];}
    remove(){if(!this.parentNode)return;calls.push(['remove',this]);const list=this.parentNode.children;list.splice(list.indexOf(this),1);this.parentNode=null;if(this.localName==='link')this.sheet=null;}
    insertBefore(node,anchor){if(node.parentNode)node.remove();calls.push(['insert',node]);const index=anchor?this.children.indexOf(anchor):this.children.length;assert.ok(index>=0);this.children.splice(index,0,node);node.parentNode=this;}
  }
  document.createElement=tag=>new Node(tag);document.head=new Node('head');const anchor=new Node('style');document.head.insertBefore(anchor,null);calls.length=0;let previous=new Map();
  return{document,anchor,calls,sync(styles){previous=mirror(document,anchor,styles,previous);return previous;},get nodes(){return document.head.children.filter(n=>n!==anchor);}};
}
const link=(source,content='https://app.test/app.hash.css')=>({source,kind:'link',content}),style=(source,content=':root{--accent:purple}')=>({source,kind:'style',content});
test('updating inline CSS retains the actual linked node and its declared loaded sheet without detach or reinsert',()=>{
  const f=fixture(),base={},inline={};let copies=f.sync([link(base),style(inline)]),node=copies.get(base),sheet=node.sheet={loaded:true};f.calls.length=0;copies=f.sync([link(base),style(inline,':root{--accent:green}')]);assert.equal(copies.get(base),node);assert.equal(node.sheet,sheet);assert.equal(copies.get(inline).textContent,':root{--accent:green}');assert.deepEqual(f.calls,[]);
});
test('adding and removing inline mirrors preserves source order and does not move a surviving loaded link',()=>{
  const f=fixture(),base={},a={},b={};const first=f.sync([link(base),style(a)]),node=first.get(base),sheet=node.sheet={loaded:true};f.calls.length=0;let copies=f.sync([link(base),style(a),style(b,'b{}')]);assert.deepEqual(f.nodes,[node,copies.get(a),copies.get(b)]);assert.equal(node.sheet,sheet);copies=f.sync([link(base),style(b,'b{}')]);assert.deepEqual(f.nodes,[node,copies.get(b)]);assert.equal(node.sheet,sheet);assert.ok(f.calls.every(([,target])=>target!==node));
});
test('replacing a source link with the same URL reuses its loaded popup link',()=>{
  const f=fixture(),original={},replacement={};const old=f.sync([link(original)]).get(original),sheet=old.sheet={loaded:true};f.calls.length=0;const next=f.sync([link(replacement)]);assert.equal(next.get(replacement),old);assert.equal(old.sheet,sheet);assert.equal(next.has(original),false);assert.deepEqual(f.calls,[]);
});
test('real URL changes replace only that owned link and obsolete styles are removed without touching the popup anchor',()=>{
  const f=fixture(),base={},theme={},inline={};const first=f.sync([link(base),link(theme,'https://app.test/old.css'),style(inline)]),core=first.get(base),sheet=core.sheet={loaded:true},oldTheme=first.get(theme);f.calls.length=0;const next=f.sync([link(base),link(theme,'https://app.test/new.css')]);assert.equal(next.get(base),core);assert.equal(core.sheet,sheet);assert.notEqual(next.get(theme),oldTheme);assert.equal(oldTheme.parentNode,null);assert.equal(next.get(theme).href,'https://app.test/new.css');assert.equal(f.document.head.children.at(-1),f.anchor);assert.ok(f.calls.every(([,node])=>node!==core&&node!==f.anchor));
});
test('duplicate URLs keep distinct source copies and existing live identities are reserved before reusing removed links',()=>{
  const f=fixture(),a={},b={},c={};const first=f.sync([link(a),link(b)]),aNode=first.get(a),bNode=first.get(b);aNode.sheet={a:true};const bSheet=bNode.sheet={b:true};const next=f.sync([link(c),link(b)]);assert.equal(next.get(c),aNode);assert.equal(next.get(b),bNode);assert.equal(bNode.sheet,bSheet);assert.notEqual(next.get(c),next.get(b));assert.deepEqual(f.nodes,[aNode,bNode]);
});

test('media, disabled state and resource metadata follow the source without reloading surviving links',()=>{
  const f=fixture(),source=f.document.createElement('link');source.setAttribute('media','print');source.setAttribute('integrity','sha256-fixture');source.setAttribute('crossorigin','anonymous');source.setAttribute('referrerpolicy','no-referrer');source.nonce='retained-nonce';source.sheet={disabled:true};
  const spec={...link(source),...metadata(source)},node=f.sync([spec]).get(source),sheet=node.sheet={disabled:true};
  assert.equal(node.getAttribute('media'),'print');assert.equal(node.getAttribute('integrity'),'sha256-fixture');assert.equal(node.getAttribute('nonce'),'retained-nonce');assert.equal(node.disabled,true);
  source.sheet.disabled=false;source.removeAttribute('integrity');source.removeAttribute('media');f.calls.length=0;f.sync([{...link(source),...metadata(source)}]);
  assert.equal(node.sheet,sheet);assert.equal(node.disabled,false);assert.equal(sheet.disabled,false);assert.equal(node.hasAttribute('media'),false);assert.equal(node.hasAttribute('integrity'),false);assert.equal(node.getAttribute('crossorigin'),'anonymous');assert.deepEqual(f.calls,[]);
});

test('inline applicability and CSSOM disabled state survive attachment and subsequent updates',()=>{
  const f=fixture(),source=f.document.createElement('style');source.setAttribute('media','screen and (min-width: 700px)');source.disabled=true;
  const node=f.sync([{...style(source),...metadata(source)}]).get(source);node.sheet={disabled:false};node.dispatchEvent(new Event('load'));assert.equal(node.sheet.disabled,true);assert.equal(node.getAttribute('media'),'screen and (min-width: 700px)');
  source.disabled=false;source.removeAttribute('media');f.sync([{...style(source,'body{}'),...metadata(source)}]);assert.equal(node.sheet.disabled,false);assert.equal(node.hasAttribute('media'),false);
});

// Declared EventTarget, media and clock ports; actual browser loading is tested in the host campaign.
function loading(){
  const watchers=new Set(),timers=new Map(),media=new Map();let sequence=0,closed=false,links=[];
  class Link extends EventTarget{constructor(options={}){super();this.isConnected=true;this.disabled=false;this.media='';this.sheet=null;this.listenerCount=0;Object.assign(this,options);}addEventListener(...args){this.listenerCount++;super.addEventListener(...args);}removeEventListener(...args){this.listenerCount--;super.removeEventListener(...args);}}
  const win={setTimeout(fn){const id=++sequence;timers.set(id,fn);return id;},clearTimeout(id){timers.delete(id);},matchMedia(query){if(!media.has(query)){const target=new EventTarget();target.matches=query!=='print';media.set(query,target);}return media.get(query);}};
  return{Link,win,timers,watchers,media,set links(value){links=value;},notify(){for(const fn of [...watchers])fn();},close(){closed=true;this.notify();},wait(){return ready({links:()=>links,closed:()=>closed,subscribe:fn=>{watchers.add(fn);return()=>watchers.delete(fn);},window:win,timeoutMs:100});},clean(...nodes){assert.equal(watchers.size,0);assert.equal(timers.size,0);for(const node of nodes)assert.equal(node.listenerCount,0);}};
}
test('readiness waits for every current applicable link and releases all lifecycle resources',async()=>{
  const f=loading(),a=new f.Link(),b=new f.Link();f.links=[a,b];let settled=false;const p=f.wait().then(()=>{settled=true;});a.sheet={};a.dispatchEvent(new Event('load'));await Promise.resolve();assert.equal(settled,false);b.sheet={};b.dispatchEvent(new Event('load'));await p;f.clean(a,b);
});
test('disabled and print-only links do not block screen readiness',async()=>{
  const f=loading(),a=new f.Link({disabled:true}),b=new f.Link({media:'print'});f.links=[a,b];await f.wait();f.clean(a,b);
});
test('resource errors reject only current active links and remove their listeners',async()=>{
  const f=loading(),a=new f.Link();f.links=[a];const rejected=assert.rejects(f.wait(),error=>error.reason==='failed');a.dispatchEvent(new Event('error'));await rejected;f.clean(a);a.dispatchEvent(new Event('load'));f.clean(a);
});
test('replacing a pending stylesheet retires old load/error handlers and waits for its replacement',async()=>{
  const f=loading(),a=new f.Link(),b=new f.Link();f.links=[a];let settled=false;const p=f.wait().then(()=>{settled=true;});f.links=[b];f.notify();assert.equal(a.listenerCount,0);a.dispatchEvent(new Event('error'));await Promise.resolve();assert.equal(settled,false);b.sheet={};b.dispatchEvent(new Event('load'));await p;f.clean(a,b);
});
test('media changes use the waiting surface query and can retire a now-inapplicable resource',async()=>{
  const f=loading(),a=new f.Link({media:'screen and (min-width: 700px)'});f.links=[a];const p=f.wait();const media=f.media.get(a.media);media.matches=false;media.dispatchEvent(new Event('change'));await p;f.clean(a);
});
for(const reason of ['closed','timeout'])test(`${reason} rejects bounded readiness and cannot be revived by later loads`,async()=>{
  const f=loading(),a=new f.Link();f.links=[a];const rejected=assert.rejects(f.wait(),error=>error.reason===reason);if(reason==='closed')f.close();else [...f.timers.values()][0]();await rejected;f.clean(a);a.sheet={};a.dispatchEvent(new Event('load'));f.clean(a);
});
