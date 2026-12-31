import assert from "node:assert/strict";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
import vm from "node:vm";
export const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const main="D:/Source/RonSijm/RonSijm.Slopsidian/Code";
const artifact=await readFile(join(main,".runtime/obsidian-1.12.7/app/resources/obsidian.asar"));
assert.equal(sha(artifact),"2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712");
const inventory=JSON.parse(await readFile(join(main,".runtime/bases-creation-rules-2026-12-29/reference/inventory.json"),"utf8"));
const member=inventory.entries.find(entry=>entry.path==="app.js");assert.ok(member);
const start=8+artifact.readUInt32LE(4)+Number(member.offset),bytes=artifact.subarray(start,start+member.size);
assert.equal(sha(bytes),"cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851");
export const source=bytes.toString("utf8");
export const definitions=[];
export function extract(at){
  for(let end=source.indexOf("}",at);end>=0&&end-at<150000;end=source.indexOf("}",end+1)){
    const text=source.slice(at,end+1);try{new vm.Script("("+text+")");return{at,end:end+1,text};}catch{}
  }
  throw new Error("No complete original function at "+at);
}
export async function retain(name,entry){
  const record={name,...entry,offsetUnit:"UTF-16 code units in UTF-8-decoded app.js",byteAt:Buffer.byteLength(source.slice(0,entry.at)),byteEnd:Buffer.byteLength(source.slice(0,entry.end)),sha256:sha(entry.text)};
  definitions.push(record);return entry.text;
}
export async function saveDefinitions(path="reference-definitions.json"){
  await writeFile(join(import.meta.dirname,path),JSON.stringify({version:"1.12.7",artifactSha256:sha(artifact),appJsSha256:sha(bytes),scope:"Exact selected static methods; no full original bootstrap or OS gesture execution.",definitions},null,2)+"\n",{flag:"wx"});
}
