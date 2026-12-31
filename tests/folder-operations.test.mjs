import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { root, startHost } from "./host.mjs";

const version = bytes => createHash("sha256").update(bytes).digest("hex");
const diskPath = (app, path) => join(app.directory, ...path.split("/"));

async function fixture(t) {
  await mkdir(join(root, ".runtime"), { recursive: true });
  const directory = await mkdtemp(join(root, ".runtime", "folder-api-"));
  let host;
  t.after(async () => {
    try { if (host) { await host.stop(); } } finally { await rm(directory, { recursive: true, force: true }); }
  });
  await mkdir(join(directory, ".obsidian"));
  host = await startHost(directory);
  return { directory, request: (...args) => host.request(...args) };
}

async function put(app, path, content) {
  const destination = diskPath(app, path);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, content);
}

async function json(response, status = 200) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}

const exists = path => stat(path).then(() => true, () => false);
const manifest = files => Object.entries(files).map(([path, bytes]) => ({ path, version: version(bytes) }));

const binary = Buffer.from([0, 255, 1, 254, 0, 13, 10, 0x1a]);
const note = Buffer.from("\ufeffNote\r\nwith [[Other]]\r\n", "utf8");

for (const change of ["file bytes", "folder bytes", "empty directories"]) {
  test("reviewed copy binds native " + change + " through actual storage", async t => {
    const app = await fixture(t), folder = change !== "file bytes", path = folder ? "Reviewed" : "Reviewed.bin", newPath = folder ? "Copied" : "Copied.bin";
    const saved = Buffer.from([255, 0, 254, 13, 10]);
    await put(app, folder ? path + "/Raw.bin" : path, saved);
    if (folder) { await mkdir(diskPath(app, path + "/Empty")); }
    const review = folder ? { manifest: manifest({ [path + "/Raw.bin"]: saved }), folders: [path + "/Empty"] } : { version: version(saved) };
    if (change === "empty directories") { await mkdir(diskPath(app, path + "/Added after review")); }
    else { await writeFile(diskPath(app, folder ? path + "/Raw.bin" : path), Buffer.from([1, 2, 3, 4, 5])); }
    const response = await app.request("/api/files/copy", "POST", { root: app.directory, path, newPath, kind: folder ? "folder" : "file", ...review });
    await json(response, 409);
    assert.equal(await exists(diskPath(app, newPath)), false, "A changed reviewed source must not publish a copy");
    assert.equal(await exists(diskPath(app, path)), true);
  });
}

test("native copies preserve stored raw file bytes, source identity and occupied destinations", async t => {
  const app = await fixture(t), invalid = Buffer.from([0xef, 0xbb, 0xbf, 0xff, 13, 10, 0, 0x80]);
  for (const [path, bytes] of [["Original.md", note], ["Invalid.md", invalid], ["photo.bin", binary], ["No extension", Buffer.alloc(0)]]) {
    await put(app, path, bytes);
    const before = await stat(diskPath(app, path));
    const result = await json(await app.request("/api/files/copy", "POST", { root: app.directory, path, newPath: "Copy " + path, kind: "file" }));
    assert.equal(result.sourcePath, path); assert.equal(result.path, "Copy " + path); assert.equal(result.folder, false);
    assert.deepEqual(result.files, ["Copy " + path]); assert.deepEqual(result.folders, []);
    assert.deepEqual(await readFile(diskPath(app, path)), bytes); assert.deepEqual(await readFile(diskPath(app, "Copy " + path)), bytes);
    assert.equal((await stat(diskPath(app, path))).mtimeMs, before.mtimeMs);
    await json(await app.request("/api/files/copy", "POST", { root: app.directory, path, newPath: "COPY " + path, kind: "file" }), 409);
    assert.deepEqual(await readFile(diskPath(app, "Copy " + path)), bytes);
  }
  assert.equal((await readdir(app.directory)).some(path => path.startsWith(".vault-copy-")), false);
});

