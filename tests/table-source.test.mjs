import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { EditorState, Text } from "@codemirror/state";
import { history, undo, redo, undoDepth, redoDepth, isolateHistory } from "@codemirror/commands";
const root=fileURLToPath(new URL("../",import.meta.url));
let directory, api;
before(async()=>{ directory=await mkdtemp(join(root,".runtime/table-source-tests-"));const outfile=join(directory,"module.mjs");await build({entryPoints:[join(root,"client/table-source.ts")],outfile,bundle:true,platform:"node",format:"esm",packages:"external",logLevel:"silent"});api=await import(pathToFileURL(outfile).href); });
after(async()=>{if(directory)await rm(directory,{recursive:true});});
const fixture=(ending="\n")=>"\ufeff---"+ending+"unknown: [keep, 1]"+ending+"---"+ending+"Before λ😀"+ending+ending+["| Name | Value |", "| :--- | ---: |  ","| alpha | a\\|b |", "| beta | `c\\|d` |"].join(ending)+ending+ending+"After exact  \t"+ending;
function one(source){const tables=api.tableSources(source);assert.equal(tables.length,1);return tables[0];}
function plan(source,action){const table=one(source),p=api.planTableAction(table,action);assert.ok(p,action.kind);assert.equal(p.expected,source);assert.equal(p.result.slice(0,p.from),source.slice(0,p.from));assert.equal(p.result.slice(p.from+p.insert.length),source.slice(p.to));return p;}

