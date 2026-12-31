import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Folder, DiskFile, lookup, put, snapshotTree } from "./trash-file-fixture.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const raw = new Uint8Array([0, 255, 254, 128, 13, 10, 0, 42]), note = "\ufeff# Retained Ω\r\n\r\nExact 😀 bytes\r\n";
let directory, feature, current, override, requests;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime/mixed-trash-tests-"));
  const output = join(directory, "feature.mjs");
  await build({ stdin: { contents: 'export {BrowserVault} from "./client/browser-vault"; export {Vault,TFolder} from "./client/vault"; export {FileManager} from "./client/file-manager"; export {configureBrowserHost} from "./client/contracts"; export {parseMarkdown} from "./client/markdown"; export * from "./client/trash-recovery-model"; export * from "./client/trash-recovery";', loader: "ts", resolveDir: root }, outfile: output, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent" });
  feature = await import(pathToFileURL(output).href);
  feature.configureBrowserHost({ request: async (...args) => { requests.push(args); return override ? override(...args) : current.request(...args); }, chooseDirectory: async () => null, getVaultChoices: () => ({}) });
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/mixed-trash-tests-[^/]+$/); await rm(directory, { recursive: true, force: true }); } });

async function fixture({ empty = false } = {}) {
  const folder = new Folder("Mixed trash fixture"); await folder.getDirectoryHandle("Restored", { create: true });
  await put(folder, "Independent.md", "# Independent\r\n");
  if (!empty) { await put(folder, ".trash/Note.md", note); await put(folder, ".trash/Raw Ω.bin", raw); await put(folder, ".trash/Tree Ω/Nested/child.bin", raw); await put(folder, ".trash/Tree Ω/Child.md", note); await folder.getDirectoryHandle(".trash").then(t => t.getDirectoryHandle("Tree Ω")).then(t => t.getDirectoryHandle("Empty", { create: true })); }
  const records = new Map(), host = new feature.BrowserVault([], ["file-explorer"], { list: async () => [...records.values()], put: async item => records.set(item.id, item) });
  await host.initialize(); const id = await host.select(folder); await host.request("/api/vault/open", "POST", { path: id }); current = host; override = null; requests = [];
  const app = { changingVault: false, core: { busy: false, isEnabled: name => name === "file-explorer" } };
  const workspace = { layoutReady: true, isChangingFiles: false, isChangingLayout: false, hasUnsavedChanges: false, sessions: new Map(), leaves: () => [], trigger() {}, track: value => value,
    async withFileMutation(action) { this.isChangingFiles = true; try { return await action(); } finally { this.isChangingFiles = false; } } };
  const vault = new feature.Vault(async () => { if (app.cleanupFailure) throw Error("Declared post-ack consumer failure"); });
  app.vault = vault; app.workspace = workspace; vault.setSnapshot((await host.request("/api/vault")).value);
  let documents = [];
  app.metadataCache = { refresh: async () => { await vault.refresh(); documents = []; for (const file of vault.getMarkdownFiles()) { const document = await vault.readDocument(file.path); documents.push({ document, text: document.content, cache: feature.parseMarkdown(document.content) }); } }, pause: async () => {}, resume() {}, getDocument: path => documents.find(d => d.document.file.path === path), getDocuments: () => documents };
  app.saveAll = async () => { throw Error("Independent dirty editors must not be saved"); }; app.notifyEditor = async () => {};
  app.fileManager = new feature.FileManager(app); await app.metadataCache.refresh(); requests = []; folder.audit.length = 0;
  return { app, workspace, vault, host, folder, id, list: () => vault.listTrashItems(), snapshot: () => snapshotTree(folder), requests: () => [...requests], setOverride: value => override = value,
    async nativeBoundary() {
      // Declared native reply/writer boundary for client sequencing. Native physical
      // identities/bytes are independently exercised in mixed-trash-recovery-host.
      Object.defineProperty(vault, "supportsTrashRestore", { value: true });
      const reviews = new Map(), calls = []; let serial = 0;
      override = async (path, method, data) => {
        if (path === "/api/files/trash/items/review") {
          const items = [];
          for (const entry of data.entries) { const result = await host.request("/api/files/trash/items/inspect?" + new URLSearchParams({ root: id, path: entry.path, token: entry.token })); assert.equal(result.status, 200); const i = result.value; items.push({ trashPath: entry.path, newPath: (data.folder === "/" ? "" : data.folder + "/") + i.entry.name, kind: i.entry.kind, version: i.version, files: i.files, folders: i.folders }); }
          const review = { root: id, token: "declared-native-" + ++serial, folder: data.folder, items }; reviews.set(review.token, review); return { status: 200, value: review };
        }
        if (path === "/api/files/trash/items/restore") {
          const review = reviews.get(data.token), item = review?.items.find(i => i.trashPath === data.path); assert.ok(item);
          calls.push(item.trashPath); const sourceParts = item.trashPath.split("/"), targetParts = item.newPath.split("/");
          const sourceParent = sourceParts.slice(0,-1).reduce((p,n) => p.children.get(n), folder), targetParent = targetParts.slice(0,-1).reduce((p,n) => p.children.get(n), folder);
          assert.ok(!targetParent.children.has(targetParts.at(-1))); const node = sourceParent.children.get(sourceParts.at(-1)); assert.ok(node); sourceParent.children.delete(sourceParts.at(-1)); targetParent.children.set(targetParts.at(-1), node);
          const snapshot = (await host.request("/api/vault")).value;
          const value = { snapshot, trashPath: item.trashPath, newPath: item.newPath, kind: item.kind, version: item.version, files: item.files.map(f => ({ ...f, path: item.newPath + f.path.slice(item.trashPath.length) })), folders: item.folders.map(p => item.newPath + p.slice(item.trashPath.length)) };
          if (app.afterBoundaryMove) await app.afterBoundaryMove(value); return { status: 200, value: app.forgeBoundaryAck ? app.forgeBoundaryAck(value) : value };
        }
        return host.request(path, method, data);
      };
      return { calls, plan: async (entries, owner = () => true) => feature.reviewTrashItems(app, entries, vault.getFolderByPath("Restored"), owner), restore: (plan, owner = () => true) => feature.restoreTrashItems(app, plan, owner) };
    }
  };
}
const noWrites = f => assert.deepEqual(f.folder.audit.filter(([name]) => ["write", "remove", "create-handle"].includes(name)), []);

