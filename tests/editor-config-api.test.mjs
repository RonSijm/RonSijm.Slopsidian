import assert from "node:assert/strict";
import {before,after,afterEach,test} from "node:test";
import {build,transform} from "esbuild";
import {readFile,mkdir,mkdtemp,rm} from "node:fs/promises";
import {join,resolve,relative} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {errorLogStub} from "./error-log-stub.mjs";

const root=fileURLToPath(new URL("../",import.meta.url)),realFetch=globalThis.fetch,configurations=[];
let directory,feature;
before(async()=>{
  await mkdir(join(root,".runtime"),{recursive:true});directory=await mkdtemp(join(root,".runtime/editor-config-api-tests-"));
  // Retain the exact constructor-injected writer expression. All validators,
  // Vault methods and configuration queues below are actual production code;
  // unrelated App construction and a versioned transport are declared ports.
  const source=await readFile(join(root,"client/app.ts"),"utf8"),vaultAt=source.indexOf("this.vault = new Vault("),start=source.indexOf("async (key, value) => {",vaultAt);
  assert.ok(vaultAt>0&&start>vaultAt);let writer;
  for(let end=source.indexOf("}",start);end>=0&&end-start<10000;end=source.indexOf("}",end+1)){
    const candidate=source.slice(start,end+1);
    try{await transform("const factory=function(){return ("+candidate+");}",{loader:"ts",format:"esm",logLevel:"silent"});writer=candidate;assert.ok(source.slice(end+1).startsWith(", (root, path) => this.configuration.adapterChanged"));break;}catch(error){if(error.code==="ERR_ASSERTION")throw error;}
  }
  assert.ok(writer,"Actual App Vault constructor writer must be extracted");
  const contents=`import {isEditorDefaultPreference,validateEditorDefaultPreference} from "./client/editor-defaults";
import {isEditorOption,validateEditorOption} from "./client/editor-options";
import {isEditorIndentation,validateEditorIndentation} from "./client/editor-indentation";
import {validateFileSetting} from "./client/file-settings";
export {Vault} from "./client/vault";export {VaultConfiguration} from "./client/configuration";
export function appWriter(app){return (function(){return (${writer});}).call(app);}`;
  const outfile=join(directory,"actual-route.mjs");await build({stdin:{contents,resolveDir:root,loader:"ts"},outfile,bundle:true,packages:"external",platform:"node",format:"esm",logLevel:"silent",plugins:[errorLogStub]});feature=await import(pathToFileURL(outfile));
});
afterEach(async()=>{for(const configuration of configurations.splice(0)){await configuration.whenIdle();configuration.clear();}globalThis.fetch=realFetch;});
after(async()=>{if(directory){assert.equal(resolve(directory,".."),resolve(root,".runtime"));assert.match(relative(root,directory).replaceAll("\\","/"),/^\.runtime\/editor-config-api-tests-[^/]+$/);await rm(directory,{recursive:true});}});

