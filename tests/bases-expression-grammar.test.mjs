import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';

const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});
const directory=await mkdtemp(join(root,'.runtime','bases-grammar-tests-')),output=join(directory,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-expression";export {BaseDocument,queryBase} from "./client/bases-model";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {planBaseNote} from "./client/bases-note-creation";export {baseFormulaExpressionReferences,planBaseFormulaLabelChange} from "./client/bases-formulas-labels";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const {BaseEvaluator,parseBaseExpression:parse,baseEqual,baseValueString,baseDisplay,baseDateText,baseDateIncludesTime,isBaseDate,isBaseLink,localBaseValueKind,BaseDocument,queryBase,inferBaseNoteDefaults:infer,planBaseNote,baseFormulaExpressionReferences:references,planBaseFormulaLabelChange:planFormula}=await import(pathToFileURL(output).href);
after(async()=>{assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/bases-grammar-tests-[^/]+$/);await rm(directory,{recursive:true});});
const now=Date.parse('2026-12-29T12:00:00Z');
const file=(path,properties={},types={})=>{const name=path.split('/').at(-1),at=name.lastIndexOf('.');return{path,name,basename:at<0?name:name.slice(0,at),extension:at<0?'':name.slice(at+1),properties,types,tags:[],links:[],stat:{ctime:1,mtime:2,size:3}};};
function evaluation(properties={},current=file('Rows/Current.md',properties),budget={remaining:100000}){const evaluator=new BaseEvaluator(current,current,new Map(),new Map([[current.path,current]]),budget,now);return{evaluator,run:text=>evaluator.evaluate(parse(text))};}
const source=(filters=null,formulas={},view={})=>stringify({filters,formulas,views:[{type:'table',name:'Main',order:['file.name'],...view}]});

