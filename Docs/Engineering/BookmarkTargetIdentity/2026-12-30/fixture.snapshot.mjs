import {inputs as priorInputs} from '../bookmark-tree-drag-2026-12-29/fixture.mjs';
export const bookmarks={future:{keep:[true,'λ',9001]},items:[
 {type:'group',title:'Targets',ctime:1,opaque:{group:true},items:[
  {type:'folder',path:'Notes',ctime:2,opaque:{folder:true}},
  {type:'file',path:'Notes/One.md',ctime:3,opaque:{file:[false,'中']}},
  {type:'file',path:'Notes/One.md',subpath:'#Heading',ctime:4,opaque:{heading:true}},
  {type:'group',title:'Nested',ctime:5,items:[{type:'file',path:'Notes/One.md',title:'Explicit title Ω',ctime:6},{type:'file',path:'Notes/Deep/Greek λ.md',subpath:'#Section',ctime:7},{type:'folder',path:'Notes/Deep',ctime:8}]},
  {type:'file',path:'Notes/Missing.md',ctime:9,opaque:{missing:true}},
  {type:'future-target',path:'Notes/One.md',title:'Unknown retained',ctime:10,opaque:{future:true}},
  {type:'file',path:'Assets/Blob.bin',ctime:11},
  {type:'file',path:'Notes/One.md',subpath:'#^block',ctime:12}
 ]}
]};
export const peer='# Independent peer Ω\r\n\r\nSynthetic local saved data.\r\n';
export function inputs(theme='obsidian'){
 const seed=priorInputs(theme).map(([path,text])=>[path,text]);
 seed.find(e=>e[0]==='.obsidian/bookmarks.json')[1]=JSON.stringify(bookmarks,null,2)+'\r\n';
 seed.find(e=>e[0]==='.obsidian/appearance.json')[1]=JSON.stringify({theme});
 seed.find(e=>e[0]==='Notes/One.md')[1]='\ufeff# Heading\r\n\r\nSaved text. ^block\r\n';
 seed.push(['Peer.md',peer],['Notesish/Keep.md','# Adjacent prefix\r\n'],['Archive/Anchor.md','# Existing archive\r\n']);return seed;
}
