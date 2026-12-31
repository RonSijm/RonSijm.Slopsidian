import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, stat, symlink, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, toNamespacedPath } from "node:path";
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { root, startHost } from "./host.mjs";
import { createProfileStorage } from "../desktop/local-storage.cjs";
import { createHash } from "node:crypto";
import { renameSync, writeFileSync } from "node:fs";

let host;
let directory;
let client;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "api-test-"));
  await cp(join(root, ".runtime", "DemoVault"), directory, { recursive: true });
  await writeFile(join(directory, "BOM.md"), Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from("Original\r\n")]));
  host = await startHost(directory);
  const runtime = await mkdtemp(join(root, ".runtime", "client-vault-tests-"));
  try {
    const outfile = join(runtime, "vault.mjs");
    await build({
      stdin: { contents: 'export { Vault } from "./vault"; export { VaultConfiguration } from "./configuration"; export { MetadataCache } from "./metadata";', resolveDir: join(root, "client"), loader: "ts" },
      outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent",
    });
    client = await import(pathToFileURL(outfile).href);
  } finally {
    await rm(runtime, { recursive: true });
  }
});
after(async () => {
  if (host) {
    await host.stop();
  }
  if (directory) {
    await rm(directory, { recursive: true });
  }
});

test("native resource worker is authenticated JavaScript with the exact shared source in a development host", async () => {
  const response = await host.request("/service-worker.js?resources=1");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /^text\/javascript/);
  assert.equal(response.headers.get("Cache-Control"), "no-cache");
  assert.equal(await response.text(), await readFile(join(root, "src/RonSijm.Slopsidian.Web/wwwroot/service-worker.js"), "utf8"));
  assert.equal((await fetch(host.endpoint + "/service-worker.js")).status, 401);
});

async function clientVault(t, server = host) {
  const forwardingFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = (input, options) => {
    if (typeof input === "string" && input.startsWith("/api/")) {
      requests.push({ path: input, method: options?.method ?? "GET" });
      return server.request(input, options?.method ?? "GET", options?.body === undefined ? undefined : JSON.parse(options.body), options?.signal, { configurationOwner: new Headers(options?.headers).get("X-Vault-Configuration-Owner") ?? undefined });
    }
    return forwardingFetch(input, options);
  };
  t.after(() => { globalThis.fetch = forwardingFetch; });
  const vault = new client.Vault(async () => {}, undefined, key => configuration.get("app", key), undefined, (root, path) => configuration.adapterChanged(root, path));
  const configuration = new client.VaultConfiguration({ vault });
  vault.setSnapshot(await (await server.request("/api/vault")).json());
  return { vault, configuration, requests };
}

test("native public adapter raw text retains leading BOMs while ordinary Vault stays logical", async t => {
  const { vault } = await clientVault(t), base = "Adapter-raw-" + crypto.randomUUID();
  for (const path of [base + ".md", ".adapter-raw/" + base + ".txt"]) {
    await mkdir(dirname(join(directory, path)), { recursive: true });
    const original = "\ufeff\ufeffRaw Ω\r\nEmbedded \ufeff marker\n";
    await writeFile(join(directory, path), original); await vault.refresh();
    assert.equal(await vault.adapter.read(path), original);
    const file = vault.getFileByPath(path); if (file) assert.equal(await vault.read(file), original.slice(1));
    let seen; const expected = original.replace("Raw", "Processed");
    assert.equal(await vault.adapter.process(path, text => { seen = text; return text.replace("Raw", "Processed"); }), expected);
    assert.equal(seen, original); assert.deepEqual(await readFile(join(directory, path)), Buffer.from(expected));
    await vault.adapter.write(path, "Exact replacement Ω\r\n");
    assert.deepEqual(await readFile(join(directory, path)), Buffer.from("Exact replacement Ω\r\n"), "an explicit adapter write may remove every old leading BOM");
    await vault.adapter.write(path, "\ufeff\ufeffExplicit markers Ω\n");
    assert.deepEqual(await readFile(join(directory, path)), Buffer.from("\ufeff\ufeffExplicit markers Ω\n"));
  }
});

test("native adapter BOM-only append boundaries and process no-op keep exact stored bytes", async t => {
  const { vault, requests } = await clientVault(t), path = ".adapter-raw/Boundaries-" + crypto.randomUUID() + ".txt";
  await mkdir(dirname(join(directory, path)), { recursive: true });
  for (const original of ["", "\ufeff", "\ufeff\ufeff", "\ufeffText\r\n"]) for (const addition of ["", "\ufeffSuffix Ω\r\n", "\ufeff\ufeff"]) {
    await writeFile(join(directory, path), original);
    await vault.adapter.append(path, addition);
    assert.deepEqual(await readFile(join(directory, path)), Buffer.from(original + addition), "append must not coalesce an old BOM with a BOM supplied as new data");
    const writes = requests.filter(r => r.method === "PUT" || r.method === "POST").length;
    assert.equal(await vault.adapter.process(path, text => text), original + addition);
    assert.equal(requests.filter(r => r.method === "PUT" || r.method === "POST").length, writes, "raw identity callback is a no-op");
  }
  await writeFile(join(directory, path), "\ufeff");
  assert.equal(await vault.adapter.process(path, text => text.slice(1)), "");
  assert.equal((await readFile(join(directory, path))).length, 0, "callback may remove the final marker");
});

test("native public adapter raw writes retain configuration, stale-version and queued-owner guards", async t => {
  const { server, folder } = await communityFixture(t), { vault, configuration } = await clientVault(t, server), appPath = ".obsidian/app.json", filePath = "Raw-owner.txt";
  const preferences = { rawAdapter: "before", future: { retain: [true, "Ω"] } };
  await mkdir(join(folder, ".obsidian"), { recursive: true });
  await writeFile(join(folder, appPath), "\ufeff" + JSON.stringify(preferences)); await configuration.read("app");
  const replacement = JSON.stringify({ ...preferences, rawAdapter: "after" }) + "\r\n";
  await vault.adapter.write(appPath, replacement);
  assert.equal(await readFile(join(folder, appPath), "utf8"), replacement); assert.deepEqual(configuration.get("app", "future"), preferences.future); assert.equal(configuration.get("app", "rawAdapter"), "after");
  const original = "\ufeffStored Ω\r\n", newer = "\ufeffExternal replacement Ω\n"; await writeFile(join(folder, filePath), original); await vault.refresh();
  await assert.rejects(vault.adapter.process(filePath, text => { assert.equal(text, original); writeFileSync(join(folder, filePath), newer); return text + "blocked"; }), /changed|conflict|version|replaced/i);
  assert.equal(await readFile(join(folder, filePath), "utf8"), newer);
  let release, entered, called = false; const started = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { release = resolve; });
  const holding = vault.enqueueFileOperation(filePath, () => { entered(); return gate; }); await started;
  const queued = vault.adapter.process(filePath, text => { called = true; return text + "blocked"; }); vault.beginSelection(); release(); await holding;
  await assert.rejects(queued, /selected vault changed/i); assert.equal(called, false); assert.equal(await readFile(join(folder, filePath), "utf8"), newer);
});

test("native raw adapter counts every leading BOM byte at the hidden text limit without partial writes", { timeout: 30000 }, async t => {
  const { vault, requests } = await clientVault(t), path = ".adapter-limit-" + crypto.randomUUID() + ".txt";
  const raw = "\ufeff\ufeff" + "x".repeat(16 * 1024 * 1024 - 6), original = Buffer.from(raw);
  await writeFile(join(directory, path), original);
  assert.equal(await vault.adapter.read(path), raw);
  let observed;
  assert.equal(await vault.adapter.process(path, value => { observed = value; return value; }), raw); assert.equal(observed, raw);
  const before = requests.filter(request => request.method !== "GET").length;
  await assert.rejects(vault.adapter.append(path, "\ufeff"), /16 MiB/);
  assert.equal(requests.filter(request => request.method !== "GET").length, before);
  assert.deepEqual(await readFile(join(directory, path)), original);
  const oversized = path + ".oversized"; await writeFile(join(directory, oversized), Buffer.concat([original, Buffer.from("\ufeff")]));
  let called = false;
  await assert.rejects(vault.adapter.process(oversized, () => { called = true; return "blocked"; }), /16 MiB/);
  assert.equal(called, false); assert.equal((await stat(join(directory, oversized))).size, original.length + 3);
});

test("native public adapters create, copy, rename and remove hidden byte-exact files and complete hidden folder trees", async t => {
  const {vault}=await clientVault(t),base=".adapter-mutations/"+crypto.randomUUID(),visible="Adapter-"+crypto.randomUUID()+".bin",bytes=Uint8Array.of(0,255,254,13,10);
  await vault.adapter.mkdir(base+"/Tree/Empty");await vault.adapter.writeBinary(base+"/Tree/.raw",bytes.buffer);
  await vault.adapter.copy(base+"/Tree",base+"/Copied");assert.deepEqual(new Uint8Array(await vault.adapter.readBinary(base+"/Copied/.raw")),bytes);
  assert.equal((await vault.adapter.stat(base+"/Copied/Empty")).type,"folder");
  await vault.adapter.rename(base+"/Copied/.raw",visible);const file=vault.getFileByPath(visible);assert.ok(file);
  const destination=visible.replace(/\.bin$/,"-renamed.bin");await vault.adapter.rename(visible,destination);assert.equal(vault.getFileByPath(destination),file);
  await vault.adapter.remove(destination);assert.equal(vault.getFileByPath(destination),null);
  const before=await vault.adapter.list(".trash").catch(()=>({folders:[],files:[]}));await vault.adapter.trashLocal(base+"/Tree");const after=await vault.adapter.list(".trash"),stored=after.folders.find(path=>!before.folders.includes(path));assert.ok(stored);assert.deepEqual(new Uint8Array(await vault.adapter.readBinary(stored+"/.raw")),bytes);
  await vault.adapter.rmdir(base,true);assert.equal(await vault.adapter.exists(base),false);await vault.adapter.rmdir(stored,true);
});

test("visible adapter process rejects an identical-byte replacement after its callback read", async t => {
  const { vault } = await clientVault(t), path = "Adapter-identity-" + crypto.randomUUID() + ".txt", original = Buffer.from("Stored source Ω\r\n");
  await writeFile(join(directory, path), original); await vault.refresh();
  await assert.rejects(vault.adapter.process(path, text => {
    renameSync(join(directory, path), join(directory, path + ".retained"));
    writeFileSync(join(directory, path), original);
    return text + "Must not overwrite a replacement";
  }), /changed|replaced|identity|ancestor|conflict/i);
  assert.deepEqual(await readFile(join(directory, path)), original);
  assert.deepEqual(await readFile(join(directory, path + ".retained")), original);
});

test("visible adapter write can explicitly replace invalid text bytes without decoding the previous file", async t => {
  const { vault } = await clientVault(t), path = "Adapter-repair-" + crypto.randomUUID() + ".txt";
  await writeFile(join(directory, path), Buffer.from([255, 254, 65, 0])); await vault.refresh();
  await assert.rejects(vault.adapter.read(path));
  await vault.adapter.write(path, "Explicit replacement Ω 😀\r\n");
  assert.equal(await readFile(join(directory, path), "utf8"), "Explicit replacement Ω 😀\r\n");
  assert.equal(await vault.adapter.read(path), "Explicit replacement Ω 😀\r\n");
});

