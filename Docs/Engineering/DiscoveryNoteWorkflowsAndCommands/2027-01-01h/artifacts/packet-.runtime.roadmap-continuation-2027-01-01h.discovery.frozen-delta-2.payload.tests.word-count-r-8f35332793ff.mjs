import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {countWords} from '../client/markdown.ts';
const corpus=JSON.parse(await readFile(new URL('./fixtures/word-count-worker-reference-1.15.1.json',import.meta.url),'utf8'));
test('word counting follows the versioned multilingual, emoji, punctuation and mixed-ending UI worker corpus',()=>{for(const vector of corpus.cases){assert.equal(countWords(vector.text),vector.words,JSON.stringify(vector.text));assert.equal(vector.text.length,vector.characters);}});
test('every BMP single character retains the selected UI worker legacy catalog',()=>{const result=new Uint8Array(0x10000);for(let code=0;code<result.length;code++)result[code]=countWords(String.fromCharCode(code));assert.equal(createHash('sha256').update(result).digest('hex'),corpus.bmpSingleCharacterSha256);});
test('legacy catalog does not regress accepted curly punctuation, long runs, CJK/kana and UTF16 behavior',()=>{assert.equal(countWords("42-abc 42'abc 42’abc"),3);assert.equal(countWords('x'.repeat(8*1024*1024)),1);assert.equal(countWords('中文かな 한글 தமிழ் 😀'),6);assert.equal(countWords('ᲐᲑ ࡰࡱ 鿖鿗'),0);});
