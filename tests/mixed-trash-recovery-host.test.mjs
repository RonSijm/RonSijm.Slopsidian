import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { root, startHost } from "./host.mjs";

const binary = Buffer.from([0, 255, 254, 128, 13, 10, 0, 42]);
const note = Buffer.from("\ufeff# Retained Ω\r\n\r\nExact 😀 bytes\r\n");
async function fixture(t) {
  const directory = await mkdtemp(join(root, ".runtime/mixed-trash-host-"));
  for (const path of [".trash", ".trash/Tree Ω/Nested", ".trash/Tree Ω/Empty", "Restored"]) await mkdir(join(directory, path), { recursive: true });
  for (const [path, bytes] of [[".trash/Raw Ω.bin", binary], [".trash/Note.md", note], [".trash/Tree Ω/Nested/child.bin", binary], [".trash/Tree Ω/Child.md", note], ["Independent.md", Buffer.from("# Independent\r\n")]]) await writeFile(join(directory, path), bytes);
  let host;
  t.after(async () => {
    try { if (host) await host.stop(); }
    finally { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/mixed-trash-host-[^/]+$/); await rm(directory, { recursive: true, force: true }); }
  });
  host = await startHost(directory);
  const query = value => new URLSearchParams({ root: directory, ...value }).toString();
  const request = (path, method, body) => host.request(path, method, body);
  return { directory, request, query,
    list: () => request("/api/files/trash/items/list?" + query({})),
    inspect: entry => request("/api/files/trash/items/inspect?" + query({ path: entry.path, token: entry.token })),
    copy: (entry, version) => request("/api/files/trash/items/copy?" + query({ path: entry.path, token: entry.token, version })),
    review: (entries, folder = "Restored") => request("/api/files/trash/items/review", "POST", { root: directory, folder, entries: entries.map(entry => ({ path: entry.path, token: entry.token })) }),
    restore: (review, index) => request("/api/files/trash/items/restore", "POST", { root: directory, token: review.token, path: review.items[index].trashPath }),
  };
}
async function ok(response) {
  const text = await response.text();
  assert.equal(response.status, 200, "Expected mixed recovery endpoint success; received " + response.status + " " + text.slice(0, 1200));
  return JSON.parse(text);
}
async function listed(f) {
  const response = await f.list();
  if (process.platform !== "win32") { assert.equal(response.status, 501); return null; }
  return ok(response);
}

test("native mixed trash inspection includes binary bytes and a complete nested/empty folder manifest while retaining the legacy Markdown API", async t => {
  const f = await fixture(t), list = await listed(f); if (!list) return;
  assert.equal(list.canRestore, true);
  assert.deepEqual(list.entries.map(entry => [entry.name, entry.kind]), [["Note.md", "file"], ["Raw Ω.bin", "file"], ["Tree Ω", "folder"]]);
  const raw = await ok(await f.inspect(list.entries.find(entry => entry.kind === "file" && entry.name.endsWith(".bin"))));
  assert.equal(raw.content, null); assert.equal(raw.files.length, 1); assert.equal(raw.files[0].size, binary.length); assert.match(raw.version, /^[a-f0-9]{64}$/);
  const tree = await ok(await f.inspect(list.entries.find(entry => entry.kind === "folder")));
  assert.deepEqual(tree.files.map(file => file.path), [".trash/Tree Ω/Child.md", ".trash/Tree Ω/Nested/child.bin"]);
  assert.deepEqual(tree.folders, [".trash/Tree Ω/Empty", ".trash/Tree Ω/Nested"]);
  const legacy = await ok(await f.request("/api/files/trash/list?" + f.query({})));
  assert.deepEqual(legacy.entries.map(entry => entry.name), ["Note.md"]);
  assert.deepEqual(await readFile(join(f.directory, ".trash/Raw Ω.bin")), binary);
});