test("native adapter encoding and file-kind matrix preserves exact UTF-8/BOM bytes and refuses malformed processing", async t => {
  const { vault } = await clientVault(t), base = "Adapter-matrix-" + crypto.randomUUID(); await mkdir(join(directory, base));
  const content = "Ω 😀\r\nNUL:\0\nEmbedded \ufeff marker\r\n";
  for (const [index, extension] of ["md","txt","json","csv","svg","canvas","bin",""].entries()) {
    const path = base + "/State" + (extension ? "." + extension : ""), bom = index % 2 === 0;
    await writeFile(join(directory,path), (bom ? "\ufeff" : "") + content);
    if (index % 2 === 0) { await vault.refresh(); }
    assert.equal(await vault.adapter.read(path),(bom?"\ufeff":"")+content);
    await vault.adapter.append(path,"Added\r\n");
    assert.equal(await vault.adapter.process(path,text=>text+"Processed\n"),(bom?"\ufeff":"")+content+"Added\r\nProcessed\n");
    assert.deepEqual(Buffer.from(await vault.adapter.readBinary(path)),Buffer.from((bom?"\ufeff":"")+content+"Added\r\nProcessed\n"));
    await vault.adapter.write(path,"\ufeffExplicit BOM Ω\r\n");
    assert.deepEqual(await readFile(join(directory,path)),Buffer.from("\ufeffExplicit BOM Ω\r\n"));
  }
  for (const [index, values] of [[255,254,65,0],[254,255,0,65],[0,0,254,255],[192,175],[237,160,128],[244,144,128,128],[226,130],[147,65,148]].entries()) {
    const path=base+"/Invalid-"+index+".txt",bytes=Buffer.from(values);await writeFile(join(directory,path),bytes);await vault.refresh();let invoked=false;
    await assert.rejects(vault.adapter.read(path),/UTF-8/);await assert.rejects(vault.adapter.process(path,()=>{invoked=true;return"must not write";}),/UTF-8/);
    assert.equal(invoked,false);assert.deepEqual(Buffer.from(await vault.adapter.readBinary(path)),bytes);assert.deepEqual(await readFile(join(directory,path)),bytes);
  }
});

test("native adapter root, folder and selection contracts reject file operations without mutating storage", async t => {
  const {vault,requests}=await clientVault(t),base="Adapter-roots-"+crypto.randomUUID();await vault.adapter.mkdir(base+"/Empty");
  for(const root of["","/","\\"]){assert.equal(await vault.adapter.exists(root,true),true);assert.equal((await vault.adapter.stat(root)).type,"folder");assert.ok((await vault.adapter.list(root)).folders.includes(base));}
  for(const path of["","/",base+"/Empty"]){const before=requests.length;let invoked=false;for(const action of[()=>vault.adapter.read(path),()=>vault.adapter.readBinary(path),()=>vault.adapter.write(path,"blocked"),()=>vault.adapter.writeBinary(path,new ArrayBuffer(0)),()=>vault.adapter.append(path,"blocked"),()=>vault.adapter.appendBinary(path,new ArrayBuffer(0)),()=>vault.adapter.process(path,()=>{invoked=true;return"blocked";})])await assert.rejects(action,/requires a file|folder/);assert.equal(invoked,false);assert.equal(requests.length,before);}
  for(const path of["../Escape","a/../Escape","C:/Escape","Bad\ud800.txt"]){await assert.rejects(vault.adapter.read(path));await assert.rejects(vault.adapter.write(path,"blocked"));}
  const path=base+"/Epoch.txt";await vault.adapter.write(path,"retained");const text=await(await host.request("/api/adapter/text?"+new URLSearchParams({root:directory,path,inspect:"true"}))).json(),binary=await(await host.request("/api/adapter/file?"+new URLSearchParams({root:directory,path}))).json();
  assert.equal((await host.request("/api/vault/open","POST",{path:directory})).status,200);
  assert.equal((await host.request("/api/adapter/text","PUT",{root:directory,path,content:"blocked",version:text.version,identity:text.identity})).status,409);
  assert.equal((await host.request("/api/adapter/file","PUT",{root:directory,path,base64:"AA==",version:binary.version,identity:binary.identity})).status,409);assert.equal(await readFile(join(directory,path),"utf8"),"retained");
});

test("native adapter visible text larger than 16 MiB retains checked read, process, append and overwrite support", {timeout:30000}, async t => {
  const{vault}=await clientVault(t),path="Adapter-large-"+crypto.randomUUID()+".txt",text="x".repeat(17*1024*1024)+"Ω 😀\r\n";
  await writeFile(join(directory,path),"\ufeff"+text);await vault.refresh();assert.equal(await vault.adapter.read(path),"\ufeff"+text);
  assert.equal(await vault.adapter.process(path,value=>value+"Processed"),"\ufeff"+text+"Processed");await vault.adapter.append(path,"Appended");assert.equal(await readFile(join(directory,path),"utf8"),"\ufeff"+text+"ProcessedAppended");
  await vault.adapter.write(path,"Small replacement Ω");assert.deepEqual(Buffer.from(await vault.adapter.readBinary(path)),Buffer.from("Small replacement Ω"));
});

test("native adapter operation tickets reject identical replacements, ancestor swaps, new descendants, replay and same-root reopen", async t => {
  const{vault}=await clientVault(t),base=".adapter-guards/"+crypto.randomUUID(),path=base+"/Parent/State.bin";await vault.adapter.write(path,"original");
  const prepare=async(operation="remove",source=path)=>await(await host.request("/api/adapter/operations/prepare","POST",{root:directory,operation,path:source,recursive:true})).json();
  const commit=review=>host.request("/api/adapter/operations/commit","POST",{root:directory,token:review.token});
  let review=await prepare();await rename(join(directory,path),join(directory,base,"Previous.bin"));await writeFile(join(directory,path),"original");assert.equal((await commit(review)).status,409);assert.equal((await commit(review)).status,428);
  review=await prepare();await rename(join(directory,base,"Parent"),join(directory,base,"OldParent"));await mkdir(join(directory,base,"Parent"));await rename(join(directory,base,"OldParent/State.bin"),join(directory,path));assert.equal((await commit(review)).status,409);assert.equal(await readFile(join(directory,path),"utf8"),"original");
  review=await prepare("rmdir",base+"/Parent");await mkdir(join(directory,base,"Parent/NewEmpty"));assert.equal((await commit(review)).status,409);
  review=await prepare();assert.equal((await host.request("/api/vault/open","POST",{path:directory})).status,200);assert.equal((await commit(review)).status,428);
  await assert.rejects(vault.adapter.rmdir(base,true), /configuration owner|selection|configuration selection/i);
  assert.equal(await readFile(join(directory,path),"utf8"),"original");
  vault.setSnapshot(await(await host.request("/api/vault")).json(),{select:true});await vault.adapter.rmdir(base,true);
});

test("native adapter path mutations refresh cached configuration on copy, rename and delete and preserve malformed saved bytes", async t => {
  const {server,folder}=await communityFixture(t),{vault,configuration}=await clientVault(t,server),id="app",target=".obsidian/app.json",source=".adapter-config/"+crypto.randomUUID()+".json",text='\ufeff{"value":"Ω 😀"}\r\n';
  await configuration.read(id);await vault.adapter.write(source,text);await vault.adapter.copy(source,target);assert.equal(configuration.get(id,"value"),"Ω 😀");assert.deepEqual(Buffer.from(await vault.adapter.readBinary(target)),Buffer.from(text));
  await vault.adapter.rename(target,target+".saved");assert.equal(configuration.get(id,"value"),undefined);
  await vault.adapter.write(source,"not-json");await assert.rejects(vault.adapter.copy(source,target),/storage changed|configuration/i);assert.equal(await readFile(join(folder,target),"utf8"),"not-json");assert.throws(()=>configuration.get(id,"value"),/configuration/);
  await vault.adapter.remove(target);assert.equal(configuration.get(id,"value"),undefined);await vault.adapter.remove(source);await vault.adapter.remove(target+".saved");
});

test("native adapter tree reviews reject exact reserved and trailing-dot/space descendants before issuing mutation tickets", async () => {
  const base = ".adapter-raw-names-" + crypto.randomUUID();
  await mkdir(join(directory, base));
  const bytes = Buffer.from([0, 255, 13, 10]);
  for (const [name, folder] of [["Trailing.", false], ["NUL.bin", false], ["Space ", true], ["Hidden.", true]]) {
    const raw = toNamespacedPath(join(directory, base, name)), child = folder ? toNamespacedPath(join(directory, base, name, "Kept.bin")) : raw;
    if (folder) { await mkdir(raw); }
    await writeFile(child, bytes);
    try {
      assert.ok((await readdir(join(directory, base))).includes(name), "the fixture must retain the exact invalid Windows name");
      for (const operation of ["copy", "rename", "rmdir", "trash-local", "trash-system"]) {
        const request = { root: directory, operation, path: base, recursive: true };
        if (operation === "copy" || operation === "rename") { request.newPath = base + "-destination"; }
        const response = await host.request("/api/adapter/operations/prepare", "POST", request);
        assert.equal(response.status, 400, operation + " must reject a tree with " + name);
        assert.equal((await response.json()).token, undefined);
        assert.deepEqual(await readFile(child), bytes);
        await assert.rejects(stat(join(directory, base + "-destination")), { code: "ENOENT" });
      }
    } finally {
      await unlink(child);
      if (folder) { await rmdir(raw); }
    }
  }
  await rmdir(join(directory, base));
});

test("native adapter directory copy does not require delete permission on its non-deletable source tree", async t => {
  const { server, folder } = await communityFixture(t), { vault } = await clientVault(t, server);
  const parent = join(folder, "Protected"), source = join(parent, "Source"), attempted = join(parent, "UnexpectedMove");
  await mkdir(join(source, "Empty"), { recursive: true });
  const bytes = Buffer.from([0, 255, 254, 13, 10]); await writeFile(join(source, ".raw"), bytes);
  const state = join(folder, "fixture-acl.txt"), restored = join(folder, "restored-acl.txt");
  const run = (tool, args) => new Promise((resolve, reject) => execFile(tool, args, { windowsHide: true, cwd: folder }, (error, stdout, stderr) => error ? reject(new Error(stderr || error.message, { cause: error })) : resolve(stdout)));
  const sid = (await run("whoami.exe", ["/user", "/fo", "csv", "/nh"])).match(/S-1-(?:\d+-)+\d+/)?.[0]; assert.ok(sid);
  await run("icacls.exe", ["Protected", "/save", state, "/t", "/q"]);
  const originalAcl = await readFile(state);
  assert.equal(originalAcl.toString("utf16le").split("(").some(ace => ace.startsWith("D;") && ace.includes(";" + sid + ")")), false, "the fresh fixture must not have a pre-existing deny for this user");
  try {
    await run("icacls.exe", [source, "/deny", "*" + sid + ":(DE)", "/q"]);
    await run("icacls.exe", [parent, "/deny", "*" + sid + ":(DC)", "/q"]);
    await assert.rejects(rename(source, attempted), error => error.code === "EPERM" || error.code === "EACCES", "the source must actually refuse deletion/rename");
    await vault.adapter.copy("Protected/Source", ".copied-without-delete");
    assert.deepEqual(await readFile(join(folder, ".copied-without-delete/.raw")), bytes);
    assert.equal((await stat(join(folder, ".copied-without-delete/Empty"))).isDirectory(), true);
    assert.deepEqual(await readFile(join(source, ".raw")), bytes);
  } finally {
    await run("icacls.exe", [parent, "/remove:d", "*" + sid, "/q"]);
    await run("icacls.exe", [source, "/remove:d", "*" + sid, "/q"]);
    await run("icacls.exe", ["Protected", "/save", restored, "/t", "/q"]);
    assert.deepEqual(await readFile(restored), originalAcl, "all fixture ACLs must be restored exactly");
  }
});

test("same-root adapter selection retirement rejects late mutation acknowledgements without adopting their stale inventory", async t => {
  const{vault}=await clientVault(t),source=".adapter-retire/"+crypto.randomUUID()+".bin",target="Adapter-late-"+crypto.randomUUID()+".bin";await vault.adapter.write(source,"saved bytes");
  const forwarding=globalThis.fetch;globalThis.fetch=async(input,...args)=>{const response=await forwarding(input,...args);if(typeof input==="string"&&input==="/api/adapter/operations/commit"){vault.beginSelection();vault.resources.resume();}return response;};
  try{await assert.rejects(vault.adapter.rename(source,target),/storage changed|selected workspace/i);assert.equal(vault.getFileByPath(target),null);assert.equal(await readFile(join(directory,target),"utf8"),"saved bytes");}
  finally{globalThis.fetch=forwarding;await vault.refresh();await vault.adapter.remove(target);}
});

