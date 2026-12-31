import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import moment from "moment";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorLogStub } from "./error-log-stub.mjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
let directory, api;
before(async () => {
  await mkdir(join(repo, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(repo, ".runtime", "property-daily-notes-tests-"));
  const outfile = join(directory, "daily.mjs");
  await build({ stdin: { contents: 'export {CoreNotes,expandTemplate} from "./client/core-notes"; export {TFile,TFolder} from "./client/vault"; export {FileManager} from "./client/file-manager"; export {HostError} from "./client/contracts";', resolveDir: repo, loader: "ts" }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [errorLogStub] });
  api = await import(pathToFileURL(outfile).href);
});
after(async () => {
  if (directory) { assert.match(relative(repo, directory).replaceAll("\\", "/"), /^\.runtime\/property-daily-notes-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

function fixture({ readOnly = false } = {}) {
  const files = new Map(), folders = new Map(), disk = new Map(), calls = [], created = [], opened = [], hooks = {};
  const state = { owned: true, enabled: true }, settings = { folder: "Journal", format: "YYYY-MM-DD", template: "" }, config = { newFileLocation: "root", newFileFolderPath: "Templates" };
  const vault = { rootPath: "fixture", readOnly,
    getFiles: () => [...files.values()], getMarkdownFiles: () => [...files.values()].filter(file => file.extension.toLowerCase() === "md"),
    getAbstractFileByPath: path => folders.get(path) ?? files.get(path) ?? null,
    getRoot: () => folders.get("/"), getFolderByPath: path => folders.get(path) ?? null, getConfig: key => config[key],
    async refresh() { calls.push("refresh"); await hooks.refresh?.(); },
    async read(file) { calls.push("read"); assert.equal(files.get(file.path), file); const text = disk.get(file.path); await hooks.read?.(); return text; },
    async create(path, content) { calls.push("create"); assert.equal(vault.readOnly, false, "read-only never reaches file creation"); await hooks.create?.(path, content); if (files.has(path) || folders.has(path)) throw new api.HostError(409, "already exists"); created.push({ root: vault.rootPath, path, content }); return add(path, content); },
  };
  const app = { vault, changingVault: false,
    core: { isEnabled: id => id === "daily-notes" && state.enabled, state: id => { assert.equal(id, "daily-notes"); return { settings }; } },
    async saveAll() { calls.push("save"); await hooks.save?.(); },
    async openFile(path, mode) { calls.push("open"); assert.ok(files.get(path) instanceof api.TFile); opened.push({ path, mode, root: vault.rootPath }); await hooks.open?.(); },
  };
  function add(path, text = "existing") {
    const name = path.split("/").at(-1), extension = name.split(".").at(-1), basename = name.slice(0, -(extension.length + 1));
    const file = new api.TFile(vault, { path, name, basename, extension, stat: { size: text.length, ctime: 0, mtime: 0 } }); files.set(path, file); disk.set(path, text); return file;
  }
  const root = new api.TFolder(vault, "/"); folders.set("", root); folders.set("/", root);
  for (const path of ["Journal", "Templates"]) folders.set(path, new api.TFolder(vault, path));
  app.fileManager = new api.FileManager(app);
  const notes = new api.CoreNotes(app), current = () => state.owned;
  return { app, vault, files, folders, disk, calls, created, opened, hooks, state, settings, config, notes, add, current };
}

test("a property date resolves its own configured local calendar path without writes or today's clock", () => {
  const f = fixture(); f.settings.format = "YYYY/MM/[day-]DD";
  assert.equal(f.notes.dailyNotePath("2028-02-29"), "Journal/2028/02/day-29.md");
  assert.equal(f.notes.dailyNotePath("0001-01-01"), "Journal/0001/01/day-01.md");
  assert.equal(f.notes.dailyNotePath("9999-12-31"), "Journal/9999/12/day-31.md");
  for (const date of ["0000-01-01", "10000-01-01", "2027-02-29", "2028-02-30", "2028-2-29", "2028-02-29T00:00", "02/29/2028", null, {}, ""]) assert.equal(f.notes.dailyNotePath(date), null);
  assert.deepEqual(f.calls, []); assert.deepEqual(f.created, []);
});

test("chosen dates use real daily-note folder, format and template expansion with exact template bytes", async () => {
  const f = fixture(); f.settings.format = "[day-]YYYY-MM-DD"; f.settings.template = "Templates/Daily";
  const template = "\ufeff# {{title}}\r\nDate {{date}} time {{time}}\r\n{{date:YYYY/MM/DD}} λ 😀\r\n";
  f.add("Templates/Daily.md", template);
  await f.notes.openDailyDate("2028-02-29", "tab", f.current);
  assert.deepEqual(f.created, [{ root: "fixture", path: "Journal/day-2028-02-29.md", content: "\ufeff# day-2028-02-29\r\nDate 2028-02-29 time 00:00\r\n2028/02/29 λ 😀\r\n" }]);
  assert.equal(f.disk.get("Templates/Daily.md"), template); assert.deepEqual(f.opened, [{ root: "fixture", path: "Journal/day-2028-02-29.md", mode: "tab" }]);
  assert.deepEqual(f.calls, ["save", "refresh", "read", "create", "open"]);
});

test("today's existing command still samples the current day after save and refresh", async t => {
  const f = fixture(), original = moment.now; let now = moment("2028-02-28T23:59:59").valueOf(); moment.now = () => now;
  t.after(() => { moment.now = original; });
  f.hooks.save = () => { now = moment("2028-02-29T00:00:01").valueOf(); };
  await f.notes.openDaily(); assert.equal(f.created[0].path, "Journal/2028-02-29.md"); assert.equal(f.opened[0].mode, false);
});

test("startup resolves today's real daily target without saving unrelated drafts or navigating", async t => {
  const f = fixture(), original = moment.now, timestamp = moment("2028-02-29T12:34:56").valueOf(); moment.now = () => timestamp;
  t.after(() => { moment.now = original; });
  f.settings.template = "Templates/Daily"; f.add("Templates/Daily.md", "# {{title}}\r\n{{date}} Ω\r\n");
  f.app.saveAll = async () => { throw Error("A startup target must not save unrelated manual drafts"); };
  const target = await f.notes.resolveStartupDaily(f.current);
  assert.equal(target, f.files.get("Journal/2028-02-29.md"));
  assert.deepEqual(f.calls, ["refresh", "read", "create"]); assert.deepEqual(f.opened, []);
  assert.equal(f.disk.get("Templates/Daily.md"), "# {{title}}\r\n{{date}} Ω\r\n");
  assert.equal(f.created[0].content, "# 2028-02-29\r\n2028-02-29 Ω\r\n");
});

test("read-only startup daily resolution opens no writes and returns only an existing actual file", async t => {
  const f = fixture({ readOnly: true }), original = moment.now, timestamp = moment("2028-02-29T12:34:56").valueOf(); moment.now = () => timestamp;
  t.after(() => { moment.now = original; }); const actual = f.add("Journal/2028-02-29.MD", "retained\r\n");
  assert.equal(await f.notes.resolveStartupDaily(f.current), actual); assert.deepEqual(f.calls, []); assert.deepEqual(f.opened, []);
  f.files.delete(actual.path);
  await assert.rejects(f.notes.resolveStartupDaily(f.current), /read-only/);
  assert.deepEqual(f.calls, []); assert.deepEqual(f.created, []);
});

test("startup daily resolution refuses a retired template owner before creation and navigation", async t => {
  const f = fixture(), original = moment.now, timestamp = moment("2028-02-29T12:34:56").valueOf(); moment.now = () => timestamp;
  t.after(() => { moment.now = original; }); f.settings.template = "Templates/Daily"; f.add("Templates/Daily.md", "{{title}}");
  f.hooks.read = () => { f.state.owned = false; };
  await assert.rejects(f.notes.resolveStartupDaily(f.current), /owner/);
  assert.deepEqual(f.calls, ["refresh", "read"]); assert.deepEqual(f.created, []); assert.deepEqual(f.opened, []);
});

test("existing daily notes open case-insensitively through every actual workspace modifier mode", async () => {
  for (const mode of [false, true, "tab", "split", "window"]) {
    const f = fixture(); f.add("Journal/2028-02-29.MD", "\ufeffKeep original bytes\r\n");
    await f.notes.openDailyDate("2028-02-29", mode, f.current);
    assert.deepEqual(f.opened, [{ path: "Journal/2028-02-29.MD", mode, root: "fixture" }]); assert.deepEqual(f.created, []);
    assert.deepEqual(f.calls, ["save", "refresh", "open"]); assert.equal(f.disk.get("Journal/2028-02-29.MD"), "\ufeffKeep original bytes\r\n");
  }
});

test("daily-note paths follow real vault root, separator and Unicode normalization", async () => {
  for (const folder of ["", "/", "Journal\\", "Journal/"]) {
    const f = fixture(); f.settings.folder = folder;
    const expected = (folder.startsWith("Journal") ? "Journal/" : "") + "2028-02-29.md";
    assert.equal(f.notes.dailyNotePath("2028-02-29"), expected);
    await f.notes.openDailyDate("2028-02-29", false, f.current); assert.equal(f.created[0].path, expected); assert.equal(f.opened[0].path, expected);
  }
  const normalized = fixture(); normalized.settings.format = "[da\u0301ily-]YYYY-MM-DD";
  assert.equal(normalized.notes.dailyNotePath("2028-02-29"), "Journal/dáily-2028-02-29.md");
  await normalized.notes.openDailyDate("2028-02-29", false, normalized.current); assert.equal(normalized.opened[0].path, "Journal/dáily-2028-02-29.md");
});

test("an empty Daily folder follows the real FileManager empty-path root current and configured-folder rules", async () => {
  for (const location of ["root", "current", "folder"]) {
    const f = fixture(), seen = [], parent = f.app.fileManager.getNewFileParent.bind(f.app.fileManager);
    f.settings.folder = ""; f.config.newFileLocation = location;
    f.app.fileManager.getNewFileParent = path => { seen.push(path); return parent(path); };
    const prefix = location === "folder" ? "Templates/" : "", actual = prefix + "2028-02-29.MD";
    f.add(actual, "same-day winner\r\n");
    assert.equal(f.notes.dailyNotePath("2028-02-29"), prefix + "2028-02-29.md");
    await f.notes.openDailyDate("2028-02-29", "tab", f.current);
    assert.ok(seen.length > 0 && seen.every(path => path === ""), "the original empty source path is never replaced by the active note path");
    assert.equal(f.opened[0].path, actual); assert.equal(f.opened[0].mode, "tab"); assert.deepEqual(f.created, []); assert.equal(f.disk.get(actual), "same-day winner\r\n");
  }
});

test("the explicit Daily folder is authoritative and today's command shares the original empty-folder rule", async t => {
  const explicit = fixture(); explicit.config.newFileLocation = "folder"; explicit.config.newFileFolderPath = "Templates";
  explicit.app.fileManager.getNewFileParent = () => { throw Error("an explicit Daily folder must not consult the global parent"); };
  await explicit.notes.openDailyDate("2028-02-29", false, explicit.current); assert.equal(explicit.created[0].path, "Journal/2028-02-29.md");
  const today = fixture(), original = moment.now, timestamp = moment("2028-02-29T12:34:56").valueOf(); moment.now = () => timestamp;
  t.after(() => { moment.now = original; }); today.settings.folder = ""; today.config.newFileLocation = "folder";
  await today.notes.openDaily(); assert.equal(today.created[0].path, "Templates/2028-02-29.md");
});

test("an empty-folder default parent must be a genuine current-vault TFolder", async () => {
  for (const invalid of ["plain-object", "foreign-vault", "detached-folder", "file"]) {
    const f = fixture(); f.settings.folder = "";
    const prior = f.folders.get("Templates");
    const returned = invalid === "plain-object" ? { path: "Templates", vault: f.vault }
      : invalid === "foreign-vault" ? new api.TFolder({}, "Templates")
      : invalid === "file" ? f.add("Templates/File.md") : prior;
    if (invalid === "detached-folder") f.folders.set("Templates", new api.TFolder(f.vault, "Templates"));
    f.app.fileManager.getNewFileParent = () => returned;
    assert.equal(f.notes.dailyNotePath("2028-02-29"), null);
    await assert.rejects(f.notes.openDailyDate("2028-02-29", false, f.current), /current folder/);
    assert.deepEqual(f.calls, []); assert.deepEqual(f.created, []); assert.deepEqual(f.opened, []);
  }
});

test("the live default parent and global location settings cannot change across daily-note awaits", async t => {
  for (const mutation of [f => { f.config.newFileLocation = "root"; }, f => { f.config.newFileFolderPath = "Journal"; }, f => { f.folders.set("Templates", new api.TFolder(f.vault, "Templates")); }]) {
    for (const phase of ["save", "refresh", "read"]) {
      await t.test(phase + "-" + mutation.toString(), async () => {
        const f = fixture(); f.settings.folder = ""; f.config.newFileLocation = "folder"; f.settings.template = "Templates/Daily"; f.add("Templates/Daily.md", "{{date}}"); f.hooks[phase] = () => mutation(f);
        await assert.rejects(f.notes.openDailyDate("2028-02-29", false, f.current), /owner, vault or settings changed/);
        assert.deepEqual(f.created, []); assert.deepEqual(f.opened, []);
      });
    }
  }
});

test("genuine read-only daily-note navigation opens existing cache without save refresh or creation", async () => {
  const f = fixture({ readOnly: true }); f.add("Journal/2028-02-29.md", "cached readonly");
  await f.notes.openDailyDate("2028-02-29", "split", f.current);
  assert.deepEqual(f.calls, ["open"]); assert.deepEqual(f.created, []); assert.equal(f.opened[0].mode, "split");
  const missing = fixture({ readOnly: true });
  await assert.rejects(missing.notes.openDailyDate("2028-02-29", false, missing.current), /read-only.*does not exist/);
  assert.deepEqual(missing.calls, []); assert.deepEqual(missing.created, []); assert.deepEqual(missing.opened, []);
});

test("daily links refuse disabled invalid missing-folder and unsafe-path choices without inventing a target", async () => {
  const f = fixture(); f.state.enabled = false;
  assert.equal(f.notes.dailyNotePath("2028-02-29"), null); await assert.rejects(f.notes.openDailyDate("2028-02-29"), /Enable daily-notes/); assert.deepEqual(f.calls, []);
  const invalid = fixture(); await assert.rejects(invalid.notes.openDailyDate("2027-02-29"), /valid YYYY-MM-DD/); await assert.rejects(invalid.notes.openDailyDate("2028-02-29", "unknown"), /workspace destination/); assert.deepEqual(invalid.calls, []);
  for (const format of ["[../]YYYY-MM-DD", "[/]YYYY-MM-DD", "[.]", "[ ]", "[x:y]"]) { const bad = fixture(); bad.settings.format = format; assert.equal(bad.notes.dailyNotePath("2028-02-29"), null, format); await assert.rejects(bad.notes.openDailyDate("2028-02-29"), /safe relative/); assert.equal(bad.created.length, 0); assert.equal(bad.opened.length, 0); }
  const folder = fixture(); folder.settings.folder = "Missing"; assert.equal(folder.notes.dailyNotePath("2028-02-29"), null); await assert.rejects(folder.notes.openDailyDate("2028-02-29"), /current folder/); assert.equal(folder.created.length, 0);
});

test("a retired property owner is refused before preparation and after every awaited preparation phase", async t => {
  for (const phase of ["initial", "save", "refresh", "read", "create"]) {
    await t.test(phase, async () => {
      const f = fixture(); f.settings.template = "Templates/Daily"; f.add("Templates/Daily.md", "{{date}}");
      if (phase === "initial") f.state.owned = false; else f.hooks[phase] = () => { f.state.owned = false; };
      await assert.rejects(f.notes.openDailyDate("2028-02-29", "tab", f.current), /owner, vault or settings changed/);
      assert.deepEqual(f.opened, []);
      assert.equal(f.created.length, phase === "create" ? 1 : 0, "an already accepted old-owner create is retained but never followed into a new owner");
      if (phase === "initial") assert.deepEqual(f.calls, []);
    });
  }
});

test("vault permission plugin and daily-settings changes across awaits refuse stale creation and navigation", async t => {
  for (const mutation of [f => { f.vault.rootPath = "other"; }, f => { f.vault.readOnly = true; }, f => { f.app.changingVault = true; }, f => { f.state.enabled = false; }, f => { f.settings.format = "YYYY"; }, f => { f.settings.folder = "Templates"; }, f => { f.settings.template = "Different"; }]) {
    for (const phase of ["save", "refresh", "read"]) {
      await t.test(phase + "-" + mutation.toString(), async () => {
        const f = fixture(); f.settings.template = "Templates/Daily"; f.add("Templates/Daily.md", "{{date}}"); f.hooks[phase] = () => mutation(f);
        await assert.rejects(f.notes.openDailyDate("2028-02-29", false, f.current), /owner, vault or settings changed/);
        assert.deepEqual(f.created, []); assert.deepEqual(f.opened, []);
      });
    }
  }
});

test("a real Host409 race opens only the winning current-vault file and never overwrites it", async () => {
  const f = fixture(); let raced = false;
  f.hooks.create = () => { f.add("Journal/2028-02-29.md", "winning file"); raced = true; };
  await f.notes.openDailyDate("2028-02-29", "tab", f.current);
  assert.equal(raced, true); assert.deepEqual(f.created, []); assert.equal(f.disk.get("Journal/2028-02-29.md"), "winning file"); assert.equal(f.opened[0].path, "Journal/2028-02-29.md");
  assert.deepEqual(f.calls, ["save", "refresh", "create", "refresh", "open"]);
});

test("daily-note conflict fallback rejects folders, absent files, unrelated failures and stale refresh owners", async () => {
  for (const scenario of ["folder", "missing", "host500", "changed-owner"]) {
    const f = fixture();
    f.hooks.create = () => {
      if (scenario === "folder") f.folders.set("Journal/2028-02-29.md", new api.TFolder(f.vault, "Journal/2028-02-29.md"));
      if (scenario === "changed-owner") { f.add("Journal/2028-02-29.md"); f.hooks.refresh = () => { f.state.owned = false; }; }
      throw new api.HostError(scenario === "host500" ? 500 : 409, scenario);
    };
    await assert.rejects(f.notes.openDailyDate("2028-02-29", false, f.current), scenario === "changed-owner" ? /owner, vault or settings changed/ : new RegExp("Host " + (scenario === "host500" ? 500 : 409)));
    assert.deepEqual(f.created, []); assert.deepEqual(f.opened, []); assert.equal(f.calls.filter(call => call === "create").length, 1);
  }
});

test("the intentional workspace handoff may retire its property row but cannot follow a changed vault", async () => {
  const f = fixture(); f.add("Journal/2028-02-29.md"); f.hooks.open = () => { f.state.owned = false; };
  await f.notes.openDailyDate("2028-02-29", false, f.current); assert.equal(f.opened.length, 1);
  const moved = fixture(); moved.add("Journal/2028-02-29.md"); moved.hooks.open = () => { moved.vault.rootPath = "other"; };
  await assert.rejects(moved.notes.openDailyDate("2028-02-29", false, moved.current), /vault changed while.*opening/); assert.equal(moved.opened.length, 1); assert.equal(moved.created.length, 0);
});
