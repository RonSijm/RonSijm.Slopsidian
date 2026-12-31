import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { root, startHost } from "./host.mjs";
import { createHash } from "node:crypto";
import { requestWithVersion } from "./core-settings-versions.mjs";

let directory;
let BrowserVault;
let definitions;
let legacyIds;
let parsePropertyValue;
let inferPropertyType;
let Vault;
let VaultConfiguration;
let clientHost;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "browser-tests-"));
  const entry = join(directory, "browser-vault.mjs");
  await build({ stdin: { contents: 'export { BrowserVault } from "./client/browser-vault"; export { Vault } from "./client/vault"; export { VaultConfiguration } from "./client/configuration"; export { configureBrowserHost } from "./client/contracts"; export { parsePropertyValue, inferPropertyType } from "./client/property-types";', resolveDir: root }, outfile: entry, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent" });
  const module = await import(pathToFileURL(entry).href);
  ({ BrowserVault, Vault, VaultConfiguration, parsePropertyValue, inferPropertyType } = module);
  module.configureBrowserHost({ request: (path, method, body) => clientHost.request(path, method, body) });
  const host = await startHost();
  try {
    const snapshot = await (await host.request("/api/core")).json();
    definitions = snapshot.plugins.map(plugin => ({ ...plugin, defaultOn: plugin.configuredEnabled }));
    legacyIds = ["file-explorer", "templates", "daily-notes", "zk-prefixer", "random-note"];
  } finally {
    await host.stop();
  }
});
after(async () => {
  if (directory) {
    await rm(directory, { recursive: true });
  }
});

class Folder {
  kind = "directory";
  children = new Map();
  permission = "granted";
  failWrite = false;
  caseInsensitive = false;
  constructor(name, root) { this.name = name; this.root = root ?? this; }
  async isSameEntry(other) { return this === other; }
  async queryPermission() { return this.permission; }
  async requestPermission() { return this.permission; }
  check() {
    if (this.root.permission !== "granted") {
      throw new DOMException("Fixture permission revoked", "NotAllowedError");
    }
  }
  async *entries() { this.check(); yield* this.children; }
  async getDirectoryHandle(name, options = {}) { return this.child(name, "directory", options.create); }
  async getFileHandle(name, options = {}) { return this.child(name, "file", options.create); }
  child(name, kind, create) {
    this.check();
    const key = this.root.caseInsensitive ? [...this.children.keys()].find(key => key.toLowerCase() === name.toLowerCase()) ?? name : name;
    let child = this.children.get(key);
    if (!child && create) {
      child = kind === "directory" ? new Folder(name, this.root) : new DiskFile(name, this.root);
      this.children.set(name, child);
    }
    if (!child) {
      throw new DOMException("Not found: " + name, "NotFoundError");
    }
    if (child.kind !== kind) {
      throw new DOMException("Wrong entry kind", "TypeMismatchError");
    }
    return child;
  }
  async removeEntry(name, options = {}) {
    this.check();
    const key = this.root.caseInsensitive ? [...this.children.keys()].find(key => key.toLowerCase() === name.toLowerCase()) ?? name : name;
    const child = this.children.get(key);
    if (!child) { throw new DOMException("Not found: " + name, "NotFoundError"); }
    if (child.kind === "directory" && child.children.size && !options.recursive) { throw new DOMException("Directory is not empty: " + name, "InvalidModificationError"); }
    this.children.delete(key);
  }
}
class DiskFile {
  kind = "file";
  bytes = new Uint8Array();
  modified = 1;
  constructor(name, root) { this.name = name; this.root = root; }
  async isSameEntry(other) { return this === other; }
  set(value) { this.bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value); this.modified++; }
  async getFile() { this.root.check(); return new File([this.bytes], this.name, { lastModified: this.modified }); }
  async createWritable() {
    let bytes;
    return {
      write: async value => { bytes = new Uint8Array(value); },
      close: async () => {
        if (this.root.failWrite) {
          throw new DOMException("Fixture disk is full", "QuotaExceededError");
        }
        this.set(bytes);
      },
      abort: async () => {},
    };
  }
}
async function put(root, path, content) {
  const parts = path.split("/");
  let folder = root;
  for (const part of parts.slice(0, -1)) {
    folder = await folder.getDirectoryHandle(part, { create: true });
  }
  const file = await folder.getFileHandle(parts.at(-1), { create: true });
  file.set(content);
  return file;
}
async function fixture() {
  const folder = new Folder("Browser fixture");
  const records = new Map();
  const store = { list: async () => [...records.values()], put: async record => { records.set(record.id, record); } };
  const host = new BrowserVault(definitions, legacyIds, store);
  await host.initialize();
  const id = await host.select(folder);
  assert.equal((await host.request("/api/vault/open", "POST", { path: id })).status, 200);
  return { host, folder, id, store };
}
function data(response) { assert.equal(response.status, 200, response.error); return response.value; }

function locatorAlias(file, folder) {
  file.isSameEntry = async function(other) { return this.root === other.root && this.name === other.name; };
  file.getFile = () => DiskFile.prototype.getFile.call(folder.children.get(file.name));
  return file;
}

function recreateSameBytes(folder,name) {
  const previous = folder.children.get(name), replacement = new DiskFile(name,folder.root);
  replacement.set(previous.bytes); replacement.modified = previous.modified + 100;
  folder.children.set(name,locatorAlias(replacement,folder)); return replacement;
}

test("browser public adapter raw text retains leading BOMs while ordinary Vault stays logical", async () => {
  const { host, folder } = await fixture(); clientHost = host; const vault = new Vault(async () => {}); vault.setSnapshot(data(await host.request("/api/vault")));
  for (const path of ["Raw.md", ".adapter-raw/Raw.txt"]) {
    const original = "\ufeff\ufeffRaw Ω\r\nEmbedded \ufeff marker\n", stored = await put(folder, path, original); await vault.refresh();
    assert.equal(await vault.adapter.read(path), original);
    const file = vault.getFileByPath(path); if (file) assert.equal(await vault.read(file), original.slice(1));
    let seen; const expected = original.replace("Raw", "Processed");
    assert.equal(await vault.adapter.process(path, text => { seen = text; return text.replace("Raw", "Processed"); }), expected);
    assert.equal(seen, original); assert.deepEqual(stored.bytes, new TextEncoder().encode(expected));
    await vault.adapter.write(path, "Exact replacement Ω\r\n");
    assert.deepEqual(stored.bytes, new TextEncoder().encode("Exact replacement Ω\r\n"), "an explicit adapter write may remove every old leading BOM");
    await vault.adapter.write(path, "\ufeff\ufeffExplicit markers Ω\n");
    assert.deepEqual(stored.bytes, new TextEncoder().encode("\ufeff\ufeffExplicit markers Ω\n"));
  }
});

test("browser adapter BOM-only append boundaries and process no-op keep exact stored bytes", async () => {
  const { host, folder } = await fixture(); clientHost = host; const vault = new Vault(async () => {}); vault.setSnapshot(data(await host.request("/api/vault"))); const path = ".adapter-raw/Boundaries.txt";
  for (const original of ["", "\ufeff", "\ufeff\ufeff", "\ufeffText\r\n"]) for (const addition of ["", "\ufeffSuffix Ω\r\n", "\ufeff\ufeff"]) {
    const stored = await put(folder, path, original); await vault.adapter.append(path, addition);
    assert.deepEqual(stored.bytes, new TextEncoder().encode(original + addition), "append must not coalesce an old BOM with a BOM supplied as new data");
    const modified = stored.modified; assert.equal(await vault.adapter.process(path, text => text), original + addition); assert.equal(stored.modified, modified, "raw identity callback is a no-op");
  }
  const stored = await put(folder, path, "\ufeff"); assert.equal(await vault.adapter.process(path, text => text.slice(1)), ""); assert.equal(stored.bytes.length, 0, "callback may remove the final marker");
});

test("browser public adapter raw writes retain configuration, stale-version and queued-owner guards", async () => {
  const { host, folder } = await fixture(); clientHost = host;
  const vault = new Vault(async () => {}, undefined, key => configuration.get("app", key), undefined, (root, path) => configuration.adapterChanged(root, path)), configuration = new VaultConfiguration({ vault }); vault.setSnapshot(data(await host.request("/api/vault")));
  const preferences = { rawAdapter: "before", future: { retain: [true, "Ω"] } }, storedApp = await put(folder, ".obsidian/app.json", "\ufeff" + JSON.stringify(preferences)); await configuration.read("app");
  const replacement = JSON.stringify({ ...preferences, rawAdapter: "after" }) + "\r\n"; await vault.adapter.write(".obsidian/app.json", replacement);
  assert.deepEqual(storedApp.bytes, new TextEncoder().encode(replacement)); assert.deepEqual(configuration.get("app", "future"), preferences.future); assert.equal(configuration.get("app", "rawAdapter"), "after");
  const original = "\ufeffStored Ω\r\n", newer = "\ufeffExternal replacement Ω\n", stored = await put(folder, "Raw-owner.txt", original); await vault.refresh();
  await assert.rejects(vault.adapter.process("Raw-owner.txt", text => { assert.equal(text, original); stored.set(newer); return text + "blocked"; }), /changed|conflict|version|replaced/i); assert.deepEqual(stored.bytes, new TextEncoder().encode(newer));
  let release, entered, called = false; const started = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { release = resolve; });
  const holding = vault.enqueueFileOperation("Raw-owner.txt", () => { entered(); return gate; }); await started;
  const queued = vault.adapter.process("Raw-owner.txt", text => { called = true; return text + "blocked"; }); vault.beginSelection(); release(); await holding;
  await assert.rejects(queued, /selected vault changed/i); assert.equal(called, false); assert.deepEqual(stored.bytes, new TextEncoder().encode(newer));
});

test("browser raw adapter counts every leading BOM byte at the hidden text limit without partial writes", { timeout: 30000 }, async () => {
  const { host, folder } = await fixture(); clientHost = host;
  const vault = new Vault(async () => {}); vault.setSnapshot(data(await host.request("/api/vault")));
  const path = ".adapter-limit.txt", raw = "\ufeff\ufeff" + "x".repeat(16 * 1024 * 1024 - 6), stored = await put(folder, path, raw);
  assert.equal(await vault.adapter.read(path), raw);
  const modified = stored.modified; let observed;
  assert.equal(await vault.adapter.process(path, value => { observed = value; return value; }), raw); assert.equal(observed, raw); assert.equal(stored.modified, modified);
  await assert.rejects(vault.adapter.append(path, "\ufeff"), /16 MiB/);
  assert.equal(stored.modified, modified); assert.deepEqual(stored.bytes, new TextEncoder().encode(raw));
  const oversized = await put(folder, path + ".oversized", raw + "\ufeff"); let called = false;
  await assert.rejects(vault.adapter.process(path + ".oversized", () => { called = true; return "blocked"; }), /16 MiB/);
  assert.equal(called, false); assert.equal(oversized.bytes.length, stored.bytes.length + 3);
});

test("browser ordinary save rejects an aliased same-byte replacement before closing its stream", async () => {
  const {host,folder} = await fixture(), original = locatorAlias(await put(folder,"Save.md","Original"),folder), writable = original.createWritable.bind(original);
  original.createWritable = async () => { const stream = await writable(); return {...stream,write:async bytes=>{await stream.write(bytes);recreateSameBytes(folder,"Save.md");}}; };
  const response = await host.request("/api/file","PUT",{path:"Save.md",content:"Must not publish",version:createHash("sha256").update("Original").digest("hex")});
  assert.equal(response.status,409); assert.equal(await (await folder.getFileHandle("Save.md")).getFile().then(f=>f.text()),"Original");
});

test("browser permanent deletion retains an aliased same-byte replacement during inventory refresh", async () => {
  const {host,folder,id} = await fixture(); locatorAlias(await put(folder,"Delete.md","Keep replacement"),folder);
  const entries = folder.entries.bind(folder); let armed = true;
  folder.entries = async function*(){if(armed){armed=false;recreateSameBytes(folder,"Delete.md");}yield* entries();};
  const response = await host.request("/api/files/delete","POST",{root:id,path:"Delete.md",version:createHash("sha256").update("Keep replacement").digest("hex")});
  assert.equal(response.status,409); assert.equal(await (await folder.getFileHandle("Delete.md")).getFile().then(f=>f.text()),"Keep replacement");
});

test("browser folder move retains a same-byte source replacement and reports its verified destination", async () => {
  const {host,folder,id} = await fixture(), source = await folder.getDirectoryHandle("From",{create:true}), original = locatorAlias(await put(source,"Child.bin",new Uint8Array([0,255,42])),source), lookup = folder.getDirectoryHandle.bind(folder);
  folder.getDirectoryHandle = async (name,options)=>{const dir=await lookup(name,options); if(name==="To"&&!dir.injected){dir.injected=true;const get=dir.getFileHandle.bind(dir);dir.getFileHandle=async(name,options)=>{const file=await get(name,options);if(options?.create&&!file.injected){file.injected=true;const writable=file.createWritable.bind(file);file.createWritable=async()=>{const stream=await writable();return{...stream,close:async()=>{await stream.close();recreateSameBytes(source,"Child.bin");}};};}return file;};}return dir;};
  const hash=createHash("sha256").update(original.bytes).digest("hex"),response=await host.request("/api/files/folders/rename","POST",{root:id,path:"From",newPath:"To",manifest:[{path:"From/Child.bin",version:hash}],folders:[],edits:[]});
  assert.equal(response.status,500);assert.match(response.error,/copied to 'To'.*source could not be fully removed/);
  assert.deepEqual((await source.getFileHandle("Child.bin")).bytes,original.bytes);assert.deepEqual((await (await lookup("To")).getFileHandle("Child.bin")).bytes,original.bytes);
});

test("browser folder copy rollback retains a recreated same-byte output after a later copy fails", async () => {
  const {host,folder,id}=await fixture(),source=await folder.getDirectoryHandle("From",{create:true});await put(source,"A.bin",new Uint8Array([0,1]));await put(source,"B.bin",new Uint8Array([2,3]));
  const lookup=folder.getDirectoryHandle.bind(folder);
  folder.getDirectoryHandle=async(name,options)=>{const dir=await lookup(name,options);if(name==="To"&&!dir.injected){dir.injected=true;const get=dir.getFileHandle.bind(dir);dir.getFileHandle=async(name,options)=>{const file=await get(name,options);locatorAlias(file,dir);if(name==="B.bin"&&options?.create){file.createWritable=async()=>({write:async()=>{recreateSameBytes(dir,"A.bin");},close:async()=>{throw new DOMException("Later copy failed","QuotaExceededError");},abort:async()=>{}});}return file;};}return dir;};
  const response=await host.request("/api/files/copy","POST",{root:id,path:"From",newPath:"To",kind:"folder"});
  assert.equal(response.status,500);assert.match(response.error,/changed or unremovable copies were retained/);const target=await lookup("To");assert.deepEqual((await target.getFileHandle("A.bin")).bytes,new Uint8Array([0,1]));assert.ok(!target.children.has("B.bin"));assert.equal(source.children.size,2);
});

test("browser theme rollback preserves a recreated same-byte acknowledged stylesheet", async () => {
  const {host,folder,id}=await fixture(),base=".obsidian/themes/Witness",oldCss="body{color:red}",newCss="body{color:blue}",manifest='{"name":"Witness","version":"1"}',sha=text=>createHash("sha256").update(text).digest("hex");
  const css=await put(folder,base+"/theme.css",oldCss),file=await put(folder,base+"/manifest.json",manifest),theme=await directoryHandle(folder,base);locatorAlias(css,theme);
  file.createWritable=async()=>({write:async()=>{recreateSameBytes(theme,"theme.css");},close:async()=>{throw new DOMException("Manifest publication failed","QuotaExceededError");},abort:async()=>{}});
  const response=await host.request("/api/appearance/theme","PUT",{root:id,name:"Witness",cssBase64:Buffer.from(newCss).toString("base64"),manifestBase64:Buffer.from('{"name":"Witness","version":"2"}').toString("base64"),expectedVersion:sha(oldCss),expectedManifestVersion:sha(manifest)});
  assert.equal(response.status,500);assert.match(response.error,/Rollback is incomplete/);assert.equal(await (await theme.getFileHandle("theme.css")).getFile().then(f=>f.text()),newCss);assert.equal(await file.getFile().then(f=>f.text()),manifest);
});

test("browser plugin update rollback preserves a recreated same-byte acknowledged script", async () => {
  const {host,folder,id}=await fixture(),name="witness-plugin",api="/api/community-plugins/"+name,before=browserCommunityBundle(name),after=browserCommunityBundle(name,"2.0.0");
  data(await host.request(api,"POST",{root:id,...before.request}));const installed=data(await host.request(api+"?"+new URLSearchParams({root:id}))),plugin=await directoryHandle(folder,".obsidian/plugins/"+name),main=await plugin.getFileHandle("main.js"),manifest=await plugin.getFileHandle("manifest.json");locatorAlias(main,plugin);
  manifest.createWritable=async()=>({write:async()=>{recreateSameBytes(plugin,"main.js");},close:async()=>{throw new DOMException("Manifest publication failed","QuotaExceededError");},abort:async()=>{}});
  const response=await host.request(api,"POST",{root:id,...after.request,version:installed.version});assert.equal(response.status,500);assert.match(response.error,/rollback\/cleanup is incomplete/);assert.deepEqual((await plugin.getFileHandle("main.js")).bytes,new Uint8Array(after.code));assert.deepEqual(manifest.bytes,new Uint8Array(before.manifest));
});

test("browser configuration writes reject same-byte locator replacement after their request baseline is read", async () => {
  const {host,folder,id}=await fixture(),file=await put(folder,".obsidian/app.json",'{"future":true}'),parent=await directoryHandle(folder,".obsidian");locatorAlias(file,parent);const sha=createHash("sha256").update(file.bytes).digest("hex");
  const values={get future(){recreateSameBytes(parent,"app.json");return false;}};
  const response=await host.request("/api/configuration/app","PUT",{root:id,version:sha,data:values});assert.equal(response.status,409);assert.equal(await (await parent.getFileHandle("app.json")).getFile().then(f=>f.text()),'{"future":true}');
});

test("browser trash preview and copy reject a same-byte replacement during their final read", async () => {
  for(const kind of["preview","copy"]){const {host,folder,id}=await fixture(),file=await put(folder,".trash/Note.md","# Retain\r\n"),trash=await directoryHandle(folder,".trash");locatorAlias(file,trash);const mixed=kind==="copy",listing=data(await host.request((mixed?"/api/files/trash/items/list?":"/api/files/trash/list?")+new URLSearchParams({root:id}))),entry=listing.entries[0];
    let remaining=mixed?2:1;const read=file.getFile.bind(file);file.getFile=async()=>{const observed=await read(),arrayBuffer=observed.arrayBuffer.bind(observed);observed.arrayBuffer=async()=>{const bytes=await arrayBuffer();if(--remaining===0)recreateSameBytes(trash,"Note.md");return bytes;};return observed;};
    const query=new URLSearchParams({root:id,path:entry.path,token:entry.token,version:createHash("sha256").update(file.bytes).digest("hex")}),response=await host.request((mixed?"/api/files/trash/items/copy?":"/api/files/trash/preview?")+query);assert.equal(response.status,409);assert.equal(await (await trash.getFileHandle("Note.md")).getFile().then(f=>f.text()),"# Retain\r\n");
  }
});

test("browser trash reviews retire on successful same-root reopen while cancelled opens keep the selection", async () => {
  const {host,folder,id}=await fixture();await put(folder,".trash/Note.md","# Retain");const query=entry=>new URLSearchParams({root:id,path:entry.path,token:entry.token}),single=data(await host.request("/api/files/trash/list?"+new URLSearchParams({root:id}))).entries[0],mixed=data(await host.request("/api/files/trash/items/list?"+new URLSearchParams({root:id}))).entries[0];
  data(await host.request("/api/vault/open","POST",{path:id}));assert.equal((await host.request("/api/files/trash/preview?"+query(single))).status,409);assert.equal((await host.request("/api/files/trash/items/inspect?"+query(mixed))).status,409);
  const fresh=data(await host.request("/api/files/trash/list?"+new URLSearchParams({root:id}))).entries[0];assert.notEqual((await host.request("/api/vault/open","POST",{path:"not-a-vault"})).status,200);assert.equal((await host.request("/api/files/trash/preview?"+query(fresh))).status,200);
});

