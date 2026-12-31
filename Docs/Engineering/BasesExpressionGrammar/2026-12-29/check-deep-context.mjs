import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {parseDocument} from 'yaml';
import * as before from './frozen-before-values-feature.mjs';
import * as current from './native-values-feature.mjs';
import {root} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
let payload={keep:true};for(let i=0;i<40;i++)payload={child:payload};
const file={path:'Context.md',name:'Context.md',basename:'Context',extension:'md',properties:{payload},types:{},tags:[],links:[],stat:{ctime:1,mtime:2,size:3}},results=[];
for(const[name,api]of [['frozen-before',before],['candidate-3',current]]){const defaults=api.inferBaseNoteDefaults(new api.BaseDocument('filters: payload == this.payload\nviews: [{type: table, name: Table, order: [file.name]}]\n'),'Table',()=>null,{context:file,files:[file],now:1,types:[]}),plan=api.planBaseNote({properties:defaults.properties,body:'',lineEnding:'\r\n'},()=>null,defaults.seed),decoded=plan.content?parseDocument(plan.content.slice(5,plan.content.lastIndexOf('---'))).toJS():{};assert.deepEqual(decoded.payload,payload);results.push({name,warnings:defaults.warnings,frontmatter:defaults.seed?.frontmatter??null,content:plan.content,retainsDeepValue:true,becameNull:false});}
const result={status:'passed',sourceFingerprint:(await coreVerificationInputs(root)).sourceFingerprint,kind:'Frozen before and final feature bundles retain the exact synthetic 40-level saved-context value within the existing separate YAML/inference bound.',results};await writeFile(join(import.meta.dirname,process.argv[2]??'context-depth-candidate-3.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,sourceFingerprint:result.sourceFingerprint,results:results.map(({name,retainsDeepValue})=>({name,retainsDeepValue}))}));
