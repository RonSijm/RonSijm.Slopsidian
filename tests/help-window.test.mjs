import assert from 'node:assert/strict';
import {test} from 'node:test';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{installHelpWindow,helpWindowName,channels}=require('../desktop/help-window.cjs');

class Contents extends EventEmitter {
  destroyed=false;url='http://127.0.0.1:1234/';mainFrame={url:this.url};sent=[];handler=null;
  isDestroyed(){return this.destroyed;}getURL(){return this.url;}send(...args){this.sent.push(args);}setWindowOpenHandler(callback){this.handler=callback;}
}
class Window extends EventEmitter {
  webContents=new Contents();destroyed=false;shown=0;focused=0;restored=0;minimized=false;
  isDestroyed(){return this.destroyed;}isMinimized(){return this.minimized;}restore(){this.minimized=false;this.restored++;}show(){this.shown++;}focus(){this.focused++;}
  destroy(){if(!this.destroyed){this.destroyed=true;this.emit('closed');}}
}
function fixture(background=false){
  const owner=new Window(),ipcMain=new EventEmitter(),logs=[];let closing=false;
  const host=installHelpWindow({owner,ipcMain,background,version:'1.2.3',localUrl:url=>url.startsWith('http://127.0.0.1:1234/'),isClosing:()=>closing,log:message=>logs.push(message)});
  const event=(overrides={})=>{
    const replies=[],request={sender:owner.webContents,senderFrame:owner.webContents.mainFrame,...overrides,replies};
    // Electron sends a synchronous IPC reply when returnValue is assigned; later assignments cannot replace it.
    Object.defineProperty(request,'returnValue',{get:()=>replies[0],set:value=>{assert.equal(replies.length,0,'A synchronous Help request must receive exactly one reply');replies.push(value);}});
    return request;
  };
  const prepare=(custom=event())=>{ipcMain.emit(channels.PREPARE,custom,helpWindowName);return custom.returnValue;};
  const details={url:'about:blank',frameName:helpWindowName};
  const create=()=>{assert.equal(prepare(),true);const permit=host.windowOpenHandler(details);assert.equal(permit.action,'allow');const child=new Window();assert.equal(host.didCreateWindow(child,details),true);return{child,permit};};
  return{owner,ipcMain,logs,host,event,prepare,details,create,setClosing:value=>{closing=value;}};
}

