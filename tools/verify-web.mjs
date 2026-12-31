import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { join,resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { startWebServer } from "./serve-web.mjs";
import { verifyOfflineManifest } from "./offline-manifest.mjs";

const arguments_ = process.argv.slice(2);
if (arguments_.some(argument=>!argument.startsWith("--base=")&&!argument.startsWith("--out=")) || new Set(arguments_.map(a=>a.split("=")[0])).size!==arguments_.length) {
  throw new Error("Use verify:web with optional --base=/RonSijm.Slopsidian/ and --out=publish-path.");
}
const root = fileURLToPath(new URL("../", import.meta.url));
const requestedOutput=arguments_.find(a=>a.startsWith("--out="))?.slice(6);
const output = requestedOutput ? resolve(requestedOutput) : join(root, ".runtime", "web");
const site = join(output, "wwwroot");
const { basePath } = JSON.parse(await readFile(join(output, "publish-info.json"), "utf8"));
const requestedBase=arguments_.find(a=>a.startsWith("--base="))?.slice(7);
if (requestedBase!==undefined) {
  assert.equal(basePath, requestedBase, "The published base path must match the deployment URL.");
}
const html = await readFile(join(site, "index.html"), "utf8");
assert.equal([...html.matchAll(/<base href="[^"]*" \/>/g)].length, 1, "The site needs exactly one base path.");
assert.ok(html.includes(`<base href="${basePath}" />`), "The entry page must use the published base path.");
assert.equal(brotliDecompressSync(await readFile(join(site, "index.html.br"))).toString(), html, "Brotli must contain the same entry page.");
assert.equal(gunzipSync(await readFile(join(site, "index.html.gz"))).toString(), html, "Gzip must contain the same entry page.");
assert.equal(await readFile(join(site, "404.html"), "utf8"), html, "The Pages fallback must use the same base path.");
assert.equal((await stat(join(site, ".nojekyll"))).size, 0, "Pages must serve the _framework directory without Jekyll.");
assert.equal(await readFile(join(site, "CNAME"), "utf8"), await readFile(join(root, "src", "RonSijm.Slopsidian.Web", "wwwroot", "CNAME"), "utf8"), "Deployment must preserve the configured custom domain.");
const assembly = (await readdir(join(site, "_framework"))).find(name => name.startsWith("RonSijm.Slopsidian.Web.") && name.endsWith(".wasm"));
assert.ok(assembly, "The published .NET WebAssembly application is missing.");
const offline = await verifyOfflineManifest(site, basePath);
assert.equal((await readFile(join(output, "publish-info.json"), "utf8")).includes(offline.version), true, "Publish info must record the offline shell version.");
assert.ok(offline.files.some(file => file.path === "offline-shell-ui.js") && offline.files.some(file => file.path === "_framework/blazor.webassembly.js"), "The offline manifest must cover the boot scripts and runtime.");
assert.ok(!offline.files.some(file => /\.(?:br|gz)$/.test(file.path) || file.path === "service-worker.js" || file.path === "offline-manifest.json"), "Control files and compressed siblings must stay outside the cached shell.");
assert.ok(html.includes('src="offline-shell-ui.js"'), "The entry page must load the offline shell controls.");

const host = await startWebServer({ port: 0, output });
try {
  const response = await fetch(host.endpoint);
  assert.equal(response.status, 200, "The published entry page must be served.");
  assert.equal(await response.text(), html);
  const remoteVault = await fetch(new URL("remote-vault/github.com/RonSijm/RonSijm.Slopsidian/tree/main/Example", host.endpoint));
  assert.equal(remoteVault.status, 200, "Direct remote-vault links must serve the WASM entry page.");
  assert.equal(await remoteVault.text(), html, "Deep links must preserve the published base path and assets.");
  const remoteFile = await fetch(new URL("remote-vault/github.com/RonSijm/RonSijm.Slopsidian/tree/main/Example?file=30%20Projects%2FGarden", host.endpoint));
  assert.equal(remoteFile.status, 200, "Direct remote-file links must serve the WASM entry page.");
  assert.equal(await remoteFile.text(), html, "The file query must not change the static app entry page.");
  await Promise.all([
    "CNAME", "app.css", "browser.css", "core-verification.json", "icons.svg", "icons-LICENSE.txt", "lucide-icons.svg", "lucide-icons-LICENSE.txt", "mermaid-frame.html", "js/mermaid-frame.js", "js/mermaid-api.js", "js/mermaid-api.js.LEGAL.txt", "js/mermaid-licenses.txt", "js/pdf-api.js", "js/pdf-worker.js", "js/pdf-licenses.txt", "js/pdf/wasm/jbig2.wasm", "js/pdf/wasm/openjpeg.wasm", "js/pdf/wasm/qcms_bg.wasm", "js/pdf/cmaps/Adobe-Japan1-UCS2.bcmap.txt", "js/pdf/standard_fonts/LiberationSans-Regular.ttf.txt",
    "js/editor-host.js", "js/editor-host.css", "js/codemirror-license.txt", "js/hypermd-license.txt",
    "js/web-reader-extract.js", "js/web-reader-extract.js.LEGAL.txt", "js/web-reader-licenses.txt",
    "js/browser-host.js", "js/search-worker.js", "js/graph-worker.js", "js/bases-worker.js",
    "_framework/blazor.webassembly.js", "_framework/" + assembly, "service-worker.js", "offline-manifest.json", "offline-shell.js", "offline-shell-ui.js",
  ].map(async asset => {
    const response = await fetch(new URL(asset, host.endpoint), { method: "HEAD" });
    assert.equal(response.status, 200, `Missing published asset: ${asset}`);
    assert.ok(Number(response.headers.get("content-length")) > 0, `Empty published asset: ${asset}`);
    if (asset.endsWith(".wasm")) {
      assert.equal(response.headers.get("content-type"), "application/wasm");
    }
  }));
  console.log("Verified standalone WASM assets, compressed pages and static serving at " + basePath);
} finally {
  await host.close();
}
