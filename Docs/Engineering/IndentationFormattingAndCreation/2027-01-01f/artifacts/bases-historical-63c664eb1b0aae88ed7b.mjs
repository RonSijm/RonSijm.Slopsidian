import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';
const root=resolve(import.meta.dirname,'../..'),sha=b=>createHash('sha256').update(b).digest('hex'),output=join(import.meta.dirname,'created-root-query.bundle.mjs');
await build({stdin:{contents:'export {baseNoteContext} from "./client/bases-note-context";export {baseCreationFolder} from "./client/bases-creation-settings";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {BaseDocument,queryBase} from "./client/bases-model";export {BaseNoteCreationReview} from "./client/bases-note-creation";export {newLinkedNotePath} from "./client/links";export {Vault} from "./client/vault";export {parseMarkdown} from "./client/markdown";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const api=await import(pathToFileURL(output).href),testPath=join(root,'tests/bases-inferred-root.test.mjs'),test=await readFile(testPath,'utf8'),start=test.indexOf('function fixture(spec={}){'),end=test.indexOf('\nfor(const expression',start);assert.ok(start>=0&&end>start);
// Reuse the exact checked-in test fixture, changing no production body. Only
// its memory storage/normal-folder boundary is declared; parser/planner/writer
// controller and query evaluation are the actual current implementations.
const fixture=new Function('api','parseDocument','stringify','assert','return ('+test.slice(start,end)+');')(api,parseDocument,stringify,assert),results=[];
for(const expression of['file.folder == "/"','file.inFolder("/")']){
 const f=fixture({filters:expression}),review=f.review();const created=await review.create();assert.equal(review.receipt.completed,true);assert.equal(created.path,'Untitled 2.md');
 const saved=f.disk.get(created.path),properties=api.parseMarkdown(saved.content).frontmatter??{},file={...created,properties,tags:[],links:[]},nested={...file,path:'Rows/Nested.md',name:'Nested.md',basename:'Nested'};
 const result=api.queryBase({text:f.model.source,files:[file,nested],context:f.context,view:'Main',search:'',page:0});assert.deepEqual(result.errors,[]);assert.deepEqual(result.warnings,[]);assert.ok(result.rows.some(row=>row.path===created.path));
 if(expression.startsWith('file.folder'))assert.deepEqual(result.rows.map(row=>row.path),[created.path]);else assert.equal(result.rows.length,2,'inFolder root also includes descendants');
 results.push({expression,reviewedPath:review.path,receipt:review.receipt,createdContent:saved.content,queryReturnedPaths:result.rows.map(row=>row.path),rootRowReturned:true,errors:result.errors,warnings:result.warnings});
}
const source=[];for(const path of['client/bases-expression.ts','client/bases-model.ts','client/bases-note-defaults.ts','client/bases-creation-settings.ts']){const b=await readFile(join(root,path));source.push({path,bytes:b.length,sha256:sha(b)})}
const report={status:'verified',issue:'Slopsidian-dej.22.8',source,testFixture:{path:testPath,sha256:sha(test)},results,scope:'Focused actual current creation review+acknowledgement controller→saved note Markdown metadata parser→actual queryBase assertion, with declared memory storage/normal-folder ports. Confirms canonical root filters include the actually acknowledged root path; final real native/OPFS host row checkpoints remain pending. No production/test edits.'};await writeFile(join(import.meta.dirname,'root-created-query-proof.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:'verified',cases:results.length,rows:results.map(r=>({expression:r.expression,paths:r.queryReturnedPaths}))}));
