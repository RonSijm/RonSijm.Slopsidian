import assert from "node:assert/strict";
import {lstat,mkdir,writeFile} from "node:fs/promises";
import {isAbsolute,join,relative,resolve,sep} from "node:path";

/** An explicit output is always new; never remove or replace an earlier site. */
export async function createFreshWebOutput(output,root) {
  const runtime=resolve(root,".runtime"),target=resolve(output),difference=relative(runtime,target);
  assert.ok(difference&&!difference.startsWith("..")&&!isAbsolute(difference),"A fresh web output must be below this checkout's .runtime");
  const parts=difference.split(sep);let current=runtime;
  for(const part of [null,...parts.slice(0,-1)]){
    if(part!==null)current=join(current,part);
    try { await mkdir(current); } catch(error) { if(error.code!=="EEXIST")throw error; }
    const entry=await lstat(current);
    assert.ok(entry.isDirectory()&&!entry.isSymbolicLink(),"Web output ancestors must be ordinary directories");
  }
  // Nonrecursive mkdir refuses an existing directory, file, junction or symlink.
  await mkdir(target);
  await writeFile(join(target,".slopsidian-web-output"),"fresh isolated web publish\n",{flag:"wx"});
  return target;
}