async function communityFixture(t) {
  const folder = await mkdtemp(join(root, ".runtime", "community-api-test-"));
  const server = await startHost(folder);
  t.after(async () => { await server.stop(); await rm(folder, { recursive: true }); });
  return { server, folder };
}
function communityBundle(id, pluginVersion = "1.0.0", styles = "\ufeff.fixture { color: red; }\r\n") {
  const manifest = Buffer.from("\ufeff" + JSON.stringify({ id, name: "Community fixture", version: pluginVersion, description: "Never execute during management", author: "Fixture author", authorUrl: "https://example.invalid/author", minAppVersion: "1.0.0", isDesktopOnly: false, future: { preserve: true } }, null, 2).replaceAll("\n", "\r\n") + "\r\n");
  const code = Buffer.from(`\ufeffthrow new Error("Management must not execute ${pluginVersion}");\r\n`);
  const css = styles === null ? null : Buffer.from(styles);
  return { manifest, code, css, request: { version: null, manifestBase64: manifest.toString("base64"), codeBase64: code.toString("base64"), cssBase64: css?.toString("base64") ?? null } };
}
function communityFingerprint({ manifest, code, css }) {
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  return hash(hash(manifest) + "." + hash(code) + "." + (css === null ? "missing" : hash(css)));
}

