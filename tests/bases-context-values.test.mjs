import assert from 'node:assert/strict';import {test,after} from 'node:test';import {readFile,mkdtemp,rm} from 'node:fs/promises';import {fileURLToPath,pathToFileURL} from 'node:url';import {join,relative} from 'node:path';import {build} from 'esbuild';import {stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=await mkdtemp(join(root,'.runtime','bases-context-tests-')),output=join(dir,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-expression";export {queryBase,BaseDocument} from "./client/bases-model";export {baseFormulaExpressionReferences,baseFormulaReferences,planBaseFormulaLabelChange} from "./client/bases-formulas-labels";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const api=await import(pathToFileURL(output).href),native=JSON.parse(await readFile(new URL('./fixtures/bases-context-values.json',import.meta.url),'utf8')),clock=new Date(2026,11,30,12,34,56).getTime();
after(async()=>{assert.match(relative(root,dir).replaceAll('\\','/'),/^\.runtime\/bases-context-tests-[^/]+$/);await rm(dir,{recursive:true});});
const file=(path,properties={})=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/i,''),extension:path.split('.').at(-1),properties,tags:[],links:[],stat:{ctime:clock-10000,mtime:clock-5000,size:10}});
function fixture(definitions=native.definitions,observed){const current=file('Rows/Current.md',{score:3,selector:'LOWER'}),context=file('Root.md',{score:7,selector:'lower'}),catalog=new Map([current,context].map(f=>[f.path,f])),formulas=new Map(Object.entries(definitions).map(([k,v])=>[k,api.parseBaseExpression(v)])),budget={remaining:1000000},evaluator=new api.BaseEvaluator(current,context,formulas,catalog,budget,clock,observed);return{current,context,catalog,formulas,budget,evaluator,run:s=>evaluator.evaluate(api.parseBaseExpression(s))}}
for(const vector of native.results)test('original oY/aY/sY/lY context corpus '+vector.expression,()=>{const f=fixture();if(!vector.expected.ok){assert.throws(()=>f.run(vector.expression));return}const value=f.run(vector.expression);assert.deepEqual({ok:true,type:f.evaluator.callType(value),text:api.baseValueString(value),truthy:api.baseTruthy(value)},vector.expected)});
test('context namespaces share one cached evaluation per query, preserve provenance and remain separate from row values',()=>{
 const f=fixture({random:'random()',path:'file.path',context:'this.formula.path'}),oldRandom=Math.random;let calls=0;Math.random=()=>++calls/10;
 try{const a=f.run('this.formula.random'),second=new api.BaseEvaluator(file('Rows/Second.md'),f.context,f.formulas,f.catalog,f.budget,clock);
 assert.equal(second.evaluate(api.parseBaseExpression('this.formula.random')),a);assert.equal(calls,1);assert.equal(f.run('this.formula.context'),null);
 assert.equal(f.run('formula.path'),'Rows/Current.md');assert.equal(f.run('this.formula.path'),'Root.md');assert.equal(f.run('formula == formula'),true);assert.equal(f.run('this.formula == this.formula'),true);
 assert.equal(f.run('this == file("Root")'),false);assert.equal(f.run('this == this'),true);assert.equal(f.run('file(this).isType("ThisFile")'),true);
 }finally{Math.random=oldRandom}
});
test('failed formula evaluation is not replayed within one frame and unrelated formulas still evaluate',()=>{
 const observed=[],f=fixture({bad:'file("Root").unknown',good:'7'},file=>observed.push(file?.path));
 assert.throws(()=>f.run('formula.bad'),/Unknown/);assert.throws(()=>f.run('formula.BAD'),/Circular/);assert.deepEqual(observed,['Root.md']);assert.equal(f.run('formula.good'),7);
});
test('query boundaries rebuild dynamic references and context caches for changed selectors, formulas and saved metadata',()=>{
 const text=stringify({formulas:{left:'file("Root").properties.score',right:'file("Other").properties.score',selected:'FORMULA[choice]',context:'THIS.FORMULA.left'},views:[{type:'table',name:'Main',order:['formula.selected','formula.context']}]}),context=file('Context.md'),rootFile=file('Root.md',{score:7}),other=file('Other.md',{score:11}),row=file('Rows/One.md',{choice:'LEFT'}),run=files=>api.queryBase({text,files,context,view:'Main',search:'',page:0,now:clock});
 let r=run([context,rootFile,other,row]);assert.deepEqual(r.errors,[]);assert.deepEqual(r.rows.find(r=>r.path===row.path).cells.map(c=>c.text),['7','7']);
 r=run([context,{...rootFile,properties:{score:19}},other,{...row,properties:{choice:'RIGHT'}}]);assert.deepEqual(r.errors,[]);assert.deepEqual(r.rows.find(r=>r.path===row.path).cells.map(c=>c.text),['11','19']);
 assert.equal(rootFile.properties.score,7);assert.equal(row.properties.choice,'LEFT');
});
test('static dependencies resolve the native namespace/name casing and guard rename/cycles',()=>{
 const text=stringify({formulas:{lower:'7',derived:'FORMULA.LOWER + 1'},views:[{type:'table',name:'Main',order:['formula.lower']}]}),refs=api.baseFormulaExpressionReferences('FORMULA["LoWeR"]');
 assert.deepEqual(refs,{names:['LoWeR'],dynamic:false});assert.ok(api.baseFormulaReferences(text,'Main','lower').some(r=>r.location.includes('derived')));
 const renamed=api.planBaseFormulaLabelChange(text,'Main',{kind:'rename',name:'lower',destination:'renamed'});assert.match(renamed.source,/FORMULA\.renamed \+ 1/);assert.equal(new api.BaseDocument(renamed.source).formulas.has('renamed'),true);
 const plan=api.planBaseFormulaLabelChange(text,'Main',{kind:'add',name:'higher',expression:'FORMULA.LOWER + 2'});assert.equal(new api.BaseDocument(plan.source).formulas.has('higher'),true);
 assert.throws(()=>api.planBaseFormulaLabelChange(plan.source,'Main',{kind:'edit',name:'lower',expression:'FORMULA.HIGHER'}),/cycle/);
});
test('inference follows differently cased formula references and flags proposed-file dependencies',()=>{
 const context=file('Context.md'),model=new api.BaseDocument(stringify({formulas:{filename:'FILE.name'},filters:'title == FORMULA.FILENAME && origin == THIS.file.path',views:[{type:'table',name:'Main',order:['file.name']}]}));
 const defaults=api.inferBaseNoteDefaults(model,'Main',()=>null,{context,files:[context],now:clock,types:[],newFile:()=>file('Created.md')});
 assert.deepEqual(defaults.warnings,[]);assert.equal(defaults.fileDependent,true);assert.ok(defaults.dependencies.includes('Context.md'));assert.deepEqual(Object.fromEntries(defaults.properties.map(p=>[p.name,p.text])),{title:'Created',origin:'Context.md'});
});
test('summary scope recognizes uppercase VALUES and never turns a namespace into metadata',()=>{
 const f=fixture(),value=f.evaluator.evaluateSummary(api.parseBaseExpression('VALUES.sum()'),[1,2,3]);assert.equal(value,6);assert.throws(()=>f.run('formula.keys()'));assert.equal(api.localBaseValueKind(f.run('formula')),'formulas');
 assert.equal(f.run('FORMULA.isType("Object")'),false);assert.equal(f.run('this.PROPERTIES'),null);assert.equal(f.run('this.THIS'),null);
});

