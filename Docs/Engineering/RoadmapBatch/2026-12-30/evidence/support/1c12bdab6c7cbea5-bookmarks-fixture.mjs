export const bookmarks={futureRoot:{keep:[true,"λ",9001],schema:{opaque:true}},items:[
 {type:"group",title:"Supported targets",ctime:1,opaque:{group:true},items:[
  {type:"file",path:"Notes/One.md",ctime:2,opaque:{file:[false,"Ω"]}},
  {type:"file",path:"Notes/One.md",subpath:"#Heading λ",ctime:3,opaque:{heading:true}},
  {type:"file",path:"Notes/One.md",subpath:"#^block",ctime:4,opaque:{block:true}},
  {type:"folder",path:"Notes",ctime:5,opaque:{folder:true}},
  {type:"search",query:"tag:#work",ctime:6,opaque:{search:true}},
  {type:"graph",title:"Saved local graph",options:{search:"path:Notes",showAttachments:false,showTags:true,futureGraph:{keep:[false,"λ"]}},ctime:7,opaque:{graph:true}},
  {type:"url",url:"https://example.invalid/bookmark-fixture",title:"Synthetic URL target",ctime:8,opaque:{url:true}},
  {type:"file",path:"Notes/Missing.md",title:"Missing target retained",ctime:9,opaque:{missing:true}},
  {type:"file",path:"Notes/One.md",subpath:7,title:"Malformed subpath retained",ctime:10,opaque:{malformed:true}},
  {type:"future-target",title:"Opaque future item",path:"Notes/One.md",query:"opaque query",url:"opaque URL",ctime:11,opaque:{future:[false,"中"]}},
  {type:"group",title:"Nested",ctime:12,opaque:{nested:true},items:[{type:"file",path:"Notes/One.md",title:"Duplicate native path",ctime:13},{type:"url",url:"https://example.invalid/bookmark-fixture",title:"Last URL lookup",ctime:14}]}
 ]},
 {type:"group",title:"Destination group",ctime:15,opaque:{destination:true},items:[]}
]};
export const inputs=(theme="obsidian")=>[
 ["Notes/One.md","# One Ω\r\n\r\n# Heading λ\r\n\r\nSynthetic local bookmark target #work. ^block\r\n"],
 ["Notes/Two.md","# Two\r\n\r\nUnchanged local target #work.\r\n"],
 ["Peer.md","# Independent peer Ω\r\n\r\nSaved fixture data.\r\n"],
 ["Assets/Blob.bin","\u0000\u0001Synthetic binary Ω\u0000ÿ"],
 [".obsidian/bookmarks.json",JSON.stringify(bookmarks,null,2)+"\r\n"],
 [".obsidian/app.json",JSON.stringify({markdownAutosave:false,focusNewTab:true,newFileLocation:"root",showUnsupportedFiles:true})],
 [".obsidian/appearance.json",JSON.stringify({theme})],
 [".obsidian/core-plugins.json",JSON.stringify(["file-explorer","bookmarks","graph","global-search","page-preview","command-palette","word-count","outline"])]];
