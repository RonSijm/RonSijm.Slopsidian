import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const q = JSON.stringify;
export async function checkPropertyControls({ directory, evaluate, command, click, press, wait, capture, report }) {
  const folder = "Property controls", path = folder + "/Controls.md", other = folder + "/Other.md";
  const body = "# Property controls λ\r\n\r\nThe body, emoji 😀, and final CRLF stay exact.\r\n";
  const original = "\ufeff---\r\nz10: 0x1F # retain numeric token\r\nz2: 1.50\r\ntitle: Original title\r\nnative_count: 7\r\ndone: false\r\nwhen: 2028-02-29\r\nat: 2028-02-29T12:34\r\naliases: [First, Second]\r\ntags: [parity]\r\ncssclasses: [custom]\r\n---\r\n" + body;
  const originalContent = original.slice(1); // The vault retains the physical BOM in its document envelope.
  await mkdir(join(directory, folder), { recursive: true });
  await writeFile(join(directory, path), original); await writeFile(join(directory, other), "# Other owner\r\n");
  const owner = '.workspace-tabs.mod-active .workspace-leaf:not([hidden])', root = owner + ' .metadata-container', heading = root + ' .metadata-properties-heading';
  const row = key => root + ` [data-property-name=${q(key)}]`;
  const source = () => evaluate(`app.workspace.activeLeaf.view.editor.getValue()`);
  const pass = text => { report.checks.push(text); console.log("PASS " + text); };
  const open = async file => {
    await evaluate(`(async()=>{await app.vault.refresh();await app.openFile(${q(file)});app.workspace.activeLeaf.view.setEditingMode("live-preview",false);})()`);
    await wait(`app.workspace.activeLeaf.view.file?.path===${q(file)}&&app.workspace.activeLeaf.view.getEditingMode()==="live-preview"`, "Properties control owner");
  };
  const headerMenu = async () => {
    await evaluate(`document.querySelector(${q(heading)}).focus()`);
    await press("F10", "F10", 121, 8);
    await wait(`Boolean(document.querySelector('.menu [data-menu-title="Clear properties"]'))`, "Properties heading menu");
  };
  const typeMenu = async name => {
    await click(row(name) + ' [data-property-action="type"]');
    await click('.menu [data-menu-title="Property type"]');
    await wait(`document.querySelectorAll('.menu').length===2`, "property type submenu");
  };
  const dismiss = async () => { for (let n = 0; n < 3 && await evaluate('Boolean(document.querySelector(".menu"))'); n++) { await press("Escape", "Escape", 27); } };
  const fill = async (selector, value) => { await click(selector); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text: value }); };
  await open(path);
  const priorProfile = await evaluate('app.loadLocalStorage("metadata-collapse-v1")');
  let changedType = false;
  report.propertyControls = { status: "running", fixture: path, physicalDesktopInput: false, clipboardAccess: false, inlineDraftsTestedSeparately: true };
  try {
    await wait(`document.querySelector(${q(root)})?.dataset.propertyCount==="10"`, "ten real Properties rows");
    const chrome = await evaluate(`(()=>{const root=document.querySelector(${q(root)}), h=root.querySelector('.metadata-properties-heading');return {
      children:[...root.children].map(e=>e.className),headingTabIndex:h.tabIndex,title:h.querySelector('.metadata-properties-title')?.textContent,
      glyph:h.querySelector('.collapse-icon path')?.getAttribute('d'),persistentRemove:root.querySelectorAll('.metadata-property-remove').length,
      keys:[...root.querySelectorAll('.metadata-property-key-input')].map(e=>e.value),numberIcon:root.querySelector('[data-property-name="native_count"] .metadata-property-icon svg')?.classList.contains('lucide-binary'),
      datetimeIcon:root.querySelector('[data-property-name="at"] .metadata-property-icon svg')?.classList.contains('lucide-clock')};})()`);
    assert.deepEqual(chrome.children, ["metadata-error-container", "metadata-properties-heading", "metadata-content"]);
    assert.equal(chrome.headingTabIndex, 0); assert.equal(chrome.title, "Properties"); assert.equal(chrome.glyph, "M3 8L12 17L21 8");
    assert.equal(chrome.persistentRemove, 0); assert.equal(chrome.keys.length, 10); assert.equal(chrome.numberIcon, true); assert.equal(chrome.datetimeIcon, true);
    assert.equal(await source(), originalContent);
    pass("Properties exposes its original heading/content/row structure, real type icons and editable names without permanent remove buttons; opening writes no note bytes.");

    await evaluate(`document.querySelector(${q(heading)}).focus()`);
    await press("ArrowLeft", "ArrowLeft", 37);
    await wait(`document.querySelector(${q(root)})?.classList.contains("is-collapsed")&&document.querySelector(${q(root + " .metadata-content")})?.hidden`, "collapsed metadata body");
    await open(other); await open(path);
    assert.equal(await evaluate(`document.querySelector(${q(root)}).classList.contains("is-collapsed")`), true);
    await evaluate(`document.querySelector(${q(heading)}).focus()`); await press("ArrowRight", "ArrowRight", 39);
    await wait(`!document.querySelector(${q(root + " .metadata-content")}).hidden`, "expanded metadata body");
    assert.equal(await source(), originalContent); assert.equal((await readFile(join(directory, path), "utf8")), original);
    pass("Properties heading keyboard folds restore per file across actual navigation without changing YAML or body bytes.");

    await evaluate(`globalThis.propertyControlBaseline={doc:app.workspace.activeLeaf.view.editor.cm.state.doc,selection:app.workspace.activeLeaf.view.editor.cm.state.selection.toJSON()}`);
    await headerMenu(); await click('.menu [data-menu-title="Sort"]'); await click('.menu [data-menu-title="Name (A to Z)"]');
    const names = await evaluate(`app.workspace.activeLeaf.view.metadataEditor.rendered.map(row=>row.entry.key)`);
    assert.ok(names.indexOf("z2") < names.indexOf("z10")); assert.equal(await source(), originalContent);
    assert.equal(await evaluate('app.workspace.activeLeaf.view.editor.cm.state.doc===propertyControlBaseline.doc&&JSON.stringify(app.workspace.activeLeaf.view.editor.cm.state.selection.toJSON())===JSON.stringify(propertyControlBaseline.selection)'), true);
    await fill(row("title") + ' [data-metadata-input]', "Edited title"); await press("Enter", "Enter", 13);
    await wait(`app.workspace.activeLeaf.view.metadataEditor.rendered.some(row=>row.entry.key==="title"&&row.entry.value==="Edited title")`, "explicit sorted property save");
    const sorted = await source(); assert.ok(sorted.indexOf("z2:") < sorted.indexOf("z10:")); assert.ok(sorted.includes("0x1F # retain numeric token"));
    assert.ok(sorted.endsWith(body)); assert.ok(sorted.startsWith("---\r\n"));
    pass("Header sorting uses numeric name order and stays in the view until a deliberate value save, which retains numeric tokens, comments, BOM, CRLF and the exact body.");

    await fill(row("z10") + ' .metadata-property-key-input', "z12"); await press("Enter", "Enter", 13);
    await wait(`Boolean(document.querySelector(${q(row("z12"))}))&&!document.querySelector(${q(row("z10"))})`, "inline key rename");
    const renamed = await source(); assert.ok(renamed.includes("z12: 0x1F # retain numeric token")); assert.ok(renamed.endsWith(body));
    assert.equal(await evaluate(`document.activeElement?.closest('.metadata-property')?.dataset.propertyName`), "z12");
    await fill(row("z12") + ' .metadata-property-key-input', "Unsaved name"); await press("Escape", "Escape", 27);
    assert.equal(await source(), renamed);
    pass("Inline property names commit through the guarded source queue, retain value lexemes/comments and focus their value; Escape abandons a name draft.");

    await typeMenu("native_count");
    const menuTypes = await evaluate(`(()=>{const m=[...document.querySelectorAll('.menu')].at(-1);return [...m.querySelectorAll('.menu-item')].map(e=>({title:e.dataset.menuTitle,checked:e.getAttribute('aria-checked'),disabled:e.disabled}));})()`);
    assert.deepEqual(menuTypes.map(e => e.title), ["Automatic (number)", "Checkbox", "Date", "Date & time", "List", "Number", "Text"]);
    assert.equal(menuTypes[0].checked, "true");
    await capture?.("property-types");
    await click('.menu [data-menu-title="Checkbox"]'); changedType = true;
    await wait(`Boolean(document.querySelector('.modal-container [data-core-dialog="properties"]'))||Boolean(document.querySelector('[data-core-dialog="properties"]'))`, "explicit incompatible-value editor");
    assert.equal(await evaluate('app.metadataTypeManager.getAssignedWidget("native_count")'), "checkbox"); assert.equal(await source(), renamed);
    await click('[data-core-dialog="properties"] .modal-close-button');
    await evaluate('app.metadataTypeManager.unsetType("native_count")'); changedType = false;
    await wait(`document.querySelector(${q(row("native_count") + " .metadata-property-value")})?.dataset.propertyType==="number"`, "automatic type restored");
    await typeMenu("aliases");
    assert.equal(await evaluate(`(()=>{const m=[...document.querySelectorAll('.menu')].at(-1);return [...m.querySelectorAll('.menu-item')].every(e=>e.disabled)})()`), true);
    await dismiss();
    pass("Property type menus expose the original choices and automatic state, keep reserved types fixed, and require explicit editing before converting an incompatible YAML value.");

    await evaluate(`document.querySelector(${q(root)}).style.width="230px"`);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const narrow = await evaluate(`(()=>{const r=document.querySelector(${q(row("title"))}),key=r.querySelector('.metadata-property-key'),value=r.querySelector('.metadata-property-value');return {row:r.getBoundingClientRect().toJSON(),key:key.getBoundingClientRect().toJSON(),value:value.getBoundingClientRect().toJSON()}})()`);
    assert.ok(narrow.value.top >= narrow.key.bottom - 3); assert.ok(narrow.value.right <= narrow.row.right + 1);
    await capture?.("properties-narrow");
    await evaluate(`document.querySelector(${q(root)}).style.removeProperty("width")`);
    pass("Narrow Properties panes wrap labels above their values at the original container breakpoint without horizontal control overflow.");

    await headerMenu(); await click('.menu [data-menu-title="Clear properties"]');
    await wait(`app.workspace.activeLeaf.view.editor.getValue()===${q(body)}`, "Clear removes the complete metadata header");
    assert.equal(await source(), body);
    await wait('!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(session=>session.isSaving||session.isReloading)', "Clear finishes its guarded save before Undo");
    await evaluate('app.workspace.activeLeaf.view.editor.undo()');
    await wait(`app.workspace.activeLeaf.view.editor.getValue()===${q(renamed)}`, "Clear is one undoable metadata edit");
    await evaluate('app.saveAll()'); assert.equal((await readFile(join(directory, path), "utf8")), "\ufeff" + renamed);
    report.propertyControls = { ...report.propertyControls, status: "passed", sourcePreservedOutsideExplicitEdits: true, deferredSort: true, typeConversionExplicit: true, clearUndo: true, narrowWidth: 230 };
    pass("Clear removes the whole YAML header while preserving BOM/body exactly and remains one undoable editor transaction.");
  } finally {
    await dismiss();
    if (changedType) { await evaluate('app.metadataTypeManager.unsetType("native_count")'); }
    await evaluate(`app.saveLocalStorage("metadata-collapse-v1",${q(priorProfile)});delete globalThis.propertyControlBaseline;document.querySelector(${q(root)})?.style.removeProperty("width")`);
  }
}
