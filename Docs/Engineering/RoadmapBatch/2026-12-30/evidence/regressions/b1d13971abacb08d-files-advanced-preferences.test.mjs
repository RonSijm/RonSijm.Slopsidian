import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "./host.mjs";
import { errorLogStub } from "./error-log-stub.mjs";
let directory, api, browserApi, browserRequest = async () => { throw Error("No URI operation may access vault transport"); };
before(async () => {
  directory = await mkdtemp(join(root,".runtime","files-advanced-tests-"));const outfile=join(directory,"feature.mjs");
  await build({stdin:{contents:'export {UriCallbacks,appendUriCallbackQuery} from "./client/uri-callbacks"; export {rebuildVaultCache} from "./client/vault-cache-rebuild"; export {ObsidianProtocolRegistry} from "./client/protocol"; export {Vault} from "./client/vault"; export {MetadataCache} from "./client/metadata"; export {configureBrowserHost} from "./client/contracts"; export {obsidianFileUrl} from "./client/file-copy-path";',resolveDir:root},outfile,bundle:true,packages:"external",platform:"node",format:"esm",logLevel:"silent",plugins:[errorLogStub]});api=await import(pathToFileURL(outfile).href+"?host=native");browserApi=await import(pathToFileURL(outfile).href+"?host=browser");browserApi.configureBrowserHost({metadataIncludesSnapshot:true,request:(...args)=>browserRequest(...args),getVaultChoices:()=>({supported:true,recent:[]}),chooseDirectory:async()=>null});
});
after(async()=>{if(directory){assert.match(relative(root,directory).replaceAll("\\","/"),/^\.runtime\/files-advanced-tests-[^/]+$/);await rm(directory,{recursive:true});}});
const gate=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject};};
function fixture({browser=false,enabled=false}={}){
  const feature=browser?browserApi:api;
  const settings={uriCallbacks:enabled},opened=[],copied=[],errors=[],snapshot={root:browser?"browser-vault:synthetic":"D:\\Synthetic\\Vault Ω",name:"Vault Ω",files:[{path:"Notes/Café Ω.md",name:"Café Ω.md",basename:"Café Ω",extension:"md",stat:{size:2,ctime:1,mtime:1}}],folders:["Notes"],plugins:[]};
  const configurationOwner={},app={changingVault:false,workspace:{},saveAll:async()=>{},configuration:{getOwner:()=>configurationOwner}};
  app.vault=new feature.Vault(async()=>{},undefined,key=>settings[key]);app.vault.setSnapshot(snapshot);let active=app.vault.getFileByPath("Notes/Café Ω.md");
  app.workspace={getActiveFile:()=>active,isChangingFiles:false,isChangingLayout:false,hasUnsavedChanges:false,whenIdle:async()=>{}};app.getObsidianUrl=file=>feature.obsidianFileUrl(app.vault.getName(),file.path);app.protocols=new feature.ObsidianProtocolRegistry(app);
  const callbacks=new feature.UriCallbacks(app,{open:async url=>opened.push(url),copy:async text=>copied.push(text),error:error=>errors.push(error)});callbacks.install();
  return{app,feature,settings,opened,copied,errors,callbacks,snapshot,get active(){return active},set active(value){active=value}};
}
test("callback query append retains native separators, duplicate keys, fragments and URI encoding",()=>{
  const values={name:"Café Ω",url:"obsidian://open?vault=Vault%20Ω&file=Notes%2FCafé",file:"file:///D:/Synthetic/Caf%C3%A9%20%CE%A9.md"};
  const tail=Object.entries(values).map(([key,value])=>encodeURIComponent(key)+"="+encodeURIComponent(value)).join("&");
  for(const [url,separator]of [["callback://done","?"],["https://example.invalid/done?name=old","&"],["callback://done#anchor","?"],["callback://done?old=1#anchor","&"]])assert.equal(api.appendUriCallbackQuery(url,values),url+separator+tail);
});
for(const browser of[false,true])test(`URI callbacks ${browser?"browser":"native"}: disabled is inert; enabled emits exact file fields and the active address`,async()=>{
  const f=fixture({browser});const success="callback://return?keep=1",dispatch=f.app.protocols.createDispatcher();
  await dispatch("obsidian://hook-get-address?x-success="+encodeURIComponent(success));assert.deepEqual(f.opened,[]);assert.deepEqual(f.copied,[]);
  f.settings.uriCallbacks=true;await dispatch("obsidian://hook-get-address?x-success="+encodeURIComponent(success));
  const fields={name:f.active.basename,url:f.app.getObsidianUrl(f.active),...(!browser?{file:f.app.vault.adapter.getFilePath(f.active.path)}:{})};assert.deepEqual(f.opened,[api.appendUriCallbackQuery(success,fields)]);
  await dispatch("obsidian://hook-get-address");assert.deepEqual(f.copied,["["+f.active.basename+"]("+f.app.getObsidianUrl(f.active)+")"]);assert.deepEqual(f.errors,[]);
});
test("the hook returns a native-shaped NotFound error only while the preference is enabled",async()=>{
  const f=fixture();f.active=null;const url="callback://failure";await f.app.protocols.dispatch("obsidian://hook-get-address?x-error="+encodeURIComponent(url));assert.deepEqual(f.opened,[]);
  f.settings.uriCallbacks=true;await f.app.protocols.dispatch("obsidian://hook-get-address?x-error="+encodeURIComponent(url));assert.deepEqual(f.opened,[api.appendUriCallbackQuery(url,{errorCode:"NotFound",errorMessage:"No file is open at the moment"})]);assert.deepEqual(f.copied,[]);
});
for(const imported of["true","false",1,null,{}])test(`unsupported callback import ${JSON.stringify(imported)} remains disabled without rewriting it`,async()=>{
  const f=fixture();f.settings.uriCallbacks=imported;await f.app.protocols.dispatch("obsidian://hook-get-address?x-success=callback%3A%2F%2Freturn");assert.equal(f.callbacks.handleXCallback({"x-success":"callback://return"},f.active),false);assert.equal(f.settings.uriCallbacks,imported);assert.deepEqual(f.opened,[]);assert.deepEqual(f.copied,[]);
});
for(const mutate of["disable","epoch","root","file","workspace","configuration"])test(`an accepted callback refuses a changed ${mutate} before reaching the external host`,async()=>{
  const f=fixture({enabled:true});assert.equal(f.callbacks.handleXCallback({"x-success":"callback://return"},f.active),true);
  if(mutate==="disable")f.settings.uriCallbacks=false;else if(mutate==="epoch")f.app.vault.beginSelection();else if(mutate==="root")f.app.vault.rootPath="other";else if(mutate==="workspace")f.app.workspace={};else if(mutate==="configuration")f.app.configuration={getOwner:()=>({})};else f.active.path="Renamed.md";
  await assert.rejects(f.callbacks.whenIdle(),/could not be delivered/);assert.deepEqual(f.opened,[]);assert.equal(f.errors.length,1);
});
for(const url of["file:///C:/Windows/ignored.txt","javascript:ignored()","data:text/plain,ignored","about:blank","blob:https://example.invalid/fixture","not an absolute URI"])test(`callback refuses a renderer/local-file destination: ${url}`,async()=>{
  const f=fixture({enabled:true});assert.equal(f.callbacks.handleXCallback({"x-success":url},f.active),true);await assert.rejects(f.callbacks.whenIdle(),/could not be delivered/);assert.deepEqual(f.opened,[]);assert.equal(f.errors.length,1);
});
test("protocol callbacks await the actual external acknowledgement and retained ingress refuses a same-root reset",async()=>{
  const f=fixture({enabled:true}),g=gate();let attempts=0;f.callbacks.host.open=async()=>{attempts++;await g.promise;};let done=false;
  const old=f.app.protocols.createDispatcher(),operation=old("obsidian://hook-get-address?x-success=callback%3A%2F%2Freturn").then(()=>done=true);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(attempts,1);assert.equal(done,false);g.resolve();await operation;assert.equal(done,true);
  f.app.protocols.reset();f.callbacks.install();await assert.rejects(old("obsidian://hook-get-address"),/previous vault session/);
});
test("a failed save prevents cache reads, cache changes and native relaunch",async()=>{
  const f=fixture();let reads=0;f.app.metadataCache={rebuild:async()=>{reads++;}};f.app.workspace.whenIdle=async()=>{throw Error("Save refused");};await assert.rejects(api.rebuildVaultCache(f.app),/Save refused/);assert.equal(reads,0);
});
for(const mutate of["epoch","root","workspace","dirty","owner"])test(`a held pre-rebuild save refuses changed ${mutate} without reading metadata`,async()=>{
  const f=fixture(),g=gate();let reads=0,owned=true;f.app.metadataCache={rebuild:async()=>{reads++;}};f.app.workspace.whenIdle=()=>g.promise;
  const operation=api.rebuildVaultCache(f.app,()=>owned);
  if(mutate==="epoch")f.app.vault.beginSelection();else if(mutate==="root")f.app.vault.rootPath="other";else if(mutate==="workspace")f.app.workspace={};else if(mutate==="dirty")f.app.workspace.hasUnsavedChanges=true;else owned=false;
  g.resolve();await assert.rejects(operation,/changed while waiting/);assert.equal(reads,0);
});
test("an already dirty peer refuses rebuilding before any save or index I/O",async()=>{
  const f=fixture();let io=0;f.app.metadataCache={rebuild:async()=>{io++;}};f.app.saveAll=async()=>{io++;};f.app.workspace.whenIdle=async()=>{io++;};f.app.workspace.hasUnsavedChanges=true;await assert.rejects(api.rebuildVaultCache(f.app),/Save or discard/);assert.equal(io,0);
});
test("cache rebuild reparses unchanged versions, retains old caches until success and preserves live document identity",async t=>{
  const f=fixture({browser:true}),file=f.active,content="---\ntags: [real]\n---\n# Exact bytes\r\n",document={file:{path:file.path,name:file.name,basename:file.basename,extension:file.extension,stat:{...file.stat}},content,version:"same-version",hasBom:false};let held=null,reads=0,fail=false;
  browserRequest=async route=>{assert.match(route,/^\/api\/metadata\/documents\?/);reads++;if(held)await held.promise;if(fail)throw Error("Controlled cache read failure");return{status:200,value:{root:f.snapshot.root,revision:1,snapshot:f.snapshot,documents:[structuredClone(document)],errors:[]}};};
  f.app.notifyEditor=async()=>{};f.app.dotNet={invokeMethodAsync:async()=>{}};f.app.workspace.sessions=new Map();f.app.workspace.acceptExternalDocuments=()=>{};const cache=f.app.metadataCache=new f.feature.MetadataCache(f.app);t.after(()=>cache.pause());cache.updateUserIgnoreFilters(false);await cache.initialize(f.snapshot.root);
  const original=cache.getFileCache(file);original.tags=[{tag:"#stale",position:{start:{offset:0,line:0,col:0},end:{offset:0,line:0,col:0}}}];assert.ok(cache.getTags()["#stale"]);
  held=gate();const operation=api.rebuildVaultCache(f.app);await new Promise(resolve=>setImmediate(resolve));assert.equal(cache.getFileCache(file),original);held.resolve();await operation;held=null;
  assert.notEqual(cache.getFileCache(file),original);assert.equal(cache.getTags()["#stale"],undefined);assert.equal(cache.getTags()["#real"],1);assert.equal(f.app.vault.getFileByPath(file.path),file);assert.equal(cache.getDocument(file.path).document.version,"same-version");assert.equal(cache.getDocument(file.path).text,content);assert.equal(reads,2);
  const accepted=cache.getFileCache(file);fail=true;await assert.rejects(api.rebuildVaultCache(f.app),/Controlled cache read failure/);assert.equal(cache.getFileCache(file),accepted);fail=false;await api.rebuildVaultCache(f.app);assert.notEqual(cache.getFileCache(file),accepted);
  const before=cache.getDocument(file.path);held=gate();document.content="# Later source\n";const retired=cache.refresh();f.app.vault.beginSelection();held.resolve();await retired;held=null;assert.equal(cache.getDocument(file.path),before);assert.equal(cache.getDocument(file.path).text,content);
});

