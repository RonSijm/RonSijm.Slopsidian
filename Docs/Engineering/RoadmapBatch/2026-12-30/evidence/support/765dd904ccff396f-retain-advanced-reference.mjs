import {source,extract,retain,functionDefinition,method,provenance,root,sha} from './native-files-reference.mjs';
import {writeFile,readFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import vm from 'node:vm';
const out=join(import.meta.dirname,'reference');await mkdir(out,{recursive:true});
const update=await method('metadata.updateUserIgnoreFilters','t.prototype.updateUserIgnoreFilters=');
const ignored=await method('metadata.isUserIgnored','t.prototype.isUserIgnored=');
const escape=await functionDefinition('oc');
await method('excluded-filter-modal','hte=');
await functionDefinition('Bm');
await method('validateConfigDir','t.validateConfigDir=');
const callback=await method('workspace.handleXCallback','i.handleXCallback=');
const encodeQuery=await method('url.encodeUrlQuery','e.encodeUrlQuery=');
const appendQuery=await method('url.addQuery','e.addQuery=');
await method('adapter.getFilePath','e.prototype.getFilePath=');
const contexts=[...source.matchAll(/\.isUserIgnored\(/g)].map(m=>({at:m.index,context:source.slice(m.index-650,m.index+900)}));
await writeFile(join(out,'excluded-consumer-contexts.json'),JSON.stringify(contexts,null,2)+'\n');
const labels=JSON.parse(await readFile(join(root,'.runtime/settings-deletion-2026-12-30/reference/english-file-labels.json'),'utf8'));
await writeFile(join(out,'english-files.json'),JSON.stringify(labels,null,2)+'\n');
const vectors=[
 {filters:null,paths:['Draft/Note.md','archive.md']},
 {filters:['Archive/'],paths:['Archive/Note.md','archive/Note.md','Archives/Note.md','X/Archive/Note.md']},
 {filters:['Note'],paths:['Note.md','notes/a.md','X/Note.md','Another Note.md']},
 {filters:['a.b','a*b'],paths:['a.b.md','axb.md','a*b.md','aaab.md']},
 {filters:[' /drafts?\\// ',''],paths:['Draft/One.md','x/drafts/a.md','a.md']},
 {filters:['/['+'/','Good/'],paths:['Bad/a.md','Good/a.md']},
 {filters:['/x/i','//','  '],paths:['/x/i.md','xx.md','//a.md']},
 {filters:['/\\.png$/'],paths:['asset.PNG','x.png.md','x/asset.png']}
];
const runs=[];
for(const v of vectors){const errors=[],context=vm.createContext({console:{error:(...a)=>errors.push(a.map(x=>String(x)))}});
 const object=vm.runInContext(`({app:{vault:{getConfig(){return ${JSON.stringify(v.filters)}}}},userIgnoreFiltersString:'',userIgnoreFilterCache:{},userIgnoreFilters:null,update:${update},ignored:${ignored}})`,context);
 vm.runInContext(`var rc=/[.?*+^$[\\]\\\\(){}|-]/g;${escape}`,context);
 object.update();const results=v.paths.map(path=>({path,ignored:object.ignored(path)}));
 runs.push({...v,results,errors});
}
await writeFile(join(out,'excluded-native-vectors.json'),JSON.stringify(runs,null,2)+'\n');
const callbacks=[];
for(const desktop of[false,true])for(const enabled of[false,true])for(const target of[undefined,'callback://return','https://example.invalid/callback?name=old','callback://return#anchor','callback://return?keep=1#anchor','file:///D:/Synthetic/target','not a URL']){
 const opened=[],errors=[],ctx=vm.createContext({URL,window:{open:url=>opened.push(url)},console:{error:error=>errors.push(String(error))}});
 const file={basename:'Café Ω',path:'Notes/Café Ω.md'};
 const object=vm.runInContext(`String.prototype.contains=String.prototype.includes; var Eu=function(){};Eu.prototype.getFilePath=function(){return 'file:///D:/Synthetic/Vault%20%CE%A9/Notes/Caf%C3%A9%20%CE%A9.md'};var Yl={isDesktopApp:${desktop}};var e={};e.encodeUrlQuery=${encodeQuery};var ry={addQuery:${appendQuery}};var i={app:{vault:{getConfig:function(){return ${enabled}},adapter:new Eu()},getObsidianUrl:function(){return 'obsidian://open?vault=Vault%20%CE%A9&file=Notes%2FCaf%C3%A9%20%CE%A9.md'}}};i.callback=${callback};i`,ctx);
 const parameters=target===undefined?{}:{'x-success':target};const handled=object.callback(parameters,file);callbacks.push({desktop,enabled,parameters,file,handled,opened,errors});
}
await writeFile(join(out,'uri-native-vectors.json'),JSON.stringify(callbacks,null,2)+'\n');
const english=vm.runInNewContext('('+await readFile(join(root,'.runtime/settings-deletion-2026-12-30/reference/english-object.js'),'utf8')+')');
await writeFile(join(out,'english-advanced.json'),JSON.stringify({about:english.setting.about,editor:english.setting.editor},null,2)+'\n');
await writeFile(join(out,'advanced-provenance.json'),JSON.stringify(provenance(),null,2)+'\n');
console.log(JSON.stringify({retained:provenance().definitions.length,consumerContexts:contexts.length,vectors:runs.length,cases:runs.reduce((n,x)=>n+x.results.length,0),callbacks:callbacks.length,advanced: Object.fromEntries(Object.entries(english.setting.about).filter(([k])=>/ConfigLocation|Advanced/.test(k))),reindex:Object.fromEntries(Object.entries(english.setting.editor).filter(([k])=>/Reindex/.test(k)))}));
