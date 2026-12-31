import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {root} from './host.mjs';

let temporary,SliderComponent,api;
const previous={document:globalThis.document,report:globalThis.__sliderReport};
// Declared range/data/event ports isolate callback semantics. Real HTML sanitation,
// keyboard/pointer, plugin loading, tooltips and disposal are also host-tested.
class RangePort {
  valueNumber=50; attrs=new Map(); listeners=new Map(); dataset={}; classes=new Set();
  classList={add:name=>this.classes.add(name),toggle:(name,on)=>{if(on)this.classes.add(name);else this.classes.delete(name)}}; isConnected=true; disabled=false; type='text'; stringValue='';
  get min(){return this.attrs.get('min')??''} get max(){return this.attrs.get('max')??''} get step(){return this.attrs.get('step')??''}
  get valueAsNumber(){return this.valueNumber}
  set valueAsNumber(value){this.valueNumber=Math.max(Number(this.min||0),Math.min(Number(this.max||100),Number(value)))}
  get value(){return this.type==='range'?String(this.valueNumber):this.stringValue} set value(value){if(this.type==='range')this.valueAsNumber=Number(value);else this.stringValue=String(value)}
  setAttribute(name,value){this.attrs.set(name,String(value))} removeAttribute(name){this.attrs.delete(name)}
  getAttribute(name){return this.attrs.get(name)??null}
  addEventListener(type,fn){const list=this.listeners.get(type)??[];list.push(fn);this.listeners.set(type,list)}
  dispatch(type,event={stopPropagation(){}}){return(this.listeners.get(type)??[]).map(callback=>callback(event)).filter(value=>value instanceof Promise)}
}
const make=()=>{const nodes=[],reports=[],host={appendChild:e=>nodes.push(e)};globalThis.document={createElement(){return new RangePort()}};globalThis.__sliderReport=e=>reports.push(e);const slider=new SliderComponent(host);return{slider,input:slider.sliderEl,nodes,reports,host}};
before(async()=>{
  temporary=await mkdtemp(join(root,'.runtime/slider-component-tests-'));const path=join(temporary,'feature.mjs');
  await build({stdin:{contents:'export {SliderComponent,ButtonComponent,TextComponent,TextAreaComponent,ColorComponent,DropdownComponent,ToggleComponent,Setting} from "./client/ui";',resolveDir:root},outfile:path,bundle:true,platform:'node',format:'esm',external:['electron'],banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'},logLevel:'silent',plugins:[{name:'slider-error-port',setup(b){b.onResolve({filter:/^\.\/dom$/},a=>a.importer.replaceAll('\\','/').endsWith('/client/ui.ts')?{path:'ui-report',namespace:'slider-error-port'}:undefined);b.onLoad({filter:/.*/,namespace:'slider-error-port'},()=>({contents:'export const reportError=e=>globalThis.__sliderReport(e);'}))}}]});
  api=await import(pathToFileURL(path));({SliderComponent}=api);
});
after(async()=>{
  for(const[key,value]of Object.entries({document:previous.document,__sliderReport:previous.report})){if(value===undefined)delete globalThis[key];else globalThis[key]=value}
  if(temporary){assert.equal(resolve(dirname(temporary)),resolve(root,'.runtime'));assert.match(temporary.slice(dirname(temporary).length+1),/^slider-component-tests-[^\\/]+$/);await rm(temporary,{recursive:true})}
});

test('default defers user notification until change while input updates the value tooltip',()=>{
  const{slider:s,input:i}=make(),calls=[];s.setLimits(0,10,0.5).setValue(2).setDynamicTooltip().onChange(v=>calls.push(v));
  i.value='3.5';i.dispatch('input');assert.deepEqual(calls,[]);assert.equal(i.title,'3.50');assert.equal(i.attrs.get('aria-valuetext'),'3.50');
  i.dispatch('change');assert.deepEqual(calls,[3.5]);assert.equal(i.classes.has('slider'),true);assert.equal(i.dataset.ignoreSwipe,'true');
});
test('instant mode reports input only and mode switches do not duplicate registered listeners',()=>{
  const{slider:s,input:i}=make(),calls=[];s.setLimits(0,10,1).setValue(2).setInstant(true).onChange(v=>calls.push(v));
  i.value='3';i.dispatch('input');i.dispatch('change');assert.deepEqual(calls,[3]);s.setInstant(false);i.value='4';i.dispatch('input');i.dispatch('change');assert.deepEqual(calls,[3,4]);
});
test('a changed public setter calls synchronously before returning and equal values are silent',()=>{
  const{slider:s}=make(),trace=[];s.setValue(2).onChange(v=>{trace.push(['callback',v,s.getValue()])});trace.push('before');assert.equal(s.setValue(3),s);trace.push('after');s.setValue(3);
  assert.deepEqual(trace,['before',['callback',3,3],'after']);
});
test('range clamping does not replace the requested callback value or suppress a repeated out-of-range request',()=>{
  const{slider:s}=make(),calls=[];s.setLimits(10,30,1).setValue(16).onChange(v=>calls.push([v,s.getValue()]));s.setValue(100);s.setValue(100);s.setValue(30);s.setValue(-5);
  assert.deepEqual(calls,[[100,30],[100,30],[-5,10]]);
});
test('onChange replaces the old callback for both public setters and actual event handlers',()=>{
  const{slider:s,input:i}=make(),old=[],fresh=[];s.setValue(2).onChange(v=>old.push(v)).onChange(v=>fresh.push(v));s.setValue(3);i.value='4';i.dispatch('change');
  assert.deepEqual(old,[]);assert.deepEqual(fresh,[3,4]);
});
test('a callback that replaces itself affects subsequent calls and retains an unbound receiver',()=>{
  const{slider:s}=make(),trace=[];s.setValue(2).onChange(function(v){assert.equal(this,undefined);trace.push(v);s.onChange(next=>trace.push(next*10))});s.setValue(3);s.setValue(4);assert.deepEqual(trace,[3,40]);
});
test('initial values configured before callback registration do not notify',()=>{
  const{slider:s}=make(),calls=[];s.setLimits(0,10,1).setValue(2).setDynamicTooltip().onChange(v=>calls.push(v));assert.deepEqual(calls,[]);assert.equal(s.getValue(),2);
});
test('reentrant equal-value synchronization cannot recurse or duplicate a preference save',()=>{
  const{slider:s}=make(),calls=[];s.setValue(2).onChange(v=>{calls.push(v);s.setValue(v)});s.setValue(3);assert.deepEqual(calls,[3]);
});
test('a disabled control still supports a changed programmatic value and preserves disabled state',()=>{
  const{slider:s,input:i}=make(),calls=[];s.setValue(2).setDisabled(true).onChange(v=>calls.push(v));s.setValue(3);assert.deepEqual(calls,[3]);assert.equal(i.disabled,true);assert.equal(s.disabled,true);
});
test('a detached public component remains programmable; application ownership is a separate boundary',()=>{
  const{slider:s,input:i}=make(),calls=[];s.setValue(2).onChange(v=>calls.push(v));i.isConnected=false;s.setValue(3);assert.deepEqual(calls,[3]);
});
test('a synchronous setter callback error propagates after updating the range and tooltip',()=>{
  const{slider:s,input:i,reports}=make(),error=Error('declared synchronous callback failure');s.setValue(2).setDynamicTooltip().onChange(()=>{throw error});assert.throws(()=>s.setValue(3),e=>e===error);assert.equal(s.getValue(),3);assert.equal(i.title,'3');assert.deepEqual(reports,[]);
});
test('input callbacks retain the host reporting boundary for a synchronous failure',()=>{
  const{slider:s,input:i,reports}=make(),error=Error('declared input callback failure');s.onChange(()=>{throw error});i.dispatch('change');assert.deepEqual(reports,[error]);
});
test('promise callbacks start synchronously, return the slider immediately and report rejected work once',async()=>{
  const{slider:s,reports}=make(),trace=[],error=Error('declared asynchronous callback failure');let reject;
  s.setValue(2).onChange(v=>{trace.push(v);return new Promise((_yes,no)=>{reject=no})});assert.equal(s.setValue(3),s);assert.deepEqual(trace,[3]);assert.deepEqual(reports,[]);reject(error);await new Promise(r=>setImmediate(r));assert.deepEqual(reports,[error]);
});
for(const step of [0.1,0.5,'any'])test(`fractional pretty values retain two decimals for step ${step}`,()=>{
  const{slider:s,input:i}=make();s.setLimits(-5,5,step).setValue(3.5).setDynamicTooltip();assert.equal(s.getValuePretty(),'3.50');assert.equal(i.title,'3.50');
});
test('whole-pixel pretty values remain unpadded and limit changes do not notify',()=>{
  const{slider:s}=make(),calls=[];s.setLimits(0,10,1).setValue(3).onChange(v=>calls.push(v));assert.equal(s.getValuePretty(),'3');s.setLimits(-5,5,0.5);assert.equal(s.getValuePretty(),'3.00');assert.deepEqual(calls,[]);
});
test('malformed public values and invalid limits refuse without mutation or notification',()=>{
  const{slider:s,input:i}=make(),calls=[];s.setLimits(0,10,1).setValue(3).onChange(v=>calls.push(v));const attrs=[...i.attrs];for(const v of [NaN,Infinity,-Infinity])assert.throws(()=>s.setValue(v),/finite/);for(const bounds of [[5,2,1],[0,10,0],[NaN,10,1]])assert.throws(()=>s.setLimits(...bounds),/limits/);assert.equal(s.getValue(),3);assert.deepEqual([...i.attrs],attrs);assert.deepEqual(calls,[]);
});
test('registered public option listeners use the same changed-value callback contract',()=>{
  const{slider:s}=make(),calls=[],options={};s.setValue(2).onChange(v=>calls.push(v)).registerOptionListener(options,'size');assert.equal(options.size(3),3);assert.equal(options.size(),3);assert.deepEqual(calls,[3]);
});
test('slider clicks stop propagation through the containing setting',()=>{
  const{input:i}=make();let stopped=0;i.dispatch('click',{stopPropagation(){stopped++}});assert.equal(stopped,1);
});

const boundaries={
  button:(host,callback)=>{const c=new api.ButtonComponent(host).onClick(callback);return()=>Promise.all(c.buttonEl.dispatch('click'))},
  text:(host,callback)=>{const c=new api.TextComponent(host).onChange(callback);return()=>Promise.all(c.inputEl.dispatch('input'))},
  textarea:(host,callback)=>{const c=new api.TextAreaComponent(host).onChange(callback);return()=>Promise.all(c.inputEl.dispatch('input'))},
  color:(host,callback)=>{const c=new api.ColorComponent(host).onChange(callback);c.colorPickerEl.value='#abcdef';return()=>Promise.all(c.colorPickerEl.dispatch('input'))},
  dropdown:(host,callback)=>{const c=new api.DropdownComponent(host).onChange(callback);return()=>Promise.all(c.selectEl.dispatch('change'))},
  toggle:(host,callback)=>{const c=new api.ToggleComponent(host).onChange(callback);return()=>Promise.all(c.toggleEl.dispatch('click'))},
  'slider setter':(host,callback)=>{const c=new api.SliderComponent(host).setValue(2).onChange(callback);return()=>{c.setValue(3)}},
  'slider input':(host,callback)=>{const c=new api.SliderComponent(host).setInstant(true).onChange(callback);return()=>Promise.all(c.sliderEl.dispatch('input'))},
};
for(const[name,boundary]of Object.entries(boundaries))for(const kind of ['component','setting'])test(`${name} callback can return a fluent ${kind} without Promise assimilation`,async()=>{
  const f=make(),target=kind==='component'?new api.SliderComponent(f.host):Object.create(api.Setting.prototype);let assimilations=0,callbacks=0;
  // Bounded observer: a regressed Promise path settles to undefined rather than
  // repeatedly resolving to the original fluent object's own .then hook.
  target.then=resolve=>{assimilations++;resolve(undefined);return target};
  const trigger=boundary(f.host,()=>{callbacks++;return target});await trigger();await new Promise(r=>setImmediate(r));
  assert.equal(callbacks,1);assert.equal(assimilations,0);assert.deepEqual(f.reports,[]);
});
test('public component and Setting then helpers still configure and return their own instance',()=>{
  const{slider:s}=make(),setting=Object.create(api.Setting.prototype),calls=[];
  assert.equal(s.then(value=>calls.push(value)),s);assert.equal(setting.then(value=>calls.push(value)),setting);assert.deepEqual(calls,[s,setting]);
});
test('genuine callback promises are still awaited until settlement',async()=>{
  const f=make();let release,settled=false;const gate=new Promise(resolve=>{release=resolve});const trigger=boundaries.button(f.host,()=>gate);
  const pending=trigger().then(()=>{settled=true});await new Promise(r=>setImmediate(r));assert.equal(settled,false);release('completed');await pending;assert.equal(settled,true);assert.deepEqual(f.reports,[]);
});
test('a non-SDK thenable retains its normal completion contract',async()=>{
  const f=make();let assimilations=0;await boundaries.button(f.host,()=>({then(resolve){assimilations++;resolve('completed')}}))();assert.equal(assimilations,1);assert.deepEqual(f.reports,[]);
});
test('a genuine rejected callback promise is reported once',async()=>{
  const f=make(),error=Error('Declared promise failure');await boundaries.dropdown(f.host,()=>Promise.reject(error))();assert.deepEqual(f.reports,[error]);
});
