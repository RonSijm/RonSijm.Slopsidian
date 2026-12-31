import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const root=resolve(import.meta.dirname,'../..'),dir=import.meta.dirname,sha=b=>createHash('sha256').update(b).digest('hex'),before=await readFile(join(root,'.runtime/roadmap-continuation-2026-12-30d/accept-and-seal.mjs'),'utf8');let text=before;const edits=[];
function once(a,b){assert.equal(text.split(a).length-1,1,'Expected one original: '+a.slice(0,100));text=text.replace(a,b);edits.push({before:a,after:b});}
function all(a,b,n){assert.equal(text.split(a).length-1,n,'Expected known count: '+a);text=text.replaceAll(a,b);edits.push({before:a,after:b,count:n});}
all('IndentationFormattingAndCreation/2026-12-30d','IndentationFormattingAndCreation/2027-01-01f',2);
all('candidate-4','candidate-1',4);
once("delta=await json(join(dir,'implemented-input-delta.json'))","delta=await json(join(dir,'promotion.json'))");
once("(await json(join(dir,'correction-promotion-3/receipt.json'))).sourceFingerprint","(await json(join(dir,'promotion.json'))).sourceFingerprint");
once('baseline.preservedReceipts.length,33','baseline.preservedReceipts.length,34');
once("const originals={'Slopsidian-v16.14.24':await json(join(dir,'menus-child-created.json')),'Slopsidian-v16.15.9':await json(join(dir,'settings-child-created.json')),'Slopsidian-dej.22.8':await json(join(dir,'bases-child-created.json'))};","const originals=Object.fromEntries((await json(join(dir,'contracts.json'))).map(i=>[i.id,i]));");
once("shared='Final D4 '","shared='Final source '");
all('same D4','same final854 source',1);
once('All 33 prior formal receipts','All 34 prior formal receipts');
once(",'Slopsidian-rwb','Slopsidian-v16.14.25'",",'Slopsidian-rwb','Slopsidian-0iw.26'");
once("'.runtime/evidence/indentation-formatting-creation-2026-12-30d'","'.runtime/evidence/indentation-formatting-creation-2027-01-01f'");
once("join(dir,'implemented-input-delta.json')","join(dir,'promotion.json')");
once('changed:delta.changes.length,added:delta.added','changed:delta.paths.length,added:[]');
once('priorReceiptsRetained:33','priorReceiptsRetained:34');
// Keep every original exact-source, compiler, archive, journal, hash, parent,
// no-stage/no-commit and fresh-revision CAS guard. Only current campaign bindings change.
await writeFile(join(dir,'accept-and-seal.mjs'),text,{flag:'wx'});
await writeFile(join(dir,'sealer-provenance.json'),JSON.stringify({original:{path:'.runtime/roadmap-continuation-2026-12-30d/accept-and-seal.mjs',sha256:sha(Buffer.from(before))},current:{path:'.runtime/roadmap-continuation-2027-01-01f/accept-and-seal.mjs',sha256:sha(Buffer.from(text))},edits,scope:'Exact current source/3-path promotion/34 receipts/contracts/previously closed Notice and source epoch bindings only. Original full durable verification, optional five-clause parent proof, all child statuses and fresh CAS guards retained.'},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:'prepared',edits:edits.length,sha256:sha(Buffer.from(text))}));
