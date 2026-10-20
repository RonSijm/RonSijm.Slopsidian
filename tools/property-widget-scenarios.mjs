import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, unlink, rmdir } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { parseDocument } from "yaml";

const q = JSON.stringify;
const owner = '[data-property-widget-owner="true"]';
const root = owner + ' .metadata-container';
const row = name => root + ` [data-property-name=${q(name)}]`;
const value = name => row(name) + ' .metadata-property-value';
const text = name => value(name) + ' [data-property-text]';
const input = name => value(name) + ' input[data-metadata-input]';

/** Native renderer controls; date values have an explicit boundary fixture, never a calendar picker. */
export async function checkPropertyValueWidgets(tools) {
  const { directory, evaluate, command, press, wait, capture, report } = tools;
  const folder = "Property widgets", path = folder + "/Values.md", target = folder + "/Target.md", known = folder + "/Known.md";
  const body = "# Native value controls λ\r\n\r\nThe exact body 😀 and final CRLF stay unchanged.\r\n";
  const original = "\ufeff" + [
    "---", "widget_text: Original title", "widget_multiline: |-", "  First line", "  Second λ",
    "widget_number: 0x1F # retain numeric spelling", "widget_number_empty:", "widget_checkbox: false", "widget_checkbox_empty:",
    'widget_date: "2028-02-29"', "widget_date_empty:", 'widget_datetime: "2028-02-29T12:34:56"',
    'widget_datetime_offset: "2028-02-29T12:34:56+02:00"', "widget_datetime_empty:",
    `widget_wiki: "[[${target}#Destination|Shown λ]]"`, 'widget_url: "https://example.com/path?x=1"', "---", "",
  ].join("\r\n") + body;
  const targetBytes = "\ufeff# Destination\r\n\r\nA real internal link target.\r\n";
  const knownBytes = "\ufeff---\r\nwidget_text: Original suggestion\r\n---\r\n# Known value\r\n";
  const types = { widget_text: "text", widget_multiline: "text", widget_number: "number", widget_number_empty: "number", widget_checkbox: "checkbox", widget_checkbox_empty: "checkbox", widget_date: "date", widget_date_empty: "date", widget_datetime: "datetime", widget_datetime_offset: "datetime", widget_datetime_empty: "datetime", widget_wiki: "text", widget_url: "text" };
  const optional = name => readFile(join(directory, ".obsidian", name)).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  const initialTypes = await optional("types.json"), initialCore = await optional("core-plugins.json");
  const layout = await evaluate('(async()=>{await app.saveAll();await app.workspace.flushLayout();return app.workspace.getLayout()})()');
  const navigation = await evaluate('({lastFile:app.workspace.lastFile,recent:app.workspace.recentFiles.serialize()})');
  const initialDaily = await evaluate('app.core.isEnabled("daily-notes")');
  const vaultRoot = await evaluate('app.vault.rootPath');
  let begun = false, created = false, dailyPath = null, failure = null, stage = "fixture";
  const fixtureFiles = [];
  const observations = {}, checks = [];
  const pass = message => { checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const source = () => evaluate('__propertyWidgets.leaf.view.editor.getValue()');
  const pointFor = selector => evaluate(`(async()=>{const p=__propertyWidgets;let prior=null,stable=0;const samples=[];for(let frame=0;frame<120;frame++){const control=document.querySelector(${q(selector)});if(!control||!p.leaf.view.containerEl.contains(control)||p.leaf.view.file?.path!==${q(path)})throw Error("The requested widget click lost its owned source");if(frame===0)control.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});await new Promise(requestAnimationFrame);const bounds=control.getBoundingClientRect(),x=bounds.left+bounds.width/2,y=bounds.top+bounds.height/2,hit=document.elementFromPoint(x,y),scroll=[];for(let n=control.parentElement;n;n=n.parentElement)scroll.push([n.scrollTop,n.scrollLeft]);const shape=JSON.stringify([bounds.left,bounds.top,bounds.width,bounds.height,scroll]),reachable=control.checkVisibility()&&!control.disabled&&bounds.width>0&&bounds.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&(hit===control||control.contains(hit));stable=reachable&&shape===prior?stable+1:reachable?1:0;prior=shape;samples.push({frame,stable,reachable,bounds:bounds.toJSON(),hit:hit?.closest('[data-property-name]')?.dataset.propertyName??null});if(samples.length>8)samples.shift();if(stable>=3){p.pointer={control,selector:${q(selector)},expectedName:control.closest('[data-property-name]')?.dataset.propertyName??null,samples,events:[]};return {x,y}}}throw Error("The exact widget click never reached stable unobscured geometry")})()`);
  const click = async (selector, modifiers=0) => {
    const point = await pointFor(selector);
    await command("Input.dispatchMouseEvent", { type:"mouseMoved",...point,modifiers });
    await evaluate(`(()=>{const p=__propertyWidgets,c=p.pointer.control,r=c.getBoundingClientRect(),hit=document.elementFromPoint(${point.x},${point.y});if(c!==document.querySelector(${q(selector)})||!c.isConnected||!(hit===c||c.contains(hit))||Math.abs(r.left+r.width/2-${point.x})>.25||Math.abs(r.top+r.height/2-${point.y})>.25)throw Error("The owned widget pointer moved before mousedown")})()`);
    await command("Input.dispatchMouseEvent", { type:"mousePressed",...point,button:"left",clickCount:1,modifiers });
    await command("Input.dispatchMouseEvent", { type:"mouseReleased",...point,button:"left",clickCount:1,modifiers });
    await evaluate('(()=>{const p=__propertyWidgets;if(p.pointer){(p.pointers??=[]).push({selector:p.pointer.selector,expectedName:p.pointer.expectedName,samples:p.pointer.samples,events:p.pointer.events});p.pointer=null}})()');
  };
  const settle = async () => {
    await wait('!app.core.busy&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)', "the ordinary source queue finishes");
    await evaluate('app.saveAll()');
  };
  const fill = async (selector, next) => { await click(selector); await wait(`document.activeElement===document.querySelector(${q(selector)})`,"the exact requested value control is focused before typing");await press("a", "KeyA", 65, 2); if (next === "") await press("Backspace", "Backspace", 8); else await command("Input.insertText", { text: next }); };
  const shiftLineBreak = async () => {
    // Unlike rawKeyDown alone, keyDown with the editing character runs Chromium's native default action.
    await command("Input.dispatchKeyEvent", { type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,modifiers:8,text:"\r",unmodifiedText:"\r" });
    await command("Input.dispatchKeyEvent", { type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,modifiers:8 });
  };
  const open = async () => {
    await evaluate(`(async()=>{const p=__propertyWidgets;await p.leaf.openFile(app.vault.getFileByPath(${q(path)}));app.workspace.setActiveLeaf(p.leaf,{focus:false});p.leaf.view.setEditingMode("live-preview",false);p.leaf.view.containerEl.dataset.propertyWidgetOwner="true"})()`);
    await wait(`app.workspace.getActiveFile()?.path===${q(path)}&&document.querySelector(${q(root)})?.dataset.propertyCount==="13"`, "all owned real widget rows are ready");
  };
  const checkpoint = async () => {
    await settle();
    return evaluate(`(()=>{const p=__propertyWidgets,v=p.leaf.view,e=v.editor,m=app.plugins.modules["@codemirror/commands"],at=e.getValue().indexOf("The exact body")+8;if(at<8)throw Error("Missing owned source caret landmark");const prefix=e.getValue().slice(0,at).split("\\r\\n");e.setCursor({line:prefix.length-1,ch:prefix.at(-1).length});p.checkpoint={view:v,file:v.file,session:v.session,editor:e,cm:e.cm,doc:e.cm.state.doc,selection:e.cm.state.selection,saved:v.session.document,text:e.getValue(),bodyOffset:at-(e.getValue().length-${body.length}),undo:m.undoDepth(e.cm.state),redo:m.redoDepth(e.cm.state)};return {text:e.getValue(),undo:p.checkpoint.undo,redo:p.checkpoint.redo}})()`);
  };
  const unchanged = async () => {
    assert.equal(await evaluate('(()=>{const p=__propertyWidgets,c=p.checkpoint,e=p.leaf.view.editor,m=app.plugins.modules["@codemirror/commands"];return e===c.editor&&e.cm===c.cm&&e.cm.state.doc===c.doc&&p.leaf.view.session.document===c.saved&&e.cm.state.selection.eq(c.selection)&&e.getValue()===c.text&&m.undoDepth(e.cm.state)===c.undo&&m.redoDepth(e.cm.state)===c.redo})()'), true, "passive/cancelled widget interaction preserves the real source document, caret and history");
    assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + (await source()));
  };
  const withoutProperty = (source, name) => {
    assert.match(name, /^widget_[a-z_]+$/); assert.equal(source.replaceAll("\r\n", "").includes("\n"), false);
    const headerStart = source.indexOf("\r\n") + 2, headerEnd = source.indexOf("\r\n---\r\n", headerStart);
    assert.ok(headerStart > 1 && headerEnd > headerStart);
    const document = parseDocument(source.slice(headerStart, headerEnd), { keepSourceTokens: true });
    assert.deepEqual(document.errors, []);
    const pairs = document.contents.items.filter(pair => pair.key?.value === name); assert.equal(pairs.length, 1);
    const pair = pairs[0], from = headerStart + pair.key.range[0], lineEnd = source.indexOf("\r\n", from) + 2;
    const to = Math.max(lineEnd, headerStart + (pair.value?.range?.[2] ?? pair.key.range[2]));
    assert.equal(source.slice(from, from + name.length + 1), name + ":"); assert.ok(source.slice(0, from).endsWith("\r\n"));
    assert.ok(lineEnd > from && to > from && to <= headerEnd + 2);
    return source.slice(0, from) + "# owned value omitted\r\n" + source.slice(to);
  };
  const assertEditOwner = async (expected, restored) => {
    const proof = await evaluate(`(()=>{const p=__propertyWidgets,c=p.checkpoint,v=p.leaf.view,e=v.editor,selection=e.cm.state.selection.main,raw=e.getValue().length-${body.length}+c.bodyOffset,prefix=e.getValue().slice(0,raw).split("\\r\\n"),at=e.posToOffset({line:prefix.length-1,ch:prefix.at(-1).length});return {view:v===c.view,file:v.file===c.file,session:v.session===c.session,editor:e===c.editor,cm:e.cm===c.cm,registered:app.workspace.getLeafById(p.leaf.id)===p.leaf&&app.workspace.sessions.get(v.file.path)===v.session,source:e.getValue()===${q(expected)},caret:selection.anchor===at&&selection.head===at,restoredSelection:e.cm.state.selection.eq(c.selection),restoredDoc:e.cm.state.doc===c.doc}})()`);
    for (const key of ["view","file","session","editor","cm","registered","source","caret"]) assert.equal(proof[key], true, key + " survives the guarded value edit/Undo");
    if (restored) assert.equal(proof.restoredSelection, true, "Undo restores the exact prior caret");
    return proof;
  };
  const undoEdit = async (before, name) => {
    await settle();
    const changed = await source(); assert.notEqual(changed, before.text);
    assert.ok(changed.endsWith(body));
    assert.equal(withoutProperty(changed,name),withoutProperty(before.text,name),"all bytes outside the deliberately edited property stay exact while the edit is saved");
    if (name === "widget_number") assert.ok(changed.includes("# retain numeric spelling\r\n"));
    const acceptedOwner = await assertEditOwner(changed, false);
    assert.equal(await evaluate('app.plugins.modules["@codemirror/commands"].undoDepth(__propertyWidgets.leaf.view.editor.cm.state)'), before.undo + 1, "one deliberate value change is one shared Undo transaction");
    assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + changed);
    await evaluate('__propertyWidgets.leaf.view.editor.undo()');
    await wait(`__propertyWidgets.leaf.view.editor.getValue()===${q(before.text)}`, "one shared Undo restores exact original source");
    await settle(); assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + before.text);
    const undoOwner = await assertEditOwner(before.text, true);
    (observations.edits ??= []).push({ name, acceptedOwner, undoOwner, exactUnrelatedBytes: true, physicalBomCrlf: true });
    assert.equal(await readFile(join(directory, target), "utf8"), targetBytes);
    assert.equal(await readFile(join(directory, known), "utf8"), knownBytes);
    return changed;
  };
  const rowFocused = async name => wait(`document.activeElement===document.querySelector(${q(row(name))})`, "the ordinary value gesture returns focus to its row");
  const modifiedClick = click;
  const nativeDateValue = async (name, next) => {
    await evaluate(`(()=>{const control=document.querySelector(${q(input(name))});if(!control||!["date","datetime-local"].includes(control.type))throw Error("Wrong native date boundary control");control.focus({preventScroll:true})})()`);
    await evaluate(`(()=>{const control=document.querySelector(${q(input(name))}),p=__propertyWidgets;if(!control||control!==document.activeElement||!["date","datetime-local"].includes(control.type))throw Error("Wrong native date boundary owner");p.boundary="date-value";try{control.value=${q(next)};control.dispatchEvent(new Event("input",{bubbles:true}));control.dispatchEvent(new Event("change",{bubbles:true}));}finally{p.boundary=null}})()`);
  };
  report.propertyValueWidgets = { status: "running", path, nativeCalendarPicker: false, nativeDateValueBoundaryFixture: true, physicalClipboard: false, checks, observations };
  try {
    await mkdir(join(directory, folder)); created = true;
    await writeFile(join(directory, path), original, { flag: "wx" }); fixtureFiles.push(path);
    await writeFile(join(directory, target), targetBytes, { flag: "wx" }); fixtureFiles.push(target);
    await writeFile(join(directory, known), knownBytes, { flag: "wx" }); fixtureFiles.push(known);
    await evaluate('(()=>{if(globalThis.__propertyWidgets)throw Error("Property widget fixture already owned");const w=app.workspace,m=app.plugins.modules["@codemirror/commands"];globalThis.__propertyWidgets={root:app.vault.rootPath,types:JSON.stringify(app.metadataTypeManager.document.data),restoreTree:w.snapshotTree(),existing:w.leaves().filter(leaf=>leaf.view.file).map(leaf=>{const v=leaf.view,e=v.editor;return {leaf,view:v,session:v.session,text:e?.getValue(),file:v.file,editor:e,doc:e?.cm.state.doc,selection:e?.cm.state.selection,saved:v.session?.document,undo:e?m.undoDepth(e.cm.state):null,redo:e?m.redoDepth(e.cm.state):null}}),leaf:w.getLeaf("tab")}})()'); begun = true;
    await evaluate(`(async()=>{await app.vault.refresh();await app.metadataCache.refresh();for(const [name,type]of Object.entries(${q(types)}))await app.metadataTypeManager.setType(name,type)})()`);
    await open(); await settle();
    await evaluate('(()=>{const p=__propertyWidgets;p.abort=new AbortController();p.events=[];for(const type of ["keydown","keyup","beforeinput","input","change","mousedown","mouseup","click","paste","focusin","focusout"])document.addEventListener(type,event=>{if(!event.target.closest?.("[data-property-widget-owner=true] .metadata-container"))return;const control=event.target.closest?.("[data-metadata-input]"),name=event.target.closest?.("[data-property-name]")?.dataset.propertyName??null;p.events.push({event,type,trusted:event.isTrusted,key:event.key??null,name,input:control?.tagName??null,inputType:control?.type??null,inputEventType:event.inputType??null,data:typeof event.data==="string"?event.data:null,html:["beforeinput","input"].includes(type)?control?.innerHTML??null:null,ctrl:event.ctrlKey===true,shift:event.shiftKey===true,meta:event.metaKey===true,alt:event.altKey===true,boundary:p.boundary??null,related:event.relatedTarget?.closest?.("[data-property-name]")?.dataset.propertyName??null});if(p.pointer&&["mousedown","mouseup","click"].includes(type))p.pointer.events.push({type,trusted:event.isTrusted,name,onControl:event.composedPath().includes(p.pointer.control),x:event.clientX,y:event.clientY})},{capture:true,signal:p.abort.signal})})()');
    stage = "ordinary control structure";
    observations.controls = await evaluate(`(()=>{const root=document.querySelector(${q(root)});return [...root.querySelectorAll('.metadata-property')].map(row=>{const value=row.querySelector('.metadata-property-value'),control=value.querySelector('[data-metadata-input]');return {name:row.dataset.propertyName,type:value.dataset.propertyType,tag:control?.tagName,className:control?.className??null,inputType:control?.type??null,text:control?.textContent??null,value:control?.value??null,editable:control?.getAttribute('contenteditable')??null,multiline:control?.getAttribute('aria-multiline')??null,step:control?.step??null,inputMode:control?.inputMode??null,max:control?.max??null,indeterminate:control?.indeterminate??null,link:Boolean(value.querySelector('[data-property-text-link]')),permanentEdit:value.querySelectorAll('.metadata-value-edit').length}})})()`);
    const byName = name => observations.controls.find(row => row.name === name);
    for (const name of ["widget_text", "widget_multiline"]) { assert.equal(byName(name).tag, "DIV"); assert.equal(byName(name).editable, "true"); assert.equal(byName(name).multiline, "true"); assert.equal(byName(name).permanentEdit, 0); }
    assert.equal(byName("widget_multiline").text, "First line\nSecond λ");
    assert.equal(byName("widget_number").inputType, "number"); assert.equal(byName("widget_number").value, "31"); assert.equal(byName("widget_number").step, "any"); assert.equal(byName("widget_number").inputMode, "decimal");
    assert.match(byName("widget_number").className, /\bmetadata-input-number\b/);
    assert.equal(byName("widget_date").inputType, "date"); assert.equal(byName("widget_date").max, "9999-12-31");
    assert.equal(byName("widget_datetime").inputType, "datetime-local"); assert.equal(byName("widget_datetime").max, "9999-12-31T23:59");
    assert.match(byName("widget_date").className, /\bmetadata-input-text\b/); assert.match(byName("widget_date").className, /\bmod-date\b/);
    assert.match(byName("widget_datetime").className, /\bmetadata-input-text\b/); assert.match(byName("widget_datetime").className, /\bmod-datetime\b/);
    assert.equal(byName("widget_checkbox_empty").inputType, "checkbox"); assert.equal(byName("widget_checkbox_empty").indeterminate, true);
    for (const name of ["widget_wiki", "widget_url"]) assert.equal(byName(name).link, true);
    await capture?.("property-widgets-controls");
    pass("Ordinary Properties uses one multiline contenteditable Text surface, native decimal/date/local-time inputs, a mixed null checkbox and link display with pencil controls, without permanent Edit text buttons.");

    stage = "source-safe passive and cancel behavior";
    await checkpoint();
    for (const name of ["widget_text", "widget_multiline"]) {
      stage="source-safe passive Text cancel: "+name; await click(text(name));
      await wait(`document.activeElement===document.querySelector(${q(text(name))})`,"the exact requested Text control is focused before Escape");
      const popup=await evaluate(`(()=>{const c=document.querySelector(${q(text(name))}),list=document.getElementById(c.getAttribute('aria-controls'));return {name:${q(name)},open:c.getAttribute('aria-expanded')==='true',hidden:list?.hidden,items:list?.children.length??0,focused:c===document.activeElement}})()`);
      (observations.passiveText??=[]).push(popup);await press("Escape","Escape",27);
      if(popup.open){await wait(`document.activeElement===document.querySelector(${q(text(name))})&&document.activeElement.getAttribute('aria-expanded')==='false'`,"Escape first closes its actual value suggestions without leaving the field");await press("Escape","Escape",27);}
      await rowFocused(name);
    }
    for (const name of ["widget_number", "widget_date", "widget_datetime", "widget_datetime_offset"]) { stage="source-safe passive native cancel: "+name; await evaluate(`document.querySelector(${q(input(name))}).focus({preventScroll:true})`); await wait(`document.activeElement===document.querySelector(${q(input(name))})`,"the exact requested native control is focused before Escape");await press("Escape", "Escape", 27); await rowFocused(name); }
    await unchanged(); assert.equal(await source(), original.slice(1));
    pass("Focusing and cancelling the actual native controls preserves radix spelling, quoted local/offset seconds, multiline block style, comments, BOM, CRLF, source caret and shared history exactly.");

    stage = "single-line Text Enter";
    let before = await checkpoint(); await fill(text("widget_text"), "Explicit λ"); await press("Enter", "Enter", 13);
    await wait('app.properties.values(__propertyWidgets.leaf.view.file).widget_text==="Explicit λ"', "the real Text control saves on Enter"); await rowFocused("widget_text"); await undoEdit(before,"widget_text");
    pass("Text Enter saves through the real source queue, restores row focus and produces one exact shared Undo step.");

    stage = "Shift Enter multiline Text";
    before = await checkpoint(); await fill(text("widget_text"), "Original");
    await wait(`(()=>{const c=document.querySelector(${q(text("widget_text"))}),list=document.getElementById(c.getAttribute('aria-controls'));return c===document.activeElement&&c.getAttribute('aria-expanded')==='true'&&list&&!list.hidden&&[...list.children].some(item=>item.dataset.propertyValueChoice==='Original suggestion')})()`,"the actual known-value completion is open before Shift Enter");
    observations.openCompletion=await evaluate(`(()=>{const c=document.querySelector(${q(text("widget_text"))}),list=document.getElementById(c.getAttribute('aria-controls'));return {focused:c===document.activeElement,open:c.getAttribute('aria-expanded')==='true',items:[...list.children].map(item=>item.dataset.propertyValueChoice)}})()`);
    await shiftLineBreak();
    // Chromium retains a separate final LF as an editing placeholder. Typing must replace it,
    // while the value layer counts only the deliberate break and leaves native editing DOM intact.
    await wait(`(()=>{const c=document.querySelector(${q(text("widget_text"))}),s=c.ownerDocument.getSelection(),tail=c.lastChild;return c===document.activeElement&&c.textContent==="Original\\n\\n"&&tail?.nodeType===3&&tail.textContent==="\\n"&&s?.isCollapsed&&s.anchorNode===tail&&s.anchorOffset===0&&s.focusNode===tail&&s.focusOffset===0})()`,"native Shift Enter retains its separate trailing editing placeholder and live caret without accepting completion");
    observations.nativeLineBreak = await evaluate(`(()=>{const c=document.querySelector(${q(text("widget_text"))}),s=c.ownerDocument.getSelection();return {raw:c.textContent,nodes:[...c.childNodes].map(n=>({type:n.nodeType,text:n.textContent})),collapsed:s.isCollapsed,anchorInTrailingPlaceholder:s.anchorNode===c.lastChild,anchorOffset:s.anchorOffset,focused:c===document.activeElement}})()`);
    assert.equal(await source(), before.text); await command("Input.insertText", { text: "Line two λ" });
    await wait(`document.querySelector(${q(text("widget_text"))}).textContent==="Original\\nLine two λ"`,"native subsequent typing replaces only the trailing placeholder and preserves exactly one deliberate break");
    assert.equal(await source(), before.text); await capture?.("property-widgets-multiline-draft"); await press("Enter", "Enter", 13);
    await wait('app.properties.values(__propertyWidgets.leaf.view.file).widget_text==="Original\\nLine two λ"', "Shift Enter edits the same multiline surface before Enter commits"); await rowFocused("widget_text"); await undoEdit(before,"widget_text");
    pass("Shift+Enter inserts a real line break in the same Text control; only unmodified Enter commits the multiline value, with exact shared Undo and no separate editor.");

    stage = "middle multiline insertion position";
    before = await checkpoint(); await fill(text("widget_text"), "Alpha Omega"); await press("Home", "Home", 36);
    for (let index=0;index<5;index++) await press("ArrowRight", "ArrowRight", 39);
    await shiftLineBreak(); await command("Input.insertText", { text: "Middle" }); assert.equal(await source(), before.text); await press("Enter", "Enter", 13);
    await wait('app.properties.values(__propertyWidgets.leaf.view.file).widget_text==="Alpha\\nMiddle Omega"', "real middle Shift Enter retains the insertion position after native BR normalization"); await rowFocused("widget_text"); await undoEdit(before,"widget_text");
    pass("Real keyboard insertion in the middle of Text preserves the live caret through native multiline DOM normalization and commits the exact intended value in one shared Undo step.");

    stage = "bounded plain-text paste and live insertion position";
    before = await checkpoint(); await fill(text("widget_text"), "Alpha Omega"); await press("Home", "Home", 36);
    for (let index=0;index<5;index++) await press("ArrowRight", "ArrowRight", 39);
    observations.textPaste = await evaluate(`(()=>{const control=document.querySelector(${q(text("widget_text"))}),data=new DataTransfer(),p=__propertyWidgets;if(control!==document.activeElement)throw Error("Text paste lost its owned control");data.setData("text/plain","<b>plain</b>\\n");data.setData("text/html","<b>rich</b><i>formatted</i>");const event=new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData:data});p.boundary="text-clipboard";try{control.dispatchEvent(event)}finally{p.boundary=null}return {prevented:event.defaultPrevented,synthetic:!event.isTrusted,richNodes:control.querySelectorAll("img,script,b,i").length,physicalClipboard:false}})()`);
    assert.equal(observations.textPaste.prevented, true); assert.equal(observations.textPaste.synthetic, true); assert.equal(observations.textPaste.richNodes, 0); await command("Input.insertText", { text: "After" }); assert.equal(await source(), before.text); await press("Enter", "Enter", 13);
    await wait('app.properties.values(__propertyWidgets.leaf.view.file).widget_text==="Alpha<b>plain</b>\\nAfter Omega"', "bounded plain-text paste preserves literal characters and the live insertion position"); await rowFocused("widget_text"); await undoEdit(before,"widget_text");
    pass("A bounded ClipboardEvent inserts only literal plain text at the live caret, ignores rich HTML and preserves subsequent typing position; no operating-system clipboard is touched.");

    stage = "edited Text blur and Escape";
    before = await checkpoint(); await fill(text("widget_text"), "Edited with spaces  "); await click(row("widget_number") + ' .metadata-property-key-input');
    await wait('app.properties.values(__propertyWidgets.leaf.view.file).widget_text==="Edited with spaces"', "a genuinely edited Text blur trims the trailing spaces"); await undoEdit(before,"widget_text");
    await checkpoint(); await fill(text("widget_multiline"), "Cancelled multiline draft"); await press("Escape", "Escape", 27); await rowFocused("widget_multiline"); await unchanged();
    pass("A genuine Text edit trims trailing whitespace on blur, while Escape restores a multiline draft and returns row focus without changing source or history.");

    stage = "clear-to-null ordinary values";
    observations.cleared = [];
    for (const [name, kind] of [["widget_text", "text"], ["widget_number", "number"], ["widget_date", "date"], ["widget_datetime", "datetime"]]) {
      before = await checkpoint();
      if (kind === "text") await fill(text(name), ""); else if (kind === "number") await fill(input(name), ""); else await nativeDateValue(name, "");
      assert.equal(await source(), before.text, "typing or the bounded date value alone does not commit before Enter/blur");
      await press("Enter", "Enter", 13); await wait(`app.properties.values(__propertyWidgets.leaf.view.file)[${q(name)}]===null`, "clearing the ordinary " + kind + " writes null"); await rowFocused(name);
      const saved = await undoEdit(before,name); observations.cleared.push({ name, kind, source: saved });
    }
    pass("Explicit clearing of Text, Number, Date and DateTime writes null through one guarded value transaction each; Undo restores every original scalar spelling and comment.");

    stage = "decimal Number save and precision refusal";
    before = await checkpoint(); await fill(input("widget_number"), "12.5"); await press("Enter", "Enter", 13); await wait('app.properties.values(__propertyWidgets.leaf.view.file).widget_number===12.5', "the actual decimal Number input saves"); await rowFocused("widget_number"); await undoEdit(before,"widget_number");
    await checkpoint(); await fill(input("widget_number"), "1.0000000000000001"); await press("Enter", "Enter", 13); await wait(`Boolean(document.querySelector(${q(row("widget_number") + ' .metadata-property-error')})?.textContent)`, "precision-losing decimal is refused locally");
    assert.equal(await evaluate(`document.activeElement===document.querySelector(${q(input("widget_number"))})`), true, "a refused value remains in its editable field");
    assert.equal(await source(), before.text); await capture?.("property-widgets-number-error"); await press("Escape", "Escape", 27); await rowFocused("widget_number"); await unchanged();
    assert.equal(await evaluate(`document.querySelector(${q(input("widget_number"))}).value`), "31"); assert.equal(await evaluate(`document.querySelector(${q(row("widget_number") + ' .metadata-property-error')}).textContent`), "");
    pass("Native Number presentation is decimal while untouched hexadecimal source stays exact; deliberate decimal edits save once and precision-losing decimals refuse locally without a source edit.");

    stage = "Date and local DateTime save";
    for (const [name, next, expected] of [["widget_date", "2028-03-01", "2028-03-01"], ["widget_datetime", "2028-03-01T09:45", "2028-03-01T09:45:00"]]) {
      before = await checkpoint(); await nativeDateValue(name, next); assert.equal(await source(), before.text); await press("Enter", "Enter", 13);
      await wait(`app.properties.values(__propertyWidgets.leaf.view.file)[${q(name)}]===${q(expected)}`, "the native date boundary is saved through the actual Enter handler"); await rowFocused(name); await undoEdit(before,name);
    }
    pass("Native Date and DateTime inputs use their actual production dirty/validity/Enter routes and guarded shared Undo; explicit value-boundary fixtures avoid opening any system calendar.");

    stage = "indeterminate null Checkbox";
    before = await checkpoint(); await click(input("widget_checkbox_empty")); await wait('app.properties.values(__propertyWidgets.leaf.view.file).widget_checkbox_empty===true', "a trusted mixed-checkbox click saves true");
    assert.equal(await evaluate(`document.querySelector(${q(input("widget_checkbox_empty"))}).indeterminate`), false); await undoEdit(before,"widget_checkbox_empty");
    await wait(`document.querySelector(${q(input("widget_checkbox_empty"))})?.indeterminate===true`, "Undo restores the actual null mixed-checkbox projection");
    pass("A trusted null-checkbox click clears its mixed state and saves true once; one shared Undo restores the original null source and indeterminate native control.");

    stage = "link projection and pencil editing";
    observations.links = [];
    for (const name of ["widget_wiki", "widget_url"]) {
      before = await checkpoint(); const edit = value(name) + ' [data-property-text-edit]';
      if (name === "widget_wiki") {
        const anchor = value(name) + ' .metadata-link-inner a';
        await evaluate(`document.querySelector(${q(anchor)}).focus({preventScroll:true})`);
        await wait(`document.activeElement===document.querySelector(${q(anchor)})`, "the actual link anchor owns the native keyboard entry point");
        await press("Tab","Tab",9);
        await wait(`document.activeElement===document.querySelector(${q(edit)})&&Number(getComputedStyle(document.activeElement).opacity)>.8`, "the real keyboard-focused edit pencil is visibly discoverable");
        observations.linkKeyboard = await evaluate('({focused:document.activeElement.matches("[data-property-text-edit]"),opacity:Number(getComputedStyle(document.activeElement).opacity),outline:getComputedStyle(document.activeElement).outlineStyle})');
        await press("Enter","Enter",13);
      } else {
        const point = await pointFor(edit);
        await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
        await wait(`(()=>{const p=__propertyWidgets,control=document.querySelector(${q(edit)}),bounds=control?.getBoundingClientRect(),hit=document.elementFromPoint(${point.x},${point.y});p.linkHover={hovered:Boolean(control?.matches(':hover')),focused:document.activeElement===control,opacity:control?Number(getComputedStyle(control).opacity):null,retained:control===p.pointer?.control,point:${q(point)},bounds:bounds?.toJSON()??null,hit:{same:hit===control,within:Boolean(control?.contains(hit)),tag:hit?.tagName??null,name:hit?.closest('[data-property-name]')?.dataset.propertyName??null,html:hit?.outerHTML.slice(0,240)??null},samples:p.pointer?.samples??[]};return p.linkHover.retained&&p.linkHover.hovered&&p.linkHover.opacity>.8})()`, "the same owned link pencil is actually hovered and visibly opaque");
        observations.linkPointer = await evaluate("__propertyWidgets.linkHover");
        assert.equal(observations.linkPointer.hovered, true); assert.equal(observations.linkPointer.focused, false);
        await click(edit);
      }
      await wait(`document.activeElement===document.querySelector(${q(text(name))})`, "the original link pencil opens its one Text surface");
      observations.links.push(await evaluate(`(()=>{const control=document.querySelector(${q(text(name))});return {name:${q(name)},value:control.textContent,focused:control===document.activeElement}})()`));
      const popupOpen = await evaluate(`document.querySelector(${q(text(name))}).getAttribute('aria-expanded')==='true'`);
      await press("Escape", "Escape", 27);
      if (popupOpen) {
        await wait(`document.activeElement===document.querySelector(${q(text(name))})&&document.activeElement.getAttribute('aria-expanded')==='false'`, "Escape closes the link completion while preserving its owned field");
        await press("Escape", "Escape", 27);
      }
      await rowFocused(name); await unchanged();
    }
    before = await checkpoint(); await click(value("widget_wiki") + ' [data-property-text-edit]'); await fill(text("widget_wiki"), "Literal replacement"); await press("Enter", "Enter", 13);
    await wait('app.properties.values(__propertyWidgets.leaf.view.file).widget_wiki==="Literal replacement"', "pencil editing uses the ordinary guarded Text save"); await rowFocused("widget_wiki"); await undoEdit(before,"widget_wiki");
    pass("Wiki and HTTPS values project as links; their actual pencil opens the same owned Text editor, Escape restores link display without a write, and an explicit replacement has one exact Undo.");

    stage = "conditional chosen-date daily link";
    await checkpoint();
    if (await evaluate('app.core.isEnabled("daily-notes")')) await evaluate('app.core.setEnabled("daily-notes",false)');
    await evaluate('__propertyWidgets.leaf.view.metadataEditor.render(true)');
    assert.equal(await evaluate(`Boolean(document.querySelector(${q(value("widget_date") + ' [data-property-daily-note]')})?.checkVisibility())`), false);
    await unchanged();
    await evaluate('app.core.setEnabled("daily-notes",true)');
    await evaluate('__propertyWidgets.leaf.view.metadataEditor.render(true)');
    await wait(`Boolean(document.querySelector(${q(value("widget_date") + ' [data-property-daily-note]')}))`, "an enabled daily-notes plugin exposes the chosen-date action");
    const daily = await evaluate('(()=>{const s=app.core.state("daily-notes").settings,m=app.plugins.modules.obsidian.moment,folder=s.folder?app.vault.getFolderByPath(s.folder):app.fileManager.getNewFileParent("");if(!folder)throw Error("The actual configured daily parent is missing");const parent=folder.path==="/"?"":folder.path;return {path:(parent?parent+"/":"")+m("2028-02-29","YYYY-MM-DD",true).format(s.format||"YYYY-MM-DD").trim()+".md",enabled:app.core.isEnabled("daily-notes")}})()');
    const resolved = resolve(directory, daily.path); assert.ok(resolved.startsWith(resolve(directory) + sep));
    await writeFile(resolved, "# Chosen day\r\n", { flag: "wx" }); dailyPath = daily.path; await evaluate('app.vault.refresh()');
    await modifiedClick(value("widget_date") + ' [data-property-daily-note]', 2);
    await wait(`app.workspace.getActiveFile()?.path===${q(dailyPath)}&&app.workspace.activeLeaf!==__propertyWidgets.leaf`, "trusted Ctrl click opens the chosen day in another actual tab");
    const dailyLeafId = await evaluate('app.workspace.activeLeaf.id');
    assert.equal(await evaluate(`__propertyWidgets.leaf.view.file.path===${q(path)}&&__propertyWidgets.leaf.view.editor.getValue()===${q(original.slice(1))}`), true);
    await press("w", "KeyW", 87, 2); await wait(`!app.workspace.getLeafById(${q(dailyLeafId)})`, "trusted close removes only the modifier-created daily tab");
    await evaluate('app.workspace.setActiveLeaf(__propertyWidgets.leaf,{focus:false})'); await unchanged();
    await click(value("widget_date") + ' [data-property-daily-note]'); await wait(`app.workspace.getActiveFile()?.path===${q(dailyPath)}`, "the actual Date link opens its configured chosen day, not today");
    assert.equal(await readFile(join(directory, path), "utf8"), original); observations.daily = { chosenDate: "2028-02-29", path: dailyPath, actual: await evaluate('app.workspace.getActiveFile().path'), modifierTab: dailyLeafId, originalOwnerPreserved: true };
    await open(); await capture?.("property-widgets-links");
    pass("The real Date link opens the property's configured leap day in the current tab or a trusted Ctrl-click new tab; the original source owner is preserved and it does not open today's note.");

    stage = "narrow widget layout";
    await evaluate(`document.querySelector(${q(root)}).style.width="230px"`); await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    observations.narrow = await evaluate(`(()=>{const root=document.querySelector(${q(root)});return [...root.querySelectorAll('.metadata-property')].map(row=>{const value=row.querySelector('.metadata-property-value');return {name:row.dataset.propertyName,row:row.getBoundingClientRect().toJSON(),value:value.getBoundingClientRect().toJSON(),scroll:value.scrollWidth,width:value.clientWidth}})})()`);
    for (const r of observations.narrow) { assert.ok(r.value.right <= r.row.right + 1, r.name + " remains within its narrow row"); assert.ok(r.scroll <= r.width + 1, r.name + " has no internal horizontal overflow"); }
    await capture?.("property-widgets-narrow");
    await evaluate(`document.querySelector(${q(row("widget_url"))}).scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"})`);
    await capture?.("property-widgets-narrow-links"); await evaluate(`document.querySelector(${q(root)}).style.removeProperty("width")`);
    assert.equal(await source(), original.slice(1)); assert.equal(await readFile(join(directory, path), "utf8"), original);
    pass("All ordinary widget types remain inside the actual narrow Properties column without horizontal overflow, and the complete exercise returns the exact original BOM/CRLF note bytes.");
    observations.events = await evaluate('__propertyWidgets.events.map(({event,...data})=>({...data,preventedAfterDispatch:event.defaultPrevented}))');
    observations.pointers = await evaluate('__propertyWidgets.pointers');
    assert.ok(observations.events.some(event => event.type === "input" && event.input === "DIV" && event.trusted));
    assert.ok(observations.events.some(event => event.type === "input" && event.input === "DIV" && event.inputEventType === "insertLineBreak" && event.trusted));
    assert.ok(observations.events.some(event => event.type === "keydown" && event.key === "Enter" && event.inputType === "date" && event.trusted));
    assert.ok(observations.events.some(event => event.type === "change" && event.inputType === "checkbox" && event.trusted));
    assert.ok(observations.events.some(event => event.type === "click" && event.name === "widget_date" && event.ctrl && event.trusted));
    assert.ok(observations.events.filter(event => ["mousedown","click","keydown"].includes(event.type)).every(event => event.trusted));
    assert.ok(observations.events.filter(event => !event.trusted).every(event => ["date-value","text-clipboard"].includes(event.boundary)));
    report.propertyValueWidgets = { ...report.propertyValueWidgets, status: "passed", canonicalTextControl: true, multilineKeyboard: true, completionOpenShiftEnter: true, nativeLineBreak: true, caretAfterMultiline: true, plainTextPaste: true, linkProjection: true, keyboardLinkEdit: true, sourceSafeNoOp: true, clearToNull: true, typedNumber: true, typedDate: true, typedDateTime: true, indeterminateCheckbox: true, rowFocus: true, exactUndo: true, chosenDailyNote: true, dailyModifierTab: true, sourcePrecision: true };
  } catch (error) {
    failure = error;
    report.propertyValueWidgetsFailure = { stage, error: String(error?.stack ?? error), state: await evaluate(`(()=>{const p=globalThis.__propertyWidgets,v=p?.leaf?.view;return {file:v?.file?.path,source:v?.editor?.getValue(),rows:v?.metadataEditor?.rendered.map(row=>({name:row.entry.key,value:row.entry.value,draft:row.hasDraft?.(),html:row.valueEl.outerHTML})),focused:document.activeElement?.outerHTML,events:p?.events?.map(({event,...data})=>({...data,preventedAfterDispatch:event.defaultPrevented})),pointers:p?.pointers,linkHover:p?.linkHover??null,pendingPointer:p?.pointer?{selector:p.pointer.selector,expectedName:p.pointer.expectedName,samples:p.pointer.samples,events:p.pointer.events}:null,errors:document.querySelector('#client-errors')?.textContent}})()`).catch(error => ({ unavailable: String(error) })) };
    await capture?.("property-widgets-precleanup-failure").catch(error => { report.propertyValueWidgetsFailure.captureError = String(error); });
  } finally {
    const cleanup = [];
    if (begun) {
      try { await evaluate(`(()=>{const p=globalThis.__propertyWidgets;if(!p||p.root!==${q(vaultRoot)})throw Error("The widget observer owner changed");p.abort?.abort()})()`); } catch (error) { cleanup.push(error); }
    }
    const finalRoot = await evaluate('app.vault.rootPath').catch(() => null);
    if (finalRoot !== vaultRoot) cleanup.push(new Error("The widget fixture vault changed; source/configuration cleanup was refused in the foreign vault."));
    else {
      try { await press("Escape", "Escape", 27); await evaluate('app.saveAll()'); await evaluate(`(async()=>{const p=globalThis.__propertyWidgets,w=app.workspace;if(p&&w.getLeafById(p.leaf.id)===p.leaf){if(!${q([path,target])}.includes(p.leaf.view.file?.path)&&p.leaf.view.file?.path!==${q(dailyPath)})throw Error("Widget cleanup refuses an unexpected note in its owned tab");await w.closeLeaf(p.leaf)}if(p)p.restoreTree();app.workspace.lastFile=${q(navigation.lastFile)};app.workspace.recentFiles.load(${q(navigation.recent)});await w.flushLayout()})()`); } catch (error) { cleanup.push(error); }
      try { if (await evaluate('app.core.isEnabled("daily-notes")') !== initialDaily) await evaluate(`app.core.setEnabled("daily-notes",${initialDaily})`); } catch (error) { cleanup.push(error); }
      try { if (initialTypes) await writeFile(join(directory, ".obsidian", "types.json"), initialTypes); else await unlink(join(directory, ".obsidian", "types.json")).catch(error => { if (error.code !== "ENOENT") throw error; }); await evaluate('(async()=>{app.metadataTypeManager.accept(await app.configuration.read("types"))})()'); } catch (error) { cleanup.push(error); }
      try { if (initialCore) await writeFile(join(directory, ".obsidian", "core-plugins.json"), initialCore); else await unlink(join(directory, ".obsidian", "core-plugins.json")).catch(error => { if (error.code !== "ENOENT") throw error; }); } catch (error) { cleanup.push(error); }
      if (cleanup.length === 0) {
        try { if (dailyPath) await unlink(join(directory, dailyPath)); for (const path of fixtureFiles) await unlink(join(directory, path)); if (created) await rmdir(join(directory, folder)); await evaluate('(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()'); } catch (error) { cleanup.push(error); }
      }
      try { const restored=await evaluate(`(()=>{const p=globalThis.__propertyWidgets,w=app.workspace,m=app.plugins.modules["@codemirror/commands"],existing=p?.existing.map(o=>{const v=o.leaf.view,e=v.editor;return {id:o.leaf.id,view:v===o.view,file:v.file===o.file,session:v.session===o.session,editor:e===o.editor,text:e?.getValue()===o.text,saved:v.session?.document===o.saved,doc:!e||e.cm.state.doc===o.doc,selection:!e||e.cm.state.selection.eq(o.selection),undo:!e||m.undoDepth(e.cm.state)===o.undo,redo:!e||m.redoDepth(e.cm.state)===o.redo}});const checks={root:app.vault.rootPath===${q(vaultRoot)},existing:existing?existing.every(({id,...proof})=>Object.values(proof).every(Boolean)):!${begun},types:p?JSON.stringify(app.metadataTypeManager.document.data)===p.types:true,layout:JSON.stringify(w.getLayout())===${q(JSON.stringify(layout))},ownedPaneClosed:!p||w.getLeafById(p.leaf.id)!==p.leaf&&!p.leaf.view.isLoaded,ownedSessionsRemoved:![...w.sessions.keys()].some(name=>name.startsWith(${q(folder+"/")})||name===${q(dailyPath)})};delete globalThis.__propertyWidgets;return {checks,existing}})()`);report.propertyValueWidgetsRestored=restored.checks;report.propertyValueWidgetsRestoredOwners=restored.existing;for (const [key, ok] of Object.entries(restored.checks)) assert.equal(ok, true, key);assert.deepEqual(await optional("types.json"), initialTypes); assert.deepEqual(await optional("core-plugins.json"), initialCore); } catch (error) { cleanup.push(error); }
    }
    if (cleanup.length) failure = new AggregateError([...(failure ? [failure] : []), ...cleanup], "Property widget validation/cleanup did not complete");
  }
  if (failure) throw failure;
}
