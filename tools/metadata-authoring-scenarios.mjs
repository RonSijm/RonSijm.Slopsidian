import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";

const q = JSON.stringify;
const owner = '.workspace-tabs.mod-active .workspace-leaf:not([hidden])';
const metadata = owner + ' .metadata-container', draft = metadata + ' [data-property-name-draft]', nameInput = draft + ' [data-property-name-draft-input]';
const row = name => metadata + ` [data-property-name=${q(name)}]`;
const ownedNameList = `(()=>{const input=document.querySelector(${q(nameInput)}),list=input?.ownerDocument.getElementById(input.getAttribute("aria-controls")??"");return input===document.activeElement&&input.getAttribute("aria-expanded")==="true"&&list?.closest("[data-property-name-suggestions]")?.parentElement===input.ownerDocument.body?list:null})()`;
const hasNameChoice = name => `Boolean(${ownedNameList}?.querySelector(${q(`[data-property-name-choice=${q(name)}]`)}))`;
const pass = (report, text) => { report.checks.push(text); console.log("PASS " + text); };

/** Real document controls; clipboard fixtures never access the operating-system clipboard. */
export async function checkMetadataAuthoring(tools) {
  const { directory, evaluate, command, click, press, wait, capture, report } = tools;
  const path = "Metadata authoring.md", known = "Metadata suggestions.md", other = "Metadata other.md";
  const body = "# Metadata authoring λ\r\n\r\nUntouched body 😀 and final CRLF.\r\n";
  const original = "\ufeff---\r\ntitle: Original title\r\nkeep_number: 0x1F # retain this numeric token\r\naliases: [First]\r\ncount: 7\r\noptions: { keep: true, labels: [old] } # retained mapping comment\r\n---\r\n" + body;
  const originalContent = original.slice(1);
  const fixtures = [[path, original], [known, "\ufeff---\r\nparity_priority: High\r\nparity_summary: Summary\r\n---\r\n# Suggestions\r\n"], [other, "\ufeff---\r\ntitle: Other title\r\naliases: [Second]\r\noptions: { keep: true, labels: [old] } # other mapping\r\n---\r\n# Other owner\r\n"]];
  await evaluate('(async()=>{await app.saveAll();await app.workspace.flushLayout()})()');
  const layout = await evaluate('app.workspace.getLayout()'), root = await evaluate('app.vault.rootPath');
  const navigation = await evaluate('({lastFile:app.workspace.lastFile,recent:app.workspace.recentFiles.serialize()})');
  for (const [name, text] of fixtures) { await writeFile(join(directory, name), text, { flag: "wx" }); }
  const source = () => evaluate('app.workspace.activeLeaf.view.editor.getValue()');
  const fill = async (selector, text) => { await click(selector); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text }); };
  const add = async () => {
    await click(metadata + ' [data-metadata-property-action="add"]');
    await wait(`document.querySelector(${q(nameInput)})===document.activeElement`, "the original inline property name draft receives focus");
  };
  report.metadataAuthoring = { status: "running", fixture: path, physicalDesktopInput: false, physicalClipboard: false };
  try {
    await evaluate(`(async()=>{await app.vault.refresh();await app.metadataCache.refresh();await app.openFile(${q(path)});app.workspace.activeLeaf.view.setEditingMode("live-preview",false)})()`);
    await wait('Boolean(app.metadataTypeManager.getAllProperties().parity_priority)&&Boolean(app.metadataTypeManager.getAllProperties().parity_summary)', "the externally seeded known-name fixture is actually indexed before picker interaction");
    await wait(`document.querySelector(${q(metadata)})?.dataset.propertyCount==="5"`, "the authoring note owns five committed properties");
    await evaluate('(()=>{const view=app.workspace.activeLeaf.view,m=app.plugins.modules["@codemirror/commands"];globalThis.__metadataAuthoring={view,editor:view.editor,cm:view.editor.cm,doc:view.editor.cm.state.doc,selection:view.editor.cm.state.selection,undo:m.undoDepth(view.editor.cm.state),redo:m.redoDepth(view.editor.cm.state)}})()');
    await add();
    assert.equal(await evaluate('Boolean(document.querySelector("[data-core-dialog=properties]"))'), false, "Add stays in the note instead of opening the old modal");
    await evaluate('(()=>{const p=__metadataAuthoring;p.draft=document.activeElement;p.view.metadataEditor.render(true)})()');
    assert.equal(await evaluate('document.activeElement===__metadataAuthoring.draft'), true, "a legitimate forced metadata render retains the focused draft");
    assert.equal(await evaluate('app.commands.executeCommandById("properties:add-property")'), true);
    await wait(`document.querySelectorAll(${q(draft)}).length===1&&document.activeElement===__metadataAuthoring.draft`, "repeat Add reuses the same owned blank draft");
    const popup = await evaluate('(()=>{const popup=document.querySelector("[data-property-name-suggestions]"),style=getComputedStyle(popup);return {box:popup.getBoundingClientRect().toJSON(),position:style.position,background:style.backgroundColor,zIndex:style.zIndex,borders:["Top","Right","Bottom","Left"].map(side=>({side,width:style["border"+side+"Width"],style:style["border"+side+"Style"],color:style["border"+side+"Color"]})),borderToken:style.getPropertyValue("--border-width").trim(),devicePixelRatio,width:innerWidth,height:innerHeight}})()');
    report.metadataAuthoring.popup = popup;
    assert.equal(popup.position, "fixed"); assert.ok(!["transparent", "rgba(0, 0, 0, 0)"].includes(popup.background), "the native name picker paints its own background instead of exposing overlapping note controls");
    assert.ok(Number(popup.zIndex) > 0);
    const borderTolerance = 1 / Math.max(popup.devicePixelRatio, 1) + 0.02;
    assert.ok(popup.borders.every(border => border.style === "solid" && parseFloat(border.width) > 0 && Math.abs(parseFloat(border.width) - 1) <= borderTolerance && !["transparent", "rgba(0, 0, 0, 0)"].includes(border.color)), "all four popup borders paint the declared one CSS pixel, allowing one physical pixel of renderer rounding");
    assert.ok(popup.box.width > 0 && popup.box.width <= 500 && popup.box.height <= 301);
    assert.ok(popup.box.left >= 7 && popup.box.right <= popup.width - 7 && popup.box.top >= 7 && popup.box.bottom <= popup.height - 7, "the property name picker is contained in its owner viewport");
    await capture?.("metadata-inline-empty");
    await press("Escape", "Escape", 27);
    if (await evaluate(`Boolean(document.querySelector(${q(draft)}))`)) { await press("Escape", "Escape", 27); }
    await wait(`!document.querySelector(${q(draft)})`, "Escape abandons the blank inline row");
    const untouched = await evaluate('(()=>{const p=__metadataAuthoring,m=app.plugins.modules["@codemirror/commands"];return p.editor===p.view.editor&&p.cm.state.doc===p.doc&&p.cm.state.selection.eq(p.selection)&&m.undoDepth(p.cm.state)===p.undo&&m.redoDepth(p.cm.state)===p.redo})()');
    assert.equal(untouched, true); assert.equal(await source(), originalContent); assert.equal(await readFile(join(directory, path), "utf8"), original);
    pass(report, "Add property opens one owned inline blank row, keeps its draft through a real metadata rerender and repeated command, and Escape leaves the source document, caret, history and BOM/CRLF note bytes unchanged.");

    await add(); await command("Input.insertText", { text: "parity_pr" });
    await wait(hasNameChoice("parity_priority"), "unused known property names are suggested by the focused note's own portaled listbox");
    assert.equal(await source(), originalContent);
    await capture?.("metadata-inline-suggestions");
    await press("Enter", "Enter", 13);
    await wait(`app.properties.values(app.workspace.activeLeaf.view.file).parity_priority===null&&document.activeElement?.closest('[data-property-name="parity_priority"] .metadata-property-value')!==null`, "the accepted property is acknowledged before its real value field gains focus");
    const created = await source(); assert.ok(created.endsWith(body)); assert.ok(created.includes("keep_number: 0x1F # retain this numeric token\r\n"));
    await wait('![...app.workspace.sessions.values()].some(session=>session.isSaving||session.isReloading)', "the name transaction finishes before history inspection");
    await evaluate('app.editor.undo()'); await wait(`app.editor.getValue()===${q(originalContent)}`, "one Undo removes the inline-created property");
    await evaluate('app.editor.redo()'); await wait(`app.editor.getValue()===${q(created)}`, "one Redo restores the exact acknowledged property");
    await evaluate('app.saveAll()');
    await fill(row("parity_priority") + ' .metadata-property-value [data-property-text]', "Urgent λ"); await press("Enter", "Enter", 13);
    await wait('app.properties.values(app.workspace.activeLeaf.view.file).parity_priority==="Urgent λ"', "the acknowledged property uses its normal editable value widget");
    await wait(`(()=>{const row=document.querySelector(${q(row("parity_priority"))}),input=row?.querySelector('.metadata-property-value [data-property-text]');return row&&!row.hasAttribute("aria-busy")&&input&&input.getAttribute("contenteditable")==="true"&&input.getAttribute("aria-readonly")==="false"&&input.textContent==="Urgent λ"&&![...app.workspace.sessions.values()].some(session=>session.isSaving||session.isReloading)})()`, "the saved value is acknowledged and its real widget is enabled before visual capture");
    assert.ok((await source()).endsWith(body)); assert.ok((await source()).includes("keep_number: 0x1F # retain this numeric token\r\n"));
    await capture?.("metadata-inline-created");
    pass(report, "Unused known-name suggestions accept through Enter into a guarded null-valued property, focus its acknowledged value field and preserve numeric source/comments/body. Creation has one shared Undo/Redo, and the ordinary widget saves the explicit value afterward.");

    const beforeTab = await source();
    await add(); await command("Input.insertText", { text: "parity_su" });
    await wait(hasNameChoice("parity_summary"), "the Tab fixture has a selected longer suggested name in its owned listbox");
    await press("Tab", "Tab", 9);
    await wait('(()=>{const v=app.properties.values(app.workspace.activeLeaf.view.file);return Object.hasOwn(v,"parity_su")&&v.parity_su===null&&!Object.hasOwn(v,"parity_summary")})()', "Tab commits the literal name instead of accepting the suggested completion");
    await wait('![...app.workspace.sessions.values()].some(session=>session.isSaving||session.isReloading)', "the literal Tab name finishes saving");
    await evaluate('app.editor.undo()'); await wait(`app.editor.getValue()===${q(beforeTab)}`, "the literal Tab property creation is one exact undoable edit"); await evaluate('app.saveAll()');
    pass(report, "With a longer known name selected in the popup, Tab commits the typed literal name while Enter accepts the suggestion. Its acknowledged null-valued field remains one exact undoable property edit.");

    const beforeDuplicate = await source();
    await add(); await command("Input.insertText", { text: "title" }); await press("Enter", "Enter", 13, 8);
    await wait(`Boolean(document.querySelector(${q(draft + ' [role="alert"]')})?.textContent)`, "a duplicate literal property name remains an inline error");
    assert.equal(await source(), beforeDuplicate); assert.equal(await evaluate('app.properties.values(app.workspace.activeLeaf.view.file).title'), "Original title");
    await capture?.("metadata-inline-name-error");
    await press("Escape", "Escape", 27); if (await evaluate(`Boolean(document.querySelector(${q(draft)}))`)) { await press("Escape", "Escape", 27); }
    await wait(`!document.querySelector(${q(draft)})`, "the refused duplicate draft can be cancelled");
    pass(report, "A literal duplicate name is refused inside the draft without changing the existing value or note; cancelling the error retires only that blank row.");
    await checkPropertyRowClipboard(tools, { path, other, otherContent: fixtures[2][1].slice(1) });
    report.metadataAuthoring = { ...report.metadataAuthoring, status: "passed", inlineDraft: true, nameSuggestions: true, literalTab: true, nullCreationUndoRedo: true, collisionRefused: true, sourcePrecision: true };
  } catch (error) {
    report.metadataAuthoringFailure = await evaluate(`(()=>{
      const view=app.workspace.activeLeaf.view,input=document.querySelector(${q(nameInput)}),popup=document.querySelector('[data-property-name-suggestions]'),known=app.metadataTypeManager.getAllProperties();
      const fixture=${q([path, known, other])}.includes(view.file?.path),editor=view.metadataEditor;
      return {file:view.file?.path,mode:view.getEditingMode?.(),source:fixture?view.editor?.getValue():null,values:fixture?app.properties.values(view.file):null,
        rows:fixture?editor?.rendered.map(row=>({key:row.entry.key,value:row.entry.value,text:row.valueEl.textContent,focused:row.containerEl===document.activeElement,draft:row.hasDraft?.()??false})):null,
        sourceStatus:fixture?editor?.sourceStatus?.textContent:null,clipboardBoundary:fixture&&globalThis.__metadataClipboard?{requests:__metadataClipboard.requests,results:__metadataClipboard.results}:null,
        input:input?{value:input.value,focused:input===document.activeElement,readonly:input.readOnly,connected:input.isConnected}:null,
        fixtureIndexed:Boolean(app.metadataCache.getDocument(${q(known)})),knownNames:{priority:known.parity_priority??null,summary:known.parity_summary??null},
        popup:popup?{html:popup.outerHTML.slice(0,6000),box:popup.getBoundingClientRect().toJSON(),devicePixelRatio,style:{position:getComputedStyle(popup).position,background:getComputedStyle(popup).backgroundColor,zIndex:getComputedStyle(popup).zIndex,borders:["Top","Right","Bottom","Left"].map(side=>({side,width:getComputedStyle(popup)["border"+side+"Width"],style:getComputedStyle(popup)["border"+side+"Style"]}))}}:null,error:String(${q(String(error?.stack ?? error))})};
    })()`).catch(() => ({ error: String(error?.stack ?? error), snapshotUnavailable: true }));
    await capture?.("metadata-authoring-precleanup-failure");
    throw error;
  } finally {
    await evaluate('(()=>{const p=globalThis.__metadataClipboard;if(p){if(p.ipc.invoke!==p.invoke)throw Error("The bounded clipboard bridge observation owner changed");if(p.descriptor)Object.defineProperty(p.ipc,"invoke",p.descriptor);else delete p.ipc.invoke;p.events.abort();delete globalThis.__metadataClipboard}})()').catch(error => { throw error; });
    if (await evaluate('app.vault.rootPath').catch(() => null) === root) {
      await evaluate('app.saveAll()');
      await evaluate(`(async()=>{await app.workspace.changeLayout(${q(layout)});app.workspace.lastFile=${q(navigation.lastFile)};app.workspace.recentFiles.load(${q(navigation.recent)});await app.workspace.flushLayout();delete globalThis.__metadataAuthoring})()`);
      for (const [name] of fixtures) { await unlink(join(directory, name)); }
      await evaluate('(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()');
    }
  }
}

