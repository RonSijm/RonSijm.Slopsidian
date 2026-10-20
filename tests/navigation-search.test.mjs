import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, foldNavigationSearch, outlineNodes, outlineState, explorerTree, explorerState, ExplorerSelection;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime/navigation-search-tests-"));
  const output = join(directory, "models.mjs");
  await build({ stdin: { contents: 'export { foldNavigationSearch } from "./client/navigation-search"; export { outlineNodes, outlineState } from "./client/outline-model"; export { explorerTree, explorerState, ExplorerSelection } from "./client/file-explorer-model";', resolveDir: root }, outfile: output, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
  ({ foldNavigationSearch, outlineNodes, outlineState, explorerTree, explorerState, ExplorerSelection } = await import(pathToFileURL(output).href));
});
after(async () => {
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/navigation-search-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

const headings = values => {
  let offset = 0;
  return values.map(([level, heading], line) => {
    const start = offset; offset += heading.length + level + 2;
    return { level, heading, position: { start: { line, offset: start, ch: 0 }, end: { line, offset: offset - 1, ch: heading.length + level + 1 } } };
  });
};
const file = (path, mtime = 0, ctime = 0) => ({ path, folder: false, mtime, ctime });
const flatten = tree => {
  const nodes = [], pending = [...tree.roots].reverse();
  while (pending.length) { const node = pending.pop(); nodes.push(node); pending.push(...[...node.children].reverse()); }
  return nodes;
};
const visibleFiles = tree => flatten(tree).filter(node => node.visible && !node.folder).map(node => node.path);

test("canonical accents fold in precomposed, decomposed and mixed-case Unicode without compatibility conversion", () => {
  for (const input of ["CAFÉ", "Cafe\u0301", "café"]) { assert.equal(foldNavigationSearch(input), "cafe"); }
  assert.equal(foldNavigationSearch("Crème BRÛLÉE / Tiếng Việt / İSTANBUL"), "creme brulee / tieng viet / istanbul");
  assert.equal(foldNavigationSearch("a\u1ab0"), "a", "Combining accents outside the basic combining block are supported");
  assert.equal(foldNavigationSearch("日本語 🧭"), "日本語 🧭");
  assert.equal(foldNavigationSearch("Ａ ﬃ ①"), "ａ ﬃ ①", "Full-width letters, presentation ligatures and enclosed numbers are not compatibility-folded");
});

test("every documented special letter folds in lower and uppercase, including multi-character replacements", () => {
  for (const [letter, expected] of [["ø", "o"], ["ł", "l"], ["đ", "d"], ["ð", "d"], ["ħ", "h"], ["ı", "i"], ["ß", "ss"], ["æ", "ae"], ["œ", "oe"], ["þ", "th"]]) {
    assert.equal(foldNavigationSearch(letter), expected, letter);
    assert.equal(foldNavigationSearch(letter.toUpperCase()), expected, letter.toUpperCase());
  }
  assert.equal(foldNavigationSearch("ẞ Ǽ Ǿ"), "ss ae o");
  const text = "Łódź/Straße—Œuvre + Þingvellir";
  assert.equal(foldNavigationSearch(foldNavigationSearch(text)), foldNavigationSearch(text));
  assert.equal(foldNavigationSearch("  [Café].* / λ  "), "  [cafe].* / λ  ", "Whitespace and literal separators remain significant");
});

test("both real navigation models match accented queries and labels symmetrically", () => {
  for (const [label, query] of [["Café", "CAFE"], ["Cafe\u0301", "café"], ["Łódź", "LODZ"], ["Straße", "STRASSE"], ["Æther", "aether"], ["Œuvre", "OEUVRE"], ["Þingvellir", "THINGVELLIR"], ["Đorđe", "dorde"], ["Smørrebrød", "SMORREBROD"], ["ħaġar", "HAGAR"], ["ıstanbul", "İSTANBUL"]]) {
    assert.equal(outlineNodes(headings([[1, label]]), query)[0].visible, true, label + " / " + query);
    assert.deepEqual(visibleFiles(explorerTree([file(label + ".md")], "alphabetical", query)), [label + ".md"]);
    assert.equal(outlineNodes(headings([[1, query]]), label)[0].visible, true, "reverse: " + label);
  }
});

test("Outline accent filtering retains ancestors, source order and original raw heading owners", () => {
  const input = headings([[1, "Root"], [2, "Branch"], [3, "**Łódź Café**"], [2, "Other"], [1, "Separate"]]);
  const before = structuredClone(input), plain = outlineNodes(input, ""), filtered = outlineNodes(input, "  LODZ CAFE  ");
  assert.deepEqual(filtered.filter(node => node.visible).map(node => node.heading.heading), ["Root", "Branch", "**Łódź Café**"]);
  assert.deepEqual(filtered.map(node => node.key), plain.map(node => node.key));
  filtered.forEach((node, index) => { assert.equal(node.heading, input[index]); assert.equal(node.heading.position, input[index].position); });
  assert.deepEqual(input, before);
});

test("canonically equivalent headings remain distinct identities and saved folds and queries stay raw", () => {
  const input = headings([[1, "Café"], [1, "Cafe\u0301"], [1, "CAFE"], [1, "Café"]]);
  const plain = outlineNodes(input, ""), filtered = outlineNodes(input, "cafe");
  assert.equal(new Set(filtered.map(node => node.key)).size, 4);
  assert.deepEqual(filtered.map(node => node.key), plain.map(node => node.key));
  assert.ok(filtered.every(node => node.visible));
  const saved = { searchQuery: "  CAFÉ  ", foldedHeadings: plain.map(node => node.key), opaque: { keep: [true] } }, before = structuredClone(saved);
  const state = outlineState(saved); assert.equal(state.searchQuery, saved.searchQuery); assert.deepEqual(state.foldedHeadings, saved.foldedHeadings); assert.deepEqual(saved, before);
});

test("Files accent filtering retains path ancestors and empty folders with accurate matching counts", () => {
  const entries = [file("Projects/Łódź/Café.md", 3, 1), file("Projects/Łódź/Other.md", 2, 4), file("Projects/Elsewhere.md"), { path: "Œuvre vide", folder: true }, file("Loose.md")];
  const before = structuredClone(entries), tree = explorerTree(entries, "alphabetical", "  LODZ/CAFE  ");
  assert.deepEqual(visibleFiles(tree), ["Projects/Łódź/Café.md"]); assert.equal(tree.files, 1); assert.equal(tree.folders, 2);
  assert.deepEqual(flatten(tree).filter(node => node.visible).map(node => [node.path, node.matchingFiles]), [["Projects", 1], ["Projects/Łódź", 1], ["Projects/Łódź/Café.md", 1]]);
  const folderMatch = explorerTree(entries, "alphabetical", "PROJECTS/LODZ"); assert.equal(folderMatch.files, 2); assert.equal(folderMatch.folders, 2);
  const empty = explorerTree(entries, "alphabetical", "oeuvre"); assert.equal(empty.files, 0); assert.equal(empty.folders, 1); assert.equal(empty.roots.find(node => node.path === "Œuvre vide").visible, true);
  assert.deepEqual(entries, before);
});

test("Files keeps canonical path spellings, duplicate-looking files, timestamps and existing sort order", () => {
  const entries = [file("Notes/Café.md", 2, 5), file("Notes/Cafe\u0301.md", 3, 4), file("Notes/CAFE.md", 1, 6)], before = structuredClone(entries);
  for (const sort of ["alphabetical", "alphabeticalReverse", "byModifiedTime", "byCreatedTime"]) {
    const all = explorerTree(entries, sort, ""), filtered = explorerTree(entries, sort, "café");
    assert.deepEqual(visibleFiles(filtered), visibleFiles(all)); assert.equal(filtered.files, 3);
    for (const node of flatten(filtered).filter(node => !node.folder)) { const original = entries.find(entry => entry.path === node.path); assert.ok(original); assert.equal(node.mtime, original.mtime); assert.equal(node.ctime, original.ctime); }
  }
  assert.deepEqual(entries, before);
});

test("renamed files are matched from the fresh snapshot and folded-equivalent paths cannot retain stale selection", () => {
  const original = file("Æther/Smørrebrød.md", 2, 3), renamed = { ...original, path: "Æther/Renamed.md" };
  assert.deepEqual(visibleFiles(explorerTree([original], "alphabetical", "smorrebrod")), [original.path]);
  assert.equal(explorerTree([renamed], "alphabetical", "smorrebrod").files, 0);
  assert.deepEqual(visibleFiles(explorerTree([renamed], "alphabetical", "renamed")), [renamed.path]);
  assert.equal(original.path, "Æther/Smørrebrød.md");
  const owner = {}, visible = [{ path: "Œuvre/Straße.md", file: owner }], selection = new ExplorerSelection();
  assert.equal(selection.choose(visible, visible[0]), null);
  const afterRename = [{ path: "Oeuvre/Strasse.md", file: owner }];
  assert.equal(foldNavigationSearch(visible[0].path), foldNavigationSearch(afterRename[0].path));
  selection.reconcile(afterRename); assert.equal(selection.size, 0, "Matching equivalence never transfers source ownership");
});

test("plain filters do not gain regex, fuzzy, punctuation, compatibility or lookalike matches", () => {
  for (const [label, query] of [["Straße", "strase"], ["Æther", "ather"], ["Œuvre", "ouvre"], ["Café/Plan", "cafe plan"], ["Café", "c.fe"], ["Café", ".*"], ["Ａ", "a"], ["а", "a"], ["ﬃ", "ffi"], ["①", "1"]]) {
    assert.equal(outlineNodes(headings([[1, label]]), query)[0].visible, false, label + " / " + query);
    assert.equal(explorerTree([file(label + ".md")], "alphabetical", query).files, 0, label + " / " + query);
  }
});

test("folding does not truncate expanded queries or alter saved bounds, explicit auto-reveal or opaque input", () => {
  const query = "ß".repeat(1024), path = "ß".repeat(4093) + ".md";
  assert.equal(foldNavigationSearch(query).length, 2048); assert.equal(outlineState({ searchQuery: query }).searchQuery, query); assert.equal(explorerState({ searchQuery: query }).searchQuery, query);
  assert.equal(outlineNodes(headings([[1, query]]), query)[0].visible, true); assert.equal(explorerTree([file(path)], "alphabetical", query).files, 1);
  assert.throws(() => outlineState({ searchQuery: query + "ß" })); assert.throws(() => explorerState({ searchQuery: query + "ß" })); assert.throws(() => explorerTree([file("ß" + path)], "alphabetical", ""));
  assert.equal(explorerState({}).autoReveal, false);
  for (const autoReveal of [true, false]) { const input = { autoReveal, searchQuery: "Łódź", opaque: { keep: [1, true] } }, before = structuredClone(input); assert.equal(explorerState(input).autoReveal, autoReveal); assert.deepEqual(input, before); }
});
