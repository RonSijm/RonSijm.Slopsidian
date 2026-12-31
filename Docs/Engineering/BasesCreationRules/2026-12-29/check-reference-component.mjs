import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import {build} from 'esbuild';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'../..'),source=await readFile(join(import.meta.dirname,'reference/app.js'),'utf8'),sha=value=>createHash('sha256').update(value).digest('hex');
const artifact=await readFile(join(root,'.runtime/obsidian-1.12.7/app/resources/obsidian.asar'));assert.equal(sha(artifact),'2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712');const inventory=JSON.parse(await readFile(join(import.meta.dirname,'reference/inventory.json'),'utf8')),member=inventory.entries.find(e=>e.path==='app.js'),start=8+artifact.readUInt32LE(4)+Number(member.offset);assert.deepEqual(Buffer.from(source),artifact.subarray(start,start+member.size));
function extract(at){assert.ok(at>=0);let end=source.indexOf('}',at);while(end>=0&&end-at<100000){const text=source.slice(at,end+1);try{new vm.Script('('+text+')');return{at,end:end+1,source:text,sha256:sha(text)}}catch{}end=source.indexOf('}',end+1)}throw Error('No complete reference function at '+at)}
const globalFunction=(name,arity)=>{const matches=[...source.matchAll(new RegExp('function '+name+'\\(([^)]*)\\)','g'))].filter(m=>m[1].split(',').length===arity);assert.equal(matches.length,1,name);return extract(matches[0].index)};
const helpers=Object.fromEntries([['y',4],['b',2],['cu',1],['uu',1],['tu',1],['ou',1],['nu',1]].map(([name,arity])=>[name,globalFunction(name,arity)]));
const regexAt=source.lastIndexOf('eu=',helpers.tu.at),regex=source.slice(regexAt,source.indexOf(';',regexAt));assert.equal(regex,'eu=/\\u00A0|\\u202F/g');
const marker=source.lastIndexOf('t.prototype.open=',2322650),open=extract(source.indexOf('function(',marker));assert.ok(open.source.includes('newItemTemplate'));assert.ok(open.source.includes('metadataCache.getFileCache'));
const output=join(import.meta.dirname,'reference/settings-feature.mjs');await build({stdin:{contents:'export {baseCreationFolder} from "./client/bases-creation-settings";',resolveDir:root},outfile:output,bundle:true,platform:'node',packages:'external',format:'esm',logLevel:'silent'});const {baseCreationFolder}=await import(pathToFileURL(output).href);
const cases=[];
for(const fixture of [
 {name:'explicit folder beats template and inference',folder:'Chosen',template:'Templates/Seed.md',present:true,inferred:'Rows'},
 {name:'explicit root beats template and inference',folder:'/',template:'Templates/Seed.md',present:true,inferred:'Rows'},
 {name:'template parent beats inference',folder:'',template:'Templates/Seed.md',present:true,inferred:'Rows'},
 {name:'root template falls through to inference',folder:'',template:'Seed.md',present:true,inferred:'Rows'},
 {name:'root template falls through to normal preference',folder:'',template:'Seed.md',present:true,inferred:''},
 {name:'missing template falls back to filter properties',folder:'',template:'Templates/Missing.md',present:false,inferred:'Rows'},
 {name:'configured folder and missing template',folder:'Chosen',template:'Templates/Missing.md',present:false,inferred:'Rows'},
 {name:'inferred folder without a template',folder:'',template:'',present:false,inferred:'Rows'},
 {name:'empty inferred folder uses normal preference',folder:'',template:'',present:false,inferred:''},
]){
 const records={creates:[],inference:[],properties:null,parents:[]},templateProperties={status:'from-template',nested:{keep:true},tags:['alpha','β']},inferredProperties={status:'from-filter',enabled:false};
 const app={vault:{getFileByPath(path){return fixture.present&&path===fixture.template?{path,parent:{path:path.includes('/')?path.slice(0,path.lastIndexOf('/')):''}}:null},getAvailablePath:(path,extension)=>path+'.'+extension,async create(path,body){records.creates.push({path,body});return{path}}},metadataCache:{getFileCache(){return{frontmatter:templateProperties}}},fileManager:{getNewFileParent(path){records.parents.push(path);return{path:'General'}},async processFrontMatter(file,callback){const properties={};callback(properties);records.properties=properties}},workspace:{getActiveViewOfType(){return null},getLeaf(){return{openFile(){}}}}};
 const context=vm.createContext({app,FY(_app,_query,_view,entry){records.inference.push(Boolean(entry));return{folder:fixture.inferred,frontmatter:inferredProperties}},DY:class{},oY:class{constructor(ctx,file){this.ctx=ctx;this.file=file}},Yl:{isPhone:false},qX:{labelUntitledFile:()=> 'Untitled'},HX:class{},lJ:class{},S$:{async create(){return{setIsFocused(){},hoverEl:{addClass(){}},register(){},embed:null}}},Promise,console});
 vm.runInContext('globalThis.'+regex,context);
 for(const[name,entry]of Object.entries(helpers))vm.runInContext('globalThis.'+name+'=('+entry.source+')',context);
 vm.runInContext('globalThis.open=('+open.source+')',context);
 const owner={app,containerEl:{},query:{newItemFolder:fixture.folder,newItemTemplate:fixture.template},viewConfig:{},queryController:{ctx:{},getCurrentFile:()=>({path:'Bases/Catalog.base'})},buttonEl:{addClass(){}},addChild(){},close(){}};
 await context.open.call(owner,'Created');assert.equal(records.creates.length,1);assert.equal(records.creates[0].body,'');assert.deepEqual(records.properties,fixture.present?templateProperties:inferredProperties);
 const picked=baseCreationFolder({folder:fixture.folder,template:fixture.template},fixture.present?fixture.template:null,fixture.inferred||null),expected=(picked===null?'General/':picked?picked+'/':'')+'Created.md';assert.equal(records.creates[0].path,expected,fixture.name);
 cases.push({fixture,native:records,slopsidianFolder:picked,expectedPath:expected,matched:true});
}
const record={status:'passed',version:JSON.parse(await readFile(join(import.meta.dirname,'reference/package.json'),'utf8')).version,artifactSha256:JSON.parse(await readFile(join(import.meta.dirname,'reference/inventory.json'),'utf8')).sha256,appJsSha256:sha(source),kind:'Unmodified retained Obsidian New-menu function and original async/path helpers executed against synthetic in-memory Vault, FileManager, query/inference and UI adapters. This tests that component placement/property-precedence control flow; it is not the whole original application, original filter parser/evaluator, native storage or OS UI.',function:{at:open.at,end:open.end,sha256:open.sha256,offsetUnit:'UTF-16 code units in UTF-8-decoded app.js'},helpers:Object.fromEntries(Object.entries(helpers).map(([name,f])=>[name,{at:f.at,end:f.end,sha256:f.sha256}])),cases};
await writeFile(join(import.meta.dirname,'reference/component-report.json'),JSON.stringify(record,null,2)+'\n');console.log(JSON.stringify({status:record.status,version:record.version,cases:cases.length,componentSha256:open.sha256}));