async function checkPropertyRowClipboard(tools, fixture) {
  const { evaluate, click, press, wait, capture, report } = tools;
  const source = () => evaluate('app.editor.getValue()');
  const dispatch = async (operation, custom) => evaluate(`(()=>{const transfer=new DataTransfer();${custom === undefined ? "" : `transfer.setData("obsidian/properties",${q(custom)});`}const event=new ClipboardEvent(${q(operation)},{bubbles:true,cancelable:true,clipboardData:transfer});document.activeElement.dispatchEvent(event);return {prevented:event.defaultPrevented,text:transfer.getData("Text"),custom:transfer.getData("obsidian/properties"),types:[...transfer.types]}})()`);
  const initial = await source();
  await evaluate(`document.querySelector(${q(row("title"))}).focus()`); await press("ArrowDown", "ArrowDown", 40, 8);
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll(${q(metadata + ' .metadata-property.is-selected')}),row=>row.dataset.propertyName)`), ["title", "keep_number"]);
  const selectionStyle = await evaluate(`(()=>{const row=document.querySelector(${q(metadata + ' .metadata-property.is-selected')});return {background:getComputedStyle(row).backgroundColor,color:getComputedStyle(row).color}})()`);
  assert.ok(!["transparent", "rgba(0, 0, 0, 0)"].includes(selectionStyle.background), "row selection paints its native accent-tinted background");
  const copied = await dispatch("copy"); assert.equal(copied.prevented, true); assert.deepEqual(JSON.parse(copied.custom), { title: "Original title", keep_number: 31 });
  assert.ok(copied.text.includes("title: Original title") && copied.text.includes("keep_number: 31")); assert.equal(await source(), initial);
  await capture?.("metadata-selected-rows");
  const cut = await dispatch("cut"); assert.equal(cut.custom, copied.custom); assert.equal(cut.prevented, true);
  await wait('(()=>{const values=app.properties.values(app.workspace.activeLeaf.view.file);return !Object.hasOwn(values,"title")&&!Object.hasOwn(values,"keep_number")})()', "one cut removes the two selected source properties");
  await evaluate('app.workspace.activeLeaf.view.metadataEditor.clipboard.whenIdle()');
  await wait('![...app.workspace.sessions.values()].some(session=>session.isSaving||session.isReloading)', "the grouped cut finishes saving");
  await evaluate('app.editor.undo()'); await wait(`app.editor.getValue()===${q(initial)}`, "one Undo restores both cut rows and their exact numeric lexeme/comment"); await evaluate('app.saveAll()');
  pass(report, "Shift+Down selects real Properties rows. A bounded ClipboardEvent copies YAML Text and the original values-only custom payload, while Cut removes the selected rows in one shared transaction whose Undo restores exact source tokens/comments.");

  await evaluate('(()=>{if(globalThis.__metadataClipboard)throw Error("Clipboard fixture already owned");const ipc=require("electron").ipcRenderer,p=globalThis.__metadataClipboard={ipc,descriptor:Object.getOwnPropertyDescriptor(ipc,"invoke"),original:ipc.invoke,requests:[],results:[],menuGestures:[],custom:"",events:new AbortController()};p.invoke=function(channel,operation,...args){if(channel!=="slopsidian:property-clipboard")return p.original.call(this,channel,operation,...args);if(args.length||!["copy","cut","paste"].includes(operation))throw Error("Unexpected bounded clipboard operation");p.requests.push(operation);const transfer=new DataTransfer();if(operation==="paste")transfer.setData("obsidian/properties",p.custom);const target=document.activeElement,event=new ClipboardEvent(operation,{bubbles:true,cancelable:true,clipboardData:transfer});target.dispatchEvent(event);if(operation!=="paste")p.custom=transfer.getData("obsidian/properties");p.results.push({operation,prevented:event.defaultPrevented,focused:target.dataset.propertyName??null,custom:transfer.getData("obsidian/properties"),synthetic:!event.isTrusted});return Promise.resolve(true)};Object.defineProperty(ipc,"invoke",{configurable:true,writable:true,value:p.invoke});document.addEventListener("click",event=>{const item=event.target.closest?.(".menu-item");if(item&&["Copy","Paste"].includes(item.dataset.menuTitle))p.menuGestures.push({title:item.dataset.menuTitle,trusted:event.isTrusted})},{capture:true,signal:p.events.signal})})()');
  await evaluate(`document.querySelector(${q(row("aliases"))}).focus()`); await click(row("aliases") + ' [data-property-action="type"]');
  await wait('Boolean(document.querySelector(".menu [data-menu-title=Copy]"))', "the desktop Properties menu exposes its native Copy command");
  await click('.menu [data-menu-title="Copy"]'); await wait('__metadataClipboard.requests.length===1', "the focused row reaches the bounded native Copy bridge");
  assert.deepEqual(await evaluate('JSON.parse(__metadataClipboard.custom)'), { aliases: ["First"] });
  await evaluate(`(async()=>{await app.openFile(${q(fixture.other)});app.workspace.activeLeaf.view.setEditingMode("live-preview",false)})()`);
  await wait(`Boolean(document.querySelector(${q(row("aliases"))}))&&app.workspace.getActiveFile()?.path===${q(fixture.other)}`, "the paste destination is the other actual note owner");
  await evaluate(`document.querySelector(${q(row("aliases"))}).focus()`); await click(row("aliases") + ' [data-property-action="type"]'); await click('.menu [data-menu-title="Paste"]');
  await wait('JSON.stringify(app.properties.values(app.workspace.activeLeaf.view.file).aliases)===JSON.stringify(["Second","First"])', "the native menu route merges copied values into the destination owner");
  await evaluate('app.workspace.activeLeaf.view.metadataEditor.clipboard.whenIdle()');
  await wait('(()=>{const row=app.workspace.activeLeaf.view.metadataEditor.rendered.find(row=>row.entry.key==="aliases");return row&&JSON.stringify(row.entry.value)===JSON.stringify(["Second","First"])&&row.valueEl.textContent.includes("First")})()', "the acknowledged paste refreshes the focused real aliases widget");
  const refreshedAliases = await evaluate('(()=>{const row=app.workspace.activeLeaf.view.metadataEditor.rendered.find(row=>row.entry.key==="aliases");return {value:row.entry.value,text:row.valueEl.textContent}})()');
  assert.deepEqual(refreshedAliases.value, ["Second", "First"]); assert.ok(refreshedAliases.text.includes("Second") && refreshedAliases.text.includes("First"), "the acknowledged paste replaces the focused row's displayed value as well as source");
  const native = await evaluate('({requests:__metadataClipboard.requests,results:__metadataClipboard.results,gestures:__metadataClipboard.menuGestures})');
  assert.deepEqual(native.requests, ["copy", "paste"]); assert.ok(native.results.every(result => result.prevented && result.focused === "aliases" && result.synthetic)); assert.equal(native.gestures.length, 2); assert.ok(native.gestures.every(event => event.trusted));
  await wait('![...app.workspace.sessions.values()].some(session=>session.isSaving||session.isReloading)', "the destination menu paste finishes saving");
  await evaluate('app.editor.undo()'); await wait(`app.editor.getValue()===${q(fixture.otherContent)}`, "one Undo restores the destination note exactly"); await evaluate('app.saveAll()');
  await wait('(()=>{const row=app.workspace.activeLeaf.view.metadataEditor.rendered.find(row=>row.entry.key==="aliases");return row&&JSON.stringify(row.entry.value)===JSON.stringify(["Second"])&&!row.valueEl.textContent.includes("First")&&document.activeElement===row.containerEl})()', "shared Undo refreshes the clean focused aliases row and retains row focus before another paste");
  pass(report, "Trusted Properties menu Copy/Paste restore their focused row and delegate through the desktop command bridge. An explicit renderer clipboard fixture transfers aliases between actual note owners; one exact Undo refreshes the clean aliases widget while retaining row focus before another paste. No operating-system clipboard is read or written.");

  await evaluate(`document.querySelector(${q(row("aliases"))}).focus()`);
  const incoming = { aliases: ["First", "Added", "Added"], title: null, options: { labels: ["new", "old"], added: false }, count: 0 };
  const pasted = await dispatch("paste", JSON.stringify(incoming)); assert.equal(pasted.prevented, true);
  await wait('(()=>{const v=app.properties.values(app.workspace.activeLeaf.view.file);return JSON.stringify(v.aliases)===JSON.stringify(["Second","First","Added"])&&v.title==="Other title"&&v.count===0&&v.options.keep===true&&v.options.added===false&&JSON.stringify(v.options.labels)===JSON.stringify(["old","new"])})()', "the original recursive Properties merge retains existing truthy/null and array rules");
  await evaluate('app.workspace.activeLeaf.view.metadataEditor.clipboard.whenIdle()');
  await wait('(()=>{const row=app.workspace.activeLeaf.view.metadataEditor.rendered.find(row=>row.entry.key==="aliases");return row&&JSON.stringify(row.entry.value)===JSON.stringify(["Second","First","Added"])&&row.valueEl.textContent.includes("Added")})()', "the focused aliases widget consumes its accepted clipboard baseline");
  assert.ok((await source()).endsWith("# Other owner\r\n"));
  await capture?.("metadata-clipboard-merge");
  await wait('![...app.workspace.sessions.values()].some(session=>session.isSaving||session.isReloading)', "the recursive clipboard merge finishes saving");
  await evaluate('app.editor.undo()'); await wait(`app.editor.getValue()===${q(fixture.otherContent)}`, "one Undo restores every recursively pasted value and YAML comment"); await evaluate('app.saveAll()');
  await click(row("title") + ' .metadata-property-key-input');
  const textCopy = await dispatch("copy"); assert.equal(textCopy.prevented, false); assert.deepEqual(textCopy.types, []);
  const textPaste = await dispatch("paste", JSON.stringify(incoming)); assert.equal(textPaste.prevented, false); assert.equal(await source(), fixture.otherContent);
  pass(report, "Properties paste uses the original array-union, recursive-map and truthy/null merge rules in one undoable source transaction. Clipboard events inside a normal property text input stay unclaimed by row commands.");

  await evaluate(`document.querySelector(${q(row("title"))}).focus()`); await press("a", "KeyA", 65, 2);
  assert.equal(await evaluate(`document.querySelectorAll(${q(metadata + ' .metadata-property.is-selected')}).length`), 3);
  const allCut = await dispatch("cut"); assert.equal(allCut.prevented, true); assert.equal(Object.keys(JSON.parse(allCut.custom)).length, 3);
  await wait('app.editor.getValue()==="# Other owner\\r\\n"&&app.workspace.activeLeaf.view.metadataEditor.rendered.length===0', "cutting all rows removes the complete YAML header without retaining a deleted focused row");
  await evaluate('app.workspace.activeLeaf.view.metadataEditor.clipboard.whenIdle()');
  await wait(`!document.querySelector(${q(metadata)}).checkVisibility()&&document.activeElement===app.editor.cm.contentDOM`, "the empty inline projection hides and returns focus to its body editor");
  await wait('![...app.workspace.sessions.values()].some(session=>session.isSaving||session.isReloading)', "the complete header cut finishes saving");
  await evaluate('app.editor.undo()'); await wait(`app.editor.getValue()===${q(fixture.otherContent)}&&app.workspace.activeLeaf.view.metadataEditor.rendered.length===3`, "one Undo restores all original rows and the exact header/comment/body"); await evaluate('app.saveAll()');
  await capture?.("metadata-whole-header-undo");
  report.metadataRowClipboard = { status: "passed", selectedRows: ["title", "keep_number"], groupedCutUndo: true, originalMime: "obsidian/properties", nativeMenuBoundary: native, cleanFocusedUndoRefresh: true, recursiveMergeUndo: true, textClipboardUntouched: true, wholeHeaderCutUndo: true, noGhostRows: true, focusAfterEmpty: true, physicalClipboard: false };
  pass(report, "Mod+A and bounded Cut remove every property and the whole YAML header in one transaction. No focused deleted row survives, the empty projection returns focus to the body, and one Undo restores all original rows and bytes.");
}
