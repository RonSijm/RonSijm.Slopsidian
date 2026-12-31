import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=await mkdtemp(join(root,'.runtime/link-rewrite-scaling-tests-')),output=join(dir,'links.mjs');
await build({stdin:{contents:'export * from "./client/links";export{parseMarkdown}from"./client/markdown";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});const api=await import(pathToFileURL(output));
after(async()=>{assert.match(relative(root,dir).replaceAll('\\','/'),/^\.runtime\/link-rewrite-scaling-tests-[^/]+$/);await rm(dir,{recursive:true})});
const plain='\ufeff---\r\namount: 3\r\n---\r\n# No references Ω\r\n\r\n```js\r\n"[[Target]]"\r\n```\r\n',change={oldPath:'Target.md',newPath:'Renamed.md'};
for(const name of ['file','folder','section','relocation'])test('sparse '+name+' rewrite never reads a catalog when the exact parsed note has no references',()=>{
 const cache=api.parseMarkdown(plain);assert.equal(cache.links.length+cache.embeds.length+cache.frontmatterLinks.length,0);const files=[{get path(){assert.fail('A zero-reference note must not enumerate its catalog')}}];let result;
 if(name==='file')result=api.rewriteFileLinks(plain,cache,files,'Rows/One.md','Target.md','Renamed.md');
 if(name==='folder')result=api.rewriteFolderLinks(plain,cache,files,'Rows/One.md',new Map([['Target.md','Moved/Target.md']]));
 if(name==='section')result=api.rewriteSectionLinks(plain,cache,files,'Rows/One.md','Target.md','Renamed.md',['#Part']);
 if(name==='relocation')result=api.relocateMarkdownLinks(plain,cache,files,'Rows/One.md','Moved/One.md');
 assert.equal(result,plain);
});
test('dense prepared file planning bounds catalog reads linearly across two hundred linked notes',()=>{
 let reads=0;const count=1200,files=Array.from({length:count},(_,at)=>({get path(){reads++;return'Rows/'+at+'.md'}}));files.push({get path(){reads++;return'Target.md'}});const text='\ufeff# Dense Ω\r\n[[Target#Part|Alias]] and [same](../Target.md#Part)\r\n',cache=api.parseMarkdown(text),context=api.createLinkRewriteContext?.(files,change)??null;context?.assertCurrent();
 for(let at=0;at<200;at++){const result=api.rewriteFileLinks(text,cache,files,'Rows/'+at+'.md',change.oldPath,change.newPath,context??undefined);assert.equal(result,text.replace('[[Target#Part','[[Renamed#Part').replace('../Target.md#Part','../Renamed.md#Part'));}
 context?.assertCurrent();assert.ok(reads<=files.length*8+200*20,'Catalog path reads must be linear, observed '+reads);assert.equal(typeof api.createLinkRewriteContext,'function');
});
test('dense prepared folder planning reuses the same immutable before and after catalogs',()=>{
 let reads=0;const files=Array.from({length:800},(_,at)=>({get path(){reads++;return'Rows/'+at+'.md'}})),moves=new Map([['Old/Target.md','Moved/Target.md']]);files.push({get path(){reads++;return'Old/Target.md'}});const context=api.createLinkRewriteContext(files,{oldPath:'',newPath:'',moves}),text='[[Old/Target#Part|Ω]]\n',cache=api.parseMarkdown(text);context.assertCurrent();for(let at=0;at<160;at++)assert.equal(api.rewriteFolderLinks(text,cache,files,'Rows/'+at+'.md',moves,context),'[[Moved/Target#Part|Ω]]\n');context.assertCurrent();assert.ok(reads<=files.length*8+160*20,'Folder catalog reads must be linear: '+reads);
});
test('prepared file contexts preserve exact legacy output for URI, reference, frontmatter, self, ambiguity and invalid URL cases',()=>{
 const files=['Target.md','Rows/One.md','Rows/Other.md','Assets/Ω image.png','A/Duplicate.md','B/Duplicate.md'].map(path=>({path})),texts=['[[Target#Part|Alias Ω]]\r\n','[same](../Target.md#Part)\r\n[reference][id]\r\n[id]: ../Target.md#Part\r\n','\ufeff---\r\nnested: {links: ["[[Target|Ω]]", "unrelated"]}\r\nprecise: 9007199254740993\r\n---\r\n![[Target]]\r\n','[[#Part]] and [[Rows/One]]\n','[[Duplicate]]\n','[invalid](bad%XX.md)\n','[external](https://example.test/x)\n'];
 const context=api.createLinkRewriteContext(files,change);context.assertCurrent();for(const text of texts){const cache=api.parseMarkdown(text);assert.equal(api.rewriteFileLinks(text,cache,files,'Rows/One.md','Target.md','Renamed.md',context),api.rewriteFileLinks(text,cache,files,'Rows/One.md','Target.md','Renamed.md'));}context.assertCurrent();
 const source='[bad](bad%XX.md)\n',cache=api.parseMarkdown(source),move={oldPath:'Rows/One.md',newPath:'Moved/One.md'},prepared=api.createLinkRewriteContext(files,move);for(const candidate of [undefined,prepared])assert.throws(()=>api.rewriteFileLinks(source,cache,files,'Rows/One.md',move.oldPath,move.newPath,candidate),/invalid URL encoding/);
});
test('prepared section and relocation contexts match the original defaults and preserve duplicate catalog identities',()=>{
 const shared={path:'Target.md'},files=[shared,shared,{path:'Rows/One.md'}],text='[[Target#Part|Ω]] and [[Target#Other]]\n',cache=api.parseMarkdown(text),subpaths=['#Part'],context=api.createLinkRewriteContext(files,{...change,subpaths});assert.equal(api.rewriteSectionLinks(text,cache,files,'Rows/One.md','Target.md','Renamed.md',subpaths,'Rows/One.md',context),api.rewriteSectionLinks(text,cache,files,'Rows/One.md','Target.md','Renamed.md',subpaths));context.assertCurrent();
 const relative='[same](../Target.md)\n',relativeCache=api.parseMarkdown(relative),relocation=api.createLinkRewriteContext(files);assert.equal(api.relocateMarkdownLinks(relative,relativeCache,files,'Rows/One.md','Moved/One.md',relocation),api.relocateMarkdownLinks(relative,relativeCache,files,'Rows/One.md','Moved/One.md'));relocation.assertCurrent();
});
test('prepared plans reject a different operation/catalog and explicitly retire changed snapshot inputs at linear boundaries',()=>{
 const text='[[Target]]\n',cache=api.parseMarkdown(text);
 for(const mutate of [(files,moves,subpaths,change)=>files.push({path:'Added.md'}),(files,moves,subpaths,change)=>files[0]={path:'Target.md'},(files,moves,subpaths,change)=>files[0].path='Changed.md',(files,moves,subpaths,change)=>moves.set('Target.md','Other.md'),(files,moves,subpaths,change)=>subpaths.push('#Other'),(files,moves,subpaths,change)=>change.newPath='Foreign.md']){const files=[{path:'Target.md'}],moves=new Map([['Target.md','Moved.md']]),subpaths=['#Part'],change={oldPath:'',newPath:'',moves,subpaths},context=api.createLinkRewriteContext(files,change);context.assertCurrent();mutate(files,moves,subpaths,change);assert.throws(()=>context.assertCurrent(),/changed/);}
 const files=[{path:'Target.md'}],context=api.createLinkRewriteContext(files,change);assert.throws(()=>api.rewriteFileLinks(text,cache,[...files],'Rows/One.md','Target.md','Renamed.md',context),/context|operation|catalog/);assert.throws(()=>api.rewriteFileLinks(text,cache,files,'Rows/One.md','Target.md','Different.md',context),/context|operation/);assert.throws(()=>api.rewriteFileLinks(text,cache,files,'Rows/One.md','Target.md','Renamed.md',{assertCurrent(){}}),/context|operation/);
 files[0].path='Changed.md';assert.throws(()=>context.assertCurrent(),/changed/);files[0].path='Target.md';assert.throws(()=>context.assertCurrent(),/changed/);assert.throws(()=>api.rewriteFileLinks(text,cache,files,'Rows/One.md','Target.md','Renamed.md',context),/context|operation/);
});
