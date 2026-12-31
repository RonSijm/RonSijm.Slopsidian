import {cp,readdir,readFile,writeFile,mkdir} from 'node:fs/promises';import{createHash}from'node:crypto';import{resolve,join}from'node:path';import{spawnSync}from'node:child_process';import{fileURLToPath,pathToFileURL}from'node:url';
const lane=fileURLToPath(new URL('./',import.meta.url)),root=resolve(lane,'../../..'),typed=join(lane,'.runtime/typecheck');
for(const name of ['command-palette-model.ts','slash-commands.ts','format-converter.ts','format-conversion-run.ts'])await cp(join(lane,'client',name),join(typed,'client',name));
await cp(join(lane,'composed/client'),join(typed,'client'),{recursive:true});await cp(join(lane,'tests'),join(typed,'tests'),{recursive:true});await cp(join(lane,'composed/tests'),join(typed,'tests'),{recursive:true});
await cp(join(root,'tests/fixtures/tags-count-reference-1.15.1.json'),join(typed,'tests/fixtures/tags-count-reference-1.15.1.json'));
const tests=['palette-slash','reviewed-command-execution','format-conversion-run','format-converter-workflow','picker-modal-polish','discovery-controllers'];
const sources=[...['command-palette-model.ts','slash-commands.ts','format-converter.ts','format-conversion-run.ts'].map(n=>join(lane,'client',n)),...['app.ts','file-manager.ts','desktop-ui.ts','markdown.ts'].map(n=>join(lane,'composed/client',n)),...tests.map(n=>join(typed,'tests',n+'.test.mjs'))];
const descriptors=async()=>Promise.all(sources.map(async path=>{const b=await readFile(path);return{path,sha256:createHash('sha256').update(b).digest('hex'),bytes:b.length}}));
const before=await descriptors(),gates=[];
function execute(id,exe,args){const r=spawnSync(exe,args,{cwd:root,windowsHide:true,encoding:'utf8'});return writeFile(join(lane,id+'.log'),r.stdout+r.stderr).then(()=>{gates.push({id,exe,args,cwd:root,windowsHide:true,exit:r.status,log:join(lane,id+'.log')});return r.status})}
await execute('focused-final-4',process.execPath,['--test','--test-concurrency=1',...tests.map(n=>join(typed,'tests',n+'.test.mjs'))]);
const{default:getExePath}=await import(pathToFileURL(join(root,'node_modules/typescript/lib/getExePath.js')));await execute('typecheck-final-4',getExePath(),['--project',join(typed,'tsconfig.json'),'--noEmit']);
for(const[id,module,test,pattern]of[
 ['slash-stale-red-final-2','slash-commands.ts','palette-slash','retained Slash offer cannot consume'],
 ['commands-review-red-final-2','app.ts','reviewed-command-execution','availability callback that replaces active editor'],
 ['numeric-links-red-final-2','format-converter.ts','format-converter-workflow','numeric conversion uses actual FileManager'],
]){await cp(join(lane,'preimage/client',module),join(typed,'client',module));await execute(id,process.execPath,['--test','--test-name-pattern',pattern,join(typed,'tests',test+'.test.mjs')]);await cp(join(lane,module==='app.ts'?'composed/client':'client',module),join(typed,'client',module));}
const after=await descriptors();const record={scope:'Private copied-source component tests/typecheck. No Main source, dependencies, global gates, application actors or full-native boot altered.',counterfactualLimit:'Each red swaps only its selected frozen preimage module; exact final tests/ports are unchanged. Final candidate source is restored before completion.',before,after,sourceUnchanged:JSON.stringify(before)===JSON.stringify(after),gates};
await writeFile(join(lane,'focused-final-4-command.json'),JSON.stringify(record,null,2)+'\n');console.log(JSON.stringify({gates:gates.map(({id,exit})=>({id,exit})),sourceUnchanged:record.sourceUnchanged}));if(!record.sourceUnchanged||gates.slice(0,2).some(g=>g.exit!==0)||gates.slice(2).some(g=>g.exit!==1))process.exitCode=1;