test("browser mixed listing and complete inspection retain binary files, BOM text and empty directories without writes", async () => {
  const f = await fixture(), before = f.snapshot(), list = await f.list();
  assert.equal(list.canRestore, false); assert.equal(list.maxCopyBytes, 16 * 1024 * 1024); assert.equal(list.maxReviewBytes, 128 * 1024 * 1024);
  assert.deepEqual(list.entries.map(e => [e.name,e.kind]), [["Note.md","file"],["Raw Ω.bin","file"],["Tree Ω","folder"]]);
  for (const entry of list.entries) {
    const inspection = await f.vault.inspectTrashItem(entry); feature.assertTrashItemInspection(inspection,f.id,entry);
    if (entry.kind === "folder") { assert.deepEqual(inspection.folders,[".trash/Tree Ω/Empty",".trash/Tree Ω/Nested"]); assert.deepEqual(inspection.files.map(f=>f.path),[".trash/Tree Ω/Child.md",".trash/Tree Ω/Nested/child.bin"]); }
    else if (entry.name === "Note.md") { assert.equal(inspection.content,note.slice(1)); assert.equal(inspection.hasBom,true); }
    else assert.equal(inspection.content,null);
  }
  assert.deepEqual(f.snapshot(),before); noWrites(f);
});
test("missing browser trash stays missing and returns an honest empty copy-only listing", async () => {
  const f = await fixture({empty:true}), before=f.snapshot(),list=await f.list(); assert.deepEqual(list.entries,[]); assert.equal(list.canRestore,false); assert.equal(lookup(f.folder,".trash"),null); assert.deepEqual(f.snapshot(),before); noWrites(f);
});
test("binary downloads use freshly checked raw bytes instead of reconstructing preview text", async () => {
  const f=await fixture(),list=await f.list(),entry=list.entries.find(e=>e.name.endsWith(".bin")),i=await f.vault.inspectTrashItem(entry),before=f.snapshot();
  assert.deepEqual(await f.vault.readTrashItemCopy(i),raw);
  const md=await f.vault.inspectTrashItem(list.entries.find(e=>e.name==="Note.md"));assert.deepEqual(Buffer.from(await f.vault.readTrashItemCopy({...md,content:"forged preview",hasBom:false})),Buffer.from(note));
  assert.deepEqual(f.snapshot(),before);noWrites(f);
});
test("same-byte root file/folder replacement retires the captured browser handle", async () => {
  for(const kind of["file","folder"]){const f=await fixture(),entry=(await f.list()).entries.find(e=>e.kind===kind);await f.vault.inspectTrashItem(entry);const trash=lookup(f.folder,".trash");if(kind==="file"){const replacement=new DiskFile(entry.name,f.folder.audit);replacement.set(note);trash.children.set(entry.name,replacement)}else{const replacement=new Folder(entry.name,f.folder.audit);await put(replacement,"Child.md",note);await put(replacement,"Nested/child.bin",raw);await replacement.getDirectoryHandle("Empty",{create:true});trash.children.set(entry.name,replacement)}f.folder.audit.length=0;await assert.rejects(f.vault.inspectTrashItem(entry),/replaced/);noWrites(f)}
});
test("changed bytes between inspection and copy refuse without a download or deletion", async () => {
  const f=await fixture(),entry=(await f.list()).entries.find(e=>e.name.endsWith(".bin")),i=await f.vault.inspectTrashItem(entry);lookup(f.folder,entry.path).set(new Uint8Array([3,4,5]));const before=f.snapshot();await assert.rejects(f.vault.readTrashItemCopy(i),/changed/);assert.deepEqual(f.snapshot(),before);noWrites(f);
});
test("a replaced child during an actual file read cannot validate a stale folder inspection", async () => {
  const f=await fixture(),entry=(await f.list()).entries.find(e=>e.kind==="folder"),file=lookup(f.folder,".trash/Tree Ω/Nested/child.bin"),read=file.getFile.bind(file);let changed=false;
  file.getFile=async()=>{const result=await read();if(!changed){changed=true;const original=result.arrayBuffer.bind(result);result.arrayBuffer=async()=>{const data=await original(),replacement=new DiskFile("child.bin",f.folder.audit);replacement.set(raw);lookup(f.folder,".trash/Tree Ω/Nested").children.set("child.bin",replacement);return data}}return result};
  await assert.rejects(f.vault.inspectTrashItem(entry),/identity changed/);noWrites(f);
});
test("cyclic directories, hidden descendants and ambiguous names refuse complete inspection", async () => {
  for(const kind of["cycle","hidden","case"]){const f=await fixture(),entry=(await f.list()).entries.find(e=>e.kind==="folder"),tree=lookup(f.folder,entry.path);if(kind==="cycle")tree.children.set("Cycle",tree);if(kind==="hidden")await put(tree,".hidden",raw);if(kind==="case")await put(tree,"child.MD",note);f.folder.audit.length=0;await assert.rejects(f.vault.inspectTrashItem(entry));noWrites(f)}
});
test("both client and raw browser review/restore refuse before storage I/O", async () => {
  const f=await fixture(),entry=(await f.list()).entries[0];requests=[];f.folder.audit.length=0;
  await assert.rejects(f.vault.reviewTrashItems([entry],f.vault.getRoot()),e=>e.code==="TRASH_RESTORE_UNAVAILABLE");
  await assert.rejects(f.vault.restoreTrashItem({root:f.id,items:[]},{newPath:"Unwritten.bin"}),e=>e.code==="TRASH_RESTORE_UNAVAILABLE");assert.deepEqual(f.requests(),[]);
  for(const route of["review","restore"]){const r=await f.host.request("/api/files/trash/items/"+route,"POST",{root:f.id});assert.equal(r.status,501)}assert.deepEqual(f.folder.audit,[]);
});
test("read-only typed mixed recovery methods refuse before any adapter transport", async () => {
  const f=await fixture(),entry=(await f.list()).entries[0],i=await f.vault.inspectTrashItem(entry);f.vault.readOnly=true;requests=[];f.folder.audit.length=0;
  for(const invoke of[()=>f.vault.listTrashItems(),()=>f.vault.inspectTrashItem(entry),()=>f.vault.readTrashItemCopy(i),()=>f.vault.reviewTrashItems([entry],f.vault.getRoot()),()=>f.vault.restoreTrashItem({root:f.id,items:[]},{newPath:"Unwritten.md"})])await assert.rejects(invoke,e=>e.code==="VAULT_READ_ONLY");
  assert.deepEqual(f.requests(),[]);assert.deepEqual(f.folder.audit,[]);
});
test("forged copy bytes and changed response roots are rejected before delivery", async () => {
  for(const kind of["bytes","root"]){const f=await fixture(),entry=(await f.list()).entries.find(e=>e.name.endsWith(".bin")),i=await f.vault.inspectTrashItem(entry),before=f.snapshot();f.setOverride(async(...args)=>{const r=await f.host.request(...args);if(args[0].includes("/items/copy?"))return{...r,value:{...r.value,...(kind==="bytes"?{base64:btoa("forged")}:{root:"foreign"})}};return r});await assert.rejects(f.vault.readTrashItemCopy(i));assert.deepEqual(f.snapshot(),before);noWrites(f)}
});
test("complete-tree validators reject omitted ancestors, duplicate paths and fabricated file versions", async () => {
  const f=await fixture(),entry=(await f.list()).entries.find(e=>e.kind==="folder"),i=await f.vault.inspectTrashItem(entry);
  for(const mutate of[value=>value.folders=[],value=>value.files.push({...value.files[0]}),value=>value.files[0].version="bad",value=>value.files[0].path=".obsidian/app.json"]){const value=structuredClone(i);mutate(value);assert.throws(()=>feature.assertTrashItemInspection(value,f.id,entry))}
});
test("literal unsafe/foreign trash roots cannot redirect browser inspection", async () => {
  const f=await fixture(),entry=(await f.list()).entries[0],before=f.snapshot();
  for(const path of[".trash/../Independent.md",".trash/Tree Ω/Child.md",".obsidian/app.json","../Independent.md"]){const r=await f.host.request("/api/files/trash/items/inspect?"+new URLSearchParams({root:f.id,path,token:entry.token}));assert.equal(r.status,409)}
  assert.deepEqual(f.snapshot(),before);noWrites(f);
});
test("actual client restore uses the preserve mutation mode for independent dirty sessions and folder acknowledgements", async () => {
  const f=await fixture(),list=await f.list(),boundary=await f.nativeBoundary(),draft={text:"Independent unsaved draft",undo:["old"]};f.workspace.hasUnsavedChanges=true;f.workspace.sessions.set("Independent.md",draft);const old=f.vault.getFileByPath("Independent.md"),before=Buffer.from(lookup(f.folder,"Independent.md").bytes);
  const plan=await boundary.plan([list.entries.find(e=>e.kind==="folder"),list.entries.find(e=>e.name.endsWith(".bin"))]);const result=await boundary.restore(plan);
  assert.equal(result.error,null);assert.equal(result.restored.length,2);assert.equal(f.workspace.sessions.get("Independent.md"),draft);assert.deepEqual(draft,{text:"Independent unsaved draft",undo:["old"]});assert.equal(f.vault.getFileByPath("Independent.md"),old);assert.deepEqual(Buffer.from(lookup(f.folder,"Independent.md").bytes),before);
  assert.ok(f.vault.getFolderByPath("Restored/Tree Ω/Empty"));assert.deepEqual(lookup(f.folder,"Restored/Raw Ω.bin").bytes,raw);assert.equal(lookup(f.folder,".trash/Raw Ω.bin"),null);
  const count=boundary.calls.length;assert.equal((await boundary.restore(plan)).restored.length,0);assert.equal(boundary.calls.length,count);
});
test("missing-file views under any remaining destination retire the whole group before its first client write", async () => {
  const f=await fixture(),list=await f.list(),boundary=await f.nativeBoundary(),plan=await boundary.plan(list.entries),before=f.snapshot();f.workspace.sessions.set("Restored/Tree Ω/Nested/Missing.md",{draft:true});const result=await boundary.restore(plan);assert.equal(result.restored.length,0);assert.ok(result.error);assert.deepEqual(boundary.calls,[]);assert.deepEqual(f.snapshot(),before);
});
test("a destination rename followed by restoration cannot revive a captured review", async () => {
  const f=await fixture(),list=await f.list(),boundary=await f.nativeBoundary(),plan=await boundary.plan(list.entries),folder=f.vault.getFolderByPath("Restored"),before=f.snapshot();folder.path="Changed";f.vault.trigger("rename",folder,"Restored");folder.path="Restored";f.vault.trigger("rename",folder,"Changed");assert.equal((await boundary.restore(plan)).restored.length,0);assert.deepEqual(boundary.calls,[]);assert.deepEqual(f.snapshot(),before);
});
test("post-ack consumer failure keeps the real first restore and stops all remaining roots", async () => {
  const f=await fixture(),list=await f.list(),boundary=await f.nativeBoundary(),plan=await boundary.plan(list.entries);f.app.afterBoundaryMove=()=>{f.app.cleanupFailure=true};const result=await boundary.restore(plan);assert.equal(result.restored.length,1);assert.equal(result.remaining.length,2);assert.ok(result.error);assert.equal(boundary.calls.length,1);assert.equal(lookup(f.folder,".trash/Note.md"),null);assert.ok(lookup(f.folder,"Restored/Note.md"));assert.ok(lookup(f.folder,".trash/Raw Ω.bin"));
});
test("an acknowledgement mismatch preserves the moved data and never guesses a success or replays", async () => {
  const f=await fixture(),list=await f.list(),boundary=await f.nativeBoundary(),plan=await boundary.plan(list.entries);f.app.forgeBoundaryAck=value=>({...value,version:"0".repeat(64)});const result=await boundary.restore(plan);assert.equal(result.restored.length,0);assert.ok(result.error);assert.equal(boundary.calls.length,1);assert.ok(lookup(f.folder,"Restored/Note.md"));assert.equal(lookup(f.folder,".trash/Note.md"),null);assert.ok(lookup(f.folder,".trash/Raw Ω.bin"));await boundary.restore(plan);assert.equal(boundary.calls.length,1);
});

test("a browser file above the copy cap remains inspectable and refuses client and adapter copies before file I/O", async () => {
  const f=await fixture(),bytes=new Uint8Array(16*1024*1024+1);bytes[0]=255;bytes[bytes.length-1]=128;
  await put(f.folder,".trash/Larger.bin",bytes);const entry=(await f.list()).entries.find(e=>e.name==="Larger.bin"),inspection=await f.vault.inspectTrashItem(entry);assert.equal(inspection.files[0].size,bytes.length);
  requests=[];f.folder.audit.length=0;await assert.rejects(f.vault.readTrashItemCopy(inspection),/16 MiB/);assert.deepEqual(f.requests(),[]);
  const response=await f.host.request("/api/files/trash/items/copy?"+new URLSearchParams({root:f.id,path:entry.path,token:entry.token,version:inspection.version}));assert.equal(response.status,413);assert.deepEqual(f.folder.audit,[]);assert.deepEqual(lookup(f.folder,entry.path).bytes,bytes);
});
