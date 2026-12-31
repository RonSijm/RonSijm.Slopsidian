import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {EditorState} from '@codemirror/state';
import vm from 'node:vm';
const evidence=import.meta.dirname,root=resolve(evidence,'../..'),sha=b=>createHash('sha256').update(b).digest('hex'),expression=await readFile(join(evidence,'reference-1/native-indent-extension.js'),'utf8'),pattern=await readFile(join(evidence,'reference-1/indent-binding-aP.js'),'utf8');
class Builder{constructor(){this.ranges=[];}add(from,to,value){this.ranges.push({from,to,kind:value.kind});}finish(){return this.ranges;}}
const context={ji:{fromClass:constructor=>constructor},ct:Builder,IV:{kind:'spacing'},PV:{kind:'guide'},LV:{kind:'active'}};vm.createContext(context);context.aP=vm.runInContext(pattern,context);const Native=vm.runInContext(expression,context);
const samples={fourSpaces:'- Parent\n    - Child\n        - Grandchild\n    - Peer\nAfter',twoSpaces:'- Parent\n  - Child\n    - Grandchild\n  - Peer\nAfter',tabs:'- Parent\n\t- Child\n\t\t- Grandchild\n\t- Peer\nAfter',quotes:'> - Parent\n>     - Child\n> >\tNested quote\nAfter',code:'Indented:\n\n    code\n        nested code\nAfter',fence:'```text\n    code\n\tcode\n```\nAfter',prose:'Paragraph\n    leading prose\n  two spaces\nAfter',mixed:'- Parent\n\t    - Child\n\t  continuation\nAfter',tasks:'12. [ ] Parent\n        - [x] Child\n            Continue\nAfter',yaml:'\ufeff---\nlabel:\n    nested: true\n---\nAfter',unicode:'\u00a0Space\n\u2003Wide\nAfter',blank:'- Parent\n\n    - Child\n    \nAfter'};
const vectors=[];
for(const[name,source]of Object.entries(samples))for(const tabSize of [2,4,8]){
 const base=EditorState.create({doc:source,extensions:[EditorState.tabSize.of(tabSize)]});
 for(let line=1;line<=base.doc.lines;line++)for(const viewport of ['all','local']){
  const anchor=base.doc.line(line).from,state=base.update({selection:{anchor}}).state,first=viewport==='all'?1:line,last=viewport==='all'?state.doc.lines:Math.min(line+1,state.doc.lines),blocks=[];
  for(let visible=first;visible<=last;visible++)blocks.push({from:state.doc.line(visible).from});
  const output=new Native({state,viewportLineBlocks:blocks}).decorations;
  vectors.push({name,source,tabSize,anchor,from:state.doc.line(first).from,to:state.doc.line(last).to,expected:output});
 }
}
const fixture={schemaVersion:1,version:'1.12.7',source:'Supplied local app.js exact OV extension and aP list-prefix expression; real CodeMirror6 document/selection, declared viewport/RangeSetBuilder value ports. No original full application.',extensionSha256:sha(expression),patternSha256:sha(pattern),vectors};
await mkdir(join(root,'tests/fixtures'),{recursive:true});await writeFile(join(root,'tests/fixtures/editor-indentation-1.12.7.json'),JSON.stringify(fixture,null,2)+'\n',{flag:'wx'});await writeFile(join(evidence,'native-indentation-port.json'),JSON.stringify({status:'passed',cases:vectors.length,fixture:'tests/fixtures/editor-indentation-1.12.7.json',sha256:sha(JSON.stringify(fixture,null,2)+'\n'),counts:Object.fromEntries(Object.keys(samples).map(name=>[name,vectors.filter(value=>value.name===name).length])),zeroLengthSpacing:vectors.flatMap(value=>value.expected).filter(value=>value.from===value.to).length,scope:fixture.source},null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:'passed',vectors:vectors.length,extensionSha256:fixture.extensionSha256,patternSha256:fixture.patternSha256}));
