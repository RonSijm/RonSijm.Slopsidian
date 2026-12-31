import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { root } from "./host.mjs";
let directory, api;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/adapter-native-tests-"));
  const file = join(directory, "api.mjs");
  await build({ stdin: { contents: 'export { adapterFullPath, adapterFileUrl } from "./client/adapter-native"; export { Vault, FileSystemAdapter } from "./client/vault";', resolveDir: root }, outfile: file, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent" });
  api = await import(pathToFileURL(file).href);
});
after(async () => { if (directory) await rm(directory, { recursive: true }); });

test("native adapter path helpers preserve drive/UNC/hidden/Unicode paths and escape resource-significant filename characters", () => {
  assert.equal(api.adapterFullPath("C:\\Vault", ".obsidian/Ω #%.json"), "C:\\Vault\\.obsidian\\Ω #%.json");
  assert.equal(api.adapterFileUrl("C:\\Vault\\.obsidian\\Ω #%.json"), "file:///C:/Vault/.obsidian/%CE%A9%20%23%25.json");
  assert.equal(api.adapterFullPath("\\\\server\\share\\Vault", "Nested/File.md"), "\\\\server\\share\\Vault\\Nested\\File.md");
  assert.equal(api.adapterFileUrl("\\\\server\\share\\Vault\\Ω #%.md"), "file://server/share/Vault/%CE%A9%20%23%25.md");
  assert.equal(api.adapterFullPath("C:\\", "/"), "C:\\"); assert.equal(api.adapterFileUrl("C:\\"), "file:///C:/");
  assert.equal(api.adapterFullPath("/tmp/vault", ".hidden/Ω #%.md"), "/tmp/vault/.hidden/Ω #%.md");
  assert.equal(api.adapterFileUrl("/tmp/vault/.hidden/Ω #%.md"), "file:///tmp/vault/.hidden/%CE%A9%20%23%25.md");
  for (const path of ["../escape", "a/../escape", "a/./b", "a//b", "C:/absolute", "a/file:stream", "a/CON", "a/trailing.", "a/trailing ", "a/COM¹", "a/\0bad"]) assert.throws(() => api.adapterFullPath("C:\\Vault", path));
  assert.throws(() => api.adapterFullPath("opaque-root", "/"), /no absolute native/);
});

test("FileSystemAdapter returns mounted names and lexical paths while denying repository roots and static I/O outside Electron", async () => {
  const vault = new api.Vault(async () => {});
  vault.setSnapshot({ root: "C:\\Vault", name: "Vault Ω", files: [], plugins: [] });
  assert.equal(vault.adapter.getName(), "Vault Ω");
  assert.equal(vault.adapter.getFullPath("/"), "C:\\Vault");
  assert.equal(vault.adapter.getFullPath(".obsidian/Ω #%.json"), "C:\\Vault\\.obsidian\\Ω #%.json");
  assert.equal(vault.adapter.getFilePath(".obsidian/Ω #%.json"), "file:///C:/Vault/.obsidian/%CE%A9%20%23%25.json");
  vault.setSnapshot({ root: "github-vault:opaque", name: "Repository", files: [], plugins: [], readOnly: true });
  assert.equal(vault.adapter.getName(), "Repository");
  for (const method of ["getBasePath", "getFullPath", "getFilePath"]) assert.throws(() => vault.adapter[method]("Note.md"), /no local filesystem path/);
  await assert.rejects(api.FileSystemAdapter.readLocalFile("C:\\does-not-get-read.bin"), /require the native Electron host/);
  await assert.rejects(api.FileSystemAdapter.mkdir("C:\\does-not-get-created"), /require the native Electron host/);
});

test("native file URLs normalize extended drive and UNC namespaces without putting the prefix in the URL query", () => {
  const cases = [
    ["\\\\?\\C:\\Vault", ".obsidian/Ω #%.json", "file:///C:/Vault/.obsidian/%CE%A9%20%23%25.json"],
    ["\\\\?\\C:\\", "/", "file:///C:/"],
    ["\\\\?\\UNC\\server\\share\\Vault", "Nested/Ω #%.md", "file://server/share/Vault/Nested/%CE%A9%20%23%25.md"],
    ["\\\\?\\UNC\\server\\share", "/", "file://server/share"],
  ];
  for (const [base, path, expected] of cases) {
    const vault = new api.Vault(async () => {}); vault.setSnapshot({ root: base, name: "Synthetic native mount", files: [], plugins: [] });
    assert.equal(vault.adapter.getBasePath(), base);
    const full = vault.adapter.getFullPath(path); assert.ok(full.startsWith("\\\\?\\"), "OS paths retain their native namespace");
    assert.equal(vault.adapter.getFilePath(path), expected);
    if (process.platform === "win32") assert.equal(vault.adapter.getFilePath(path), pathToFileURL(full).href);
    const url = new URL(vault.adapter.getFilePath(path)); assert.equal(url.search, ""); assert.equal(url.hash, "");
    assert.throws(() => vault.adapter.getFullPath("../escape"), /valid relative/);
    vault.setSnapshot({ root: "github-vault:opaque", name: "Repository", files: [], plugins: [], readOnly: true });
    assert.throws(() => vault.adapter.getFilePath(path), /no local filesystem path/);
  }
});

test("mounted lexical path helpers use the current root and preserve strict root aliases without filesystem capability", () => {
  const vault = new api.Vault(async () => {});
  for (const base of ["C:\\Vault", "D:\\Other", "\\\\server\\share\\Vault"]) {
    vault.setSnapshot({ root: base, name: "Synthetic mount", files: [], plugins: [] });
    for (const alias of ["", "/", "\\"]) assert.equal(vault.adapter.getFullPath(alias), base);
    assert.equal(vault.adapter.getFullPath(".hidden/Raw Ω.txt"), base + "\\.hidden\\Raw Ω.txt");
    assert.throws(() => vault.adapter.getFullPath(".hidden/file:stream"), /valid relative/);
  }
  vault.setSnapshot({ root: null, name: null, files: [], plugins: [] });
  assert.throws(() => vault.adapter.getBasePath(), /Open a vault first/);
});