test('Native literal forms retain decimal tails, empty expressions and the supported string escapes',()=>{
 const {run}=evaluation();for(const[text,value]of [['',null],[' \n ',null],['1.',1],['.5',0.5],['00.1',0.1],[String.raw`"a\/b"`,'a/b'],[String.raw`'a\'b'`,"a'b"],[String.raw`'a\"b'`,'a"b'],[String.raw`"a\u0041"`,'aA']])assert.equal(run(text),value,text);
 for(const text of ['+2','1e2','1E2','1.25e-2','0x10','1_000','1.abs()',String.raw`"a\'b"`,'"a\nb"',"'a\nb'",'[1,]','min(1,)'])assert.throws(()=>run(text),undefined,text);
});
test('Native Unicode identifier boundaries include symbols and continuation spaces while rejecting unpaired surrogates',()=>{
 const names=['π','你好','😀','a😀','\u0301x','a\u2000b','\u200bkey',String.fromCodePoint(0x10ffff)],properties=Object.fromEntries(names.map((name,i)=>[name,i+1])),{run}=evaluation(properties);
 for(const[name,value]of Object.entries(properties))assert.equal(run(name),value,name);
 for(const name of ['\ud800','\udfff','\u0085x'])assert.throws(()=>parse(name));
 assert.equal(run('\u3000π'),1);assert.equal(run('note["a\u2000b"]'),6);
});
test('Computed and parenthesized call targets stay unavailable while grouped receivers retain named methods',()=>{
 const {run}=evaluation({text:'ABC',items:[1]});for(const text of ['(min)(1,2)','((min))(1,2)','(text.lower)()','text["lower"]()','(items.map)(value)','items[0]()'])assert.throws(()=>run(text),undefined,text);
 assert.equal(run('(text).lower()'),'abc');assert.deepEqual(run('(items).map(value + 1)'),[2]);assert.equal(run('1..abs()'),1);
});
test('Lists use numeric negative indices and strings use native character indexing',()=>{
 const {run}=evaluation({items:['a','b','c'],text:'ABC'});for(const[text,value]of [['items[-1]','c'],['items[-3]','a'],['items[-4]',null],['items[1.5]',null],['text[1]','B'],['text[1.5]','B'],['text[-1]',''],['text[99]',''],['items[null]',null],['text[null]',null]])assert.equal(run(text),value,text);
 for(const text of ['items["0"]','items["length"]','text["length"]','items[false]'])assert.throws(()=>run(text),/index/,text);
 assert.equal(run('items.LENGTH'),3);assert.equal(run('text.length'),3);
});
test('Maps require string computed keys and missing built-in properties are explicit errors',()=>{
 const {run}=evaluation({data:{Value:3}});assert.equal(run('data["value"]'),3);assert.equal(run('data.missing'),null);assert.equal(run('data[null]'),null);assert.throws(()=>run('data[0]'),/string/);
 for(const text of ['file.unknown','(1).length','true.length','[].unknown','"x".unknown','date("2026-12-29").unknown'])assert.throws(()=>run(text),/Unknown/,text);
});
test('Null receivers and typed Null arguments short circuit before unused expressions or later arity checks',()=>{
 const {run}=evaluation();for(const text of ['null[missingMethod()]','null.lower(1 / 0)','null.unsupported(1 / 0)','max(null, missingMethod())','"x".slice(null, missingMethod())','"x".replace(null)','"x".replace(null, 1 / 0)','number(null)','list(null)'])assert.equal(run(text),null,text);
 assert.equal(run('null.toString()'),'null');assert.equal(run('null.isType("Null")'),true);assert.equal(run('null.isType(null)'),null);assert.throws(()=>run('null.toString(1 / 0)'),/finite/);
});
test('Typed calls enforce required, optional and variadic parameters without coercing argument types',()=>{
 const {run}=evaluation();assert.equal(run('min()'),null);assert.equal(run('max()'),null);assert.equal(run('min(3,1,2)'),1);assert.equal(run('(1.5).round(null)'),2);assert.equal(run('(1.5).toFixed(null)'),null);
 for(const text of ['now(1)','today(null)','list()','list(1,2)','"x".join(",")','[1].join()','[1].join(2)','(1).toFixed()','"x".slice("1")','min([1,2])','true.isEmpty()'])assert.throws(()=>run(text),undefined,text);
 assert.equal(run('"xyz".containsAny()'),false);assert.equal(run('"xyz".containsAll()'),true);assert.equal(run('[1].containsAny()'),false);assert.equal(run('[1].containsAll()'),true);
});
test('Ordinary registered calls resolve case insensitively and unregistered functions stay unavailable',()=>{
 const {run}=evaluation();assert.equal(run('MIN(3,1)'),1);assert.equal(run('NuMbEr("12tail")'),12);assert.equal(run('"ABC".LoWeR()'),'abc');assert.equal(run('[1].CONTAINS("1")'),true);assert.equal(run('"one TWO".TITLE()'),'One Two');assert.throws(()=>run('"abc".upper()'),/Unsupported/);
});
test('Lowercase lazy forms and ordinary registry spellings retain their different native evaluation rules',()=>{
 const {run}=evaluation({items:[1,2],value:9});assert.equal(run('if(false, missingMethod(), 3)'),3);assert.equal(run('false.if(missingMethod(), 3)'),3);assert.throws(()=>run('IF(false, missingMethod(), 3)'),/Unsupported/);assert.throws(()=>run('IF([],1,2)'));
 assert.deepEqual(run('items.MAP(value + 1)'),[1,2]);assert.deepEqual(run('items.map(value + 1)'),[2,3]);assert.deepEqual(run('items.REDUCE(null,null)'),[1,2]);assert.deepEqual(run('items.FILTER(true)'),[1,2]);assert.deepEqual(run('items.filter(null)'),[]);assert.equal(run('items.FILTER(null)'),null);assert.deepEqual(run('[].map(missingMethod())'),[]);assert.throws(()=>run('[].MAP(missingMethod())'));
});
test('Map iteration binds key/value and retains outer list, index and accumulator scopes',()=>{
 const data={a:1,B:2,c:0},{run}=evaluation({data,items:[3,1],index:90,acc:40,key:'outer'}),before=structuredClone(data);
 assert.deepEqual(run('data.map(key + ":" + value)'),['a:1','B:2','c:0']);assert.deepEqual(run('data.filter(value > 0)'),{a:1,B:2});assert.deepEqual(run('data.map(index + value)'),[91,92,90]);assert.deepEqual(run('data.map(acc + value)'),[41,42,40]);assert.deepEqual(run('items.map(value + acc)'),[43,41]);assert.deepEqual(run('data.map(items.map(key + ":" + value))'),[['a:3','a:1'],['B:3','B:1'],['c:3','c:1']]);assert.deepEqual(data,before);
});
test('Non-lazy map registry spellings retain the original value or value-list result',()=>{
 const {run}=evaluation({data:{a:1,b:0},value:9});assert.deepEqual(run('data.MAP(value)'),[1,0]);assert.deepEqual(run('data.FILTER(false)'),{a:1,b:0});assert.deepEqual(run('data.filter(false)'),{});assert.equal(run('data.FILTER(null)'),null);
});
test('Nested iteration restores every lexical binding after failure',()=>{
 const {run}=evaluation({items:[1],data:{a:2},key:'outside',index:90,value:50,acc:40});assert.throws(()=>run('items.map(data.map(value / 0))'),/finite/);for(const[text,value]of [['key','outside'],['index',90],['value',50],['acc',40]])assert.equal(run(text),value);assert.deepEqual(run('items.map(value + index)'),[1]);
});
test('Derived metadata maps with internal-looking keys remain ordinary source data',()=>{
 const data={kind:'base-date',milliseconds:123},{run}=evaluation({data}),result=run('data.filter(value)');assert.deepEqual(result,data);assert.equal(isBaseDate(result),false);assert.equal(isBaseLink(result),false);assert.equal(localBaseValueKind(result),null);assert.equal(run('data.filter(value).milliseconds'),123);
 const special=JSON.parse('{"__proto__":"kept","value":1}'),filtered=evaluation({special}).run('special.filter(value)');assert.equal(Object.hasOwn(filtered,'__proto__'),true);assert.equal(filtered.__proto__,'kept');assert.equal(Object.getPrototypeOf(filtered),Object.prototype);
});
test('Collection concatenation and recursive flattening preserve input objects and duplicate arrays',()=>{
 const shared=[2,[3]],items=[1,shared,shared],before=structuredClone(items),{run}=evaluation({items});assert.deepEqual(run('[1,2] + [3,4]'),[1,2,3,4]);assert.deepEqual(run('items.flat()'),[1,2,3,2,3]);assert.deepEqual(items,before);assert.equal(items[1],shared);assert.equal(items[2],shared);
});
test('Flattening, concatenation and object iteration retain size, cycle, depth and query-work limits',()=>{
 const cyclic=[];cyclic.push(cyclic);assert.throws(()=>evaluation({cyclic}).run('cyclic.flat()'),/cycle|depth/);assert.equal(cyclic[0],cyclic);
 assert.throws(()=>evaluation({a:Array(600).fill(1),b:Array(600).fill(2)}).run('a + b'),/1,024/);assert.throws(()=>evaluation({data:{a:1,b:2}},undefined,{remaining:2}).run('data.map(value)'),/budget/);
 let nested=1;for(let i=0;i<100;i++)nested=[nested];assert.throws(()=>evaluation({nested}).run('nested.flat()'),/depth/);
});
test('String title, reversal, repetition and limited splitting use the native rules',()=>{
 const {run}=evaluation();assert.equal(run('"ß η γεια".title()'),'SS Η Γεια');assert.equal(run('"a  B".title()'),'A  B');assert.equal(run('"ab".reverse()'),'ba');assert.equal(run('"ab".repeat(2.5)'),'abab');assert.equal(run('"ab".repeat(-0.5)'),'');assert.throws(()=>run('"ab".repeat(-1)'));
 assert.deepEqual(run('"a b c".split(" ",2)'),['a','b']);assert.deepEqual(run('"a b c".split(" ",null)'),['a','b','c']);assert.equal(run('"a a".replace("a","b")'),'b b');
 assert.throws(()=>evaluation({text:'x'.repeat(32768)}).run('text.repeat(3)'),/65,536/);assert.throws(()=>evaluation({text:'x'.repeat(1025)}).run('text.split("")'),/1,024/);
});
test('Native numeric rounding and fixed precision remain separate from decimal parsing',()=>{
 const {run}=evaluation();assert.equal(run('(-1.5).round()'),-1);assert.equal(run('(2.675).round(2)'),2.68);assert.equal(run('(2.675).round(-1)'),3);assert.equal(run('(2.675).toFixed(2)'),'2.67');assert.equal(run('(2.675).toFixed(1.5)'),'2.7');assert.equal(run('number("12.5 tail")'),12.5);assert.equal(run('number("1,000")'),1);assert.equal(run('number("1e2")'),100);assert.throws(()=>run('number("bad")'));assert.throws(()=>run('(2).round(309)'),/finite/);
});
test('List sorting keeps native case-equivalent stability and numeric text ordering',()=>{
 const {run}=evaluation();assert.deepEqual(run('["B","a","A","b"].sort()'),['a','A','B','b']);assert.deepEqual(run('["10","2","1"].sort()'),['1','2','10']);assert.deepEqual(run('[null,"z",false,"a",1].sort()'),[1,'a',false,null,'z']);
});
test('Date casts preserve typed dates, invalid dates return Null and relative dates retain Date behavior',()=>{
 const {run}=evaluation(),day=run('date("2026-12-29")'),time=run('date("2026-12-29T00:00:00Z")'),relative=run('date("2026-12-29T00:00:00Z").relative()');assert.equal(run('date("bad")'),null);assert.equal(run('date(null)'),null);assert.equal(baseDateIncludesTime(day),false);assert.equal(baseDateIncludesTime(time),true);assert.equal(isBaseDate(relative),true);assert.equal(baseDateIncludesTime(relative),true);assert.equal(baseEqual(relative,time),true);assert.equal(baseValueString(relative),'12 hours ago');assert.equal(baseDisplay(relative),'12 hours ago');assert.equal(run('date("2026-12-29T00:00:00Z").relative().isType("Date")'),true);assert.equal(run('date("2026-12-29T00:00:00Z").relative().format("YYYY")'),'2026');assert.equal(baseDateText(run('date(date("2026-12-29"))')),'2026-12-29');
});
test('Markdown short names, full names, other extensions and root folders follow original file access',()=>{
 for(const[path,name,fullname,folder]of [['Rows/Note.md','Note','Note.md','Rows'],['Note.md','Note','Note.md','/'],['Book.pdf','Book.pdf','Book.pdf','/'],['Diagram.canvas','Diagram.canvas','Diagram.canvas','/'],['Note.MD','Note.MD','Note.MD','/']]){const {run}=evaluation({},file(path));assert.equal(run('file.name'),name);assert.equal(run('file.NAME'),name);assert.equal(run('file.fullname'),fullname);assert.equal(run('file["fullname"]'),fullname);assert.equal(run('file.folder'),folder);}
});
test('The fullname column keeps a live file link independently of the shorter name label',()=>{
 const current=file('Rows/Note.md'),text=source(null,{}, {order:['file.name','file.fullname','file.path']}),result=queryBase({text,files:[current],context:current,view:'Main',search:'',page:0,now});assert.deepEqual(result.errors,[]);assert.deepEqual(result.rows[0].cells.map(c=>c.text),['Note','Note.md','Rows/Note.md']);assert.ok(result.rows[0].cells.every(c=>c.link===current.path));
});
test('The same native arithmetic and call rules apply to custom summaries without leaking scope',()=>{
 const {evaluator,run}=evaluation({values:'outside'}),before=[null,2];assert.equal(evaluator.evaluateSummary(parse('values.map(if(value == null, null + "x", value)).join(",")'),before),'x,2');assert.equal(run('values'),'outside');assert.deepEqual(before,[null,2]);
});
test('Inferred defaults retain native collection results and saved-context dependencies',()=>{
 const current=file('Context.md',{items:[3,7],data:{a:1,b:0}}),text=source('last == this.items[-1] && combined == (this.items + [9]) && mapped == this.data.map(key + ":" + value).join(",") && rounded == (2.675).round(2)'),model=new BaseDocument(text),defaults=infer(model,'Main',()=>null,{context:current,files:[current],now,types:[]}),plan=planBaseNote({properties:defaults.properties,body:'',lineEnding:'\r\n'},()=>null,defaults.seed),decoded=parseDocument(plan.content.slice(5,plan.content.lastIndexOf('---'))).toJS();assert.deepEqual(decoded,{last:7,combined:[3,7,9],mapped:'a:1,b:0',rounded:2.68});assert.deepEqual(defaults.dependencies,['Context.md']);assert.equal(model.source,text);assert.deepEqual(current.properties,{items:[3,7],data:{a:1,b:0}});
});
test('A root-folder filter and native short/full filenames supply prospective reviewed defaults',()=>{
 const current=file('Context.md'),model=new BaseDocument(source('file.folder == "/" && title == file.name && full == file.fullname')),defaults=infer(model,'Main',()=>null,{context:current,files:[current],now,types:[],newFile:()=>file('Ready.md')}),plan=planBaseNote({properties:defaults.properties,body:'',lineEnding:'\n'},()=>null,defaults.seed),decoded=parseDocument(plan.content.slice(4,plan.content.lastIndexOf('---'))).toJS();assert.equal(defaults.folder,'/');assert.equal(defaults.fileDependent,true);assert.deepEqual(decoded,{title:'Ready',full:'Ready.md'});
});
test('Static Unicode/bracket formula references remain visible and reviewed renames keep their source guard',()=>{
 assert.deepEqual(references('formula.😀 + formula["next"] + data.map(value + formula.last)'),{names:['😀','next','last'],dynamic:false});const text=source(null,{'😀':'1',next:'formula.😀 + 1'}),renamed=planFormula(text,'Main',{kind:'rename',name:'😀',destination:'changed'});assert.equal(new BaseDocument(renamed.source).formulas.has('changed'),true);assert.ok(renamed.source.includes('formula.changed + 1'));assert.throws(()=>planFormula(text,'Main',{kind:'add',name:'Empty',expression:'  '}),/expression/);
});
test('A 1,500-row saved query uses the new forms consistently through filtering, sorting and pagination',()=>{
 const files=Array.from({length:1500},(_,i)=>file('Rows/Note'+String(i).padStart(4,'0')+'.md',{items:[1,2,-i],data:{take:i,skip:0}})),original=JSON.stringify(files),text=source('items[-1] < 0 && data.filter(value > 0).keys().length == 1',{last:'items[-1]'},{order:['file.name','formula.last','file.fullname'],sort:[{property:'formula.last',direction:'ASC'}]}),result=queryBase({text,files,context:files[0],view:'Main',search:'',page:14,now});assert.deepEqual(result.errors,[]);assert.equal(result.matched,1499);assert.equal(result.rows.length,99);assert.equal(result.rows[0].path,'Rows/Note0099.md');assert.equal(result.rows[0].cells[0].text,'Note0099');assert.equal(result.rows[0].cells[2].text,'Note0099.md');assert.equal(JSON.stringify(files),original);
});
test('Random remains a typed zero-argument call and cannot bypass ordinary argument validation',()=>{
 const {run}=evaluation();for(let i=0;i<16;i++){const value=run('random()');assert.equal(typeof value,'number');assert.ok(value>=0&&value<1);}assert.throws(()=>run('random(null)'));
});
test('New syntax cannot reach constructors, prototypes, globals or arbitrary JavaScript call targets',()=>{
 const {run}=evaluation({data:{safe:1}});for(const text of ['data.constructor','data["__proto__"]','data["CONSTRUCTOR"]','globalThis','[].constructor','require("node:fs")','new Function("return 1")()','(() => 1)()','data["toString"]()'])assert.throws(()=>run(text),undefined,text);assert.throws(()=>run('9'.repeat(17)),/safely/);assert.throws(()=>run('('.repeat(60)+'1'+')'.repeat(60)),/nesting/);
});