function fixture(){
  const documents=new Map(),log=[],gates=[],applied=[];
  const get=(rootPath,id)=>{const key=rootPath+"\0"+id;if(!documents.has(key))documents.set(key,{root:rootPath,id,data:{opaque:{keep:["Ω",false,{accent:"Cafe\u0301"}]}},version:"v0"});return documents.get(key);};
  globalThis.fetch=async(path,init={})=>{
    const reply=(status,data)=>({ok:status<400,status,text:async()=>JSON.stringify(data)}),method=init.method??"GET";
    const url=new URL(path,"http://fixture"),id=decodeURIComponent(url.pathname.split("/").at(-1));
    if(method==="GET"){const data=structuredClone(get(url.searchParams.get("root"),id)),gate=gates.find(gate=>gate.kind==="read"&&!gate.used);if(gate){gate.used=true;gate.enter();await gate.promise;}log.push({method,root:data.root,id});return reply(200,data);}
    const body=JSON.parse(init.body),current=get(body.root,id),gate=gates.find(gate=>gate.kind==="write"&&!gate.used);if(gate){gate.used=true;gate.enter();await gate.promise;}if(body.version!==current.version)return reply(409,"Configuration changed on disk");current.data=structuredClone(body.data);current.version="v"+(Number(current.version.slice(1))+1);log.push({method,root:body.root,id,version:body.version,data:structuredClone(body.data)});return reply(200,structuredClone(current));
  };
  const app={vault:{rootPath:"A"},changingVault:false,workspace:{applyDefaultEditingMode(value){applied.push(value);}},interface:{async setRibbonVisible(){throw Error("Unrelated ribbon route is not exercised");}}};
  const configuration=new feature.VaultConfiguration(app);app.configuration=configuration;configurations.push(configuration);
  const vault=new feature.Vault(async()=>{},undefined,key=>configuration.get("app",key),feature.appWriter(app));app.vault=vault;
  const snapshot=(rootPath,owner)=>({root:rootPath,name:rootPath,files:[],folders:[],plugins:[],configDir:".obsidian",configurationOwner:owner});vault.setSnapshot(snapshot("A","owned-config-A"));
  return{app,vault,configuration,applied,log,get,enter(rootPath,owner="replacement-config"){vault.setSnapshot(snapshot(rootPath,owner),{select:true});configuration.clear();},hold(kind){let release,enter;const promise=new Promise(resolve=>{release=resolve;}),entered=new Promise(resolve=>{enter=resolve;});const gate={kind,promise,entered,release,enter,used:false};gates.push(gate);return gate;}};
}
const accepted={focusNewTab:[false,true],strictLineBreaks:[false,true],propertiesInDocument:["visible","hidden","source"],showIndentGuide:[false,true],rightToLeft:[false,true],useTab:[false,true],tabSize:[2,3,4,5,6,7,8]};
for(const[key,values]of Object.entries(accepted))for(const value of values)test("actual Vault/App async route accepts "+key+"="+JSON.stringify(value)+" and preserves the full acknowledged document",async()=>{
  const f=fixture(),opaque=structuredClone(f.get("A","app").data.opaque);await f.configuration.read("app");const previous=f.get("A","app").version;
  assert.equal(await f.vault.setConfigAsync(key,value),undefined);assert.equal(f.vault.getConfig(key),value);assert.deepEqual(f.get("A","app").data,{opaque,[key]:value});assert.equal(f.get("A","app").version,"v1");const writes=f.log.filter(entry=>entry.method!=="GET");assert.equal(writes.length,1);assert.equal(writes[0].version,previous);assert.deepEqual(f.applied,[]);
});
for(const key of Object.keys(accepted))test("actual App route validates "+key+" before any configuration IO",async()=>{
  const f=fixture(),values=key==="propertiesInDocument"?[undefined,null,true,false,0,"Visible","future",{},[]]:key==="tabSize"?[undefined,null,true,false,0,1,9,2.5,NaN,Infinity,"4",{},[]]:[undefined,null,0,1,"true","false",{},[]];
  for(const value of values)await assert.rejects(f.vault.setConfigAsync(key,value),key==="propertiesInDocument"?/Choose Visible, Hidden or Source/:key==="tabSize"?/integer from 2 to 8/:/must be Boolean/);
  assert.deepEqual(f.log,[]);assert.equal(f.get("A","app").version,"v0");
});
test("the actual async API retains unknown-key refusal rather than an arbitrary private setter",async()=>{
  const f=fixture();for(const key of ["unknown","constructor","__proto__","vimMode","showLineNumber"])await assert.rejects(f.vault.setConfigAsync(key,true),/not supported/);assert.deepEqual(f.log,[]);
});
test("new Editor keys share the actual held versioned configuration queue with no lost independent field",{timeout:5000},async()=>{
  const f=fixture();await f.configuration.read("app");const gate=f.hold("write"),first=f.vault.setConfigAsync("focusNewTab",false),firstResult=first.then(()=>({ok:true}),error=>({error}));
  try{
    const began=await Promise.race([gate.entered.then(()=>({entered:true})),firstResult]);if(began.error)throw began.error;assert.equal(began.entered,true);
    const queued=f.vault.setConfigAsync("propertiesInDocument","source"),queuedResult=queued.then(()=>({ok:true}),error=>({error}));assert.equal(f.get("A","app").version,"v0");gate.release();assert.deepEqual(await firstResult,{ok:true});assert.deepEqual(await queuedResult,{ok:true});const writes=f.log.filter(entry=>entry.method!=="GET");assert.deepEqual(writes.map(entry=>entry.version),["v0","v1"]);assert.equal(f.vault.getConfig("focusNewTab"),false);assert.equal(f.vault.getConfig("propertiesInDocument"),"source");assert.deepEqual(f.get("A","app").data.opaque,{keep:["Ω",false,{accent:"Cafe\u0301"}]});
  }finally{gate.release();await firstResult;}
});
for(const destination of ["A","B"])test("actual async Editor writes held across "+(destination==="A"?"same-root owner replacement":"foreign-root selection")+" cannot adopt or queue into the new owner",{timeout:5000},async()=>{
  const f=fixture();await f.configuration.read("app");const gate=f.hold("write"),first=f.vault.setConfigAsync("focusNewTab",false),firstResult=first.then(()=>({ok:true}),error=>({error}));
  try{
    const began=await Promise.race([gate.entered.then(()=>({entered:true})),firstResult]);if(began.error)throw began.error;assert.equal(began.entered,true);
    const queued=f.vault.setConfigAsync("rightToLeft",true),queuedResult=queued.then(()=>({ok:true}),error=>({error}));const oldOwner=f.configuration.getOwner();f.enter(destination);assert.notEqual(f.configuration.getOwner(),oldOwner);gate.release();const firstOutcome=await firstResult,queuedOutcome=await queuedResult;assert.match(firstOutcome.error?.message??"",/previous vault|reset|changed|inactive/);assert.match(queuedOutcome.error?.message??"",/queued update was not applied|previous vault|reset|changed|inactive/);assert.throws(()=>f.configuration.get("app","focusNewTab"),/Load the selected vault/);assert.throws(()=>f.configuration.get("app","rightToLeft"),/Load the selected vault/);assert.equal(f.log.filter(entry=>entry.method!=="GET").length,1,"Only the physical acknowledgement from the old in-flight request is retained");assert.equal(f.get("A","app").data.rightToLeft,undefined);if(destination==="B")assert.equal(f.get("B","app").data.focusNewTab,undefined);assert.deepEqual(f.applied,[]);
  }finally{gate.release();await firstResult;}
});
test("an actual Editor async update held on its initial read refuses before writing after owner replacement",{timeout:5000},async()=>{
  const f=fixture(),gate=f.hold("read"),intent=f.vault.setConfigAsync("strictLineBreaks",true),outcome=intent.then(()=>({ok:true}),error=>({error}));
  try{const began=await Promise.race([gate.entered.then(()=>({entered:true})),outcome]);if(began.error)throw began.error;assert.equal(began.entered,true);f.enter("A");gate.release();assert.match((await outcome).error?.message??"",/changed|previous vault|reset|not applied|inactive/);assert.equal(f.log.some(entry=>entry.method!=="GET"),false);assert.equal(f.get("A","app").data.strictLineBreaks,undefined);}finally{gate.release();await outcome;}
});
test("existing Editor-default and Files async routes retain their accepted behavior",async()=>{
  const f=fixture();await f.vault.setConfigAsync("newFileLocation","current");await f.vault.setConfigAsync("livePreview",false);await f.vault.setConfigAsync("autoConvertHtml",false);assert.equal(f.vault.getConfig("newFileLocation"),"current");assert.equal(f.vault.getConfig("autoConvertHtml"),false);assert.deepEqual(f.applied,[false]);
});
test("native indentation fields share the actual version queue without losing a concurrent width or opaque payload",async()=>{
  const f=fixture();await f.configuration.read("app");const gate=f.hold("write"),first=f.vault.setConfigAsync("useTab",false),firstResult=first.then(()=>({ok:true}),error=>({error}));
  try{await gate.entered;const next=f.vault.setConfigAsync("tabSize",2),nextResult=next.then(()=>({ok:true}),error=>({error}));assert.equal(f.get("A","app").version,"v0");gate.release();assert.deepEqual(await firstResult,{ok:true});assert.deepEqual(await nextResult,{ok:true});assert.deepEqual(f.log.filter(entry=>entry.method!=="GET").map(entry=>entry.version),["v0","v1"]);assert.equal(f.vault.getConfig("useTab"),false);assert.equal(f.vault.getConfig("tabSize"),2);assert.deepEqual(f.get("A","app").data.opaque,{keep:["Ω",false,{accent:"Cafe\u0301"}]});}finally{gate.release();await firstResult;}
});
for(const key of ["useTab","tabSize"])for(const kind of ["read","write"])test("actual indentation "+key+" refuses a held "+kind+" after same-root configuration-owner replacement",async()=>{
  const f=fixture();if(kind==="write")await f.configuration.read("app");const gate=f.hold(kind),intent=f.vault.setConfigAsync(key,key==="useTab"?false:8),result=intent.then(()=>({ok:true}),error=>({error}));
  try{await gate.entered;f.enter("A");gate.release();assert.match((await result).error?.message??"",/changed|previous vault|reset|not applied|inactive/);assert.throws(()=>f.configuration.get("app",key),/Load the selected vault/);assert.equal(f.log.filter(entry=>entry.method!=="GET").length,kind==="write"?1:0);}finally{gate.release();await result;}
});
