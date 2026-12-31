import {inputs as priorInputs,peer,note} from '../settings-startup-2026-12-30/fixture.mjs';
export {peer,note};
export const victim='Removal Ω/Single.md';
export function inputs(options={}){
 const seed=priorInputs({action:'',...options}).map(([p,t])=>[p,t]);
 const replace=(p,t)=>{const entry=seed.find(e=>e[0]===p);if(entry)entry[1]=t;else seed.push([p,t])};
 const app=JSON.parse(seed.find(([p])=>p==='.obsidian/app.json')[1].replace(/^\ufeff/,''));
 for(const key of ['promptDelete','deleteUnlinkedAttachments','trashOption'])delete app[key];
 app.futureDeletion={keep:[true,'λ',9001]};Object.assign(app,options.preferences??{});
 replace('.obsidian/app.json','\ufeff'+JSON.stringify(app,null,2)+'\r\n');
 replace(victim,'\ufeff# Synthetic deletion target\r\n\r\n![[Assets Ω/Owned.bin]]\r\n[[Assets Ω/Shared.svg]]\r\n[[Assets Ω/Custom.custom]]\r\n[[Notes/Peer]]\r\n[[Samples/Board.canvas]]\r\n[[Samples/Table.base]]\r\n[Missing attachment](../Assets%20%CE%A9/Missing.png)\r\n');
 replace('Removal Ω/Keep.md','# Retained incoming reference\r\n\r\n[[Assets Ω/Shared.svg]]\r\n');
 replace('Assets Ω/Owned.bin','\u0000\u0001\u0002\u001f\u007fSYNTHETIC BINARY OWNED\r\n');
 replace('Assets Ω/Shared.svg','<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#7c5cce"/></svg>\r\n');
 replace('Assets Ω/Custom.custom','\u0000SYNTHETIC CUSTOM ATTACHMENT\r\n');
 replace('Removal Tree/Folder Note.md','# Synthetic folder target\r\n\r\n![[Assets Ω/Folder Outside.bin]]\r\n');
 replace('Removal Tree/Nested/Inside.bin','\u0000SYNTHETIC FOLDER BINARY\r\n');
 replace('Assets Ω/Folder Outside.bin','\u0000RETAIN WHEN FOLDER IS REMOVED\r\n');
 if(options.ownedImage){
  const entry=seed.find(([p])=>p===victim);entry[1]+='![[Assets Ω/Owned.svg]]\r\n';
  replace('Assets Ω/Owned.svg','<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" rx="8" fill="#7c5cce"/><circle cx="40" cy="30" r="16" fill="#fff"/></svg>\r\n');
 }
 if(options.extraSeed){for(const[path,value]of options.extraSeed)replace(path,value);const entry=seed.find(([p])=>p===victim);entry[1]+=options.extraSeed.map(([path])=>'![['+path+']]').join('\r\n')+'\r\n'}
 return seed;
}
