import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { root, startHost } from "./host.mjs";

// Real Vault + FileManager + BrowserVault over in-memory directory handles; workspace/metadata are recording stand-ins.
let directory, BrowserVault, Vault, FileManager, TFolder, configureBrowserHost, parseMarkdown, linkDestination, definitions;
let current = null, planSelectedNoteMoves, moveSelectedNotes, planSelectedNoteRenames, renameSelectedNotes, reviewSelectedNoteTrash, trashSelectedNotes, FileRemovalOperation, captureFileMove, FileRenameOperation, FileCopyOperation;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "client-folder-tests-"));
  const entry = join(directory, "client.mjs");
  await build({
    stdin: { contents: 'export { BrowserVault } from "./client/browser-vault"; export { Vault, TFolder } from "./client/vault"; export { FileManager } from "./client/file-manager"; export { configureBrowserHost } from "./client/contracts"; export { parseMarkdown } from "./client/markdown"; export { linkDestination } from "./client/links"; export { planSelectedNoteMoves, moveSelectedNotes } from "./client/explorer-move"; export { planSelectedNoteRenames, renameSelectedNotes } from "./client/explorer-rename"; export { reviewSelectedNoteTrash, trashSelectedNotes } from "./client/explorer-trash"; export { FileRemovalOperation } from "./client/file-removal"; export { FileRenameOperation } from "./client/file-rename"; export { FileCopyOperation } from "./client/file-copy"; export { captureFileMove } from "./client/file-move";', resolveDir: root, loader: "ts" },
    outfile: entry, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent",
  });
  ({ BrowserVault, Vault, FileManager, TFolder, configureBrowserHost, parseMarkdown, linkDestination } = await import(pathToFileURL(entry).href));
  ({ planSelectedNoteMoves, moveSelectedNotes } = await import(pathToFileURL(entry).href));
  ({ planSelectedNoteRenames, renameSelectedNotes } = await import(pathToFileURL(entry).href));
  ({ reviewSelectedNoteTrash, trashSelectedNotes } = await import(pathToFileURL(entry).href));
  ({ FileRemovalOperation, captureFileMove, FileRenameOperation, FileCopyOperation } = await import(pathToFileURL(entry).href));
  configureBrowserHost({ request: (...args) => current.request(...args), chooseDirectory: async () => null, getVaultChoices: () => ({}) });
  const host = await startHost();
  try { definitions = (await (await host.request("/api/core")).json()).plugins.map(plugin => ({ ...plugin, defaultOn: plugin.configuredEnabled })); }
  finally { await host.stop(); }
});
after(async () => { if (directory) { await rm(directory, { recursive: true }); } });

class Folder {
  kind = "directory";
  children = new Map();
  constructor(name, owner) { this.name = name; this.root = owner ?? this; }
  async isSameEntry(other) { return this === other; }
  async queryPermission() { return "granted"; }
  async requestPermission() { return "granted"; }
  async *entries() { yield* this.children; }
  async getDirectoryHandle(name, options = {}) { return this.child(name, "directory", options.create); }
  async getFileHandle(name, options = {}) { return this.child(name, "file", options.create); }
  child(name, kind, create) {
    let child = this.children.get(name);
    if (!child && create) { child = kind === "directory" ? new Folder(name, this.root) : new DiskFile(name, this.root); this.children.set(name, child); }
    if (!child) { throw new DOMException("Not found: " + name, "NotFoundError"); }
    if (child.kind !== kind) { throw new DOMException("Wrong entry kind", "TypeMismatchError"); }
    return child;
  }
  async removeEntry(name, options = {}) {
    const child = this.children.get(name);
    if (!child) { throw new DOMException("Not found: " + name, "NotFoundError"); }
    if (child.kind === "directory" && child.children.size && !options.recursive) { throw new DOMException("Directory is not empty: " + name, "InvalidModificationError"); }
    if (this.failRemove === name) { throw new DOMException("Fixture removal denied", "NoModificationAllowedError"); }
    this.children.delete(name);
  }
}
class DiskFile {
  kind = "file";
  bytes = new Uint8Array();
  modified = 1;
  constructor(name, owner) { this.name = name; this.root = owner; }
  async isSameEntry(other) { return this === other; }
  set(value) { this.bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value); this.modified++; }
  async getFile() { return new File([this.bytes], this.name, { lastModified: this.modified }); }
  async createWritable() {
    let bytes;
    return { write: async value => { bytes = new Uint8Array(value); }, close: async () => { this.set(bytes); }, abort: async () => {} };
  }
}
async function put(folder, path, content) {
  const parts = path.split("/");
  for (const part of parts.slice(0, -1)) { folder = await folder.getDirectoryHandle(part, { create: true }); }
  const file = await folder.getFileHandle(parts.at(-1), { create: true });
  file.set(content);
  return file;
}
function lookup(folder, path) {
  for (const part of path.split("/")) { folder = folder?.children.get(part); }
  return folder ?? null;
}
function dump(folder, prefix = "") {
  const result = {};
  for (const [name, child] of folder.children) {
    if (name.startsWith(".")) { continue; }
    if (child.kind === "directory") { result[prefix + name + "/"] = ""; Object.assign(result, dump(child, prefix + name + "/")); }
    else { result[prefix + name] = Buffer.from(child.bytes).toString("latin1"); }
  }
  return result;
}
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

test("shared Vault and adapter copy APIs preserve stored bytes and emit new-entry events without saving drafts", async () => {
  const f = await fixture({ "Source.md": "\ufeffStored source\r\n", "Data.bin": Buffer.from([0,255,1,13,10]), "Folder/a.md": "nested\r\n" });
  await (await f.folder.getDirectoryHandle("Folder")).getDirectoryHandle("Empty", { create: true }); await f.vault.refresh();
  const source = f.vault.getFileByPath("Source.md"), draft = { dirty: true, text: "Unwritten source draft", save: () => assert.fail("A copied source draft was saved") };
  f.workspace.sessions.set(source.path, draft); f.workspace.hasUnsavedChanges = true;
  const copied = await f.vault.copy(source, "Source 1.md");
  assert.notEqual(copied, source); assert.equal(f.vault.getFileByPath(source.path), source); assert.equal(f.vault.getFileByPath(copied.path), copied);
  assert.deepEqual(Buffer.from(lookup(f.folder,"Source 1.md").bytes), Buffer.from("\ufeffStored source\r\n"));
  assert.equal(f.workspace.sessions.get(source.path), draft); assert.equal(draft.dirty,true); assert.equal(f.log.saved,0);
  await f.vault.adapter.copy("Data.bin","Data 1.bin"); assert.deepEqual(Buffer.from(lookup(f.folder,"Data 1.bin").bytes),Buffer.from([0,255,1,13,10]));
  const folder = await f.vault.copy(f.vault.getFolderByPath("Folder"),"Folder 1"); assert.ok(folder instanceof TFolder); assert.equal(lookup(f.folder,"Folder 1/Empty").kind,"directory");
  assert.equal(f.vault.getAvailablePath("Folder"),"Folder 2"); assert.equal(f.vault.getAvailablePath("Source","md"),"Source 2.md");
  for(const path of ["Source 1.md","Data 1.bin","Folder 1","Folder 1/Empty","Folder 1/a.md"])assert.equal(f.log.events.filter(([kind,name])=>kind==="create"&&name===path).length,1,path);
  await f.vault.adapter.copy("Folder","Adapter Folder");assert.deepEqual(lookup(f.folder,"Adapter Folder/a.md").bytes,lookup(f.folder,"Folder/a.md").bytes);assert.equal(lookup(f.folder,"Adapter Folder/Empty").kind,"directory");assert.equal(f.log.saved,0);await assert.rejects(f.vault.copy(f.vault.getRoot(),"Rejected"),/non-root/);
  f.vault.readOnly=true;await assert.rejects(f.vault.copy(source,"Rejected.md"),/read-only/);assert.equal(lookup(f.folder,"Rejected.md"),null);
});

test("copy receipts precede failing create hooks and retain acknowledged file and folder bytes",async()=>{
  for(const folder of [false,true]){
    const f=await fixture({"Source.md":"\ufeffStored source\r\n","Folder/a.md":"\ufeffNested\r\n","Folder/Raw.bin":Buffer.from([0,255,1,13,10])});
    const source=folder?f.vault.getFolderByPath("Folder"):f.vault.getFileByPath("Source.md"),path=folder?"Folder 1":"Source 1.md",order=[];let receipt;
    f.vault.on("create",file=>{order.push("create:"+file.path);assert.equal(receipt,f.vault.getAbstractFileByPath(path));throw Error("Fixture create consumer refused after receipt")});
    await assert.rejects(f.vault.copy(source,path,copied=>{order.push("ack:"+copied.path);receipt=copied;assert.notEqual(copied,source);assert.equal(f.vault.getAbstractFileByPath(path),copied)}),/copy was created.*No automatic removal/);
    assert.deepEqual(order,["ack:"+path,"create:"+path]);assert.equal(f.vault.getAbstractFileByPath(path),receipt);assert.equal(f.log.saved,0);
    if(folder){assert.deepEqual(Buffer.from(lookup(f.folder,"Folder 1/a.md").bytes),Buffer.from("\ufeffNested\r\n"));assert.deepEqual(Buffer.from(lookup(f.folder,"Folder 1/Raw.bin").bytes),Buffer.from([0,255,1,13,10]))}
    else assert.deepEqual(Buffer.from(lookup(f.folder,path).bytes),Buffer.from("\ufeffStored source\r\n"));
    f.vault.readOnly=true;await assert.rejects(f.vault.copy(source,folder?"Rejected":"Rejected.md",()=>assert.fail("A refused read-only copy was acknowledged")),/read-only/);
  }
});

test("copy acknowledgements from a subsequently replaced selected vault retain their bytes without returning a new owner",async()=>{
  const f=await fixture({"Source.md":"stored\r\n"}),source=f.vault.getFileByPath("Source.md");
  f.vault.onFilesChanged=async()=>f.vault.setSnapshot({root:"later-vault",name:"Later",files:[],folders:[],plugins:[]});
  await assert.rejects(f.vault.copy(source,"Retained.md"),/copy was created.*No automatic removal was attempted/);
  assert.equal(f.vault.rootPath,"later-vault");assert.equal(f.vault.getFileByPath("Retained.md"),null);assert.equal(Buffer.from(lookup(f.folder,"Retained.md").bytes).toString(),"stored\r\n");
});

test("reentrant copy create callbacks cannot emit descendants belonging to a later vault",async()=>{
  const f=await fixture({"Folder/a.md":"original\r\n","Folder/Nested/b.md":"nested\n"}),source=f.vault.getFolderByPath("Folder");
  let refreshed=0;f.vault.onFilesChanged=async()=>{refreshed++};
  f.vault.on("create",file=>{if(file.path==="Folder 1")f.vault.setSnapshot({root:"foreign-vault",name:"Foreign",folders:["Folder 1","Folder 1/Nested"],files:[{path:"Folder 1/a.md",name:"a.md",basename:"a",extension:"md",stat:{size:7,ctime:1,mtime:1}}],plugins:[]})});
  await assert.rejects(f.vault.copy(source,"Folder 1"),/copy was created.*No automatic removal was attempted/);
  assert.equal(f.vault.rootPath,"foreign-vault");assert.equal(refreshed,0);assert.deepEqual(f.log.events.filter(([kind])=>kind==="create").map(([,path])=>path),["Folder 1"]);
  assert.equal(Buffer.from(lookup(f.folder,"Folder 1/a.md").bytes).toString(),"original\r\n");assert.equal(Buffer.from(lookup(f.folder,"Folder 1/Nested/b.md").bytes).toString(),"nested\n");
  assert.equal(f.vault.getFileByPath("Folder 1/a.md").stat.size,7);
});

test("reentrant snapshot callbacks cannot announce a copied entry in a replaced vault",async()=>{
  const f=await fixture({"Source.md":"stored\n"}),source=f.vault.getFileByPath("Source.md");let switched=false;
  f.vault.on("snapshot-changed",()=>{if(!switched&&f.vault.getFileByPath("Source 1.md")){switched=true;f.vault.setSnapshot({root:"foreign-vault",name:"Foreign",folders:[],files:[],plugins:[]})}});
  await assert.rejects(f.vault.copy(source,"Source 1.md"),/copy was created.*No automatic removal was attempted/);
  assert.equal(f.vault.rootPath,"foreign-vault");assert.deepEqual(f.log.events.filter(([kind])=>kind==="create"),[]);assert.equal(Buffer.from(lookup(f.folder,"Source 1.md").bytes).toString(),"stored\n");
});

