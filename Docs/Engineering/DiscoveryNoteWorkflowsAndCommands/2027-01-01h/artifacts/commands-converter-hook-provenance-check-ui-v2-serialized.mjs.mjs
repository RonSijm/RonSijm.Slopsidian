import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {Script,createContext} from 'node:vm';
import {spawnSync} from 'node:child_process';
import {parser} from '@lezer/javascript';
const dir=fileURLToPath(new URL('./',import.meta.url)),hash=b=>createHash('sha256').update(b).digest('hex');
const originalPath=join(dir,'ui-cases.mjs'),candidatePath=join(dir,'ui-cases-v2.mjs'),executedPath=join(dir,'../ui-batch-h-5/executed-modules/commands-converter/ui-cases.mjs');
const originalBytes=await readFile(originalPath),candidateBytes=await readFile(candidatePath),executedBytes=await readFile(executedPath),original=originalBytes.toString('utf8'),candidate=candidateBytes.toString('utf8');
assert.equal(hash(originalBytes),'d9f91b5f72c11a420d300e42da4a2e69f805fba58f5a53f4403ed412af6a57da');assert.deepEqual(originalBytes,executedBytes);
const beforeLines=original.split('\n'),afterLines=candidate.split('\n');assert.equal(afterLines.length,beforeLines.length);const edits=[];
for(let i=0;i<beforeLines.length;i++)if(beforeLines[i]!==afterLines[i])edits.push({line:i+1,before:beforeLines[i],after:afterLines[i]});assert.equal(edits.length,2);assert.ok(edits.every(edit=>edit.before.includes('document.querySelector')&&edit.after.includes('document.querySelector')));
const reversed=afterLines.slice();for(const edit of edits)reversed[edit.line-1]=edit.before;assert.equal(hash(Buffer.from(reversed.join('\n'))),hash(originalBytes),'Exact inverse returns executed d9 bytes');
const beforeHook=await import(pathToFileURL(originalPath).href),afterHook=await import(pathToFileURL(candidatePath).href);assert.deepEqual(afterHook.inputs,beforeHook.inputs);assert.deepEqual(afterHook.requirements,beforeHook.requirements);
const wholeModules=[];for(const path of [originalPath,candidatePath]){const result=spawnSync(process.execPath,['--check',path],{windowsHide:true,encoding:'utf8'});assert.equal(result.status,0,result.stderr);wholeModules.push({path,exit:result.status});}
function nodes(source){const tree=parser.parse(source),list=[];function visit(node){assert.equal(node.type.isError,false,'Module parser error at '+node.from);list.push(node);for(let child=node.firstChild;child;child=child.nextSibling)visit(child);}visit(tree.topNode);return list;}
function firstArgument(call){const list=call.getChild('ArgList');assert.ok(list);const first=list.firstChild?.nextSibling;assert.ok(first&&first.name!==')');return first;}
const providerCases=[['native',false],['opfs',false],['cached-readonly',true]],stages=[];
for(const[label,source]of [['executed-before',original],['candidate-v2',candidate]]){
 const all=nodes(source),calls=all.filter(node=>node.name==='CallExpression'),rendererNames=new Set(),definitions=new Map();
 for(const node of all.filter(node=>node.name==='FunctionDeclaration')){const text=source.slice(node.from,node.to),name=/^(?:export\s+)?(?:async\s+)?function\s+([\w$]+)/.exec(text)?.[1];assert.ok(name);definitions.set(name,text.replace(/^export\s+/,''));}
 for(const call of calls)if(source.slice(call.firstChild.from,call.firstChild.to)==='ev'){const first=firstArgument(call),name=source.slice(first.from,first.to);assert.ok(definitions.has(name),'Every serialized renderer function must be a named declaration');rendererNames.add(name);}
 assert.equal(rendererNames.size,10,'All ten renderer functions remain covered');
 const rendererCalls=calls.filter(node=>/\.(?:evaluate|wait|click)$/.test(source.slice(node.firstChild.from,node.firstChild.to))),rows=[];
 for(const[provider,readonly]of providerCases){
  const context=createContext({JSON,provider,readonly,actionBefore:3,shortcutBefore:2,popup:{leafId:'owned-popup "Ω"'},source:{sourceFingerprint:'2abde61dd4df3eec50dd3df770831f5d5fdda80dfe1083d70656f1347f26e8e8'}});
  const prefix=source.slice(0,source.indexOf('function initialize(')).replace(/^import[^\n]*\n/gm,'').replace(/^export\s+/gm,'');new Script(prefix).runInContext(context);
  for(const name of rendererNames)new Script(definitions.get(name)).runInContext(context);
  const values=code=>new Script(code).runInContext(context);
  const fixtures=values('({sourcePath,numericPath,conversionInputs,ids})'),paths={source:fixtures.sourcePath,numeric:fixtures.numericPath,conversions:fixtures.conversionInputs.map(([path])=>path)};
  const samples={initialize:[[paths,fixtures.ids,readonly]],openSource:[['source'],['live-preview'],['preview']],slashSetup:[[]],slashState:[[]],selectCompletionRow:[['HCmd: Open note']],converterOpen:[[]],chooseFormats:[[['roam-highlights'],true,provider==='native'],[['zettelkasten-aliases'],false,false],[['roam-highlights'],false,false]],converterState:[[]],readFiles:[[paths.conversions],[Object.keys(Object.fromEntries(beforeHook.inputs))]],cleanup:[[]]};
  for(const name of rendererNames){const fn=values(name);for(const args of samples[name]){const expression='('+fn.toString()+')('+args.map(value=>JSON.stringify(value)).join(',')+')';new Script(expression);rows.push({provider,kind:'serialized-renderer-function',name,sha256:hash(expression),compiled:true,execution:'compile-only: renderer function body never invoked'});}}
  for(const call of rendererCalls){
   const callee=source.slice(call.firstChild.from,call.firstChild.to),arg=firstArgument(call),builder=source.slice(arg.from,arg.to),line=source.slice(0,arg.from).split('\n').length;
   if(builder==='invoke(fn,...args)'){rows.push({provider,kind:'generic-serializer-delegation',line,builder,coveredBy:[...rendererNames].sort()});continue;}
   assert.ok(['String','BinaryExpression','ConditionalExpression','TemplateString'].includes(arg.name),'No renderer/app operation may execute during builder evaluation: '+builder);
   let expression;try{expression=new Script('('+builder+')').runInContext(context);assert.equal(typeof expression,'string');}catch(error){throw Error(label+' Node-only literal builder failed at'+line+': '+error.message+'; '+builder);}
   const kind=callee.endsWith('.click')?'click-selector-wrapper':callee.endsWith('.wait')?'wait-expression':'evaluate-expression';
   // Click selectors are data passed through the existing helper JSON quoting.
   // Wait conditions use its original Boolean wrapper. No DOM is provided here.
   const assembled=kind==='click-selector-wrapper'?'document.querySelector('+JSON.stringify(expression)+')':kind==='wait-expression'?'Boolean('+expression+')':expression;
   const row={provider,kind,line,builder,assembled,sha256:hash(assembled)};
   try{new Script(assembled);row.compiled=true;}catch(error){row.compiled=false;row.error=error.name+': '+error.message;}
   rows.push(row);
  }
 }
 const failures=rows.filter(row=>row.compiled===false);stages.push({label,rendererFunctions:[...rendererNames].sort(),rendererCallSites:rendererCalls.length,providers:providerCases.map(([provider])=>provider),rows,failures});
}
assert.equal(stages[0].failures.length,6,'Two exact bad selector expressions for each provider');assert.deepEqual([...new Set(stages[0].failures.map(row=>row.line))].sort((a,b)=>a-b),edits.map(edit=>edit.line));assert.equal(stages[1].failures.length,0);
const originalReportPath=join(dir,'../ui-batch-h-5/native/commands-converter/commands-converter-report.json'),originalReportBytes=await readFile(originalReportPath),originalReport=JSON.parse(originalReportBytes.toString('utf8'));assert.equal(originalReport.status,'failed');
const report={schemaVersion:1,status:'static-serialization-passed-no-app-actors',sourceFingerprint:originalReport.sourceFingerprint,inputs:[{path:originalPath,bytes:originalBytes.length,sha256:hash(originalBytes)},{path:executedPath,bytes:executedBytes.length,sha256:hash(executedBytes)},{path:candidatePath,bytes:candidateBytes.length,sha256:hash(candidateBytes)},{path:originalReportPath,bytes:originalReportBytes.length,sha256:hash(originalReportBytes)}],cause:'The JSON-quoted command id was embedded inside another quoted JavaScript selector literal. The emitted expression is invalid JavaScript. The same second pattern existed in the later popup wait. Whole-module syntax checks cannot validate generated inner-script strings.',edits,exactReverse:true,fixturesUnchanged:true,requirementsUnchanged:true,wholeModules,stages,historical:{run:'ui-batch-h-5',wholeRun:'failed/excluded',supplementalPassedCommandsCases:originalReport.cases.map(item=>item.id),failure:originalReport.error},limits:['Installed Lezer parser and Node VM compile the exact assembled strings; no renderer function, app, page, actor, DOM, source guard or production callback is invoked.','Original fixtures, assertions, gestures, deadlines, setup waits and strict normal shutdown are unchanged. Static coverage does not claim actual runtime acceptance.']};
await writeFile(join(dir,'ui-v2-serialized-check.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,originalFailures:stages[0].failures.map(row=>({provider:row.provider,line:row.line,error:row.error})),candidateFailures:0,rendererFunctions:stages[1].rendererFunctions.length,rendererCallSites:stages[1].rendererCallSites,compiledRows:stages[1].rows.filter(row=>row.compiled).length,edits:edits.map(edit=>edit.line),hook:report.inputs[2]}));