test("native copies stream files larger than the binary transport limit and reject linked descendants",async t=>{
  const app=await fixture(t),bytes=Buffer.alloc(17*1024*1024,0xa7);bytes[0]=0;bytes[bytes.length-1]=0xff;await put(app,"Large.blob",bytes);
  const result=await json(await app.request("/api/files/copy","POST",{root:app.directory,path:"Large.blob",newPath:"Large 1.blob",kind:"file"}));
  assert.equal(result.snapshot.files.find(file=>file.path==="Large 1.blob").stat.size,bytes.length);assert.equal(version(await readFile(diskPath(app,"Large 1.blob"))),version(bytes));
  await put(app,"Outside/retained.bin",binary);await mkdir(diskPath(app,"Projects"));await symlink(diskPath(app,"Outside"),diskPath(app,"Projects/Link"),"junction");
  await json(await app.request("/api/files/copy","POST",{root:app.directory,path:"Projects",newPath:"Rejected",kind:"folder"}),400);
  assert.equal(await exists(diskPath(app,"Rejected")),false);assert.deepEqual(await readFile(diskPath(app,"Outside/retained.bin")),binary);
});

test("native folder copies retain all descendants and empty folders without moving any source", async t => {
  const app = await fixture(t), files = await populate(app);
  const result = await json(await app.request("/api/files/copy", "POST", { root: app.directory, path: "Projects", newPath: "Projects 1", kind: "folder" }));
  assert.equal(result.folder, true); assert.equal(result.path, "Projects 1");
  for (const [path, bytes] of Object.entries(files)) {
    assert.deepEqual(await readFile(diskPath(app, path)), bytes);
    assert.deepEqual(await readFile(diskPath(app, path.replace("Projects/", "Projects 1/"))), bytes);
  }
  assert.equal((await stat(diskPath(app, "Projects 1/EmptyFolder"))).isDirectory(), true);
  assert.equal(result.snapshot.folders.includes("Projects/EmptyFolder"), true);
  assert.equal(result.snapshot.folders.includes("Projects 1/EmptyFolder"), true);
  assert.deepEqual(result.files.sort(), Object.keys(files).map(path => path.replace("Projects/", "Projects 1/")).sort());
  await put(app, "Projects/.hidden", "keep hidden");
  await json(await app.request("/api/files/copy", "POST", { root: app.directory, path: "Projects", newPath: "Rejected", kind: "folder" }), 409);
  assert.equal(await exists(diskPath(app, "Rejected")), false);
  assert.equal((await readdir(app.directory)).some(path => path.startsWith(".vault-copy-")), false);
});