test('Help requires an authenticated main-frame preparation and never admits another URL or window role',()=>{
  const f=fixture();assert.equal(f.host.windowOpenHandler({url:'about:blank',frameName:'slopsidian-settings'}),null);assert.deepEqual(f.host.windowOpenHandler(f.details),{action:'deny'});
  for(const invalid of [{sender:new Contents(),senderFrame:f.owner.webContents.mainFrame},{sender:f.owner.webContents,senderFrame:{url:f.owner.webContents.url}},{sender:f.owner.webContents,senderFrame:null}])assert.equal(f.prepare(invalid),false);
  assert.equal(f.prepare(),true);assert.deepEqual(f.host.windowOpenHandler({...f.details,url:'https://example.invalid/'}),{action:'deny'});assert.deepEqual(f.host.windowOpenHandler(f.details),{action:'deny'},'A denied attempt consumes the grant');
});
test('Help preparation sends one final synchronous reply and makes the matching window permit usable',()=>{
  const f=fixture(),allowed=f.event();f.ipcMain.emit(channels.PREPARE,allowed,helpWindowName);
  assert.deepEqual(allowed.replies,[true]);assert.equal(allowed.returnValue,true);assert.equal(f.host.windowOpenHandler(f.details).action,'allow');
  const denied=f.event();f.ipcMain.emit(channels.PREPARE,denied,helpWindowName);assert.deepEqual(denied.replies,[false]);assert.equal(denied.returnValue,false);
  const outsider=f.event({sender:new Contents()});f.ipcMain.emit(channels.PREPARE,outsider,helpWindowName);assert.deepEqual(outsider.replies,[false]);
});
test('the native Help surface has the retained 600 by 680 size, starts hidden and is shown only after its owner reports ready',()=>{
  const f=fixture(),{child,permit}=f.create(),options=permit.overrideBrowserWindowOptions;
  assert.equal(options.width,600);assert.equal(options.height,680);assert.equal(options.show,false);assert.equal(options.parent,f.owner);assert.equal(f.host.get(),child);assert.equal(child.shown,0);
  f.ipcMain.emit(channels.READY,f.event(),helpWindowName);assert.equal(child.shown,1);assert.equal(child.focused,1);
});
test('background Help stays hidden and nonfocusable through ready and repeated focus requests',()=>{
  const f=fixture(true),{child,permit}=f.create(),options=permit.overrideBrowserWindowOptions;
  assert.equal(options.show,false);assert.equal(options.focusable,false);assert.equal(options.skipTaskbar,true);assert.deepEqual(options.webPreferences,{backgroundThrottling:false,offscreen:true});
  child.minimized=true;for(let i=0;i<3;i++){f.ipcMain.emit(channels.READY,f.event(),helpWindowName);f.ipcMain.emit(channels.FOCUS,f.event(),helpWindowName);}
  assert.equal(child.shown,0);assert.equal(child.focused,0);assert.equal(child.restored,0);
});
test('a ready message delivered before did-create-window is retained for the matching permitted child',()=>{
  const f=fixture();assert.equal(f.prepare(),true);assert.equal(f.host.windowOpenHandler(f.details).action,'allow');
  f.ipcMain.emit(channels.READY,f.event(),helpWindowName);const child=new Window();f.host.didCreateWindow(child,f.details);assert.equal(child.shown,1);assert.equal(child.focused,1);
});
test('wrong senders, subframes, roles and closing owners cannot show or focus Help',()=>{
  const f=fixture(),{child}=f.create();for(const e of [{sender:new Contents(),senderFrame:f.owner.webContents.mainFrame},{sender:f.owner.webContents,senderFrame:{url:f.owner.webContents.url}}])f.ipcMain.emit(channels.FOCUS,e,helpWindowName);
  f.ipcMain.emit(channels.READY,f.event(),'slopsidian-settings');f.setClosing(true);f.ipcMain.emit(channels.FOCUS,f.event(),helpWindowName);assert.equal(child.shown,0);assert.equal(child.focused,0);
});
test('reopening focuses and restores the existing native Help while another allocation is refused',()=>{
  const f=fixture(),{child}=f.create();assert.equal(f.prepare(),false);assert.deepEqual(f.host.windowOpenHandler(f.details),{action:'deny'});child.minimized=true;f.ipcMain.emit(channels.FOCUS,f.event(),helpWindowName);assert.equal(child.restored,1);assert.equal(child.focused,1);assert.equal(f.host.get(),child);
});
test('Help cannot navigate, redirect, attach a webview or create another window',()=>{
  const f=fixture(),{child}=f.create();assert.deepEqual(child.webContents.handler({url:'https://example.invalid/'}),{action:'deny'});
  for(const event of ['will-navigate','will-redirect','will-frame-navigate','will-attach-webview']){let prevented=0;child.webContents.emit(event,{preventDefault(){prevented++;}});assert.equal(prevented,1,event);}
});
test('owner navigation retires pending grants and destroys the current Help, while same-document navigation does not',()=>{
  const f=fixture(),{child}=f.create();f.owner.webContents.emit('did-start-navigation',{isMainFrame:false,isSameDocument:false});assert.equal(child.destroyed,false);f.owner.webContents.emit('did-start-navigation',{isMainFrame:true,isSameDocument:true});assert.equal(child.destroyed,false);
  f.owner.webContents.emit('did-start-navigation',{isMainFrame:true,isSameDocument:false});assert.equal(child.destroyed,true);assert.equal(f.host.get(),null);assert.deepEqual(f.host.windowOpenHandler(f.details),{action:'deny'});
});
test('a changed main frame or cancelled opening cannot publish a late Help child',()=>{
  for(const change of [f=>{f.owner.webContents.mainFrame={url:f.owner.webContents.url};},f=>{f.ipcMain.emit(channels.CANCEL,f.event(),helpWindowName);},f=>{f.setClosing(true);}]){
    const f=fixture();assert.equal(f.prepare(),true);assert.equal(f.host.windowOpenHandler(f.details).action,'allow');change(f);const child=new Window();assert.equal(f.host.didCreateWindow(child,f.details),true);assert.equal(child.destroyed,true);assert.equal(f.host.get(),null);
  }
});
test('a renderer crash and owner shutdown close only owned Help and remove its IPC listeners',()=>{
  const f=fixture(),{child}=f.create();f.owner.webContents.emit('render-process-gone');assert.equal(child.destroyed,true);assert.equal(f.host.get(),null);const second=f.create().child;f.owner.destroy();assert.equal(second.destroyed,true);
  for(const channel of [channels.PREPARE,channels.CANCEL,channels.READY,channels.FOCUS])assert.equal(f.ipcMain.listenerCount(channel),0,channel);
});
test('a closed Help notifies its owner once and allows a fresh owned surface',()=>{
  const f=fixture(),{child}=f.create();child.destroy();child.emit('closed');assert.deepEqual(f.owner.webContents.sent,[[channels.CLOSED,helpWindowName]]);const next=f.create().child;assert.notEqual(next,child);assert.equal(f.host.get(),next);
});
test('an invalid unrelated child is left to the next auxiliary host, but an unsolicited Help child is destroyed',()=>{
  const f=fixture(),other=new Window();assert.equal(f.host.didCreateWindow(other,{frameName:'slopsidian-settings',url:'about:blank'}),false);assert.equal(other.destroyed,false);const late=new Window();assert.equal(f.host.didCreateWindow(late,f.details),true);assert.equal(late.destroyed,true);
});
test('Help version metadata is returned only to the current main owner and is removed with its IPC lifecycle',()=>{
  const f=fixture(),request=f.event();f.ipcMain.emit(channels.INFO,request,helpWindowName);assert.deepEqual(request.returnValue,{version:'1.2.3'});const other={sender:new Contents(),senderFrame:f.owner.webContents.mainFrame};f.ipcMain.emit(channels.INFO,other,helpWindowName);assert.equal(other.returnValue,null);f.owner.destroy();assert.equal(f.ipcMain.listenerCount(channels.INFO),0);
});