test("native community downloads reject non-GitHub targets, arbitrary paths and invalid limits without changing the vault", async () => {
  for (const url of [
    "http://127.0.0.1/api/vault", "https://127.0.0.1/manifest.json", "file:///C:/Windows/win.ini",
    "https://github.com.evil.invalid/owner/repo/releases/download/1.0.0/main.js",
    "https://github.com@127.0.0.1/owner/repo/releases/download/1.0.0/main.js",
    "https://github.com/owner/repo/raw/HEAD/main.js",
    "https://raw.githubusercontent.com/owner/repo/HEAD/data.json",
    "https://raw.githubusercontent.com/owner/repo/HEAD/manifest.json?token=unexpected",
    "https://github.com/owner/repo/releases/download/1.0.0/main.js#fragment",
    "https://raw.githubusercontent.com/obsidianmd/obsidian-releases/HEAD/community-plugin-stats.json?x=1",
    "https://raw.githubusercontent.com/owner/repo/HEAD/README.md?token=x",
    "https://raw.githubusercontent.com/owner/repo/HEAD/docs/README.md",
  ]) {
    const response = await host.request("/api/community-download", "POST", { url, limit: 64 * 1024 });
    assert.equal(response.status, 400, url);
    assert.match((await response.json()).error, /Only public GitHub/);
  }
  for (const limit of [0, -1, 64 * 1024 + 1]) {
    const response = await host.request("/api/community-download", "POST", { url: "https://raw.githubusercontent.com/obsidianmd/obsidian-sample-plugin/HEAD/manifest.json", limit });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /size limit/);
  }
  assert.equal((await fetch(host.endpoint + "/api/community-download", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://raw.githubusercontent.com/obsidianmd/obsidian-sample-plugin/HEAD/manifest.json", limit: 65536 }) })).status, 401);
});

test("community enabled IDs read exact BOM bytes without rewriting and explicit writes guard shape, root and original version", async t => {
  const { server, folder } = await communityFixture(t);
  const path = join(folder, ".obsidian", "community-plugins.json"), url = "/api/community-plugins?root=" + encodeURIComponent(folder);
  assert.deepEqual(await (await server.request(url)).json(), { root: folder, version: null, enabled: [] });
  await assert.rejects(readFile(path), { code: "ENOENT" });
  await mkdir(join(folder, ".obsidian"));
  const original = Buffer.from('\ufeff[\r\n  "not-installed", "future-plugin", "not-installed"\r\n]\r\n');
  await writeFile(path, original);
  const before = await (await server.request(url)).json();
  assert.deepEqual(before.enabled, ["not-installed", "future-plugin"]);
  assert.equal(before.version, createHash("sha256").update(original).digest("hex"));
  assert.deepEqual(await readFile(path), original);
  for (const [body, status] of [
    [{ root: "another-vault", version: before.version, enabled: [] }, 409],
    [{ root: folder, version: null, enabled: [] }, 409],
    [{ root: folder, version: before.version, enabled: ["duplicate", "duplicate"] }, 400],
    [{ root: folder, version: before.version, enabled: ["CON"] }, 400],
    [{ root: folder, version: before.version, enabled: Array(4097).fill("bounded") }, 400],
  ]) {
    assert.equal((await server.request("/api/community-plugins", "PUT", body)).status, status);
    assert.deepEqual(await readFile(path), original);
  }
  const savedResponse = await server.request("/api/community-plugins", "PUT", { root: folder, version: before.version, enabled: ["not-installed", "new-plugin"] });
  assert.equal(savedResponse.status, 200);
  const saved = await savedResponse.json(), bytes = await readFile(path);
  assert.deepEqual([...bytes.subarray(0, 3)], [239, 187, 191]);
  assert.deepEqual(JSON.parse(bytes.toString("utf8").replace(/^\ufeff/, "")), saved.enabled);
  assert.equal((await server.request("/api/community-plugins", "PUT", { root: folder, version: before.version, enabled: [] })).status, 409);
  assert.deepEqual(await readFile(path), bytes);
  for (const invalid of [Buffer.from("\ufeff{}\r\n"), Buffer.from('["valid", 1]'), Buffer.from("[invalid"), Buffer.from([0xef, 0xbb, 0xbf, 0xc3, 0x28])]) {
    await writeFile(path, invalid);
    assert.equal((await server.request(url)).status, 422);
    assert.equal((await server.request("/api/community-plugins", "PUT", { root: folder, version: createHash("sha256").update(invalid).digest("hex"), enabled: [] })).status, 422);
    assert.deepEqual(await readFile(path), invalid);
  }
});

test("community create publishes exact downloaded assets without executing or enabling and refuses collisions, invalid bundles and missing main", async t => {
  const { server, folder } = await communityFixture(t);
  const id = "community-exact", bundle = communityBundle(id), api = "/api/community-plugins/" + id;
  const enabledPath = join(folder, ".obsidian", "community-plugins.json");
  await mkdir(join(folder, ".obsidian"), { recursive: true });
  const enabled = Buffer.from('\ufeff["missing-plugin"]\r\n');
  await writeFile(enabledPath, enabled);
  for (const badId of ["CON", "nul", "LPT1", "_invalid", "bad..id", "bad.", "bad.-id", "con.txt", "nul.a.b", "COM1.x", "lpt9.tar.gz", "bad.id\n", "bad\n", "a".repeat(129)]) {
    assert.equal((await server.request("/api/community-plugins/" + encodeURIComponent(badId), "POST", { root: folder, ...bundle.request })).status, 400);
  }
  for (const [request, status] of [
    [{ ...bundle.request, root: "stale-root" }, 409],
    [{ ...bundle.request, root: folder, manifestBase64: Buffer.from('{"id":"wrong","name":"Wrong","version":"1","description":"Wrong"}').toString("base64") }, 422],
    [{ ...bundle.request, root: folder, manifestBase64: Buffer.from('{"id":"community-exact","version":"1","description":"Missing name"}').toString("base64") }, 422],
    [{ ...bundle.request, root: folder, codeBase64: "AR==" }, 400],
    [{ ...bundle.request, root: folder, codeBase64: "wyg=" }, 422],
    [{ ...bundle.request, root: folder, cssBase64: "YQ==\r\n" }, 400],
    [{ ...bundle.request, root: folder, manifestBase64: Buffer.alloc(64 * 1024 + 1, 32).toString("base64") }, 400],
  ]) {
    assert.equal((await server.request(api, "POST", request)).status, status);
    await assert.rejects(stat(join(folder, ".obsidian", "plugins", id)), { code: "ENOENT" });
    assert.deepEqual(await readFile(enabledPath), enabled);
  }
  for (const [key, limit] of [["codeBase64", 16 * 1024 * 1024], ["cssBase64", 4 * 1024 * 1024]]) {
    assert.equal((await server.request(api, "POST", { root: folder, ...bundle.request, [key]: Buffer.alloc(limit + 1, 32).toString("base64") })).status, 400);
    await assert.rejects(stat(join(folder, ".obsidian", "plugins", id)), { code: "ENOENT" });
    assert.deepEqual(await readFile(enabledPath), enabled);
  }
  const pluginPath = join(folder, ".obsidian", "plugins", id);
  await mkdir(pluginPath, { recursive: true });
  assert.equal((await server.request(api, "POST", { root: folder, ...bundle.request })).status, 409);
  assert.deepEqual(await readdir(pluginPath), []);
  await rm(pluginPath, { recursive: true });
  const response = await server.request(api, "POST", { root: folder, ...bundle.request });
  assert.equal(response.status, 200);
  assert.ok((await response.json()).plugins.some(plugin => plugin.id === id));
  const installedResponse = await server.request(api + "?root=" + encodeURIComponent(folder));
  assert.equal(installedResponse.status, 200);
  const installed = await installedResponse.json();
  assert.equal(installed.version, communityFingerprint(bundle));
  assert.equal(installed.manifest.author, "Fixture author");
  assert.equal(installed.manifest.minAppVersion, "1.0.0");
  for (const [name, bytes] of [["manifest.json", bundle.manifest], ["main.js", bundle.code], ["styles.css", bundle.css]]) { assert.deepEqual(await readFile(join(pluginPath, name)), bytes); }
  assert.deepEqual(await readFile(enabledPath), enabled);
  assert.equal((await (await server.request("/api/plugins/" + id)).json()).manifest.authorUrl, "https://example.invalid/author");
  assert.equal((await server.request("/api/file?path=" + encodeURIComponent(".obsidian/plugins/" + id + "/main.js"))).status, 400);
  assert.equal((await server.request(api, "POST", { root: folder, ...bundle.request })).status, 409);
  await rm(join(pluginPath, "main.js"));
  assert.equal((await server.request(api + "?root=" + encodeURIComponent(folder))).status, 404);
  assert.equal((await server.request(api, "POST", { root: folder, ...bundle.request, version: installed.version })).status, 404);
  assert.equal((await server.request(api, "DELETE", { root: folder, version: installed.version })).status, 404);
  assert.deepEqual(await readFile(join(pluginPath, "manifest.json")), bundle.manifest);
});

test("community packages with safe dotted ids install, read and uninstall by their literal folder name", async t => {
  const { server, folder } = await communityFixture(t);
  const id = "obsidian.dotted-plugin_1", api = "/api/community-plugins/" + id, bundle = communityBundle(id);
  assert.equal((await server.request(api, "POST", { root: folder, ...bundle.request })).status, 200);
  const pluginPath = join(folder, ".obsidian", "plugins", id);
  assert.deepEqual(await readFile(join(pluginPath, "main.js")), bundle.code);
  const installed = await (await server.request(api + "?root=" + encodeURIComponent(folder))).json();
  assert.equal(installed.manifest.id, id);
  assert.equal((await (await server.request("/api/plugins/" + id)).json()).manifest.id, id);
  assert.equal((await server.request(api, "DELETE", { root: folder, version: installed.version })).status, 200);
  await assert.rejects(stat(pluginPath), { code: "ENOENT" });
});

test("community updates preserve data and unrelated files, remove obsolete CSS, reject stale bytes and uninstall only the reviewed directory", async t => {
  const { server, folder } = await communityFixture(t);
  const id = "community-managed", api = "/api/community-plugins/" + id, initial = communityBundle(id);
  assert.equal((await server.request(api, "POST", { root: folder, ...initial.request })).status, 200);
  const pluginPath = join(folder, ".obsidian", "plugins", id);
  const dataPath = join(pluginPath, "data.json"), opaque = Buffer.from([0, 255, 128, 13, 10]);
  assert.equal((await server.request("/api/plugins/" + id + "/data", "PUT", { retain: "plugin-owned" })).status, 204);
  const dataBytes = await readFile(dataPath);
  await mkdir(join(pluginPath, "assets"));
  await writeFile(join(pluginPath, "assets", "opaque.bin"), opaque);
  const url = api + "?root=" + encodeURIComponent(folder), before = await (await server.request(url)).json();
  assert.equal(before.version, communityFingerprint(initial), "Plugin data is excluded from the package fingerprint");
  const update = communityBundle(id, "2.0.0", null);
  assert.equal((await server.request(api, "POST", { root: folder, ...update.request, version: before.version })).status, 200);
  const after = await (await server.request(url)).json();
  assert.equal(after.version, communityFingerprint(update));
  assert.deepEqual(await readFile(join(pluginPath, "manifest.json")), update.manifest);
  assert.deepEqual(await readFile(join(pluginPath, "main.js")), update.code);
  await assert.rejects(readFile(join(pluginPath, "styles.css")), { code: "ENOENT" });
  assert.deepEqual(await readFile(dataPath), dataBytes);
  assert.deepEqual(await readFile(join(pluginPath, "assets", "opaque.bin")), opaque);
  const external = Buffer.from("\ufeff// Newer external main\r\n");
  await writeFile(join(pluginPath, "main.js"), external);
  for (const body of [{ root: folder, ...initial.request, version: before.version }, { root: folder, ...initial.request, version: after.version }, { root: "other-vault", ...initial.request, version: after.version }]) {
    assert.equal((await server.request(api, "POST", body)).status, 409);
    assert.deepEqual(await readFile(join(pluginPath, "main.js")), external);
    assert.deepEqual(await readFile(join(pluginPath, "manifest.json")), update.manifest);
    assert.deepEqual(await readFile(dataPath), dataBytes);
  }
  const enabledPath = join(folder, ".obsidian", "community-plugins.json"), enabled = Buffer.from('\ufeff["absent-plugin"]\r\n');
  await writeFile(enabledPath, enabled);
  const sibling = communityBundle("community-keep");
  assert.equal((await server.request("/api/community-plugins/community-keep", "POST", { root: folder, ...sibling.request })).status, 200);
  const current = await (await server.request(url)).json();
  for (const body of [{ root: folder, version: after.version }, { root: "other-vault", version: current.version }]) {
    assert.equal((await server.request(api, "DELETE", body)).status, 409);
    assert.deepEqual(await readFile(dataPath), dataBytes);
  }
  const removed = await server.request(api, "DELETE", { root: folder, version: current.version });
  assert.equal(removed.status, 200);
  assert.ok(!(await removed.json()).plugins.some(plugin => plugin.id === id));
  await assert.rejects(stat(pluginPath), { code: "ENOENT" });
  assert.deepEqual(await readFile(join(folder, ".obsidian", "plugins", "community-keep", "main.js")), sibling.code);
  assert.deepEqual(await readFile(enabledPath), enabled);
  assert.deepEqual(await readdir(join(folder, ".obsidian", "vault-dotnet-transactions")), []);
});

test("desktop vault-local storage survives reopening, isolates keys and observes other live connections", async t => {
  const folder = await mkdtemp(join(root, ".runtime", "profile-storage-test-"));
  t.after(() => rm(folder, { recursive: true }));
  const file = join(folder, "storage.sqlite"), first = createProfileStorage(file), second = createProfileStorage(file);
  try {
    first.setItem("vault-one:false", "false");
    first.setItem("vault-two:false", '{"nested":[0,false],"text":"Unicode λ"}');
    assert.equal(second.getItem("vault-one:false"), "false");
    second.setItem("vault-one:false", "0");
    assert.equal(first.getItem("vault-one:false"), "0");
    assert.equal(first.getItem("vault-two:false"), '{"nested":[0,false],"text":"Unicode λ"}');
    first.removeItem("vault-one:false");
    assert.equal(second.getItem("vault-one:false"), null);
  } finally { first.close(); second.close(); }
  const reopened = createProfileStorage(file);
  try {
    assert.equal(reopened.getItem("vault-one:false"), null);
    assert.equal(reopened.getItem("vault-two:false"), '{"nested":[0,false],"text":"Unicode λ"}');
  } finally { reopened.close(); }
});

test("desktop vault-local storage rejects invalid writes and corrupt databases without replacing previous data", async t => {
  const folder = await mkdtemp(join(root, ".runtime", "profile-storage-failure-test-"));
  t.after(() => rm(folder, { recursive: true }));
  const file = join(folder, "storage.sqlite"), storage = createProfileStorage(file);
  try {
    storage.setItem("retained", "original");
    assert.throws(() => storage.setItem("retained", undefined), TypeError);
    assert.throws(() => storage.removeItem(null), TypeError);
    assert.equal(storage.getItem("retained"), "original");
  } finally { storage.close(); }
  const invalid = join(folder, "invalid.sqlite"), bytes = Buffer.from("Not a database; do not replace.");
  await writeFile(invalid, bytes, { flag: "wx" });
  assert.throws(() => createProfileStorage(invalid), /not a database/);
  assert.deepEqual(await readFile(invalid), bytes);
});

test("loopback host requires its per-launch token and runs the .NET service", async () => {
  const denied = await fetch(host.endpoint + "/api/vault");
  assert.equal(denied.status, 401);
  const response = await host.request("/api/health");
  assert.equal(response.status, 200);
  const health = await response.json();
  assert.equal(health.application, "Slopsidian");
  assert.match(health.runtime, /^\.NET 10\./);
  assert.equal(health.compatibility, "experimental-subset");
});

test("metadata resolve events expose committed and dirty caches after links are ready, including changed target resolution", async t => {
  const { vault } = await clientVault(t);
  const source = await vault.create("Metadata Event Source.md", "---\nstatus: initial\n---\n[[Metadata Event Target]]\n");
  const sessions = new Map(), events = [];
  const app = {
    vault, workspace: { sessions, acceptExternalDocuments() {} },
    dotNet: { async invokeMethodAsync() {} }, async notifyEditor() {},
  };
  const cache = new client.MetadataCache(app);
  t.after(() => cache.pause());
  await cache.initialize(vault.rootPath);
  cache.on("changed", file => { if (file === source) { events.push("changed"); } });
  cache.on("resolve", file => {
    if (file === source) {
      events.push({ type: "resolve", status: cache.getFileCache(file).frontmatter.status, resolved: { ...cache.resolvedLinks[file.path] }, unresolved: { ...cache.unresolvedLinks[file.path] } });
    }
  });
  cache.on("resolved", () => events.push("resolved"));
  await vault.modify(source, "---\nstatus: committed\n---\n[[Metadata Event Target]]\n");
  await cache.refresh();
  assert.deepEqual(events, ["changed", { type: "resolve", status: "committed", resolved: {}, unresolved: { "Metadata Event Target": 1 } }, "resolved"]);
  events.length = 0;
  await cache.refresh();
  assert.deepEqual(events, ["resolved"], "An unchanged forced refresh must not re-notify per-file resolution.");
  events.length = 0;
  sessions.set(source.path, { document: await vault.readDocument(source.path), text: "---\nstatus: draft\n---\n[[Metadata Event Target]]\n", dirty: true, isSaving: false });
  cache.updateOpenDocuments();
  assert.deepEqual(events, ["changed", { type: "resolve", status: "draft", resolved: {}, unresolved: { "Metadata Event Target": 1 } }, "resolved"]);
  events.length = 0;
  const target = await vault.create("Metadata Event Target.md", "# Resolved target\n");
  await cache.refresh();
  assert.deepEqual(events, [{ type: "resolve", status: "draft", resolved: { [target.path]: 1 }, unresolved: {} }, "resolved"]);
});

test("unselected startup can safely create and open vaults without overwriting existing folders", async () => {
  const parent = join(directory, ".vault-selection");
  const existing = join(parent, "Existing vault");
  await mkdir(existing, { recursive: true });
  await writeFile(join(existing, "Keep.md"), "Existing notes must be preserved.\n");
  await writeFile(join(parent, "Existing file"), "Keep this file.");
  const unselected = await startHost();
  try {
    const initial = await (await unselected.request("/api/vault")).json();
    assert.equal(initial.root, null);
    assert.deepEqual(initial.files, []);
    assert.equal((await unselected.request("/api/workspace")).status, 409);
    for (const name of [null, "", "..", "../Escape", "Nested\\Vault", ".hidden", "CON", "Trailing.", "Trailing ", "a".repeat(256)]) {
      const rejected = await unselected.request("/api/vault/create", "POST", { name, parentPath: parent });
      assert.equal(rejected.status, 400, String(name));
      assert.ok((await rejected.json()).error);
    }
    for (const parentPath of [null, "relative", "C:\\invalid\0folder"]) {
      assert.equal((await unselected.request("/api/vault/create", "POST", { name: "Valid name", parentPath })).status, 400);
    }
    assert.equal((await unselected.request("/api/vault/create", "POST", { name: "Valid name", parentPath: join(parent, "Missing") })).status, 404);
    for (const name of ["Existing vault", "Existing file"]) {
      assert.equal((await unselected.request("/api/vault/create", "POST", { name, parentPath: parent })).status, 409);
    }
    assert.equal((await (await unselected.request("/api/vault")).json()).root, null);
    assert.equal(await readFile(join(existing, "Keep.md"), "utf8"), "Existing notes must be preserved.\n");
    assert.equal(await readFile(join(parent, "Existing file"), "utf8"), "Keep this file.");

    const createdPath = join(parent, "Created vault");
    const created = await unselected.request("/api/vault/create", "POST", { name: "Created vault", parentPath: parent });
    assert.equal(created.status, 200);
    const snapshot = await created.json();
    assert.equal(snapshot.root, createdPath);
    assert.deepEqual(snapshot.files, []);
    assert.deepEqual(await readdir(createdPath), []);
    const content = "# First note\nCreated in the new vault.\n";
    assert.equal((await unselected.request("/api/file", "POST", { path: "First.md", content })).status, 200);
    assert.equal(await readFile(join(createdPath, "First.md"), "utf8"), content);
    assert.equal((await unselected.request("/api/vault/create", "POST", { name: "Created vault", parentPath: parent })).status, 409);
    for (const path of [null, "relative", "C:\\invalid\0folder"]) {
      assert.equal((await unselected.request("/api/vault/open", "POST", { path })).status, 400);
    }
    assert.equal((await (await unselected.request("/api/vault")).json()).root, createdPath);
    const opened = await unselected.request("/api/vault/open", "POST", { path: existing });
    assert.equal(opened.status, 200);
    assert.equal((await opened.json()).root, existing);
    assert.equal(await readFile(join(createdPath, "First.md"), "utf8"), content);
    assert.deepEqual((await readdir(parent)).sort(), ["Created vault", "Existing file", "Existing vault"]);
  } finally {
    await unselected.stop();
  }
});

test("Markdown roundtrip is exact and conflicting saves do not overwrite newer content", async () => {
  const path = "Nested/Roundtrip.md";
  const content = "# Roundtrip\r\n\r\nSaved by C#. \u03bb \u4e2d\u6587\r\n";
  const created = await host.request("/api/file", "POST", { path, content });
  assert.equal(created.status, 200);
  const first = await created.json();
  assert.equal(await readFile(join(directory, "Nested", "Roundtrip.md"), "utf8"), content);
  const saved = await host.request("/api/file", "PUT", { path, content: content + "Second save.\r\n", version: first.version });
  assert.equal(saved.status, 200);
  const second = await saved.json();
  assert.equal(second.file.stat.ctime, first.file.stat.ctime);
  assert.notEqual(second.version, first.version);
  const conflict = await host.request("/api/file", "PUT", { path, content: "Must not overwrite.", version: first.version });
  assert.equal(conflict.status, 409);
  assert.equal(await readFile(join(directory, "Nested", "Roundtrip.md"), "utf8"), content + "Second save.\r\n");
  const external = "Changed by another editor.\n";
  await writeFile(join(directory, "Nested", "Roundtrip.md"), external);
  const externalConflict = await host.request("/api/file", "PUT", { path, content: "Stale text.", version: second.version });
  assert.equal(externalConflict.status, 409);
  assert.equal(await readFile(join(directory, "Nested", "Roundtrip.md"), "utf8"), external);
});

test("text-file reads and writes remain bound to their original vault even when both vaults contain identical bytes", async () => {
  const second = join(directory, ".root-scope-vault");
  await mkdir(second);
  await writeFile(join(directory, "Scoped.probeedit"), "Same original bytes.\n");
  await writeFile(join(second, "Scoped.probeedit"), "Same original bytes.\n");
  const before = await (await host.request("/api/file?path=Scoped.probeedit&root=" + encodeURIComponent(directory))).json();
  try {
    assert.equal((await host.request("/api/vault/open", "POST", { path: second })).status, 200);
    assert.equal((await host.request("/api/file?path=Scoped.probeedit&root=" + encodeURIComponent(directory))).status, 409);
    assert.equal((await host.request("/api/file", "PUT", { root: directory, path: "Scoped.probeedit", version: before.version, content: "A stale view must not write into the other vault." })).status, 409);
    const layout = workspaceLayout();
    const staleLayout = "/api/workspace?root=" + encodeURIComponent(directory);
    assert.equal((await host.request(staleLayout)).status, 409);
    assert.equal((await host.request(staleLayout, "PUT", layout)).status, 409);
    assert.equal((await host.request("/api/workspace/validate?root=" + encodeURIComponent(directory), "POST", layout)).status, 409);
    assert.equal((await host.request("/api/workspace/validate?root=" + encodeURIComponent(second), "POST", layout)).status, 200);
    await assert.rejects(readFile(join(second, ".obsidian", "vault-dotnet-workspace.json")), { code: "ENOENT" });
    assert.equal(await readFile(join(second, "Scoped.probeedit"), "utf8"), "Same original bytes.\n");
    const current = await host.request("/api/file?path=Scoped.probeedit&root=" + encodeURIComponent(second));
    assert.equal(current.status, 200);
    assert.equal((await current.json()).version, before.version);
  } finally {
    await host.request("/api/vault/open", "POST", { path: directory });
  }
});

test("reading-view images retain raster/SVG transport bytes and reject private paths, stale roots and unsupported types", async () => {
  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 255, 0, 128]);
  await writeFile(join(directory, "Image.png"), bytes);
  await writeFile(join(directory, "Active.svg"), '<svg xmlns="http://www.w3.org/2000/svg"><script>throw 1</script></svg>');
  await writeFile(join(directory, "Unsupported.constructor"), bytes);
  const query = path => "/api/resource?root=" + encodeURIComponent(directory) + "&path=" + encodeURIComponent(path);
  const response = await host.request(query("Image.png"));
  assert.equal(response.status, 200);
  const resource = await response.json();
  assert.equal(resource.contentType, "image/png");
  assert.deepEqual(Buffer.from(resource.base64, "base64"), bytes);
  assert.equal((await host.request("/api/resource?root=old-vault&path=Image.png")).status, 409);
  assert.equal((await host.request(query("../Image.png"))).status, 400);
  assert.equal((await host.request(query(".obsidian/workspace.json"))).status, 400);
  const vector = await (await host.request(query("Active.svg"))).json();
  assert.equal(vector.contentType, "image/svg+xml");
  assert.equal(Buffer.from(vector.base64, "base64").toString("utf8"), '<svg xmlns="http://www.w3.org/2000/svg"><script>throw 1</script></svg>', "Actual renderer sanitization is separate from exact-byte resource transport");
  assert.equal((await host.request(query("Unsupported.constructor"))).status, 415);
  assert.equal((await host.request(query("Missing.png"))).status, 404);
});

