import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";

const logicalHeadingText = element => element ? [...element.childNodes].filter(node => node.nodeType !== 1 || !node.matches("button.reading-fold-toggle")).map(node => node.textContent).join("") : null;

export function pixel(width = 1, height = 1) {
  const chunk = (name, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const content = Buffer.concat([Buffer.from(name), data]);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(content));
    return Buffer.concat([length, content, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const row = Buffer.alloc(1 + width * 4);
  for (let x = 0; x < width; x++) { row.set([0, 190, 140, 255], 1 + x * 4); }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export async function checkReadingView({ directory, evaluate, command, click, press, wait, afterReload, report }) {
  const path = "Reading check.md";
  const image = "Reading pixel.png";
  const content = [
    "---", "title: Hidden reading metadata", "---",
    "# Reading heading", "",
    "A **bold** *emphasis* ~~removed~~ and `inline` text. Unicode \u03bb \u4e2d\u6587. ==A **highlight**== and `==literal code==`.", "",
    "> A quotation", "",
    "- First item", "- [x] Finished task", "", "1. Ordered item", "",
    "| Item | Value |", "| --- | --- |", "| One | Two |", "",
    "```javascript", 'const example = "<safe>";', "```", "",
    "[Jump to heading](#Second%20heading)", "",
    "[Linked note](Linked%20reading.md#Destination)", "",
    "[[Linked reading#Destination|Wiki alias]]", "",
    "![Local pixel](Reading%20pixel.png)", "", "![[Reading pixel.png]]", "",
    ...Array.from({ length: 12 }, (_, index) => [`Paragraph ${index + 1} before the anchor destination.`, ""]).flat(),
    "## Second heading", "", "Second section.", "",
    "<script>globalThis.readingUnsafe=true</script>",
    '<a href="javascript:globalThis.readingUnsafe=true">Unsafe link</a>',
    '<img src="https://example.invalid/slopsidian-reading-test.png" onerror="globalThis.readingUnsafe=true">',
    '<svg onload="globalThis.readingUnsafe=true"></svg>', "",
  ].join("\r\n");
  const original = Buffer.concat([Buffer.from([239, 187, 191]), Buffer.from(content)]);
  await writeFile(join(directory, path), original);
  await writeFile(join(directory, "Linked reading.md"), "# Destination\r\n\r\nThe linked note.\r\n");
  await writeFile(join(directory, image), pixel());
  await evaluate(`(async()=>{await app.vault.refresh();await app.metadataCache.refresh();await app.openFile(${JSON.stringify(path)});app.workspace.activeLeaf.view.setMode("source")})()`);
  await wait(`app.current?.file.path===${JSON.stringify(path)}&&!app.changingVault`, "reading fixture is open");
  assert.equal(await evaluate("document.title"), "Slopsidian");
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#blazor-error-ui")).display'), "none", "The framework error banner should be hidden in a working workspace.");
  assert.equal(await evaluate("app.editor.getValue()"), content);
  const active = ".workspace-tabs.mod-active .workspace-leaf:not([hidden])";
  const preview = active + " .markdown-preview-view";
  const toggle = active + ' [data-workspace-action="toggle-reading-view"]';
  const pass = text => { report.checks.push(text); console.log("PASS " + text); };
  const visibleClick = async selector => {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:"center"})`);
    await click(selector);
  };

  await click(toggle);
  await wait('app.workspace.activeLeaf.view.getMode()==="preview"', "reading view button");
  await wait(`document.querySelectorAll(${JSON.stringify(preview + " img")}).length===2&&[...document.querySelectorAll(${JSON.stringify(preview + " img")})].every(image=>image.complete&&image.naturalWidth===1)`, "actual local Markdown and wiki image pixels");
  await evaluate("app.workspace.activeLeaf.view.currentMode.whenReady()");
  const readingSvg = readingSvgSafetyExpressions("__readingSvgSafety", preview);
  try {
    assertReadingSvgSafety(assert, await evaluate(readingSvg.capture));
    const rendered = await evaluate(`(()=>{const view=document.querySelector(${JSON.stringify(preview)});return {
      heading:(${logicalHeadingText.toString()})(view.querySelector("h1")),bold:view.querySelector("strong")?.textContent,
      emphasis:view.querySelector("em")?.textContent,removed:view.querySelector("del")?.textContent,
      highlight:view.querySelector("mark")?.textContent,highlightBold:view.querySelector("mark strong")?.textContent,
      literalHighlight:[...view.querySelectorAll("code")].some(code=>code.textContent==="==literal code=="&&!code.querySelector("mark")),
      code:view.querySelector("pre code")?.textContent,table:view.querySelector("td")?.textContent,
      quote:view.querySelector("blockquote")?.textContent,ordered:!!view.querySelector("ol li"),
      task:view.querySelector('input[type="checkbox"]')?.checked,taskDisabled:view.querySelector("input")?.disabled,
      leakedFrontmatter:view.textContent.includes("Hidden reading metadata"),
      unsafe:!!view.querySelector("script,iframe,[onerror],[onload]"),
      unsafeHref:!!view.querySelector('a[href^="javascript:"]'),
      sourceHidden:app.workspace.activeLeaf.view.sourceEl.hidden,
      imageUrls:[...view.querySelectorAll("img")].map(image=>image.src)
    }})()`);
    assert.equal(rendered.heading, "Reading heading");
    assert.equal(rendered.bold, "bold");
    assert.equal(rendered.emphasis, "emphasis");
    assert.equal(rendered.removed, "removed");
    assert.equal(rendered.highlight, "A highlight");
    assert.equal(rendered.highlightBold, "highlight");
    assert.equal(rendered.literalHighlight, true);
    assert.ok(rendered.code.includes('const example = "<safe>";'));
    assert.equal(rendered.table, "One");
    assert.match(rendered.quote, /A quotation/);
    assert.ok(rendered.ordered && rendered.task && rendered.sourceHidden);
    assert.equal(rendered.taskDisabled, false, "current writable Reading tasks use the guarded source editor");
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(preview + ' input[type="checkbox"]')}).hasAttribute("data-reading-task-line")`), true);
    assert.equal(rendered.leakedFrontmatter, false);
    assert.equal(rendered.unsafe, false);
    assertReadingSvgSafety(assert, await evaluate(readingSvg.proof));
    assert.equal(rendered.unsafeHref, false);
    assert.ok(rendered.imageUrls.every(url => url.startsWith("blob:")));
  } finally { await evaluate(readingSvg.release); }
  assert.equal(await evaluate("globalThis.readingUnsafe"), undefined);
  assert.equal(await evaluate("app.dirty"), false);
  assert.deepEqual(await readFile(join(directory, path)), original);
  pass("Reading view renders real headings, formatting, nested highlights, literal code, lists/tasks, tables and local images without executing note HTML or changing its bytes.");

  await evaluate('app.commands.addCommand({id:"reading-test:editor",name:"Reading test editor callback",editorCallback:()=>{globalThis.readingEditorRan=true}})');
  assert.equal(await evaluate('app.commands.status().find(command=>command.id==="reading-test:editor").enabled'), false);
  await evaluate(`globalThis.readingClicks=[];document.addEventListener("click",event=>{const link=event.target instanceof Element?event.target.closest("a"):null;if(link)readingClicks.push({href:link.getAttribute("href"),wiki:link.dataset.slopsidianLink,button:event.button,prevented:event.defaultPrevented,connected:link.isConnected,path:app.current?.file.path})},true)`);
  await visibleClick(preview + ' a[href="#Second%20heading"]');
  await wait(`(()=>{const view=document.querySelector(${JSON.stringify(preview)});const heading=view.querySelector("h2").getBoundingClientRect();const bounds=view.getBoundingClientRect();return heading.top>=bounds.top&&heading.bottom<=bounds.bottom})()`, "same-note heading has actually been revealed");
  assert.equal(await evaluate('app.workspace.activeLeaf.view.getMode()'), "preview");
  await visibleClick(preview + ' a[href="Linked%20reading.md#Destination"]');
  try {
    await wait('app.current?.file.path==="Linked reading.md"&&app.workspace.activeLeaf.view.getMode()==="preview"', "normal Markdown link navigation");
  } catch (error) {
    const state = await evaluate('({clicks:globalThis.readingClicks,path:app.current?.file.path,mode:app.workspace.activeLeaf.view.getMode(),history:app.workspace.activeLeaf.history,errors:document.querySelector("#client-errors")?.textContent,files:app.vault.getFiles().map(file=>({path:file.path,extension:file.extension})),links:[...app.workspace.activeLeaf.containerEl.querySelectorAll("a")].map(link=>({href:link.getAttribute("href"),wiki:link.dataset.slopsidianLink,element:link instanceof Element}))})');
    throw new Error("Reading link navigation failed: " + JSON.stringify(state), { cause: error });
  }
  assert.equal(await evaluate(`(${logicalHeadingText.toString()})(document.querySelector(${JSON.stringify(preview + " h1")}))`), "Destination");
  await click(active + ' button[aria-label="Back (Alt+Left)"]');
  await wait(`app.current?.file.path===${JSON.stringify(path)}`, "reading link history");
  await visibleClick(preview + " a[data-slopsidian-link]");
  await wait('app.current?.file.path==="Linked reading.md"', "wiki-link navigation");
  await click(active + ' button[aria-label="Back (Alt+Left)"]');
  await wait(`app.current?.file.path===${JSON.stringify(path)}`, "return to reading fixture");
  pass("Markdown links, heading anchors and wiki aliases navigate actual vault notes; editor-only commands are disabled in reading view.");

  await press("e", "KeyE", 69, 2);
  await wait('app.workspace.activeLeaf.view.getMode()==="source"', "Ctrl+E returns to editing");
  assert.equal(await evaluate('app.commands.status().find(command=>command.id==="reading-test:editor").enabled'), true);
  await evaluate('app.commands.removeCommand("reading-test:editor")');
  await press("End", "End", 35, 2);
  await press("Enter", "Enter", 13);
  await command("Input.insertText", { text: "**Unsaved preview text**" });
  await wait("app.dirty", "reading fixture is dirty");
  await press("e", "KeyE", 69, 2);
  await wait(`app.workspace.activeLeaf.view.getMode()==="preview"&&[...document.querySelectorAll(${JSON.stringify(preview + " strong")})].some(element=>element.textContent==="Unsaved preview text")`, "reading view uses the unsaved document");
  assert.equal(await evaluate("app.dirty"), true);
  assert.deepEqual(await readFile(join(directory, path)), original);
  await press("e", "KeyE", 69, 2);
  await wait('app.workspace.activeLeaf.view.getMode()==="source"');
  await press("z", "KeyZ", 90, 2);
  await wait('!app.editor.getValue().includes("Unsaved preview text")', "mode toggling preserves undo");
  await press("y", "KeyY", 89, 2);
  await wait('app.editor.getValue().includes("Unsaved preview text")', "mode toggling preserves redo");
  await press("s", "KeyS", 83, 2);
  await wait("!app.dirty&&!app.workspace.activeLeaf.session.isSaving", "reading fixture is saved");
  assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + await evaluate("app.editor.getValue()"));
  pass("Ctrl+E renders unsaved edits without saving them, retains undo/redo, and Ctrl+S preserves UTF-8 BOM and CRLF.");

  await press("e", "KeyE", 69, 2);
  await wait('app.workspace.activeLeaf.view.getMode()==="preview"');
  const readingLeaf = await evaluate("app.workspace.activeLeaf.id");
  const groups = await evaluate('document.querySelectorAll(".workspace-tabs").length');
  await evaluate('app.commands.execute("workspace:split-vertical")');
  await wait(`document.querySelectorAll(".workspace-tabs").length===${groups + 1}`, "reading-view split");
  assert.equal(await evaluate("app.workspace.activeLeaf.view.getMode()"), "preview");
  assert.equal(await evaluate("document.activeElement===app.workspace.activeLeaf.view.previewEl"), true);
  await press("e", "KeyE", 69, 2);
  await wait('app.workspace.activeLeaf.view.getMode()==="source"');
  await press("End", "End", 35, 2);
  await press("Enter", "Enter", 13);
  await command("Input.insertText", { text: "**Mirrored pane**" });
  await wait(`(()=>{const leaf=app.workspace.getLeafById(${JSON.stringify(readingLeaf)});return leaf.view.getMode()==="preview"&&[...leaf.containerEl.querySelectorAll(".markdown-preview-view strong")].some(element=>element.textContent==="Mirrored pane")})()`, "a source pane updates the other reading pane");
  assert.equal(await evaluate("app.workspace.activeLeaf.view.getMode()"), "source");
  await press("s", "KeyS", 83, 2);
  await wait("!app.dirty&&!app.workspace.activeLeaf.session.isSaving");
  pass("Split panes keep independent source/reading modes while a shared document updates rendered output live.");

  const sourceLeaf = await evaluate("app.workspace.activeLeaf.id");
  const expectedText = await evaluate("app.editor.getValue()");
  const layout = await evaluate("(async()=>{await app.workspace.flushLayout();return app.workspace.getLayout()})()");
  await command("Page.reload");
  await afterReload();
  await wait(`app.workspace.getLeafById(${JSON.stringify(readingLeaf)})?.view.getMode()==="preview"&&app.workspace.getLeafById(${JSON.stringify(sourceLeaf)})?.view.getMode()==="source"`, "per-pane view modes after a real reload");
  assert.deepEqual(await evaluate("app.workspace.getLayout()"), layout);
  assert.equal(await evaluate("app.editor.getValue()"), expectedText);
  await click(toggle);
  await wait('app.workspace.activeLeaf.view.getMode()==="preview"');
  assert.equal(await evaluate("document.title"), "Slopsidian");
  assert.equal(await evaluate('getComputedStyle(document.querySelector("#blazor-error-ui")).display'), "none", "The framework error banner should remain hidden after reload.");
  assert.equal(await evaluate("globalThis.readingUnsafe"), undefined);
  pass("Real page reload preserves both reading/source pane modes and exact note content under the Slopsidian display name.");
  const external = "# External rendered\r\n\r\n**Updated disk**\r\n";
  await writeFile(join(directory, path), Buffer.concat([Buffer.from([239, 187, 191]), Buffer.from(external)]));
  await wait(`app.editor.getValue()===${JSON.stringify(external)}&&document.querySelector(${JSON.stringify(preview + " strong")})?.textContent==="Updated disk"`, "clean reading pane receives an external disk edit");
  assert.equal(await evaluate("app.dirty"), false);
  await writeFile(join(directory, path), Buffer.concat([Buffer.from([239, 187, 191]), Buffer.from(expectedText)]));
  await wait(`app.editor.getValue()===${JSON.stringify(expectedText)}&&document.querySelectorAll(${JSON.stringify(preview + " img")}).length===2&&[...document.querySelectorAll(${JSON.stringify(preview + " img")})].every(image=>image.complete&&image.naturalWidth===1)`, "restored rich reading fixture");
  pass("External changes to a clean note refresh its actual rendered reading panes without creating unsaved edits.");
}

