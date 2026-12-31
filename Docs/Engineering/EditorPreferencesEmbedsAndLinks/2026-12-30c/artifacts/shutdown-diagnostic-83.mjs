import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const target = resolve(import.meta.dirname, ".."), root = resolve(target, "../.."), hash = value => createHash("sha256").update(value).digest("hex");
const { coreVerificationInputs } = await import(pathToFileURL(join(root, "tools/core-verification-inputs.mjs")));
const model = await coreVerificationInputs(root); assert.equal(model.sourceFingerprint, "48b2424b9cc48a7c04bdbdf1df695185be31225a275928753f886e83bb110429"); assert.equal(model.sources.length, 1389);
const files = [];
for (const entry of model.sources) {
  const bytes = await readFile(join(root, entry.path)); assert.equal(hash(bytes.toString("utf8").replaceAll("\r\n", "\n")), entry.sha256);
  const output = join(target, entry.path); await mkdir(dirname(output), { recursive: true }); await writeFile(output, bytes, { flag: "wx" }); files.push({ path: entry.path, bytes: bytes.length, raw: hash(bytes), normalized: entry.sha256 });
}
const compiler = [];
for (const path of ["tsconfig.json", "shared/web-zoom.d.cts", "shared/web-site-zoom.d.cts", "shared/web-favicon.d.cts", "vendor/hypermd-mode/hypermd.js"]) {
  const bytes = await readFile(join(root, path)), output = join(target, path); await mkdir(dirname(output), { recursive: true }); await writeFile(output, bytes, { flag: "wx" }); compiler.push({ path, bytes: bytes.length, sha256: hash(bytes) });
}
await symlink(join(root, "node_modules"), join(target, "node_modules"), "junction"); await symlink(join(root, ".runtime/dotnet"), join(target, ".runtime/dotnet"), "junction");
assert.deepEqual(await coreVerificationInputs(root), model); assert.deepEqual(await coreVerificationInputs(target), model);
await writeFile(join(target, ".runtime/baseline.json"), JSON.stringify({ status: "copied-exact-frozen-core", issue: "Slopsidian-b98.9.2", sourceFingerprint: model.sourceFingerprint, sourceInputs: model.sources.length, files, compiler, junctions: { readOnlyByContract: true, node_modules: join(root, "node_modules"), dotnet: join(root, ".runtime/dotnet") } }, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: "copied-exact-frozen-core", sourceFingerprint: model.sourceFingerprint, sourceInputs: files.length, compilerInputs: compiler.length, target }));