test("the scoped rename of a created copy preserves independent dirty sessions and stored notes",async()=>{
  for(const folder of [false,true]){
    const f=await fixture({"Source.md":"source\r\n","Folder/a.md":"nested\n","Peer.md":"stored peer\n"}),draft={dirty:true,text:"unwritten peer draft"};
    f.workspace.sessions.set("Peer.md",draft);f.workspace.hasUnsavedChanges=true;
    const copied=await f.vault.copy(folder?f.vault.getFolderByPath("Folder"):f.vault.getFileByPath("Source.md"),folder?"Folder 1":"Source 1.md");
    await f.app.fileManager.renameFileWithDecision(copied,folder?"Renamed folder":"Renamed.md",false,undefined,undefined,true);
    assert.equal(f.workspace.sessions.get("Peer.md"),draft);assert.equal(draft.dirty,true);assert.equal(draft.text,"unwritten peer draft");assert.equal(f.log.saved,0);
    assert.equal(Buffer.from(lookup(f.folder,"Peer.md").bytes).toString(),"stored peer\n");assert.equal(Buffer.from(lookup(f.folder,"Source.md").bytes).toString(),"source\r\n");
    assert.ok(lookup(f.folder,folder?"Renamed folder/a.md":"Renamed.md"));assert.equal(lookup(f.folder,folder?"Folder 1":"Source 1.md"),null);
  }
});

test("created-copy rename refuses affected dirty references until link updates are explicitly turned off",async()=>{
  const f=await fixture({"Source.md":"source\n","Peer.md":"See [[Source 1]]\n"}),copied=await f.vault.copy(f.vault.getFileByPath("Source.md"),"Source 1.md"),draft={dirty:true,text:"See [[Source 1]]\nUnwritten draft"};
  f.workspace.sessions.set("Peer.md",draft);f.workspace.hasUnsavedChanges=true;
  await assert.rejects(f.app.fileManager.renameFileWithDecision(copied,"Renamed.md",true,undefined,undefined,true),/would affect unsaved drafts.*Peer.md/);
  assert.ok(lookup(f.folder,"Source 1.md"));assert.equal(lookup(f.folder,"Renamed.md"),null);assert.equal(f.log.saved,0);assert.equal(draft.dirty,true);
  assert.equal(Buffer.from(lookup(f.folder,"Peer.md").bytes).toString(),"See [[Source 1]]\n");
  await f.app.fileManager.renameFileWithDecision(copied,"Renamed.md",false,undefined,undefined,true);assert.ok(lookup(f.folder,"Renamed.md"));assert.equal(draft.dirty,true);assert.equal(f.log.saved,0);
});

async function fixture(files, options = {}) {
  const folder = new Folder("Client folder fixture");
  for (const [path, content] of Object.entries(files)) { await put(folder, path, content); }
  const records = new Map();
  const host = new BrowserVault(definitions, ["file-explorer"], { list: async () => [...records.values()], put: async record => { records.set(record.id, record); } });
  await host.initialize();
  const id = await host.select(folder);
  assert.equal((await host.request("/api/vault/open", "POST", { path: id })).status, 200);
  current = host;
  const log = { renames: [], trashStages: [], prepares: [], rollbacks: [], commits: [], mutations: [], events: [], saved: 0 };
  const app = { changingVault: false, core: { busy: false, isEnabled: id => id === "file-explorer" } };
  // An empty application settings boundary lets the real Vault supply its normal defaults.
  const vault = new Vault(async () => {}, { adapterOperation: request => app.fileManager.adapterOperation(request), renameFile: (file, path) => app.fileManager.renameFile(file, path, true), trashFile: (file, system) => app.fileManager.trashFile(file, system), deleteFile: file => app.fileManager.deleteFile(file), createFolder: path => app.fileManager.createFolder(path) }, () => undefined);
  app.vault = vault;
  vault.setSnapshot((await host.request("/api/vault")).value);
  for (const name of ["rename", "delete", "modify", "create"]) { vault.on(name, (file, old) => log.events.push([name, file.path, old])); }
  let documents = [];
  const metadataCache = {
    async refresh() {
      await vault.refresh();
      documents = [];
      for (const file of vault.getMarkdownFiles()) {
        const document = await vault.readDocument(file.path);
        documents.push({ document, text: document.content, cache: parseMarkdown(document.content) });
      }
    },
    getDocuments: () => documents, getDocument: path => documents.find(entry => entry.document.file.path === path), getIssues: () => [],
    pause: async () => {}, resume: () => {}, acceptFileMutation: (file, old, entry) => log.mutations.push([file.path, old, entry?.path ?? null]),
  };
  let activeFileMutation=null;
  const workspace = {
    unsaved: false, stageFailure: null, dirtyAfterStage: false,
    withFileMutation: async action => {const previous=activeFileMutation;activeFileMutation={};try{return await action(activeFileMutation)}finally{activeFileMutation=previous}}, ownsFileMutation: value=>value===activeFileMutation&&value!==null, hasUnsavedChanges: false, isChangingFiles: false, isChangingLayout: false,
    leaves: () => [], sessions: new Map(), track: () => {}, trigger: () => {}, getActiveFile: () => null,
    acceptFileRename: (file, old, entry) => log.renames.push([file, old, entry.path]),
    acceptExternalDocuments: () => {},
    stageFileTrash: async file => {
      if (workspace.stageFailure === file.path) { throw new Error("View for " + file.path + " refused to close."); }
      log.trashStages.push(file.path);
      if (workspace.dirtyAfterStage) { workspace.hasUnsavedChanges = true; }
      return { commit: () => log.commits.push(file.path), rollback: async () => { log.rollbacks.push(file.path); } };
    },
    // View preparation is a recording boundary here; the real Workspace method and renderer owners are checked separately.
    prepareFileRemoval:async file=>{if(workspace.stageFailure===file.path)throw Error("View refused removal preparation");log.prepares.push(file.path);workspace.afterPrepare?.(file);return{current:()=>!workspace.retirePrepared,commit:()=>log.commits.push(file.path),rollback:()=>log.rollbacks.push(file.path)}},
  };
  Object.assign(app, { metadataCache, workspace, notifyEditor: async () => {}, saveAll: async () => { log.saved++; }, metadataTypeManager: { accept: () => {} } });
  app.fileManager = new FileManager(app);
  await metadataCache.refresh();
  return { app, vault, folder, workspace, log, host, metadataCache };
}

// Every link in every note must resolve to the same (possibly moved) file after the operation.
function resolutions(texts, tree, moves = new Map()) {
  const listing = Object.keys(tree).filter(path => !path.endsWith("/")).map(path => ({ path }));
  const result = {};
  for (const [path, text] of Object.entries(texts)) {
    const cache = parseMarkdown(text);
    result[moves.get(path) ?? path] = [...cache.links, ...cache.embeds].map(link => {
      const destination = linkDestination(listing, link, path);
      return destination ? `${link.link.includes("#") ? link.link.slice(link.link.indexOf("#")) : ""}->${destination.file.path}` : "unresolved";
    });
  }
  return result;
}

const selectedFiles = { "From/α.md": "\ufeff# α\r\n\r\n[peer](β.md)\r\n", "From/β.md": "# β\n", "Dest/kept.md": "keep\n", "Outside.md": "[[From/α]] [[From/β]]\n" };

test("reviewed renames reject parser-unsafe destination names before any real save, rename or link rewrite", async () => {
  const original = "\ufeff[[In/Old#Target|label]]\r\n[ref](./In/Old.md#Target)\r\n";
  const context = await fixture({ "In/Old.md": "\ufeff# Target\r\n", "Outside.md": original }), before = dump(context.folder), saved = context.log.saved;
  for (const replace of ["New]name", "New`code`name", " New", "New ", "New(name", "New)name"]) {
    assert.throws(() => planSelectedNoteRenames(context.vault.rootPath, [context.vault.getFileByPath("In/Old.md")], { find: "Old", replace, prefix: "", suffix: "" }, context.vault.getAllLoadedFiles().map(file => file.path)), /unsupported link name/);
    assert.deepEqual(dump(context.folder), before); assert.equal(context.log.saved, saved);
  }
});

test("reviewed real renames preserve reparsed wiki, embed and Markdown destinations for supported punctuation", async () => {
  for (const replace of ["New[name", "New [[name", "New # ^ % $ λ 😀", "New(name)", "New((name))"]) {
    const original = "\ufeff[[In/Old#Target λ|label]]\r\n![[In/Old]]\r\n[ref](./In/Old.md#Target%20%CE%BB)\r\n";
    const context = await fixture({ "In/Old.md": "\ufeff# Target λ\r\n", "Outside.md": original });
    const plan = planSelectedNoteRenames(context.vault.rootPath, [context.vault.getFileByPath("In/Old.md")], { find: "Old", replace, prefix: "", suffix: "" }, context.vault.getAllLoadedFiles().map(file => file.path));
    const result = await renameSelectedNotes(context.app, plan, true, () => true); assert.equal(result.error, null, replace);
    const rewritten = await context.vault.readDocument("Outside.md"), cache = parseMarkdown(rewritten.content), references = [...cache.links, ...cache.embeds];
    assert.equal(references.length, 3, replace); assert.equal(rewritten.hasBom, true); assert.ok(!/(?<!\r)\n/.test(rewritten.content));
    assert.ok(rewritten.content.includes("|label]]"));
    for (const reference of references) { assert.equal(linkDestination(context.vault.getFiles(), reference, "Outside.md")?.file.path, "In/" + replace + ".md", reference.original); }
    assert.equal(lookup(context.folder, "In/Old.md"), null); assert.equal(Buffer.from(lookup(context.folder, "In/" + replace + ".md").bytes).toString("utf8"), "\ufeff# Target λ\r\n");
  }
});

const trashReview = context => reviewSelectedNoteTrash(context.app, ["From/α.md", "From/β.md"].map(path => context.vault.getFileByPath(path)), () => true);

test("vault-trash review reads exact versions without SaveAll or physical mutations and rejects unsupported selections", async () => {
  const context = await fixture({ ...selectedFiles, "image.png": "asset" }), before = dump(context.folder), saved = context.log.saved;
  const plan = await trashReview(context);
  assert.equal(context.log.saved, saved); assert.deepEqual(dump(context.folder), before); assert.equal(lookup(context.folder, ".trash"), null);
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.items) && plan.items.every(Object.isFrozen));
  for (const item of plan.items) assert.equal(item.version, (await context.vault.getFileInfo(item.file)).version);
  for (const files of [[], Array(21).fill(context.vault.getFileByPath("From/α.md")), [context.vault.getFileByPath("image.png")], [context.vault.getFileByPath("From/α.md"), context.vault.getFileByPath("From/α.md")]]) {
    await assert.rejects(reviewSelectedNoteTrash(context.app, files, () => true), /1–20|unsupported|duplicate/);
  }
  assert.deepEqual(dump(context.folder), before);
});

test("vault-trash review refuses dirty/saving/reloading selections, stale visible versions and lost owners", async () => {
  for (const state of [{ dirty: true }, { isSaving: true }, { isReloading: true }, { document: { version: "old" } }]) {
    const context = await fixture(selectedFiles), before = dump(context.folder);
    context.workspace.sessions.set("From/α.md", state);
    await assert.rejects(trashReview(context), /Save|changed on disk/); assert.deepEqual(dump(context.folder), before);
  }
  const context = await fixture(selectedFiles);
  await assert.rejects(reviewSelectedNoteTrash(context.app, [context.vault.getFileByPath("From/α.md")], () => false), /pane|operation/);
  Object.defineProperty(context.vault, "readOnly", { value: true }); await assert.rejects(trashReview(context), /pane|operation/);
});

test("reviewed vault trash stages and closes each normal file owner and preserves exact bytes, references and attachments", async () => {
  const context = await fixture({ ...selectedFiles, "image.png": new Uint8Array([0, 255, 13, 10]) }), before = dump(context.folder);
  const plan = await trashReview(context), result = await trashSelectedNotes(context.app, plan, () => true);
  assert.equal(result.error, null); assert.equal(result.trashed.length, 2); assert.equal(result.remaining.length, 0);
  for (const item of plan.items) {
    assert.equal(lookup(context.folder, item.path), null); assert.equal(context.vault.getFileByPath(item.path), null);
    const hidden = lookup(context.folder, ".trash/" + item.file.name); assert.ok(hidden); assert.equal(Buffer.from(hidden.bytes).toString("latin1"), before[item.path]);
  }
  assert.equal(dump(context.folder)["Outside.md"], before["Outside.md"]); assert.equal(dump(context.folder)["image.png"], before["image.png"]);
  assert.deepEqual(context.log.trashStages, ["From/α.md", "From/β.md"]); assert.deepEqual(context.log.commits, context.log.trashStages); assert.deepEqual(context.log.rollbacks, []);
  assert.equal(context.log.events.filter(([type]) => type === "delete").length, 2);
});

