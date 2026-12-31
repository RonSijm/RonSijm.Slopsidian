import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const code=path.resolve(here,'../../../..');
const file=path.join(code,'.runtime/ui-reading-outline-2026-11-28/reference-1.15.1/app.js');
const bytes=fs.readFileSync(file),sha=crypto.createHash('sha256').update(bytes).digest('hex');
if(sha!=='31c39502ad7ca49b003ea3fb2fef5889b00160c0290e548e3cc5c6506b8c4d31')throw Error('Retained reference differs');
const source=bytes.toString('utf8');
for(const [id,needle]of [['daily','this.id="daily-notes"'],['templates','this.id="templates"'],['unique','this.id="zk-prefixer"'],['converter','this.id="markdown-importer"'],['palette','this.id="command-palette"'],['template-insert','id:"insert-template"'],['slash','this.id="slash-command"']]){
 const at=source.indexOf(needle),from=Math.max(0,at-200),text=at<0?'':source.slice(from,at+17000);
 const target=path.join(here,id+'.txt');if(!fs.existsSync(target))fs.writeFileSync(target,text,{flag:'wx'});
 console.log(JSON.stringify({id,at,from,file:target,excerpt:text.slice(0,4500)}));
}