test("browser FileManager move retains a same-byte source recreated after its destination copy", async () => {
  const { host, folder, id } = await fixture(), text = "Stored source\r\n";
  const original = locatorAlias(await put(folder, "Source.md", text), folder), lookup = folder.getFileHandle.bind(folder);
  folder.getFileHandle = async (name, options) => {
    const file = await lookup(name, options);
    if (name === "Moved.md" && options?.create && !file.injected) {
      file.injected = true; const create = file.createWritable.bind(file);
      file.createWritable = async () => { const stream = await create(); return { ...stream, close: async () => {
        await stream.close(); const replacement = locatorAlias(new DiskFile("Source.md", folder), folder); replacement.set(text); replacement.modified = original.modified + 100; folder.children.set("Source.md", replacement);
      } }; };
    }
    return file;
  };
  const result = await host.request("/api/files/rename", "POST", { root: id, path: "Source.md", newPath: "Moved.md", version: createHash("sha256").update(text).digest("hex"), edits: [] });
  assert.equal(result.status, 409, result.error);
  assert.equal(await (await (await folder.getFileHandle("Source.md")).getFile()).text(), text);
  assert.equal(folder.children.has("Moved.md"), false, "only the acknowledged own copy may be cleaned up");
});

test("browser edit rollback preserves a same-byte acknowledged output recreated before a later edit fails", async () => {
  const { host, folder, id } = await fixture();
  locatorAlias(await put(folder, "First.md", "Before first"), folder);
  const second = await put(folder, "Second.md", "Before second");
  second.createWritable = async () => ({ write: async () => {
    const replacement = locatorAlias(new DiskFile("First.md", folder), folder); replacement.set("After first"); replacement.modified += 100; folder.children.set("First.md", replacement);
  }, close: async () => { throw new DOMException("Owned fixture write failure", "QuotaExceededError"); }, abort: async () => {} });
  const hash = text => createHash("sha256").update(text).digest("hex");
  const result = await host.request("/api/files/edit", "POST", { root: id, edits: [{ path: "First.md", version: hash("Before first"), content: "After first" }, { path: "Second.md", version: hash("Before second"), content: "After second" }] });
  assert.equal(result.status, 500); assert.match(result.error, /rollback.*incomplete|newer.*retained/i);
  assert.equal(await (await (await folder.getFileHandle("First.md")).getFile()).text(), "After first");
  assert.equal(await (await second.getFile()).text(), "Before second");
});

test("browser visible adapter process rejects an identical-byte replacement after its callback read", async () => {
  const { host, folder } = await fixture(); clientHost = host;
  const original = await put(folder, "State.txt", "Stored source Ω\r\n"), vault = new Vault(async () => {});
  vault.setSnapshot(data(await host.request("/api/vault")));
  await assert.rejects(vault.adapter.process("State.txt", text => {
    const replacement = new DiskFile("State.txt", folder); replacement.set("Stored source Ω\r\n"); folder.children.set("State.txt", replacement);
    return text + "Must not overwrite a replacement";
  }), /changed|replaced|identity|ancestor|conflict/i);
  assert.equal(await (await (await folder.getFileHandle("State.txt")).getFile()).text(), "Stored source Ω\r\n");
  assert.equal(await (await original.getFile()).text(), "Stored source Ω\r\n");
});

test("browser visible adapter write can explicitly replace invalid text bytes without decoding the previous file", async () => {
  const { host, folder } = await fixture(); clientHost = host;
  await put(folder, "Repair.txt", Uint8Array.of(255, 254, 65, 0));
  const vault = new Vault(async () => {}); vault.setSnapshot(data(await host.request("/api/vault")));
  await assert.rejects(vault.adapter.read("Repair.txt"));
  await vault.adapter.write("Repair.txt", "Explicit replacement Ω 😀\r\n");
  assert.equal(await (await (await folder.getFileHandle("Repair.txt")).getFile()).text(), "Explicit replacement Ω 😀\r\n");
  assert.equal(await vault.adapter.read("Repair.txt"), "Explicit replacement Ω 😀\r\n");
});

test("browser adapter text, binary and mutation witnesses reject changed metadata when handles alias a recreated path", async () => {
  const {host,folder,id}=await fixture(),path="Aliased.txt",text="Same stored bytes\r\n";
  const original=await put(folder,path,text),samePath=async function(other){return this.root===other.root&&this.name===other.name;};
  original.isSameEntry=samePath;original.getFile=()=>DiskFile.prototype.getFile.call(folder.children.get(path));
  const inspected=data(await host.request("/api/adapter/text?"+new URLSearchParams({root:id,path,inspect:"true"}))),binary=data(await host.request("/api/adapter/file?"+new URLSearchParams({root:id,path}))),review=data(await host.request("/api/adapter/operations/prepare","POST",{root:id,path,operation:"remove"}));
  const replacement=new DiskFile(path,folder);replacement.set(text);replacement.modified=original.modified+100;replacement.isSameEntry=samePath;folder.children.set(path,replacement);
  assert.equal(await replacement.isSameEntry(original),true,"model the actual OPFS locator-equivalence observation");
  assert.equal((await host.request("/api/adapter/text","PUT",{root:id,path,content:"blocked",version:inspected.version,identity:inspected.identity})).status,409);
  assert.equal((await host.request("/api/adapter/file","PUT",{root:id,path,base64:"AA==",version:binary.version,identity:binary.identity})).status,409);
  assert.equal((await host.request("/api/adapter/operations/commit","POST",{root:id,token:review.token})).status,409);
  assert.equal(await(await replacement.getFile()).text(),text);
});

test("browser adapter rechecks metadata after writing the staged stream and aborts an unchanged-byte external modification", async () => {
  const{host,folder}=await fixture();clientHost=host;const file=await put(folder,"State.txt","Same source"),create=file.createWritable.bind(file);let closed=false,aborted=false;
  file.createWritable=async()=>{const stream=await create();return{write:async bytes=>{await stream.write(bytes);file.set("Same source");},close:async()=>{closed=true;await stream.close();},abort:async()=>{aborted=true;await stream.abort();}}};
  const vault=new Vault(async()=>{});vault.setSnapshot(data(await host.request("/api/vault")));
  await assert.rejects(vault.adapter.process("State.txt",text=>text+"must not write"),/metadata changed/);
  assert.equal(closed,false);assert.equal(aborted,true);assert.equal(await(await file.getFile()).text(),"Same source");
});

test("browser adapter encoding and file-kind matrix preserves exact UTF-8/BOM bytes and refuses malformed processing", async () => {
  const{host,folder}=await fixture();clientHost=host;const vault=new Vault(async()=>{});vault.setSnapshot(data(await host.request("/api/vault")));
  const content="Ω 😀\r\nNUL:\0\nEmbedded \ufeff marker\r\n";
  for(const[index,extension]of["md","txt","json","csv","svg","canvas","bin",""].entries()){
    const path="State"+(extension?"."+extension:""),bom=index%2===0;await put(folder,path,(bom?"\ufeff":"")+content);if(index%2===0)await vault.refresh();
    assert.equal(await vault.adapter.read(path),(bom?"\ufeff":"")+content);await vault.adapter.append(path,"Added\r\n");assert.equal(await vault.adapter.process(path,text=>text+"Processed\n"),(bom?"\ufeff":"")+content+"Added\r\nProcessed\n");
    assert.deepEqual(Buffer.from(await vault.adapter.readBinary(path)),Buffer.from((bom?"\ufeff":"")+content+"Added\r\nProcessed\n"));await vault.adapter.write(path,"\ufeffExplicit BOM Ω\r\n");assert.deepEqual(Buffer.from(await vault.adapter.readBinary(path)),Buffer.from("\ufeffExplicit BOM Ω\r\n"));
  }
  for(const[index,values]of[[255,254,65,0],[254,255,0,65],[0,0,254,255],[192,175],[237,160,128],[244,144,128,128],[226,130],[147,65,148]].entries()){
    const path="Invalid-"+index+".txt",bytes=Uint8Array.from(values);await put(folder,path,bytes);await vault.refresh();let invoked=false;
    await assert.rejects(vault.adapter.read(path),/UTF-8/);await assert.rejects(vault.adapter.process(path,()=>{invoked=true;return"must not write";}),/UTF-8/);assert.equal(invoked,false);assert.deepEqual(new Uint8Array(await vault.adapter.readBinary(path)),bytes);
  }
});

test("browser adapter root, folder and selection contracts reject file operations without mutating storage", async () => {
  const{host,folder,id}=await fixture();clientHost=host;const vault=new Vault(async()=>{});vault.setSnapshot(data(await host.request("/api/vault")));await vault.adapter.mkdir("Empty");
  for(const root of["","/","\\"]){assert.equal(await vault.adapter.exists(root,true),true);assert.equal((await vault.adapter.stat(root)).type,"folder");assert.ok((await vault.adapter.list(root)).folders.includes("Empty"));}
  for(const path of["","/","Empty"]){let invoked=false;for(const action of[()=>vault.adapter.read(path),()=>vault.adapter.readBinary(path),()=>vault.adapter.write(path,"blocked"),()=>vault.adapter.writeBinary(path,new ArrayBuffer(0)),()=>vault.adapter.append(path,"blocked"),()=>vault.adapter.appendBinary(path,new ArrayBuffer(0)),()=>vault.adapter.process(path,()=>{invoked=true;return"blocked";})])await assert.rejects(action,/requires a file|folder/);assert.equal(invoked,false);}
  for(const path of["../Escape","a/../Escape","C:/Escape","Bad\ud800.txt"]){await assert.rejects(vault.adapter.read(path));await assert.rejects(vault.adapter.write(path,"blocked"));}
  await vault.adapter.write("Epoch.txt","retained");const text=data(await host.request("/api/adapter/text?"+new URLSearchParams({root:id,path:"Epoch.txt",inspect:"true"}))),binary=data(await host.request("/api/adapter/file?"+new URLSearchParams({root:id,path:"Epoch.txt"})));
  data(await host.request("/api/vault/open","POST",{path:id}));assert.equal((await host.request("/api/adapter/text","PUT",{root:id,path:"Epoch.txt",content:"blocked",version:text.version,identity:text.identity})).status,409);assert.equal((await host.request("/api/adapter/file","PUT",{root:id,path:"Epoch.txt",base64:"AA==",version:binary.version,identity:binary.identity})).status,409);assert.equal(await(await(await folder.getFileHandle("Epoch.txt")).getFile()).text(),"retained");
});

test("browser adapter visible text larger than 16 MiB retains checked read, process, append and overwrite support", {timeout:30000}, async () => {
  const{host,folder}=await fixture();clientHost=host;const text="x".repeat(17*1024*1024)+"Ω 😀\r\n";await put(folder,"Large.txt","\ufeff"+text);const vault=new Vault(async()=>{});vault.setSnapshot(data(await host.request("/api/vault")));
  assert.equal(await vault.adapter.read("Large.txt"),"\ufeff"+text);assert.equal(await vault.adapter.process("Large.txt",value=>value+"Processed"),"\ufeff"+text+"Processed");await vault.adapter.append("Large.txt","Appended");assert.equal(Buffer.from(await(await(await folder.getFileHandle("Large.txt")).getFile()).arrayBuffer()).toString("utf8"),"\ufeff"+text+"ProcessedAppended");
  await vault.adapter.write("Large.txt","Small replacement Ω");assert.deepEqual(Buffer.from(await vault.adapter.readBinary("Large.txt")),Buffer.from("Small replacement Ω"));
});