test("native copy rejects invalid roots, kinds, paths and overlaps, and serializes conflicting destinations", async t => {
  const app = await fixture(t); await put(app, "Source.md", note); await mkdir(diskPath(app, "Empty"));
  const send = body => app.request("/api/files/copy", "POST", { root: app.directory, path: "Source.md", newPath: "Copy.md", kind: "file", ...body });
  for (const [body, status] of [[{ root: "wrong" }, 409], [{ kind: "unknown" }, 400], [{ path: "/" }, 400], [{ path: "../Source.md" }, 400], [{ newPath: "../Outside.md" }, 400], [{ newPath: ".obsidian/copy.md" }, 400], [{ newPath: "SOURCE.md" }, 409], [{ newPath: "Source.md/child.md" }, 409], [{ path: "Empty" }, 400], [{ kind: "folder" }, 400]]) {
    await json(await send(body), status); assert.equal(await exists(diskPath(app, "Copy.md")), false);
  }
  const pair = await Promise.all([send({}), send({})]); assert.deepEqual(pair.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual(await readFile(diskPath(app, "Source.md")), note); assert.deepEqual(await readFile(diskPath(app, "Copy.md")), note);
  const empty = await json(await send({ path: "Empty", newPath: "Empty 1", kind: "folder" }));
  assert.deepEqual(empty.files, []); assert.deepEqual(empty.folders, ["Empty 1"]); assert.deepEqual(await readdir(diskPath(app, "Empty 1")), []);
});

async function populate(app) {
  const files = { "Projects/a.md": note, "Projects/Deep/b.bin": binary, "Projects/Deep/Deeper/c.md": Buffer.from("c") };
  for (const [path, bytes] of Object.entries(files)) { await put(app, path, bytes); }
  await mkdir(diskPath(app, "Projects/EmptyFolder"));
  return files;
}

test("folder rename preserves exact bytes, empty folders and reports descendant moves", async t => {
  const app = await fixture(t);
  const files = await populate(app);
  const result = await json(await app.request("/api/files/folders/rename", "POST", { root: app.directory, path: "Projects", newPath: "Work/Archive", manifest: manifest(files) }));
  assert.equal(result.oldPath, "Projects");
  assert.equal(result.newPath, "Work/Archive");
  assert.deepEqual(result.files.map(file => file.newPath).sort(), ["Work/Archive/Deep/Deeper/c.md", "Work/Archive/Deep/b.bin", "Work/Archive/a.md"].sort());
  assert.ok(result.snapshot.folders.includes("Work/Archive/EmptyFolder"));
  assert.equal(await exists(diskPath(app, "Projects")), false);
  for (const [path, bytes] of Object.entries(files)) {
    assert.deepEqual(await readFile(diskPath(app, path.replace("Projects/", "Work/Archive/"))), bytes);
  }
  assert.deepEqual(await readdir(diskPath(app, ".obsidian")).then(entries => entries.filter(name => name.includes("transactions"))), []);
});

test("folder rename supports case-only renames", async t => {
  const app = await fixture(t);
  const files = await populate(app);
  const result = await json(await app.request("/api/files/folders/rename", "POST", { root: app.directory, path: "Projects", newPath: "projects", manifest: manifest(files) }));
  assert.equal(result.newPath, "projects");
  assert.ok((await readdir(app.directory)).includes("projects"));
  assert.deepEqual(await readFile(diskPath(app, "projects/Deep/b.bin")), binary);
});

test("folder rename refuses occupied destinations, self moves, stale manifests and hidden entries", async t => {
  const app = await fixture(t);
  const files = await populate(app);
  await put(app, "Taken/x.md", "x");
  const base = { root: app.directory, path: "Projects", manifest: manifest(files) };
  await json(await app.request("/api/files/folders/rename", "POST", { ...base, newPath: "Taken" }), 409);
  await json(await app.request("/api/files/folders/rename", "POST", { ...base, newPath: "Projects/Inside" }), 409);
  await json(await app.request("/api/files/folders/rename", "POST", { ...base, newPath: "Projects" }), 400);
  await json(await app.request("/api/files/folders/rename", "POST", { ...base, newPath: "Moved", manifest: manifest(files).slice(1) }), 409);
  await json(await app.request("/api/files/folders/rename", "POST", { ...base, newPath: "Moved", manifest: null }), 428);
  await put(app, "Projects/a.md", "changed externally");
  await json(await app.request("/api/files/folders/rename", "POST", { ...base, newPath: "Moved" }), 409);
  await put(app, "Projects/a.md", note);
  await put(app, "Projects/.hidden", "h");
  await json(await app.request("/api/files/folders/rename", "POST", { ...base, newPath: "Moved" }), 409);
  assert.equal(await exists(diskPath(app, "Moved")), false);
  assert.deepEqual(await readFile(diskPath(app, "Projects/Deep/b.bin")), binary);
  await json(await app.request("/api/files/folders/rename", "POST", { root: app.directory, path: "", newPath: "Everything", manifest: [] }), 400);
});

test("folder rename applies reference edits outside the folder and reverts them when the move fails", async t => {
  const app = await fixture(t);
  const files = await populate(app);
  const outside = Buffer.from("see [[Projects/a]]");
  await put(app, "Outside.md", outside);
  const edit = { path: "Outside.md", version: version(outside), content: "see [[Moved/a]]" };
  const bad = await app.request("/api/files/folders/rename", "POST", { root: app.directory, path: "Projects", newPath: "Moved", manifest: manifest(files), edits: [{ ...edit, path: "Projects/a.md" }] });
  assert.ok(bad.status >= 400);
  assert.deepEqual(await readFile(diskPath(app, "Outside.md")), outside);
  const result = await json(await app.request("/api/files/folders/rename", "POST", { root: app.directory, path: "Projects", newPath: "Moved", manifest: manifest(files), edits: [edit] }));
  assert.equal(result.documents[0].content, "see [[Moved/a]]");
  assert.equal(await readFile(diskPath(app, "Outside.md"), "utf8"), "see [[Moved/a]]");

  // A destination appearing through a blocked parent path must revert the edits.
  const blocked = Buffer.from("see [[Moved/a]]");
  await put(app, "Blocker", "file");
  const failed = await app.request("/api/files/folders/rename", "POST", { root: app.directory, path: "Moved", newPath: "Blocker/Child", manifest: manifest({ "Moved/a.md": note, "Moved/Deep/b.bin": binary, "Moved/Deep/Deeper/c.md": Buffer.from("c") }), edits: [{ path: "Outside.md", version: version(blocked), content: "see [[Blocker/Child/a]]" }] });
  assert.ok(failed.status >= 400);
  assert.deepEqual(await readFile(diskPath(app, "Outside.md")), blocked);
});

test("folder delete removes the exact manifest, refuses root and stale or unknown content", async t => {
  const app = await fixture(t);
  const files = await populate(app);
  await json(await app.request("/api/files/folders/delete", "POST", { root: app.directory, path: "", manifest: [] }), 403);
  await json(await app.request("/api/files/folders/delete", "POST", { root: app.directory, path: "Projects", manifest: null }), 428);
  await json(await app.request("/api/files/folders/delete", "POST", { root: app.directory, path: "Projects", manifest: manifest(files).slice(1) }), 409);
  await put(app, "Projects/Deep/b.bin", Buffer.from([9]));
  await json(await app.request("/api/files/folders/delete", "POST", { root: app.directory, path: "Projects", manifest: manifest(files) }), 409);
  assert.deepEqual(await readFile(diskPath(app, "Projects/a.md")), note);
  await put(app, "Projects/Deep/b.bin", binary);
  const result = await json(await app.request("/api/files/folders/delete", "POST", { root: app.directory, path: "Projects", manifest: manifest(files) }));
  assert.equal(result.path, "Projects");
  assert.equal(result.deletedFiles.length, 3);
  assert.ok(result.deletedFolders.includes("Projects"));
  assert.equal(await exists(diskPath(app, "Projects")), false);
  assert.deepEqual(result.snapshot.folders, []);
  assert.ok(await exists(app.directory));
});

test("modifyBinary replaces bytes only when the version still matches", async t => {
  const app = await fixture(t);
  await put(app, "img.bin", binary);
  const replacement = Buffer.from([1, 2, 3, 0, 255]);
  await json(await app.request("/api/binary", "PUT", { root: app.directory, path: "img.bin", base64: replacement.toString("base64"), version: "stale" }), 409);
  await json(await app.request("/api/binary", "PUT", { root: app.directory, path: "img.bin", base64: replacement.toString("base64") }), 428);
  await json(await app.request("/api/binary", "PUT", { root: app.directory, path: "missing.bin", base64: "AA==", version: version(binary) }), 404);
  await json(await app.request("/api/binary", "PUT", { root: app.directory, path: "img.bin", base64: "not base64", version: version(binary) }), 400);
  assert.deepEqual(await readFile(diskPath(app, "img.bin")), binary);
  const result = await json(await app.request("/api/binary", "PUT", { root: app.directory, path: "img.bin", base64: replacement.toString("base64"), version: version(binary) }));
  assert.equal(result.version, version(replacement));
  assert.deepEqual(await readFile(diskPath(app, "img.bin")), replacement);
});

test("folder rename can rewrite notes inside the moved folder and verifies the rewritten bytes at the destination", async t => {
  const app = await fixture(t);
  const files = await populate(app);
  const rewritten = "Note\r\nwith [[../Other]]\r\n";
  const result = await json(await app.request("/api/files/folders/rename", "POST", { root: app.directory, path: "Projects", newPath: "Work/Archive", manifest: manifest(files), edits: [{ path: "Projects/a.md", version: version(files["Projects/a.md"]), content: rewritten }] }));
  assert.equal(result.documents.length, 1);
  assert.equal(await readFile(diskPath(app, "Work/Archive/a.md"), "utf8"), "\ufeff" + rewritten, "the BOM is preserved");
  assert.deepEqual(await readFile(diskPath(app, "Work/Archive/Deep/b.bin")), binary);
  assert.equal(await exists(diskPath(app, "Projects")), false);
  const stale = await app.request("/api/files/folders/rename", "POST", { root: app.directory, path: "Work/Archive", newPath: "Again", manifest: manifest({ "Work/Archive/a.md": Buffer.from("\ufeff" + rewritten), "Work/Archive/Deep/b.bin": binary, "Work/Archive/Deep/Deeper/c.md": Buffer.from("c") }), edits: [{ path: "Work/Archive/a.md", version: version(files["Projects/a.md"]), content: "x" }] });
  assert.equal(stale.status, 409);
  assert.equal(await readFile(diskPath(app, "Work/Archive/a.md"), "utf8"), "\ufeff" + rewritten);
});

const projectFolders=["Projects/Deep","Projects/Deep/Deeper","Projects/EmptyFolder"];
test("native vault folder trash retains exact raw descendants and empty folders outside the public inventory",async t=>{
 const app=await fixture(t),files=await populate(app);await put(app,"Keep.md","independent\r\n");
 const result=await json(await app.request("/api/files/folders/trash","POST",{root:app.directory,path:"Projects",manifest:manifest(files),folders:projectFolders}));
 assert.equal(result.path,"Projects");assert.equal(result.trashPath,".trash/Projects");assert.deepEqual(result.files.toSorted(),Object.keys(files).toSorted());assert.equal(await exists(diskPath(app,"Projects")),false);
 for(const[path,bytes]of Object.entries(files))assert.deepEqual(await readFile(diskPath(app,result.trashPath+path.slice("Projects".length))),bytes);
 assert.equal((await stat(diskPath(app,result.trashPath+"/EmptyFolder"))).isDirectory(),true);assert.equal(result.snapshot.files.some(f=>f.path.startsWith("Projects/")||f.path.startsWith(".trash/")),false);assert.equal(result.snapshot.folders.some(p=>p.startsWith("Projects")||p.startsWith(".trash/")),false);assert.equal(await readFile(diskPath(app,"Keep.md"),"utf8"),"independent\r\n");
});
test("native folder vault trash allocates an unoccupied stored root without merging or overwriting prior trash",async t=>{
 const app=await fixture(t),files=await populate(app);await put(app,".trash/Projects/Retained.bin",binary);
 const result=await json(await app.request("/api/files/folders/trash","POST",{root:app.directory,path:"Projects",manifest:manifest(files),folders:projectFolders}));assert.match(result.trashPath,/^\.trash\/Projects\.[a-f0-9]{32}$/);assert.deepEqual(await readFile(diskPath(app,".trash/Projects/Retained.bin")),binary);assert.equal(await exists(diskPath(app,result.trashPath+"/Retained.bin")),false);assert.deepEqual(await readFile(diskPath(app,result.trashPath+"/a.md")),note);
});
test("native folder vault trash refuses stale bytes, missing manifests and changed empty directories before removing anything",async t=>{
 const app=await fixture(t),files=await populate(app),request={root:app.directory,path:"Projects",manifest:manifest(files),folders:projectFolders};
 await json(await app.request("/api/files/folders/trash","POST",{...request,folders:null}),428);await json(await app.request("/api/files/folders/trash","POST",{...request,manifest:null}),428);await json(await app.request("/api/files/folders/trash","POST",{...request,folders:projectFolders.slice(1)}),409);
 await mkdir(diskPath(app,"Projects/AddedEmpty"));await json(await app.request("/api/files/folders/trash","POST",request),409);await put(app,"Projects/a.md","new saved bytes\r\n");await json(await app.request("/api/files/folders/trash","POST",{...request,folders:[...projectFolders,"Projects/AddedEmpty"]}),409);assert.equal(await readFile(diskPath(app,"Projects/a.md"),"utf8"),"new saved bytes\r\n");assert.equal(await exists(diskPath(app,".trash")),false);
});
test("native reviewed folder removal includes empty-directory preflight in permanent and supported system-trash modes",async t=>{
 const app=await fixture(t),files=await populate(app);const request={root:app.directory,path:"Projects",manifest:manifest(files),folders:[]};await json(await app.request("/api/files/folders/delete","POST",request),process.platform==="win32"?409:501);await json(await app.request("/api/files/folders/system-trash","POST",request),process.platform==="win32"?409:501);for(const[path,bytes]of Object.entries(files))assert.deepEqual(await readFile(diskPath(app,path)),bytes);
});
test("native folder trash refuses root, hidden entries and linked descendants without following or flattening them",async t=>{
 const app=await fixture(t),files=await populate(app);for(const path of["","/","."])await json(await app.request("/api/files/folders/trash","POST",{root:app.directory,path,manifest:[],folders:[]}),403);
 await put(app,"Projects/.hidden","keep hidden");await json(await app.request("/api/files/folders/trash","POST",{root:app.directory,path:"Projects",manifest:manifest(files),folders:projectFolders}),409);assert.equal(await readFile(diskPath(app,"Projects/.hidden"),"utf8"),"keep hidden");
 const second=await fixture(t);await put(second,"Outside/Keep.bin",binary);await mkdir(diskPath(second,"Linked"));await symlink(diskPath(second,"Outside"),diskPath(second,"Linked/Alias"),"junction");await json(await second.request("/api/files/folders/trash","POST",{root:second.directory,path:"Linked",manifest:[],folders:["Linked/Alias"]}),400);assert.deepEqual(await readFile(diskPath(second,"Outside/Keep.bin")),binary);assert.equal(await exists(diskPath(second,".trash")),false);
});
test("native empty folder trash keeps an empty nested tree and refuses a linked trash destination",async t=>{
 const app=await fixture(t);await mkdir(diskPath(app,"Empty/Sub/Nested"),{recursive:true});const result=await json(await app.request("/api/files/folders/trash","POST",{root:app.directory,path:"Empty",manifest:[],folders:["Empty/Sub","Empty/Sub/Nested"]}));assert.deepEqual(result.files,[]);assert.equal((await stat(diskPath(app,result.trashPath+"/Sub/Nested"))).isDirectory(),true);
 const second=await fixture(t);await put(second,"Outside/Keep.bin",binary);await mkdir(diskPath(second,"Source"));await symlink(diskPath(second,"Outside"),diskPath(second,".trash"),"junction");await json(await second.request("/api/files/folders/trash","POST",{root:second.directory,path:"Source",manifest:[],folders:[]}),400);assert.equal((await stat(diskPath(second,"Source"))).isDirectory(),true);assert.deepEqual(await readFile(diskPath(second,"Outside/Keep.bin")),binary);
});

test("native reviewed folder directories refuse additions before applying any supplied reference edits",async t=>{
 const app=await fixture(t),files=await populate(app),outside=Buffer.from("\ufeff[[Projects/a]]\r\n");await put(app,"Outside.md",outside);await mkdir(diskPath(app,"Projects/External empty"));
 const response=await app.request("/api/files/folders/rename","POST",{root:app.directory,path:"Projects",newPath:"Renamed",manifest:manifest(files),folders:projectFolders,edits:[{path:"Outside.md",version:version(outside),content:"[[Renamed/a]]\r\n"}]});await json(response,409);assert.equal(await exists(diskPath(app,"Renamed")),false);assert.deepEqual(await readFile(diskPath(app,"Outside.md")),outside);for(const[path,bytes]of Object.entries(files))assert.deepEqual(await readFile(diskPath(app,path)),bytes);assert.equal((await stat(diskPath(app,"Projects/External empty"))).isDirectory(),true);
});

test("native reviewed folder directories preserve exact bytes and empty structure on successful and case-only renames",async t=>{
 const app=await fixture(t),files=await populate(app);let result=await json(await app.request("/api/files/folders/rename","POST",{root:app.directory,path:"Projects",newPath:"Renamed",manifest:manifest(files),folders:projectFolders}));assert.equal(result.newPath,"Renamed");assert.equal(await exists(diskPath(app,"Projects")),false);
 const moved=Object.fromEntries(Object.entries(files).map(([path,bytes])=>["Renamed"+path.slice("Projects".length),bytes])),folders=projectFolders.map(path=>"Renamed"+path.slice("Projects".length));for(const[path,bytes]of Object.entries(moved))assert.deepEqual(await readFile(diskPath(app,path)),bytes);assert.equal((await stat(diskPath(app,"Renamed/EmptyFolder"))).isDirectory(),true);
 result=await json(await app.request("/api/files/folders/rename","POST",{root:app.directory,path:"Renamed",newPath:"renamed",manifest:manifest(moved),folders}));assert.equal(result.newPath,"renamed");assert.ok((await readdir(app.directory)).includes("renamed"));assert.deepEqual(await readFile(diskPath(app,"renamed/Deep/b.bin")),binary);assert.equal((await stat(diskPath(app,"renamed/EmptyFolder"))).isDirectory(),true);
});

test("native reviewed folder directories reject missing, duplicate and foreign descendants without changing sources",async t=>{
 const app=await fixture(t),files=await populate(app),base={root:app.directory,path:"Projects",newPath:"Renamed",manifest:manifest(files)};
 for(const[folders,status]of[[[],409],[projectFolders.slice(1),409],[[...projectFolders,projectFolders[0]],428],[[...projectFolders,"Elsewhere/Empty"],428]]){await json(await app.request("/api/files/folders/rename","POST",{...base,folders}),status);assert.equal(await exists(diskPath(app,"Renamed")),false);assert.deepEqual(await readFile(diskPath(app,"Projects/Deep/b.bin")),binary)}
 await json(await app.request("/api/files/folders/rename","POST",{...base,root:"foreign",folders:projectFolders}),409);assert.equal((await stat(diskPath(app,"Projects/EmptyFolder"))).isDirectory(),true);
});
