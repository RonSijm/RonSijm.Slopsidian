export const peer='\ufeff# Independent saved note Ω\r\n\r\nSynthetic local fixture. Never replace or save its controlled draft.\r\n';
export const notes=[['Notes/One.md',peer],['Notes/Two.md','# Second note\r\n\r\nKeep this saved content.\r\n'],['Notes/Deep/Greek λ.md','# Greek λ\r\n\r\n## Section\r\n\r\nA paragraph. ^block\r\n']];
export const bookmarks={future:{keep:[true,'λ',9001]},items:[
 {type:'group',title:'Work Ω',ctime:100,opaque:{keep:'group'},items:[
  {type:'file',path:'Notes/One.md',title:'First note Ω',ctime:101,opaque:{keep:[false,1]}},
  {type:'graph',title:'Saved graph',ctime:102,options:{search:'path:Notes',showTags:true},opaque:'graph'},
  {type:'group',title:'Nested',ctime:103,items:[{type:'file',path:'Notes/Deep/Greek λ.md',subpath:'#Section',title:'Section λ',ctime:104}]}]},
 {type:'file',path:'Notes/Two.md',title:'Second note',ctime:110,opaque:{keep:'two'}},
 {type:'folder',path:'Notes',title:'Notes folder',ctime:120},
 {type:'search',query:'path:Notes',title:'Saved search',ctime:130},
 {type:'url',url:'https://example.invalid/reference',title:'Reference URL',ctime:140},
 {type:'future-target',title:'Preserved future target',ctime:150,opaque:{keep:[false,'中']}},
 {type:'group',title:'Empty group',ctime:160,items:[]}
]};
export function inputs(theme='obsidian'){return[...notes,['.obsidian/bookmarks.json',JSON.stringify(bookmarks,null,2)+'\r\n'],['.obsidian/app.json',JSON.stringify({markdownAutosave:false,focusNewTab:true,newFileLocation:'root'})],['.obsidian/appearance.json',JSON.stringify({theme})],['.obsidian/core-plugins.json',JSON.stringify(['file-explorer','bookmarks','graph','global-search','command-palette','word-count'])]];}