// Shared assertions for original Reading controls and inert rendered diagram output.
// Capture actual original heading controls; renderer-created or class-spoofed SVGs never qualify.
async function readingSvgSafety(action, key, selector, token) {
  if (action === "release") { const held = globalThis[key]; if (held?.token === token) delete globalThis[key]; return !held || held.token === token; }
  const roots = () => [...document.querySelectorAll(selector)];
  const owner = root => {
    const leaf = app.workspace.leaves().find(candidate => candidate.view.previewEl === root), view = leaf?.view, reading = view?.reading;
    if (!leaf || !reading || reading.containerEl !== root || root.ownerDocument !== document) throw Error("Reading SVG inventory has no original workspace owner");
    return { leaf, view, reading, root };
  };
  if (action === "capture") {
    if (globalThis[key]) throw Error("Reading SVG inventory already owns this phase");
    const selected = roots(); if (!selected.length) throw Error("Missing Reading SVG inventory root");
    for (const root of selected) await owner(root).reading.whenReady();
    if (roots().length !== selected.length || roots().some((root, index) => root !== selected[index])) throw Error("Reading roots changed while capturing original controls");
    const canonical = app.plugins.require("obsidian").getIcon("lucide-chevron-down");
    const fallback = document.createElementNS("http://www.w3.org/2000/svg", "svg"), use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    fallback.classList.add("svg-icon"); fallback.setAttribute("aria-hidden", "true"); fallback.setAttribute("viewBox", "0 0 24 24");
    use.setAttribute("href", "lucide-icons.svg#chevron-down"); fallback.appendChild(use);
    const entries = selected.map(root => {
      const entry = owner(root), { reading } = entry, context = reading.foldingContext, folding = reading.folding;
      const controls = folding ? [...folding.controls] : [];
      return { ...entry, context, folding, section: context?.section, inventory: context?.inventory,
        headings: controls.map(([heading, button]) => {
          const svg = button.querySelector(":scope > svg");
          if (!svg || button.querySelectorAll("svg").length !== 1 || !(canonical && svg.isEqualNode(canonical) || svg.isEqualNode(fallback))) throw Error("A mapped heading control does not contain the original canonical chevron");
          return { heading, element: heading.element, line: heading.line, level: heading.level, button, svg, markup: svg.outerHTML };
        }) };
    });
    globalThis[key] = { token, root: app.vault.rootPath, entries };
  }
  const captured = globalThis[key]; if (!captured || captured.token !== token) throw Error("Missing original Reading SVG inventory owner");
  const current = roots();
  const rootsHeld = app.vault.rootPath === captured.root && current.length === captured.entries.length && captured.entries.every((entry, index) => {
    const { leaf, view, reading, root, context, folding, section, inventory } = entry;
    return current[index] === root && root.isConnected && root.ownerDocument === document && app.workspace.getLeafById(leaf.id) === leaf
      && leaf.view === view && view.previewEl === root && view.reading === reading && reading.containerEl === root
      && reading.foldingContext === context && reading.folding === folding && context?.section === section && context?.inventory === inventory
      && (!context || context.ready && context.owned() && section.parentElement === root)
      && (!folding || !folding.isDisposed && folding.root === root && folding.section === section && folding.inventory === inventory && folding.controls.size === entry.headings.length);
  });
  const headingOwnersHeld = rootsHeld && captured.entries.every(entry => entry.headings.every(row => {
    const { heading, element, line, level, button, svg, markup } = row;
    return entry.inventory.headings.includes(heading) && heading.element === element && heading.line === line && heading.level === level
      && entry.folding.controls.get(heading) === button && element.parentElement === entry.section && element.tagName === "H" + level
      && element.dataset.sourceLine === String(line) && button.parentElement === element && button.dataset.readingFoldToggle === String(line)
      && button.ownerDocument === document && button.querySelector(":scope > svg") === svg && button.querySelectorAll("svg").length === 1
      && svg.isConnected && svg.outerHTML === markup;
  }));
  const noAdditionalSvg = headingOwnersHeld && captured.entries.every(entry => {
    const present = [...entry.root.querySelectorAll("svg")], original = entry.headings.map(row => row.svg);
    return present.length === original.length && present.every(svg => original.includes(svg));
  });
  return { rootsHeld, headingOwnersHeld, noAdditionalSvg,
    headingSvgs: captured.entries.reduce((sum, entry) => sum + entry.headings.length, 0),
    iframes: current.reduce((sum, root) => sum + root.querySelectorAll("iframe").length, 0),
    engineVectors: document.querySelectorAll("[data-mermaid-status] svg, [data-mermaid-status] iframe").length };
}

export function readingSvgSafetyExpressions(key, selector) {
  const token = globalThis.crypto.randomUUID();
  const expression = action => `(${readingSvgSafety.toString()})(${JSON.stringify(action)},${JSON.stringify(key)},${JSON.stringify(selector)},${JSON.stringify(token)})`;
  return { capture: expression("capture"), proof: expression("proof"), release: expression("release") };
}

export function assertReadingSvgSafety(assert, proof) {
  assert.equal(proof.rootsHeld, true, "Original Reading root, view, folding controller and inventory identities are retained");
  assert.equal(proof.headingOwnersHeld, true, "Only the original source-mapped heading/button/SVG owners qualify");
  assert.equal(proof.noAdditionalSvg, true, "No additional vector enters the Reading document");
  assert.equal(proof.iframes, 0, "No embedded iframe enters the Reading document");
  assert.equal(proof.engineVectors, 0, "Mermaid engine SVG/iframe never enters a rendered block in the document");
}