test("browser adapter mutation reviews execute hidden binary/file/folder copy, rename, recursive removal and local trash", async () => {
  const { host, folder, id } = await fixture();
  const bytes = Uint8Array.of(0,255,254,13,10); await put(folder, ".hidden/Input.bin", bytes); await put(folder, ".hidden/Tree/.raw", "\ufeffΩ\r\n");
  await (await folder.getDirectoryHandle(".hidden")).getDirectoryHandle("Tree").then(handle=>handle.getDirectoryHandle("Empty",{create:true}));
  const run = async (operation,path,newPath,recursive=false) => {const review=data(await host.request("/api/adapter/operations/prepare","POST",{root:id,operation,path,newPath,recursive}));return data(await host.request("/api/adapter/operations/commit","POST",{root:id,token:review.token}));};
  await run("copy",".hidden/Input.bin",".copied/Nested/New.bin");
  assert.deepEqual(new Uint8Array(await(await(await(await folder.getDirectoryHandle(".copied")).getDirectoryHandle("Nested")).getFileHandle("New.bin")).getFile().then(file=>file.arrayBuffer())),bytes);
  await run("rename",".hidden/Input.bin","Visible.bin"); await run("remove","Visible.bin"); assert.equal(folder.children.has("Visible.bin"),false);
  await run("copy",".hidden/Tree",".copied/Tree"); await run("rename",".copied/Tree","Moved"); await run("rmdir","Moved",undefined,true); assert.equal(folder.children.has("Moved"),false);
  const trash=await run("trash-local",".hidden/Tree");assert.match(trash.newPath,/^\.trash\//);assert.equal((await host.request("/api/adapter/stat?"+new URLSearchParams({root:id,path:trash.newPath+"/.raw"}))).value.type,"file");
});

test("browser public adapters expose hidden folder mutations, stable visible TFiles, raw configuration coherence and unsupported system trash", async () => {
  const{host,folder}=await fixture();clientHost=host;const vault=new Vault(async()=>{},undefined,key=>configuration.get("app",key),undefined,(root,path)=>configuration.adapterChanged(root,path)),configuration=new VaultConfiguration({vault});vault.setSnapshot(data(await host.request("/api/vault")));await configuration.read("app");
  await vault.adapter.mkdir(".hidden/Tree/Empty");await vault.adapter.writeBinary(".hidden/Tree/.raw",Uint8Array.of(0,255,42).buffer);await vault.adapter.copy(".hidden/Tree",".hidden/Copied");
  assert.deepEqual(new Uint8Array(await vault.adapter.readBinary(".hidden/Copied/.raw")),Uint8Array.of(0,255,42));
  await vault.adapter.rename(".hidden/Copied/.raw","Visible.bin");const file=vault.getFileByPath("Visible.bin");await vault.adapter.rename("Visible.bin","Moved.bin");assert.equal(vault.getFileByPath("Moved.bin"),file);
  await vault.adapter.write(".hidden/Settings.json",'\ufeff{"adapterValue":"Ω"}\r\n');await vault.adapter.copy(".hidden/Settings.json",".obsidian/app.json");assert.equal(vault.getConfig("adapterValue"),"Ω");
  assert.equal(await vault.adapter.trashSystem(".hidden/Tree"),false);assert.equal(folder.children.get(".hidden").children.has("Tree"),true);
  await vault.adapter.remove("Moved.bin");await vault.adapter.trashLocal(".hidden/Tree");assert.equal(folder.children.get(".hidden").children.has("Tree"),false);assert.equal((await vault.adapter.list(".trash")).folders.length,1);
  await vault.adapter.rmdir(".hidden",true);assert.equal(await vault.adapter.exists(".hidden"),false);
});

test("browser adapter case-only file and folder renames retain payloads and selection retirement rejects queued stale reads", async () => {
  const{host,folder}=await fixture();folder.caseInsensitive=true;clientHost=host;const vault=new Vault(async()=>{});vault.setSnapshot(data(await host.request("/api/vault")));
  await vault.adapter.write(".hidden/Tree/File.bin","kept");await vault.adapter.rename(".hidden/Tree/File.bin",".hidden/Tree/FILE.BIN");assert.equal(await vault.adapter.read(".hidden/Tree/FILE.BIN"),"kept");
  await vault.adapter.rename(".hidden/Tree",".hidden/TREE");assert.equal(await vault.adapter.read(".hidden/TREE/FILE.BIN"),"kept");
  const forwarding=clientHost;let release;const gate=new Promise(resolve=>{release=resolve});clientHost={request:async(...args)=>{const value=await forwarding.request(...args);if(args[0].startsWith("/api/adapter/stat?")){await gate;}return value;}};
  const reading=vault.adapter.stat(".hidden/TREE/FILE.BIN");await new Promise(resolve=>setTimeout(resolve,0));vault.beginSelection();vault.resources.resume();release();await assert.rejects(reading,/vault changed/);clientHost=forwarding;
});

test("browser adapter reviews reject changed bytes, identical replacements, replaced ancestors, new entries and replay", async () => {
  const { host, folder, id } = await fixture();
  const prepare=async(path=".hidden/File.bin",operation="remove",newPath)=>data(await host.request("/api/adapter/operations/prepare","POST",{root:id,operation,path,newPath,recursive:true}));
  const commit=review=>host.request("/api/adapter/operations/commit","POST",{root:id,token:review.token});
  let file=await put(folder,".hidden/File.bin","original"),review=await prepare();file.set("external");assert.equal((await commit(review)).status,409);assert.equal((await commit(review)).status,428);
  review=await prepare();const replacement=new DiskFile("File.bin",folder);replacement.set("external");folder.children.get(".hidden").children.set("File.bin",replacement);assert.equal((await commit(review)).status,409);
  review=await prepare();const parent=new Folder(".hidden",folder);parent.children.set("File.bin",replacement);folder.children.set(".hidden",parent);assert.equal((await commit(review)).status,409);assert.equal(parent.children.has("File.bin"),true);
  await put(folder,".hidden/Tree/A.bin","A");review=await prepare(".hidden/Tree","rmdir");await put(folder,".hidden/Tree/.new","new");assert.equal((await commit(review)).status,409);assert.equal(parent.children.get("Tree").children.size,2);
  review=await prepare();data(await host.request("/api/vault/open","POST",{path:id}));assert.equal((await commit(review)).status,428);
});

test("browser adapter mutations refuse roots, traversal, collisions, overlaps, nonempty nonrecursive rmdir and wrong kinds", async () => {
  const {host,folder,id}=await fixture();await put(folder,".hidden/File.bin","kept");await put(folder,"Target.bin","occupied");
  for(const [operation,path,newPath,recursive,status] of [["remove","/",undefined,false,403],["remove","../escape",undefined,false,400],["remove",".hidden",undefined,false,400],["rmdir",".hidden/File.bin",undefined,true,400],["rmdir",".hidden",undefined,false,409],["copy",".hidden/File.bin","Target.bin",false,409],["rename",".hidden",".hidden/Nested",false,409],["trash-system",".hidden/File.bin",undefined,false,501]]){
    const response=await host.request("/api/adapter/operations/prepare","POST",{root:id,operation,path,newPath,recursive});assert.equal(response.status,status,operation+":"+path+":"+response.error);
  }
  assert.equal(new TextDecoder().decode(folder.children.get(".hidden").children.get("File.bin").bytes),"kept");assert.equal(new TextDecoder().decode(folder.children.get("Target.bin").bytes),"occupied");
});

test("browser partial adapter deletion retains an original file moved into a replacement ancestor and reports the changed subset", async () => {
  const {host,folder,id}=await fixture();await put(folder,".hidden/Tree/A.bin","A");const second=await put(folder,".hidden/Tree/B.bin","B"),parent=folder.children.get(".hidden"),original=parent.children.get("Tree");
  const review=data(await host.request("/api/adapter/operations/prepare","POST",{root:id,operation:"rmdir",path:".hidden/Tree",recursive:true}));
  const remove=original.removeEntry.bind(original);original.removeEntry=async(name,...args)=>{await remove(name,...args);if(name==="A.bin"){const replacement=new Folder("Tree",folder);replacement.children.set("B.bin",second);parent.children.set("Tree",replacement);}};
  const result=await host.request("/api/adapter/operations/commit","POST",{root:id,token:review.token});assert.equal(result.status,500);assert.match(result.error,/changed storage/);assert.match(result.error,/A\.bin/);assert.equal(parent.children.get("Tree").children.get("B.bin"),second);assert.equal(new TextDecoder().decode(second.bytes),"B");
});

test("browser hidden adapter files support text, captured binary FIFO, invalid UTF-8 refusal and append creation without TFiles", async () => {
  const { host, folder } = await fixture(); clientHost = host;
  const vault = new Vault(async () => {}); vault.setSnapshot(data(await host.request("/api/vault")));
  const path = ".obsidian/Adapter/State Ω.json", initial = "\ufeff{\"state\":\"Ω 😀\"}\r\n";
  await vault.adapter.write(path, initial);
  assert.equal(await vault.adapter.read(path), initial); assert.equal(vault.getAbstractFileByPath(path), null);
  const addition = new TextEncoder().encode("Binary\r\n");
  const first = vault.adapter.append(path, "Text\r\n"), second = vault.adapter.appendBinary(path, addition.buffer);
  addition.fill(42);
  const third = vault.adapter.process(path, text => text + "Process\r\n");
  await Promise.all([first, second, third]);
  assert.deepEqual(Buffer.from(await vault.adapter.readBinary(path)), Buffer.from(initial + "Text\r\nBinary\r\nProcess\r\n"));
  await assert.rejects(vault.adapter.process(path, () => { throw new Error("Recover hidden FIFO"); }), /Recover hidden FIFO/);
  await vault.adapter.append(path, "Recovered\r\n");
  await vault.adapter.append(".obsidian/Adapter/New.txt", "Created\r\n");
  assert.equal(await vault.adapter.read(".obsidian/Adapter/New.txt"), "Created\r\n");
  const binary = ".obsidian/Adapter/Raw.bin", bytes = Uint8Array.from([0, 255, 254, 128]);
  await vault.adapter.writeBinary(binary, bytes.buffer); assert.deepEqual(new Uint8Array(await vault.adapter.readBinary(binary)), bytes);
  await assert.rejects(vault.adapter.read(binary), /not valid UTF-8/);
  let callbacks = 0;
  await assert.rejects(vault.adapter.process(binary, () => { callbacks++; return "Lost"; }), /not valid UTF-8/);
  assert.equal(callbacks, 0); assert.deepEqual(new Uint8Array(await vault.adapter.readBinary(binary)), bytes);
});

test("browser adapter writes reject identical-byte file replacements and ancestor replacement with the same retained file handle", async () => {
  const { host, folder, id } = await fixture(), path = ".obsidian/Identity/State.bin", original = Uint8Array.from([0, 255, 42]);
  const firstFile = await put(folder, path, original);
  const read = async () => data(await host.request("/api/adapter/file?" + new URLSearchParams({ root: id, path })));
  const write = receipt => host.request("/api/adapter/file", "PUT", { root: id, path, base64: "AQ==", identity: receipt.identity, version: receipt.version });
  const first = await read(), parent = folder.children.get(".obsidian").children.get("Identity");
  const replacement = new DiskFile("State.bin", folder); replacement.set(original); parent.children.set("State.bin", replacement);
  assert.equal((await write(first)).status, 409); assert.deepEqual(replacement.bytes, original);
  const second = await read(), newParent = new Folder("Identity", folder); newParent.children.set("State.bin", replacement);
  folder.children.get(".obsidian").children.set("Identity", newParent);
  assert.equal((await write(second)).status, 409); assert.deepEqual(replacement.bytes, original);
  assert.equal((await write(await read())).status, 200); assert.deepEqual(replacement.bytes, Uint8Array.of(1));
});

test("browser raw adapter configuration writes refresh watched values, retain original JSON and invalidate stale/invalid cached data", async () => {
  const { host, id } = await fixture(); clientHost = host;
  const vault = new Vault(async () => {}, undefined, key => configuration.get("app", key), undefined, (root, path) => configuration.adapterChanged(root, path));
  const configuration = new VaultConfiguration({ vault }); vault.setSnapshot(data(await host.request("/api/vault")));
  const before = await configuration.write(await configuration.read("app"), { initial: true }), values = { initial: true, adapterConfiguration: { keep: [true, "Ω"] } };
  const changes = [], stop = configuration.watch("app", document => changes.push(document.version));
  try {
    await vault.adapter.write(".obsidian/app.json", "\ufeff" + JSON.stringify(values) + "\r\n");
    assert.deepEqual(vault.getConfig("adapterConfiguration"), values.adapterConfiguration); assert.equal(changes.length, 1);
    await assert.rejects(configuration.write(before, { stale: true }), /changed on disk/);
  } finally { stop(); }
  await assert.rejects(vault.adapter.write(".obsidian/app.json", "{invalid JSON"), /bytes were saved/);
  assert.equal(await vault.adapter.read(".obsidian/app.json"), "{invalid JSON");
  assert.throws(() => vault.getConfig("adapterConfiguration"), /Load the selected vault/);
  await vault.adapter.write(".obsidian/app.json", JSON.stringify(values));
  assert.deepEqual(vault.getConfig("adapterConfiguration"), values.adapterConfiguration);
});

test("browser adapter parent guards abort before close when an identical file handle is moved into a replaced ancestor", async () => {
  const { host, folder, id } = await fixture(), path = ".obsidian/Swap/State.bin", original = Uint8Array.from([0, 255, 254]);
  const file = await put(folder, path, original), receipt = data(await host.request("/api/adapter/file?" + new URLSearchParams({ root: id, path })));
  const createWritable = file.createWritable.bind(file); let closed = false, aborted = false;
  file.createWritable = async () => {
    const stream = await createWritable();
    return { write: async bytes => { await stream.write(bytes); const parent = new Folder("Swap", folder); parent.children.set("State.bin", file); folder.children.get(".obsidian").children.set("Swap", parent); },
      close: async () => { closed = true; await stream.close(); }, abort: async () => { aborted = true; await stream.abort(); } };
  };
  const response = await host.request("/api/adapter/file", "PUT", { root: id, path, version: receipt.version, identity: receipt.identity, base64: "AQ==" });
  assert.equal(response.status, 409); assert.equal(closed, false); assert.equal(aborted, true); assert.deepEqual(file.bytes, original);
});

test("browser adapter sensitive existence is physical and per-segment, while malformed Unicode cannot alias a different filename", async () => {
  const { host, folder, id } = await fixture(); clientHost = host; folder.caseInsensitive = true;
  await put(folder, ".obsidian/Exact Parent/Exact Child/File Ω.json", "{}");
  const vault = new Vault(async () => {}); vault.setSnapshot(data(await host.request("/api/vault")));
  const exact = ".obsidian/Exact Parent/Exact Child/File Ω.json";
  assert.equal(await vault.adapter.exists(exact, true), true);
  for (const other of [exact.replace("Exact Parent", "exact parent"), exact.replace("Exact Child", "EXACT CHILD"), exact.replace("File Ω", "file Ω")]) { assert.equal(await vault.adapter.exists(other), true); assert.equal(await vault.adapter.exists(other, true), false); }
  assert.equal(await vault.adapter.exists("/", true), true); assert.equal(await vault.adapter.exists("", true), true);
  await put(folder, ".obsidian/Replacement �.txt", "Retained\r\n");
  await assert.rejects(vault.adapter.write(".obsidian/Replacement \ud800.txt", "Must not alias"), /valid Unicode/);
  const bad = await host.request("/api/adapter/file", "POST", { root: id, path: ".obsidian/Replacement \ud800.txt", version: null, identity: null, base64: "AQ==" });
  assert.equal(bad.status, 400); assert.equal(await vault.adapter.read(".obsidian/Replacement �.txt"), "Retained\r\n");
});

test("browser delayed configuration acknowledgements cannot overwrite newer raw adapter cache state", async () => {
  const { host } = await fixture(); clientHost = host;
  const vault = new Vault(async () => {}, undefined, key => configuration.get("app", key), undefined, (root, path) => configuration.adapterChanged(root, path));
  const configuration = new VaultConfiguration({ vault }); vault.setSnapshot(data(await host.request("/api/vault")));
  const before = await configuration.write(await configuration.read("app"), { initial: true });
  let release, entered, held = false; const gate = new Promise(resolve => release = resolve), started = new Promise(resolve => entered = resolve);
  clientHost = { request: async (path, method, body) => {
    const response = await host.request(path, method, body);
    if (!held && path === "/api/configuration/app" && method === "PUT") { held = true; entered(); await gate; }
    return response;
  } };
  const pending = configuration.write(before, { adapterRace: "earlier configuration write" });
  try {
    await started; await vault.adapter.write(".obsidian/app.json", JSON.stringify({ adapterRace: "newer adapter write" }));
    const latest = await configuration.read("app"); release(); const completed = await pending;
    assert.equal(completed.version, latest.version); assert.equal(completed.data.adapterRace, "newer adapter write"); assert.equal(vault.getConfig("adapterRace"), "newer adapter write");
  } finally { release(); await pending.catch(() => {}); clientHost = host; }
});

test("browser public append/process and appendBinary share FIFO queues, preserve BOM/Unicode bytes and recover from callback failure", async () => {
  const { host, folder } = await fixture(); clientHost = host;
  const vault = new Vault(async () => {}); vault.setSnapshot(data(await host.request("/api/vault")));
  const file = await vault.create("Append Ω.md", "\ufeffStart 😀\r\n", {});
  const events = []; vault.on("modify", changed => events.push(changed.path));
  const addition = new TextEncoder().encode("Binary\r\n");
  const first = vault.append(file, "Text\r\n");
  const second = vault.adapter.appendBinary(file.path, addition.buffer);
  addition.fill(42);
  const failed = vault.process(file, () => { throw new Error("Recover queue"); });
  const third = vault.adapter.process(file.path, text => text + "Process\r\n");
  await assert.rejects(failed, /Recover queue/);
  await Promise.all([first, second, third]);
  const expected = Buffer.from("\ufeffStart 😀\r\nText\r\nBinary\r\nProcess\r\n");
  assert.deepEqual(Buffer.from(folder.children.get(file.path).bytes), expected);
  assert.deepEqual(events, [file.path, file.path, file.path]);
  await vault.append(file, "", { mtime: undefined });
  await vault.appendBinary(file, new ArrayBuffer(0), {});
  assert.equal(events.length, 3);
  assert.equal(file.stat.ctime, 0, "Browser creation time remains an explicit host limitation");
  const binary = await vault.createBinary("Append.bin", new Uint8Array([0, 255, 254]).buffer);
  await Promise.all([vault.appendBinary(binary, new Uint8Array([128]).buffer), vault.adapter.appendBinary(binary.path, new Uint8Array([13, 10, 0]).buffer)]);
  assert.deepEqual(Buffer.from(folder.children.get(binary.path).bytes), Buffer.from([0, 255, 254, 128, 13, 10, 0]));
});

test("browser timestamp options fail before public callbacks/transport and raw routes leave original files and missing parents unchanged", async () => {
  const { host, folder, id } = await fixture(); clientHost = host;
  const original = await put(folder, "Original.md", "\ufeffRetained Ω\r\n"), before = original.bytes.slice();
  const vault = new Vault(async () => {}); vault.setSnapshot(data(await host.request("/api/vault")));
  const file = vault.getFileByPath("Original.md"), document = data(await host.request("/api/file?" + new URLSearchParams({ root: id, path: file.path })));
  let requests = 0;
  clientHost = { request: (...args) => { requests++; return host.request(...args); } };
  for (const options of [{ ctime: 0 }, { mtime: 1609459200456 }]) {
    let callbacks = 0;
    for (const action of [
      () => vault.process(file, value => { callbacks++; return value + "Changed"; }, options),
      () => vault.create("Forbidden/Child.md", "Changed", options),
      () => vault.modify(file, "Changed", options), () => vault.append(file, "Changed", options),
      () => vault.createBinary("Forbidden/Child.bin", new ArrayBuffer(0), options),
      () => vault.modifyBinary(file, new ArrayBuffer(0), options), () => vault.appendBinary(file, new ArrayBuffer(0), options),
      () => vault.adapter.write("Forbidden/Child.md", "Changed", options),
      () => vault.adapter.writeBinary("Forbidden/Child.bin", new ArrayBuffer(0), options),
    ]) { await assert.rejects(action(), /cannot set physical file timestamps/); }
    assert.equal(callbacks, 0); assert.equal(requests, 0);
  }
  for (const options of [{ mtime: 0 }, { ctime: 1577836800123 }, null, { encoding: "utf16" }, { mtime: 1.5 }]) {
    for (const endpoint of ["/api/file", "/api/binary"]) for (const method of ["POST", "PUT"]) {
      const response = await host.request(endpoint, method, { root: id, path: method === "PUT" ? file.path : "Forbidden/Child.md", content: "Changed", base64: "AA==", version: document.version, options });
      assert.equal(response.status, options && (options.mtime === 0 || options.ctime) ? 501 : 400);
    }
  }
  assert.deepEqual(original.bytes, before); assert.equal(folder.children.has("Forbidden"), false);
});

test("bounded browser inventory/metadata reads overlap while retaining sorted exact-byte versions and errors",async()=>{
  const {host,folder,id}=await fixture();
  const expected=new Map();let active=0,maximum=0;
  for(let i=63;i>=0;i--){
    const path=`Group/Note ${String(i).padStart(3,"0")}.md`;
    const bytes=Buffer.from((i===0?"\ufeff":"")+`# ${i} é 中 😀\r\n[[Other]]\r\n`);
    expected.set(path,bytes);const file=await put(folder,path,bytes),original=file.getFile.bind(file);
    file.getFile=async()=>{active++;maximum=Math.max(maximum,active);try{await new Promise(r=>setTimeout(r,1));return await original()}finally{active--}};
  }
  await put(folder,"Group/Bad.md",new Uint8Array([0xc3,0x28]));
  const first=data(await host.request("/api/metadata/documents?root="+encodeURIComponent(id)));
  assert.ok(maximum>1&&maximum<=32,"Real BrowserVault read operations must overlap within the fixed bound");assert.equal(active,0);
  assert.deepEqual(first.documents.map(d=>d.file.path),[...expected.keys()].sort((a,b)=>a.localeCompare(b)));
  for(const document of first.documents){const bytes=expected.get(document.file.path);assert.equal(document.version,createHash("sha256").update(bytes).digest("hex"));assert.equal(document.content,bytes.toString("utf8").replace(/^\ufeff/,""));assert.equal(document.hasBom,bytes[0]===0xef)}
  assert.deepEqual(first.errors.map(e=>e.path),["Group/Bad.md"]);
  const again=data(await host.request("/api/metadata/documents?root="+encodeURIComponent(id)));
  assert.deepEqual(again,first,"Completion order must not alter metadata ordering, errors, versions or revision");
});

test("a fatal browser metadata read stops new work and drains in-flight readers before queued writes",{timeout:10000},async()=>{
  const {host,folder,id}=await fixture();
  let release,startedAll;const hold=new Promise(r=>release=r),entered=new Promise(r=>startedAll=r);
  let active=0,started=0,settled=false;
  for(let i=0;i<40;i++){
    const file=await put(folder,`Note ${String(i).padStart(3,"0")}.md`,"original "+i),original=file.getFile.bind(file);
    file.getFile=async()=>{
      const observed=await original(),read=observed.arrayBuffer.bind(observed);
      observed.arrayBuffer=async()=>{
        started++;active++;if(started===32)startedAll();
        try{await entered;if(i===0)throw new DOMException("Injected read permission loss","NotAllowedError");await hold;return await read()}finally{active--}
      };
      return observed;
    };
  }
  const metadata=host.request("/api/metadata/documents?root="+encodeURIComponent(id)).then(response=>{settled=true;return response});
  await entered;
  const write=host.request("/api/file","POST",{root:id,path:"After.md",content:"queued after the failed read"});
  await new Promise(r=>setTimeout(r,20));
  assert.equal(settled,false,"Failure cannot leave the serial request queue before its readers drain");
  assert.equal(folder.children.has("After.md"),false);assert.equal(active,31);assert.equal(started,32);
  release();assert.equal((await metadata).status,403);assert.equal((await write).status,200);assert.equal(active,0);assert.equal(started,32);
  assert.equal(new TextDecoder().decode((await folder.getFileHandle("Note 000.md")).bytes),"original 0");
});

test("metadata refuses a cached parent replaced during its reads and refreshes the actual replacement",async()=>{
  const {host,folder,id}=await fixture(),file=await put(folder,"Notes/Item.md","old directory bytes");
  const replacement=new Folder("Notes",folder);await put(replacement,"Item.md","actual replacement bytes");
  const original=file.getFile.bind(file);let calls=0;
  file.getFile=async()=>{if(++calls===1)folder.children.set("Notes",replacement);return original()};
  const response=await host.request("/api/metadata/documents?root="+encodeURIComponent(id));
  assert.equal(response.status,409);assert.match(response.error,/folder changed while indexing/);
  const current=data(await host.request("/api/metadata/documents?root="+encodeURIComponent(id)));
  assert.equal(current.documents.length,1);assert.equal(current.documents[0].file.path,"Notes/Item.md");
  assert.equal(current.documents[0].content,"actual replacement bytes");
  assert.equal(current.documents[0].version,createHash("sha256").update("actual replacement bytes").digest("hex"));
});

async function heldRevisionFixture(t,fail=false){
  const {host,folder,id}=await fixture(),slow=await put(folder,"Slow.md","# Slow\n"),canvas=await put(folder,"Budget.canvas",'{"nodes":[],"edges":[]}\n');
  let releaseScan,signalScan,releaseRead,signalRead;
  const scanHold=new Promise(r=>releaseScan=r),scanEntered=new Promise(r=>signalScan=r),readHold=new Promise(r=>releaseRead=r),readEntered=new Promise(r=>signalRead=r);
  let held=false,readCalls=0,activeReads=0,maximumReads=0,afterExistedAtRead=false;
  const slowOriginal=slow.getFile.bind(slow);slow.getFile=async()=>{if(!held){held=true;signalScan();await scanHold;if(fail)throw new DOMException("Injected polling read failure","NotAllowedError")}return slowOriginal()};
  const canvasOriginal=canvas.getFile.bind(canvas);canvas.getFile=async()=>{const file=await canvasOriginal(),read=file.arrayBuffer.bind(file);file.arrayBuffer=async()=>{readCalls++;activeReads++;maximumReads=Math.max(maximumReads,activeReads);afterExistedAtRead=folder.children.has("After.md");signalRead();try{await readHold;return await read()}finally{activeReads--}};return file};
  t.after(()=>{releaseScan();releaseRead()});t.signal.addEventListener("abort",()=>{releaseScan();releaseRead()},{once:true});
  const revision=host.request("/api/vault/revision?root="+encodeURIComponent(id));await scanEntered;
  return{host,folder,id,revision,readEntered,releaseScan,releaseRead,state:()=>({readCalls,activeReads,maximumReads,afterExistedAtRead}),read:()=>host.request("/api/file?root="+encodeURIComponent(id)+"&path=Budget.canvas")};
}
for(const fail of[false,true])test(`foreground file reads cancel a polling scan (${fail?"failure":"success"}) and drain before later writes`,{timeout:10000},async t=>{
  const f=await heldRevisionFixture(t,fail),read=f.read();
  let wrote=false;const write=f.host.request("/api/file","POST",{root:f.id,path:"After.md",content:"after both readers"}).then(r=>{wrote=true;return r});
  await new Promise(r=>setTimeout(r,20));assert.equal(f.state().readCalls,0,"Started polling I/O must drain before the foreground read starts");
  f.releaseScan();assert.equal((await f.revision).status,fail?403:200);
  await f.readEntered;
  assert.equal(wrote,false);assert.equal(f.folder.children.has("After.md"),false,"A later write must wait for the foreground reader even after the polling request completes");
  f.releaseRead();assert.equal((await read).value.content,'{"nodes":[],"edges":[]}\n');assert.equal((await write).status,200);assert.equal(f.state().activeReads,0);
});
test("foreground reads cannot jump an earlier queued mutation",{timeout:10000},async t=>{
  const f=await heldRevisionFixture(t),write=f.host.request("/api/file","POST",{root:f.id,path:"After.md",content:"first"}),read=f.read();f.releaseRead();
  await new Promise(r=>setTimeout(r,20));assert.equal(f.state().readCalls,0);assert.equal(f.folder.children.has("After.md"),false);
  f.releaseScan();assert.equal((await f.revision).status,200);assert.equal((await write).status,200);assert.equal((await read).status,200);assert.equal(f.state().afterExistedAtRead,true);
});
test("foreground mutation cancels a polling scan at its bounded batch without publishing a partial revision",{timeout:10000},async t=>{
  const {host,folder,id}=await fixture();let release,signal;const gate=new Promise(r=>release=r),entered=new Promise(r=>signal=r);let reads=0,beforeWrite;
  t.after(()=>release());t.signal.addEventListener("abort",()=>release(),{once:true});
  for(let i=0;i<100;i++){const file=await put(folder,`Note ${String(i).padStart(3,"0")}.md`,"# Exact "+i),original=file.getFile.bind(file);file.getFile=async()=>{if(++reads===32)signal();await gate;return original()}}
  const get=folder.getFileHandle.bind(folder);folder.getFileHandle=async(name,options)=>{if(name==="After.md"&&options?.create)beforeWrite=reads;return get(name,options)};
  const revision=host.request("/api/vault/revision?root="+encodeURIComponent(id));await entered;
  const write=host.request("/api/file","POST",{root:id,path:"After.md",content:"# After\n"});release();
  const cancelled=await revision;assert.equal(cancelled.status,200);assert.equal(cancelled.value.revision,1,"The incomplete scan must not advance the prior open-vault revision");
  assert.equal((await write).status,200);assert.equal(beforeWrite,32,"No second batch starts after cancellation; all first-batch readers drain before writing");
  const complete=data(await host.request("/api/metadata/documents?root="+encodeURIComponent(id)));assert.equal(complete.documents.length,101);assert.equal(complete.errors.length,0);
});

function browserCommunityBundle(id, pluginVersion = "1.0.0", styles = "\ufeff.fixture { color: red; }\r\n") {
  const manifest = Buffer.from("\ufeff" + JSON.stringify({ id, name: "Browser community fixture", version: pluginVersion, description: "Management never evaluates code", author: "Fixture author", authorUrl: "https://example.invalid/author", minAppVersion: "1.0.0", future: { exact: true } }, null, 2).replaceAll("\n", "\r\n") + "\r\n");
  const code = Buffer.from(`\ufeffthrow new Error("Management must not execute ${pluginVersion}");\r\n`);
  const css = styles === null ? null : Buffer.from(styles);
  return { manifest, code, css, request: { version: null, manifestBase64: manifest.toString("base64"), codeBase64: code.toString("base64"), cssBase64: css?.toString("base64") ?? null } };
}
function browserCommunityFingerprint({ manifest, code, css }) {
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  return hash(hash(manifest) + "." + hash(code) + "." + (css === null ? "missing" : hash(css)));
}

test("browser installed appearance CSS reads preserve bytes and refuse foreign paths, roots, invalid UTF-8 and oversized files", async () => {
  const { host, folder, id } = await fixture(), path = ".obsidian/snippets/Notes layout.CSS";
  const bytes = Buffer.from("\ufeffbody { --text-normal: #123456; }\r\n"), file = await put(folder, path, bytes);
  const url = "/api/appearance/css?" + new URLSearchParams({ root: id, path });
  const result = data(await host.request(url));
  assert.equal(result.root, id); assert.equal(result.path, path);
  assert.equal(result.content, bytes.toString("utf8").replace(/^\ufeff/, ""));
  assert.equal(result.version, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(result.size, bytes.length);
  for (const invalid of ["Outside.css", ".obsidian/app.json", ".obsidian/themes/../theme.css", ".obsidian/snippets/nested/one.css", ".obsidian/snippets/.hidden.css"]) {
    assert.equal((await host.request("/api/appearance/css?" + new URLSearchParams({ root: id, path: invalid }))).status, 400, invalid);
  }
  assert.equal((await host.request("/api/appearance/css?" + new URLSearchParams({ root: "stale", path }))).status, 409);
  assert.ok((await host.request(url, "PUT", { content: "overwrite" })).status >= 400);
  assert.deepEqual(Buffer.from(file.bytes), bytes);
  file.set(Buffer.from([0xff])); assert.equal((await host.request(url)).status, 415);
  file.set(Buffer.alloc(1024 * 1024 + 1, 32)); assert.equal((await host.request(url)).status, 413);
  const manifestPath = ".obsidian/themes/Reviewed/manifest.json", manifestUrl = "/api/appearance/css?" + new URLSearchParams({ root: id, path: manifestPath });
  const rawManifest = Buffer.from([0xff, 0xfe, 0x7b, 0x7d]), manifestFile = await put(folder, manifestPath, rawManifest);
  const manifestRead = data(await host.request(manifestUrl));
  assert.equal(manifestRead.version, createHash("sha256").update(rawManifest).digest("hex")); assert.equal(manifestRead.size, rawManifest.length);
  manifestFile.set(Buffer.alloc(64 * 1024 + 1, 32)); assert.equal((await host.request(manifestUrl)).status, 413);
});

test("browser original-workspace reads preserve exact bytes, reject foreign roots and expose no original-write route", async () => {
  const { host, folder, id } = await fixture(), url = "/api/workspace/original?root=" + encodeURIComponent(id);
  assert.equal(data(await host.request(url)).version, null); assert.equal(folder.children.has(".obsidian"), false);
  const original = { main: { future: true }, active: "kept" }, bytes = Buffer.from("\ufeff" + JSON.stringify(original) + "\r\n");
  const file = await put(folder, ".obsidian/workspace.json", bytes);
  const document = data(await host.request(url)); assert.deepEqual(document.data, original); assert.equal(document.version, createHash("sha256").update(bytes).digest("hex"));
  assert.equal((await host.request("/api/workspace/original?root=other")).status, 409);
  assert.ok((await host.request(url, "PUT", document)).status >= 400);
  assert.equal((await host.request("/api/configuration/workspace", "PUT", { root: id, data: {} })).status, 404);
  assert.deepEqual(Buffer.from(file.bytes), bytes);
  file.set("{"); assert.equal((await host.request(url)).status, 422); assert.equal(new TextDecoder().decode(file.bytes), "{");
  file.set(" ".repeat(1024 * 1024 + 1)); assert.equal((await host.request(url)).status, 413);
});

test("browser community enabled IDs retain exact existing BOM bytes and absent plugins, with explicit versioned writes and visible malformed-data errors", async () => {
  const { host, folder, id, store } = await fixture();
  const url = "/api/community-plugins?root=" + encodeURIComponent(id);
  assert.deepEqual(data(await host.request(url)), { root: id, version: null, enabled: [] });
  assert.ok(!folder.children.has(".obsidian"), "An enablement read must not create configuration");
  const original = Buffer.from('\ufeff[\r\n "missing-plugin", "future-plugin", "missing-plugin"\r\n]\r\n');
  const file = await put(folder, ".obsidian/community-plugins.json", original);
  const before = data(await host.request(url));
  assert.deepEqual(before.enabled, ["missing-plugin", "future-plugin"]);
  assert.equal(before.version, createHash("sha256").update(original).digest("hex"));
  assert.deepEqual(file.bytes, new Uint8Array(original));
  for (const [body, status] of [
    [{ root: "stale-root", version: before.version, enabled: [] }, 409],
    [{ root: id, version: null, enabled: [] }, 409],
    [{ root: id, version: before.version, enabled: ["duplicate", "duplicate"] }, 400],
    [{ root: id, version: before.version, enabled: ["CON"] }, 400],
    [{ root: id, version: before.version, enabled: Array(4097).fill("bounded") }, 400],
  ]) {
    assert.equal((await host.request("/api/community-plugins", "PUT", body)).status, status);
    assert.deepEqual(file.bytes, new Uint8Array(original));
  }
  const saved = data(await host.request("/api/community-plugins", "PUT", { root: id, version: before.version, enabled: ["missing-plugin", "new-plugin"] }));
  assert.deepEqual([...file.bytes.subarray(0, 3)], [239, 187, 191]);
  const bytes = file.bytes.slice();
  assert.equal((await host.request("/api/community-plugins", "PUT", { root: id, version: before.version, enabled: [] })).status, 409);
  assert.deepEqual(file.bytes, bytes);
  const reconnected = new BrowserVault(definitions, legacyIds, store); await reconnected.initialize(); await reconnected.reconnect(id);
  data(await reconnected.request("/api/vault/open", "POST", { path: id }));
  assert.deepEqual(data(await reconnected.request(url)), saved);
  const getFile = file.getFile.bind(file), writable = file.createWritable.bind(file);
  let armed = true, failMetadata = false;
  file.createWritable = async () => {
    const stream = await writable(), close = stream.close;
    stream.close = async () => { await close(); if (armed) { armed = false; failMetadata = true; } };
    return stream;
  };
  file.getFile = async () => {
    if (failMetadata) { failMetadata = false; throw new DOMException("Expected configuration acknowledgement failure", "NotReadableError"); }
    return getFile();
  };
  const unconfirmed = await host.request("/api/community-plugins", "PUT", { root: id, version: saved.version, enabled: ["must-roll-back"] });
  assert.equal(unconfirmed.status, 500); assert.match(unconfirmed.error,/rollback is incomplete|not acknowledged/);
  assert.deepEqual(file.bytes, new TextEncoder().encode('\ufeff[\n  "must-roll-back"\n]'), "An unconfirmed commit is retained for inspection rather than adopting later observations as ownership");
  file.getFile = getFile; file.createWritable = writable;
  for (const invalid of [Buffer.from("\ufeff{}\r\n"), Buffer.from('["valid", 1]'), Buffer.from("[invalid"), Buffer.from([0xef, 0xbb, 0xbf, 0xc3, 0x28])]) {
    file.set(invalid);
    assert.equal((await host.request(url)).status, 422);
    assert.equal((await host.request("/api/community-plugins", "PUT", { root: id, version: createHash("sha256").update(invalid).digest("hex"), enabled: [] })).status, 422);
    assert.deepEqual(file.bytes, new Uint8Array(invalid));
  }
});

test("browser community installation preserves downloaded BOM/CRLF bytes without enabling or executing and refuses unsafe or incomplete packages", async () => {
  const { host, folder, id } = await fixture();
  const pluginId = "community-exact", api = "/api/community-plugins/" + pluginId, bundle = browserCommunityBundle(pluginId);
  const enabled = await put(folder, ".obsidian/community-plugins.json", '\ufeff["not-installed"]\r\n'), enabledBytes = enabled.bytes.slice();
  for (const badId of ["CON", "nul", "COM1", "_invalid", "bad..id", "bad.", "bad.-id", "con.txt", "nul.a.b", "COM1.x", "lpt9.tar.gz", "bad.id\n", "bad\n", "a".repeat(129)]) {
    assert.equal((await host.request("/api/community-plugins/" + encodeURIComponent(badId), "POST", { root: id, ...bundle.request })).status, 400);
  }
  for (const [body, status] of [
    [{ root: "stale-root", ...bundle.request }, 409],
    [{ root: id, ...bundle.request, manifestBase64: Buffer.from('{"id":"wrong","name":"Wrong","version":"1","description":"Wrong"}').toString("base64") }, 422],
    [{ root: id, ...bundle.request, manifestBase64: Buffer.from('{"id":"community-exact","version":"1","description":"Missing name"}').toString("base64") }, 422],
    [{ root: id, ...bundle.request, codeBase64: "AR==" }, 400],
    [{ root: id, ...bundle.request, codeBase64: "wyg=" }, 422],
    [{ root: id, ...bundle.request, cssBase64: "YQ==\r\n" }, 400],
  ]) {
    assert.equal((await host.request(api, "POST", body)).status, status);
    assert.ok(!(await folder.getDirectoryHandle(".obsidian")).children.has("plugins"));
    assert.deepEqual(enabled.bytes, enabledBytes);
  }
  for (const [key, limit] of [["manifestBase64", 64 * 1024], ["codeBase64", 16 * 1024 * 1024], ["cssBase64", 4 * 1024 * 1024]]) {
    assert.notEqual((await host.request(api, "POST", { root: id, ...bundle.request, [key]: Buffer.alloc(limit + 1, 32).toString("base64") })).status, 200);
  }
  const plugins = await (await folder.getDirectoryHandle(".obsidian")).getDirectoryHandle("plugins", { create: true });
  await plugins.getDirectoryHandle(pluginId, { create: true });
  assert.equal((await host.request(api, "POST", { root: id, ...bundle.request })).status, 409);
  assert.equal((await plugins.getDirectoryHandle(pluginId)).children.size, 0);
  await plugins.removeEntry(pluginId);
  const snapshot = data(await host.request(api, "POST", { root: id, ...bundle.request }));
  assert.ok(snapshot.plugins.some(plugin => plugin.id === pluginId));
  const installed = data(await host.request(api + "?root=" + encodeURIComponent(id)));
  assert.equal(installed.version, browserCommunityFingerprint(bundle));
  assert.equal(installed.manifest.author, "Fixture author");
  assert.equal(installed.manifest.authorUrl, "https://example.invalid/author");
  assert.equal(installed.manifest.minAppVersion, "1.0.0");
  const plugin = await plugins.getDirectoryHandle(pluginId);
  for (const [name, bytes] of [["manifest.json", bundle.manifest], ["main.js", bundle.code], ["styles.css", bundle.css]]) { assert.deepEqual((await plugin.getFileHandle(name)).bytes, new Uint8Array(bytes)); }
  assert.deepEqual(enabled.bytes, enabledBytes);
  assert.equal(data(await host.request("/api/plugins/" + pluginId)).manifest.author, "Fixture author");
  assert.equal((await host.request("/api/file?path=" + encodeURIComponent(".obsidian/plugins/" + pluginId + "/main.js"))).status, 400);
  assert.equal((await host.request(api, "POST", { root: id, ...bundle.request })).status, 409);
  await plugin.removeEntry("main.js");
  assert.equal((await host.request(api + "?root=" + encodeURIComponent(id))).status, 404);
  assert.equal((await host.request(api, "POST", { root: id, ...bundle.request, version: installed.version })).status, 404);
  assert.equal((await host.request(api, "DELETE", { root: id, version: installed.version })).status, 404);
  assert.deepEqual((await plugin.getFileHandle("manifest.json")).bytes, new Uint8Array(bundle.manifest));
});

test("browser community packages with safe dotted ids install, read, update data-preservingly and uninstall by literal folder name", async () => {
  const { host, folder, id } = await fixture();
  const pluginId = "obsidian.dotted-plugin_1", api = "/api/community-plugins/" + pluginId, bundle = browserCommunityBundle(pluginId);
  const snapshot = data(await host.request(api, "POST", { root: id, ...bundle.request }));
  assert.ok(snapshot.plugins.some(plugin => plugin.id === pluginId));
  const plugins = await (await folder.getDirectoryHandle(".obsidian")).getDirectoryHandle("plugins");
  assert.deepEqual([...plugins.children.keys()], [pluginId]);
  const installed = data(await host.request(api + "?root=" + encodeURIComponent(id)));
  assert.equal(installed.manifest.id, pluginId);
  assert.equal(data(await host.request("/api/plugins/" + pluginId)).manifest.id, pluginId);
  assert.equal((await host.request("/api/plugins/" + encodeURIComponent("obsidian.dotted-plugin_1/../x"))).status >= 400, true);
  const removed = data(await host.request(api, "DELETE", { root: id, version: installed.version }));
  assert.ok(!removed.plugins.some(plugin => plugin.id === pluginId));
  assert.ok(!plugins.children.has(pluginId));
});

test("browser community updates preserve data and other files, remove obsolete styles, guard stale packages and uninstall only the selected plugin", async () => {
  const { host, folder, id } = await fixture();
  const pluginId = "community-managed", api = "/api/community-plugins/" + pluginId, initial = browserCommunityBundle(pluginId);
  data(await host.request(api, "POST", { root: id, ...initial.request }));
  const plugins = await directoryHandle(folder, ".obsidian/plugins"), plugin = await plugins.getDirectoryHandle(pluginId);
  const dataFile = await put(folder, `.obsidian/plugins/${pluginId}/data.json`, '\ufeff{"retain":"plugin-owned"}\r\n');
  const opaque = await put(folder, `.obsidian/plugins/${pluginId}/assets/opaque.bin`, new Uint8Array([0, 255, 128, 13, 10]));
  const dataBytes = dataFile.bytes.slice(), opaqueBytes = opaque.bytes.slice(), url = api + "?root=" + encodeURIComponent(id);
  const before = data(await host.request(url));
  assert.equal(before.version, browserCommunityFingerprint(initial));
  const update = browserCommunityBundle(pluginId, "2.0.0", null);
  data(await host.request(api, "POST", { root: id, ...update.request, version: before.version }));
  const after = data(await host.request(url));
  assert.equal(after.version, browserCommunityFingerprint(update));
  assert.deepEqual((await plugin.getFileHandle("manifest.json")).bytes, new Uint8Array(update.manifest));
  assert.deepEqual((await plugin.getFileHandle("main.js")).bytes, new Uint8Array(update.code));
  assert.ok(!plugin.children.has("styles.css"));
  assert.deepEqual(dataFile.bytes, dataBytes); assert.deepEqual(opaque.bytes, opaqueBytes);
  const main = await plugin.getFileHandle("main.js"); main.set("\ufeff// Newer external code\r\n");
  const external = main.bytes.slice();
  for (const body of [{ root: id, ...initial.request, version: before.version }, { root: id, ...initial.request, version: after.version }, { root: "other-root", ...initial.request, version: after.version }]) {
    assert.equal((await host.request(api, "POST", body)).status, 409);
    assert.deepEqual(main.bytes, external);
    assert.deepEqual((await plugin.getFileHandle("manifest.json")).bytes, new Uint8Array(update.manifest));
    assert.deepEqual(dataFile.bytes, dataBytes);
  }
  const enabled = await put(folder, ".obsidian/community-plugins.json", '\ufeff["not-installed"]\r\n'), enabledBytes = enabled.bytes.slice();
  const sibling = browserCommunityBundle("community-keep");
  data(await host.request("/api/community-plugins/community-keep", "POST", { root: id, ...sibling.request }));
  const current = data(await host.request(url));
  for (const body of [{ root: id, version: after.version }, { root: "other-root", version: current.version }]) {
    assert.equal((await host.request(api, "DELETE", body)).status, 409);
    assert.deepEqual(dataFile.bytes, dataBytes);
  }
  const removed = data(await host.request(api, "DELETE", { root: id, version: current.version }));
  assert.ok(!removed.plugins.some(plugin => plugin.id === pluginId));
  assert.ok(!plugins.children.has(pluginId));
  assert.deepEqual((await (await plugins.getDirectoryHandle("community-keep")).getFileHandle("main.js")).bytes, new Uint8Array(sibling.code));
  assert.deepEqual(enabled.bytes, enabledBytes);
  assert.equal((await directoryHandle(folder, ".obsidian/vault-dotnet-transactions")).children.size, 0);
});

test("browser community rollback restores owned bytes and deleted CSS while preserving detectable foreign replacements and late uninstall files", async () => {
  for (const external of [false, true]) {
    const { host, folder, id } = await fixture();
    const pluginId = "community-rollback", api = "/api/community-plugins/" + pluginId;
    const initial = browserCommunityBundle(pluginId), update = browserCommunityBundle(pluginId, "2.0.0", null);
    data(await host.request(api, "POST", { root: id, ...initial.request }));
    const plugin = await directoryHandle(folder, ".obsidian/plugins/" + pluginId), manifest = await plugin.getFileHandle("manifest.json");
    const before = data(await host.request(api + "?root=" + encodeURIComponent(id)));
    let replacement;
    manifest.createWritable = async () => ({
      write: async () => {},
      close: async () => {
        if (external) { replacement = new DiskFile("main.js", folder); replacement.set(update.code); plugin.children.set("main.js", replacement); }
        throw new DOMException("Expected manifest write failure", "QuotaExceededError");
      },
      abort: async () => {},
    });
    const result = await host.request(api, "POST", { root: id, ...update.request, version: before.version });
    assert.equal(result.status, external ? 500 : 507);
    assert.deepEqual(manifest.bytes, new Uint8Array(initial.manifest));
    assert.deepEqual((await plugin.getFileHandle("styles.css")).bytes, new Uint8Array(initial.css));
    if (external) {
      assert.match(result.error, /rollback.*incomplete.*Newer external bytes were retained/);
      assert.equal(await plugin.getFileHandle("main.js"), replacement);
      assert.deepEqual(replacement.bytes, new Uint8Array(update.code));
      assert.ok((await directoryHandle(folder, ".obsidian/vault-dotnet-transactions")).children.size > 0, "Original recovery assets remain available");
    } else {
      assert.deepEqual((await plugin.getFileHandle("main.js")).bytes, new Uint8Array(initial.code));
      assert.equal((await directoryHandle(folder, ".obsidian/vault-dotnet-transactions")).children.size, 0);
    }
  }
  const { host, folder, id } = await fixture();
  const pluginId = "community-uninstall-race", api = "/api/community-plugins/" + pluginId, initial = browserCommunityBundle(pluginId);
  data(await host.request(api, "POST", { root: id, ...initial.request }));
  const plugin = await directoryHandle(folder, ".obsidian/plugins/" + pluginId), remove = plugin.removeEntry.bind(plugin);
  plugin.removeEntry = async (name, options) => {
    await remove(name, options);
    if (name === "manifest.json") { const late = await plugin.getFileHandle("late.dat", { create: true }); late.set("New external plugin data"); }
  };
  const before = data(await host.request(api + "?root=" + encodeURIComponent(id)));
  const result = await host.request(api, "DELETE", { root: id, version: before.version });
  assert.equal(result.status, 409);
  assert.equal(await (await (await plugin.getFileHandle("late.dat")).getFile()).text(), "New external plugin data");
  for (const [name, bytes] of [["manifest.json", initial.manifest], ["main.js", initial.code], ["styles.css", initial.css]]) { assert.deepEqual((await plugin.getFileHandle(name)).bytes, new Uint8Array(bytes)); }
});

async function directoryHandle(root, path) {
  for (const part of path.split("/")) { root = await root.getDirectoryHandle(part); }
  return root;
}

test("browser adapter stats read hidden file handles without widening note paths or masking denied access", async () => {
  const { host, folder, id } = await fixture();
  const file = await put(folder, ".obsidian/plugins/stat-probe/data.json", '{ "value": "\u03bb" }\r\n');
  await put(folder, ".obsidian/empty.json", "");
  await put(folder, "Visible.md", "Visible note");
  const url = path => "/api/adapter/stat?" + new URLSearchParams({ root: id, path });
  assert.deepEqual(data(await host.request(url(".obsidian/plugins/stat-probe/data.json"))), { type: "file", ctime: 0, mtime: file.modified, size: file.bytes.length });
  assert.equal(data(await host.request(url(".obsidian/empty.json"))).size, 0);
  assert.deepEqual(data(await host.request(url(".obsidian"))), { type: "folder", ctime: 0, mtime: 0, size: 0 });
  assert.equal(data(await host.request(url("/"))).type, "folder");
  assert.equal(data(await host.request(url("Visible.md"))).type, "file");
  assert.equal(data(await host.request(url(".obsidian/plugins/stat-probe/missing.json"))), null);
  assert.equal(data(await host.request(url("Visible.md/child"))), null);
  for (const invalid of ["../Outside", ".obsidian/../Outside", "C:\\Windows\\win.ini", "/outside", "file:stream", "CON"]) {
    assert.equal((await host.request(url(invalid))).status, 400, invalid);
  }
  assert.equal((await host.request("/api/adapter/stat?" + new URLSearchParams({ root: "stale-root", path: "/" }))).status, 409);
  assert.equal((await host.request("/api/file?path=" + encodeURIComponent(".obsidian/empty.json"))).status, 400);
  folder.permission = "denied";
  assert.equal((await host.request(url(".obsidian/empty.json"))).status, 403);
  assert.equal((await host.request(url("/"))).status, 403);
});

test("browser adapter folders persist hidden assets while retaining visible-path, permission, collision and selected-root guards", async () => {
  const { host, folder, id } = await fixture();
  const path = ".obsidian/icons/custom/nested";
  assert.deepEqual(data(await host.request("/api/adapter/folder", "POST", { root: id, path })).folders, []);
  await put(folder, ".obsidian/icons/custom/keep.svg", "<svg></svg>");
  const url = path => "/api/adapter/list?" + new URLSearchParams({ root: id, path });
  assert.deepEqual(data(await host.request(url(".obsidian/icons/custom"))), { files: [".obsidian/icons/custom/keep.svg"], folders: [path] });
  assert.equal((await host.request("/api/adapter/folder", "POST", { root: id, path })).status, 409);
  assert.equal((await host.request("/api/files/folders", "POST", { root: id, path: ".obsidian/no-visible-folder" })).status, 400);
  for (const invalid of ["../Outside", ".obsidian/../Outside", "C:\\Outside", "CON", "Trailing."]) {
    assert.equal((await host.request("/api/adapter/folder", "POST", { root: id, path: invalid })).status, 400);
    assert.equal((await host.request(url(invalid))).status, 400);
  }
  assert.equal((await host.request("/api/adapter/folder", "POST", { root: "stale-root", path: ".obsidian/stale" })).status, 409);
  assert.equal((await host.request("/api/adapter/list?" + new URLSearchParams({ root: "stale-root", path: "/" }))).status, 409);
  folder.permission = "denied";
  assert.equal((await host.request(url(".obsidian/icons/custom"))).status, 403);
  assert.equal((await host.request("/api/adapter/folder", "POST", { root: id, path: ".obsidian/denied" })).status, 403);
});

test("browser binary create/read and audio resources preserve exact bytes with root/path/collision guards and handle reconnect", async () => {
  const { host, folder, id, store } = await fixture();
  const bytes = new Uint8Array([239, 187, 191, 0, 255, 128, 26, 69, 223, 163]);
  const base64 = Buffer.from(bytes).toString("base64"), path = "Recordings/clip.webm";
  const saved = data(await host.request("/api/binary", "POST", { root: id, path, base64 }));
  const handle = await (await folder.getDirectoryHandle("Recordings")).getFileHandle("clip.webm");
  assert.deepEqual(handle.bytes, bytes);
  const url = "/api/binary?" + new URLSearchParams({ root: id, path });
  assert.equal(data(await host.request(url)).base64, base64);
  const resource = data(await host.request("/api/resource?" + new URLSearchParams({ root: id, path })));
  assert.deepEqual(resource, { contentType: "audio/webm", base64 });
  for (const [root, target, value, status] of [[id, path, "AA==", 409], ["other-vault", "New.webm", "AA==", 409], [id, "../Escape.webm", "AA==", 400], [id, ".obsidian/Hidden.webm", "AA==", 400], [id, "Bad.webm", "AR==", 400]]) {
    assert.equal((await host.request("/api/binary", "POST", { root, path: target, base64: value })).status, status);
    assert.deepEqual(handle.bytes, bytes);
  }
  const reconnected = new BrowserVault(definitions, legacyIds, store); await reconnected.initialize(); await reconnected.reconnect(id);
  data(await reconnected.request("/api/vault/open", "POST", { path: id }));
  assert.equal(data(await reconnected.request(url)).version, saved.version);
});

test("browser binary creation retains late external files and rejects a changed new file before commit", async () => {
  for (const stage of ["create", "write"]) {
    const { host, folder, id } = await fixture();
    const original = folder.getFileHandle.bind(folder);
    let raced;
    folder.getFileHandle = async (name, options = {}) => {
      const file = await original(name, options);
      if (options.create && name === "Race.webm") {
        raced = file;
        if (stage === "create") { file.set("External file must survive"); }
        else {
          const writable = file.createWritable.bind(file);
          file.createWritable = async () => {
            const stream = await writable();
            const write = stream.write.bind(stream);
            stream.write = async bytes => { await write(bytes); file.set("External file must survive"); };
            return stream;
          };
        }
      }
      return file;
    };
    const save = () => host.request("/api/binary", "POST", { root: id, path: "Race.webm", base64: "AA==" });
    if (stage === "write") { await assert.rejects(save(), /Saving Race.webm failed/); }
    else { assert.equal((await save()).status, 409); }
    assert.equal(new TextDecoder().decode(raced.bytes), "External file must survive");
  }
});

test("browser recovery history preserves BOM and opaque data, guards stale/root writes and survives handle reconnect", async () => {
  const { host, folder, id, store } = await fixture();
  const original = { version: 1, snapshots: [], future: { keep: true } };
  const history = await put(folder, ".obsidian/vault-dotnet-recovery.json", "\ufeff" + JSON.stringify(original));
  await put(folder, "BOM.md", "\ufeff# Note\r\n");
  assert.equal(data(await host.request("/api/file?path=BOM.md")).hasBom, true);
  const url = "/api/configuration/vault-dotnet-recovery?root=" + encodeURIComponent(id);
  const before = data(await host.request(url));
  const updated = { ...original, snapshots: [{ id: "snapshot", path: "BOM.md", ts: 1000, content: "# Note\r\n", hasBom: true, sourceVersion: null, reason: "manual" }] };
  const saved = data(await host.request("/api/configuration/vault-dotnet-recovery", "PUT", { root: id, version: before.version, data: updated }));
  assert.deepEqual([...history.bytes.slice(0, 3)], [239, 187, 191]);
  const bytes = history.bytes.slice();
  for (const [root, version] of [[id, before.version], ["another-vault", saved.version]]) {
    assert.equal((await host.request("/api/configuration/vault-dotnet-recovery", "PUT", { root, version, data: {} })).status, 409);
    assert.deepEqual(history.bytes, bytes);
  }
  const reconnected = new BrowserVault(definitions, legacyIds, store); await reconnected.initialize();
  await reconnected.reconnect(id);
  data(await reconnected.request("/api/vault/open", "POST", { path: id }));
  assert.deepEqual(data(await reconnected.request(url)).data, updated);
});

test("browser recovery numeric settings validate without coercion or partial writes and retain unknown options", async () => {
  const { host, folder, id } = await fixture();
  const settings = await put(folder, ".obsidian/file-recovery.json", '{"future":{"keep":true}}');
  data(await requestWithVersion(host, "/api/core/file-recovery/settings", "PUT", { root: id, values: { intervalMinutes: 0.25, keepDays: 3 } }));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(settings.bytes)), { future: { keep: true }, intervalMinutes: 0.25, keepDays: 3 });
  const before = settings.bytes.slice();
  for (const values of [{ intervalMinutes: "5" }, { intervalMinutes: -1 }, { intervalMinutes: 10081 }, { keepDays: 0 }, { keepDays: 3651 }]) {
    assert.equal((await requestWithVersion(host, "/api/core/file-recovery/settings", "PUT", { root: id, values })).status, 400);
    assert.deepEqual(settings.bytes, before);
  }
});

