import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,readdir,lstat,realpath,symlink} from 'node:fs/promises';
import {dirname,isAbsolute,join,relative,resolve} from 'node:path';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';

// Reviewable preparation only. Execution requires Root's separate copy approval.
// This script never builds, launches, prunes, deletes, installs, commits or writes Main inputs.
assert.deepEqual(process.argv.slice(2),['--copy-approved']);
const campaign=import.meta.dirname,main=resolve(campaign,'../..'),target=join(campaign,'build-source'),reportPath=join(campaign,'build-source-copy.json'),envPath=join(campaign,'build-source-environment.json'),exec=promisify(execFile),sha=value=>createHash('sha256').update(value).digest('hex');
const expectedHead='18bd076ba5cb39a49cebc6e6350c417c1cb02061',expectedCore='f4325ad867d48527d74060a62d633751d2764a041ace914f173d7a30af7e379a';
const pinnedInputs=[
 ['candidate-1/source.json','31e34f1a1999caae3c5e6dd72d8dc8117db2b93aed3ed1fec3129eca7db4ef2e'],
 ['candidate-1-source-archive.json','fe2e3e51e06c669612e87dbba295880112b959babba1b5b02c2d15717968b1558'],
 ['candidate-1-source.zip','e9fadd52c2d69c57ef42afab147b45ee22c71b163766c7abfce00a753b691a79'],
];
const inputAnchors=[];for(const[path,pin]of pinnedInputs){const absolute=join(campaign,path),bytes=await readFile(absolute);assert.equal(sha(bytes),pin);inputAnchors.push({path:absolute,bytes:bytes.length,sha256:pin})}
const source=JSON.parse(await readFile(join(campaign,'candidate-1/source.json'))),archive=JSON.parse(await readFile(join(campaign,'candidate-1-source-archive.json'))),baseline=JSON.parse(await readFile(join(campaign,'baseline.json')));
assert.equal(source.sourceFingerprint,expectedCore);assert.equal(source.sources.length,1419);assert.equal(archive.sourceFingerprint,expectedCore);assert.equal(archive.entries.length,1419);assert.equal(archive.sha256,pinnedInputs[2][1]);assert.deepEqual(archive.verified,{allInputs:true,crc32:true,rawSha256:true,normalizedSha256:true,sourceUnchanged:true});
const inside=(base,path)=>{const r=relative(resolve(base),resolve(path));return r!==''&&!isAbsolute(r)&&r!=='..'&&!r.startsWith('..\\')&&!r.startsWith('../')};assert.ok(inside(campaign,target));
async function ordinaryAncestors(path){for(let current=resolve(path);;current=dirname(current)){const st=await lstat(current);assert.ok(st.isDirectory()&&!st.isSymbolicLink(),'Linked/non-directory ancestor '+current);if(dirname(current)===current)return}}
await ordinaryAncestors(campaign);assert.equal((await realpath(main)).toLowerCase(),main.toLowerCase());
for(const path of[target,reportPath,envPath])await assert.rejects(lstat(path),{code:'ENOENT'});
const cleanEnv={...process.env,GIT_OPTIONAL_LOCKS:'0'};delete cleanEnv.GIT_DIR;delete cleanEnv.GIT_WORK_TREE;delete cleanEnv.GIT_INDEX_FILE;
const git=async(args,cwd=main,env=cleanEnv)=>(await exec('git',args,{cwd,env,encoding:'buffer',maxBuffer:256*1024*1024,windowsHide:true})).stdout;
assert.equal((await git(['rev-parse','HEAD'])).toString().trim(),expectedHead);
const gitDir=resolve((await git(['rev-parse','--absolute-git-dir'])).toString().trim());assert.equal(gitDir.toLowerCase(),join(main,'.git').toLowerCase());
const beforeIndex=await git(['diff','--cached','--binary']),beforeStatus=await git(['status','--porcelain=v1','-z','--untracked-files=all']),beforeListing=await git(['ls-files','-z','-c','-o','--exclude-standard']);assert.equal(beforeIndex.length,0);
const listed=[...new Set(beforeListing.toString('utf8').split('\0').filter(Boolean))].sort();
await assert.deepEqual(await coreVerificationInputs(main),source);
const rawByPath=new Map(archive.entries.map(entry=>[entry.path,entry]));for(const entry of source.sources){const expected=rawByPath.get(entry.path);assert.ok(expected);assert.equal(expected.normalized,entry.sha256)}
for(const entry of archive.entries){const bytes=await readFile(join(main,entry.path));assert.equal(bytes.length,entry.bytes);assert.equal(sha(bytes),entry.sha256,'Main raw candidate changed: '+entry.path)}
for(const entry of baseline.compilerInputs){const bytes=await readFile(join(main,entry.path));assert.equal(bytes.length,entry.bytes);assert.equal(sha(bytes),entry.sha256,'Compiler input changed: '+entry.path)}