test("native SVG resources enforce the existing binary byte limit", async () => {
  await writeFile(join(directory, "Too large.svg"), Buffer.alloc(16 * 1024 * 1024 + 1));
  const response = await host.request("/api/resource?root=" + encodeURIComponent(directory) + "&path=Too%20large.svg");
  assert.equal(response.status, 413);
});

test("editing preserves an existing UTF-8 BOM and rejects accidental create-overwrite", async () => {
  const response = await host.request("/api/file?path=BOM.md");
  const original = await response.json();
  assert.equal(original.content, "Original\r\n");
  const updated = await host.request("/api/file", "PUT", { path: "BOM.md", content: "Updated\r\n", version: original.version });
  assert.equal(updated.status, 200);
  assert.deepEqual(await readFile(join(directory, "BOM.md")), Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from("Updated\r\n")]));
  const duplicate = await host.request("/api/file", "POST", { path: "BOM.md", content: "Overwrite" });
  assert.equal(duplicate.status, 409);
});

test("file operations reject traversal, absolute paths, and hidden configuration access", async () => {
  for (const path of ["../outside.md", "nested/../../outside.md", "C:\\outside.md", ".obsidian/community-plugins.json", "nested//note.md", "folder./note.md", "folder /note.md", "CON.md"]) {
    const response = await host.request("/api/file", "POST", { path, content: "Not allowed" });
    assert.equal(response.status, 400, path);
  }
  const missingVersion = await host.request("/api/file", "PUT", { path: "Welcome.md", content: "No version" });
  assert.equal(missingVersion.status, 428);
  for (const body of [{ path: null, content: "" }, { path: "Invalid.md", content: null }]) {
    const invalid = await host.request("/api/file", "POST", body);
    assert.equal(invalid.status, 400);
    assert.ok((await invalid.json()).error);
  }
});

test("adapter stats inspect actual hidden and visible paths with missing, root and path guards", async t => {
  const path = ".obsidian/adapter-stat.json", text = '{ "value": "\u03bb" }\r\n';
  await writeFile(join(directory, path), text);
  await writeFile(join(directory, ".obsidian", "adapter-empty.json"), "");
  const { vault } = await clientVault(t);
  assert.equal(vault.getAbstractFileByPath(path), null);
  const actual = await vault.adapter.stat(path), disk = await stat(join(directory, path));
  assert.equal(actual.type, "file");
  assert.equal(actual.size, disk.size);
  assert.equal(actual.mtime, Math.trunc(disk.mtimeMs));
  assert.equal(actual.ctime, Math.trunc(disk.birthtimeMs));
  assert.equal(await vault.adapter.exists(path), true);
  assert.equal((await vault.adapter.stat(".obsidian/adapter-empty.json")).size, 0);
  assert.equal((await vault.adapter.stat(".obsidian")).type, "folder");
  assert.equal((await vault.adapter.stat("/")).type, "folder");
  assert.equal((await vault.adapter.stat("BOM.md")).type, "file");
  assert.equal(await vault.adapter.stat(".obsidian/adapter-absent.json"), null);
  assert.equal(await vault.adapter.exists(".obsidian/adapter-absent.json"), false);
  assert.equal(await vault.adapter.stat("BOM.md/child"), null);
  const url = path => "/api/adapter/stat?" + new URLSearchParams({ root: directory, path });
  for (const invalid of ["../Outside", ".obsidian/../Outside", "C:\\Windows\\win.ini", "/outside", "file:stream", "CON"]) {
    assert.equal((await host.request(url(invalid))).status, 400, invalid);
  }
  assert.equal((await host.request("/api/adapter/stat?" + new URLSearchParams({ root: "stale-root", path }))).status, 409);
  assert.equal((await host.request("/api/file?path=" + encodeURIComponent(path))).status, 400, "Raw metadata must not widen ordinary text-file access.");
  assert.equal(await readFile(join(directory, path), "utf8"), text);
});

test("plugin data has a real JSON-null initial state and persists independently", async () => {
  const initial = await host.request("/api/plugins/sample-plugin/data");
  assert.equal(initial.status, 200);
  assert.equal(await initial.text(), "null");
  const data = { mySetting: "Persisted by the C# host" };
  const written = await host.request("/api/plugins/sample-plugin/data", "PUT", data);
  assert.equal(written.status, 204);
  assert.deepEqual(JSON.parse(await readFile(join(directory, ".obsidian", "plugins", "sample-plugin", "data.json"), "utf8")), data);
  assert.deepEqual(await (await host.request("/api/plugins/sample-plugin/data")).json(), data);
  await writeFile(join(directory, ".obsidian", "plugins", "sample-plugin", "data.json"), "{invalid");
  assert.equal((await host.request("/api/plugins/sample-plugin/data")).status, 422);
});

test("malformed plugins remain visible with a specific error instead of being silently skipped", async () => {
  const folder = join(directory, ".obsidian", "plugins", "broken-plugin");
  await mkdir(folder);
  await writeFile(join(folder, "manifest.json"), "{invalid");
  const snapshot = await (await host.request("/api/vault")).json();
  const plugin = snapshot.plugins.find(item => item.id === "broken-plugin");
  assert.ok(plugin?.error);
  const source = await host.request("/api/plugins/broken-plugin");
  assert.equal(source.status, 422);
});

function workspaceLayout() {
  return {
    version: 1,
    main: {
      id: "main", type: "split", direction: "vertical",
      children: [
        {
          id: "first-tabs", type: "tabs", currentTab: 1,
          children: [
            { id: "welcome-leaf", type: "leaf", state: { type: "markdown", state: { file: "Welcome.md" }, pinned: false } },
            { id: "bom-leaf", type: "leaf", state: { type: "markdown", state: { file: "BOM.md" }, pinned: true } },
          ],
        },
        { id: "second-tabs", type: "tabs", currentTab: 0, children: [{ id: "empty-leaf", type: "leaf", state: { type: "empty", pinned: false } }] },
      ],
    },
    active: "bom-leaf",
    left: { width: 245, collapsed: false },
    right: { width: 270, collapsed: true },
  };
}

test("workspace validation retains missing notes while refusing unsafe and linked paths", async t => {
  const owned = await mkdtemp(join(root, ".runtime", "workspace-path-contract-"));
  const vault = join(owned, "vault"), outside = join(owned, "outside"), linked = join(vault, "Linked"), broken = join(vault, "Broken");
  let server;
  t.after(async () => {
    if (server) { await server.stop(); }
    for (const path of [linked, broken]) { await unlink(path).catch(error => { if (error.code !== "ENOENT") { throw error; } }); }
    assert.equal(dirname(owned), join(root, ".runtime"));
    assert.match(basename(owned), /^workspace-path-contract-/);
    await rm(owned, { recursive: true });
  });
  await mkdir(vault); await mkdir(outside);
  const originalNote = Buffer.from("\ufeff# Retained\r\nExact original note bytes.\r\n");
  const outsideNote = Buffer.from("# Outside\r\nNever follow or change the junction target.\r\n");
  await writeFile(join(vault, "Deleted.md"), originalNote);
  await writeFile(join(vault, "Keep.md"), originalNote);
  await writeFile(join(outside, "Keep.md"), outsideNote);
  server = await startHost(vault);
  const layout = workspaceLayout(), first = layout.main.children[0].children[0].state.state, second = layout.main.children[0].children[1].state.state;
  first.file = "Deleted.md"; second.file = "Keep.md";
  const url = "/api/workspace?" + new URLSearchParams({ root: vault });
  const validateUrl = "/api/workspace/validate?" + new URLSearchParams({ root: vault });
  assert.equal((await server.request(url, "PUT", layout)).status, 204);
  assert.deepEqual(await readFile(join(vault, "Deleted.md")), originalNote);
  await unlink(join(vault, "Deleted.md"));
  second.file = "Absent parent/Missing.md";
  // Exercise the API contract for deleted files and absent parents; the former Exists/GetAttributes race was timing dependent.
  assert.equal((await server.request(validateUrl, "POST", layout)).status, 200);
  assert.equal((await server.request(url, "PUT", layout)).status, 204);
  const read = await server.request(url);
  assert.equal(read.status, 200);
  const saved = await read.json();
  assert.equal(saved.main.children[0].children[0].state.state.file, first.file);
  assert.equal(saved.main.children[0].children[1].state.state.file, second.file);
  assert.equal((await server.request("/api/file?" + new URLSearchParams({ root: vault, path: first.file }))).status, 404);
  await assert.rejects(stat(join(vault, "Deleted.md")), { code: "ENOENT" });
  await assert.rejects(stat(join(vault, "Absent parent")), { code: "ENOENT" });
  const workspacePath = join(vault, ".obsidian", "vault-dotnet-workspace.json"), savedBytes = await readFile(workspacePath);
  await symlink(outside, linked, "junction");
  await symlink(join(outside, "Missing target"), broken, "junction");
  for (const path of ["../outside/Keep.md", "Folder/../../outside/Keep.md", join(outside, "Keep.md"), ".obsidian/workspace.json", "Linked/Keep.md", "Linked/Absent.md", "Broken/Absent.md"]) {
    const invalid = structuredClone(layout);
    invalid.main.children[0].children[0].state.state.file = path;
    for (const [endpoint, method] of [[validateUrl, "POST"], [url, "PUT"]]) {
      const response = await server.request(endpoint, method, invalid);
      assert.equal(response.status, 400, method + " " + path);
      assert.ok((await response.json()).error);
    }
    assert.deepEqual(await readFile(workspacePath), savedBytes);
  }
  const resource = await server.request("/api/file?" + new URLSearchParams({ root: vault, path: "Linked/Keep.md" }));
  assert.equal(resource.status, 400);
  assert.match((await resource.json()).error, /Symbolic links and junctions/);
  assert.deepEqual(await readFile(join(vault, "Keep.md")), originalNote);
  assert.deepEqual(await readFile(join(outside, "Keep.md")), outsideNote);
  await assert.rejects(stat(join(outside, "Absent.md")), { code: "ENOENT" });
});

