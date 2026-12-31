import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url)); let folder, api;
before(async () => {
  folder = await mkdtemp(join(root, ".runtime/switcher-model-tests-")); const output = join(folder, "feature.mjs");
  await build({ entryPoints: [join(root, "client/quick-switcher-model.ts")], outfile: output, bundle: true, platform: "node", format: "esm", logLevel: "silent" }); api = await import(pathToFileURL(output));
});
after(async () => { if (folder) { await rm(folder, { recursive: true }); } });
const file = (path, rest = {}) => ({ id: path, name: path.replace(/.*\//, "").replace(/\.md$/, ""), path, ...rest });

test("Quick switcher defaults to the retained twenty-result limit and validates explicit limits", () => {
  const items = Array.from({ length: 60 }, (_, index) => file("Note" + index + ".md"));
  assert.equal(api.QUICK_SWITCHER_LIMIT, 20); assert.equal(api.rankSwitcherItems(items, "note").length, 20);
  assert.equal(api.rankSwitcherItems(items, "note", 0).length, 0); assert.equal(api.rankSwitcherItems(items, "note", 53).length, 53);
  for (const limit of [-1, 0.5, NaN, 10001]) { assert.throws(() => api.rankSwitcherItems(items, "note", limit), /limits/); }
});

test("Quick switcher scores basenames before folders and applies a numeric ignored-file penalty", () => {
  const exact = file("Ignored/Project.md", { downranked: true }), weak = file("a/" + [..."project"].join("-".repeat(100)) + ".md"), preferred = file("Folder/Project.md"), folder = file("Project/Other.md");
  const ranked = api.rankSwitcherItems([weak, exact, folder, preferred], "project");
  assert.deepEqual(ranked.map(row => row.item.id), [preferred.id, folder.id, exact.id, weak.id]);
  assert.equal(ranked[0].match.score - ranked[2].match.score, 10);
  assert.deepEqual(ranked[0].match.matches, [[7, 14]]); assert.equal(ranked[0].nameOffset, 7);
  assert.deepEqual(api.matchSwitcherFile("Project/Other.md", value => value === "Other" ? null : { score: 4, matches: [[0, 7]] }), { score: 3, matches: [[0, 7]] });
});

test("Quick switcher recent lists exclude aliases, bookmarks, missing links and ignored files", () => {
  const items = [file("Last.md", { recent: 9 }), file("First.md", { recent: 0 }), file("Ignored.md", { recent: 1, downranked: true }), file("Alias.md", { recent: 2, alias: "Alias" }), { id: "bookmark", name: "Bookmark", bookmark: "saved", recent: 3 }, { id: "missing", name: "Missing", unresolved: "Missing", recent: 4 }, file("NotRecent.md")];
  assert.deepEqual(api.rankSwitcherItems(items, " ").map(row => row.item.id), ["First.md", "Last.md"]);
  assert.equal(api.rankSwitcherItems(items, "Alias")[0].item.alias, "Alias");
  assert.equal(api.rankSwitcherItems(items, "Bookmark")[0].item.bookmark, "saved");
});

test("Quick switcher keeps input order for exact score ties and returns detached literal match ranges", () => {
  const items = [file("One/Note.md"), file("Two/Note.md")], original = structuredClone(items), first = api.rankSwitcherItems(items, "note");
  assert.deepEqual(first.map(row => row.item.id), items.map(item => item.id)); first[0].match.matches[0][0] = 900;
  assert.deepEqual(api.rankSwitcherItems(items, "note")[0].match.matches, [[4, 8]]); assert.deepEqual(items, original);
  assert.deepEqual(api.rankSwitcherItems(items, "absent"), []);
});
