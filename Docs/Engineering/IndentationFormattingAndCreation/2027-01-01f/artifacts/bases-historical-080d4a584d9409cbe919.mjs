import assert from 'node:assert/strict';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import {resolve,relative,isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
const root='D:/Source/RonSijm/RonSijm.Slopsidian/Code',driver=join(import.meta.dirname,'validate-inferred-root-creation-v5.mjs'),sha=b=>createHash('sha256').update(b).digest('hex');
const arg=process.argv.find(value=>value.startsWith('--out='));assert.ok(arg);const output=resolve(arg.slice(6)),inside=(base,path)=>{const r=relative(base,path);return r!== '..'&&!r.startsWith('..\\')&&!r.startsWith('../')&&!isAbsolute(r)};assert.ok(inside(import.meta.dirname,output));await assert.rejects(lstat(output),{code:'ENOENT'});
assert.equal(sha(await readFile(driver)),'ccf4824884d933cb15c16f481dbff49e7dd0be1678290664f65f19c3367d8bf2');
const built=await build({entryPoints:[driver],absWorkingDir:root,outfile:join(import.meta.dirname,'controlled-helper-bundle-not-written.mjs'),write:false,metafile:true,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[{name:'read-only-controlled-file-url-imports',setup(plugin){plugin.onResolve({filter:/^file:\/\//},args=>({path:fileURLToPath(args.path)}))}}]});
const files=[];for(const name of Object.keys(built.metafile.inputs).sort()){
 const path=resolve(root,name);assert.ok(inside(root,path),path);const st=await lstat(path);assert.ok(st.isFile()&&!st.isSymbolicLink());const raw=await readFile(path);files.push({path,relative:relative(root,path).replaceAll('\\','/'),bytes:raw.length,sha256:sha(raw)});
}
const packages=[];for(const name of['yaml','electron']){const path=join(root,'node_modules',name,'package.json'),raw=await readFile(path),metadata=JSON.parse(raw);packages.push({name,version:metadata.version,path,bytes:raw.length,sha256:sha(raw)})}
const lock=join(root,'package-lock.json'),bytes=await readFile(lock),externalImports=[...new Set(Object.values(built.metafile.inputs).flatMap(input=>input.imports.filter(item=>item.external).map(item=>item.path)))].sort();
const result={status:'collected-controlled-static-helper-sources',driver,driverSha256:'ccf4824884d933cb15c16f481dbff49e7dd0be1678290664f65f19c3367d8bf2',files,externalPackages:packages,lockfile:{path:lock,bytes:bytes.length,sha256:sha(bytes)},externalImports,method:'Read-only esbuild metafile traversal from the exact frozen driver including controlled file-URL and relative imports; bundle is not written or executed. These ordinary source files and package metadata are retained for reproduction. Rehash again during final fragment verification.',limits:['Node builtin/runtime modules remain external.','Native/WASM/Electron binaries and SDK are bound by Root final package/source proofs, not duplicated in this helper inventory.','Dynamic application/runtime assets are covered by final source/package manifests; this static helper inventory does not claim whole-environment portability.']};
await writeFile(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,files:files.length,packages:packages.map(p=>({name:p.name,version:p.version})),output,sha256:sha(await readFile(output))}));