test("native binary copy verifies exact raw bytes and current version without consuming the source", async t => {
  const f = await fixture(t), list = await listed(f); if (!list) return;
  const entry = list.entries.find(e => e.name.endsWith(".bin")), inspected = await ok(await f.inspect(entry));
  const copy = await ok(await f.copy(entry, inspected.version));
  assert.equal(copy.entry.token, entry.token); assert.equal(copy.version, inspected.version);
  assert.deepEqual(Buffer.from(copy.base64, "base64"), binary);
  assert.deepEqual(await readFile(join(f.directory, entry.path)), binary);
  assert.equal((await f.copy(entry, "0".repeat(64))).status, 409);
  const folder = list.entries.find(e => e.kind === "folder");
  assert.equal((await f.copy(folder, "0".repeat(64))).status, 400);
  assert.deepEqual(await readdir(join(f.directory, "Restored")), []);
});

for (const change of ["binary-bytes", "empty-directory", "same-byte-child"]) test("the whole reviewed group refuses before its first move after " + change, async t => {
  const f = await fixture(t), list = await listed(f); if (!list) return;
  const review = await ok(await f.review(list.entries));
  if (change === "binary-bytes") await writeFile(join(f.directory, ".trash/Raw Ω.bin"), Buffer.from([21, 22]));
  if (change === "empty-directory") await mkdir(join(f.directory, ".trash/Tree Ω/Added empty"));
  if (change === "same-byte-child") {
    const path = ".trash/Tree Ω/Nested/child.bin";
    await rename(join(f.directory, path), join(f.directory, "Retained original.bin")); await writeFile(join(f.directory, path), binary);
    const current = await ok(await f.inspect(list.entries.find(e => e.kind === "folder")));
    assert.equal(current.version, review.items.find(e => e.kind === "folder").version, "bytes and directory names stay identical; the physical child identity must refuse");
  }
  const response = await f.restore(review, 0); assert.equal(response.status, 409, await response.text());
  assert.deepEqual(await readdir(join(f.directory, "Restored")), []);
  for (const entry of list.entries) assert.ok(await stat(join(f.directory, entry.path)), "unmoved original " + entry.path);
});

for (const collision of ["file-case", "directory", "folder-as-file"]) test("native mixed recovery refuses late " + collision + " collision without overwrite or merge", async t => {
  const f = await fixture(t), list = await listed(f); if (!list) return;
  const review = await ok(await f.review(list.entries));
  const occupant = collision === "file-case" ? "Restored/raw Ω.BIN" : "Restored/Tree Ω";
  if (collision === "directory") { await mkdir(join(f.directory, occupant)); await writeFile(join(f.directory, occupant, "Keep.bin"), binary); }
  else await writeFile(join(f.directory, occupant), binary);
  assert.equal((await f.restore(review, 0)).status, 409);
  const preserved = collision === "directory" ? join(occupant, "Keep.bin") : occupant;
  assert.deepEqual(await readFile(join(f.directory, preserved)), binary);
  for (const entry of list.entries) assert.ok(await stat(join(f.directory, entry.path)));
  await assert.rejects(stat(join(f.directory, "Restored/Note.md")), { code: "ENOENT" });
});

test("native same-byte trash-root replacement and destination-folder replacement retire the original identities", async t => {
  for (const changed of ["trash", "destination"]) {
    const f = await fixture(t), list = await listed(f); if (!list) return;
    const review = await ok(await f.review(list.entries));
    const source = changed === "trash" ? ".trash" : "Restored";
    await rename(join(f.directory, source), join(f.directory, "Retained directory")); await mkdir(join(f.directory, source));
    if (changed === "trash") {
      await writeFile(join(f.directory, ".trash/Note.md"), note); await writeFile(join(f.directory, ".trash/Raw Ω.bin"), binary);
      await mkdir(join(f.directory, ".trash/Tree Ω/Nested"), { recursive: true }); await mkdir(join(f.directory, ".trash/Tree Ω/Empty"));
      await writeFile(join(f.directory, ".trash/Tree Ω/Nested/child.bin"), binary); await writeFile(join(f.directory, ".trash/Tree Ω/Child.md"), note);
    }
    assert.equal((await f.restore(review, 0)).status, 409);
    assert.deepEqual(await readdir(join(f.directory, "Restored")), []);
    assert.deepEqual(await readFile(join(f.directory, changed === "trash" ? "Retained directory/Note.md" : ".trash/Note.md")), note);
  }
});