test("browser file management creates real empty folders and moves/trashes arbitrary bytes with root/version guards", async () => {
  const { host, folder, id } = await fixture();
  const folders = data(await host.request("/api/files/folders", "POST", { root: id, path: "Empty/Nested" }));
  assert.deepEqual(folders.folders, ["Empty", "Empty/Nested"]);
  assert.equal((await host.request("/api/files/folders", "POST", { root: id, path: "Empty/Nested" })).status, 409);
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0, 0xff, 0xfe, 128, 13, 10]);
  await put(folder, "Assets/Original.bin", bytes);
  const source = data(await host.request("/api/files/info?" + new URLSearchParams({ root: id, path: "Assets/Original.bin" })));
  const request = { root: id, path: source.file.path, newPath: "Attachments/Renamed.bin", version: source.version };
  assert.equal((await host.request("/api/files/rename", "POST", { ...request, root: "stale" })).status, 409);
  assert.equal((await host.request("/api/files/rename", "POST", { ...request, version: "stale" })).status, 409);
  assert.equal((await host.request("/api/files/rename", "POST", { ...request, newPath: "../Escape.bin" })).status, 400);
  assert.equal((await host.request("/api/files/info?path=Assets/Original.bin")).status, 409);
  const moved = data(await host.request("/api/files/rename", "POST", request));
  assert.deepEqual(moved.documents, []);
  const target = await (await folder.getDirectoryHandle("Attachments")).getFileHandle("Renamed.bin");
  assert.deepEqual(new Uint8Array(await (await target.getFile()).arrayBuffer()), bytes);
  assert.equal((await folder.getDirectoryHandle("Assets")).children.size, 0);
  await put(folder, ".trash/Renamed.bin", "Keep the earlier trash file");
  const trashed = data(await host.request("/api/files/trash", "POST", { root: id, path: moved.newPath, version: source.version }));
  assert.match(trashed.trashPath, /^\.trash\/Renamed\..+\.bin$/);
  const trash = await folder.getDirectoryHandle(".trash");
  assert.deepEqual((await trash.getFileHandle(trashed.trashPath.split("/")[1])).bytes, bytes);
  assert.equal(await (await (await trash.getFileHandle("Renamed.bin")).getFile()).text(), "Keep the earlier trash file");
});

