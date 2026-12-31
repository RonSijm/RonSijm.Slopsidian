import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const dir=import.meta.dirname,old=await readFile(join(dir,'revise-final-bindings-v2.mjs'),'utf8');
const before=`once("'prepare-closeout.mjs',","'prepare-closeout.mjs','prepare-closeout-v2.mjs','revise-final-bindings-v2.mjs','final-binding-revision-v2.json','final-verification-input-v2.json','final-verification-1.json',");`;
const after=`once("'verify-parent-dependencies.mjs','prepare-closeout.mjs','accept-and-seal.mjs'","'verify-parent-dependencies.mjs','prepare-closeout.mjs','prepare-closeout-v2.mjs','revise-final-bindings-v2.mjs','revise-final-bindings-v3.mjs','prepare-binding-repair-v3.mjs','final-binding-revision-v2.json','final-verification-input-v2.json','final-verification-1.json','accept-and-seal.mjs'");`;
assert.equal(old.split(before).length-1,1);const next=old.replace(before,after);await writeFile(join(dir,'revise-final-bindings-v3.mjs'),next,{flag:'wx'});console.log('Prepared new exact-context binding adapter; v2 assertion failed before output writes and remains unchanged.');