test("a later refusal retains the actual first acknowledgement and retires every remaining old review request", async t => {
  const f = await fixture(t), list = await listed(f); if (!list) return;
  const review = await ok(await f.review(list.entries)); const first = await ok(await f.restore(review, 0));
  assert.equal(first.newPath, "Restored/Note.md");
  await writeFile(join(f.directory, "Restored/Raw Ω.bin"), Buffer.from("new occupant"));
  assert.equal((await f.restore(review, 1)).status, 409);
  assert.equal((await f.restore(review, 2)).status, 409);
  assert.deepEqual(await readFile(join(f.directory, "Restored/Note.md")), note);
  assert.deepEqual(await readFile(join(f.directory, ".trash/Raw Ω.bin")), binary);
  assert.deepEqual(await readFile(join(f.directory, ".trash/Tree Ω/Nested/child.bin")), binary);
  assert.equal(await readFile(join(f.directory, "Restored/Raw Ω.bin"), "utf8"), "new occupant");
});

test("native mixed recovery can target the vault root using stored names without touching existing peers", async t => {
  const f = await fixture(t), list = await listed(f); if (!list) return;
  const review = await ok(await f.review([list.entries.find(e => e.kind === "folder")], "/"));
  const restored = await ok(await f.restore(review, 0)); assert.equal(restored.newPath, "Tree Ω");
  assert.ok(restored.snapshot.folders.includes("Tree Ω/Empty"));
  assert.deepEqual(await readFile(join(f.directory, "Tree Ω/Nested/child.bin")), binary);
  assert.equal(await readFile(join(f.directory, "Independent.md"), "utf8"), "# Independent\r\n");
});

test("forged entry/token/root and malformed or duplicate selections refuse without moving originals", async t => {
  const f = await fixture(t), list = await listed(f); if (!list) return;
  const entry = list.entries[0];
  for (const fields of [{ path: "../Independent.md", token: entry.token }, { path: ".obsidian/app.json", token: entry.token }, { path: ".trash/Tree Ω/Child.md", token: entry.token }, { path: entry.path, token: "forged" }, { root: f.directory + "-foreign", path: entry.path, token: entry.token }]) assert.equal((await f.request("/api/files/trash/items/inspect?" + f.query(fields))).status, 409);
  for (const entries of [[], Array(21).fill(entry).map(e => ({ path: e.path, token: e.token })), [null], [{ path: entry.path }], [{ token: entry.token }]]) {
    const response = await f.request("/api/files/trash/items/review", "POST", { root: f.directory, folder: "Restored", entries }); assert.equal(response.status, 400, await response.text());
  }
  assert.equal((await f.review([entry, entry])).status, 400);
  assert.equal((await f.request("/api/files/trash/items/restore", "POST", { root: f.directory, token: null, path: null })).status, 400);
  assert.deepEqual(await readdir(join(f.directory, "Restored")), []);
  assert.deepEqual(await readFile(join(f.directory, ".trash/Note.md")), note);
});

