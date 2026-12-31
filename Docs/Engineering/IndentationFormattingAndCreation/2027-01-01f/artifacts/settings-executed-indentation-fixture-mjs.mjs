import {createHash,randomUUID} from 'node:crypto';
export {sha,installBoundary,seedRecent,seedCache,opfsInventory,cacheInventory} from './provider-fixture-ports.mjs';
export const pluginId='editor-indentation-probe';
export const defaults={useTab:true,tabSize:4};
export const appData={settingsPopoutWindow:false,markdownAutosave:false,livePreview:false,openBehavior:'',futureEditorPreferences:{keep:['Ω',false,{decomposed:'Cafe\u0301'}]}};
export const appearanceData={theme:'moonstone',cssTheme:'',enabledCssSnippets:[],futureEditorAppearance:{keep:['λ',null]}};
export const pluginData={fixture:'actual SDK editor extension',opaque:{keep:[true,'Ω']}};
export const pluginCode=`const {Plugin}=require('obsidian');const {StateField}=require('@codemirror/state');
module.exports=class EditorPreferencesProbe extends Plugin{async onload(){this.data=await this.loadData();this.sentinel=Object.freeze({name:'Owned synthetic plugin field',opaque:['Ω',false]});this.field=StateField.define({create:()=>Object.freeze({owner:this.sentinel,nonce:crypto.randomUUID()}),update:value=>value});this.registerEditorExtension(this.field);globalThis.__editorIndentationPlugin=this;}};\n`;
export const validText='\ufeff'+[
 '---','label: "<i data-synthetic-yaml=literal>Literal YAML text</i>"','tags: [preferences, synthetic]','opaque: "Cafe\u0301 Ω"','---','',
 '# Synthetic Editor preferences','','SOFT_START','SOFT_END','','HARD_SPACE_START  ','HARD_SPACE_END','','HARD_SLASH_START\\','HARD_SLASH_END','',
 '```text','CODE_START','    CODE_FOUR_SPACES','\tCODE_TAB','CODE_END','```','','- Parent list','    - Four-space child','\t- Tab child','    continuation','','עברית — Synthetic RTL prose','','[[Target#Heading]]',''
].join('\r\n');
export const invalidText='\ufeff---\r\nbroken: [unterminated\r\n---\r\n\r\n# Invalid YAML retained\r\nINVALID_YAML_BODY\r\n';
const raw=value=>'\ufeff'+JSON.stringify(value,null,2)+'\r\n';
export const seed=[
 ['Scratch.md','\ufeff# Synthetic native indentation\r\n\r\nBODY_TARGET\r\n\r\n```js\r\nCODE_TARGET\r\n```\r\n\r\n- Parent\r\n    - Child\r\n\t- Tab child\r\n'],['Home.md','\ufeff# Synthetic Editor peer\r\n\r\nUnrelated exact peer text Cafe\u0301 Ω.\r\n'],['Valid.md',validText],['Invalid.md',invalidText],['Target.md','# Heading\n\nSynthetic target body.\n'],['Opaque.bin','\u0000\u0001Opaque synthetic bytes Ω\r\n'],
 ['.obsidian/app.json',raw(appData)],['.obsidian/appearance.json',raw(appearanceData)],['.obsidian/core-plugins.json',raw(['file-explorer','command-palette','editor-status','properties'])],
 ['.obsidian/workspace.json',raw({main:{id:'preferences-root',type:'split',direction:'vertical',children:[{id:'preferences-tabs',type:'tabs',children:[{id:'preferences-home',type:'leaf',state:{type:'markdown',state:{file:'Home.md',mode:'source',source:true}}}]}]},active:'preferences-home',futureWorkspace:{keep:[false,'Ω']}})],
 ['.obsidian/community-plugins.json',raw([pluginId])],['.obsidian/plugins/'+pluginId+'/manifest.json',raw({id:pluginId,name:'Synthetic Editor preference field',version:'1.0.0',minAppVersion:'1.0.0',author:'Local synthetic fixture',description:'Actual SDK StateField ownership probe; no fake editor or provider.',isDesktopOnly:false})],['.obsidian/plugins/'+pluginId+'/main.js',pluginCode],['.obsidian/plugins/'+pluginId+'/data.json',raw(pluginData)],['.obsidian/unknown-editor-data.dat','\u0000Opaque unsupported bytes Ω\r\n']
];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const seedManifest=seed.map(([path,text])=>({path,bytes:Buffer.byteLength(text),sha256:digest(text)}));
export function makeCache(){
 const repository='slopsidian-fixtures/editor-preferences-'+randomUUID(),id='github-vault:'+encodeURIComponent(JSON.stringify([repository,'main',''])),blobs=new Map();
 const file=([path,text])=>{const bytes=Buffer.from(text),sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');blobs.set('blob:'+sha,{key:'blob:'+sha,base64:bytes.toString('base64'),bytes:bytes.length,sha256:digest(bytes)});return{path,repositoryPath:path,sha,size:bytes.length};};
 const mount={repository,id,ref:'main',folder:'',commit:'e'.repeat(40),savedAt:Date.now(),configDir:'.obsidian',files:seed.filter(([path])=>!path.split('/').some(part=>part.startsWith('.'))).map(file),configurationFiles:seed.filter(([path])=>path.startsWith('.obsidian/')&&path.slice('.obsidian/'.length).split('/').every(part=>!part.startsWith('.'))).map(file)};
 return{repository,id,mounts:[mount],blobs:[...blobs.values()]};
}
