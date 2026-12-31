import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";

export const corePlugins = Object.freeze(["file-explorer", "global-search", "switcher", "command-palette", "graph", "backlink", "outgoing-link", "outline", "bookmarks", "word-count", "properties", "bases", "canvas"]);
export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
export function performanceFixture(notes = 5000) {
  assert.ok(Number.isInteger(notes) && notes >= 100 && notes <= 10000, "Use 100–10000 deterministic notes.");
  const files = [], paths = [], text = [];
  for (let i = 0; i < notes; i++) {
    const path = i === 0 ? "Welcome.md" : `Notes/Group ${String(i % 20).padStart(2,"0")}/Note ${String(i).padStart(6,"0")}.md`;
    const lines = ["---", `title: Budget note ${i}`, `group: ${i % 20}`, "tags: [performance, budget]", "---", `# Budget note ${i} Ω`, "", `needle_unique_${String(i).padStart(6,"0")} ${i%10===0?"draftonly":"published"}`, "", `[[Note ${String((i+1)%notes).padStart(6,"0")}]] #performance`, ""];
    for(let n=0;n<12;n++)lines.push(`Paragraph ${n}: performanceword alpha beta gamma metadata search render. Preserved Unicode é 中 😀; stable saved content ${i}.`,"");
    lines.push("## Values", "```js", `const value${i} = ${i%1000};`, "```", "");
    const content=lines.join("\n"); files.push([path,content]); paths.push(path); text.push(content);
  }
  const cards=Array.from({length:2000},(_,i)=>({id:"card-"+i,type:"text",text:"Budget card "+i,x:(i%40)*340,y:Math.floor(i/40)*200,width:300,height:160}));
  files.push(["Budget.canvas",JSON.stringify({nodes:cards,edges:[]})+"\n"],["Budget.base",JSON.stringify({filters:{and:['file.ext == "md"']},views:[{type:"table",name:"All notes",order:["file.name","group"]}]})+"\n"],
    [".obsidian/app.json",JSON.stringify({markdownAutosave:false,defaultViewMode:"source",defaultEditingMode:"source"})+"\n"],[".obsidian/core-plugins.json",JSON.stringify(corePlugins)+"\n"],[".obsidian/community-plugins.json","[]\n"]);
  const queries=[{name:"all",query:"performanceword",hits:notes},{name:"unique",query:"needle_unique_000042",hits:1},{name:"boolean",query:"performanceword AND -draftonly",hits:notes-Math.ceil(notes/10)},{name:"path",query:'path:"Group 00" performanceword',hits:paths.filter(p=>p.includes("Group 00/")).length},{name:"tag",query:"tag:#performance",hits:notes}];
  const manifest=files.map(([path,content])=>({path,bytes:Buffer.byteLength(content),sha256:digest(Buffer.from(content))}));
  return {files,manifest,notes,noteBytes:manifest.filter(f=>f.path.endsWith(".md")).reduce((s,f)=>s+f.bytes,0),sha256:digest(Buffer.from(JSON.stringify(manifest))),queries,corePlugins:[...corePlugins],canvasNodes:cards.length};
}
export async function writePerformanceFixture(directory,fixture) {
  const root=resolve(directory);for(const[path,content]of fixture.files){const target=resolve(root,path),difference=relative(root,target);assert.ok(difference&&!difference.startsWith("..")&&!difference.includes(":"));await mkdir(dirname(target),{recursive:true});await writeFile(target,content,{flag:"wx"})}
}
export async function verifyPerformanceFixture(directory,fixture) {
  for(const entry of fixture.manifest){const bytes=await readFile(join(directory,entry.path));assert.equal(bytes.length,entry.bytes,entry.path);assert.equal(digest(bytes),entry.sha256,entry.path)}
  return {files:fixture.manifest.length,notes:fixture.notes,sha256:fixture.sha256,originalBytesExact:true};
}
