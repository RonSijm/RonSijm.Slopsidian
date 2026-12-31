import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
const output = await build({ stdin: { contents: 'export * from "./client/file-type-policy";export * from "./client/file-location-preferences";', resolveDir: process.cwd() }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
const { supportedFileType, switcherFileType, FileLocationPreferences } = await import("data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64"));
const extensions = ["md", "canvas", "base", "png", "bmp", "svg", "mp3", "custom", "xyz", ""];
const registered = extension => ["md", "mp3", "custom"].includes(extension);
for (const [showAttachments, showAllFileTypes, allowed] of [
  [false, false, ["md", "canvas", "base"]],
  [true, false, ["md", "canvas", "base", "png", "bmp", "svg", "mp3", "custom"]],
  [false, true, ["md", "canvas", "base", "mp3", "custom", "xyz", ""]],
  [true, true, extensions],
]) test(`native switcher categories: attachments=${showAttachments}, all types=${showAllFileTypes}`, () => {
  assert.deepEqual(extensions.filter(extension => switcherFileType(extension, { showAttachments, showAllFileTypes }, registered)), allowed);
});
for (const [name, raw, expected] of [
  ["absent", undefined, false], ["null", null, false], ["false", false, false], ["true", true, true],
  ["zero", 0, false], ["number", 42, true], ["empty text", "", false], ["text false", "false", true], ["object", {}, true], ["array", [], true],
]) test(`global ${name} follows original truthiness without changing the saved value`, () => {
  assert.equal(supportedFileType("xyz", raw, registered), expected); assert.equal(supportedFileType("md", raw, registered), true);
  assert.equal(supportedFileType("", raw, registered), expected);
});
test("registry registration and unregistration affect support and non-image attachment suggestions independently of global visibility", () => {
  const views = new Set(["md"]), has = extension => views.has(extension), options = { showAttachments: true, showAllFileTypes: false };
  assert.equal(supportedFileType("custom", false, has), false); assert.equal(switcherFileType("custom", options, has), false);
  views.add("custom"); assert.equal(supportedFileType("custom", false, has), true); assert.equal(switcherFileType("custom", options, has), true);
  views.delete("custom"); assert.equal(supportedFileType("custom", false, has), false); assert.equal(switcherFileType("custom", options, has), false);
  assert.equal(supportedFileType("custom", true, has), true); assert.equal(switcherFileType("custom", { showAttachments: false, showAllFileTypes: true }, has), true);
  assert.equal(switcherFileType("png", { showAttachments: false, showAllFileTypes: true }, has), false);
});
test("the owned canonical preference defaults false without normalizing imports and serializes Boolean changes preserving opaque data", async () => {
  const raw = { showUnsupportedFiles: { future: "raw" }, opaque: { keep: [true, "λ"] } }, writes = [];
  const model = new FileLocationPreferences({ id: "app", root: "root", version: "0", data: raw }, { current: () => true, changed() {}, async write(previous, data) { writes.push({ previous, data }); return { ...previous, version: String(writes.length), data }; } });
  assert.equal(model.get("showUnsupportedFiles"), raw.showUnsupportedFiles); assert.equal(writes.length, 0);
  await assert.rejects(model.set("showUnsupportedFiles", "false"), /Boolean/); assert.equal(writes.length, 0);
  await model.set("showUnsupportedFiles", false); await model.set("showUnsupportedFiles", true); await model.whenIdle();
  assert.equal(writes.length, 2); assert.equal(writes[1].previous.version, "1"); assert.equal(model.document.data.showUnsupportedFiles, true); assert.deepEqual(model.document.data.opaque, raw.opaque); assert.deepEqual(raw.showUnsupportedFiles, { future: "raw" });
  const absent = new FileLocationPreferences({ id: "app", root: "root", version: "0", data: {} }, { current: () => true, changed() {}, write() { assert.fail("Opening cannot write"); } }); assert.equal(absent.get("showUnsupportedFiles"), false); assert.deepEqual(absent.document.data, {});
});
