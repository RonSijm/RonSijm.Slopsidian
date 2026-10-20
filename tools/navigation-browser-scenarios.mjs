import assert from "node:assert/strict";
import { checkPaneMenus } from "./pane-menu-scenarios.mjs";
import { checkLegacyNavigationMenus, checkFilesPaneMenus, checkOutlinePaneMenus, checkEmptyPresentation } from "./navigation-menu-scenarios.mjs";
import { checkTextLayout } from "./text-layout-scenarios.mjs";
import { checkEditorSyntax } from "./editor-syntax-scenarios.mjs";

/** Read-only cached GitHub navigation in the actual published WASM host; no native picker or writes. */
export async function checkBrowserNavigation({ report, evaluate, click, press, command, wait, capture }) {
  const observations = {}, checks = [];
  const pass = message => { checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const q = JSON.stringify;
  const legacy = "#sidebar-file-controls";
  const fileActions = ["new-note", "new-folder", "sort", "auto-reveal", "collapse"];
  report.navigationConsistency = { status: "running", host: "browser", checks, observations, readonly: "actual cached GitHub adapter", sourceWritesRequested: false };
  const initial = await evaluate('({view:app.workspace.activeLeaf.view.getViewType(),root:app.vault.rootPath,readOnly:app.vault.readOnly,actions:[...app.workspace.activeLeaf.view.containerEl.querySelectorAll("[data-empty-command]")].map(b=>({id:b.dataset.emptyCommand,disabled:b.disabled,icon:!!b.querySelector("svg")}))})');
  assert.equal(initial.view, "empty"); assert.equal(initial.readOnly, true);
  assert.deepEqual(initial.actions.map(a => a.id), ["workspace:new-file", "bases:new-file", "canvas:new-file", "switcher:open"]);
  assert.deepEqual(initial.actions.map(a => a.disabled), [true, true, true, false]); assert.ok(initial.actions.every(a => a.icon));
  observations.initial = initial; await capture("empty-read-only");
  await checkEmptyPresentation({ report, evaluate, press, capture });
  pass("The real cached read-only vault starts on an empty tab with all four supported actions; creation controls are disabled and Go to file remains available.");

  await click('[data-empty-command="switcher:open"]'); await wait('document.querySelector("#desktop-picker")?.open', "actual empty-tab Go to file");
  await command("Input.insertText", { text: "Welcome" });
  await press("Enter", "Enter", 13); await wait('app.workspace.getActiveFile()?.path==="Welcome.md"&&!document.querySelector("#desktop-picker").open', "Go to file opens Welcome");
  pass("Empty-tab Go to file opens the real quick switcher and trusted Enter reaches the existing cached note.");

  assert.deepEqual(await evaluate(`[...document.querySelectorAll(${q(legacy + " .nav-header [data-sidebar-explorer-action]")})].map(b=>b.dataset.sidebarExplorerAction)`), fileActions);
  assert.equal(await evaluate(`[...document.querySelectorAll(${q(legacy + " .nav-header button")})].every(b=>!!b.querySelector("svg")&&!!b.title&&!!b.getAttribute("aria-label"))`), true);
  await click(legacy + ' [data-sidebar-explorer-action="sort"]'); await wait('document.querySelector(".menu")', "actual Razor Files sort menu");
  observations.sortMenu = await evaluate('[...document.querySelectorAll(".menu [data-menu-title]")].map(b=>({title:b.dataset.menuTitle,checked:b.getAttribute("aria-checked")}))');
  assert.equal(observations.sortMenu.length, 6);
  assert.deepEqual(observations.sortMenu.filter(row => row.checked === "true").map(row => row.title), ["Name A–Z"]);
  const natural = await evaluate('[...document.querySelectorAll("#file-explorer-view .file-tree > [data-note-path]")].map(b=>b.dataset.notePath)');
  assert.ok(natural.indexOf("Navigation 2.md") >= 0 && natural.indexOf("Navigation 2.md") < natural.indexOf("Navigation 10.md"));
  await click('.menu [data-menu-title="Name Z–A"]');
  await wait('(()=>{const paths=[...document.querySelectorAll("#file-explorer-view .file-tree > [data-note-path]")].map(b=>b.dataset.notePath);return paths.indexOf("Navigation 10.md")>=0&&paths.indexOf("Navigation 10.md")<paths.indexOf("Navigation 2.md")&&app.workspace.getViewOptions("file-explorer-sidebar").sortOrder==="alphabeticalReverse"&&document.querySelector("[data-sidebar-explorer-action=sort]").dataset.sortOrder==="alphabeticalReverse"})()', "WASM Razor sort and its owner commit the actual reversed natural file order");
  assert.equal(await evaluate('app.workspace.getViewOptions("file-explorer-sidebar").sortOrder'), "alphabeticalReverse");
  await capture("files-read-only");
  pass("The legacy Files toolbar has the canonical five actions; its six-option sort menu orders the real WASM Razor tree naturally and persists the chosen reverse order without changing cached files.");

  await evaluate('app.openFile("Folder/Nested.md")'); await wait('app.workspace.getActiveFile()?.path==="Folder/Nested.md"', "owned read-only outline source");
  // Snapshot actual owner, document and selection references; the read-only case does not claim an editing/history transaction.
  await evaluate('(()=>{const leaf=app.workspace.activeLeaf,view=leaf.view,cm=view.editor.cm;globalThis.navigationBrowserSource={leaf,view,cm,doc:cm.state.doc,selection:cm.state.selection,text:cm.state.doc.toString()};return true})()');
  const retained = () => evaluate('(()=>{const s=navigationBrowserSource;return app.workspace.getLeafById(s.leaf.id)===s.leaf&&s.leaf.view===s.view&&s.view.editor.cm===s.cm&&s.cm.state.doc===s.doc&&s.cm.state.selection===s.selection&&s.cm.state.doc.toString()===s.text})()');
  await click(legacy + ' [data-sidebar-explorer-action="collapse"]');
  await wait('!document.querySelector("details[data-folder-path=Folder]").open', "legacy folder collapses");
  await click(legacy + ' [data-sidebar-explorer-action="auto-reveal"]');
  await wait('document.querySelector("details[data-folder-path=Folder]").open&&document.querySelector("[data-sidebar-explorer-action=auto-reveal]").getAttribute("aria-pressed")==="true"', "auto reveal expands active note parents");
  assert.equal(await evaluate('document.activeElement===document.querySelector("[data-sidebar-explorer-action=auto-reveal]")'), true);
  assert.equal(await retained(), true);
  pass("Collapse and saved auto-reveal act on the actual read-only tree, retain the original editor document/selection, and leave focus on the clicked control.");

  const outline = "#outline-content .sidebar-outline";
  await wait(`document.querySelectorAll(${q(outline + " .outline-heading")}).length===4`, "actual legacy outline");
  if (!await evaluate(`document.querySelector(${q(outline)})?.checkVisibility()`)) {
    await click("#right-sidebar-toggle");
    await wait(`document.querySelector(${q(outline)})?.checkVisibility()`, "the normal sidebar control reveals Outline");
  }
  assert.deepEqual(await evaluate(`[...document.querySelectorAll(${q(outline + " .outline-controls button")})].map(b=>b.dataset.outlineAction)`), ["filter", "follow-cursor", "collapse-all"]);
  await click(outline + ' [data-outline-action="filter"]'); await click(outline + " input");
  await command("Input.insertText", { text: "strasse" });
  await wait(`JSON.stringify([...document.querySelectorAll(${q(outline + " .outline-heading")})].map(b=>b.textContent))===JSON.stringify(["Root","Café","Straße"])`, "accent-folded legacy outline with original ancestors");
  assert.equal(await evaluate(`document.activeElement===document.querySelector(${q(outline + " input")})`), true);
  assert.equal(await retained(), true); await capture("outline-read-only");
  await press("Escape", "Escape", 27);
  await wait(`document.querySelector(${q(outline + " input")}).hidden&&document.querySelectorAll(${q(outline + " .outline-heading")}).length===4`, "Escape restores full original outline");
  await click(outline + ' [data-outline-action="collapse-all"]'); await wait(`document.querySelector(${q(outline + ' [data-outline-action="expand-all"]')})`, "fold icon offers Expand");
  await click(outline + ' [data-outline-action="expand-all"]');
  pass("The actual legacy Outline retains three compact controls, folds transliterated matches with their original ancestor labels, keeps filter focus, and restores full headings and folding actions with trusted input.");
  await checkLegacyNavigationMenus({report,evaluate,command,click,press,wait,capture});assert.equal(await retained(),true);

  const filesId = await evaluate('(async()=>{const leaf=app.workspace.getLeaf("tab");await leaf.setViewState({type:"file-explorer",state:{showSearch:true}});app.workspace.setActiveLeaf(leaf);return leaf.id})()');
  const files = `[data-file-explorer=${q(filesId)}]`;
  await wait(`document.querySelector(${q(files + " [data-explorer-search]")})`, "actual dockable Files");
  assert.deepEqual(await evaluate(`[...document.querySelectorAll(${q(files + " .file-explorer-controls [data-explorer-action]")})].map(b=>b.dataset.explorerAction)`), fileActions);
  await click(files + " [data-explorer-search]"); await command("Input.insertText", { text: "lodz" });
  await wait(`JSON.stringify([...document.querySelectorAll(${q(files + " [data-explorer-path]")})].map(b=>b.dataset.explorerPath))===JSON.stringify(["Łódź.md"])`, "actual dockable Files accent/transliteration filter");
  assert.equal(await retained(), true); await capture("dock-files-read-only");
  pass("Dockable Files shares the same five primary actions and filters Łódź by lodz without replacing its raw path, editor owners or cached bytes.");
  await checkFilesPaneMenus({report,evaluate,command,click,press,wait,capture},filesId);assert.equal(await retained(),true);

  const outlineId = await evaluate('(async()=>{const leaf=app.workspace.getLeaf("tab");await leaf.setViewState({type:"outline",state:{file:"Folder/Nested.md",followActiveFile:false,showSearch:true}});app.workspace.setActiveLeaf(leaf);return leaf.id})()');
  const dockOutline = `[data-outline-pane=${q(outlineId)}]`;
  await wait(`document.querySelector(${q(dockOutline + " [data-outline-search]")})`, "actual dockable Outline");
  assert.deepEqual(await evaluate(`[...document.querySelectorAll(${q(dockOutline + " .outline-pane-controls button")})].map(b=>b.dataset.outlineAction)`), ["filter", "follow-cursor", "collapse"]);
  await click(dockOutline + " [data-outline-search]"); await command("Input.insertText", { text: "strasse" });
  await wait(`JSON.stringify([...document.querySelectorAll(${q(dockOutline + " .outline-heading")})].map(b=>b.textContent))===JSON.stringify(["Root","Café","Straße"])`, "actual dockable Outline normalized filter");
  assert.equal(await retained(), true); await capture("dock-outline-read-only");
  pass("Dockable Outline shares the compact primary controls and the same original-label, ancestor-preserving filter while the existing read-only editor remains intact.");
  await checkOutlinePaneMenus({report,evaluate,command,click,press,wait,capture},outlineId);assert.equal(await retained(),true);
  await evaluate(`(async()=>{await app.workspace.closeLeaf(app.workspace.getLeafById(${q(outlineId)}));await app.workspace.closeLeaf(app.workspace.getLeafById(${q(filesId)}));const source=navigationBrowserSource;app.workspace.setActiveLeaf(source.leaf,{focus:false});return true})()`);
  assert.equal(await retained(), true);
  observations.sourceRetained = true; observations.readOnlyAfter = await evaluate("app.vault.readOnly");
  assert.equal(observations.readOnlyAfter, true);
  assert.equal(await evaluate(`!app.workspace.getLeafById(${q(filesId)})&&!app.workspace.getLeafById(${q(outlineId)})&&app.workspace.activeLeaf===navigationBrowserSource.leaf`), true);
  await evaluate("delete globalThis.navigationBrowserSource;true");
  pass("Closing only the two fixture-created dock panes restores the original source leaf with the same document and selection; the vault remains read-only.");
  report.navigationConsistency.status = "passed";
  await checkPaneMenus({host:"browser",leafId:await evaluate("app.workspace.activeLeaf.id"),report,evaluate,click,press,command,wait,capture});
  await checkTextLayout({ report, evaluate, command, capture });
  await checkEditorSyntax({ report, evaluate, command, capture });
  const { checkCodeControls } = await import("./ribbon-code-scenarios.mjs");
  await checkCodeControls({ report, evaluate, command, click, press, wait, capture });
}