test("observed or unobserved physical changes after trash review are never removed", async () => {
  for (const observed of [false, true]) {
    const context = await fixture(selectedFiles), plan = await trashReview(context), newer = "\ufeff# External replacement λ 😀\r\n";
    await put(context.folder, "From/α.md", newer); if (observed) await context.metadataCache.refresh();
    const result = await trashSelectedNotes(context.app, plan, () => true);
    assert.equal(result.trashed.length, 0); assert.match(result.error, /reviewed note changed/i); assert.equal(Buffer.from(lookup(context.folder, "From/α.md").bytes).toString("utf8"), newer);
    assert.equal(lookup(context.folder, ".trash"), null); assert.deepEqual(context.log.trashStages, []);
  }
});

test("reviewed trash rechecks ownership after SaveAll and after staged views close, restoring staged owners on refusal", async () => {
  for (const phase of ["save", "stage", "dirty-stage"]) {
    const context = await fixture(selectedFiles), plan = await trashReview(context), before = dump(context.folder); let currentOwner = true;
    if (phase === "save") context.app.saveAll = async () => { currentOwner = false; };
    else { const stage = context.workspace.stageFileTrash; context.workspace.stageFileTrash = async file => { const result = await stage(file); if (phase === "stage") currentOwner = false; else context.workspace.hasUnsavedChanges = true; return result; }; }
    const result = await trashSelectedNotes(context.app, plan, () => currentOwner);
    assert.equal(result.trashed.length, 0); assert.ok(result.error); assert.deepEqual(dump(context.folder), before); assert.equal(lookup(context.folder, ".trash"), null);
    assert.deepEqual(context.log.rollbacks, phase === "save" ? [] : ["From/α.md"]); assert.deepEqual(context.log.commits, []);
  }
});

test("reviewed trash's optimistic backend version refuses a physical replacement after staging", async () => {
  const context = await fixture(selectedFiles), plan = await trashReview(context), stage = context.workspace.stageFileTrash;
  const newer = "External after stage Ω\r\n";
  context.workspace.stageFileTrash = async file => { const result = await stage(file); await put(context.folder, file.path, newer); return result; };
  const result = await trashSelectedNotes(context.app, plan, () => true);
  assert.equal(result.trashed.length, 0); assert.ok(result.error); assert.equal(Buffer.from(lookup(context.folder, "From/α.md").bytes).toString("utf8"), newer);
  assert.deepEqual(context.log.rollbacks, ["From/α.md"]); assert.equal(lookup(context.folder, ".trash"), null);
});

test("reviewed trash stops on a later close refusal and retains earlier exact vault-trash copies", async () => {
  const context = await fixture(selectedFiles), plan = await trashReview(context); context.workspace.stageFailure = "From/β.md";
  const result = await trashSelectedNotes(context.app, plan, () => true);
  assert.equal(result.trashed.length, 1); assert.equal(result.remaining[0].path, "From/β.md"); assert.match(result.error, /refused to close/);
  assert.equal(lookup(context.folder, "From/α.md"), null); assert.ok(lookup(context.folder, ".trash/α.md")); assert.ok(lookup(context.folder, "From/β.md"));
  assert.deepEqual(context.log.commits, ["From/α.md"]);
});

test("a cleanup error after trash acknowledgement reports the removed note and never trashes a newer replacement", async () => {
  const context = await fixture(selectedFiles), plan = await trashReview(context);
  context.app.notifyEditor = async () => { throw new Error("Post-trash cleanup failed"); };
  const result = await trashSelectedNotes(context.app, plan, () => true);
  assert.equal(result.trashed.length, 1); assert.equal(result.remaining.length, 1); assert.match(result.error, /Post-trash cleanup failed/);
  assert.ok(lookup(context.folder, ".trash/α.md")); assert.ok(lookup(context.folder, "From/β.md"));
  await put(context.folder, "From/α.md", "A newer file"); await context.metadataCache.refresh();
  const repeated = await trashSelectedNotes(context.app, plan, () => true); assert.equal(repeated.trashed.length, 0); assert.match(repeated.error, /selection|pane/);
  assert.equal(Buffer.from(lookup(context.folder, "From/α.md").bytes).toString("utf8"), "A newer file");
});

test("a reviewed note removed externally before the trash request is never counted as acknowledged vault trash", async () => {
  const context = await fixture(selectedFiles), plan = await trashReview(context);
  context.app.saveAll = async () => { await lookup(context.folder, "From").removeEntry("α.md"); };
  const result = await trashSelectedNotes(context.app, plan, () => true);
  assert.equal(result.trashed.length, 0); assert.equal(result.remaining.length, 2); assert.ok(result.error);
  assert.equal(lookup(context.folder, ".trash"), null); assert.deepEqual(context.log.commits, []); assert.ok(lookup(context.folder, "From/β.md"));
});

test("lost vault-trash acknowledgements retain their explicit unknown outcome without inferring a trash receipt from absence", async () => {
  const context = await fixture(selectedFiles), plan = await trashReview(context), original = context.vault.trashFile.bind(context.vault);
  context.vault.trashFile = async (...args) => { await original(...args); throw new Error("Transport reply lost after removal"); };
  const result = await trashSelectedNotes(context.app, plan, () => true);
  assert.equal(result.trashed.length, 0); assert.equal(result.remaining.length, 2); assert.match(result.error, /could not be confirmed/);
  assert.ok(lookup(context.folder, ".trash/α.md")); assert.equal(lookup(context.folder, "From/α.md"), null); assert.ok(lookup(context.folder, "From/β.md"));
});

function selectedPlan(vault, paths = ["From/α.md", "From/β.md"], destination = "Dest") {
  return planSelectedNoteMoves(vault.rootPath, paths.map(path => vault.getFileByPath(path)), destination ? vault.getFolderByPath(destination) : vault.getRoot(), vault.getAllLoadedFiles().map(file => file.path));
}

test("selected-note destinations are immutable, bounded, exact and case-insensitively collision checked", async () => {
  const { vault } = await fixture({ ...selectedFiles, "Else/α.md": "duplicate", "Dest/Α.MD": "occupied", "image.png": new Uint8Array([1, 2]) });
  assert.throws(() => selectedPlan(vault), /occupied/);
  assert.throws(() => selectedPlan(vault, ["From/α.md", "Else/α.md"], ""), /duplicated/);
  assert.throws(() => selectedPlan(vault, ["image.png"]), /unsupported/);
  assert.throws(() => selectedPlan(vault, ["From/β.md", "From/β.md"]), /duplicate/);
  assert.throws(() => selectedPlan(vault, ["Dest/kept.md"]), /already/);
  for (const files of [[], Array(21).fill(vault.getFileByPath("From/β.md"))]) {
    assert.throws(() => planSelectedNoteMoves(vault.rootPath, files, vault.getRoot(), []), /1–20/);
  }
  const plan = selectedPlan(vault, ["From/β.md"]);
  assert.deepEqual(plan.items.map(({ from, to }) => [from, to]), [["From/β.md", "Dest/β.md"]]);
  assert.ok(Object.isFrozen(plan) && Object.isFrozen(plan.items) && Object.isFrozen(plan.items[0]));
});

test("selected-note moves use normal real versioned renames and preserve BOM/CRLF while rewriting links", async () => {
  const canvas = JSON.stringify({ nodes: [{ id: "ref", type: "file", file: "From/α.md", x: 0, y: 0, width: 20, height: 20 }], edges: [] });
  const { app, vault, folder, log } = await fixture({ ...selectedFiles, "links.canvas": canvas });
  const before = dump(folder), plan = selectedPlan(vault);
  const result = await moveSelectedNotes(app, plan, true, () => true);
  assert.equal(result.error, null); assert.equal(result.moved.length, 2); assert.equal(result.remaining.length, 0);
  const after = dump(folder);
  assert.equal(Buffer.from(after["Dest/α.md"], "latin1").toString("utf8"), "\ufeff# α\r\n\r\n[peer](./%CE%B2.md)\r\n");
  assert.equal(after["Dest/β.md"], before["From/β.md"]);
  assert.equal(after["From/α.md"], undefined); assert.equal(after["From/β.md"], undefined);
  assert.match((await vault.readDocument("Outside.md")).content, /\[\[Dest\/α\]\] \[\[Dest\/β\]\]/);
  assert.equal(JSON.parse((await vault.readDocument("links.canvas")).content).nodes[0].file, "Dest/α.md");
  assert.deepEqual(log.renames.map(entry => [entry[1], entry[2]]), [["From/α.md", "Dest/α.md"], ["From/β.md", "Dest/β.md"]]);
});

test("selected-note moves can explicitly keep link bytes", async () => {
  const { app, vault, folder } = await fixture(selectedFiles), before = dump(folder);
  const result = await moveSelectedNotes(app, selectedPlan(vault), false, () => true);
  assert.equal(result.error, null); assert.equal(dump(folder)["Outside.md"], before["Outside.md"]);
});

test("selected-note moves refuse stale owners, roots, folders, identities and late collisions before any write", async () => {
  for (const mutation of [
    ({ app }) => { app.core.busy = true; },
    ({ app }) => { app.changingVault = true; },
    ({ app }) => { app.workspace.isChangingLayout = true; },
    ({ app }) => { app.workspace.isChangingFiles = true; },
    ({ app }) => { app.core.isEnabled = () => false; },
    ({ vault }) => { vault.getFileByPath("From/α.md").path = "Elsewhere.md"; },
    ({ vault }) => { vault.getFolderByPath("Dest").path = "Changed"; },
    ({ vault }) => { const original = vault.getFolderByPath.bind(vault); vault.getFolderByPath = path => path === "Dest" ? null : original(path); },
    async ({ folder, app }) => { await put(folder, "Dest/α.md", "winner"); await app.metadataCache.refresh(); },
  ]) {
    const context = await fixture(selectedFiles), plan = selectedPlan(context.vault);
    await mutation(context);
    const before = dump(context.folder), result = await moveSelectedNotes(context.app, plan, true, () => true);
    assert.equal(result.moved.length, 0); assert.equal(result.remaining.length, 2); assert.ok(result.error); assert.deepEqual(dump(context.folder), before);
  }
  const { app, vault, folder } = await fixture(selectedFiles), before = dump(folder);
  const result = await moveSelectedNotes(app, selectedPlan(vault), true, () => false);
  assert.equal(result.moved.length, 0); assert.deepEqual(dump(folder), before);
});

test("a reviewed move rechecks its owner after async refresh and source reads without saving unrelated drafts", async () => {
  for (const phase of ["refresh", "read", "version"]) {
    const { app, vault, folder, log } = await fixture(selectedFiles), plan = selectedPlan(vault), before = dump(folder);
    let currentOwner = true;
    app.saveAll = async () => assert.fail("A reviewed move must preserve unrelated drafts");
    if (phase === "refresh") { const refresh = app.metadataCache.refresh.bind(app.metadataCache); app.metadataCache.refresh = async () => { await refresh(); currentOwner = false; }; }
    else if (phase === "version") { const info = vault.getFileInfo.bind(vault); vault.getFileInfo = async file => { const result = await info(file); currentOwner = false; return result; }; }
    else {
      const original = vault.readDocument.bind(vault);
      vault.readDocument = async path => { const doc = await original(path); if (path === "Outside.md") { currentOwner = false; } return doc; };
    }
    const result = await moveSelectedNotes(app, plan, true, () => currentOwner);
    assert.equal(result.moved.length, 0); assert.ok(result.error); assert.equal(log.renames.length, 0); assert.deepEqual(dump(folder), before);
  }
});

test("a physical destination created after review is retained and the source stays untouched", async () => {
  const { app, vault, folder } = await fixture(selectedFiles), plan = selectedPlan(vault);
  app.saveAll = async () => assert.fail("A reviewed move must preserve unrelated drafts");
  const refresh = app.metadataCache.refresh.bind(app.metadataCache); let appeared = false;
  app.metadataCache.refresh = async () => { await refresh(); if (!appeared) { appeared = true; await put(folder, "Dest/α.md", "outside writer λ 😀\r\n"); } };
  const result = await moveSelectedNotes(app, plan, true, () => true);
  assert.equal(result.moved.length, 0); assert.ok(result.error);
  assert.equal(Buffer.from(lookup(folder, "Dest/α.md").bytes).toString("utf8"), "outside writer λ 😀\r\n");
  assert.ok(lookup(folder, "From/α.md")); assert.ok(lookup(folder, "From/β.md"));
});