test("per-vault workspace survives a host restart without modifying Obsidian's own layout", async () => {
  const path = join(directory, ".obsidian", "vault-dotnet-workspace.json");
  await rm(path, { force: true });
  assert.equal(await (await host.request("/api/workspace")).text(), "null");
  const original = '{"main":{"type":"original-layout"},"unknown":{"preserve":true}}\n';
  await writeFile(join(directory, ".obsidian", "workspace.json"), original);
  const layout = workspaceLayout();
  layout.main.children[0].children[1].state.state.mode = "preview";
  layout.main.children[0].dimension = 63.25;
  layout.main.children[1].dimension = 36.75;
  layout.main.children[0].stacked = true;
  layout.main.children[1].stacked = false;
  layout.main.children[0].children[1].state.state.source = false;
  layout.main.children[0].children[0].state.state.source = true;
  const custom = { type: "fixture:panel", state: { label: "Retained", filter: ["one", "two"], mode: { opaque: true }, future: { nested: [null, true, 3] } }, pinned: true };
  layout.main.children[0].children.push({ id: "custom-main", type: "leaf", state: custom });
  layout.left.root = {
    id: "left-root", type: "split", direction: "horizontal", children: [
      { id: "left-tabs", type: "tabs", currentTab: 0, children: [{ id: "custom-side", type: "leaf", state: custom }] },
    ],
  };
  layout.active = "custom-side";
  assert.equal((await host.request("/api/workspace", "PUT", layout)).status, 204);
  const saved = JSON.parse(await readFile(path, "utf8"));
  assert.deepEqual(saved.main.children.map(child => child.dimension), [63.25, 36.75]);
  assert.equal(saved.main.children[0].stacked, true);
  assert.equal(saved.main.children[1].stacked, false);
  assert.equal(saved.main.children[0].children[1].state.state.file, "BOM.md");
  assert.equal(saved.main.children[0].children[1].state.pinned, true);
  assert.equal(saved.main.children[0].children[1].state.state.mode, "preview");
  assert.equal(saved.main.children[0].children[1].state.state.source, false);
  assert.equal(saved.main.children[0].children[0].state.state.source, true);
  assert.equal(Object.hasOwn(saved.main.children[0].children[0].state.state, "mode"), false);
  assert.equal(saved.main.children[0].currentTab, 1);
  assert.equal(saved.active, "custom-side");
  assert.equal(saved.left.width, layout.left.width);
  assert.equal(saved.left.collapsed, layout.left.collapsed);
  assert.deepEqual(saved.main.children[0].children[2].state, custom);
  assert.deepEqual(saved.left.root.children[0].children[0].state, custom);
  await host.stop();
  host = await startHost(directory);
  assert.deepEqual(await (await host.request("/api/workspace")).json(), saved);
  assert.equal(await readFile(join(directory, ".obsidian", "workspace.json"), "utf8"), original);
});

test("invalid workspace trees and paths cannot replace a valid saved layout", async () => {
  const path = join(directory, ".obsidian", "vault-dotnet-workspace.json");
  const original = await readFile(path, "utf8");
  const mutations = [
    layout => { layout.main.stacked = true; },
    layout => { layout.main.children[0].children[0].stacked = true; },
    layout => { layout.main.children[0].stacked = "true"; },
    layout => { layout.main.children[0].stacked = 1; },
    layout => { layout.main.children[0].stacked = null; },
    layout => { layout.left.root = { id: "side-stack-root", type: "split", direction: "horizontal", children: [{ id: "side-stack-tabs", type: "tabs", stacked: true, currentTab: 0, children: [{ id: "side-stack-note", type: "leaf", state: { type: "empty", state: {} } }] }] }; },
    layout => { layout.main.children[0].dimension = 0; },
    layout => { layout.main.children[0].dimension = -1; },
    layout => { layout.main.children[0].dimension = 101; },
    layout => { layout.main.children[0].dimension = "50"; },
    layout => { layout.main.type = "tabs"; },
    layout => { layout.main.children[0].children[1].id = "welcome-leaf"; },
    layout => { layout.main.children[0].children[0].state.state.file = "../outside.md"; },
    layout => { layout.main.children[0].children[0].state.state.file = null; },
    layout => { layout.main.children[0].currentTab = 10; },
    layout => { layout.main.children[0].children[0].state.type = ""; },
    layout => { layout.main.children[0].children[0].state = { type: "fixture:panel", state: [], pinned: false }; },
    layout => { layout.main.children[0].children[0].state.type = "invalid\u0000view"; },
    layout => { layout.left.root = { ...layout.main, id: "left-root" }; },
    layout => { layout.right.root = layout.main.children[0]; },
    layout => { layout.main.children[0].children[0].state.state.mode = "invalid"; },
    layout => { layout.main.children[0].children[0].state.state.source = "false"; },
    layout => { layout.main.children[0].children[0].state.state.source = 0; },
    layout => { layout.active = "unknown-leaf"; },
    layout => { layout.left.width = 0; },
  ];
  for (const mutate of mutations) {
    const layout = workspaceLayout();
    mutate(layout);
    assert.equal((await host.request("/api/workspace/validate?root=" + encodeURIComponent(directory), "POST", layout)).status, 400);
    const rejected = await host.request("/api/workspace", "PUT", layout);
    assert.equal(rejected.status, 400, JSON.stringify(layout));
    assert.ok((await rejected.json()).error);
    assert.equal(await readFile(path, "utf8"), original);
  }
  await writeFile(path, "{invalid");
  assert.equal((await host.request("/api/workspace")).status, 422);
  await writeFile(path, original);
});

test("client vault processing serializes real writes and rejects invalid, failed and retargeted callbacks without losing bytes", async t => {
  const path = "Client process.md";
  const initial = "Original \u03bb\r\n";
  await writeFile(join(directory, path), Buffer.from("\ufeff" + initial));
  const { vault, requests } = await clientVault(t);
  const file = vault.getFileByPath(path);
  const observed = [];
  vault.on("modify", changed => { if (changed === file) { observed.push(changed.path); } });
  const first = vault.process(file, text => text + "First\r\n");
  const second = vault.process(file, text => text + "Second\r\n");
  const expected = initial + "First\r\nSecond\r\n";
  assert.deepEqual(await Promise.all([first, second]), [initial + "First\r\n", expected]);
  assert.deepEqual(observed, [path, path]);
  const writes = () => requests.filter(request => request.path === "/api/file" && request.method === "PUT").length;
  assert.equal(writes(), 2);
  assert.equal(await vault.process(file, text => text), expected);
  assert.equal(writes(), 2, "An unchanged callback must not rewrite the file or emit another modification");
  assert.deepEqual(observed, [path, path]);
  const failure = new Error("Actual callback failure");
  const failed = vault.process(file, () => { throw failure; });
  const following = vault.process(file, text => text + "Recovered\r\n");
  await assert.rejects(failed, error => error === failure);
  assert.equal(await following, expected + "Recovered\r\n");
  await assert.rejects(vault.process(file, () => undefined), /return text synchronously/);
  await assert.rejects(vault.process(file, async () => "Not synchronous"), /return text synchronously/);
  await assert.rejects(vault.process(file, () => "Not supported", { encoding: "utf16" }), /Unsupported write option/);
  const beforeRetarget = writes();
  await assert.rejects(vault.process(file, text => {
    vault.setSnapshot({ root: directory + "-other", name: "Other", files: [], plugins: [] });
    return text + "Must not be written";
  }), /file or selected vault changed/);
  assert.equal(writes(), beforeRetarget);
  assert.deepEqual(await readFile(join(directory, path)), Buffer.from("\ufeff" + expected + "Recovered\r\n"));
});

test("SDK text write options set actual native timestamps through create, modify, process and queued adapter/Vault append", async t => {
  const { vault, requests } = await clientVault(t);
  const path = "Write contract Ω.md", ctime = 1577836800123, mtime = 1609459200456;
  const file = await vault.create(path, "# Ω 😀\r\n", { ctime, mtime });
  const check = async (text, expected) => {
    assert.deepEqual(await readFile(join(directory, path)), Buffer.from(text));
    const disk = await stat(join(directory, path));
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(file.stat[key], value, key + " model");
      assert.equal(Math.round(key === "ctime" ? disk.birthtimeMs : disk.mtimeMs), value, key + " disk");
    }
  };
  await check("# Ω 😀\r\n", { ctime, mtime });
  await vault.modify(file, "# Modified\r\n", { mtime: mtime + 1 });
  await check("# Modified\r\n", { ctime, mtime: mtime + 1 });
  await vault.adapter.write(path, "# Adapter\r\n", { ctime: ctime + 1, mtime: mtime + 2 });
  await check("# Adapter\r\n", { ctime: ctime + 1, mtime: mtime + 2 });
  const captured = { mtime: mtime + 3 };
  const first = vault.append(file, "First\r\n", captured);
  captured.mtime = mtime + 999;
  const second = vault.adapter.append(path, "Second\r\n", { mtime: mtime + 4 });
  const third = vault.adapter.process(path, text => text + "Third\r\n", { mtime: mtime + 5 });
  await Promise.all([first, second, third]);
  const expected = "# Adapter\r\nFirst\r\nSecond\r\nThird\r\n";
  await check(expected, { ctime: ctime + 1, mtime: mtime + 5 });
  const writes = () => requests.filter(r => r.path === "/api/file" && r.method === "PUT").length;
  const before = writes();
  assert.equal(await vault.process(file, text => text, { mtime: mtime + 6 }), expected);
  assert.equal(writes(), before + 1, "A timestamp-only operation must not be discarded as a text no-op");
  await check(expected, { ctime: ctime + 1, mtime: mtime + 6 });
  await vault.append(file, "", {});
  assert.equal(writes(), before + 1);
  await vault.modify(file, expected + "Default\r\n");
  await check(expected + "Default\r\n", { ctime: ctime + 1 });
  assert.ok(file.stat.mtime > mtime + 6, "Default writes retain normal physical modification times");
});

