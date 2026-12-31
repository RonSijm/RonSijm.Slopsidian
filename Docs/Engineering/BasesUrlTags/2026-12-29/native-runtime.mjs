import vm from 'node:vm';
import {LRParser} from '@lezer/lr';
import moment from 'moment';
import {definition,registrations,provenance,source,extract,retain} from './native-source.mjs';
const clock=Date.parse('2026-12-29T12:00:00Z');
moment.now=()=>clock;
export const realm=vm.createContext({CK:LRParser,moment,clock,window:{moment}});
vm.runInContext(`
globalThis.m=(child,parent)=>{Object.setPrototypeOf(child,parent);child.prototype=Object.create(parent.prototype);Object.defineProperty(child.prototype,'constructor',{value:child,writable:true,configurable:true})};
globalThis.v=Object.assign;globalThis.k=(a,b)=>a.concat(b);
String.isString=v=>typeof v==='string';Number.isNumber=v=>typeof v==='number';Boolean.isBoolean=v=>typeof v==='boolean';
String.prototype.contains=String.prototype.includes;Array.prototype.contains=Array.prototype.includes;
const RealDate=Date;Date=class extends RealDate{constructor(...a){super(...(a.length?a:[clock]))}static now(){return clock}static isDate(v){return v instanceof RealDate}};
globalThis.qW=new Proxy({},{get:(_,key)=>()=>String(key)});
globalThis.TK=new Proxy({},{get:(_,key)=>details=>String(key)+' '+JSON.stringify(details??{})});
`,realm);
const load=async(name,kind='variable')=>realm[name]=vm.runInContext('('+await definition(name,kind)+')',realm,{filename:'original-'+name+'.js'});
for(const name of ['qV','xW','ET','VV','HV','zV','zW','jW','UW','WW','_W','QG'])await load(name,'function');
for(const name of ['gW','wW','kW','bW','yW','CW','EW','MW','SW','AW','PW','LW','IW','OW','RW','BW','NW','TW','DW','GW','KW','XW','YW','QW','SK','xK','cb','ub'])await load(name);
const shortNameMarker='prototype.getShortName=',shortNameAt=source.indexOf(shortNameMarker);if(shortNameAt<0||source.indexOf(shortNameMarker,shortNameAt+1)>=0)throw Error('Unique original file short-name method required');
const shortName=vm.runInContext('('+await retain('TFile.getShortName','selected-file-method',extract(shortNameAt+shortNameMarker.length))+')',realm);
realm.AK={parser:realm.xK};
for(const name of ['PK','LK','IK','OK','FK'])await load(name,'function');
for(const name of ['NK','RK','BK','VK','HK','zK','qK','jK','UK','WK','_K','GK','KK','YK','QK','DK'])await load(name);
export const registered=await registrations();for(const entry of registered)vm.runInContext(entry.text,realm,{filename:'original-registration-'+entry.kind+'-'+entry.name+'.js'});
export const reference=()=>({...provenance(),parserRuntimeAdapter:{package:'@lezer/lr',version:'1.4.11',description:'Installed runtime interprets the unmodified original compiled grammar. Original PK/FK conversion, AST/value/registry/parameter/registered-operation bodies are executed; original editor parser engine, host context and application are not loaded.'},adapters:['Standard ES inheritance/assign/spread helpers','Primitive type predicates and standard contains aliases','Fixed Date/moment clock and explicit window.moment host binding to the same installed library used by the implementation','Documentation labels and labelled error-message formatter','Finite explicit identifier/frame adapter']});
export const nativeBox=value=>realm.zW(value);
export function nativePlain(value){if(value===realm.bW.value||value==null)return null;if(value instanceof realm.yW)throw value.error??new Error(value.toString());if(value instanceof realm.SW)return Array.from({length:value.length()},(_,i)=>nativePlain(value.get(i)));if(value instanceof realm.AW)return Object.fromEntries(value.keys().map(k=>[k,nativePlain(value.get(k))]));if(value instanceof realm.LW)return{$date:value.date.getTime(),time:value.time};if(value instanceof realm.OW)return{$duration:value.getMilliseconds()};if(value instanceof realm.NW)return{$file:value.file?.path??null};if(value instanceof realm.BW)return{$link:value.data,alias:value.display?.data??null};return value.data;}
export function nativeParse(text){return realm.PK(text);}
export function nativeEvaluate(text,properties={},descriptor={path:'Rows/Current.md',name:'Current.md',basename:'Current',extension:'md',stat:{ctime:1,mtime:2,size:3}}){const parsed=realm.NK.parse(text);if(parsed instanceof realm.RK)throw new SyntaxError(parsed.getErrorMessage());const app={},file={...descriptor,parent:{path:descriptor.path.includes('/')?descriptor.path.slice(0,descriptor.path.lastIndexOf('/')):'/'},getShortName:shortName},fileValue=new realm.NW(app,file);const frame={app,keys:()=>Object.keys(properties).concat(['file','note']),getByIdentifier:name=>{if(name==='file')return fileValue;if(name==='note')return nativeBox(properties);const key=Object.hasOwn(properties,name)?name:Object.keys(properties).find(k=>k.toLowerCase()===name.toLowerCase());return key===undefined?realm.bW.value:nativeBox(properties[key]);}};return nativePlain(parsed.getValue(frame));}