test("a later failure reports completed moves without rolling back, including an acknowledged move followed by cleanup failure", async () => {
  for (const afterAcknowledged of [false, true]) {
    const { app, vault, folder } = await fixture(selectedFiles), plan = selectedPlan(vault);
    const original = app.fileManager.renameFile.bind(app.fileManager); let calls = 0;
    app.fileManager.renameFile = async (...args) => {
      calls++;
      if (calls === 2 && !afterAcknowledged) { throw new Error("Second move refused"); }
      await original(...args);
      if (calls === 2) { throw new Error("Cleanup failed after acknowledgement"); }
    };
    const result = await moveSelectedNotes(app, plan, true, () => true);
    assert.equal(result.moved.length, afterAcknowledged ? 2 : 1); assert.equal(result.remaining.length, afterAcknowledged ? 0 : 1);
    assert.match(result.error, /completed moves were kept/);
    assert.match(result.error, afterAcknowledged ? /Cleanup failed/ : /Second move refused/);
    assert.ok(lookup(folder, "Dest/α.md")); assert.equal(lookup(folder, "From/α.md"), null);
    assert.ok(lookup(folder, afterAcknowledged ? "Dest/β.md" : "From/β.md"));
  }
});

const notes = {
  "Projects/a.md": "# A\n[[Deep/c#Head]] [[Outside]] [Out](../Outside.md#Top) [[c#^blk]] [[#A]] ![[Deep/pic.png]]\n",
  "Projects/Deep/c.md": "# Head\nBody ^blk\n[[a]] [[../a#A]] [[Outside#Top]] [Up](../a.md)\n",
  "Projects/Deep/pic.png": Buffer.from([0, 255, 1, 254, 13, 10, 26]),
  "Outside.md": "# Top\n[[Projects/a#A]] [[a#A]] [[Deep/c#Head]] [[c#^blk]] [Rel](Projects/Deep/c.md)\n",
  "Deep/Far/c.md": "far c\n",
  "Deep/Far2/a.md": "# A\nshadow\n",
};