test("SDK binary write options and mixed append queues retain exact bytes, captured inputs and physical metadata", async t => {
  const { vault } = await clientVault(t), path = "Write contract.bin";
  const bytes = values => Uint8Array.from(values).buffer;
  const ctime = 1577836800789, mtime = 1609459200123;
  const file = await vault.createBinary(path, bytes([0, 255, 254]), { ctime, mtime });
  assert.equal(file.stat.ctime, ctime); assert.equal(file.stat.mtime, mtime);
  await vault.modifyBinary(file, bytes([0, 128]), { mtime: mtime + 1 });
  await vault.adapter.writeBinary(path, bytes([0, 255]), { ctime: ctime + 1, mtime: mtime + 2 });
  const addition = Uint8Array.from([254, 128]);
  const first = vault.appendBinary(file, addition.buffer, { mtime: mtime + 3 });
  addition.fill(42);
  const second = vault.adapter.appendBinary(path, bytes([13, 10, 0]), { mtime: mtime + 4 });
  await Promise.all([first, second]);
  assert.deepEqual(await readFile(join(directory, path)), Buffer.from([0, 255, 254, 128, 13, 10, 0]));
  const physical = await stat(join(directory, path));
  assert.equal(Math.round(physical.birthtimeMs), ctime + 1); assert.equal(Math.round(physical.mtimeMs), mtime + 4);
  assert.equal(file.stat.ctime, ctime + 1); assert.equal(file.stat.mtime, mtime + 4);
  const text = await vault.create("Mixed append queue.md", "\ufeffStart Ω\r\n");
  await Promise.all([vault.append(text, "Text\r\n"), vault.appendBinary(text, new TextEncoder().encode("Binary 😀\r\n").buffer), vault.adapter.process(text.path, value => value + "Process\r\n")]);
  assert.deepEqual(await readFile(join(directory, text.path)), Buffer.from("\ufeffStart Ω\r\nText\r\nBinary 😀\r\nProcess\r\n"));
});

test("invalid public write options fail before callbacks, filesystem requests, folder creation or byte changes", async t => {
  const { vault, requests } = await clientVault(t);
  const file = vault.getFileByPath("BOM.md"), before = await readFile(join(directory, file.path));
  for (const options of [null, [], 1, "mtime", { future: true }, { ctime: null }, { mtime: "1" }, { mtime: NaN }, { mtime: Infinity }, { mtime: 1.5 }, { ctime: -11644473600000 }, { mtime: 253402214400000 }, { [Symbol("hidden")]: true }]) {
    const count = requests.length;
    let callbacks = 0;
    await assert.rejects(vault.process(file, value => { callbacks++; return value + "Lost"; }, options));
    await assert.rejects(vault.create("invalid-write-options/New.md", "Bad", options));
    await assert.rejects(vault.modify(file, "Bad", options));
    await assert.rejects(vault.append(file, "Bad", options));
    await assert.rejects(vault.createBinary("invalid-write-options/New.bin", new ArrayBuffer(0), options));
    await assert.rejects(vault.modifyBinary(file, new ArrayBuffer(0), options));
    await assert.rejects(vault.appendBinary(file, new ArrayBuffer(0), options));
    await assert.rejects(vault.adapter.write("invalid-write-options/New.md", "Bad", options));
    await assert.rejects(vault.adapter.writeBinary("invalid-write-options/New.bin", new ArrayBuffer(0), options));
    assert.equal(callbacks, 0); assert.equal(requests.length, count);
  }
  await assert.rejects(stat(join(directory, "invalid-write-options")), { code: "ENOENT" });
  assert.deepEqual(await readFile(join(directory, file.path)), before);
});

test("native routes reject malformed timestamp options on all text/binary create and replace routes before changing physical files", async () => {
  const path = "BOM.md", before = await readFile(join(directory, path));
  const version = createHash("sha256").update(before).digest("hex");
  for (const options of [null, [], 1, { encoding: "utf16" }, { mtime: null }, { mtime: "1" }, { mtime: 1.5 }, { ctime: -11644473600000 }, { mtime: 253402214400000 }]) {
    for (const endpoint of ["/api/file", "/api/binary"]) for (const method of ["POST", "PUT"]) {
      const response = await host.request(endpoint, method, { root: directory, path: method === "PUT" ? path : "raw-invalid-options/new.md", content: "Bad", base64: "AA==", version, options });
      assert.equal(response.status, 400, JSON.stringify({ endpoint, method, options, response: await response.text() }));
    }
  }
  await assert.rejects(stat(join(directory, "raw-invalid-options")), { code: "ENOENT" });
  assert.deepEqual(await readFile(join(directory, path)), before);
});

test("native timestamp boundary writes retain Unix epoch zero, pre-epoch values and both exact supported endpoints", async t => {
  const { vault } = await clientVault(t);
  for (const time of [0, -1000, -11644473599999, 253402214399999]) {
    const file = await vault.create(`Timestamp ${time}.md`, "Actual time boundary Ω\r\n", { ctime: time, mtime: time });
    assert.equal(file.stat.ctime, time); assert.equal(file.stat.mtime, time);
    const saved = await vault.adapter.stat(file.path);
    assert.equal(saved.ctime, time); assert.equal(saved.mtime, time);
    assert.deepEqual(await readFile(join(directory, file.path)), Buffer.from("Actual time boundary Ω\r\n"));
  }
});

test("native adapter reads and version/identity guarded writes support hidden exact bytes without exposing them as TFiles", async t => {
  const { vault } = await clientVault(t), path = ".obsidian/adapter-io/State Ω.json";
  const initial = "\ufeff{\"state\":\"Ω 😀\"}\r\n";
  await vault.adapter.write(path, initial, { ctime: 1577836800123, mtime: 1609459200456 });
  assert.equal(await vault.adapter.read(path), initial);
  assert.deepEqual(Buffer.from(await vault.adapter.readBinary(path)), Buffer.from(initial));
  assert.equal(vault.getAbstractFileByPath(path), null);
  assert.equal((await vault.adapter.stat(path)).ctime, 1577836800123);
  assert.equal((await vault.adapter.stat(path)).mtime, 1609459200456);
  const addition = new TextEncoder().encode("Binary\r\n");
  const first = vault.adapter.append(path, "Text\r\n");
  const second = vault.adapter.appendBinary(path, addition.buffer);
  addition.fill(42);
  const third = vault.adapter.process(path, value => value + "Process\r\n");
  await Promise.all([first, second, third]);
  const expected = initial + "Text\r\nBinary\r\nProcess\r\n";
  assert.deepEqual(await readFile(join(directory, path)), Buffer.from(expected));
  let called = false;
  await assert.rejects(vault.adapter.process(path, () => { called = true; throw new Error("Recover hidden queue"); }), /Recover hidden queue/);
  assert.equal(called, true);
  await vault.adapter.append(path, "Recovered\r\n");
  assert.deepEqual(await readFile(join(directory, path)), Buffer.from(expected + "Recovered\r\n"));
  await vault.adapter.append(".obsidian/adapter-io/New.txt", "Created by append\r\n");
  assert.equal(await readFile(join(directory, ".obsidian/adapter-io/New.txt"), "utf8"), "Created by append\r\n");
  const binary = ".obsidian/adapter-io/Raw.bin", bytes = Buffer.from([0, 255, 254, 128]);
  await vault.adapter.writeBinary(binary, Uint8Array.from(bytes).buffer);
  assert.deepEqual(Buffer.from(await vault.adapter.readBinary(binary)), bytes);
  await assert.rejects(vault.adapter.read(binary), /not valid UTF-8/);
  called = false;
  await assert.rejects(vault.adapter.process(binary, () => { called = true; return "Must not replace"; }), /not valid UTF-8/);
  assert.equal(called, false); assert.deepEqual(await readFile(join(directory, binary)), bytes);
});

test("native adapter identity rejects same-byte file replacement and replaced ancestors even when the file itself was retained", async () => {
  const path = ".obsidian/adapter-identities/File.bin", original = Buffer.from([0, 255, 42]);
  await mkdir(join(directory, ".obsidian/adapter-identities"), { recursive: true }); await writeFile(join(directory, path), original);
  const read = async () => (await host.request("/api/adapter/file?" + new URLSearchParams({ root: directory, path }))).json();
  const put = receipt => host.request("/api/adapter/file", "PUT", { root: directory, path, version: receipt.version, identity: receipt.identity, base64: "AQ==" });
  const first = await read(); assert.match(first.identity, /^[a-f0-9]{64}$/);
  await writeFile(join(directory, path + ".external"), original); await rename(join(directory, path + ".external"), join(directory, path));
  assert.equal((await put(first)).status, 409); assert.deepEqual(await readFile(join(directory, path)), original);
  const second = await read();
  await rename(join(directory, ".obsidian/adapter-identities"), join(directory, ".obsidian/adapter-identities-old"));
  await mkdir(join(directory, ".obsidian/adapter-identities"));
  await rename(join(directory, ".obsidian/adapter-identities-old/File.bin"), join(directory, path));
  assert.equal((await put(second)).status, 409); assert.deepEqual(await readFile(join(directory, path)), original);
  const current = await read(); assert.equal((await put(current)).status, 200); assert.deepEqual(await readFile(join(directory, path)), Buffer.from([1]));
});

test("hidden adapter configuration writes adopt current values and preserve stale-version and invalid JSON failures", async t => {
  const { vault, configuration } = await clientVault(t);
  let before = await configuration.read("app");
  if (before.version === null) { before = await configuration.write(before, before.data); }
  const path = ".obsidian/app.json", data = { ...before.data, adapterConfiguration: { keep: [true, "Ω"] } };
  const changes = [], stop = configuration.watch("app", document => changes.push(document.version));
  try {
    await vault.adapter.write(path, "\ufeff" + JSON.stringify(data) + "\r\n");
    assert.deepEqual(vault.getConfig("adapterConfiguration"), data.adapterConfiguration);
    assert.equal(changes.length, 1);
    data.adapterCaseAlias = "physical canonical configuration";
    await vault.adapter.write(".OBSIDIAN/APP.JSON", JSON.stringify(data));
    assert.equal(vault.getConfig("adapterCaseAlias"), data.adapterCaseAlias);
    assert.equal(changes.length, 2);
    await assert.rejects(configuration.write(before, { ...before.data, wouldClobber: true }), /changed on disk/);
    assert.deepEqual(JSON.parse((await readFile(join(directory, path), "utf8")).replace(/^\ufeff/, "")), data);
  } finally { stop(); }
  await assert.rejects(vault.adapter.write(path, "{invalid JSON"), /bytes were saved/);
  assert.equal((await readFile(join(directory, path), "utf8")).replace(/^\ufeff/, ""), "{invalid JSON");
  assert.throws(() => vault.getConfig("adapterConfiguration"), /Load the selected vault/);
  await vault.adapter.write(path, JSON.stringify(data));
  assert.deepEqual(vault.getConfig("adapterConfiguration"), data.adapterConfiguration);
});

test("adapter sensitive existence checks every physical segment including hidden folders without hiding malformed-path errors", async t => {
  await mkdir(join(directory, ".obsidian/Exact Parent/Exact Child"), { recursive: true });
  await writeFile(join(directory, ".obsidian/Exact Parent/Exact Child/File Ω.json"), "{}");
  const { vault, requests } = await clientVault(t), exact = ".obsidian/Exact Parent/Exact Child/File Ω.json";
  assert.equal(await vault.adapter.exists(exact, true), true);
  for (const other of [exact.replace("Exact Parent", "exact parent"), exact.replace("Exact Child", "EXACT CHILD"), exact.replace("File Ω", "file Ω")]) {
    assert.equal(await vault.adapter.exists(other), true);
    assert.equal(await vault.adapter.exists(other, true), false);
  }
  assert.equal(await vault.adapter.exists("/", true), true); assert.equal(await vault.adapter.exists("", true), true);
  assert.equal(await vault.adapter.exists(".obsidian/Missing/Child", true), false);
  await assert.rejects(vault.adapter.exists("../Outside", true), /valid relative/);
  const before = requests.length; await assert.rejects(vault.adapter.exists(exact, "true"), /must be Boolean/); assert.equal(requests.length, before);
});

test("sensitive adapter existence rejects a retired selection even when its pending folder listing returns missing", async t => {
  const { vault } = await clientVault(t), path = ".adapter-sensitive-retirement/Kept.bin";
  await vault.adapter.write(path, "kept bytes");
  const forwarding = globalThis.fetch;
  globalThis.fetch = async (input, ...args) => {
    if (typeof input === "string" && input.startsWith("/api/adapter/list?")) {
      vault.beginSelection(); vault.resources.resume();
      return Response.json({ error: "The old selected folder is no longer available." }, { status: 404 });
    }
    return forwarding(input, ...args);
  };
  try { await assert.rejects(vault.adapter.exists(path, true), /selected vault changed/); }
  finally { globalThis.fetch = forwarding; }
  assert.equal(await readFile(join(directory, path), "utf8"), "kept bytes");
  await vault.adapter.rmdir(".adapter-sensitive-retirement", true);
});