test("browser rename preflights Markdown and Canvas edits and preserves BOM/CRLF and explicit reference changes", async () => {
  const { host, folder, id } = await fixture();
  const original = await put(folder, "Source.md", "\ufeff# Source\r\n[[Source]]\r\n");
  const reference = await put(folder, "References/One.md", "\ufeff[[Source]]\r\n");
  const canvas = await put(folder, "Board.canvas", '\ufeff{"nodes":[],"future":"Source.md"}\r\n');
  const source = data(await host.request("/api/file?path=Source.md"));
  const ref = data(await host.request("/api/file?path=References%2FOne.md"));
  const board = data(await host.request("/api/file?path=Board.canvas"));
  const edits = [
    { path: "Source.md", version: source.version, content: "# Source\r\n[[Archive/Project]]\r\n" },
    { path: ref.file.path, version: ref.version, content: "[[Archive/Project]]\r\n" },
    { path: "Board.canvas", version: board.version, content: '{"nodes":[],"future":"Archive/Project.md"}\r\n' },
  ];
  const request = { root: id, path: "Source.md", newPath: "Archive/Project.md", version: source.version, edits };
  assert.equal((await host.request("/api/files/rename", "POST", { ...request, edits: [...edits.slice(0, 2), { ...edits[2], version: "stale" }] })).status, 409);
  assert.ok(!folder.children.has("Archive"));
  assert.equal(await (await original.getFile()).text(), source.content);
  const result = data(await host.request("/api/files/rename", "POST", request));
  assert.deepEqual(result.documents.map(document => document.file.path).sort(), ["Archive/Project.md", "Board.canvas", ref.file.path]);
  const moved = await (await folder.getDirectoryHandle("Archive")).getFileHandle("Project.md");
  assert.deepEqual(moved.bytes, new Uint8Array([239, 187, 191, ...new TextEncoder().encode(edits[0].content)]));
  assert.deepEqual(reference.bytes, new Uint8Array([239, 187, 191, ...new TextEncoder().encode(edits[1].content)]));
  assert.deepEqual(canvas.bytes, new Uint8Array([239, 187, 191, ...new TextEncoder().encode(edits[2].content)]));
});

test("browser move rollback restores written references and keeps newer external bytes on conflicts", async () => {
  for (const external of [false, true]) {
    const { host, folder, id } = await fixture();
    const source = await put(folder, "Source.md", "\ufeffOriginal source\r\n");
    const first = await put(folder, "First.md", "\ufeffOriginal first\r\n");
    const last = await put(folder, "Last.md", "Original last\n");
    const before = [source.bytes.slice(), first.bytes.slice(), last.bytes.slice()];
    const documents = await Promise.all(["Source.md", "First.md", "Last.md"].map(async path => data(await host.request("/api/file?path=" + path))));
    last.createWritable = async () => ({
      write: async () => {},
      close: async () => {
        if (external) { source.set("Newer external source"); first.set("Newer external reference"); }
        throw new DOMException("Expected reference write failure", "QuotaExceededError");
      },
      abort: async () => {},
    });
    const result = await host.request("/api/files/rename", "POST", {
      root: id, path: "Source.md", newPath: "Moved.md", version: documents[0].version,
      edits: documents.slice(1).map(document => ({ path: document.file.path, version: document.version, content: "Changed reference\r\n" })),
    });
    if (external) {
      assert.equal(result.status, 500);
      assert.match(result.error, /rollback is incomplete.*Moved\.md/);
      assert.equal(await (await source.getFile()).text(), "Newer external source");
      assert.equal(await (await first.getFile()).text(), "Newer external reference");
      assert.ok(folder.children.has("Moved.md"), "The recovery copy remains when rollback is incomplete");
    } else {
      assert.equal(result.status, 507);
      assert.deepEqual([source.bytes, first.bytes], before.slice(0, 2));
      assert.ok(!folder.children.has("Moved.md"));
    }
    assert.deepEqual(last.bytes, before[2]);
  }
});

test("browser moves retain unconfirmed committed copies when their metadata acknowledgement fails", async () => {
  for (const caseOnly of [false, true]) {
    const { host, folder, id } = await fixture();
    folder.caseInsensitive = caseOnly;
    const source = await put(folder, "Source.md", "\ufeff# Original\r\n");
    const original = source.bytes.slice();
    const info = data(await host.request("/api/files/info?" + new URLSearchParams({ root: id, path: "Source.md" })));
    const destination = caseOnly ? "source.md" : "Moved.md";
    const getFileHandle = folder.getFileHandle.bind(folder);
    folder.getFileHandle = async (name, options = {}) => {
      const file = await getFileHandle(name, options);
      if (name === destination && options.create) {
        const createWritable = file.createWritable.bind(file);
        const getFile = file.getFile.bind(file);
        let fail = false;
        file.createWritable = async () => {
          const stream = await createWritable();
          const close = stream.close;
          stream.close = async () => { await close(); fail = true; };
          return stream;
        };
        file.getFile = async () => {
          if (fail) { fail = false; throw new DOMException("Expected metadata acknowledgement failure", "NotReadableError"); }
          return getFile();
        };
      }
      return file;
    };
    const result = await host.request("/api/files/rename", "POST", { root: id, path: "Source.md", newPath: destination, version: info.version });
    assert.equal(result.status, 500);
    assert.match(result.error, /metadata acknowledgement failure/);
    assert.equal(folder.children.has("Source.md"), !caseOnly, "The source is retained until removal, and an unconfirmed case-only destination is not overwritten");
    assert.ok(folder.children.has(destination), "An unconfirmed destination copy is retained");
    assert.deepEqual((await getFileHandle("Source.md")).bytes, original);
    if (caseOnly) {
      const transactions = await (await folder.getDirectoryHandle(".obsidian")).getDirectoryHandle("vault-dotnet-transactions");
      assert.ok(transactions.children.size > 0, "The acknowledged staging copy remains available when source restoration cannot be confirmed");
    }
  }
});

test("browser rollback retains an externally replaced destination even when its bytes match the recovery copy", async () => {
  const { host, folder, id } = await fixture();
  const source = await put(folder, "Source.md", "# Original\n");
  const reference = await put(folder, "Reference.md", "[[Source]]\n");
  const documents = await Promise.all(["Source.md", "Reference.md"].map(async path => data(await host.request("/api/file?path=" + path))));
  let replacement;
  reference.createWritable = async () => ({
    write: async () => {},
    close: async () => {
      replacement = new DiskFile("Moved.md", folder);
      replacement.set(source.bytes);
      folder.children.set("Moved.md", replacement);
      throw new DOMException("Expected reference failure after replacement", "QuotaExceededError");
    },
    abort: async () => {},
  });
  const result = await host.request("/api/files/rename", "POST", {
    root: id, path: "Source.md", newPath: "Moved.md", version: documents[0].version,
    edits: [{ path: "Reference.md", version: documents[1].version, content: "[[Moved]]\n" }],
  });
  assert.equal(result.status, 500);
  assert.match(result.error, /rollback is incomplete.*replaced.*Moved\.md/);
  assert.equal(folder.children.get("Moved.md"), replacement);
  assert.equal(await (await source.getFile()).text(), documents[0].content);
  assert.equal(await (await reference.getFile()).text(), documents[1].content);
});

test("browser case-only Windows renames stage exact bytes and return the actual new filename", async () => {
  const { host, folder, id } = await fixture();
  folder.caseInsensitive = true;
  const source = await put(folder, "Case.md", "\ufeff# Exact case\r\n");
  const bytes = source.bytes.slice();
  const info = data(await host.request("/api/files/info?" + new URLSearchParams({ root: id, path: "Case.md" })));
  const result = data(await host.request("/api/files/rename", "POST", { root: id, path: "Case.md", newPath: "case.md", version: info.version }));
  assert.ok(folder.children.has("case.md"));
  assert.ok(!folder.children.has("Case.md"));
  assert.deepEqual((await folder.getFileHandle("case.md")).bytes, bytes);
  assert.equal(result.documents[0].file.path, "case.md");
  const transactions = await (await folder.getDirectoryHandle(".obsidian")).getDirectoryHandle("vault-dotnet-transactions");
  assert.equal(transactions.children.size, 0);
});

test("browser case-only moves recognize Chromium's distinct alias handles without treating different case-sensitive files as aliases", async () => {
  for (const caseSensitive of [false, true]) {
    const { host, folder, id } = await fixture();
    folder.caseInsensitive = !caseSensitive;
    const source = await put(folder, "Case.md", "# Preserve original\n");
    const original = source.bytes.slice();
    let occupied;
    if (caseSensitive) { occupied = await put(folder, "case.md", "A different file\n"); }
    const info = data(await host.request("/api/files/info?" + new URLSearchParams({ root: id, path: "Case.md" })));
    const getFileHandle = folder.getFileHandle.bind(folder);
    folder.getFileHandle = async (name, options = {}) => {
      const file = await getFileHandle(name, options);
      if (!caseSensitive && name !== file.name) {
        return { kind: "file", name, isSameEntry: async other => other.name === name, getFile: () => file.getFile(), createWritable: () => file.createWritable() };
      }
      return file;
    };
    const result = await host.request("/api/files/rename", "POST", { root: id, path: "Case.md", newPath: "case.md", version: info.version });
    if (caseSensitive) {
      assert.equal(result.status, 409);
      assert.equal(folder.children.get("case.md"), occupied);
      assert.deepEqual(source.bytes, original);
    } else {
      assert.equal(result.status, 200, result.error);
      assert.ok(!folder.children.has("Case.md"));
      assert.deepEqual(folder.children.get("case.md").bytes, original);
    }
  }
});