test("hidden and linked descendants cannot be silently omitted from a reviewed folder", async t => {
  for (const kind of ["hidden", "linked"]) {
    const f = await fixture(t), list = await listed(f); if (!list) return;
    if (kind === "hidden") await writeFile(join(f.directory, ".trash/Tree Ω/.hidden"), "retained hidden bytes");
    else {
      await mkdir(join(f.directory, "External fixture")); await writeFile(join(f.directory, "External fixture/Keep.bin"), binary);
      await symlink(join(f.directory, "External fixture"), join(f.directory, ".trash/Tree Ω/Linked"), process.platform === "win32" ? "junction" : "dir");
    }
    const refreshed = await listed(f);
    const response = await f.review(refreshed.entries); assert.notEqual(response.status, 200);
    assert.deepEqual(await readdir(join(f.directory, "Restored")), []);
    assert.deepEqual(await readFile(join(f.directory, ".trash/Tree Ω/Nested/child.bin")), binary);
  }
});

test("invalid-UTF8 Markdown remains an exact recoverable/copyable file without a fabricated text preview", async t => {
  const f = await fixture(t); await writeFile(join(f.directory, ".trash/Invalid.md"), binary);
  const list = await listed(f); if (!list) return;
  const entry = list.entries.find(e => e.name === "Invalid.md"), inspection = await ok(await f.inspect(entry));
  assert.equal(inspection.content, null); assert.equal(inspection.hasBom, false);
  assert.deepEqual(Buffer.from((await ok(await f.copy(entry, inspection.version))).base64, "base64"), binary);
  const review = await ok(await f.review([entry])); await ok(await f.restore(review, 0));
  assert.deepEqual(await readFile(join(f.directory, "Restored/Invalid.md")), binary);
});

test("native reviewed mixed restoration acknowledges exact binary/BOM/CRLF files and complete folder trees without changing independent originals", async t => {
  const f = await fixture(t), list = await listed(f); if (!list) return;
  const before = await readFile(join(f.directory, "Independent.md")), review = await ok(await f.review(list.entries));
  assert.equal(review.items.length, 3);
  assert.deepEqual((await readdir(join(f.directory, "Restored"))), []);
  for (let index = 0; index < review.items.length; index++) {
    const result = await ok(await f.restore(review, index));
    assert.equal(result.trashPath, review.items[index].trashPath); assert.equal(result.newPath, review.items[index].newPath); assert.equal(result.version, review.items[index].version);
    assert.equal(result.kind, review.items[index].kind);
    await assert.rejects(stat(join(f.directory, result.trashPath)), { code: "ENOENT" });
  }
  assert.deepEqual(await readFile(join(f.directory, "Restored/Raw Ω.bin")), binary);
  assert.deepEqual(await readFile(join(f.directory, "Restored/Note.md")), note);
  assert.deepEqual(await readFile(join(f.directory, "Restored/Tree Ω/Nested/child.bin")), binary);
  assert.deepEqual(await readFile(join(f.directory, "Restored/Tree Ω/Child.md")), note);
  assert.deepEqual(await readdir(join(f.directory, "Restored/Tree Ω/Empty")), []);
  assert.deepEqual(await readFile(join(f.directory, "Independent.md")), before);
  assert.equal((await f.restore(review, 0)).status, 409);
});

test("a native file above the download cap restores exact bytes through the reviewed move instead of a copy fallback",async t=>{
  const f=await fixture(t),bytes=Buffer.alloc(16*1024*1024+1,0xab);bytes[bytes.length-1]=0;
  await writeFile(join(f.directory,".trash/Larger.bin"),bytes);const list=await listed(f);if(!list)return;
  const entry=list.entries.find(e=>e.name==="Larger.bin"),inspection=await ok(await f.inspect(entry));assert.equal(inspection.files[0].size,bytes.length);assert.equal((await f.copy(entry,inspection.version)).status,413);
  assert.deepEqual(await readFile(join(f.directory,entry.path)),bytes);const review=await ok(await f.review([entry]));const result=await ok(await f.restore(review,0));assert.equal(result.files[0].version,inspection.version);assert.deepEqual(await readFile(join(f.directory,"Restored/Larger.bin")),bytes);await assert.rejects(stat(join(f.directory,entry.path)),e=>e.code==="ENOENT");
});
