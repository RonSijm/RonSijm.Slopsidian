import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "./host.mjs";
import { errorLogStub } from "./error-log-stub.mjs";
let directory, api;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime", "excluded-files-tests-"));
  const outfile = join(directory, "feature.mjs");
  await build({ stdin: { contents: 'export {UserIgnoreFilters,validateIgnoreFilters} from "./client/user-ignore"; export {FileLocationPreferences} from "./client/file-location-preferences"; export {Vault} from "./client/vault"; export {MetadataCache} from "./client/metadata"; export {MetadataTypeManager} from "./client/property-types"; export {configureBrowserHost} from "./client/contracts"; export {buildGraph} from "./client/graph-model"; export {linkCompletions} from "./client/builtin-suggestion-model"; export {baseQueryFiles} from "./client/base-embed-render"; export {queryBase} from "./client/bases-model";', resolveDir: root }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [errorLogStub] });
  api = await import(pathToFileURL(outfile));
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/excluded-files-tests-[^/]+$/); await rm(directory, { recursive: true }); } });

// Measured with the exact original 1.12.7 updateUserIgnoreFilters/isUserIgnored bodies.
// app.js SHA-256 cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851.
const vectors = [
  [null, [["Draft/Note.md",false],["archive.md",false]]],
  [["Archive/"], [["Archive/Note.md",true],["archive/Note.md",true],["Archives/Note.md",false],["X/Archive/Note.md",false]]],
  [["Note"], [["Note.md",true],["notes/a.md",true],["X/Note.md",false],["Another Note.md",false]]],
  [["a.b","a*b"], [["a.b.md",true],["axb.md",false],["a*b.md",true],["aaab.md",false]]],
  [[" /drafts?\\// ",""], [["Draft/One.md",true],["x/drafts/a.md",true],["a.md",false]]],
  [["/[/","Good/"], [["Bad/a.md",false],["Good/a.md",true]]],
  [["/x/i","//","  "], [["/x/i.md",true],["xx.md",false],["//a.md",true]]],
  [["/\\.png$/"], [["asset.PNG",true],["x.png.md",false],["x/asset.png",true]]],
];
for (const [filters,cases] of vectors) for (const [path,expected] of cases) test(`native exclusion ${JSON.stringify(filters)} / ${path}`, () => {
  const policy = new api.UserIgnoreFilters(); policy.update(filters); assert.equal(policy.test(path), expected); assert.equal(policy.test(path), expected);
});
test("filter replacement invalidates positive and negative cached matches without changing raw imported values", () => {
  const raw = [" Archive/ ","/[/", "Good/"], original = structuredClone(raw), policy = new api.UserIgnoreFilters();
  assert.equal(policy.update(raw),true); assert.equal(policy.test("Archive/Note.md"),true); assert.equal(policy.test("Fresh.md"),false); assert.equal(policy.issues.length,1);
  assert.equal(policy.update([...raw]),false); raw.splice(0,raw.length,"Fresh"); assert.equal(policy.update(raw),true); assert.equal(policy.test("Archive/Note.md"),false); assert.equal(policy.test("Fresh.md"),true);
  assert.deepEqual(original,[" Archive/ ","/[/", "Good/"]);
  policy.update(null); assert.equal(policy.test("Fresh.md"),false); assert.deepEqual(policy.issues,[]);
});
test("unsupported imports are reported without inventing exclusion rules or rewriting their values", () => {
  for (const raw of [false,"Archive/",{},[42,null,"Good/"]]) {
    const original = structuredClone(raw), policy = new api.UserIgnoreFilters(); policy.update(raw); assert.ok(policy.issues.length); assert.equal(policy.test("Archive/Note.md"),false); assert.deepEqual(raw,original);
  }
  for (const bad of [false,{},[42],"Archive/"]) assert.throws(()=>api.validateIgnoreFilters(bad));
  for (const good of [null,[],[""],["  "],["/[/"],["Archive/"]]) assert.doesNotThrow(()=>api.validateIgnoreFilters(good));
});
test("pathological imported regex execution is bounded and reported while ordinary filters still work", {timeout: 2000}, () => {
  const policy = new api.UserIgnoreFilters(); policy.update(['/(a+)+b$/','Good/']);
  assert.equal(policy.test('a'.repeat(32)),false); assert.ok(policy.issues.some(issue=>/budget|bound|limit/i.test(issue.message)));
  assert.equal(policy.test('Good/Note.md'),true);
});
test("queued filters own their input and merge acknowledged opaque configuration without saved aliases", async () => {
  let release, disk = {root:"fixture",id:"app",version:"1",data:{future:{keep:[true,"λ"]}}};
  const gate = new Promise(resolve=>release=resolve), writes=[];
  const model = new api.FileLocationPreferences(structuredClone(disk),{current:()=>true,changed(){},write:async (previous,data)=>{await gate;assert.equal(previous.version,disk.version);writes.push(structuredClone(data));disk={...disk,data:structuredClone(data),version:String(Number(disk.version)+1)};return structuredClone(disk)}});
  const filters=[" Archive/ ","/\\.png$/"], first=model.set("userIgnoreFilters",filters);filters[0]="Other/";
  const exposed=model.get("userIgnoreFilters");exposed.push("Invented/");const second=model.set("uriCallbacks",true);release();await first;await second;await model.whenIdle();
  assert.deepEqual(disk.data,{future:{keep:[true,"λ"]},userIgnoreFilters:[" Archive/ ","/\\.png$/"],uriCallbacks:true});assert.equal(writes.length,2);
  await model.set("userIgnoreFilters",null);assert.equal(disk.data.userIgnoreFilters,null);
});
test("retired queued exclusion edits never reach their configuration provider",async()=>{
  let current=true,writes=0;const model=new api.FileLocationPreferences({root:"fixture",id:"app",version:"1",data:{}},{current:()=>current,changed(){},write:async()=>{writes++;throw Error("Unexpected provider write")}});
  const save=model.set("userIgnoreFilters",["Archive/"]);current=false;await assert.rejects(save,/inactive/);assert.equal(writes,0);
});
test("exclusions retain full metadata/link resolution while tags and graph omit the excluded node",async t=>{
  const text = new Map([["Visible.md","---\ntags: [visible]\n---\n[[Archive/Hidden]]\n"],["Archive/Hidden.md","---\ntags: [hidden]\n---\n[[Visible]]\n"]]);
  const files=[...text].map(([path,content])=>({path,name:path.split("/").at(-1),basename:path.split("/").at(-1).slice(0,-3),extension:"md",stat:{ctime:1,mtime:1,size:content.length}})), snapshot={root:"browser-vault:excluded",name:"Excluded",files,folders:["Archive"],plugins:[]};
  api.configureBrowserHost({metadataIncludesSnapshot:true,request:async route=>{assert.match(route,/^\/api\/metadata\/documents\?/);return{status:200,value:{root:snapshot.root,revision:1,snapshot,errors:[],documents:files.map(file=>({file,content:text.get(file.path),version:"v1",hasBom:false}))}}},getVaultChoices:()=>({supported:true,recent:[]}),chooseDirectory:async()=>null});
  const settings={userIgnoreFilters:["Archive/"]}, app={changingVault:false,notifyEditor:async()=>{},dotNet:{invokeMethodAsync:async()=>{}},workspace:{sessions:new Map(),acceptExternalDocuments(){}}};
  app.vault=new api.Vault(async()=>{},undefined,key=>settings[key]);app.vault.setSnapshot(snapshot);const cache=app.metadataCache=new api.MetadataCache(app);t.after(()=>cache.pause());cache.updateUserIgnoreFilters(false);await cache.initialize(snapshot.root);
  app.configuration={read:async()=>({root:snapshot.root,id:"types",version:"types-v1",data:{types:{AssignedOnly:"number"},future:{keep:true}}})};app.metadataTypeManager=new api.MetadataTypeManager(app);await app.metadataTypeManager.initialize();
  assert.deepEqual(cache.getAllPropertyInfos().assignedonly,{name:"AssignedOnly",widget:"number",occurrences:0});
  assert.equal(cache.getDocuments().length,2);assert.equal(cache.getCachedFiles().length,2);assert.equal(cache.getFirstLinkpathDest("Archive/Hidden","Visible.md"),app.vault.getFileByPath("Archive/Hidden.md"));assert.equal(cache.resolvedLinks["Visible.md"]["Archive/Hidden.md"],1);
  assert.deepEqual({...cache.getTags()},{"#visible":1});
  const catalog=api.baseQueryFiles(app);assert.deepEqual(catalog.map(file=>file.path).sort(),["Archive/Hidden.md","Visible.md"]);
  const base=api.queryBase({files:catalog,context:catalog[0],text:'views:\n  - type: table\n    name: Main\n    order: [file.path]\n',view:"Main",search:"",page:0});assert.deepEqual(base.rows.map(row=>row.path),["Visible.md"]);
  for(const exported of [false,true]){const linked=api.queryBase({files:catalog,context:catalog[0],text:'formulas:\n  hidden: \'file("Archive/Hidden").path\'\nviews:\n  - type: table\n    name: Main\n    order: [formula.hidden]\n',view:"Main",search:"",page:0,...(exported?{export:true}:{})});assert.deepEqual(linked.errors,[]);assert.deepEqual(linked.rows.map(row=>[row.path,row.cells[0].text]),[["Visible.md","Archive/Hidden.md"]]);}
  const graph=api.buildGraph(app.vault.getFiles().map(file=>({path:file.path,extension:file.extension,excluded:cache.isUserIgnored(file.path)})),cache.getDocuments().map(entry=>({path:entry.document.file.path,text:entry.text,cache:entry.cache})),{showTags:true});
  assert.deepEqual(graph.nodes.map(node=>node.path).sort(),["#visible","Visible.md"]);assert.equal(graph.nodes.some(node=>node.kind==="unresolved"),false);
  const events=[];cache.on("user-ignore-changed",()=>events.push("changed"));cache.on("finished",()=>events.push("finished"));settings.userIgnoreFilters=null;cache.updateUserIgnoreFilters();assert.deepEqual(events,["changed","finished"]);assert.deepEqual({...cache.getTags()},{"#visible":1,"#hidden":1});
});
test("empty link suggestions hide excluded notes; typed queries retain and downrank their names and aliases",()=>{
  const files=[{path:"Archive/Plan.md",aliases:["Planning"],excluded:true},{path:"Notes/Plan.md",aliases:["Planning"]}];
  assert.deepEqual(api.linkCompletions("",files).map(choice=>choice.path),["Notes/Plan.md","Notes/Plan.md"]);
  const choices=api.linkCompletions("Plan",files);assert.equal(choices.length,4);assert.deepEqual(choices.slice(0,2).map(choice=>choice.path),["Notes/Plan.md","Notes/Plan.md"]);assert.ok(choices.slice(2).every(choice=>choice.downranked));
});
