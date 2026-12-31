import assert from 'node:assert/strict';import{readFile,writeFile}from'node:fs/promises';import{join,resolve}from'node:path';import{createHash}from'node:crypto';import vm from'node:vm';
const root=resolve(process.cwd()),main='D:/Source/RonSijm/RonSijm.Slopsidian/Code',campaign=resolve('.runtime/bases-references-2026-12-30'),retained=JSON.parse(await readFile(join(campaign,'native-reference-rewrites.json'),'utf8')),sha=bytes=>createHash('sha256').update(bytes).digest('hex'),artifact=await readFile(join(root,'.runtime/obsidian-1.12.7/app/resources/obsidian.asar'));assert.equal(sha(artifact),retained.artifactSha256);
const inventory=JSON.parse(await readFile(main+'/.runtime/bases-creation-rules-2026-12-29/reference/inventory.json','utf8')),member=inventory.entries.find(item=>item.path==='app.js'),start=8+artifact.readUInt32LE(4)+Number(member.offset),bytes=artifact.subarray(start,start+member.size),source=bytes.toString('utf8');assert.equal(sha(bytes),retained.appJsSha256);
for(const definition of [retained.callback,retained.helper,...retained.methods]){assert.equal(source.slice(definition.at,definition.end),definition.body);assert.equal(sha(definition.body),definition.sha256)}
const results=[];
for(const old of retained.results??retained.cases){
 const variant=old.variant,calls=[],formulas={Old:'score + 1',derived:'formula.Old + 1'};
 const scope={
  i:{value:variant.target},t:variant.kind+'.'+variant.name,n:variant.rename,l:variant.kind,c:variant.name,
  r:{fileManager:{renameProperty(from,to){calls.push({kind:'renameProperty',from,to})}}},
  o:{formulas,setFormulas(value){this.formulas=value;calls.push({kind:'setFormulas',value:structuredClone(value)})}},
  a:{
   getDisplayName(){return variant.name},getOrder(){return['file.name','formula.Old','note.old']},
   setOrder(value){calls.push({kind:'setOrder',value})},
   getPropertyConfig(id){return{setDisplayName(value){calls.push({kind:'display',id,value})}}}
  }
 };
 vm.createContext(scope);vm.runInContext(retained.helper.body+';('+retained.callback.body+')()',scope);
 const result=JSON.parse(JSON.stringify({variant,calls,formulas:scope.o.formulas,finalName:scope.c}));assert.deepEqual(result,old);results.push(result);
}
const report={status:'verified-original-method-replay',version:'1.12.7',artifactSha256:sha(artifact),appJsSha256:sha(bytes),sourceDefinitions:4,callbackCases:results.length,driverSha256:sha(await readFile(new URL(import.meta.url))),results,declaredPorts:retained.declaredPorts,conclusions:retained.conclusions};await writeFile(join(campaign,'native-rewrite-replay.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,callbackCases:results.length,sha256:sha(await readFile(join(campaign,'native-rewrite-replay.json')))}));
