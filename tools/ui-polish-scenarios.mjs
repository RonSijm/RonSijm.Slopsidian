import assert from "node:assert/strict";
import { openExplorerOptions, explorerActionSelector } from "./explorer-options-scenarios.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

/** Actual app controls and pixels; this is a UI check, not original-app parity certification. */
export async function checkUiPolish({ evaluate, command, click, press, wait, report }) {
  const pass = text => { report.checks.push(text); console.log("PASS " + text); };
  const directory = join(fileURLToPath(new URL("../", import.meta.url)), ".runtime/evidence");
  const host = await evaluate('document.body.classList.contains("is-browser") ? "web" : "desktop"');
  const images = [];
  await mkdir(directory, { recursive: true });
  async function capture(name) {
    const result = await command("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    const path = join(directory, "ui-polish-" + name + "-" + host + ".png");
    await writeFile(path, Buffer.from(result.data, "base64")); images.push(path);
  }
  const viewport = await evaluate("({width:innerWidth,height:innerHeight,deviceScaleFactor:devicePixelRatio,mobile:false})");
  const right = '[aria-label="Toggle right sidebar"]';
  assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(right)}).length`), 1);
  const rightDisplay = await evaluate('getComputedStyle(document.querySelector("#right-sidebar")).display');
  await click(right);
  await wait(`getComputedStyle(document.querySelector("#right-sidebar")).display!==${JSON.stringify(rightDisplay)}`, "the upper sidebar control changes visibility");
  await click(right);
  await wait(`getComputedStyle(document.querySelector("#right-sidebar")).display===${JSON.stringify(rightDisplay)}`, "the upper sidebar control restores visibility");
  assert.equal(await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(right)}),b=e.getBoundingClientRect();return b.top>=0&&b.bottom<=45&&b.left>=0&&b.right<=innerWidth&&!e.closest("#right-sidebar,footer")})()`), true);
  if (rightDisplay !== "none") { await click(right); await wait('getComputedStyle(document.querySelector("#right-sidebar")).display==="none"'); }
  try {
    await wait('(()=>{const host=document.getElementById("right-sidebar-toggle").closest(".workspace-sidebar-toggle-host").getBoundingClientRect(),headers=[...document.querySelectorAll("[data-workspace-region=main] > .workspace-tab-header-container.has-window-controls")];return headers.length>0&&headers.every(e=>e.getBoundingClientRect().right<=host.left+1)})()', "a real top tab scrollport ends before the right sidebar overlay");
  } finally { if (rightDisplay !== "none") { await click(right); await wait(`getComputedStyle(document.querySelector("#right-sidebar")).display===${JSON.stringify(rightDisplay)}`); } }
  assert.equal(await evaluate('(()=>{const s=document.querySelector("#open-settings svg"),u=s?.querySelector("use");return u?.getAttribute("href")==="lucide-icons.svg#settings"&&getComputedStyle(s).strokeWidth==="2px"})()'), true);
  pass("The single upper right-sidebar toggle remains reachable while collapsed, restores its prior state, and shell settings uses the canonical Lucide sprite and stroke.");

  await press("p", "KeyP", 80, 2);
  await wait('document.querySelector("#desktop-picker")?.open', "actual command palette");
  await command("Input.insertText", { text: "toggle" });
  await wait('document.querySelector("#desktop-picker .suggestion-highlight")', "literal matched command text");
  const palette = await evaluate('(()=>{const p=document.querySelector("#desktop-picker");return {focus:document.activeElement===p.querySelector("input"),stops:[...p.querySelectorAll("[role=option]")].map(e=>e.tabIndex),footer:p.querySelector(".prompt-instructions").textContent,highlights:[...p.querySelectorAll(".suggestion-highlight")].map(e=>e.textContent)}})()');
  assert.equal(palette.focus, true); assert.ok(palette.stops.length); assert.ok(palette.stops.every(value => value === -1));
  assert.doesNotMatch(palette.footer, /create|new tab/i); assert.ok(palette.highlights.every(text => text.length));
  await capture("palette");
  await press("Escape", "Escape", 27); await wait('!document.querySelector("#desktop-picker").open');
  await press("o", "KeyO", 79, 2); await wait('document.querySelector("#desktop-picker").open');
  assert.match(await evaluate('document.querySelector("#desktop-picker .prompt-instructions").textContent'), /new tab/i);
  assert.equal(await evaluate('(()=>{const p=document.querySelector("#desktop-picker");return document.activeElement===p.querySelector("input")&&[...p.querySelectorAll("[role=option]")].every(e=>e.tabIndex===-1)})()'), true);
  await capture("switcher"); await press("Escape", "Escape", 27);
  pass("Real palette and switcher shortcuts open input-focused comboboxes with non-tabbable options, visible match highlighting and mode-correct instructions; Escape closes them.");

  await click("#new-folder"); await wait('document.querySelector("[data-file-dialog=folder]")', "guarded shared folder modal");
  assert.equal(await evaluate('document.activeElement===document.querySelector("[data-file-dialog=folder] input")'), true);
  assert.equal(await evaluate('(()=>{const b=document.querySelector("[data-file-dialog=folder] .modal-close-button");return b?.getAttribute("aria-label")==="Close dialog"&&Boolean(b.querySelector("svg"))&&!b.textContent.trim()})()'), true);
  await capture("modal"); await click('[data-file-dialog=folder] .modal-close-button');
  await wait('!document.querySelector("[data-file-dialog=folder]")');
  pass("The shared guarded dialog focuses its editable field and its labelled X closes it without applying the file operation.");

  const point = await evaluate('(()=>{const b=document.querySelector("#open-settings").getBoundingClientRect();return{x:b.left+b.width/2,y:b.top+b.height/2}})()');
  await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  await wait('document.querySelector(".tooltip[role=tooltip]")?.textContent.includes("Settings")', "delayed styled literal tooltip");
  assert.equal(await evaluate('(()=>{const t=document.querySelector(".tooltip"),b=t.getBoundingClientRect(),e=document.querySelector("#open-settings");return b.left>=7&&b.right<=innerWidth-7&&b.top>=7&&b.bottom<=innerHeight-7&&(e.getAttribute("aria-describedby")??"").split(/\\s+/).includes(t.id)})()'), true);
  await capture("tooltip"); await press("Escape", "Escape", 27); await wait('!document.querySelector(".tooltip")');
  assert.match(await evaluate('document.querySelector("#open-settings").getAttribute("title")'), /Settings/);
  pass("Trusted pointer hover displays a bounded, associated tooltip; Escape removes it and restores the original native title without activating a control.");

  await click("#open-settings"); await wait('document.querySelector("#settings-dialog").open', "actual Settings");
  const pageBefore = await evaluate('(()=>{const host=document.querySelector("[data-settings-page-host]");globalThis.uiPolishSettingsPage={host,first:host.firstElementChild};return host.textContent})()');
  await click('[data-settings-nav-search]'); await command("Input.insertText", { text: "hOtKeYs" });
  await wait('(()=>{const r=document.querySelector("[data-settings-search-results]");return r&&!r.hidden&&r.querySelectorAll("[data-settings-search-tab=hotkeys]").length===1})()', "Hotkeys page result in the Settings search sidebar");
  assert.equal(await evaluate('document.querySelector("[data-settings-page-host]").textContent'), pageBefore);
  assert.equal(await evaluate('uiPolishSettingsPage.host===document.querySelector("[data-settings-page-host]")&&uiPolishSettingsPage.first===uiPolishSettingsPage.host.firstElementChild'), true);
  await evaluate('delete globalThis.uiPolishSettingsPage;true');
  await capture("settings-search"); await press("Enter", "Enter", 13);
  await wait('app.settingsController.selectedPage==="hotkeys"&&document.querySelector("#hotkey-settings-host")?.getBoundingClientRect().width>0&&document.querySelector("[data-settings-nav-search]").value==="hOtKeYs"', "Enter opens Hotkeys while retaining the search query");
  await click('[data-settings-nav-search]'); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text: "no-such-settings-page" });
  await wait('Boolean(document.querySelector("[data-settings-nav-empty]"))', "Settings empty search status"); await capture("settings-search-empty");
  await press("Escape", "Escape", 27); await wait('document.querySelector("#settings-dialog").open&&document.querySelector("[data-settings-nav-search]").value===""&&!document.querySelector("#appearance-tab").hidden', "Escape clears the filter without closing Settings");
  await click('[data-settings-nav-label="General"]');
  await wait('document.querySelector("[data-settings-nav-item][aria-current=page]")?.dataset.settingsNavLabel==="General"');
  pass("Settings search preserves the actual current page/form, opens a matching page with Enter while retaining its query, shows an empty status and restores normal navigation on Escape.");
  await capture("settings");
  try {
    await command("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: false });
    await wait('innerWidth===360&&document.querySelector("#settings-dialog .settings-content").getBoundingClientRect().width>250', "usable narrow Settings content");
    assert.equal(await evaluate('(()=>{const d=document.querySelector("#settings-dialog"),b=d.getBoundingClientRect(),c=d.querySelector(".settings-content");return b.left>=0&&b.right<=innerWidth&&d.scrollWidth<=d.clientWidth+1&&c.scrollWidth<=c.clientWidth+1})()'), true);
    assert.equal(await evaluate('(()=>{const n=document.querySelector("#settings-dialog .settings-navigation"),c=getComputedStyle(n),b=n.getBoundingClientRect();return ["auto","scroll"].includes(c.overflowY)&&b.height>0&&b.height<=240&&b.left>=0&&b.right<=innerWidth})()'), true);
    await capture("settings-narrow");
  } finally { await command("Emulation.setDeviceMetricsOverride", viewport); }
  await click('[data-close-dialog="settings-dialog"]'); await wait('!document.querySelector("#settings-dialog").open');
  pass("Settings retains its controls in the normal viewport and has contained content wider than 250px in a 360px viewport, with independently scrollable navigation.");

  const explorerId = await evaluate('(async()=>{const leaf=app.workspace.getLeaf("tab");globalThis.uiPolishExplorer=leaf;await leaf.setViewState({type:"file-explorer",state:{}});app.workspace.setActiveLeaf(leaf);return leaf.id})()');
  const pane = `[data-file-explorer=${JSON.stringify(explorerId)}]`; await wait(`document.querySelector(${JSON.stringify(pane + ' [data-explorer-action="sort"]')})?.disabled===false`);
  assert.deepEqual(await evaluate('Array.from(uiPolishExplorer.view.contentEl.querySelectorAll(".file-explorer-controls [data-explorer-action]")).map(e=>e.dataset.explorerAction)'), ["new-note", "new-folder", "sort", "auto-reveal", "collapse"]);
  assert.equal(await evaluate('!uiPolishExplorer.view.contentEl.querySelector("details,select")'),true);
  await openExplorerOptions({evaluate,command,click,press,wait,report},pane);
  await capture("explorer-options"); await click(explorerActionSelector(explorerId,"refresh"));
  await wait('!document.querySelector(".menu")&&!uiPolishExplorer.view.contentEl.querySelector("[data-explorer-action=sort]").disabled', "the real pane menu dismisses and guarded Refresh finishes");
  const previousWidth = await evaluate('(()=>{const e=uiPolishExplorer.view.contentEl;const old=e.style.maxWidth;e.style.maxWidth="120px";return old})()');
  try {
    assert.equal(await evaluate('(()=>{const p=uiPolishExplorer.view.contentEl.querySelector(".file-explorer-controls"),b=p.getBoundingClientRect();return b.width<=120&&[...p.querySelectorAll("button")].every(e=>{const r=e.getBoundingClientRect();return r.left>=b.left-1&&r.right<=b.right+1&&r.width>=26})})()'), true);
    await capture("explorer-narrow-pane");
  } finally { await evaluate(`(async()=>{const leaf=uiPolishExplorer;leaf.view.contentEl.style.maxWidth=${JSON.stringify(previousWidth)};await app.workspace.closeLeaf(leaf);delete globalThis.uiPolishExplorer;return !app.workspace.getLeafById(${JSON.stringify(explorerId)})})()`); }
  pass("Files keeps five primary icons, opens its real pane menu with trusted input, runs guarded Refresh without a disclosure/select row, and wraps every primary control inside a constrained 120px pane.");

  // This retained-editor workflow needs a real note; fresh startup itself is checked separately.
  await evaluate('app.openFile("Welcome.md")');
  await wait('app.workspace.getActiveFile()?.path==="Welcome.md"&&app.workspace.activeLeaf.view.getViewType()==="markdown"&&Boolean(app.workspace.activeLeaf.session)&&typeof app.workspace.activeLeaf.view.editor?.getValue()==="string"', "explicit Welcome fixture for retained-editor context actions");
  report.uiPolishNavigationFixture = { note: "Welcome.md", setup: "explicit App.openFile before retained-editor context-menu checks" };
  const contextPath = "UI polish context target.md";
  await evaluate(`(async()=>{const leaf=app.workspace.activeLeaf;globalThis.uiPolishNavigation={leaf,view:leaf.view,session:leaf.session,editor:leaf.view.editor,value:leaf.view.editor?.getValue()};await app.vault.create(${JSON.stringify(contextPath)},"# Selected file context\\n");return true})()`);
  const contextSelector = `[data-note-path=${JSON.stringify(contextPath)}]`;
  const contextMenu = async () => {
    await wait(`document.querySelector(${JSON.stringify(contextSelector)})`, "selected context target is present in the actual file tree");
    const p = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(contextSelector)});e.scrollIntoView({block:"center"});const b=e.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2,h=document.elementFromPoint(x,y);return{x,y,reachable:b.width>0&&b.height>0&&(h===e||e.contains(h))}})()`);
    assert.equal(p.reachable, true); await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
    for (const type of ["mousePressed", "mouseReleased"]) { await command("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, button: "right", clickCount: 1 }); }
    await wait('document.querySelector(".menu [data-file-navigate=tab]")', "selected-file navigation menu");
    assert.equal(await evaluate('app.workspace.activeLeaf===uiPolishNavigation.leaf'), true, "Right-clicking another file must not change the source owner");
  };
  try {
    await contextMenu(); await capture("file-navigation");
    assert.equal(await evaluate('document.querySelectorAll(".menu [data-file-navigate=tab]").length'), 1);
    await click('.menu [data-file-navigate="tab"]');
    await wait(`app.workspace.getActiveFile()?.path===${JSON.stringify(contextPath)}&&app.workspace.activeLeaf!==uiPolishNavigation.leaf`, "the clicked file opens in its own tab");
    await evaluate('(async()=>{await app.workspace.closeLeaf(app.workspace.activeLeaf);app.workspace.setActiveLeaf(uiPolishNavigation.leaf);return true})()');
    await contextMenu(); await click('.menu [data-file-navigate="split"]');
    await wait(`app.workspace.getActiveFile()?.path===${JSON.stringify(contextPath)}&&app.workspace.activeLeaf.parent!==uiPolishNavigation.leaf.parent`, "the clicked file opens to the right");
    assert.equal(await evaluate('(()=>{const s=uiPolishNavigation;return s.leaf.view===s.view&&s.leaf.session===s.session&&s.leaf.view.editor===s.editor&&s.editor?.getValue()===s.value})()'), true);
  } finally { await evaluate('(async()=>{const s=uiPolishNavigation;if(app.workspace.activeLeaf!==s.leaf)await app.workspace.closeLeaf(app.workspace.activeLeaf);app.workspace.setActiveLeaf(s.leaf);delete globalThis.uiPolishNavigation;return true})()'); }
  pass("Trusted right-click actions open the clicked file in a new tab or right-hand pane exactly once while retaining the other active note's view, shared session, editor and full text.");
  report.uiPolish = { host, images, comparisonTarget: "Obsidian 1.15.1 default theme", originalRuntimeEquivalence: "not established", ime: "composition guards have focused event tests; native IME sessions are outside this workflow" };
}