async function initializedQueuedCache(t, { snapshotInMetadata = true } = {}) {
  const f = fixture({ browser: true }), file = f.active;
  const peerFile = { path: "Notes/Peer.md", name: "Peer.md", basename: "Peer", extension: "md", stat: { size: 13, ctime: 1, mtime: 1 } };
  f.snapshot.files.push(peerFile); f.app.vault.setSnapshot(f.snapshot);
  const documents = f.snapshot.files.map(entry => ({ file: structuredClone(entry), content: entry === peerFile ? "# Saved peer\n" : "# Exact bytes\r\n[[Peer]]\n", version: "same-version", hasBom: false }));
  const peerDocument = documents.find(document => document.file.path === peerFile.path);
  // These are the workspace's session and acknowledgement ports. The real
  // initialized MetadataCache and Vault below own every queue and index update.
  const peer = { document: peerDocument, text: peerDocument.content, dirty: false, isSaving: false };
  const requests = [], acknowledgements = [];
  let held = null;
  browserRequest = async route => {
    requests.push(route);
    if (route === "/api/vault") { return { status: 200, value: structuredClone(f.snapshot) }; }
    if (route.startsWith("/api/vault/revision?")) { return { status: 200, value: { root: f.snapshot.root, revision: 1 } }; }
    assert.match(route, /^\/api\/metadata\/documents\?/);
    if (held) { held.entered.resolve(); await held.release.promise; }
    return { status: 200, value: { root: f.snapshot.root, revision: 1, ...(snapshotInMetadata ? { snapshot: structuredClone(f.snapshot) } : {}), documents: structuredClone(documents), errors: [] } };
  };
  f.app.workspace.sessions = new Map([[peerFile.path, peer]]);
  Object.defineProperty(f.app.workspace, "hasUnsavedChanges", { get: () => [...f.app.workspace.sessions.values()].some(session => session.dirty || session.isSaving) });
  f.app.workspace.acceptExternalDocuments = incoming => acknowledgements.push(incoming);
  f.app.notifyEditor = async () => {};
  f.app.dotNet = { invokeMethodAsync: async () => {} };
  const cache = f.app.metadataCache = new f.feature.MetadataCache(f.app);
  t.after(() => cache.pause());
  cache.updateUserIgnoreFilters(false); await cache.initialize(f.snapshot.root);
  return { ...f, cache, file, peerFile, peer, peerDocument, requests, acknowledgements, hold() { held = { entered: gate(), release: gate() }; return held; }, release() { const prior = held; held = null; prior.release.resolve(); } };
}

