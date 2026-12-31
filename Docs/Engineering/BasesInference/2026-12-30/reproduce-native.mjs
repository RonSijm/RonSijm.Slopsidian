import assert from 'node:assert/strict';
import {writeFile,access,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {build} from 'esbuild';
import {stringify,parseDocument} from 'yaml';
import {root} from './native-ports.mjs';
import {originalInference,originalTarget,originalReference,clock} from './native-ports.mjs';
const {coreVerificationInputs}=await import(pathToFileURL(join(root,'tools/core-verification-inputs.mjs')).href);
const label=process.argv[2];assert.match(label??'',/^[a-z0-9-]+$/);
const directory=process.env.SLOPSIDIAN_REPRODUCTION_OUTPUT??join(root,'.runtime','bases-scalar-native-'+label);await mkdir(directory);const output=join(directory,'feature.mjs'),reportPath=join(directory,'report.json');
try{await access(reportPath);assert.fail('Refusing to overwrite retained report '+reportPath)}catch(error){if(error.code!=='ENOENT')throw error;}
await build({stdin:{contents:'export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {BaseDocument} from "./client/bases-model";export {planBaseNote} from "./client/bases-note-creation";',resolveDir:root},outfile:output,bundle:true,platform:'node',packages:'external',format:'esm',logLevel:'silent'});
const {inferBaseNoteDefaults:infer,BaseDocument,planBaseNote}=await import(pathToFileURL(output).href);
const file=(path,properties={})=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/i,''),extension:path.split('.').at(-1),properties,tags:[],links:[],stat:{ctime:clock,mtime:clock,size:0}});
const context=file('Context.md',{span:'1d',fraction:'3h',amount:3,rich:{array:[1,null,-0,false],kind:'base-duration',days:1},data:['24h','0d','-2d']});
const proposed=file('Rows/Created λ.md');
const fixtures=[];
for(const name of ['span','note.span','note["span"]','note[1]','note[1.5]','note[true]','note[false]','note[null]','other.key','other["key"]','other[1]','note["a" + "b"]','note.key.deep','list(span)','list(note[1])','list(note[false])','list(list(span))','file','formula.x'])fixtures.push({family:'target classifier',name,filters:name+' == "default"'});
for(const expression of ['duration("0d")','duration("1d")','duration("24h")','duration("-2d")','duration("3h")','duration("90m")','duration("1M")','duration("1y")','duration("PT1.9S")','duration("junkP1Y2M3W4DT5H6M7Ssuffix")','duration("invalid")','duration(null)','duration("1d") + duration("24h")','duration("1d") - duration("24h")','duration("1d") / 2','date("2026-12-30") - date("2026-12-29")','duration(this.span)','duration(this.fraction)','if(true,duration("1d"),null)','[duration("1d"),[null,duration("2d")],-0,false]','["1d","2d"].map(duration(value))','this.data.map(duration(value))'])fixtures.push({family:'duration conversion',name:expression,filters:'span == '+expression});
for(const method of ['startsWith','endsWith','contains','containsAny','containsAll'])for(const types of [{},{label:'multitext'},{label:'number'}])fixtures.push({family:'typed duration suggestions',name:method+' '+JSON.stringify(types),filters:'label.'+method+'(duration("1d"))',types});
fixtures.push(
 {family:'duration conversion',name:'multiple arguments',filters:'span.containsAny(duration("1d"),duration("2d"))'},
 {family:'duration conversion',name:'formula and nested formula',filters:'span == formula.outer',formulas:{inner:'duration(this.span)',outer:'[formula.inner, duration("2d")]'}},
 {family:'duration conversion',name:'duration folder suggestion',filters:'file.inFolder(duration("1d")) && label == file.basename'},
 {family:'duration conversion',name:'duration equality folder',filters:'file.folder == duration("1d")'},
 {family:'duration conversion',name:'duration property name',filters:'file.hasProperty(duration("1d"))'},
 {family:'duration conversion',name:'duration tag text',filters:'file.hasTag(duration("1d"))'},
 {family:'retained scalar/context semantics',name:'raw internal-looking map',filters:'data == this.rich'},
 {family:'retained scalar/context semantics',name:'date/native text distinctions',filters:'day == date("2026-12-30") && midnight == date("2026-12-30T00:00:00") && present == now()'},
 {family:'retained scalar/context semantics',name:'literal presence visible',filters:'enabled == false && amount == 0 && missing == null',order:['file.name','note.blank']},
 {family:'retained scalar/context semantics',name:'prospective file',filters:'name == file.basename && path == file.path && folder == file.folder'},
 {family:'retained scalar/context semantics',name:'mandatory active-view',filters:'amount >= 3',viewFilters:'amount <= 10'},
 {family:'retained scalar/context semantics',name:'type prototype is fallback only',filters:'missing == note.count && nullable == note.count.floor()',types:{count:'number'}},
 {family:'retained scalar/context semantics',name:'formula namespace does not create notes',filters:'formula[1] == "x" && formula[false] == "y"'},
 {family:'explicit safeguards/extensions',name:'OR suggestions remain manual',filters:{or:['status == "a"','status == "b"']},difference:'Only required clauses supply suggestions; native enumerates OR clauses.'},
 {family:'explicit safeguards/extensions',name:'conflicting equalities remain manual',filters:'status == "a" && status == "b"',difference:'Conflicting equality suggestions are omitted rather than last-write-wins.'},
 {family:'explicit safeguards/extensions',name:'case ambiguity remains manual',filters:'status == "a" && Status == "b"',difference:'Case-ambiguous names are omitted for explicit review.'},
 {family:'explicit safeguards/extensions',name:'presence retains exact value',filters:'enabled == false && file.hasProperty("enabled")',difference:'Presence placeholders do not erase already suggested exact values.'},
 {family:'explicit safeguards/extensions',name:'reversed equality remains supported',filters:'0 == amount',difference:'Delivered reversed equality extension is retained.'},
);
const cases=[];
for(const f of fixtures){const types=f.types??{},assigned=name=>types[name.toLowerCase()]??null,model=new BaseDocument(stringify({filters:f.filters,formulas:f.formulas??{},views:[{type:'table',name:'Table',filters:f.viewFilters,order:f.order??['file.name']}]}));
 let native,nativeError=null;try{native=originalInference({...f,context,proposed})}catch(error){nativeError=String(error);}
 const defaults=infer(model,'Table',assigned,{context,files:[context],now:clock,types:Object.entries(types).map(([name,type])=>({name,type})),newFile:()=>proposed}),plan=planBaseNote({properties:defaults.properties,body:'',lineEnding:'\n'},assigned,defaults.seed);
 const properties=plan.content?parseDocument(plan.content.slice(4,plan.content.lastIndexOf('---'))).toJS():{},actual={folder:defaults.folder??'',properties};
 const matched=!nativeError&&isDeepStrictEqual(native,actual);if(f.difference)assert.equal(matched,false,f.name+' retained explicit safeguard/extension');
 cases.push({...f,native:native??null,nativeError,slopsidian:actual,warnings:defaults.warnings,dependencies:defaults.dependencies??[],matched,disposition:f.difference?'explicit safeguard/extension':matched?'matched':'unexpected difference'});
}
const grouped={};for(const c of cases){const g=grouped[c.family]??={total:0,matched:0,unexpected:0,classified:0};g.total++;g[c.difference?'classified':c.matched?'matched':'unexpected']++;}
const mismatches=cases.filter(c=>!c.difference&&!c.matched),driverErrors=cases.filter(c=>c.nativeError?.includes('ReferenceError'));
const report={status:mismatches.length||driverErrors.length?'failed':'passed',label,source:await coreVerificationInputs(root),reference:originalReference(),limits:'This executes original selected parser/evaluator/inference components through declared synthetic file/type/catalog/metadata identifier frames. It does not execute original full app, UI, native storage or arbitrary metadata auto-detection.',targetClassifications:fixtures.filter(f=>f.family==='target classifier').map(f=>({source:f.name,...originalTarget(f.name)})),cases,grouped,total:cases.length,matched:cases.filter(c=>!c.difference&&c.matched).length,intentional:cases.filter(c=>c.difference).length,unexpected:mismatches.length,driverErrors};
await writeFile(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,total:report.total,matched:report.matched,intentional:report.intentional,unexpected:report.unexpected,driverErrors,grouped,mismatches:mismatches.map(c=>({name:c.name,native:c.native,nativeError:c.nativeError,actual:c.slopsidian}))},null,2));if(report.status!=='passed')process.exitCode=1;
