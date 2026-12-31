import assert from 'node:assert/strict';
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'../..'),candidate=join(import.meta.dirname,process.argv[2]??'candidate-2');
const sdk=await readFile(join(root,'node_modules/obsidian/obsidian.d.ts'),'utf8'),source=await readFile(join(root,'client/vault.ts'),'utf8');
const body=(file,name)=>{const start=new RegExp('^(?:export )?(?:class|interface) '+name+'\\b[^\\n]*\\{','m').exec(file);assert.ok(start);const rest=file.slice(start.index+start[0].length),end=/^\}/m.exec(rest);assert.ok(end);return rest.slice(0,end.index)};
const sdkMethods=name=>[...body(sdk,name).matchAll(/^ {4}(static )?(\w+)\(/gm)].map(m=>({name:m[2],static:!!m[1]}));
const sourceMethods=name=>[...body(source,name).matchAll(/^ {2}((?:(?:static|async|private|protected|public|override|readonly)\s+)*)(\w+)(?:<[^>\r\n]+>)?\(/gm)].map(m=>({name:m[2],static:/\bstatic\b/.test(m[1])}));
const methods=[...sourceMethods('VaultAdapter'),...sourceMethods('FileSystemAdapter')];
const categories={
 getName:'Native physical vault name / browser selected handle name; adapter-io checkpoint.',
 exists:'Actual hidden/visible stat, optional per-segment exact casing, root aliases, malformed paths and retired selection regression.',
 stat:'Physical file/folder metadata and missing paths; adapter-io checkpoint plus current epoch guards.',
 list:'Physical nonrecursive hidden/visible listing, exact casing and root aliases; adapter-io checkpoint plus current epoch guards.',
 read:'Current generic checked text transport; UTF-8/BOM and file-kind matrix, above-16-MiB visible text, native IDs and observed FSA locator/metadata/hash limits. Read-only provider behavior retained.',
 readBinary:'Current generic checked binary transport; exact bytes, native physical IDs, and observed FSA locator/size/lastModified/hash witnesses within the explicit locator-equivalence boundary.',
 write:'Current checked text inspect/write transport permits explicit invalid-source replacement; real dirty editor/version, BOM, 17-MiB visible text, configuration, source epochs and earlier timestamp options are exercised.',
 writeBinary:'Exact raw bytes, caller buffer capture, shared FIFO, native timestamp options and browser explicit timestamp refusal; prior checkpoints.',
 append:'Visible write-contract and hidden adapter-io checkpoints, shared FIFO and stored text conventions.',
 appendBinary:'Visible write-contract and hidden adapter-io checkpoints, raw bytes and shared FIFO.',
 process:'Current synchronous callback/FIFO/no-op and malformed-text rules; native same-byte physical replacement rejection and FSA observed metadata guards, with remaining indistinguishable-locator limits explicit.',
 getResourcePath:'Resource-urls checkpoint plus current 23-check actual native/browser regression; owner-scoped live worker URLs.',
 mkdir:'Current native/FSA prepare/commit, actual hidden/unloaded directories, missing ancestors, root/kind/identity guards.',
 remove:'Current native/FSA reviewed physical file removal, dirty-view veto and acknowledged clean-view closure.',
 rmdir:'Current native/FSA complete hidden trees/empty directories, nonrecursive nonempty refusal and foreign-descendant veto.',
 rename:'Current native/FSA byte-preserving file/folder moves, dirty source/session identity, case aliases, configuration coherence and partial outcomes.',
 copy:'Current native/FSA stored-byte copy with no overwrite, binary/hidden descendants and empty directories; non-deletable Windows source regression.',
 trashLocal:'Current actual native/FSA hidden folder moves to .trash, exact raw bytes and empty directories.',
 trashSystem:'Current actual native Windows Recycle Bin hidden file/folder tests restore exact owned items; browser false without deleting source.',
 getBasePath:'Native lexical/root helpers; adapter-io checkpoint.',
 getFilePath:'Native lexical/root helpers; adapter-io checkpoint.',
 getFullPath:'Native lexical/root helpers; adapter-io checkpoint.',
 readLocalFile:'Native static absolute-path raw read including >16 MiB outside-vault owned fixture; adapter-io checkpoint.',
};
const map=name=>sdkMethods(name).map(method=>({...method,present:methods.some(m=>m.name===method.name&&m.static===method.static),evidence:method.static&&method.name==='mkdir'?'Native static absolute-path recursive directory creation; adapter-io checkpoint.':categories[method.name]}));
const data=map('DataAdapter'),filesystem=map('FileSystemAdapter');assert.equal(data.length,19);assert.equal(filesystem.length,24);assert.deepEqual([...data,...filesystem].filter(m=>!m.present||!m.evidence),[]);
const fingerprint=JSON.parse(await readFile(join(candidate,'source.json'),'utf8'));assert.deepEqual(await coreVerificationInputs(root),fingerprint);
const report={scope:'Structural public-method inventory and bounded behavioral-evidence map. Not a complete SDK parity certificate.',sdkVersion:JSON.parse(await readFile(join(root,'node_modules/obsidian/package.json'),'utf8')).version,sdkDeclarationSha256:createHash('sha256').update(sdk).digest('hex'),sourceFingerprint:fingerprint.sourceFingerprint,data,filesystem,remaining:['Retain original wider upstream raw-text/BOM/native path helper and selected-root semantic acceptance under Slopsidian-6rz.5.2; this bounded matrix is not complete upstream parity. Original broader concurrency/durability acceptance remains under Slopsidian-6rz.5.','Native Windows identities and observed FSA locators/metadata are different guarantees. Recreated paths can compare equal; matching bytes and exposed metadata or directory/ancestor replacement can be indistinguishable. No physical-ID or atomic cross-process/crash durability guarantee is inferred for FSA.'],priorGuides:['AdapterIo/2026-12-29','FilesystemWriteContract/2026-12-29','ResourceUrls/2026-12-29']};
await writeFile(join(candidate,'sdk-contract.json'),JSON.stringify(report,null,2)+'\n');await copyFile(import.meta.filename,join(candidate,'executed-check-sdk-contract.mjs'));console.log(JSON.stringify({sdkVersion:report.sdkVersion,dataMethods:data.length,nativeMethods:filesystem.length,absent:[],source:report.sourceFingerprint}));