for (const snapshotInMetadata of [true, false]) for (const changed of ["settings owner", "dirty peer"]) {
  test(`queued cache rebuild refuses a changed ${changed} before new I/O (${snapshotInMetadata ? "included" : "separate"} snapshot)`, async t => {
    const f = await initializedQueuedCache(t, { snapshotInMetadata }), original = f.cache.getFileCache(f.file);
    const held = f.hold(), ordinary = f.cache.refresh();
    await held.entered.promise;
    let owned = true;
    const rebuilding = api.rebuildVaultCache(f.app, () => owned);
    const refused = assert.rejects(rebuilding, /inactive|changed/);
    // Let rebuild pass its workspace-idle boundary and queue behind the read.
    await new Promise(resolve => setImmediate(resolve));
    if (changed === "settings owner") { owned = false; }
    else { f.peer.text = "# Unsaved peer Ω\r\n[[Café Ω]]\n"; f.peer.dirty = true; }
    const peerBefore = { ...f.peer };
    assert.equal(f.cache.getFileCache(f.file), original);
    f.release(); await ordinary; await refused;
    assert.deepEqual(f.requests, Array(2).fill([`/api/metadata/documents?root=${encodeURIComponent(f.snapshot.root)}`, ...(snapshotInMetadata ? [] : ["/api/vault"])]).flat());
    assert.equal(f.cache.getFileCache(f.file), original);
    assert.equal(f.cache.getDocument(f.file.path).text, "# Exact bytes\r\n[[Peer]]\n");
    assert.equal(f.cache.resolvedLinks[f.file.path][f.peerFile.path], 1);
    assert.equal(f.app.vault.getFileByPath(f.file.path), f.file);
    assert.equal(f.app.workspace.sessions.get(f.peerFile.path), f.peer);
    assert.equal(f.peer.document, f.peerDocument);
    assert.deepEqual(f.peer, peerBefore);
    assert.equal(f.cache.getDocument(f.peerFile.path).text, f.peer.text);
    assert.equal(f.acknowledgements.length, 2);
  });
}