test("real GFM ownership retains BOM/CRLF, optional delimiters and excludes YAML, fenced and raw HTML tables",()=>{
 for(const ending of ["\n","\r\n"]){const source=fixture(ending),table=one(source);assert.equal(table.line,5);assert.equal(table.ending,ending);assert.equal(table.rows[1].cells[1].text,"a\\|b");assert.equal(table.ownerKind,"Table");assert.equal(table.columns,2);assert.deepEqual(table.alignments,["left","right"]);assert.equal(table.delimiter.after,"  ");}
 for(const wrap of [s=>"---\nvalue: |\n  "+s.replaceAll("\n","\n  ")+"\n---\n",s=>"```md\n"+s+"\n```",s=>"<div>\n"+s+"\n</div>"]){assert.equal(api.tableSources(wrap("| A | B |\n| --- | --- |\n| x | y |")).length,0);}
});
test("nested quote/list/callout table models retain actual physical container prefixes and outer owner",()=>{
 for(const [source,kind,prefix]of[["> | A | B |\n> | --- | --- |\n> | x | y |","Blockquote","> "],["- | A | B |\n  | --- | --- |\n  | x | y |","BulletList","- "],["> [!note] Rich\n>\n> | A | B |\n> | --- | --- |\n> | x | y |","Blockquote","> "],["- outer\n\n  > | A | B |\n  > | --- | --- |\n  > | x | y |","BulletList","  > "]]){const table=one(source);assert.equal(table.ownerKind,kind);assert.equal(table.rows[0].prefix,prefix);const p=plan(source,{kind:"cell",row:1,col:1,text:"λ|😀"});assert.equal(one(p.result).rows[1].cells[1].text,"λ\\|😀");assert.equal(p.result.slice(0,p.from),source.slice(0,p.from));}
});
test("a cell edit changes only its owned cell spelling and keeps other bytes and physical mixed endings",()=>{
 const source="Start\r\n| H | B |\n| --- | --- |\r\n| old  | other | \t\nEnd",p=plan(source,{kind:"cell",row:1,col:0,text:"new|text\nnext"});assert.equal(p.result,source.replace(" old  "," new\\|text<br>next  "));
});
test("cell projection matches escaped-pipe parity and exact br/code semantics without focus normalization",()=>{
 for(const [source,text]of[["a\\|b","a|b"],["a\\\\\\|b","a\\\\|b"],["a\\\\|b","a\\\\|b"],["a<br>b","a\nb"],["`a<br>b`", "`a<br>b`"],["a<BR>b","a\nb"],["a<br/>b","a<br/>b"]])assert.equal(api.tableCellText(source),text);
 for(const text of["a|b","a\\|b","a\\\\|b","one\nline\r\nlast"]){const encoded=api.tableCellSource(text);assert.ok(!encoded.includes("\n"));}
 const source=fixture(),table=one(source);assert.equal(api.planTableAction(table,{kind:"cell",row:1,col:1,text:"a|b"}),null);
});
test("unescaped pipes in code and Markdown/wiki links are structural cells, while escaped literals stay whole",()=>{
 const source="| A | B |\n| --- | --- |\n| `x|y` | [a](u|v) | [[N|Alias]] |",table=one(source);assert.equal(table.columns,6);assert.deepEqual(table.rows[1].cells.map(c=>c.text),["`x","y`","[a](u","v)","[[N","Alias]]"]);
 const p=plan(source,{kind:"cell",row:1,col:5,text:"tail"});assert.ok(p.result.includes("| `x|y` | [a](u|v) | [[N|tail |"));
});
test("ragged/overflow cells remain represented, implicit edits materialize only the owned row, projection never drops extras",()=>{
 const source="| A | B |\n| --- | --- |\n| short |\n| one | two | extra |",table=one(source);assert.equal(table.columns,3);assert.equal(table.rows[1].cells.length,1);
 const p=plan(source,{kind:"cell",row:1,col:2,text:"new"});assert.ok(p.result.includes("| short | | new |"));assert.ok(p.result.endsWith("| one | two | extra |"));
 const rendered=api.tableRenderSource(source);assert.equal(one(rendered).rows[0].cells.length,3);assert.ok(rendered.endsWith("| one | two | extra |"));assert.equal(source,"| A | B |\n| --- | --- |\n| short |\n| one | two | extra |");
});
test("alignment replaces only delimiter tokens with directional/null/center choices",()=>{
 const source=fixture("\r\n"),p=plan(source,{kind:"align",columns:[0,1],alignment:"center"});assert.equal(p.result,source.replace("| :--- | ---: |  ","| :---: | :---: |  "));
 assert.equal(api.planTableAction(one(source),{kind:"align",columns:[99],alignment:"right"}),null);
});
test("overflow alignment materializes a complete header, and append/adjacent columns follow explicit native alignment inheritance",()=>{
 const raw="| A | B |\n| :--- | ---: |\n| x | y | extra |";
 const aligned=plan(raw,{kind:"align",columns:[2],alignment:"center"});assert.equal(one(aligned.result).columns,3);assert.deepEqual(one(aligned.result).alignments,["left","right","center"]);assert.equal(one(aligned.result).rows[1].cells[2].text,"extra");
 const source=fixture();const appended=plan(source,{kind:"insert-column",index:2,row:0,alignment:null});assert.deepEqual(one(appended.result).alignments,["left","right",null]);
 const adjacent=plan(source,{kind:"insert-column",index:1,row:1,alignment:"left"});assert.deepEqual(one(adjacent.result).alignments,["left","left","right"]);
});
for(const ending of["\n","\r\n"]){
 test("row append/prepend/duplicate/move/delete preserve content/container and one owned range "+JSON.stringify(ending),()=>{
  const source="> [!note] Keep"+ending+">"+ending+"> | H | B |"+ending+"> | --- | --- |"+ending+"> | one | two |";
  let p=plan(source,{kind:"insert-row",index:0,col:1});let t=one(p.result);assert.equal(t.rows.length,3);assert.equal(t.rows[1].cells[0].text,"H");assert.equal(t.delimiter.prefix,"> ");
  p=plan(source,{kind:"insert-row",index:1,col:0,duplicate:true});t=one(p.result);assert.equal(t.rows.length,3);assert.equal(t.rows[1].cells[0].text,t.rows[2].cells[0].text);
  p=plan(source,{kind:"move-row",index:0,destination:1,col:0});assert.equal(one(p.result).rows[0].cells[0].text,"one");
  p=plan(source,{kind:"delete-row",index:0,col:0});assert.equal(one(p.result).rows[0].cells[0].text,"one");assert.ok(p.result.startsWith("> [!note] Keep"+ending));
 });
 test("columns insert/move/duplicate/delete preserve literal cells and alignment "+JSON.stringify(ending),()=>{
  const source=fixture(ending);let p=plan(source,{kind:"insert-column",index:1,row:1,duplicate:true}),t=one(p.result);assert.equal(t.columns,3);assert.equal(t.rows[1].cells[1].text,"a\\|b");assert.equal(t.rows[1].cells[2].text,"a\\|b");
  p=plan(source,{kind:"move-column",index:0,destination:1,row:1});t=one(p.result);assert.equal(t.rows[1].cells[0].text,"a\\|b");assert.deepEqual(t.alignments,["right","left"]);
  p=plan(source,{kind:"delete-column",index:0,row:1});t=one(p.result);assert.equal(t.columns,1);assert.equal(t.rows[1].cells[0].text,"a\\|b");
 });
}
test("last row/column deletion removes exactly the table without touching neighboring source",()=>{
 for(const action of[{kind:"delete-column",index:0,row:0},{kind:"delete-row",index:0,col:0}]){const source="Before\r\n\r\n| H |\r\n| --- |\r\n\r\nAfter",p=plan(source,action);assert.equal(p.deleted,true);assert.equal(p.result,"Before\r\n\r\n\r\n\r\nAfter");}
});
test("sort uses captured rendered keys, keeps header and numeric stable ordering without rewriting literal spellings",()=>{
 const source="| H |\n| --- |\n| **item10** |\n| [item2](N) |\n| `item2` |",p=plan(source,{kind:"sort",col:0,row:1,descending:false,keys:["H","item10","item2","item2"]});assert.deepEqual(one(p.result).rows.map(r=>r.cells[0].text),["H","[item2](N)","`item2`","**item10**"]);
});
test("invalid coordinates, malformed model and ambiguous data never produce a writable plan",()=>{
 const t=one(fixture());for(const action of[{kind:"cell",row:-1,col:0,text:"x"},{kind:"insert-row",index:99,col:0},{kind:"delete-column",index:2,row:0},{kind:"move-row",index:0,destination:99,col:0},{kind:"sort",row:1,col:0,descending:false,keys:[]},{kind:"align",columns:[],alignment:"left"}])assert.equal(api.planTableAction(t,action),null);
 assert.equal(api.planTableAction({...t,to:t.to-1},{kind:"cell",row:0,col:0,text:"x"}),null);
});
test("a real CM transaction applies one plan with shared isolated Undo/Redo and exact CRLF source",()=>{
 const source=fixture("\r\n"),p=plan(source,{kind:"cell",row:1,col:0,text:"λ😀|edited"});let state=EditorState.create({doc:source,extensions:[history(),EditorState.lineSeparator.of("\r\n")]}),calls=0;
 const offset=raw=>source.slice(0,raw).replaceAll("\r\n","\n").length;
 const view={get state(){return state;},dispatch(spec){calls++;state=spec.state??state.update(spec).state;}};
 view.dispatch({changes:{from:offset(p.from),to:offset(p.to),insert:Text.of(p.insert.split("\r\n"))},annotations:isolateHistory.of("full"),userEvent:"input.table"});
 assert.equal(state.sliceDoc(),p.result);assert.equal(undoDepth(state),1);assert.equal(undo(view),true);assert.equal(state.sliceDoc(),source);assert.equal(redoDepth(state),1);assert.equal(redo(view),true);assert.equal(state.sliceDoc(),p.result);assert.equal(calls,3);
});