test("typed properties reject lossy numbers, invalid calendar values and unsupported types without coercing them", () => {
  assert.equal(parsePropertyValue("number", "+001.2500"), 1.25);
  for (const value of ["", "Infinity", "NaN", "12junk", "9007199254740993", "0.1234567890123456789", "1e-4000"]) {
    assert.throws(() => parsePropertyValue("number", value), /number|precision/);
  }
  assert.equal(parsePropertyValue("date", "2024-02-29"), "2024-02-29");
  assert.throws(() => parsePropertyValue("date", "2025-02-29"), /valid/);
  assert.equal(parsePropertyValue("datetime", "2026-10-21T12:30:00Z"), "2026-10-21T12:30:00Z");
  assert.throws(() => parsePropertyValue("datetime", "2026-02-30T12:30"), /valid/);
  assert.deepEqual(parsePropertyValue("multitext", "one\r\ntwo\n\n"), ["one", "two"]);
  assert.equal(parsePropertyValue("checkbox", "", true), true);
  assert.throws(() => parsePropertyValue("future-widget", "value"), /not implemented/);
  assert.equal(inferPropertyType("2026-10-21"), "date");
  assert.equal(inferPropertyType({ preserve: true }), "unknown");
});

test("browser permanent deletion removes only actual versioned files without trash, preserves empty folders and survives reconnect", async () => {
  const { host, folder, id, store } = await fixture();
  const keep = await put(folder, "Keep.md", "\ufeffKeep these bytes.\r\n");
  const original = keep.bytes.slice();
  for (const [path, bytes] of [
    ["Delete/Nested/Empty.md", new Uint8Array()],
    ["Delete/Nested/Binary.bin", new Uint8Array([0, 255, 254, 128, 13, 10])],
  ]) {
    await put(folder, path, bytes);
    const before = data(await host.request("/api/files/info?" + new URLSearchParams({ root: id, path })));
    const body = { root: id, path, version: before.version };
    const result = data(await host.request("/api/files/delete", "POST", body));
    assert.equal(result.path, path);
    assert.equal(result.snapshot.files.some(file => file.path === path), false);
    assert.ok(result.snapshot.folders.includes("Delete/Nested"));
    assert.equal((await host.request("/api/files/delete", "POST", body)).status, 404);
  }
  assert.deepEqual(keep.bytes, original);
  assert.equal(folder.children.has(".trash"), false);
  const nested = await (await folder.getDirectoryHandle("Delete")).getDirectoryHandle("Nested");
  assert.equal(nested.children.size, 0);
  const restarted = new BrowserVault(definitions, legacyIds, store);
  await restarted.initialize();
  await restarted.reconnect(id);
  data(await restarted.request("/api/vault/open", "POST", { path: id }));
  assert.deepEqual(data(await restarted.request("/api/vault")).files.map(file => file.path), ["Keep.md"]);
});

test("browser permanent deletion acknowledges case aliases without removing a distinct case-sensitive sibling from inventory", async () => {
  for (const caseInsensitive of [true, false]) {
    const { host, folder, id } = await fixture();
    folder.caseInsensitive = caseInsensitive;
    await put(folder, "Nested/Keep.bin", new Uint8Array([255, 0, 128]));
    const sibling = caseInsensitive ? null : await put(folder, "Nested/KEEP.bin", new Uint8Array([7, 8, 9]));
    const path = caseInsensitive ? "nested/KEEP.BIN" : "Nested/Keep.bin";
    const before = data(await host.request("/api/files/info?" + new URLSearchParams({ root: id, path })));
    const result = data(await host.request("/api/files/delete", "POST", { root: id, path, version: before.version }));
    assert.equal(result.snapshot.files.some(file => file.path === "Nested/Keep.bin"), false);
    if (sibling) {
      assert.equal(result.snapshot.files.some(file => file.path === "Nested/KEEP.bin"), true);
      assert.equal((await folder.getDirectoryHandle("Nested")).children.get("KEEP.bin"), sibling);
      assert.deepEqual(sibling.bytes, new Uint8Array([7, 8, 9]));
    }
  }
});

test("browser permanent deletion rejects stale roots, paths, versions, replacement handles and failed removals without losing external bytes", async () => {
  const { host, folder, id } = await fixture();
  const source = await put(folder, "Keep.md", "Original\r\n");
  const original = source.bytes.slice();
  const before = data(await host.request("/api/files/info?" + new URLSearchParams({ root: id, path: "Keep.md" })));
  const body = { root: id, path: "Keep.md", version: before.version };
  for (const [change, status] of [
    [{ root: null }, 409], [{ root: "stale-root" }, 409], [{ version: null }, 428], [{ version: "stale" }, 409],
    [{ path: "../Keep.md" }, 400], [{ path: ".obsidian/workspace.json" }, 400], [{ path: "/" }, 400],
  ]) {
    assert.equal((await host.request("/api/files/delete", "POST", { ...body, ...change })).status, status);
    assert.deepEqual(source.bytes, original);
    assert.equal(folder.children.get("Keep.md"), source);
  }
  await folder.getDirectoryHandle("Folder", { create: true });
  assert.equal((await host.request("/api/files/delete", "POST", { ...body, path: "Folder" })).status, 409);
  source.set("Newer external bytes\r\n");
  assert.equal((await host.request("/api/files/delete", "POST", body)).status, 409);
  assert.equal(await (await source.getFile()).text(), "Newer external bytes\r\n");
  source.set(original);
  const entries = folder.entries.bind(folder);
  let replacement;
  folder.entries = async function* () {
    replacement = new DiskFile("Keep.md", folder);
    replacement.set(original);
    folder.children.set("Keep.md", replacement);
    yield* entries();
  };
  const replaced = await host.request("/api/files/delete", "POST", body);
  assert.equal(replaced.status, 409);
  assert.match(replaced.error, /replaced/);
  assert.equal(folder.children.get("Keep.md"), replacement);
  assert.deepEqual(replacement.bytes, original, "Even a replacement with identical bytes must retain its new handle");
  folder.entries = entries;
  const remove = folder.removeEntry.bind(folder);
  folder.removeEntry = async () => { throw new DOMException("Expected permanent-delete denial", "NotAllowedError"); };
  assert.equal((await host.request("/api/files/delete", "POST", body)).status, 403);
  assert.equal(folder.children.get("Keep.md"), replacement);
  assert.deepEqual(replacement.bytes, original);
  folder.removeEntry = remove;
  data(await host.request("/api/files/delete", "POST", body));
  assert.equal(folder.children.has("Keep.md"), false);
});

test("browser Markdown batches preflight every version/path and retain BOM/CRLF without partial stale writes", async () => {
  const { host, folder, id } = await fixture();
  const first = await put(folder, "First.md", "\ufeff---\r\namount: 1\r\n---\r\nBody A\r\n");
  const second = await put(folder, "Second.md", "---\namount: 2\n---\nBody B\n");
  const before = await Promise.all(["First.md", "Second.md"].map(async path => data(await host.request("/api/file?path=" + path))));
  const edits = before.map(document => ({ path: document.file.path, version: document.version, content: document.content.replace("amount:", "renamed:") }));
  const original = [first.bytes.slice(), second.bytes.slice()];
  assert.equal((await host.request("/api/files/edit", "POST", { root: id, edits: [edits[0], { ...edits[1], version: "stale" }] })).status, 409);
  assert.deepEqual([first.bytes, second.bytes], original);
  assert.equal((await host.request("/api/files/edit", "POST", { root: "stale", edits })).status, 409);
  assert.equal((await host.request("/api/files/edit", "POST", { root: id, edits: [edits[0], edits[0]] })).status, 400);
  assert.equal((await host.request("/api/files/edit", "POST", { root: id, edits: [{ ...edits[0], content: "\ud800" }] })).status, 400);
  assert.equal((await host.request("/api/files/edit", "POST", { root: id, edits: [{ ...edits[0], path: "Attachment.bin" }] })).status, 400);
  assert.deepEqual([first.bytes, second.bytes], original);
  const result = data(await host.request("/api/files/edit", "POST", { root: id, edits }));
  assert.equal(result.snapshot.root, id);
  assert.equal(result.documents.length, 2);
  assert.equal(await (await first.getFile()).text(), edits[0].content);
  assert.deepEqual(first.bytes.subarray(0, 3), new Uint8Array([0xef, 0xbb, 0xbf]));
  assert.equal(await (await second.getFile()).text(), edits[1].content);
});

test("browser edit batches roll back already-written files on later write failure and retain newer external bytes on rollback conflicts", async () => {
  for (const externalConflict of [false, true]) {
    const { host, folder, id } = await fixture();
    const first = await put(folder, "First.md", "\ufeffOriginal first\r\n");
    const second = await put(folder, "Second.md", "Original second\n");
    const original = [first.bytes.slice(), second.bytes.slice()];
    const documents = await Promise.all(["First.md", "Second.md"].map(async path => data(await host.request("/api/file?path=" + path))));
    const edits = documents.map(document => ({ path: document.file.path, version: document.version, content: "Batch changed " + document.file.path + "\r\n" }));
    second.createWritable = async () => ({
      write: async () => {},
      close: async () => {
        if (externalConflict) { first.set("Newer external first\n"); }
        throw new DOMException("Expected second-file write failure", "QuotaExceededError");
      },
      abort: async () => {},
    });
    const result = await host.request("/api/files/edit", "POST", { root: id, edits });
    if (externalConflict) {
      assert.equal(result.status, 500);
      assert.match(result.error, /could not completely roll back.*First\.md/);
      assert.equal(await (await first.getFile()).text(), "Newer external first\n");
    } else {
      assert.equal(result.status, 507);
      assert.deepEqual(first.bytes, original[0]);
    }
    assert.deepEqual(second.bytes, original[1]);
  }
});

test("browser extraction creation is version-guarded and rolls back new targets without deleting newer external bytes", async () => {
  for (const externalConflict of [false, true]) {
    const { host, folder, id } = await fixture();
    const source = await put(folder, "Source.md", "\ufeffBefore\r\nSelected\r\nAfter\r\n");
    const document = data(await host.request("/api/file?path=Source.md"));
    const create = { path: "Extracted/Nested/Selection.md", content: "Selected\r\n", version: null, create: true };
    const edit = { path: "Source.md", content: "Before\r\n[[Extracted/Nested/Selection]]\r\nAfter\r\n", version: document.version };
    assert.equal((await host.request("/api/files/edit", "POST", { root: id, edits: [create, { ...edit, version: "stale" }] })).status, 409);
    assert.equal(folder.children.has("Extracted"), false);
    const original = source.bytes.slice();
    const writable = source.createWritable.bind(source);
    source.createWritable = async () => ({
      write: async () => {},
      close: async () => {
        if (externalConflict) {
          const target = await (await (await folder.getDirectoryHandle("Extracted")).getDirectoryHandle("Nested")).getFileHandle("Selection.md");
          target.set("Newer external selection\r\n");
        }
        throw new DOMException("Expected source-write failure", "QuotaExceededError");
      },
      abort: async () => {},
    });
    const failed = await host.request("/api/files/edit", "POST", { root: id, edits: [create, edit] });
    assert.equal(failed.status, externalConflict ? 500 : 507);
    assert.deepEqual(source.bytes, original);
    if (externalConflict) {
      assert.match(failed.error, /Selection\.md/);
      const target = await (await (await folder.getDirectoryHandle("Extracted")).getDirectoryHandle("Nested")).getFileHandle("Selection.md");
      assert.equal(await (await target.getFile()).text(), "Newer external selection\r\n");
    } else {
      assert.equal(folder.children.has("Extracted"), false);
      source.createWritable = writable;
      const saved = data(await host.request("/api/files/edit", "POST", { root: id, edits: [create, edit] }));
      assert.deepEqual(saved.documents.map(document => document.file.path).sort(), ["Extracted/Nested/Selection.md", "Source.md"]);
      assert.equal(await (await source.getFile()).text(), edit.content);
      assert.deepEqual(source.bytes.subarray(0, 3), new Uint8Array([239, 187, 191]));
      assert.equal((await host.request("/api/files/edit", "POST", { root: id, edits: [create] })).status, 409);
    }
  }
});

test("browser note merge trash includes guarded target and incoming edits in the same rollback operation", async () => {
  const { host, folder, id } = await fixture();
  const source = await put(folder, "Source.md", "\ufeffSource\r\n");
  const incoming = await put(folder, "Incoming.md", "See [[Source]].\r\n");
  const sourceDocument = data(await host.request("/api/file?path=Source.md"));
  const reference = data(await host.request("/api/file?path=Incoming.md"));
  const target = { path: "Merged/Target.md", content: "Source\r\n", version: null, create: true };
  const edit = { path: "Incoming.md", content: "See [[Merged/Target]].\r\n", version: reference.version };
  const body = { root: id, path: "Source.md", version: sourceDocument.version, edits: [target, edit] };
  assert.equal((await host.request("/api/files/trash", "POST", { ...body, edits: [target, { ...edit, version: "stale" }] })).status, 409);
  assert.equal(folder.children.get("Source.md"), source);
  assert.equal(folder.children.has("Merged"), false);
  const result = data(await host.request("/api/files/trash", "POST", body));
  assert.equal(folder.children.has("Source.md"), false);
  const trashed = await (await folder.getDirectoryHandle(".trash")).getFileHandle("Source.md");
  assert.deepEqual(trashed.bytes, source.bytes);
  assert.equal(await (await incoming.getFile()).text(), edit.content);
  assert.deepEqual(result.documents.map(document => document.file.path).sort(), ["Incoming.md", "Merged/Target.md"]);
});

test("browser versioned configuration retains original bookmark data and BOM, guards versions/root, and persists across reconnect", async () => {
  const { host, folder, id, store } = await fixture();
  const url = "/api/configuration/bookmarks?root=" + encodeURIComponent(id);
  assert.deepEqual(data(await host.request(url)).data, {});
  const original = { items: [{ type: "file", ctime: 123, path: "Existing.md", future: { keep: 0.125 } }], future: [true] };
  const file = await put(folder, ".obsidian/bookmarks.json", "\ufeff" + JSON.stringify(original));
  const before = data(await host.request(url));
  const changed = { ...before.data, items: [...before.data.items, { type: "search", query: "#tag", ctime: 124 }] };
  const saved = data(await host.request("/api/configuration/bookmarks", "PUT", { root: id, version: before.version, data: changed }));
  assert.deepEqual(file.bytes.subarray(0, 3), new Uint8Array([239, 187, 191]));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(file.bytes)), changed);
  const bytes = file.bytes.slice();
  for (const [root, version, status] of [[id, before.version, 409], [id, null, 428], ["another-vault", saved.version, 409]]) {
    assert.equal((await host.request("/api/configuration/bookmarks", "PUT", { root, version, data: original })).status, status);
    assert.deepEqual(file.bytes, bytes);
  }
  const restarted = new BrowserVault(definitions, legacyIds, store);
  await restarted.initialize();
  await restarted.reconnect(id);
  data(await restarted.request("/api/vault/open", "POST", { path: id }));
  assert.deepEqual(data(await restarted.request(url)).data, changed);
  file.set('{"externallyChanged":true}');
  assert.equal((await restarted.request("/api/configuration/bookmarks", "PUT", { root: id, version: saved.version, data: changed })).status, 409);
});

test("browser ribbon preferences use a versioned native-owned document and leave imported workspace bytes intact", async () => {
  const { host, folder, id, store } = await fixture();
  const original = await put(folder, ".obsidian/workspace.json", '\ufeff{"left-ribbon":{"hiddenItems":{"plugin:Action":true}},"future":{"keep":17}}\r\n');
  const originalBytes = original.bytes.slice();
  const url = "/api/configuration/vault-dotnet-ribbon?root=" + encodeURIComponent(id);
  const before = data(await host.request(url));
  assert.equal(before.version, null);
  const preferences = { "left-ribbon": { hiddenItems: { "command-palette:Open command palette": false, "plugin:Action": true }, future: { keep: true } }, futureRibbon: [17, "opaque"] };
  const saved = data(await host.request("/api/configuration/vault-dotnet-ribbon", "PUT", { root: id, version: before.version, data: preferences }));
  assert.deepEqual(saved.data, preferences);
  assert.deepEqual(original.bytes, originalBytes);
  for (const [version, status] of [[null, 428], ["0".repeat(64), 409]]) {
    assert.equal((await host.request("/api/configuration/vault-dotnet-ribbon", "PUT", { root: id, version, data: {} })).status, status);
    assert.deepEqual(data(await host.request(url)).data, preferences);
  }
  const reconnected = new BrowserVault(definitions, legacyIds, store); await reconnected.initialize(); await reconnected.reconnect(id);
  data(await reconnected.request("/api/vault/open", "POST", { path: id }));
  assert.deepEqual(data(await reconnected.request(url)).data, preferences);
  assert.deepEqual(original.bytes, originalBytes);
});

test("browser configuration rejects malformed/lossy JSON without altering bytes and retains nested named layouts", async () => {
  const { host, folder, id } = await fixture();
  const file = await put(folder, ".obsidian/workspaces.json", "{}");
  const url = "/api/configuration/workspaces?root=" + encodeURIComponent(id);
  for (const text of ["{ broken", "[]", '{"unknown":9007199254740993}', '{"unknown":0.123456789012345678901}', '{"unknown":1e-1000}']) {
    file.set(text);
    assert.equal((await host.request(url)).status, 422, text);
    assert.equal(new TextDecoder().decode(file.bytes), text);
  }
  file.set("{}");
  const before = data(await host.request(url));
  let nested = { preserved: true };
  for (let depth = 0; depth < 80; depth++) {
    nested = { nested };
  }
  const values = { workspaces: { Named: nested }, active: "Named", future: { value: 0.125 } };
  data(await host.request("/api/configuration/workspaces", "PUT", { root: id, version: before.version, data: values }));
  assert.deepEqual(data(await host.request(url)).data, values);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(file.bytes)), values);
  assert.equal((await host.request("/api/configuration/not-a-core?root=" + encodeURIComponent(id))).status, 404);
});

test("browser storage writes the original file bytes, retains BOM/CRLF, and rejects stale saves", async () => {
  const { host, folder } = await fixture();
  const original = await put(folder, "Original.md", new Uint8Array([239, 187, 191, ...new TextEncoder().encode("Old\r\n")]));
  const first = data(await host.request("/api/file?path=Original.md"));
  assert.equal(first.content, "Old\r\n");
  const text = "# Direct save\r\n\r\nUnicode \u03bb \u4e2d\u6587\r\n";
  const saved = data(await host.request("/api/file", "PUT", { path: "Original.md", content: text, version: first.version }));
  assert.deepEqual(original.bytes, new Uint8Array([239, 187, 191, ...new TextEncoder().encode(text)]));
  assert.notEqual(saved.version, first.version);
  assert.equal((await host.request("/api/file", "PUT", { path: "Original.md", content: "Must not replace", version: first.version })).status, 409);
  original.set("Written externally.\n");
  assert.equal((await host.request("/api/file", "PUT", { path: "Original.md", content: "Stale", version: saved.version })).status, 409);
  assert.equal(new TextDecoder().decode(original.bytes), "Written externally.\n");
});

test("browser text views cannot read or overwrite another selected vault with an identical file version", async () => {
  const { host, folder, id } = await fixture();
  await put(folder, "Scoped.probeedit", "Same original bytes.\n");
  const before = data(await host.request("/api/file?path=Scoped.probeedit&root=" + encodeURIComponent(id)));
  const second = new Folder("Second vault");
  const file = await put(second, "Scoped.probeedit", "Same original bytes.\n");
  const other = await host.select(second);
  data(await host.request("/api/vault/open", "POST", { path: other }));
  assert.equal((await host.request("/api/file?path=Scoped.probeedit&root=" + encodeURIComponent(id))).status, 409);
  assert.equal((await host.request("/api/file", "PUT", { root: id, path: "Scoped.probeedit", version: before.version, content: "Must not cross vaults." })).status, 409);
  assert.equal(new TextDecoder().decode(file.bytes), "Same original bytes.\n");
  assert.equal(data(await host.request("/api/file?path=Scoped.probeedit&root=" + encodeURIComponent(other))).version, before.version);
});

test("browser path and create preconditions reject traversal, private files, collisions and missing versions", async () => {
  const { host, folder } = await fixture();
  const created = data(await host.request("/api/file", "POST", { path: "Folder/New.md", content: "Created in place.\n" }));
  assert.equal(created.content, "Created in place.\n");
  for (const path of ["../Escape.md", "/Absolute.md", "C:\\Escape.md", ".obsidian/app.json", "Nested//Bad.md", "Folder./Bad.md", "CON.md"]) {
    assert.equal((await host.request("/api/file", "POST", { path, content: "Rejected" })).status, 400, path);
  }
  assert.equal((await host.request("/api/file", "POST", { path: "Folder/New.md", content: "Overwrite" })).status, 409);
  assert.equal((await host.request("/api/file", "PUT", { path: "Folder/New.md", content: "No version" })).status, 428);
  assert.equal((await host.request("/api/file", "POST", { path: "Bad.md", content: "\ud800" })).status, 400);
  assert.deepEqual([...folder.children.keys()], ["Folder"]);
});

