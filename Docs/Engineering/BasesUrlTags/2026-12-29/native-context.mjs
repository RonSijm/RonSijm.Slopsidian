import vm from 'node:vm';
import {realm,nativePlain,reference as runtimeReference} from './native-runtime.mjs';
import {definition,source,extract,retain} from './native-source.mjs';
realm.URL=URL;
realm.Jx=vm.runInContext('('+await definition('Jx','variable')+')',realm);
for(const name of ['Yc','Qc','vc','tY','eT','tT','iT','ac'])realm[name]=vm.runInContext('('+await definition(name)+')',realm);
realm.rY=Symbol('native-formula-pending');
realm.eY={msgErrorInfiniteLoop:()=> 'Circular formula reference'};
for(const name of ['aY','lY','sY','oY','ZK'])realm[name]=vm.runInContext('('+await definition(name,'variable')+')',realm);
const marker='prototype.getShortName=',at=source.indexOf(marker)+marker.length;
const shortName=vm.runInContext('('+await retain('TFile.getShortName','selected-file-method',extract(at))+')',realm);
const parsed=text=>{const ast=realm.NK.parse(text);if(ast instanceof realm.RK)throw new SyntaxError(ast.getErrorMessage());return ast};
export const capturedNativeTags=(properties,inline=[])=>realm.ac([...inline,...(realm.iT(properties)??[])]);
export function nativeContext(properties,{formulas={},context=properties,inlineTags=[]}={}){
 const makeFile=path=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).slice(0,-3),extension:'md',parent:{path:'Rows'},stat:{ctime:1,mtime:2,size:3},getShortName:shortName});
 const file=makeFile('Rows/Current.md'),local=makeFile('Rows/Context.md'),files=[file,local];
 const app={metadataCache:{getFileCache:f=>({frontmatter:f===file?properties:context,tags:inlineTags.map(tag=>({tag}))}),getFirstLinkpathDest:(path)=>files.find(f=>f.path===path||f.path.slice(0,-3)===path)||null}};
 const ctx={app,formulas:Object.fromEntries(Object.entries(formulas).map(([k,v])=>[k,parsed(v)])),local:null};
 ctx.local=new realm.oY(ctx,local);const frame=new realm.oY(ctx,file);
 return{frame,local:ctx.local,run:text=>parsed(text).getValue(frame),plain:nativePlain,summaryValue:(text,values)=>parsed(text).getValue(new realm.ZK(app,values)),summary:(text,values)=>nativePlain(parsed(text).getValue(new realm.ZK(app,values)))};
}
export const reference=()=>({...runtimeReference(),context:'Unmodified original oY row/local frame, AW.fromFrontMatter lazy factory, aY/lY formula cache and ZK summary frame. Synthetic in-memory metadataCache/file descriptors, finite link resolver, standard URL constructor, circular-error label and installed parser/Moment adapters; not original storage/UI or complete host execution.'});
