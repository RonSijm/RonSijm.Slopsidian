import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import * as before from './frozen-before-values-feature.mjs';
import {pathToFileURL} from 'node:url';
import {parseDocument} from 'yaml';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {root} from './native-source.mjs';
const regression=process.argv.includes('--regression'),current=await import(pathToFileURL(join(import.meta.dirname,regression?'context-depth-candidate-3-feature.mjs':'native-values-feature.mjs')).href);
let payload={keep:true};for(let i=0;i<40;i++)payload={child:payload};
const file={path:'Context.md',name:'Context.md',basename:'Context',extension:'md',properties:{payload},types:{},tags:[],links:[],stat:{ctime:1,mtime:2,size:3}};
const results=[];
for(const[name,api]of [['frozen-before',before],[regression?'candidate-3':'candidate-5',current]]){
 const defaults=api.inferBaseNoteDefaults(new api.BaseDocument('filters: payload == this.payload\nviews: [{type: table, name: Table, order: [file.name]}]\n'),'Table',()=>null,{context:file,files:[file],now:1,types:[]}),plan=api.planBaseNote({properties:defaults.properties,body:'',lineEnding:'\r\n'},()=>null,defaults.seed);
 const decoded=plan.content?parseDocument(plan.content.slice(5,plan.content.lastIndexOf('---'))).toJS():{};let retainsDeepValue=false;try{assert.deepEqual(decoded.payload,payload);retainsDeepValue=true}catch{}
 results.push({name,warnings:defaults.warnings,frontmatter:defaults.seed?.frontmatter??null,content:plan.content,retainsDeepValue,becameNull:decoded.payload===null});
}
assert.equal(results[0].retainsDeepValue,true);assert.equal(regression?results[1].becameNull:results[1].retainsDeepValue,true);
const sourceFingerprint=regression?'e1b0e7512d324fb9c59c35611525ae1949e0d64ed18a64c4ba06fe33f195e158':(await coreVerificationInputs(root)).sourceFingerprint;
await writeFile(join(import.meta.dirname,process.argv[2]??'context-depth-final.json'),JSON.stringify({status:regression?'regression demonstrated':'passed',sourceFingerprint,kind:'Frozen before and labelled candidate bundles with an exact synthetic 40-level saved-context value, inside the existing 64-level YAML/inference bound.',results},null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(results.map(({name,retainsDeepValue,becameNull,warnings})=>({name,retainsDeepValue,becameNull,warnings}))));