test("refused forced refresh cannot turn an ordinary queued revision poll into an index read", async t => {
  const f = await initializedQueuedCache(t), held = f.hold(), ordinary = f.cache.refresh();
  await held.entered.promise;
  const refused = assert.rejects(f.cache.refresh(true, false, () => false), /inactive|changed/);
  f.release(); await ordinary; await refused;
  await f.cache.refresh(false);
  assert.deepEqual(f.requests, [
    `/api/metadata/documents?root=${encodeURIComponent(f.snapshot.root)}`,
    `/api/metadata/documents?root=${encodeURIComponent(f.snapshot.root)}`,
    `/api/vault/revision?root=${encodeURIComponent(f.snapshot.root)}`,
  ]);
});

for (const changed of ["settings owner", "dirty peer"]) {
  test(`cache rebuild refuses a changed ${changed} before a sequential fallback snapshot read`, async t => {
    const f = await initializedQueuedCache(t, { snapshotInMetadata: false }), original = f.cache.getFileCache(f.file);
    const held = f.hold(); let owned = true;
    const rebuilding = api.rebuildVaultCache(f.app, () => owned);
    const refused = assert.rejects(rebuilding, /inactive|changed/);
    await held.entered.promise;
    if (changed === "settings owner") { owned = false; }
    else { f.peer.text = "# Exact unsaved peer Ω\r\n"; f.peer.dirty = true; }
    const peerBefore = { ...f.peer };
    f.release(); await refused;
    assert.deepEqual(f.requests, [
      `/api/metadata/documents?root=${encodeURIComponent(f.snapshot.root)}`, "/api/vault",
      `/api/metadata/documents?root=${encodeURIComponent(f.snapshot.root)}`,
    ]);
    assert.equal(f.cache.getFileCache(f.file), original);
    assert.equal(f.cache.getDocument(f.file.path).text, "# Exact bytes\r\n[[Peer]]\n");
    assert.equal(f.cache.resolvedLinks[f.file.path][f.peerFile.path], 1);
    assert.equal(f.app.vault.getFileByPath(f.file.path), f.file);
    assert.equal(f.app.workspace.sessions.get(f.peerFile.path), f.peer);
    assert.equal(f.peer.document, f.peerDocument);
    assert.deepEqual(f.peer, peerBefore);
    assert.equal(f.acknowledgements.length, 1);
  });
}