test("browser repeated saves report and retain exact BOM, line endings and Unicode", async () => {
  const { host, folder } = await fixture();
  const file = await put(folder, "Autosave.md", "\ufeffOriginal\r\n");
  let document = data(await host.request("/api/file?path=Autosave.md"));
  for (const content of ["First λ\r\n", "Second 中文 😀\r\n"]) {
    document = data(await host.request("/api/file", "PUT", { path: "Autosave.md", content, version: document.version }));
    assert.equal(document.hasBom, true); assert.equal(document.content, content);
    assert.deepEqual(file.bytes, new TextEncoder().encode("\ufeff" + content));
  }
});

test("browser save refuses to acknowledge bytes changed before post-commit inspection", async () => {
  const { host, folder } = await fixture();
  const file = await put(folder, "Concurrent.md", "Original.\n");
  const original = data(await host.request("/api/file?path=Concurrent.md"));
  const writable = file.createWritable.bind(file);
  file.createWritable = async () => {
    const stream = await writable();
    return { ...stream, close: async () => { await stream.close(); file.set("External edit after commit.\n"); } };
  };
  const saved = await host.request("/api/file", "PUT", { path: "Concurrent.md", content: "Committed by this save.\n", version: original.version });
  const current = data(await host.request("/api/file?path=Concurrent.md"));
  assert.equal(saved.status,500); assert.match(saved.error,/could not be acknowledged.*retained/);
  assert.equal(current.content, "External edit after commit.\n");
  assert.notEqual(createHash("sha256").update("Committed by this save.\n").digest("hex"), current.version);
  assert.equal((await host.request("/api/file", "PUT", { path: "Concurrent.md", content: "Must not overwrite", version: original.version })).status, 409);
  assert.equal(new TextDecoder().decode(file.bytes), "External edit after commit.\n");
});

test("desktop Web viewer stays unavailable in the browser without rewriting its native configuration", async () => {
  const { host, folder, id } = await fixture();
  const enablement = await put(folder, ".obsidian/core-plugins.json", '{"webviewer":true,"future":{"keep":true}}');
  const settings = await put(folder, ".obsidian/webviewer.json", '{"homepage":null,"future":{"native":"keep"}}');
  const beforeEnablement = enablement.bytes.slice();
  const beforeSettings = settings.bytes.slice();
  const history = await put(folder, ".obsidian/vault-dotnet-web-history.json", '\ufeff{"version":1,"recording":false,"entries":[],"future":{"native":"history"}}');
  const beforeHistory = history.bytes.slice();
  const snapshot = data(await host.request("/api/core"));
  const viewer = snapshot.plugins.find(plugin => plugin.id === "webviewer");
  assert.equal(viewer.configuredEnabled, true);
  assert.equal(viewer.implemented, false);
  assert.equal(viewer.enabled, false);
  assert.equal((await host.request("/api/core/webviewer", "PUT", { root: id, enabled: true })).status, 501);
  assert.equal((await requestWithVersion(host, "/api/core/webviewer/settings", "PUT", { root: id, values: { homepage: "https://example.com" } })).status, 501);
  assert.deepEqual(enablement.bytes, beforeEnablement);
  assert.deepEqual(settings.bytes, beforeSettings);
  const historyDocument = data(await host.request("/api/configuration/vault-dotnet-web-history?root=" + encodeURIComponent(id)));
  assert.equal(historyDocument.data.recording, false);
  assert.deepEqual(history.bytes, beforeHistory);
});

test("browser core settings preserve unknown data, migrate intentionally, validate pins, and remain root-bound", async () => {
  const { host, folder, id } = await fixture();
  await put(folder, ".obsidian/core-plugins.json", JSON.stringify(["templates", "future-core"]));
  await put(folder, ".obsidian/core-plugins-migration.json", JSON.stringify({ preserve: { exact: true } }));
  const pinFile = await put(folder, ".obsidian/command-palette.json", JSON.stringify({ future: { keep: true }, pinned: null }));
  const initial = data(await host.request("/api/core"));
  assert.equal(initial.plugins.find(plugin => plugin.id === "templates").enabled, true);
  assert.equal((await host.request("/api/core/templates", "PUT", { root: "other-vault", enabled: false })).status, 409);
  assert.equal((await host.request("/api/core/publish", "PUT", { root: id, enabled: true })).status, 501);
  data(await host.request("/api/core/templates", "PUT", { root: id, enabled: false }));
  const configuration = await folder.getDirectoryHandle(".obsidian");
  const migrated = JSON.parse(new TextDecoder().decode((await configuration.getFileHandle("core-plugins.json")).bytes));
  assert.deepEqual(migrated.preserve, { exact: true });
  assert.equal(migrated["future-core"], true);
  assert.equal(migrated.templates, false);
  const pins = ["workspace:save-file", "future:command"];
  data(await requestWithVersion(host, "/api/core/command-palette/settings", "PUT", { root: id, values: { pinned: pins } }));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(pinFile.bytes)), { future: { keep: true }, pinned: pins });
  const before = pinFile.bytes.slice();
  assert.equal((await requestWithVersion(host, "/api/core/command-palette/settings", "PUT", { root: id, values: { pinned: ["duplicate", "duplicate"] } })).status, 400);
  assert.deepEqual(pinFile.bytes, before);
  for (const number of ["9007199254740993", "1e400"]) {
    const json = `{"templates":false,"future":{"identifier":${number}}}`;
    const file = await put(folder, ".obsidian/core-plugins.json", json);
    assert.equal((await host.request("/api/core/templates", "PUT", { root: id, enabled: true })).status, 422);
    assert.equal(new TextDecoder().decode(file.bytes), json);
  }
});

test("browser Quick switcher options preserve opaque data and conditional controls across reconnects without coercion or cross-vault writes", async () => {
  const { host, folder, id, store } = await fixture();
  const defaults = { showExistingOnly: false, showAttachments: true, showAllFileTypes: false };
  const state = async active => data(await active.request("/api/core")).plugins.find(plugin => plugin.id === "switcher");
  assert.deepEqual((await state(host)).settings, defaults);
  assert.equal((await state(host)).fields.find(field => field.key === "showAllFileTypes").visible, false);
  const original = { showExistingOnly: true, showAttachments: false, showAllFileTypes: true, future: { keep: [true, 42] } };
  const originalText = "\ufeff" + JSON.stringify(original) + "\r\n";
  const file = await put(folder, ".obsidian/switcher.json", originalText);
  const appText = '{"showUnsupportedFiles":true,"future":{"keep":42}}\r\n';
  const appFile = await put(folder, ".obsidian/app.json", appText);
  assert.deepEqual((await state(host)).settings, original);
  assert.equal((await state(host)).fields.find(field => field.key === "showAllFileTypes").visible, true);
  assert.equal(new TextDecoder().decode(file.bytes), originalText.slice(1));
  data(await requestWithVersion(host, "/api/core/switcher/settings", "PUT", { root: id, values: defaults }));
  const bytes = file.bytes.slice();
  assert.deepEqual(bytes.slice(0, 3), new Uint8Array([239, 187, 191]));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(bytes)), { ...original, ...defaults });
  assert.equal(new TextDecoder().decode(appFile.bytes), appText);
  for (const values of [{ showExistingOnly: "false" }, { showAttachments: null }, { showAllFileTypes: 1 }, { showAttachments: false, showExistingOnly: "invalid" }, { showUnsupportedFiles: true }]) {
    assert.equal((await requestWithVersion(host, "/api/core/switcher/settings", "PUT", { root: id, values })).status, 400);
    assert.deepEqual(file.bytes, bytes);
  }
  const reconnected = new BrowserVault(definitions, legacyIds, store);
  await reconnected.initialize();
  await reconnected.reconnect(id);
  data(await reconnected.request("/api/vault/open", "POST", { path: id }));
  assert.deepEqual((await state(reconnected)).settings, { ...original, ...defaults });
  const other = await host.select(new Folder("Other vault"));
  data(await host.request("/api/vault/open", "POST", { path: other }));
  assert.deepEqual((await state(host)).settings, defaults);
  assert.equal((await state(host)).fields.find(field => field.key === "showAllFileTypes").visible, false);
  assert.equal((await requestWithVersion(host, "/api/core/switcher/settings", "PUT", { root: id, values: { showExistingOnly: true } })).status, 409);
  assert.deepEqual(file.bytes, bytes);
  const switcherVersion = (await state(reconnected)).settingsVersion;
  for (const value of [false, true, null, 0, 1, "", "false", {}, []]) {
    const raw = "\ufeff" + JSON.stringify({ showUnsupportedFiles: value, future: { keep: "λ" } }) + "\r\n";
    appFile.set(raw); const current = await state(reconnected);
    assert.equal(current.fields.find(field => field.key === "showAllFileTypes").visible, Boolean(value));
    assert.equal(current.settingsVersion, switcherVersion, "App visibility does not rewrite the plugin document");
    assert.deepEqual(appFile.bytes, new TextEncoder().encode(raw)); assert.deepEqual(file.bytes, bytes);
  }
});

test("browser hover settings preserve extensible Boolean source overrides and reject lossy configuration without rewriting it", async () => {
  const { host, folder, id } = await fixture();
  const file = await put(folder, ".obsidian/page-preview.json", '\ufeff{"editor":false,"futureSetting":{"keep":[true,42]}}\r\n');
  const values = Object.fromEntries([["preview-probe", true], ["__proto__", false]]);
  data(await requestWithVersion(host, "/api/core/page-preview/settings", "PUT", { root: id, values }));
  const saved = JSON.parse(new TextDecoder().decode(file.bytes));
  assert.deepEqual(file.bytes.slice(0, 3), new Uint8Array([239, 187, 191]));
  assert.equal(saved.editor, false);
  assert.equal(saved["preview-probe"], true);
  assert.equal(Object.hasOwn(saved, "__proto__"), true);
  assert.equal(saved.__proto__, false);
  assert.equal(Object.hasOwn(saved, "preview"), false);
  assert.deepEqual(saved.futureSetting, { keep: [true, 42] });
  const before = file.bytes.slice();
  for (const values of [{ "preview-probe": "false" }, { "": true }, { ["x".repeat(257)]: true }]) {
    assert.equal((await requestWithVersion(host, "/api/core/page-preview/settings", "PUT", { root: id, values })).status, 400);
    assert.deepEqual(file.bytes, before);
  }
  for (const number of ["0.123456789012345678901", "1e-1000"]) {
    const raw = `\ufeff{"editor":false,"futureSetting":${number}}`;
    const file = await put(folder, ".obsidian/page-preview.json", raw);
    assert.equal((await requestWithVersion(host, "/api/core/page-preview/settings", "PUT", { root: id, values: { editor: true } })).status, 422);
    assert.deepEqual(file.bytes, new TextEncoder().encode(raw));
  }
});

test("browser core settings require the last-read version and refuse stale, missing or unconditional writes", async () => {
  const { host, folder, id } = await fixture();
  const put = (values, version) => host.request("/api/core/templates/settings", "PUT", version === undefined ? { root: id, values } : { root: id, values, version });
  const state = async () => data(await host.request("/api/core")).plugins.find(plugin => plugin.id === "templates");
  assert.equal((await state()).settingsVersion, null);
  assert.equal((await put({ folder: "One" }, null)).status, 200);
  const first = (await state()).settingsVersion;
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal((await put({ folder: "Two" })).status, 428);
  assert.equal((await put({ folder: "Two" }, null)).status, 428);
  assert.equal((await put({ folder: "Two" }, "0".repeat(64))).status, 409);
  assert.equal((await state()).settings.folder, "One");
  assert.equal((await put({ folder: "Two" }, first)).status, 200);
  assert.equal((await put({ folder: "Three" }, first)).status, 409);
});

test("browser core saves carry the original version through the final write and pair settings with their version", async () => {
  const { host, folder, id } = await fixture();
  const path = ".obsidian/templates.json", bom = "\ufeff";
  const file = await put(folder, path, bom + '{"folder":"One","futureSetting":{"keep":1}}');
  const sha = bytes => createHash("sha256").update(bytes).digest("hex");
  const state = async () => data(await host.request("/api/core")).plugins.find(plugin => plugin.id === "templates");
  const original = (await state()).settingsVersion;
  assert.equal(original, sha(file.bytes));

  // An external edit lands after the version check but before the write: it must be retained, never rebased.
  const external = new TextEncoder().encode(bom + '{"folder":"One","futureSetting":{"keep":1},"external":true}');
  const getFile = file.getFile.bind(file); let reads = 0;
  file.getFile = async () => { const result = await getFile(); if (++reads === 1) { file.set(external); } return result; };
  const refused = await host.request("/api/core/templates/settings", "PUT", { root: id, values: { folder: "Two" }, version: original });
  file.getFile = getFile;
  assert.equal(refused.status, 409);
  assert.deepEqual(file.bytes, external);

  // A snapshot pairs the values with the version of the very bytes they came from, even if the file changes mid-read.
  const first = file.bytes.slice(); reads = 0;
  file.getFile = async () => { const result = await getFile(); if (++reads === 1) { file.set(bom + '{"folder":"Newer"}'); } return result; };
  const paired = await state();
  file.getFile = getFile;
  assert.equal(paired.settings.folder, "One");
  assert.equal(paired.settingsVersion, sha(first));
  assert.equal((await host.request("/api/core/templates/settings", "PUT", { root: id, values: { folder: "Lost" }, version: paired.settingsVersion })).status, 409);
  assert.match(new TextDecoder().decode(file.bytes), /Newer/);

  // An absent baseline is create-only: a file created externally in the meantime is never overwritten.
  const absent = ".obsidian/daily-notes.json";
  const created = new TextEncoder().encode('{"folder":"External"}');
  const root = host.current;
  const late = await put(folder, absent, created);
  await assert.rejects(host.writeJson(root, absent, { folder: "Mine" }, null), error => error.status === 409);
  assert.deepEqual(late.bytes, created);
  await assert.rejects(host.writeJson(root, absent, { folder: "Mine" }, "0".repeat(64)), error => error.status === 409);
  assert.deepEqual(late.bytes, created);
});

test("browser Canvas settings enforce enum/path/checkbox/zoom values without discarding opaque options", async () => {
  const { host, folder, id } = await fixture();
  const configuration = await put(folder, ".obsidian/canvas.json", '\ufeff{"defaultModDragBehavior":"webpage","future":{"keep":42}}\r\n');
  const values = { newFileLocation: "folder", newFileFolderPath: "Boards\\Nested\\", defaultWheelBehavior: "zoom", defaultModDragBehavior: "group", cardLabelVisibility: "hover", snapToGrid: false, snapToObjects: true, zoomBreakpoint: -0.7 };
  data(await requestWithVersion(host, "/api/core/canvas/settings", "PUT", { root: id, values }));
  const saved = JSON.parse(new TextDecoder().decode(configuration.bytes));
  assert.equal(saved.newFileFolderPath, "Boards/Nested");
  assert.equal(saved.defaultModDragBehavior, "group");
  assert.equal(saved.zoomBreakpoint, -0.7);
  assert.deepEqual(saved.future, { keep: 42 });
  assert.equal(saved.snapToGrid, false);
  const before = configuration.bytes.slice();
  for (const values of [{ newFileLocation: "elsewhere" }, { defaultWheelBehavior: "scroll" }, { defaultModDragBehavior: "draw" }, { cardLabelVisibility: "sometimes" }, { newFileFolderPath: "../Escape" }, { snapToGrid: "false" }, { zoomBreakpoint: -0.71 }, { zoomBreakpoint: 2.41 }, { zoomBreakpoint: "0" }, { zoomBreakpoint: null }]) {
    assert.equal((await requestWithVersion(host, "/api/core/canvas/settings", "PUT", { root: id, values })).status, 400);
    assert.deepEqual(configuration.bytes, before);
  }
  data(await requestWithVersion(host, "/api/core/canvas/settings", "PUT", { root: id, values: { zoomBreakpoint: 2.4 } }));
  assert.equal(JSON.parse(new TextDecoder().decode(configuration.bytes)).zoomBreakpoint, 2.4);
});

test("browser metadata handles a bulk inventory without a second path-lookup per note while reading every version afresh", async () => {
  const {host,folder,id}=await fixture(), notes=await folder.getDirectoryHandle("Bulk",{create:true});
  for(let i=0;i<100;i++)await put(notes,`Note ${i}.md`,`# Stored ${i}\r\n`);
  let lookups=0,observations=0;const get=notes.getFileHandle.bind(notes);notes.getFileHandle=async(...args)=>{lookups++;return get(...args)};
  for(const file of notes.children.values()){const getFile=file.getFile.bind(file);file.getFile=async()=>{observations++;return getFile()};}
  const query="/api/metadata/documents?"+new URLSearchParams({root:id}),first=data(await host.request(query));assert.equal(first.documents.length,100);assert.ok(lookups<10,"Bulk metadata must use the handles supplied by enumeration rather than one extra IPC per note");assert.ok(observations<110,"Each document and inventory stat should share one File observation, with no second observation per note");
  const file=notes.children.get("Note 42.md"),before=file.bytes.slice(),mtime=file.modified;file.set("# Latest 42\r\n");assert.equal(file.bytes.length,before.length);file.modified=mtime;
  const second=data(await host.request(query)),document=second.documents.find(d=>d.file.path==="Bulk/Note 42.md");assert.equal(document.content,"# Latest 42\r\n");assert.notEqual(document.version,first.documents.find(d=>d.file.path===document.file.path).version);assert.ok(second.revision>first.revision);
});

test("browser metadata inventory handles observe actual-style same-path replacement before the fresh document read", async () => {
  const {host,folder,id}=await fixture(),file=locatorAlias(await put(folder,"Late.md","# Before"),folder),get=file.getFile.bind(file);let reads=0;
  file.getFile=async()=>{if(++reads===1){const next=recreateSameBytes(folder,"Late.md");next.set("# After")}return get()};
  const result=data(await host.request("/api/metadata/documents?"+new URLSearchParams({root:id})));assert.equal(result.documents[0].content,"# After");assert.equal(result.documents[0].version,createHash("sha256").update("# After").digest("hex"));
});

test("browser metadata never publishes a scan whose containing directory was replaced after file enumeration", async () => {
  const {host,folder,id}=await fixture(),parent=await folder.getDirectoryHandle("Tree",{create:true}),file=await put(parent,"Note.md","# Retain"),get=file.getFile.bind(file);
  file.getFile=async()=>{const observed=await get(),read=observed.arrayBuffer.bind(observed);observed.arrayBuffer=async()=>{folder.children.set("Tree",new Folder("Tree",folder));return read()};return observed};
  const result=await host.request("/api/metadata/documents?"+new URLSearchParams({root:id}));assert.equal(result.status,409);assert.match(result.error,/folder changed while indexing/);
});

test("browser metadata keeps document bytes and inventory stats coherent through a concurrent change and observes it on the next scan", async () => {
  const {host,folder,id}=await fixture(),file=await put(folder,"Consistent.md","# Before"),get=file.getFile.bind(file);let changed=false;
  file.getFile=async()=>{const observed=await get();if(!changed){changed=true;file.set("# After and longer")}return observed};
  const query="/api/metadata/documents?"+new URLSearchParams({root:id}),first=data(await host.request(query)),document=first.documents[0];assert.deepEqual(document.file.stat,first.snapshot.files.find(f=>f.path===document.file.path).stat);assert.equal(document.file.stat.size,new TextEncoder().encode(document.content).length);
  const next=data(await host.request(query));assert.equal(next.documents[0].content,"# After and longer");assert.notEqual(next.documents[0].version,document.version);
});

test("browser metadata detects external content and empty folders without decoding binary attachments", async () => {
  const { host, folder, id } = await fixture();
  const note = await put(folder, "Note.md", "# Metadata\r\n");
  await put(folder, "Image.bin", new Uint8Array([255, 0, 128]));
  await put(folder, "Invalid.md", new Uint8Array([255, 254]));
  const first = data(await host.request("/api/metadata/documents?root=" + encodeURIComponent(id)));
  assert.deepEqual(first.documents.map(document => document.file.path), ["Note.md"]);
  assert.equal(first.documents[0].content, "# Metadata\r\n");
  assert.equal(first.errors[0].path, "Invalid.md");
  note.set("# External change\n");
  await folder.getDirectoryHandle("Empty folder", { create: true });
  const second = data(await host.request("/api/metadata/documents?root=" + encodeURIComponent(id)));
  assert.ok(second.revision > first.revision);
  assert.equal(second.documents[0].content, "# External change\n");
  assert.ok(data(await host.request("/api/vault")).folders.includes("Empty folder"));
  assert.equal((await host.request("/api/metadata/documents?root=stale")).status, 409);
});

