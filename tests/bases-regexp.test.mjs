import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {build} from 'esbuild';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=await mkdtemp(join(root,'.runtime','bases-regexp-tests-')),output=join(dir,'feature.mjs');
await build({entryPoints:[join(root,'client/bounded-regexp.ts')],outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const {createBaseRegExp:create,baseRegExpMatches:matches,baseRegExpReplace:replace,isBaseRegExp,compileBoundedRegExp,InvalidBoundedRegExpError,BoundedRegExpBudgetError}=await import(pathToFileURL(output).href);
after(async()=>{assert.match(relative(root,dir).replaceAll('\\','/'),/^\.runtime\/bases-regexp-tests-[^/]+$/);await rm(dir,{recursive:true});});
const fuel=()=>{let remaining=1000000;return n=>{if((remaining-=n)<0)throw new Error('test evaluation budget exceeded')}};
const patterns=['a','a+','a*','a?','a{1,3}','a{2,}','a+?','a*?','a??','a{1,3}?','(a)','(a)+','(a)?','(a?)*','(a?)+','(a|(b))+','(a|aa)b','(aa|a)b','(?:a|b)+','a(?=b)','a(?!b)','(?<=a)b','(?<!a)b','(?<=([ab]+)([bc]+))$','(a)\\1','(a)?b\\1','(?<word>a+)b\\k<word>','\\bword\\b','\\Boo','^a$','^','$', '[a-z]+','[^a-z]+','\\d+','\\s+','\\w+','.','.*','[\\s\\S]+','[()]','[]','[^]','a/b','a\\.b','\\x61','\\u0061','\\p{Letter}+','😀','[😀]','\\u{1f600}'];
const inputs=['','a','A','aa','aaa','aab','ab','ba','baba','abbc','word',' word!','food','a\nb','a\r\n','123 a','ä','😀','😀a','a/b','a.b','()','\u2028'];
for(const source of patterns)for(const flags of ['', 'i','g','gi','m','s','u','gy']){
  let native;try{native=new RegExp(source,flags)}catch{continue}
  for(const input of inputs)test('bounded regex matches native '+JSON.stringify([source,flags,input]),()=>{
    const value=create(source,flags),actual=matches(value,input,fuel());
    assert.equal(actual,native.test(input));native.lastIndex=0;
    for(const replacement of ['x','$&!','[$1][$2]','$$:$'+String.fromCharCode(96)+':$\'','$<word>','$12']){
      assert.equal(replace(create(source,flags),input,replacement,fuel()),input.replace(new RegExp(source,flags),replacement));
    }
  });
}
test('stateful literals retain global and sticky lastIndex across calls and replacement resets g',()=>{
  const value=create('a','g');assert.equal(matches(value,'a',fuel()),true);assert.equal(matches(value,'a',fuel()),false);assert.equal(matches(value,'a',fuel()),true);
  assert.equal(replace(value,'aaa','x',fuel()),'xxx');assert.equal(matches(value,'a',fuel()),true);
  const sticky=create('a','y');assert.equal(matches(sticky,'ba',fuel()),false);assert.equal(matches(sticky,'aa',fuel()),true);assert.equal(matches(sticky,'aa',fuel()),true);assert.equal(matches(sticky,'aa',fuel()),false);
});
test('backtracking and large compilation terminate under explicit budgets',()=>{
  const value=create('(a+)+$','');let remaining=1000;
  assert.throws(()=>matches(value,'a'.repeat(100)+'!',n=>{if((remaining-=n)<0)throw new Error('budget exceeded')}),/budget/);
  assert.throws(()=>create('a'.repeat(1025),''),/1,024/);
  assert.throws(()=>create('(a{2048}){2048}',''),/compilation/);
  assert.throws(()=>create('(?<x>a)\\k<x>','zz'));
  assert.equal(isBaseRegExp({kind:'base-regexp',source:'a',flags:''}),false);
  assert.throws(()=>create('[\\q{ab}]','v'),/grammar/);
});
test('independent policy interface is insensitive/stateless with distinct invalid and exhausted results',()=>{
  const policy=compileBoundedRegExp('(?<=Rows/)([a-z]+)\\.\\1$');
  assert.equal(policy.test('Rows/Ab.ab'),true);assert.equal(policy.test('Rows/Ab.ab'),true);assert.equal(policy.test('Rows/Ab.cd'),false);
  assert.throws(()=>compileBoundedRegExp('['),InvalidBoundedRegExpError);
  assert.throws(()=>compileBoundedRegExp('(a+)+$').test('a'.repeat(100)+'!',500),BoundedRegExpBudgetError);
  assert.throws(()=>policy.test('a'.repeat(65537)),BoundedRegExpBudgetError);
});
test('Unicode escaped surrogate pairs match code points and unsupported legacy octal is explicit',()=>{
  assert.equal(matches(create('\\uD83D\\uDE00','u'),'😀',fuel()),true);
  assert.throws(()=>compileBoundedRegExp('\\01'),InvalidBoundedRegExpError);
});