test("folder move rewrites links in outside AND moved notes, keeping headings, blocks, relative paths and shadowing intact", async () => {
  const { app, folder, log, vault } = await fixture(notes);
  const before = dump(folder);
  const texts = Object.fromEntries(Object.entries(before).filter(([path]) => path.endsWith(".md")));
  const target = "Deep/Far2/Projects";
  const moves = new Map(Object.keys(before).filter(path => path.startsWith("Projects/") && !path.endsWith("/")).map(path => [path, target + path.slice("Projects".length)]));
  const expected = resolutions(texts, before, moves);
  await app.fileManager.renameFile(vault.getFolderByPath("Projects"), target, true);
  const after = dump(folder);
  const afterTexts = Object.fromEntries(Object.entries(after).filter(([path]) => path.endsWith(".md")));
  const listing = Object.keys(after).filter(path => !path.endsWith("/")).map(path => ({ path }));
  const resolved = {};
  for (const [path, text] of Object.entries(afterTexts)) {
    const cache = parseMarkdown(text);
    resolved[path] = [...cache.links, ...cache.embeds].map(link => { const d = linkDestination(listing, link, path); return d ? `${link.link.includes("#") ? link.link.slice(link.link.indexOf("#")) : ""}->${d.file.path}` : "unresolved"; });
  }
  // Compare against the pre-move resolution mapped through the move.
  const mapTarget = value => value.replace(/->(.*)$/, (_, path) => "->" + (moves.get(path) ?? path)).replace(/#[^->]*(?=->)/, match => match);
  for (const [path, links] of Object.entries(expected)) { assert.deepEqual(resolved[path], links.map(mapTarget), path); }
  assert.equal(after["Deep/Far2/Projects/Deep/pic.png"], before["Projects/Deep/pic.png"], "descendant bytes are exact");
  assert.equal(after["Deep/Far/c.md"], "far c\n");
  assert.ok(!Object.keys(after).some(path => path.startsWith("Projects")), "source removed");
  assert.match(afterTexts["Outside.md"], /^# Top\n\[\[Deep\/Far2\/Projects\/a#A\]\] \[\[Deep\/Far2\/Projects\/a#A\]\] /, "a shortest link now shadowed by Deep/Far2/a.md becomes explicit");
  assert.match(afterTexts["Deep/Far2/Projects/Deep/c.md"], /\[\[Outside#Top\]\]/);
  assert.equal(log.renames.length, 3, "every descendant is remapped for open views");
  for (const [file, old, now] of log.renames) { assert.equal(vault.getFileByPath(now), file, "TFile identity survives"); assert.ok(old.startsWith("Projects/")); assert.ok(now.startsWith(target + "/")); }
  assert.equal(vault.getFolderByPath("Projects"), null);
  assert.ok(log.events.some(([name, path, old]) => name === "rename" && path === target && old === "Projects"));
  assert.ok(log.events.some(([name, path]) => name === "modify" && path === "Outside.md"), "rewritten outside note emits modify");
});

test("link updates off moves bytes untouched; a move that cannot keep links valid is refused before mutation", async () => {
  const unresolved = { ...notes, "Projects/Deep/c.md": notes["Projects/Deep/c.md"] + "[[Missing note]]\n" };
  const { app, folder, vault, log } = await fixture(unresolved);
  const before = dump(folder);
  await assert.rejects(app.fileManager.renameFile(vault.getFolderByPath("Projects"), "Moved/Projects", true), /unresolved|No files were moved/i);
  assert.deepEqual(dump(folder), before, "refusal changed nothing");
  assert.equal(log.renames.length, 0);
  await app.fileManager.renameFile(vault.getFolderByPath("Projects"), "Moved/Projects", false);
  const after = dump(folder);
  assert.equal(after["Moved/Projects/Deep/c.md"], before["Projects/Deep/c.md"]);
  assert.equal(after["Outside.md"], before["Outside.md"]);
});

test("more than 256 required link rewrites refuse explicitly before any folder mutation", async () => {
  const files = { "Projects/a.md": "a\n" };
  for (let index = 0; index < 257; index++) { files[`Refs/r${index}.md`] = "[[Projects/a]]\n"; }
  const { app, folder, vault, log } = await fixture(files);
  const before = dump(folder);
  await assert.rejects(app.fileManager.renameFile(vault.getFolderByPath("Projects"), "Moved", true), /256/);
  assert.deepEqual(dump(folder), before);
  assert.equal(log.renames.length, 0);
});

test("stale manifest, collisions, nesting and the root are refused with the vault untouched", async () => {
  const { app, folder, vault, log } = await fixture(notes);
  const before = dump(folder);
  const projects = vault.getFolderByPath("Projects");
  const original = vault.folderManifest.bind(vault);
  vault.folderManifest = async target => { const manifest = await original(target); folder.children.get("Projects").children.get("a.md").set("changed externally\n"); return manifest; };
  await assert.rejects(app.fileManager.renameFile(projects, "Moved", false), /changed on disk/);
  vault.folderManifest = original;
  assert.equal(dump(folder)["Projects/a.md"], "changed externally\n");
  assert.equal(log.renames.length, 0);
  await assert.rejects(app.fileManager.renameFile(projects, "Deep", false), /already exists/);
  await assert.rejects(app.fileManager.renameFile(projects, "Projects/Inner", false), /inside itself/);
  await assert.rejects(app.fileManager.renameFile(vault.getRoot(), "Anything", false), /root/);
  await assert.rejects(app.fileManager.deleteFile(vault.getRoot()), /root/);
  await assert.rejects(vault.delete(vault.getRoot(), true), /root/);
  assert.ok(Object.keys(dump(folder)).length >= Object.keys(before).length);
  assert.ok(lookup(folder, "Projects/Deep/pic.png"));
});

const canvasOf = (...nodes) => JSON.stringify({ nodes: nodes.map((node, index) => ({ id: "n" + index, x: index * 100, y: 0, width: 80, height: 40, ...node })), edges: [] });

test("moving a Canvas with its linked note rewrites text cards, file cards and backgrounds once against the final Canvas path", async () => {
  const files = {
    "P/Board.canvas": canvasOf({ type: "text", text: "[Z](./z.md) [[z]]" }, { type: "file", file: "P/z.md" }, { type: "group", background: "P/z.md" }),
    "P/z.md": "# Z\n",
  };
  const { app, folder, vault } = await fixture(files);
  await app.fileManager.renameFile(vault.getFolderByPath("P"), "Q/Sub", true);
  const after = dump(folder);
  const canvas = JSON.parse(after["Q/Sub/Board.canvas"]);
  assert.equal(canvas.nodes[0].text, "[Z](./z.md) [[Q/Sub/z]]");
  assert.equal(canvas.nodes[1].file, "Q/Sub/z.md");
  assert.equal(canvas.nodes[2].background, "Q/Sub/z.md");
  assert.equal(after["Q/Sub/z.md"], "# Z\n");
});

test("Markdown changed on disk after indexing is refused before any mutation, never rebased", async () => {
  const { app, folder, vault, metadataCache, log } = await fixture({ "Projects/a.md": "# A\n", "Outside.md": "o\n" });
  folder.children.get("Projects").children.get("a.md").set("# A\n[Out](../Outside.md)\n");
  metadataCache.refresh = async () => {};
  const before = dump(folder);
  await assert.rejects(app.fileManager.renameFile(vault.getFolderByPath("Projects"), "Q/Projects", true), /changed on disk after it was indexed/);
  assert.deepEqual(dump(folder), before);
  assert.equal(log.renames.length, 0);
});

test("a case-only folder rename onto a distinct occupied folder is refused with both folders untouched", async () => {
  const { app, folder, vault, log } = await fixture({ "P/a.md": "a", "p/b.md": "b" });
  const before = dump(folder);
  await assert.rejects(app.fileManager.renameFile(vault.getFolderByPath("P"), "p", false), /already exists/);
  assert.deepEqual(dump(folder), before);
  assert.equal(log.renames.length, 0);
});

test("folder delete stages every owner, deletes exact verified bytes, removes metadata and emits one delete per file plus the folder", async () => {
  const { app, folder, vault, log } = await fixture(notes);
  await app.fileManager.deleteFile(vault.getFolderByPath("Projects"));
  assert.ok(!lookup(folder, "Projects"));
  assert.deepEqual(log.trashStages.sort(), ["Projects/Deep/c.md", "Projects/Deep/pic.png", "Projects/a.md"]);
  assert.deepEqual(log.commits.sort(), log.trashStages.sort());
  assert.deepEqual(log.mutations.filter(([, , entry]) => entry === null).map(([path]) => path).sort(), log.trashStages.sort());
  assert.equal(log.events.filter(([name]) => name === "delete").length, 4);
  assert.ok(lookup(folder, "Outside.md") && lookup(folder, "Deep/Far/c.md"), "unrelated files remain");
  assert.equal(vault.getFolderByPath("Projects"), null);
});

test("held view owner or stale dirty owner cancels deletion and restores every closed view", async () => {
  const { app, folder, vault, workspace, log } = await fixture(notes);
  const before = dump(folder);
  workspace.stageFailure = "Projects/Deep/pic.png";
  await assert.rejects(app.fileManager.deleteFile(vault.getFolderByPath("Projects")), /refused to close/);
  assert.deepEqual(dump(folder), before);
  assert.deepEqual(log.rollbacks.sort(), [...log.trashStages].sort(), "closed views are restored");
  workspace.stageFailure = null; log.rollbacks.length = 0; log.trashStages.length = 0;
  workspace.dirtyAfterStage = true;
  await assert.rejects(app.fileManager.deleteFile(vault.getFolderByPath("Projects")), /No files were deleted/);
  assert.deepEqual(dump(folder), before);
  assert.equal(log.rollbacks.length, 3);
  assert.equal(log.commits.length, 0);
  assert.ok(vault.getFolderByPath("Projects"));
});

test("external replacement between manifest and deletion refuses without deleting and restores views", async () => {
  const { app, folder, vault, log } = await fixture(notes);
  const original = vault.folderManifest.bind(vault);
  vault.folderManifest = async target => { const manifest = await original(target); lookup(folder, "Projects/Deep/c.md").set("replaced\n"); return manifest; };
  await assert.rejects(app.fileManager.deleteFile(vault.getFolderByPath("Projects")), error => /changed on disk/.test(error.errors.map(item => item.message).join("\n")));
  assert.equal(dump(folder)["Projects/Deep/c.md"], "replaced\n");
  assert.ok(lookup(folder, "Projects/a.md") && lookup(folder, "Projects/Deep/pic.png"));
  assert.equal(log.commits.length, 0);
  assert.equal(log.rollbacks.length, 3);
});

test("partial browser delete commits only vanished files, restores views for survivors and reports both sets", async () => {
  const { app, folder, vault, log } = await fixture(notes);
  lookup(folder, "Projects/Deep").failRemove = "pic.png";
  await assert.rejects(app.fileManager.deleteFile(vault.getFolderByPath("Projects")), error => {
    assert.ok(error instanceof AggregateError);
    assert.match(error.message, /partial/);
    assert.match(error.errors.map(item => item.message).join("\n"), /Deleted files: .*Remaining files: .*pic\.png/s);
    return true;
  });
  assert.ok(lookup(folder, "Projects/Deep/pic.png"), "survivor remains on disk");
  assert.ok(!lookup(folder, "Projects/a.md"), "first file was really deleted");
  assert.ok(vault.getFileByPath("Projects/Deep/pic.png") && !vault.getFileByPath("Projects/a.md"), "inventory reconciled");
  assert.ok(log.commits.includes("Projects/a.md") && !log.commits.includes("Projects/Deep/pic.png"));
  assert.deepEqual(log.rollbacks, ["Projects/Deep/pic.png"].filter(path => log.rollbacks.includes(path)).length ? log.rollbacks : ["Projects/Deep/pic.png"]);
  assert.ok(log.rollbacks.includes("Projects/Deep/pic.png") && !log.rollbacks.includes("Projects/a.md"));
});

test("partial browser move retains both verified copies, reports explicit paths and leaves inventory showing both", async () => {
  const { app, folder, vault, log } = await fixture({ "P/a.md": "a\n", "P/b.bin": Buffer.from([0, 1, 2, 255]) });
  lookup(folder, "P").failRemove = "b.bin";
  await assert.rejects(app.fileManager.renameFile(vault.getFolderByPath("P"), "Q", false), error => {
    const text = error instanceof AggregateError ? error.errors.map(item => item.message).join("\n") : error.message;
    assert.match(text, /copied to 'Q' and verified.*Both locations are retained/s);
    return true;
  });
  const after = dump(folder);
  assert.equal(after["Q/b.bin"], after["P/b.bin"]);
  assert.equal(after["Q/a.md"], "a\n");
  assert.ok(vault.getFileByPath("Q/b.bin") && vault.getFileByPath("P/b.bin"), "inventory reflects both locations");
  assert.equal(log.renames.length, 0, "workspace is not remapped on an unconfirmed move");
});

test("standalone browser hosts refuse system trash explicitly without staging, deleting or creating vault trash", async () => {
  const { vault, folder, log, host } = await fixture({ "Keep.md": "Keep\n", "Dir/x.md": "x\n" });
  const file = vault.getFileByPath("Keep.md");
  await assert.rejects(vault.trash(file, true), /System trash is only available in the Windows native host/);
  await assert.rejects(vault.adapter.trashSystem("Keep.md").then(value => { assert.equal(value, false); throw new Error("refused"); }), /refused/);
  assert.equal((await host.request("/api/files/system-trash", "POST", { root: vault.rootPath, path: "Keep.md", version: "x" })).status, 501);
  assert.deepEqual(log.trashStages, []);
  assert.equal(dump(folder)["Keep.md"], "Keep\n");
  assert.ok(!lookup(folder, ".trash"));
  assert.equal(vault.getFileByPath("Keep.md"), file);
  await assert.rejects(vault.trash(vault.getFolderByPath("Dir"), true), /Folder trash is not supported|System trash/);
  await vault.trash(file, false);
  assert.ok(!lookup(folder, "Keep.md"));
});

test("native system trash stages views, preserves rollback and truthful unknown outcomes, and commits exactly once on success", async () => {
  const { app, vault, workspace, log } = await fixture({ "A.md": "A\n", "B.md": "B\n", "C.md": "C\n" });
  Object.defineProperty(vault, "supportsSystemTrash", { value: true });
  const files = path => vault.getFileByPath(path);
  const versions = [];
  vault.systemTrashFile = async (file, version) => { versions.push([file.path, version]); throw new Error("Recycle Bin refused " + file.path); };
  await assert.rejects(vault.trash(files("A.md"), true), /Recycle Bin refused A\.md/);
  assert.deepEqual(log.trashStages, ["A.md"]);
  assert.deepEqual(log.rollbacks, ["A.md"], "a refusal restores the closed views");
  assert.deepEqual(log.commits, []);
  assert.equal(versions[0][1], sha(Buffer.from("A\n")));
  assert.ok(files("A.md"));

  log.trashStages.length = 0; log.rollbacks.length = 0;
  workspace.stageFailure = "A.md";
  await assert.rejects(vault.trash(files("A.md"), true), /refused to close/);
  assert.equal(versions.length, 1, "a view that cannot close prevents any host request");
  workspace.stageFailure = null;

  // Lost acknowledgement: the file is gone from disk, so views stay closed and the error is reported as unconfirmed.
  vault.systemTrashFile = async file => { await vault.deleteFile(file, sha(Buffer.from("B\n"))); throw new Error("response lost"); };
  log.trashStages.length = 0; log.rollbacks.length = 0; log.commits.length = 0;
  await assert.rejects(vault.trash(files("B.md"), true), error => error instanceof AggregateError && /removal response could not be confirmed/.test(error.message));
  assert.deepEqual(log.commits, ["B.md"]);
  assert.deepEqual(log.rollbacks, []);

  vault.systemTrashFile = async file => { await vault.deleteFile(file, sha(Buffer.from("C\n"))); return { snapshot: null, path: file.path, recycledPath: "C:\\$Recycle.Bin\\x\\$R1.md" }; };
  log.commits.length = 0;
  await vault.trash(files("C.md"), true);
  assert.deepEqual(log.commits, ["C.md"]);
  assert.ok(log.events.some(([name, path]) => name === "delete" && path === "C.md"));
  assert.equal(app.vault.getFileByPath("C.md"), null);
});

test("native folder system trash stages every owner, restores on refusal and commits per-file deletes plus the folder once", async () => {
  const { vault, workspace, log, folder } = await fixture({ "Dir/A.md": "A\n", "Dir/Sub/B.md": "B\n", "Keep.md": "K\n" });
  Object.defineProperty(vault, "supportsSystemTrash", { value: true });
  const dir = () => vault.getFolderByPath("Dir");
  const sent = [];
  vault.systemTrashFolder = async (target, manifest) => { sent.push(manifest.map(entry => entry.path).toSorted()); throw new Error("Recycle Bin refused the folder"); };
  await assert.rejects(vault.trash(dir(), true), /Recycle Bin refused the folder/);
  assert.deepEqual(sent, [["Dir/A.md", "Dir/Sub/B.md"]]);
  assert.deepEqual(log.trashStages.toSorted(), ["Dir/A.md", "Dir/Sub/B.md"]);
  assert.deepEqual(log.rollbacks.toSorted(), ["Dir/A.md", "Dir/Sub/B.md"]);
  assert.deepEqual(log.commits, []);
  assert.ok(dir());

  const originalTrash=vault.trashFolder;let vaultTrashReached=false;vault.trashFolder=async()=>{vaultTrashReached=true;throw Error("Declared folder vault-trash refusal")};
  await assert.rejects(vault.trash(dir(), false), /Declared folder vault-trash refusal/);assert.equal(vaultTrashReached,true);vault.trashFolder=originalTrash;
  workspace.dirtyAfterStage = true;
  log.trashStages.length = 0; log.rollbacks.length = 0; sent.length = 0;
  await assert.rejects(vault.trash(dir(), true), /open view changed/);
  assert.deepEqual(sent, [], "a dirty view prevents any host request");
  assert.equal(log.rollbacks.length, 2);
  workspace.dirtyAfterStage = false; workspace.hasUnsavedChanges = false;
  log.rollbacks.length = 0; log.events.length = 0;
  vault.systemTrashFolder = async () => { await vault.deleteFolder(dir(), await vault.folderManifest(dir())); return { snapshot: null, path: "Dir", recycledPath: "C:\\$Recycle.Bin\\x\\$R2", files: [] }; };
  await vault.trash(dir(), true);
  assert.deepEqual(log.commits.toSorted(), ["Dir/A.md", "Dir/Sub/B.md"]);
  assert.deepEqual(log.events.filter(([name]) => name === "delete").map(([, path]) => path).toSorted(), ["Dir", "Dir/A.md", "Dir/Sub/B.md"]);
  assert.ok(!lookup(folder, "Dir"));
  assert.ok(lookup(folder, "Keep.md"));
});

test("a binary replacement rechecks live file identity and write policy after its awaited version read", async () => {
  for (const change of ["recreate", "rename", "read-only"]) {
    const originalBytes = new Uint8Array([0, 255, 1, 254]);
    const { vault, folder, host, app } = await fixture({ "Data/file.bin": originalBytes });
    const file = vault.getFileByPath("Data/file.bin"), request = host.request.bind(host);
    let reached, release, armed = true, writes = 0;
    const ready = new Promise(resolve => { reached = resolve; }), gate = new Promise(resolve => { release = resolve; });
    host.request = async (path, method, ...args) => {
      if (path === "/api/binary" && method === "PUT") writes++;
      const response = await request(path, method, ...args);
      if (armed && path.startsWith("/api/binary?") && method === "GET") { armed = false; reached(); await gate; }
      return response;
    };
    const operation = vault.modifyBinary(file, Uint8Array.of(9, 8, 7).buffer);
    const refused = assert.rejects(operation, error => change === "read-only" ? error.code === "VAULT_READ_ONLY" : /binary file changed/.test(error.message));
    await ready;
    if (change === "recreate") {
      await (await folder.getDirectoryHandle("Data")).removeEntry("file.bin"); await vault.refresh();
      await put(folder, "Data/file.bin", originalBytes); await vault.refresh();
      assert.notEqual(vault.getFileByPath("Data/file.bin"), file, "The replacement has the same bytes and path but a new live TFile");
    } else if (change === "rename") {
      await app.fileManager.renameFile(file, "Data/moved.bin");
    } else {
      vault.setSnapshot({ ...(await request("/api/vault", "GET")).value, readOnly: true });
    }
    release(); await refused;
    assert.equal(writes, 0, change + " must refuse before the actual binary write");
    assert.deepEqual(lookup(folder, change === "rename" ? "Data/moved.bin" : "Data/file.bin").bytes, originalBytes);
  }
});

test("adapter binary paths and hidden mutations preserve bytes while folder removals retain kind and root guards", async () => {
  const { vault, folder, log } = await fixture({ "Data/seed.bin": Buffer.from([1, 2, 3]), "Data/Sub/x.md": "x\n" });
  const bytes = new Uint8Array([0, 255, 10, 13, 26]);
  await vault.adapter.writeBinary("Data/new.bin", bytes.buffer);
  assert.deepEqual([...new Uint8Array(await vault.adapter.readBinary("Data/new.bin"))], [...bytes]);
  await vault.adapter.writeBinary("Data/new.bin", new Uint8Array([9, 9]).buffer);
  assert.equal(dump(folder)["Data/new.bin"], "\u0009\u0009");
  assert.ok(log.events.some(([name, path]) => name === "modify" && path === "Data/new.bin"));
  await assert.rejects(vault.adapter.rmdir("Data", false), /not empty/);
  await assert.rejects(vault.adapter.readBinary(".obsidian/app.json"), error => error.status === 404);
  await vault.adapter.writeBinary(".obsidian/cache/bytes.bin", bytes.buffer);
  assert.deepEqual([...new Uint8Array(await vault.adapter.readBinary(".obsidian/cache/bytes.bin"))], [...bytes]);
  assert.equal(vault.getAbstractFileByPath(".obsidian/cache/bytes.bin"), null);
  await vault.adapter.rename(".obsidian/cache/bytes.bin", "Other.bin");assert.deepEqual([...new Uint8Array(await vault.adapter.readBinary("Other.bin"))],[...bytes]);await vault.adapter.remove("Other.bin");
  await vault.adapter.writeBinary(".obsidian/cache/hidden.bin",bytes.buffer);await vault.adapter.remove(".obsidian/cache/hidden.bin");assert.equal(lookup(folder,".obsidian/cache/hidden.bin"),null);
  await assert.rejects(vault.adapter.remove("/"), /root|not supported/);
  await vault.adapter.remove("Data/seed.bin");
  assert.ok(!lookup(folder, "Data/seed.bin"));
  await vault.adapter.rename("Data/Sub", "Data/Moved");
  assert.equal(dump(folder)["Data/Moved/x.md"], "x\n");
  await vault.adapter.rmdir("Data", true);
  assert.ok(!lookup(folder, "Data"));
  assert.equal(sha(Buffer.from(bytes)).length, 64);
});

test("raw adapter removals refuse selected drafts and retired preparations without saving unrelated dirty sessions",async()=>{
  const f=await fixture({"Selected.md":"stored\r\n","Unrelated.md":"other\r\n"}),selected={dirty:true,isSaving:false,isReloading:false},unrelated={dirty:true,isSaving:false,isReloading:false};
  f.workspace.sessions.set("Selected.md",selected);f.workspace.sessions.set("Unrelated.md",unrelated);
  await assert.rejects(f.vault.adapter.remove("Selected.md"),/Save or reload the selected file/);assert.equal(dump(f.folder)["Selected.md"],"stored\r\n");assert.equal(f.log.saved,0);assert.deepEqual(f.log.prepares,[]);
  selected.dirty=false;f.workspace.afterPrepare=()=>{f.workspace.retirePrepared=true};await assert.rejects(f.vault.adapter.remove("Selected.md"),/affected adapter view changed/);assert.equal(dump(f.folder)["Selected.md"],"stored\r\n");assert.deepEqual(f.log.commits,[]);assert.deepEqual(f.log.rollbacks,["Selected.md"]);
  f.workspace.afterPrepare=null;f.workspace.retirePrepared=false;await f.vault.adapter.remove("Selected.md");assert.equal(lookup(f.folder,"Selected.md"),null);assert.deepEqual(f.log.commits,["Selected.md"]);assert.equal(f.workspace.sessions.get("Unrelated.md"),unrelated);assert.equal(unrelated.dirty,true);assert.equal(f.log.saved,0);
});

test("raw adapter rename retains a dirty source's saved anchor, rejects mismatches and copies actual stored bytes",async()=>{
  const f=await fixture({"Source.md":"\ufeffstored Ω\r\n","Unrelated.md":"other\r\n"}),file=f.vault.getFileByPath("Source.md"),document=await f.vault.readDocument(file.path),session={dirty:true,isSaving:false,isReloading:false,document,text:"unsaved source Ω"};
  f.workspace.sessions.set(file.path,session);const version=document.version;session.document={...document,version:"changed"};await assert.rejects(f.vault.adapter.rename("Source.md","Moved.md"),/stored file before renaming/);assert.ok(lookup(f.folder,"Source.md"));assert.equal(lookup(f.folder,"Moved.md"),null);
  session.document={...document,version};await f.vault.adapter.rename("Source.md","Moved.md");assert.equal(f.vault.getFileByPath("Moved.md"),file);assert.equal(session.dirty,true);assert.equal(session.text,"unsaved source Ω");assert.equal(session.document.version,version);assert.equal(f.log.saved,0);
  await f.vault.adapter.copy("Moved.md","Copy.md");assert.deepEqual(Buffer.from(lookup(f.folder,"Copy.md").bytes),Buffer.from("\ufeffstored Ω\r\n"));assert.equal(session.text,"unsaved source Ω");assert.equal(f.log.saved,0);
});

async function entryRemovalReview(f,file,acknowledged=()=>{}){
 return{...(file instanceof TFolder?{manifest:await f.vault.folderManifest(file),folders:f.vault.getAllLoadedFiles().filter(entry=>entry instanceof TFolder&&entry.path.startsWith(file.path+"/")).map(entry=>entry.path).sort()}:{version:(await f.vault.getFileInfo(file)).version}),current:()=>true,acknowledged};
}

for (const change of ["file bytes", "folder bytes", "empty directories"]) {
  test("reviewed copy binds browser " + change + " changed after real FileManager preflight", async () => {
    const folder = change !== "file bytes", path = folder ? "Reviewed" : "Reviewed.bin", target = folder ? "Copied" : "Copied.bin", saved = Buffer.from([255, 0, 254, 13, 10]);
    const f = await fixture({ [folder ? path + "/Raw.bin" : path]: saved });
    if (folder) { await lookup(f.folder, path).getDirectoryHandle("Empty", { create: true }); await f.vault.refresh(); }
    const source = f.vault.getAbstractFileByPath(path), review = folder ? { manifest: await f.vault.folderManifest(source), folders: [path + "/Empty"] } : { version: (await f.vault.getFileInfo(source)).version };
    let injected = false, acknowledgements = 0, error;
    const request = f.host.request.bind(f.host);
    f.host.request = async (endpoint, method, ...rest) => {
      if (!injected && endpoint === "/api/files/copy" && method === "POST") {
        injected = true;
        if (change === "empty directories") { await lookup(f.folder, path).getDirectoryHandle("Added after review", { create: true }); }
        else { lookup(f.folder, folder ? path + "/Raw.bin" : path).set(Buffer.from([1, 2, 3, 4, 5])); }
      }
      return request(endpoint, method, ...rest);
    };
    try { await f.app.fileManager.copyReviewedEntry(source, target, { ...review, current: () => true, acknowledged: () => { acknowledgements++; } }); }
    catch (issue) { error = issue; }
    assert.equal(injected, true, "Real FileManager validation reached the real Vault/browser copy request before the external change");
    assert.ok(error, "A changed reviewed source must refuse, rather than acknowledge newer bytes/tree: " + JSON.stringify({ acknowledgements, copyPresent: !!lookup(f.folder, target) }));
    assert.equal(acknowledgements, 0); assert.equal(lookup(f.folder, target), null); assert.ok(lookup(f.folder, path)); assert.equal(f.log.saved, 0);
  });
}
test("real browser folder vault trash keeps BOM/CRLF, arbitrary binary and empty descendants while retaining prior trash",async()=>{
 const f=await fixture({"Dir/A.md":"\ufeffsaved\r\n","Dir/Sub/Raw.bin":Buffer.from([0,255,1,128]),".trash/Dir/Retained.bin":Buffer.from([3,2,1]),"Peer.md":"peer\r\n"});await(await f.folder.getDirectoryHandle("Dir")).getDirectoryHandle("Empty",{create:true});await f.vault.refresh();const source=f.vault.getFolderByPath("Dir"),review=await entryRemovalReview(f,source),receipts=[];
 f.workspace.sessions.set("Peer.md",{dirty:true,text:"unsaved independent peer"});f.workspace.hasUnsavedChanges=true;await f.app.fileManager.removeReviewedEntry(source,"vault",{...review,acknowledged:r=>receipts.push(r)});assert.equal(f.log.saved,0);assert.equal(receipts.length,1);assert.match(receipts[0].storedPath,/^\.trash\/Dir\./);assert.deepEqual(Buffer.from(lookup(f.folder,receipts[0].storedPath+"/A.md").bytes),Buffer.from("\ufeffsaved\r\n"));assert.deepEqual(Buffer.from(lookup(f.folder,receipts[0].storedPath+"/Sub/Raw.bin").bytes),Buffer.from([0,255,1,128]));assert.equal(lookup(f.folder,receipts[0].storedPath+"/Empty").kind,"directory");assert.deepEqual(Buffer.from(lookup(f.folder,".trash/Dir/Retained.bin").bytes),Buffer.from([3,2,1]));assert.equal(f.vault.getFolderByPath("Dir"),null);assert.equal(f.workspace.sessions.get("Peer.md").dirty,true);assert.equal(f.log.trashStages.length,0);assert.deepEqual(f.log.prepares.toSorted(),["Dir/A.md","Dir/Sub/Raw.bin"]);
});
test("real reviewed binary trash acknowledges before failing delete consumers without saving unrelated drafts",async()=>{
 const bytes=Buffer.from([255,0,254,13,10]),f=await fixture({"Raw.fixturebin":bytes,"Peer.md":"peer\r\n"}),file=f.vault.getFileByPath("Raw.fixturebin"),receipts=[],review=await entryRemovalReview(f,file,r=>receipts.push(r));f.workspace.sessions.set("Peer.md",{dirty:true});f.workspace.hasUnsavedChanges=true;const trigger=f.vault.trigger.bind(f.vault);f.vault.trigger=(name,...args)=>{if(name==="delete"){assert.equal(receipts.length,1);throw Error("Declared delete consumer failure after storage receipt")}return trigger(name,...args)};
 await assert.rejects(f.app.fileManager.removeReviewedEntry(file,"vault",review),/delete consumer failure/);assert.equal(receipts.length,1);assert.deepEqual(Buffer.from(lookup(f.folder,receipts[0].storedPath).bytes),bytes);assert.equal(f.vault.getFileByPath(file.path),null);assert.equal(f.log.saved,0);assert.deepEqual(f.log.commits,[file.path]);
});
test("real reviewed folder receipts precede all descendant delete consumers and keep acknowledged stored bytes after a later refusal",async()=>{
 const f=await fixture({"Dir/A.md":"a\r\n","Dir/B.bin":Buffer.from([255,0])}),file=f.vault.getFolderByPath("Dir"),receipts=[],review=await entryRemovalReview(f,file,r=>receipts.push(r)),trigger=f.vault.trigger.bind(f.vault);f.vault.trigger=(name,...args)=>{if(name==="delete"){assert.equal(receipts.length,1);throw Error("Declared folder consumer refusal after receipt")}return trigger(name,...args)};await assert.rejects(f.app.fileManager.removeReviewedEntry(file,"vault",review),/acknowledged.*consumers/);assert.equal(receipts.length,1);assert.equal(lookup(f.folder,"Dir"),null);assert.deepEqual(Buffer.from(lookup(f.folder,receipts[0].storedPath+"/B.bin").bytes),Buffer.from([255,0]));assert.deepEqual(f.log.commits.toSorted(),["Dir/A.md","Dir/B.bin"]);assert.equal(f.log.saved,0);
});
test("dirty selected descendants and changed reviewed empty folders refuse before real browser storage",async()=>{
 const f=await fixture({"Dir/A.md":"a\r\n","Peer.md":"peer"}),source=f.vault.getFolderByPath("Dir"),review=await entryRemovalReview(f,source);f.workspace.sessions.set("Dir/A.md",{dirty:true});await assert.rejects(f.app.fileManager.removeReviewedEntry(source,"vault",review),/selected file.*draft was retained/);assert.equal(f.log.prepares.length,0);assert.equal(lookup(f.folder,".trash"),null);f.workspace.sessions.clear();await(await f.folder.getDirectoryHandle("Dir")).getDirectoryHandle("AddedEmpty",{create:true});await assert.rejects(f.app.fileManager.removeReviewedEntry(source,"vault",review),/reviewed folder contents changed/);assert.equal(lookup(f.folder,"Dir/A.md").kind,"file");assert.equal(lookup(f.folder,".trash"),null);assert.equal(f.log.saved,0);
});
test("a reviewed clean-view preparation refusal never reaches real folder or binary storage",async()=>{
 for(const path of["Dir","Raw.bin"]){const f=await fixture({"Dir/A.md":"a","Raw.bin":Buffer.from([0,255])}),file=f.vault.getAbstractFileByPath(path),review=await entryRemovalReview(f,file);f.workspace.retirePrepared=true;await assert.rejects(f.app.fileManager.removeReviewedEntry(file,"vault",review),/affected view|affected views/);assert.ok(lookup(f.folder,path));assert.equal(lookup(f.folder,".trash"),null);assert.equal(f.log.commits.length,0);assert.equal(f.log.rollbacks.length,1);assert.equal(f.log.saved,0)}
});
test("partial browser folder trash retains the complete verified copy and surviving source without an acknowledgement or unsafe replay",async()=>{
 const f=await fixture({"Dir/A.md":"a\r\n","Dir/Sub/B.bin":Buffer.from([0,255])}),file=f.vault.getFolderByPath("Dir"),receipts=[],review=await entryRemovalReview(f,file,r=>receipts.push(r));lookup(f.folder,"Dir/Sub").failRemove="B.bin";await assert.rejects(f.app.fileManager.removeReviewedEntry(file,"vault",review),/partial or unconfirmed.*copied.*\.trash\/Dir.*Both locations are retained/);assert.equal(receipts.length,0);assert.equal(lookup(f.folder,"Dir/A.md"),null);assert.deepEqual(Buffer.from(lookup(f.folder,"Dir/Sub/B.bin").bytes),Buffer.from([0,255]));assert.equal(Buffer.from(lookup(f.folder,".trash/Dir/A.md").bytes).toString(),"a\r\n");assert.deepEqual(Buffer.from(lookup(f.folder,".trash/Dir/Sub/B.bin").bytes),Buffer.from([0,255]));assert.deepEqual(f.log.commits,["Dir/A.md"]);assert.deepEqual(f.log.rollbacks,["Dir/Sub/B.bin"]);assert.equal(f.log.saved,0);
});
test("real reviewed permanent folder removal uses the complete manifest and preserves unrelated dirty sessions",async()=>{
 const f=await fixture({"Dir/A.md":"a","Dir/B.bin":Buffer.from([0,255]),"Peer.md":"peer"}),file=f.vault.getFolderByPath("Dir"),receipts=[],review=await entryRemovalReview(f,file,r=>receipts.push(r));f.workspace.sessions.set("Peer.md",{dirty:true});f.workspace.hasUnsavedChanges=true;await f.app.fileManager.removeReviewedEntry(file,"permanent",review);assert.equal(lookup(f.folder,"Dir"),null);assert.equal(lookup(f.folder,".trash"),null);assert.equal(receipts[0].storedPath,null);assert.equal(receipts[0].mode,"permanent");assert.equal(f.workspace.sessions.get("Peer.md").dirty,true);assert.equal(f.log.saved,0);
});
test("real cached-read-only reviewed folder and binary removal refuses before mutation, view preparation or transport",async()=>{
 const f=await fixture({"Dir/A.md":"a","Raw.bin":Buffer.from([0,255])}),folder=f.vault.getFolderByPath("Dir"),file=f.vault.getFileByPath("Raw.bin"),reviews=[await entryRemovalReview(f,folder),await entryRemovalReview(f,file)];f.vault.readOnly=true;for(const[entry,review]of[[folder,reviews[0]],[file,reviews[1]]])await assert.rejects(f.app.fileManager.removeReviewedEntry(entry,"vault",review),/read-only/);assert.equal(f.log.saved,0);assert.equal(f.log.prepares.length,0);assert.ok(lookup(f.folder,"Dir/A.md"));assert.ok(lookup(f.folder,"Raw.bin"));assert.equal(lookup(f.folder,".trash"),null);
});

test("complete stored-tree preflight refuses a changed later folder before removing an earlier selected binary",async()=>{
 for(const change of ["added empty directory","removed empty directory","added file","removed file"]){
  const bytes=Buffer.from([255,0,254,13,10]),f=await fixture({"Earlier.bin":bytes,"Later/Child.md":"saved child\r\n","Later/Keep.bin":Buffer.from([0,255,1])});
  await lookup(f.folder,"Later").getDirectoryHandle("Empty",{create:true});await f.vault.refresh();
  // Real Vault/FileManager/BrowserVault/storage; the existing fixture's workspace and this source document are declared recording boundaries.
  Object.assign(f.workspace,{windows:[],registeredViewCreators:{},viewTypeForExtension:()=>null});
  const doc={defaultView:{closed:false},body:{isConnected:true}},selected=[f.vault.getFileByPath("Earlier.bin"),f.vault.getFolderByPath("Later")],captured=captureFileMove(f.app,selected,doc);assert.ok(captured);
  const operation=new FileRemovalOperation(captured,()=>true);await operation.review("vault");
  if(change==="added empty directory")await lookup(f.folder,"Later").getDirectoryHandle("External empty",{create:true});
  if(change==="removed empty directory")await lookup(f.folder,"Later").removeEntry("Empty");
  if(change==="added file")await put(f.folder,"Later/External.bin",Buffer.from([128,0,255]));
  if(change==="removed file")await lookup(f.folder,"Later").removeEntry("Keep.bin");
  assert.equal(f.vault.getFolderByPath("Later/External empty"),null,"The external change must not refresh the cached model");
  const result=await operation.confirm("vault");assert.ok(result.error,change);
  assert.equal(result.completed.length,0,"No earlier selected root may be removed before the complete later stored tree is checked: "+change);
  assert.deepEqual(Buffer.from(lookup(f.folder,"Earlier.bin").bytes),bytes);assert.ok(lookup(f.folder,"Later/Child.md"));assert.equal(lookup(f.folder,".trash"),null);assert.equal(f.log.saved,0);assert.equal(f.log.prepares.length,0);
 }
});

test("reviewed folder directory lists refuse an external empty tree added during a real queued link decision",async()=>{
 const f=await fixture({"Source/Child.md":"\ufeff# Saved child\r\n","Outside.md":"[[Source/Child]]\r\n"});
 await lookup(f.folder,"Source").getDirectoryHandle("Empty",{create:true});await f.vault.refresh();
 const source=f.vault.getFolderByPath("Source"),manifest=await f.vault.folderManifest(source),folders=["Source/Empty"];let decisions=0,acknowledgements=0,error;
 try{await f.app.fileManager.moveReviewedEntry(source,"Renamed",{manifest,folders,current:()=>true,acknowledged:()=>{acknowledgements++}},async()=>{
  decisions++;await lookup(f.folder,"Source").getDirectoryHandle("External empty",{create:true});return false;
 })}catch(issue){error=issue}
 assert.equal(decisions,1,"The actual FileManager must reach its ordinary link decision before the external change");
 assert.ok(error,"The queued folder decision must not move a tree with unreviewed empty directories: "+JSON.stringify({acknowledgements,sourcePresent:!!lookup(f.folder,"Source"),destinationPresent:!!lookup(f.folder,"Renamed")}));
 assert.match(error.message,/descendant folders|reviewed.*folder|folder.*changed/i);assert.equal(acknowledgements,0);assert.equal(lookup(f.folder,"Renamed"),null);assert.ok(lookup(f.folder,"Source/Empty"));assert.ok(lookup(f.folder,"Source/External empty"));assert.deepEqual(Buffer.from(lookup(f.folder,"Source/Child.md").bytes),Buffer.from("\ufeff# Saved child\r\n"));assert.equal(Buffer.from(lookup(f.folder,"Outside.md").bytes).toString(),"[[Source/Child]]\r\n");assert.equal(f.log.saved,0);
});

function mixedRename(f,paths,decide=async()=>true){
 Object.assign(f.workspace,{windows:[],registeredViewCreators:{},viewTypeForExtension:()=>null});
 const captured=captureFileMove(f.app,paths.map(path=>f.vault.getAbstractFileByPath(path)),{defaultView:{closed:false},body:{isConnected:true}});assert.ok(captured);
 return new FileRenameOperation(captured,()=>true,decide);
}

function mixedCopy(f, paths, acknowledged = () => {}) {
  Object.assign(f.workspace, { windows: [], registeredViewCreators: {}, viewTypeForExtension: () => null });
  const captured = captureFileMove(f.app, paths.map(path => f.vault.getAbstractFileByPath(path)), { defaultView: { closed: false }, body: { isConnected: true } });
  assert.ok(captured); return new FileCopyOperation(captured, () => true, acknowledged);
}

test("real mixed copy destination review reserves collision names and preserves raw originals, empty trees and dirty peers", async () => {
  const bytes = Buffer.from([255, 0, 254, 13, 10]), f = await fixture({ "Tree/Child.md": "\ufeffsaved child\r\n", "Tree/Raw.bin": bytes, "Saved.md": "\ufeffsaved note\r\n", "Raw.bin": bytes, "Dest/Saved.md": "existing\r\n", "Peer.md": "stored peer\r\n" });
  await lookup(f.folder, "Tree").getDirectoryHandle("Empty", { create: true }); await f.vault.refresh(); const source = f.vault.getFolderByPath("Tree"), note = f.vault.getFileByPath("Saved.md"), peer = { dirty: true, text: "Unwritten peer" }; f.workspace.sessions.set("Peer.md", peer); f.workspace.hasUnsavedChanges = true;
  const operation = mixedCopy(f, ["Tree", "Tree/Child.md", "Saved.md", "Raw.bin"]), review = await operation.review("Dest");
  assert.deepEqual(review.items.map(item => item.to), ["Dest/Tree", "Dest/Saved 1.md", "Dest/Raw.bin"]); assert.equal(lookup(f.folder, "Dest/Tree"), null);
  assert.equal((await operation.confirm("Dest")).error, null); assert.equal(operation.completed.size, 3);
  assert.equal(f.vault.getFolderByPath("Tree"), source); assert.equal(f.vault.getFileByPath("Saved.md"), note); assert.notEqual(f.vault.getFolderByPath("Dest/Tree"), source);
  assert.deepEqual(Buffer.from(lookup(f.folder, "Dest/Tree/Raw.bin").bytes), bytes); assert.deepEqual(Buffer.from(lookup(f.folder, "Dest/Raw.bin").bytes), bytes);
  assert.equal(Buffer.from(lookup(f.folder, "Dest/Tree/Child.md").bytes).toString(), "\ufeffsaved child\r\n"); assert.equal(Buffer.from(lookup(f.folder, "Dest/Saved 1.md").bytes).toString(), "\ufeffsaved note\r\n"); assert.equal(Buffer.from(lookup(f.folder, "Dest/Saved.md").bytes).toString(), "existing\r\n"); assert.ok(lookup(f.folder, "Dest/Tree/Empty")); assert.equal(f.workspace.sessions.get("Peer.md"), peer); assert.equal(f.log.saved, 0);
});

test("real mixed copies reserve distinct root names for equal basenames and same-parent originals", async () => {
  const f = await fixture({ "A/Same.md": "first\r\n", "B/Same.md": "second\n", "Same.md": "existing\r\n" }), operation = mixedCopy(f, ["A/Same.md", "B/Same.md", "Same.md"]);
  const review = await operation.review("/"); assert.deepEqual(review.items.map(item => item.to), ["Same 1.md", "Same 2.md", "Same 3.md"]);
  assert.equal((await operation.confirm("/")).error, null); for (const [path, content] of [["Same 1.md", "first\r\n"], ["Same 2.md", "second\n"], ["Same 3.md", "existing\r\n"]]) assert.equal(Buffer.from(lookup(f.folder, path).bytes).toString(), content); assert.equal(f.log.saved, 0);
});

test("real mixed copy creates a reviewed missing nested destination only on confirmation", async () => {
  const f = await fixture({ "Source.md": "\ufeffsaved\r\n", "Raw.bin": Buffer.from([0, 255]) }), operation = mixedCopy(f, ["Source.md", "Raw.bin"]);
  await operation.review("New/Nested", true); assert.equal(lookup(f.folder, "New"), null);
  const result = await operation.confirm("New/Nested", true); assert.equal(result.error, null); assert.deepEqual(operation.created, ["New/Nested"]); assert.equal(Buffer.from(lookup(f.folder, "New/Nested/Source.md").bytes).toString(), "\ufeffsaved\r\n"); assert.deepEqual(Buffer.from(lookup(f.folder, "New/Nested/Raw.bin").bytes), Buffer.from([0, 255])); assert.equal(f.log.saved, 0);
});

test("real mixed copy keeps post-acknowledgement outcomes before create consumers and retries only unfinished roots", async () => {
  const f = await fixture({ "First.md": "first\r\n", "Second.bin": Buffer.from([255, 0]), "Dest/Keep.md": "keep" }), operation = mixedCopy(f, ["First.md", "Second.bin"]), calls = [], copy = f.app.fileManager.copyReviewedEntry.bind(f.app.fileManager); let denyConsumer = true;
  f.app.fileManager.copyReviewedEntry = (...args) => { calls.push(args[0].path); return copy(...args); };
  f.vault.on("create", file => { if (file.path === "Dest/First.md") { assert.equal(operation.completed.size, 1, "The operation records the real receipt before consumer callbacks"); if (denyConsumer) throw Error("Declared create consumer refusal after real acknowledgement"); } });
  await operation.review("Dest"); const first = await operation.confirm("Dest"); assert.equal(first.completed.length, 1); assert.equal(first.remaining, 1); assert.ok(first.error); assert.ok(lookup(f.folder, "Dest/First.md")); assert.equal(lookup(f.folder, "Dest/Second.bin"), null); denyConsumer = false;
  assert.equal((await operation.confirm("Dest")).error, null); assert.deepEqual(calls, ["First.md", "Second.bin"]); assert.deepEqual(Buffer.from(lookup(f.folder, "Dest/Second.bin").bytes), Buffer.from([255, 0])); assert.equal(f.log.saved, 0);
});

test("real mixed copy retries only the final refused binary with its original fixed name", async () => {
  const f = await fixture({ "First.md": "first\r\n", "Raw.bin": Buffer.from([255, 0]), "Dest/Raw.bin": "occupied" }), operation = mixedCopy(f, ["First.md", "Raw.bin"]), calls = [], copy = f.app.fileManager.copyReviewedEntry.bind(f.app.fileManager); let deny = true;
  f.app.fileManager.copyReviewedEntry = async (...args) => { calls.push([args[0].path, args[1]]); if (deny && args[0].path === "Raw.bin") throw Error("Declared final binary refusal before storage"); return copy(...args); };
  await operation.review("Dest"); const first = await operation.confirm("Dest"); assert.equal(first.completed.length, 1); assert.equal(first.remaining, 1); assert.match(first.error, /final binary refusal/); await assert.rejects(operation.review("/"), /fixed remaining destinations/); deny = false;
  // A refused attempt to choose another folder cannot silently reserve new names or erase the retained plan.
  await operation.review("Dest"); assert.equal((await operation.confirm("Dest")).error, null); assert.deepEqual(calls, [["First.md", "Dest/First.md"], ["Raw.bin", "Dest/Raw 1.bin"], ["Raw.bin", "Dest/Raw 1.bin"]]); assert.equal(Buffer.from(lookup(f.folder, "Dest/Raw.bin").bytes).toString(), "occupied");
});

test("real mixed copy refuses a changed later folder before publishing an earlier selected file", async () => {
  const f = await fixture({ "First.bin": Buffer.from([255, 0]), "Later/A.md": "saved\r\n", "Dest/Keep.md": "keep" }), operation = mixedCopy(f, ["First.bin", "Later"]), copy = f.app.fileManager.copyReviewedEntry.bind(f.app.fileManager); let calls = 0;
  f.app.fileManager.copyReviewedEntry = (...args) => { calls++; return copy(...args); }; await operation.review("Dest"); await lookup(f.folder, "Later").getDirectoryHandle("External empty", { create: true }); await f.vault.refresh();
  const result = await operation.confirm("Dest"); assert.ok(result.error); assert.equal(result.completed.length, 0); assert.equal(calls, 0); assert.equal(lookup(f.folder, "Dest/First.bin"), null); assert.equal(lookup(f.folder, "Dest/Later"), null); assert.ok(lookup(f.folder, "Later/External empty"));
});

test("real mixed copy retires a lost acknowledgement and retains both complete physical locations without replay", async () => {
  const bytes = Buffer.from([0, 255, 13, 10]), f = await fixture({ "Tree/A.md": "\ufeffsaved\r\n", "Tree/Raw.bin": bytes, "Dest/Keep.md": "keep" }), operation = mixedCopy(f, ["Tree"]), request = f.host.request.bind(f.host); let copies = 0;
  f.host.request = async (endpoint, method, ...rest) => { const response = await request(endpoint, method, ...rest); if (endpoint === "/api/files/copy" && method === "POST") { copies++; assert.equal(response.status, 200); return { status: 500, error: "Declared lost successful copy acknowledgement" }; } return response; };
  await operation.review("Dest"); const result = await operation.confirm("Dest"); assert.equal(result.completed.length, 0); assert.equal(result.retired, true); assert.match(result.error, /unconfirmed.*Tree.*Dest\/Tree/); assert.doesNotMatch(result.error, /Host 500/);
  // FileManager may refresh the real physical inventory after a failed response. Observation does not invent a receipt.
  assert.equal(operation.completed.size, 0); const observed = f.vault.getFolderByPath("Dest/Tree"); if (observed) assert.notEqual(observed, f.vault.getFolderByPath("Tree"));
  for (const path of ["Tree/Raw.bin", "Dest/Tree/Raw.bin"]) assert.deepEqual(Buffer.from(lookup(f.folder, path).bytes), bytes); assert.equal((await operation.confirm("Dest")).retired, true); assert.equal(copies, 1); assert.equal(f.log.saved, 0);
});
const mixedRenameOptions={find:"",replace:"",prefix:"Renamed ",suffix:""};

test("real mixed rename keeps raw bytes, empty folders and acknowledged roots while retrying only an unfinished binary",async()=>{
 const raw=Buffer.from([255,0,254,13,10]),f=await fixture({"Tree/Child.md":"\ufeffsaved child\r\n","Tree/Raw.bin":raw,"Saved.md":"\ufeffsaved note\r\n","Raw.fixturebin":raw,"Peer.md":"stored peer\r\n"});
 await lookup(f.folder,"Tree").getDirectoryHandle("Empty",{create:true});await f.vault.refresh();const original=f.vault.getFolderByPath("Tree"),child=f.vault.getFileByPath("Tree/Child.md"),note=f.vault.getFileByPath("Saved.md"),draft={dirty:true,text:"unwritten independent peer"};f.workspace.sessions.set("Peer.md",draft);f.workspace.hasUnsavedChanges=true;
 const operation=mixedRename(f,["Tree","Tree/Child.md","Saved.md","Raw.fixturebin"]),calls=[],move=f.app.fileManager.moveReviewedEntry.bind(f.app.fileManager);let deny=true;
 f.app.fileManager.moveReviewedEntry=async(...args)=>{calls.push(args[0].path);if(deny&&args[0].path==="Raw.fixturebin")throw Error("Declared final binary refusal before storage");return move(...args)};
 await operation.review(mixedRenameOptions,false);const first=await operation.confirm(mixedRenameOptions,false);assert.equal(first.completed.length,2);assert.equal(first.remaining,1);assert.match(first.error,/Declared final binary refusal/);assert.equal(f.vault.getFolderByPath("Renamed Tree"),original);assert.equal(f.vault.getFileByPath("Renamed Tree/Child.md"),child);assert.equal(f.vault.getFileByPath("Renamed Saved.md"),note);deny=false;assert.equal((await operation.confirm(mixedRenameOptions,false)).error,null);
 assert.deepEqual(calls,["Tree","Saved.md","Raw.fixturebin","Raw.fixturebin"]);assert.deepEqual(Buffer.from(lookup(f.folder,"Renamed Tree/Raw.bin").bytes),raw);assert.deepEqual(Buffer.from(lookup(f.folder,"Renamed Raw.fixturebin").bytes),raw);assert.deepEqual(Buffer.from(lookup(f.folder,"Renamed Tree/Child.md").bytes),Buffer.from("\ufeffsaved child\r\n"));assert.deepEqual(Buffer.from(lookup(f.folder,"Renamed Saved.md").bytes),Buffer.from("\ufeffsaved note\r\n"));assert.equal(lookup(f.folder,"Renamed Tree/Empty").kind,"directory");assert.equal(f.workspace.sessions.get("Peer.md"),draft);assert.equal(draft.dirty,true);assert.equal(f.log.saved,0);
});

test("real mixed folder renames adopt only acknowledged reference versions in later selected folders",async()=>{
 const f=await fixture({"First/a.md":"\ufeff[[Second/b]]\r\n","Second/b.md":"\ufeff[[First/a]]\r\n","Outside.md":"[[First/a]] [[Second/b]]\r\n","First/Raw.bin":Buffer.from([255,0])}),operation=mixedRename(f,["First","Second"]),first=f.vault.getFolderByPath("First"),second=f.vault.getFolderByPath("Second");
 await operation.review(mixedRenameOptions,true);const result=await operation.confirm(mixedRenameOptions,true);assert.equal(result.error,null);assert.equal(result.completed.length,2);assert.equal(f.vault.getFolderByPath("Renamed First"),first);assert.equal(f.vault.getFolderByPath("Renamed Second"),second);assert.equal(Buffer.from(lookup(f.folder,"Renamed First/a.md").bytes).toString(),"\ufeff[[Renamed Second/b]]\r\n");assert.equal(Buffer.from(lookup(f.folder,"Renamed Second/b.md").bytes).toString(),"\ufeff[[Renamed First/a]]\r\n");assert.equal(Buffer.from(lookup(f.folder,"Outside.md").bytes).toString(),"[[Renamed First/a]] [[Renamed Second/b]]\r\n");assert.deepEqual(Buffer.from(lookup(f.folder,"Renamed First/Raw.bin").bytes),Buffer.from([255,0]));assert.equal(f.log.saved,0);
});

test("real mixed rename retains dirty incoming references until link updates are explicitly turned off",async()=>{
 const f=await fixture({"Source/a.md":"saved\r\n","Outside.md":"[[Source/a]]\r\n"}),draft={dirty:true,text:"[[Source/a]]\r\nUnwritten draft"},operation=mixedRename(f,["Source"]);f.workspace.sessions.set("Outside.md",draft);f.workspace.hasUnsavedChanges=true;
 await operation.review(mixedRenameOptions,true);const refused=await operation.confirm(mixedRenameOptions,true);assert.ok(refused.error);assert.equal(refused.completed.length,0);assert.ok(lookup(f.folder,"Source/a.md"));assert.equal(lookup(f.folder,"Renamed Source"),null);assert.equal(f.workspace.sessions.get("Outside.md"),draft);assert.equal(draft.dirty,true);
 await operation.review(mixedRenameOptions,false);assert.equal((await operation.confirm(mixedRenameOptions,false)).error,null);assert.ok(lookup(f.folder,"Renamed Source/a.md"));assert.equal(Buffer.from(lookup(f.folder,"Outside.md").bytes).toString(),"[[Source/a]]\r\n");assert.equal(f.workspace.sessions.get("Outside.md"),draft);assert.equal(f.log.saved,0);
});

test("real mixed rename retires an unconfirmed partial folder copy without removing unknown destinations or replaying storage",async()=>{
 const f=await fixture({"Tree/A.md":"\ufeffa\r\n","Tree/Sub/Raw.bin":Buffer.from([255,0])}),operation=mixedRename(f,["Tree"]),move=f.app.fileManager.moveReviewedEntry.bind(f.app.fileManager);let calls=0;f.app.fileManager.moveReviewedEntry=(...args)=>{calls++;return move(...args)};lookup(f.folder,"Tree/Sub").failRemove="Raw.bin";
 await operation.review(mixedRenameOptions,false);const result=await operation.confirm(mixedRenameOptions,false);assert.equal(result.retired,true);assert.equal(result.completed.length,0);assert.match(result.error,/Both locations are retained/);assert.match(result.error,/outcome is unconfirmed/);assert.equal(lookup(f.folder,"Tree/A.md"),null);assert.deepEqual(Buffer.from(lookup(f.folder,"Tree/Sub/Raw.bin").bytes),Buffer.from([255,0]));assert.deepEqual(Buffer.from(lookup(f.folder,"Renamed Tree/A.md").bytes),Buffer.from("\ufeffa\r\n"));assert.deepEqual(Buffer.from(lookup(f.folder,"Renamed Tree/Sub/Raw.bin").bytes),Buffer.from([255,0]));await operation.confirm(mixedRenameOptions,false);assert.equal(calls,1);assert.equal(f.log.saved,0);
});

test("browser reviewed folder directories are rechecked after reference writes and rollback only their own edits",async()=>{
 const original="\ufeff[[Source/a]]\r\n",f=await fixture({"Source/a.md":"source\r\n","Outside.md":original}),source=f.vault.getFolderByPath("Source"),manifest=await f.vault.folderManifest(source),outside=lookup(f.folder,"Outside.md"),set=outside.set.bind(outside);let injected=false;
 outside.set=value=>{set(value);if(!injected){injected=true;lookup(f.folder,"Source").child("External empty","directory",true)}};
 await assert.rejects(f.app.fileManager.moveReviewedEntry(source,"Renamed",{manifest,folders:[],current:()=>true,acknowledged:()=>assert.fail("The changed tree must not be acknowledged")},async()=>true),/descendant folders|folder.*changed/i);
 assert.equal(injected,true);assert.equal(lookup(f.folder,"Renamed"),null);assert.ok(lookup(f.folder,"Source/External empty"));assert.equal(Buffer.from(lookup(f.folder,"Outside.md").bytes).toString(),original);assert.equal(f.log.saved,0);
});

test("read-only mixed rename and invalid link flags refuse before any writer or source preparation",async()=>{
 const f=await fixture({"Source/a.md":"saved\r\n","Raw.bin":Buffer.from([0,255])}),operation=mixedRename(f,["Source","Raw.bin"]),move=f.app.fileManager.moveReviewedEntry.bind(f.app.fileManager);let calls=0;f.app.fileManager.moveReviewedEntry=(...args)=>{calls++;return move(...args)};f.vault.readOnly=true;await assert.rejects(operation.review(mixedRenameOptions,false),/changed/);assert.equal(calls,0);f.vault.readOnly=false;
 await assert.rejects(move(f.vault.getFileByPath("Raw.bin"),"New.bin",{current:()=>true,version:"unused",acknowledged:()=>assert.fail("No invalid-flag acknowledgement")},async()=>true,"false"),/whether to update links/);assert.ok(lookup(f.folder,"Raw.bin"));assert.equal(lookup(f.folder,"New.bin"),null);assert.equal(f.log.saved,0);
});
