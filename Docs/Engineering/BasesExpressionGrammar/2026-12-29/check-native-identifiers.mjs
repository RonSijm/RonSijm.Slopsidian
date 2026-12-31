import assert from 'node:assert/strict';
import {nativeParse,reference} from './native-runtime.mjs';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const start=[],continuation=[];
const astral=process.argv.includes('--astral'),from=astral?65536:0,to=astral?1114111:65535;
for(let code=from;code<=to;code++){const character=String.fromCodePoint(code),a=nativeParse(character),b=nativeParse('a'+character);if(a.type==='ident'&&a.value===character)start.push(code);if(b.type==='ident'&&b.value==='a'+character)continuation.push(code);}
const ranges=codes=>{const out=[];for(const c of codes){const last=out.at(-1);if(last&&last[1]===c-1)last[1]=c;else out.push([c,c]);}return out;};
assert.ok(start.length);assert.ok(continuation.length);const result={status:'observed',kind:'Exact unmodified original compiled grammar and PK/FK conversion under the labelled installed parser runtime adapter. Exhaustive single-character start/continuation classification over the stated code-point range; not a claim about arbitrary complete expressions or other value families.',reference:reference(),range:{from,to},checks:(to-from+1)*2,start:{count:start.length,ranges:ranges(start)},continuation:{count:continuation.length,ranges:ranges(continuation)}};
await writeFile(join(import.meta.dirname,astral?'native-identifier-astral-ranges.json':'native-identifier-ranges.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({checks:result.checks,start:result.start,continuation:result.continuation}));
