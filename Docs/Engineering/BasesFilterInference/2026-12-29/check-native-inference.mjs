import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {isDeepStrictEqual} from 'node:util';
import vm from 'node:vm';
import {parseDocument,stringify} from 'yaml';
import {root,definition,retain,extract,provenance} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const output=join(import.meta.dirname,'inference-reference-feature.mjs');await build({stdin:{contents:'export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {BaseDocument} from "./client/bases-model";export {planBaseNote} from "./client/bases-note-creation";export {parseBaseExpression} from "./client/bases-expression";',resolveDir:root},outfile:output,bundle:true,platform:'node',packages:'external',format:'esm',logLevel:'silent'});
const {inferBaseNoteDefaults:infer,BaseDocument,planBaseNote,parseBaseExpression:parse}=await import(pathToFileURL(output).href);
const realm=vm.createContext({});vm.runInContext('String.isString=value=>typeof value==="string";Array.prototype.contains=Array.prototype.includes;globalThis.m=(child,parent)=>{Object.setPrototypeOf(child,parent);child.prototype=Object.create(parent.prototype);Object.defineProperty(child.prototype,"constructor",{value:child,writable:true,configurable:true})};globalThis.kW=class{constructor(data){this.data=data}toString(){return String(this.data)}};globalThis.bW=class{};bW.value=new bW;globalThis.SW=class{constructor(data){this.data=data}length(){return this.data.length}get(i){return this.data[i]}};globalThis.AW=class{constructor(data){this.data=data}keys(){return Object.keys(this.data)}get(key){return this.data[key]}};globalThis.NW=class{constructor(file){this.file=file}};globalThis.BW=class{constructor(data,display){this.data=data;this.display=display}};globalThis.QK=class{constructor(id){this.id=id}};globalThis.GK=class{constructor(value){this.value=value}};globalThis.WK=class{constructor(object,index){this.object=object;this.index=index}};globalThis.UK=class{};globalThis.VK=class{constructor(left,right,operator){this.left=left;this.right=right;this.operator=operator}};globalThis.qK=class{constructor(expr){this.expr=expr}};globalThis.jK=class{constructor(subject,name,args){this.subject=subject;this.name=name;this.args=args}};globalThis.RK=class{};',realm);
for(const name of ['uY','hY','pY','dY','fY','mY'])realm[name]=vm.runInContext('('+await definition(name,'variable')+')',realm);
for(const name of ['tY','NY','RY','BY','FY'])realm[name]=vm.runInContext('('+await definition(name)+')',realm);
await retain('NewMenu.open','caller',extract(2322561));
class DateOperand{constructor(text){this.text=text}toString(){return this.text}}
class LinkOperand{constructor(path,display=''){this.path=path;this.display=display}}
class FileOperand{constructor(file){this.file=file}}
class FormulaOperand{constructor(formulas){this.formulas=formulas}}
const plain=value=>Array.isArray(value)?Array.from(value,plain):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,plain(v)])):value;
const wrap=value=>value===null?realm.bW.value:value instanceof DateOperand?value:value instanceof LinkOperand?new realm.BW(value.path,value.display):value instanceof FileOperand?new realm.NW(value.file):Array.isArray(value)?new realm.SW(value.map(wrap)):typeof value==='object'?new realm.AW(Object.fromEntries(Object.entries(value).map(([k,v])=>[k,wrap(v)]))):new realm.kW(value);
function value(ast,entry,depth=0){
 if(depth>32)throw Error('Synthetic expression adapter depth');const run=node=>value(node,entry,depth+1);
 if(ast.type==='literal')return ast.value;if(ast.type==='list')return ast.items.map(run);
 if(ast.type==='name')return ast.name==='file'?new FileOperand(entry.file):ast.name==='this'?entry.context.properties:ast.name==='note'?entry.note:ast.name==='formula'?new FormulaOperand(entry.formulas):entry.note[ast.name]??null;
 if(ast.type==='member'){const object=run(ast.object),key=run(ast.key);if(object instanceof FormulaOperand)return value(parse(object.formulas[key]),entry,depth+1);if(object instanceof FileOperand){const f=object.file;return key==='folder'?(f.path.includes('/')?f.path.slice(0,f.path.lastIndexOf('/')):''):key==='file'?object:key==='note'?entry.note:f[key]??null}return object?.[key]??null}
 if(ast.type==='unary'){const v=run(ast.operand);if(ast.op==='!')return!v;if(typeof v!=='number')throw Error('Not a number');return ast.op==='-'?-v:+v}
 if(ast.type==='binary'){const a=run(ast.left),b=run(ast.right);if(ast.op==='+'&&(typeof a==='string'||typeof b==='string'))return(a??'')+(b??'');if(a===null||b===null)return null;if(ast.op==='+')return a+b;if(ast.op==='-')return a-b;if(ast.op==='*')return a*b;throw Error('Unsupported synthetic operator')}
 if(ast.type==='call'&&ast.callee.type==='member'&&ast.callee.key.value==='floor'){const number=run(ast.callee.object);if(typeof number!=='number')throw Error('Synthetic primary method error');return Math.floor(number)}
 if(ast.type==='call'&&ast.callee.type==='name'){const args=ast.args.map(run);if(ast.callee.name==='date')return new DateOperand(args[0]);if(ast.callee.name==='list')return Array.isArray(args[0])?args[0]:[args[0]];if(ast.callee.name==='link')return new LinkOperand(args[0],args[1]);throw Error('Unsupported synthetic function')}
 throw Error('Unsupported synthetic expression');
}
function node(ast){let n;if(ast.type==='literal')n=new realm.GK(ast.value);else if(ast.type==='name')n=new realm.QK(ast.name);else if(ast.type==='member')n=new realm.WK(node(ast.object),ast.key.value);else if(ast.type==='binary')n=new realm.VK(node(ast.left),node(ast.right),ast.op);else if(ast.type==='unary')n=new realm.qK(node(ast.operand));else if(ast.type==='call')n=new realm.jK(ast.callee.type==='member'?node(ast.callee.object):null,ast.callee.type==='name'?ast.callee.name:ast.callee.key.value,ast.args.map(node));else n={};n.getValue=entry=>wrap(value(ast,entry));return n}
function group(filters){if(filters==null)return null;if(typeof filters==='string'){const ast=parse(filters);const expression=ast=>ast.type==='binary'&&ast.op==='&&'?new realm.dY([expression(ast.left),expression(ast.right)]):new realm.hY({formula:node(ast)});return expression(ast)}const[key]=Object.keys(filters),Ctor=key==='and'?realm.dY:key==='or'?realm.fY:realm.mY;return new Ctor(filters[key].map(group).filter(Boolean))}
const context={path:'Context.md',name:'Context.md',basename:'Context',extension:'md',properties:{status:'context-value',rich:{list:[1,null,-0,false]}},stat:{ctime:1,mtime:2,size:3},tags:[],links:[]};
const proposed={...context,path:'Rows/Created λ.md',name:'Created λ.md',basename:'Created λ',properties:{}};
const fixtures=[
 {name:'inclusive bounds and view override',filters:'amount >= 3',view:'amount <= 10'},
 ...['startsWith','endsWith','contains','containsAny','containsAll'].map(method=>({name:'positive '+method,filters:'title.'+method+'("PRO")'})),
 {name:'inferred multitext wrapping',filters:'labels.contains("a")',types:{labels:'multitext'}},
 {name:'single list and multiple arguments',filters:'labels.containsAll(["a", "b"]) && other.containsAny("a", "b")'},
 {name:'tag accumulation',filters:'file.hasTag("one") && file.hasTag("two/child")'},
 {name:'presence null',filters:'file.hasProperty("Display name")'},
 {name:'nonempty hint',filters:'!title.isEmpty()'},
 {name:'visible columns',filters:null,order:['file.name','note.empty','legacy.dot','formula.result']},
 {name:'false zero signed zero and empty values',filters:'flag == false && number == 0 && signed == -0 && empty == "" && missing == null'},
 {name:'strict comparisons skipped',filters:'amount > 1 && other < 2'},
 {name:'constant arithmetic and formula',filters:'amount == 2 + 3 && other == formula.total',formulas:{total:'2 + 3'}},
 {name:'saved context and rich values',filters:'status == this.status && details == this.rich'},
 {name:'prospective file properties',filters:'file.inFolder("Rows") && title == file.basename && path == file.path'},
 {name:'primary empty values and fallback prototypes',filters:'empty == note.known && nullable == note.known + 2 && fallback == note.known.floor()',types:{known:'number'}},
 {name:'date and link conversion',filters:'day == date("2026-12-29") && owner == link("Target.md", "Shown")'},
 {name:'negated group supplies no defaults',filters:{not:['amount == 1']}},
 {name:'existing OR guard',filters:{or:['status == "a"','status == "b"']},difference:'Existing required-clause policy does not choose an OR branch; native rule enumeration includes both.'},
 {name:'existing conflicting equality guard',filters:'status == "a" && status == "b"',difference:'Conflicting literal defaults are omitted for explicit review rather than silently retaining the last native value.'},
 {name:'existing case-ambiguity guard',filters:'status == "a" && Status == "b"',difference:'Case-ambiguous property names are omitted for explicit review.'},
 {name:'presence retains explicit value',filters:'enabled == false && file.hasProperty("enabled")',difference:'Presence placeholders do not erase an already inferred exact false/zero/text value.'},
 {name:'existing reversed equality extension',filters:'0 == amount',difference:'The already delivered reversed-equality extension is retained; the original classifier only accepts a left-hand property.'},
];
const cases=[];
for(const fixture of fixtures){const types=fixture.types??{},formulas=fixture.formulas??{},prototype=Object.fromEntries(Object.entries(types).map(([name,type])=>[name,type==='number'?0:type==='checkbox'?true:type==='multitext'?['']:'']));
 const app={metadataTypeManager:{getTypeInfo:name=>({inferred:{type:types[name]??'text'}})},metadataCache:{getFirstLinkpathDest:path=>path==='Target.md'?{path}:null,fileToLinktext:file=>file.path.replace(/\.md$/,'')}};
 realm.DY=class{evaluateFormula(node){return node.getValue({file:context,context:{...context,properties:prototype},note:prototype,formulas})}};
 const query={filters:group(fixture.filters),formulas},order=fixture.order??['file.name'],view={filters:group(fixture.view),getOrder:()=>order};
 const native={folder:realm.FY(app,query,view).folder,properties:plain(realm.FY(app,query,view,{file:proposed,context,note:{},formulas}).frontmatter)};
 const model=new BaseDocument(stringify({filters:fixture.filters,formulas,views:[{type:'table',name:'Table',filters:fixture.view,order}]})),assigned=name=>types[name]??null;
 const defaults=infer(model,'Table',assigned,{context,files:[context],now:1,types:Object.entries(types).map(([name,type])=>({name,type})),newFile:()=>proposed,linkText:link=>({text:'[[Target'+(link.display!=='Target'?'|'+link.display:'')+']]',path:'Target.md'})});
 const plan=planBaseNote({properties:defaults.properties,body:'',lineEnding:'\n'},assigned,defaults.seed),properties=plan.content?parseDocument(plan.content.slice(4,plan.content.lastIndexOf('---'))).toJS():{};
 const matched=isDeepStrictEqual(native.properties,properties)&&native.folder===(defaults.folder??'');
 if(fixture.difference)assert.equal(matched,false,fixture.name+' guard must remain visible');else assert.equal(matched,true,fixture.name+': '+JSON.stringify({native,properties,folder:defaults.folder,warnings:defaults.warnings}));
 cases.push({name:fixture.name,filters:fixture.filters,view:fixture.view??null,native,slopsidian:{properties,folder:defaults.folder,warnings:defaults.warnings},disposition:fixture.difference?'intentional guard/extension':'matched',difference:fixture.difference??null});
}
const report={status:'passed',sourceFingerprint:(await coreVerificationInputs(root)).sourceFingerprint,kind:'Unmodified original FY/NY/RY/BY/tY inference/classification/conversion and original filter grouping/negation enumeration, with synthetic expression AST/value/entry/metadata/Vault adapters. RHS evaluation is supplied by the labelled synthetic adapter, not the original parser or full evaluator. This is not whole-application, native storage or OS UI evidence.',reference:provenance(),callerFlow:'Original New-menu control flow infers placement before creation, then supplies a new-file entry to FY for properties. Slopsidian previews a prospective empty file before its create-only write; captured preview time is explicit.',matchedCases:cases.filter(c=>c.disposition==='matched').length,intentionalDifferences:cases.filter(c=>c.difference).length,cases};
await writeFile(join(import.meta.dirname,process.argv[2]??'native-inference.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,matched:report.matchedCases,intentionalDifferences:report.intentionalDifferences}));