test("browser reading-view images return exact local bytes with vault and format guards", async () => {
  const { host, folder, id } = await fixture();
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 255, 0, 128]);
  await put(folder, "Image.png", bytes);
  await put(folder, "Active.svg", "<svg><script>throw 1</script></svg>");
  await put(folder, "Unsupported.constructor", bytes);
  const query = path => "/api/resource?root=" + encodeURIComponent(id) + "&path=" + encodeURIComponent(path);
  const resource = data(await host.request(query("Image.png")));
  assert.equal(resource.contentType, "image/png");
  assert.deepEqual(Buffer.from(resource.base64, "base64"), Buffer.from(bytes));
  assert.equal((await host.request("/api/resource?root=old-vault&path=Image.png")).status, 409);
  assert.equal((await host.request(query("../Image.png"))).status, 400);
  assert.equal((await host.request(query(".obsidian/workspace.json"))).status, 400);
  const vector = data(await host.request(query("Active.svg")));
  assert.equal(vector.contentType, "image/svg+xml");
  assert.equal(Buffer.from(vector.base64, "base64").toString("utf8"), "<svg><script>throw 1</script></svg>", "Transport preserves raw bytes; the actual renderer sanitizes before creating an image URL");
  assert.equal((await host.request(query("Unsupported.constructor"))).status, 415);
  assert.equal((await host.request(query("Missing.png"))).status, 404);
});

test("browser SVG resources enforce the binary byte limit before and after read", async () => {
  const { host, folder, id } = await fixture();
  const file = await put(folder, "Too large.svg", new Uint8Array(16 * 1024 * 1024 + 1));
  const query = "/api/resource?root=" + encodeURIComponent(id) + "&path=Too%20large.svg";
  assert.equal((await host.request(query)).status, 413);
  file.set('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  const original = file.getFile.bind(file);
  file.getFile = async () => { const result = await original(); return { size: result.size, lastModified: result.lastModified, name: result.name, arrayBuffer: async () => new Uint8Array(16 * 1024 * 1024 + 1).buffer }; };
  assert.equal((await host.request(query)).status, 413, "A growing read is bounded independently of its earlier size");
});

test("browser configuration distinguishes missing files from invalid JSON/null and protects valid layouts", async () => {
  const { host, folder } = await fixture();
  assert.equal(data(await host.request("/api/workspace")), null);
  const stored = await put(folder, ".obsidian/vault-dotnet-workspace.json", "null");
  assert.equal((await host.request("/api/workspace")).status, 422);
  const layout = { version: 1, active: "leaf", main: { id: "root", type: "split", direction: "vertical", children: [{ id: "tabs", type: "tabs", currentTab: 0, children: [{ id: "leaf", type: "leaf", state: { type: "markdown", pinned: true, state: { file: "Note.md", mode: "preview", source: false } } }] }] }, views: { sidebars: { left: "file-explorer" } } };
  layout.main.children[0].dimension = 100;
  layout.main.children[0].stacked = true;
  const root = data(await host.request("/api/vault")).root;
  assert.deepEqual(data(await host.request("/api/workspace/validate?root=" + encodeURIComponent(root), "POST", layout)), layout);
  assert.equal(await (await stored.getFile()).text(), "null");
  assert.equal((await host.request("/api/workspace?root=stale")).status, 409);
  assert.equal((await host.request("/api/workspace?root=stale", "PUT", layout)).status, 409);
  assert.equal((await host.request("/api/workspace/validate?root=stale", "POST", layout)).status, 409);
  assert.equal((await host.request("/api/workspace", "PUT", layout)).status, 204);
  assert.deepEqual(data(await host.request("/api/workspace")), layout);
  const before = stored.bytes.slice();
  for (const change of [l => l.main.stacked = true, l => l.main.children[0].children[0].stacked = true, l => l.main.children[0].stacked = 'true', l => l.main.children[0].stacked = 1, l => l.main.children[0].stacked = null,
    l => l.left = { width: 300, collapsed: false, root: { id: 'side-root', type: 'split', direction: 'horizontal', children: [{ id: 'side-tabs', type: 'tabs', stacked: true, currentTab: 0, children: [{ id: 'side-note', type: 'leaf', state: { type: 'empty', state: {} } }] }] } }]) {
    const invalid = structuredClone(layout); change(invalid); assert.equal((await host.request('/api/workspace/validate?root=' + encodeURIComponent(root), 'POST', invalid)).status, 422); assert.equal((await host.request('/api/workspace', 'PUT', invalid)).status, 422); assert.deepEqual(stored.bytes, before);
  }
  for (const preference of [true, false, undefined]) { const valid = structuredClone(layout); if (preference === undefined) delete valid.main.children[0].stacked; else valid.main.children[0].stacked = preference; assert.deepEqual(data(await host.request('/api/workspace/validate?root=' + encodeURIComponent(root), 'POST', valid)), valid); assert.deepEqual(stored.bytes, before); }
  for (const dimension of [0, -1, 101, "50", NaN]) {
    const invalid = structuredClone(layout); invalid.main.children[0].dimension = dimension;
    assert.equal((await host.request("/api/workspace/validate?root=" + encodeURIComponent(root), "POST", invalid)).status, 422);
    assert.equal((await host.request("/api/workspace", "PUT", invalid)).status, 422);
    assert.deepEqual(stored.bytes, before);
  }
  assert.equal((await host.request("/api/workspace", "PUT", { ...layout, active: "missing" })).status, 422);
  assert.deepEqual(stored.bytes, before);
  const invalidMode = structuredClone(layout);
  invalidMode.main.children[0].children[0].state.state.mode = "invalid";
  assert.equal((await host.request("/api/workspace", "PUT", invalidMode)).status, 422);
  assert.deepEqual(stored.bytes, before);
  for (const source of ["false", 0]) {
    const invalid = structuredClone(layout);
    invalid.main.children[0].children[0].state.state.source = source;
    assert.equal((await host.request("/api/workspace/validate?root=" + encodeURIComponent(root), "POST", invalid)).status, 422);
    assert.equal((await host.request("/api/workspace", "PUT", invalid)).status, 422);
    assert.deepEqual(stored.bytes, before);
  }
  await put(folder, ".obsidian/templates.json", "null");
  assert.equal((await host.request("/api/core")).status, 422);
  await put(folder, ".obsidian/templates.json", "{broken");
  assert.equal((await host.request("/api/core")).status, 422);
});

test("browser recent handles reconnect without reopening a copy and failed selections retain the old vault", async () => {
  const { host, folder, id, store } = await fixture();
  await put(folder, "Keep.md", "Original vault.\n");
  const other = new Folder("Other");
  const otherId = await host.select(other);
  other.permission = "denied";
  assert.equal((await host.request("/api/vault/open", "POST", { path: otherId })).status, 403);
  assert.equal(data(await host.request("/api/vault")).root, id);
  const reloaded = new BrowserVault(definitions, legacyIds, store);
  await reloaded.initialize();
  assert.equal(reloaded.choices(true).recent[0].name, folder.name);
  assert.equal(await reloaded.reconnect(id), id);
  assert.equal(data(await reloaded.request("/api/vault/open", "POST", { path: id })).root, id);
  assert.equal(data(await reloaded.request("/api/file?path=Keep.md")).content, "Original vault.\n");
  folder.permission = "denied";
  assert.equal((await reloaded.request("/api/file?path=Keep.md")).status, 403);
});

test("browser custom panes retain opaque state and sidedock selection across reconnect while rejecting malformed layouts", async () => {
  const { host, folder, id, store } = await fixture();
  const custom = { type: "fixture:panel", pinned: true, state: { label: "Retained", mode: { opaque: true }, future: { nested: [null, true, 3] } } };
  custom.state.optional = undefined;
  const layout = {
    version: 1, active: "side-leaf",
    main: { id: "main-root", type: "split", direction: "vertical", children: [
      { id: "main-tabs", type: "tabs", currentTab: 0, children: [{ id: "main-leaf", type: "leaf", state: custom }] },
    ] },
    right: { width: 310, collapsed: false, root: { id: "side-root", type: "split", direction: "horizontal", children: [
      { id: "side-tabs", type: "tabs", currentTab: 0, children: [{ id: "side-leaf", type: "leaf", state: { ...custom, state: { ...custom.state, file: "Custom.view" } } }] },
    ] } },
  };
  assert.equal((await host.request("/api/workspace", "PUT", layout)).status, 204);
  const stored = await (await folder.getDirectoryHandle(".obsidian")).getFileHandle("vault-dotnet-workspace.json");
  const bytes = stored.bytes.slice();
  const reloaded = new BrowserVault(definitions, legacyIds, store);
  await reloaded.initialize();
  await reloaded.reconnect(id);
  data(await reloaded.request("/api/vault/open", "POST", { path: id }));
  assert.deepEqual(data(await reloaded.request("/api/workspace")), JSON.parse(JSON.stringify(layout)));
  const mutations = [
    value => { value.main.children[0].children[0].state.type = "invalid\u0000view"; },
    value => { value.main.children[0].children[0].state.type = "invalid\u007fview"; },
    value => { value.main.children[0].children[0].state.type = "invalid\u009fview"; },
    value => { value.main.children[0].children[0].state.state = []; },
    value => { value.main.children[0].children[0].state.state.number = Infinity; },
    value => { value.right.root.children[0].children[0].id = "main-leaf"; },
    value => { value.right.root.type = "tabs"; },
    value => { value.active = "missing"; },
    value => { value.main.children[0].children[0].state.pinned = null; },
    value => {
      let nested = value.main.children[0].children[0].state.state;
      for (let index = 0; index < 34; index++) { nested.child = {}; nested = nested.child; }
    },
  ];
  for (const mutate of mutations) {
    const invalid = structuredClone(layout);
    mutate(invalid);
    assert.equal((await reloaded.request("/api/workspace/validate?root=" + encodeURIComponent(id), "POST", invalid)).status, 422);
    assert.equal((await reloaded.request("/api/workspace", "PUT", invalid)).status, 422);
    assert.deepEqual(stored.bytes, bytes);
  }
});

test("browser plugins use their actual data files while desktop-only plugins fail explicitly", async () => {
  const { host, folder } = await fixture();
  for (const [id, desktop] of [["browser-plugin", false], ["desktop-plugin", true]]) {
    await put(folder, `.obsidian/plugins/${id}/manifest.json`, JSON.stringify({ id, name: id, version: "1.0.0", description: "Fixture", isDesktopOnly: desktop }));
    await put(folder, `.obsidian/plugins/${id}/main.js`, "module.exports = class Fixture {};");
  }
  assert.equal(data(await host.request("/api/plugins/browser-plugin/data")), null);
  assert.equal((await host.request("/api/plugins/browser-plugin/data", "PUT", { saved: "Locally" })).status, 204);
  assert.deepEqual(data(await host.request("/api/plugins/browser-plugin/data")), { saved: "Locally" });
  assert.match(data(await host.request("/api/plugins/browser-plugin")).code, /Fixture/);
  assert.equal((await host.request("/api/plugins/desktop-plugin")).status, 501);
});

test("failed browser writes retain existing bytes and remove an uncommitted newly created file", async () => {
  const { host, folder } = await fixture();
  const original = await put(folder, "Existing.md", "Never lose this.\n");
  const document = data(await host.request("/api/file?path=Existing.md"));
  folder.failWrite = true;
  assert.equal((await host.request("/api/file", "PUT", { path: "Existing.md", content: "Rejected", version: document.version })).status, 507);
  assert.equal(new TextDecoder().decode(original.bytes), "Never lose this.\n");
  assert.equal((await host.request("/api/file", "POST", { path: "Failed.md", content: "Rejected" })).status, 507);
  assert.equal(folder.children.has("Failed.md"), false);
});

test("browser installed appearance assets read verified fonts/images and refuse unsafe paths, formats, mismatched bytes, stale roots and oversized files", async () => {
  const { host, folder, id } = await fixture(), path = ".obsidian/themes/Portable/fonts/a.woff2";
  const bytes = Buffer.from("wOF2\0\0\0\0"), file = await put(folder, path, bytes);
  const url = p => "/api/appearance/asset?" + new URLSearchParams({ root: id, path: p });
  const result = data(await host.request(url(path)));
  assert.deepEqual(result, { root: id, path, contentType: "font/woff2", base64: bytes.toString("base64"), version: createHash("sha256").update(bytes).digest("hex"), size: bytes.length });
  for (const invalid of [".obsidian/themes/Portable/a.svg", ".obsidian/themes/Portable/theme.css", ".obsidian/app.json", ".obsidian/themes/Portable/.hidden/a.png", ".obsidian/themes/../a.png", "Outside.png", ".obsidian/plugins/x/a.png"]) {
    assert.equal((await host.request(url(invalid))).status, 400, invalid);
  }
  assert.equal((await host.request("/api/appearance/asset?" + new URLSearchParams({ root: "stale", path }))).status, 409);
  assert.equal((await host.request(url(".obsidian/themes/Portable/missing.png"))).status, 404);
  assert.ok((await host.request(url(path), "PUT", { content: "overwrite" })).status >= 400);
  assert.deepEqual(Buffer.from(file.bytes), bytes);
  file.set(Buffer.from("not a font")); assert.equal((await host.request(url(path))).status, 415);
  file.set(Buffer.alloc(8 * 1024 * 1024 + 1, 32)); assert.equal((await host.request(url(path))).status, 413);
});

test("browser reviewed theme install writes exact BOM bytes, guards the reviewed version, creates folders and refuses imports, stale roots and bad names", async () => {
  const { host, folder, id } = await fixture();
  const css = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("body{--accent:red}\r\n")]), manifest = Buffer.from('{"name":"Fixture","future":1}');
  const sha = bytes => createHash("sha256").update(bytes).digest("hex");
  const body = (over = {}) => ({ root: id, name: "Fixture", cssBase64: css.toString("base64"), manifestBase64: manifest.toString("base64"), expectedVersion: null, ...over });
  const install = b => host.request("/api/appearance/theme", "PUT", b);
  const created = data(await install(body()));
  assert.equal(created.version, sha(css)); assert.equal(created.updated, false);
  const themeFolder = await (await (await folder.getDirectoryHandle(".obsidian")).getDirectoryHandle("themes")).getDirectoryHandle("Fixture");
  assert.deepEqual(Buffer.from((await themeFolder.getFileHandle("theme.css")).bytes), css);
  assert.deepEqual(Buffer.from((await themeFolder.getFileHandle("manifest.json")).bytes), manifest);
  assert.equal((await install(body())).status, 409);
  const newer = Buffer.from("body{--accent:blue}");
  assert.equal(data(await install(body({ cssBase64: newer.toString("base64"), expectedVersion: sha(css), expectedManifestVersion: sha(manifest) }))).updated, true);
  for (const bad of [
    body({ name: "../Escape" }), body({ root: "stale" }),
    body({ cssBase64: Buffer.from("@import url(https://evil.invalid/a.css);").toString("base64"), expectedVersion: sha(newer) }),
    body({ cssBase64: Buffer.from([0xff, 0xfe, 0x00]).toString("base64"), expectedVersion: sha(newer) }),
    body({ manifestBase64: Buffer.from("[]").toString("base64"), expectedVersion: sha(newer) }),
  ]) { assert.ok((await install(bad)).status >= 400); }
  assert.deepEqual(Buffer.from((await themeFolder.getFileHandle("theme.css")).bytes), newer);
  assert.deepEqual(Buffer.from((await themeFolder.getFileHandle("manifest.json")).bytes), manifest);
});

test("browser theme install writes the exact resource bundle, rejects the shared policy cases and rolls back or preserves files on conflict", async () => {
  const { host, folder, id } = await fixture();
  const sha = bytes => createHash("sha256").update(bytes).digest("hex");
  const manifest = Buffer.from('{"name":"Rich","future":1}'), png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]), woff2 = Buffer.from("wOF2-font");
  const css = Buffer.from("@font-face{src:url(fonts/r.woff2)}body{background:url(img/bg.png)}");
  const resource = (path, bytes, expectedVersion = null) => ({ path, base64: bytes.toString("base64"), expectedVersion });
  const body = (over = {}) => ({ root: id, name: "Rich", cssBase64: css.toString("base64"), manifestBase64: manifest.toString("base64"), expectedVersion: null, resources: [resource("img/bg.png", png), resource("fonts/r.woff2", woff2)], ...over });
  const install = b => host.request("/api/appearance/theme", "PUT", b);
  const themes = async () => (await folder.getDirectoryHandle(".obsidian")).getDirectoryHandle("themes");
  for (const bad of [
    body({ resources: [] }), body({ resources: [...body().resources, resource("extra.png", png)] }),
    body({ resources: [resource("img/bg.png", woff2), resource("fonts/r.woff2", woff2)] }),
    body({ cssBase64: Buffer.from("a{background:url(https://evil.invalid/a.png)}").toString("base64"), resources: [] }),
    body({ cssBase64: Buffer.from("@import 'x.css';").toString("base64"), resources: [] }),
    body({ cssBase64: Buffer.from("a{background:url(../x.png)}").toString("base64"), resources: [resource("../x.png", png)] }),
    body({ cssBase64: Buffer.from("a{background:url(x.svg)}").toString("base64"), resources: [resource("x.svg", png)] }),
  ]) { assert.ok((await install(bad)).status >= 400); }
  await assert.rejects(folder.getDirectoryHandle(".obsidian"), "a rejected install must not create any folders");
  const created = data(await install(body()));
  assert.equal(created.version, sha(css)); assert.equal(created.resources, 2);
  const themeFolder = await (await themes()).getDirectoryHandle("Rich");
  assert.deepEqual(Buffer.from((await (await themeFolder.getDirectoryHandle("img")).getFileHandle("bg.png")).bytes), png);
  assert.deepEqual(Buffer.from((await (await themeFolder.getDirectoryHandle("fonts")).getFileHandle("r.woff2")).bytes), woff2);
  const newPng = Buffer.concat([png, Buffer.from([7])]);
  assert.equal((await install(body({ expectedVersion: sha(css), resources: [resource("img/bg.png", newPng, "0".repeat(64)), resource("fonts/r.woff2", woff2, sha(woff2))] }))).status, 409);
  assert.deepEqual(Buffer.from((await (await themeFolder.getDirectoryHandle("img")).getFileHandle("bg.png")).bytes), png);
  const updated = data(await install(body({ expectedVersion: sha(css), expectedManifestVersion: sha(manifest), resources: [resource("img/bg.png", newPng, sha(png)), resource("fonts/r.woff2", woff2, sha(woff2))] })));
  assert.equal(updated.resources, 1);
  assert.deepEqual(Buffer.from((await (await themeFolder.getDirectoryHandle("img")).getFileHandle("bg.png")).bytes), newPng);
});

test("browser theme install refuses an externally edited manifest with matching CSS and reports a late failure after earlier writes truthfully", async () => {
  const { host, folder, id } = await fixture();
  const sha = bytes => createHash("sha256").update(bytes).digest("hex");
  const css = Buffer.from("body{color:red}"), manifest = Buffer.from('{"name":"Edit","future":1}'), edited = Buffer.from('{"name":"Edit","mine":true}');
  const body = (over = {}) => ({ root: id, name: "Edit", cssBase64: css.toString("base64"), manifestBase64: manifest.toString("base64"), expectedVersion: null, expectedManifestVersion: null, ...over });
  const install = b => host.request("/api/appearance/theme", "PUT", b);
  data(await install(body()));
  const themeFolder = await (await (await folder.getDirectoryHandle(".obsidian")).getDirectoryHandle("themes")).getDirectoryHandle("Edit");
  const manifestHandle = await themeFolder.getFileHandle("manifest.json"), cssHandle = await themeFolder.getFileHandle("theme.css");
  manifestHandle.set(edited);
  const refused = await install(body({ cssBase64: Buffer.from("body{color:blue}").toString("base64"), expectedVersion: sha(css), expectedManifestVersion: sha(manifest) }));
  assert.equal(refused.status, 409);
  assert.deepEqual(Buffer.from(cssHandle.bytes), css); assert.deepEqual(Buffer.from(manifestHandle.bytes), edited);
  const original = manifestHandle.createWritable.bind(manifestHandle);
  manifestHandle.createWritable = async () => { throw new Error("disk full"); };
  const failed = await install(body({ cssBase64: Buffer.from("body{color:green}").toString("base64"), expectedVersion: sha(css), expectedManifestVersion: sha(edited) }));
  manifestHandle.createWritable = original;
  const text = JSON.stringify(failed.body ?? await failed.text?.() ?? failed);
  assert.ok(failed.status >= 400, text); assert.match(text, /disk full/); assert.doesNotMatch(text, /changes nothing/i);
  assert.deepEqual(Buffer.from(cssHandle.bytes), css, "the earlier CSS write is rolled back");
  assert.deepEqual(Buffer.from(manifestHandle.bytes), edited);
});