test("adapter append queues retain FIFO when a previously unloaded visible file gains its first TFile", async t => {
  await clientVault(t);
  const path = "Adapter discovery FIFO.md";
  let third, observed = false;
  const vault = new client.Vault(async () => {
    if (!observed && vault.getFileByPath(path)) { observed = true; third = vault.adapter.append(path, "Third\r\n"); }
  });
  vault.setSnapshot(await (await host.request("/api/vault")).json());
  await Promise.all([vault.adapter.append(path, "First\r\n"), vault.adapter.append(path, "Second\r\n")]);
  await third; assert.equal(observed, true);
  assert.deepEqual(await readFile(join(directory, path)), Buffer.from("First\r\nSecond\r\nThird\r\n"));
});

test("native adapter rejects malformed writes, stale roots and linked hidden ancestors before changing any target", async t => {
  const path = ".obsidian/Guarded Adapter/Original.bin", bytes = Buffer.from([0, 255, 254]);
  await mkdir(join(directory, ".obsidian/Guarded Adapter"), { recursive: true }); await writeFile(join(directory, path), bytes);
  const receipt = await (await host.request("/api/adapter/file?" + new URLSearchParams({ root: directory, path }))).json();
  const body = { root: directory, path, version: receipt.version, identity: receipt.identity, base64: "AQ==" };
  assert.equal((await host.request("/api/adapter/file", "PUT", { ...body, identity: null })).status, 428);
  assert.equal((await host.request("/api/adapter/file", "PUT", { ...body, version: null })).status, 428);
  assert.equal((await host.request("/api/adapter/file", "PUT", { ...body, root: directory + "-wrong" })).status, 409);
  for (const base64 of ["AA==\n", "!!!!", "A===", null]) assert.equal((await host.request("/api/adapter/file", "PUT", { ...body, base64 })).status, 400);
  for (const target of ["../outside.bin", ".obsidian/../outside.bin", "C:/outside.bin", "a:file", "CON"]) {
    assert.equal((await host.request("/api/adapter/file?" + new URLSearchParams({ root: directory, path: target }))).status, 400);
    assert.equal((await host.request("/api/adapter/file", "POST", { root: directory, path: target, base64: "AA==", identity: null, version: null })).status, 400);
  }
  const outside = await mkdtemp(join(root, ".runtime/adapter-link-target-"));
  t.after(() => rm(outside, { recursive: true })); await writeFile(join(outside, "Original.bin"), bytes);
  await symlink(outside, join(directory, ".obsidian/Adapter Junction"), "junction");
  const linked = ".obsidian/Adapter Junction/Original.bin";
  assert.equal((await host.request("/api/adapter/file?" + new URLSearchParams({ root: directory, path: linked }))).status, 400);
  assert.equal((await host.request("/api/adapter/file", "POST", { root: directory, path: linked, base64: "AQ==", identity: null, version: null })).status, 400);
  assert.deepEqual(await readFile(join(outside, "Original.bin")), bytes); assert.deepEqual(await readFile(join(directory, path)), bytes);
  await unlink(join(directory, ".obsidian/Adapter Junction"));
});

test("native root identity refuses a replaced selected directory until an explicit reopen selects its new identity", async t => {
  const folder = await mkdtemp(join(root, ".runtime/adapter-root-")), retained = folder + "-retained";
  assert.equal(dirname(folder), join(root, ".runtime")); assert.match(basename(folder), /^adapter-root-[^\\/]+$/);
  await assert.rejects(stat(retained), { code: "ENOENT" }); await writeFile(join(folder, "Original.md"), "Original retained\r\n");
  const server = await startHost(folder);
  t.after(async () => { await server.stop(); assert.equal(dirname(folder), join(root, ".runtime")); assert.equal(dirname(retained), join(root, ".runtime")); await rm(folder, { recursive: true }); await rm(retained, { recursive: true }); });
  await rename(folder, retained); await mkdir(folder); await writeFile(join(folder, "Replacement.md"), "Replacement retained\r\n");
  assert.equal((await server.request("/api/vault")).status, 409);
  assert.equal((await server.request("/api/adapter/file?" + new URLSearchParams({ root: folder, path: "Replacement.md" }))).status, 409);
  assert.equal((await server.request("/api/adapter/file", "POST", { root: folder, path: "Must not create.md", base64: "AQ==", identity: null, version: null })).status, 409);
  assert.deepEqual(await readdir(folder), ["Replacement.md"]);
  assert.equal((await server.request("/api/vault/open", "POST", { path: folder })).status, 200);
  const current = await (await server.request("/api/adapter/file?" + new URLSearchParams({ root: folder, path: "Replacement.md" }))).json();
  assert.equal(Buffer.from(current.base64, "base64").toString("utf8"), "Replacement retained\r\n");
  assert.equal(await readFile(join(retained, "Original.md"), "utf8"), "Original retained\r\n");
});

test("a delayed configuration write acknowledgement cannot undo a newer adapter write or its cached version", async t => {
  const { vault, configuration } = await clientVault(t);
  let before = await configuration.read("app"); if (!before.version) before = await configuration.write(before, {});
  const originalFetch = globalThis.fetch;
  let release, entered, held = false; const gate = new Promise(resolve => release = resolve), started = new Promise(resolve => entered = resolve);
  globalThis.fetch = async (input, options) => {
    const response = await originalFetch(input, options);
    if (!held && input === "/api/configuration/app" && options?.method === "PUT") { held = true; entered(); await gate; }
    return response;
  };
  const pending = configuration.write(before, { ...before.data, adapterRace: "earlier configuration write" });
  try {
    await started;
    await vault.adapter.write(".obsidian/app.json", JSON.stringify({ ...before.data, adapterRace: "newer adapter write" }));
    const latest = await configuration.read("app");
    release(); const completed = await pending;
    assert.equal(completed.version, latest.version); assert.equal(completed.data.adapterRace, "newer adapter write");
    assert.equal(vault.getConfig("adapterRace"), "newer adapter write");
    assert.equal(JSON.parse((await readFile(join(directory, ".obsidian/app.json"), "utf8")).replace(/^\ufeff/, "")).adapterRace, "newer adapter write");
  } finally { release(); await pending.catch(() => {}); globalThis.fetch = originalFetch; }
});

test("append queues reject real external changes, retain the external bytes and allow later text/binary appends to recover", async t => {
  const { vault } = await clientVault(t);
  for (const binary of [false, true]) {
    const path = binary ? "Append conflict.bin" : "Append conflict.md";
    const file = binary ? await vault.createBinary(path, new Uint8Array([0, 255]).buffer) : await vault.create(path, "\ufeffInitial\r\n");
    const external = binary ? Buffer.from([254, 128, 0]) : Buffer.from("\ufeffExternal Ω\r\n");
    const originalFetch = globalThis.fetch;
    let injected = false;
    globalThis.fetch = async (input, options) => {
      const response = await originalFetch(input, options);
      if (!injected && typeof input === "string" && input.startsWith(binary ? "/api/binary?" : "/api/file?") && input.includes(encodeURIComponent(path))) {
        injected = true; await writeFile(join(directory, path), external);
      }
      return response;
    };
    try {
      await assert.rejects(binary ? vault.appendBinary(file, new Uint8Array([42]).buffer) : vault.append(file, "Must not overwrite\r\n"), /changed on disk/);
      assert.equal(injected, true); assert.deepEqual(await readFile(join(directory, path)), external);
      await (binary ? vault.appendBinary(file, new Uint8Array([13, 10]).buffer) : vault.adapter.append(path, "Recovered\r\n"));
      assert.deepEqual(await readFile(join(directory, path)), Buffer.concat([external, binary ? Buffer.from([13, 10]) : Buffer.from("Recovered\r\n")]));
    } finally { globalThis.fetch = originalFetch; }
  }
});

test("binary append limits and read-only or retargeted queues fail without replacing saved bytes", async t => {
  const path = "Append boundary.bin", original = Buffer.alloc(16 * 1024 * 1024, 254);
  await writeFile(join(directory, path), original);
  const { vault, requests } = await clientVault(t), file = vault.getFileByPath(path);
  await assert.rejects(vault.appendBinary(file, new Uint8Array([1]).buffer), /exceeds 16 MiB/);
  assert.equal(requests.some(r => r.path === "/api/binary" && r.method === "PUT"), false);
  assert.deepEqual(await readFile(join(directory, path)), original);
  await assert.rejects(vault.appendBinary(file, new ArrayBuffer(16 * 1024 * 1024 + 1)), /up to 16 MiB/);
  const count = requests.length;
  const queued = vault.appendBinary(file, new Uint8Array([1]).buffer);
  vault.setSnapshot({ root: directory, name: "Retargeted", files: [], plugins: [], configDir: vault.configDir, configurationOwner: vault.configurationOwner });
  await assert.rejects(queued, /file or selected vault changed/);
  assert.equal(requests.length, count);
  const snapshot = await (await host.request("/api/vault")).json();
  vault.setSnapshot({ ...snapshot, readOnly: true });
  let callbacks = 0;
  await assert.rejects(vault.process(vault.getFileByPath(path), text => { callbacks++; return text; }), /read.only/i);
  await assert.rejects(vault.appendBinary(vault.getFileByPath(path), new ArrayBuffer(0)), /read.only/i);
  assert.equal(callbacks, 0); assert.equal(requests.length, count);
  assert.deepEqual(await readFile(join(directory, path)), original);
});

test("cached configuration clones real values and rejects stale selection epochs without letting old reads undo a completed write", { timeout: 10000 }, async t => {
  const { vault, configuration } = await clientVault(t);
  assert.throws(() => vault.getConfig("newFileLocation"), /Load the selected vault/);
  let document = await configuration.read("app");
  document = await configuration.write(document, {
    ...document.data, newFileLocation: "folder", futureClientConfiguration: { values: ["kept"] },
  });
  const value = vault.getConfig("futureClientConfiguration");
  value.values.push("Must not mutate the cache");
  document.data.futureClientConfiguration.values.push("Returned documents must also be detached");
  assert.deepEqual(vault.getConfig("futureClientConfiguration"), { values: ["kept"] });
  for (const action of ["write", "clear"]) {
    const forwardingFetch = globalThis.fetch;
    const arrived = Promise.withResolvers();
    const released = Promise.withResolvers();
    let held = false;
    globalThis.fetch = async (input, options) => {
      const response = await forwardingFetch(input, options);
      if (!held && typeof input === "string" && input.startsWith("/api/configuration/app?") && options?.method === "GET") {
        held = true;
        const text = await response.text();
        arrived.resolve();
        await released.promise;
        return new Response(text, { status: response.status, headers: response.headers });
      }
      return response;
    };
    const reading = configuration.read("app");
    try {
      await Promise.race([arrived.promise, reading.then(() => assert.fail("The real configuration response was not held"))]);
      if (action === "write") {
        document = await configuration.read("app");
        await configuration.write(document, { ...document.data, newFileLocation: "current" });
        released.resolve();
        assert.equal((await reading).data.newFileLocation, "current", "a held read overtaken by a write returns the newer document");
        assert.equal(vault.getConfig("newFileLocation"), "current");
      } else {
        configuration.clear();
        assert.throws(() => vault.getConfig("newFileLocation"), /Load the selected vault/);
        const rejected = assert.rejects(reading, /vault changed while reading/);
        released.resolve();
        await rejected;
        await configuration.read("app");
        assert.equal(vault.getConfig("newFileLocation"), "current");
      }
    } finally {
      released.resolve();
      globalThis.fetch = forwardingFetch;
      await Promise.allSettled([reading]);
    }
  }
  const saved = await configuration.read("app");
  assert.deepEqual(saved.data.futureClientConfiguration, { values: ["kept"] });
});