const selectedRoots=['client','desktop','shared','tools','tests','src','plugins','vendor'],excludedDirectories=new Set(['.git','.runtime','node_modules','bin','obj']),generatedFiles=new Set(['src/RonSijm.Slopsidian/wwwroot/core-verification.json']);
const selected=[];
async function collect(path){
 const st=await lstat(join(main,path));assert.ok(!st.isSymbolicLink(),'Source link refused '+path);
 if(st.isDirectory()){if(excludedDirectories.has(path.split('/').at(-1))||path==='src/RonSijm.Slopsidian/wwwroot/js')return;for(const entry of(await readdir(join(main,path),{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name)))await collect(path+'/'+entry.name);return}
 assert.ok(st.isFile(),'Non-regular input '+path);if(generatedFiles.has(path))return;const bytes=await readFile(join(main,path));selected.push({path,bytes:bytes.length,sha256:sha(bytes)});
}
for(const root of selectedRoots)await collect(root);
// Root config/docs come from Git's non-ignored listing, so ignored credentials and runtime data are never added.
for(const path of listed.filter(path=>!path.includes('/'))){assert.ok(!/^\.env(?:\.|$)/i.test(path));await collect(path)}
selected.sort((a,b)=>a.path.localeCompare(b.path));assert.equal(new Set(selected.map(entry=>entry.path.toLowerCase())).size,selected.length);
const byPath=new Map(selected.map(entry=>[entry.path,entry]));for(const entry of[...archive.entries,...baseline.compilerInputs]){const actual=byPath.get(entry.path);assert.ok(actual,'Required build input omitted '+entry.path);assert.equal(actual.bytes,entry.bytes);assert.equal(actual.sha256,entry.sha256)}
const modules=join(main,'node_modules');assert.ok((await lstat(modules)).isDirectory());const modulesReal=await realpath(modules);assert.equal(modulesReal.toLowerCase(),modules.toLowerCase());
const dependencyPins=[];for(const path of['package-lock.json','node_modules/electron/package.json','node_modules/esbuild/package.json','node_modules/typescript/package.json']){const bytes=await readFile(join(main,path));dependencyPins.push({path:join(main,path),bytes:bytes.length,sha256:sha(bytes)})}
const report={schemaVersion:1,status:'copy-started-no-build-or-host',startedAtUtc:new Date().toISOString(),sourceFingerprint:expectedCore,sourceInputs:1419,head:expectedHead,main,target,inputAnchors,selectedRoots,files:selected,compilerInputs:baseline.compilerInputs,dependencyPins,excluded:['.git','.runtime','node_modules','bin','obj','src/RonSijm.Slopsidian/wwwroot/js','src/RonSijm.Slopsidian/wwwroot/core-verification.json','Docs history and Example fixtures outside compiler/core roots'],scope:'Exact raw candidate1 core plus complete selected build/source/vendor trees and non-ignored root config/docs. A build-input subset, not the complete8996-file Main worktree. No package or app operation is performed.'};
await writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
try{
 await mkdir(target);await ordinaryAncestors(target);
 for(const entry of selected){const from=join(main,entry.path),to=join(target,entry.path);assert.ok(inside(target,to));await mkdir(dirname(to),{recursive:true});const bytes=await readFile(from);assert.equal(bytes.length,entry.bytes);assert.equal(sha(bytes),entry.sha256);await writeFile(to,bytes,{flag:'wx'});const copied=await readFile(to);assert.equal(copied.length,entry.bytes);assert.equal(sha(copied),entry.sha256)}
 // The sole intentional link reuses installed dependencies; no install/copy/SDK or dependency edit.
 await symlink(modules,join(target,'node_modules'),'junction');assert.equal((await realpath(join(target,'node_modules'))).toLowerCase(),modulesReal.toLowerCase());
 assert.deepEqual(await coreVerificationInputs(target),source);assert.deepEqual(await coreVerificationInputs(main),source);
 for(const entry of selected){const bytes=await readFile(join(main,entry.path));assert.equal(bytes.length,entry.bytes);assert.equal(sha(bytes),entry.sha256,'Main input changed during copy '+entry.path)}
 for(const entry of dependencyPins){const bytes=await readFile(entry.path);assert.equal(bytes.length,entry.bytes);assert.equal(sha(bytes),entry.sha256)}
 assert.deepEqual(await git(['diff','--cached','--binary']),beforeIndex);assert.deepEqual(await git(['status','--porcelain=v1','-z','--untracked-files=all']),beforeStatus);assert.deepEqual(await git(['ls-files','-z','-c','-o','--exclude-standard']),beforeListing);
 const buildEnv={...cleanEnv,GIT_DIR:gitDir,GIT_WORK_TREE:target,GIT_OPTIONAL_LOCKS:'0'},snapshotListing=await git(['ls-files','-z','-c','-o','--exclude-standard'],target,buildEnv),snapshotPaths=[...new Set(snapshotListing.toString('utf8').split('\0').filter(Boolean))].sort();assert.equal((await git(['rev-parse','HEAD'],target,buildEnv)).toString().trim(),expectedHead);
 const snapshotSet=new Set(snapshotPaths);for(const entry of selected)assert.ok(snapshotSet.has(entry.path),'Snapshot Git listing omitted '+entry.path);
 const release=await import(pathToFileURL(join(target,'tools/release/lib.mjs')).href);assert.equal(resolve(release.repositoryRoot).toLowerCase(),target.toLowerCase());assert.equal(resolve(release.packageWork).toLowerCase(),join(target,'.runtime/package').toLowerCase());await assert.rejects(lstat(release.packageWork),{code:'ENOENT'});
 const environment={schemaVersion:1,status:'prepared-source-copy-only-builds-not-executed',cwd:target,environment:{GIT_DIR:gitDir,GIT_WORK_TREE:target,GIT_OPTIONAL_LOCKS:'0',DOTNET_ROOT:join(main,'.runtime/dotnet'),DOTNET_CLI_TELEMETRY_OPTOUT:'1'},prependPath:[join(main,'.runtime/dotnet'),dirname(process.execPath)],node:process.execPath,nodeModulesJunction:{path:join(target,'node_modules'),target:modules},packageWork:release.packageWork,commands:{ui:[process.execPath,'tools/build.mjs'],native:[process.execPath,'tools/package-desktop.mjs','--isolated-work','--no-installer'],web:[process.execPath,'tools/publish-web.mjs','--out=.runtime/published-web'],verifyWeb:[process.execPath,'tools/verify-web.mjs','--out=.runtime/published-web']},scope:'Use only per-process environment; do not persist Git config or alter Main index. Git reads the existing Main object database/index while GIT_WORK_TREE points to this exact subset. The release manifest full-file fingerprint will describe the subset and may differ from Main; its coreVerificationInputs must equal the pinned1419-input candidate.'};
 await writeFile(envPath,JSON.stringify(environment,null,2)+'\n',{flag:'wx'});report.status='verified-isolated-build-source-copy-only';report.finishedAtUtc=new Date().toISOString();report.copiedFiles=selected.length;report.copiedBytes=selected.reduce((sum,entry)=>sum+entry.bytes,0);report.snapshotGit={gitDir,workTree:target,head:expectedHead,listedPaths:snapshotPaths.length,listingSha256:sha(snapshotListing),fullMainListedPaths:listed.length,mainListingSha256:sha(beforeListing),scope:'The shared index lists tracked historical paths that are intentionally absent; release sourceFingerprint skips ENOENT. Every selected actual input is listed and raw-hashed; no claim of full broader worktree equality.'};report.environment=envPath;report.sourceAndCompilerUnchanged=true;report.mainGitIndexAndStatusUnchanged=true;report.packageRootIsDistinct=true;
 await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,target,sourceFingerprint:expectedCore,sourceInputs:1419,files:report.copiedFiles,bytes:report.copiedBytes,report:reportPath,reportSha256:sha(await readFile(reportPath)),environment:envPath}));
}catch(error){report.status='failed-source-copy-no-cleanup-or-build';report.error=error.stack;report.finishedAtUtc=new Date().toISOString();await writeFile(reportPath,JSON.stringify(report,null,2)+'\n');throw error}
