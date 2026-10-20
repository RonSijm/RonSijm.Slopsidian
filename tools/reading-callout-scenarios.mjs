import assert from "node:assert/strict";
import { checkCalloutPalette } from "./callout-palette-probe.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const q = JSON.stringify, root = "app.workspace.activeLeaf.view.previewEl", marker = '[data-reading-callouts-probe="current"]', key = "fold-state-v1";
const panel = '[data-reading-search="true"]', query = panel + ' [data-reading-search-query]';
const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const pass = (report, text) => { report.checks.push(text); console.log("PASS " + text); };
const encode = value => Buffer.from("\ufeff" + JSON.stringify(value, null, 2).replaceAll("\n", "\r\n") + "\r\n");
function state() {
  const root = app.workspace.activeLeaf.view.previewEl, own = element => element.closest(".markdown-preview-view") === root;
  return { callouts: [...root.querySelectorAll('.callout-title[data-reading-callout-toggle]')].filter(own).map(summary => ({ line: Number(summary.dataset.readingCalloutToggle), open: summary.parentElement.matches(":not(.is-collapsed)"), visible: summary.checkVisibility() })),
    embeddedControls: root.querySelectorAll('.markdown-embed [data-reading-callout-toggle]').length,
    rawDetailsOpen: [...root.querySelectorAll('details:not(.callout)')].filter(own).map(details => details.open) };
}
function remembered(path) { return (app.loadLocalStorage("fold-state-v1")?.records ?? []).find(record => record.channel === "reading-callouts" && record.path === path) ?? null; }
const selector = line => marker + ` [data-reading-callout-toggle=${q(String(line))}]`;
async function installed(tools, path) {
  await tools.wait(`app.workspace.getActiveFile()?.path===${q(path)}&&app.workspace.activeLeaf.view.getMode()==="preview"&&${root}.querySelector('[data-reading-callout-toggle]')`, "current original Reading callout controls");
  await tools.evaluate(`(()=>{for(const old of document.querySelectorAll('[data-reading-callouts-probe]'))delete old.dataset.readingCalloutsProbe;${root}.dataset.readingCalloutsProbe="current"})()`);
}
async function reading(tools, path) {
  await tools.evaluate(`(async()=>{await app.openFile(${q(path)});app.workspace.activeLeaf.view.setEditingMode("preview",false);await app.workspace.activeLeaf.view.currentMode.whenReady()})()`);
  await installed(tools, path);
}
async function isOpen(tools, line, value) { assert.equal(await tools.evaluate(`document.querySelector(${q(selector(line))})?.parentElement.matches(":not(.is-collapsed)")`), value); }
async function pointer(tools, line) {
  await tools.evaluate(`document.querySelector(${q(selector(line))}).scrollIntoView({block:"center"})`); await tools.click(selector(line));
}
async function keyboard(tools, line, space = false) {
  const before = await tools.evaluate(`(()=>{const summary=document.querySelector(${q(selector(line))});summary.scrollIntoView({block:"center"});summary.focus({preventScroll:true});return {focused:document.activeElement===summary,open:summary.parentElement.matches(":not(.is-collapsed)")}})()`);
  assert.equal(before.focused, true);
  const event = { key: space ? " " : "Enter", code: space ? "Space" : "Enter", windowsVirtualKeyCode: space ? 32 : 13, nativeVirtualKeyCode: space ? 32 : 13, modifiers: 0 }, text = space ? " " : "\r";
  await tools.command("Input.dispatchKeyEvent", { type: "keyDown", ...event, text, unmodifiedText: text }); await tools.command("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  await tools.wait(`document.querySelector(${q(selector(line))})?.parentElement.matches(":not(.is-collapsed)")===${!before.open}`, "trusted " + (space ? "Space" : "Enter") + " toggles the callout title");
}
async function assertRemembered(tools, path, lines) {
  const record = await tools.evaluate(invoke(remembered, path)); assert.ok(record && /^[a-f0-9]{64}$/.test(record.source)); assert.deepEqual(record.value, lines); return record;
}
async function closeFind(tools) { if (await tools.evaluate(`Boolean(document.querySelector(${q(panel)}))`)) await tools.click(panel + ' button[name="close"]'); }
async function find(tools, text) {
  assert.equal(await tools.evaluate('app.commands.executeCommandById("editor:open-search")'), true);
  await tools.click(query);
  await tools.command("Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
  await tools.command("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
  await tools.command("Input.insertText", { text });
  await tools.wait(`document.querySelector(${q(panel)})?.dataset.readingSearchCount!=="0"`, "Reading Find indexes captured callouts");
}

function presentationState(lines) {
  const root = app.workspace.activeLeaf.view.previewEl;
  const rect = element => element?.getBoundingClientRect().toJSON() ?? null;
  const own = element => element.closest(".markdown-preview-view") === root;
  return Object.fromEntries(Object.entries(lines).map(([name, line]) => {
    const callout = [...root.querySelectorAll(".callout[data-source-line]")].find(element => own(element) && Number(element.dataset.sourceLine) === line);
    if (!callout) { return [name, null]; }
    const title = callout.querySelector(":scope > .callout-title"), inner = title?.querySelector(":scope > .callout-title-inner");
    const glyph = title?.querySelector(":scope > .callout-icon"), icon = glyph?.querySelector("svg"), fold = title?.querySelector(":scope > .callout-fold"), foldIcon = fold?.querySelector("svg");
    const body = callout.querySelector(":scope > .callout-content"), input = body?.querySelector('input[type="checkbox"]');
    const style = getComputedStyle(callout), titleStyle = title && getComputedStyle(title), foldStyle = fold && getComputedStyle(fold);
    return [name, {
      line, tag: callout.tagName, titleTag: title?.tagName, type: callout.dataset.callout,
      metadata: callout.dataset.calloutMetadata ?? null, foldMarker: callout.dataset.calloutFold ?? null,
      open: callout.classList.contains("is-collapsible") ? !callout.classList.contains("is-collapsed") : null,
      collapsible: callout.classList.contains("is-collapsible"), collapsed: callout.classList.contains("is-collapsed"), foldCollapsed: fold?.classList.contains("is-collapsed") ?? null,
      title: inner?.textContent, titleStrong: inner?.querySelector("strong")?.textContent ?? null, titleCode: inner?.querySelector("code")?.textContent ?? null,
      titleChildren: [...title?.children ?? []].map(element => ({ tag: element.tagName, kind: ["callout-icon", "callout-title-inner", "callout-fold"].find(value => element.classList.contains(value)) ?? element.className })),
      bodyCount: callout.querySelectorAll(":scope > .callout-content").length, foldCount: title?.querySelectorAll(":scope > .callout-fold").length ?? 0,
      bodyVisible: body?.checkVisibility() ?? false, bodyStrong: body?.querySelector("strong")?.textContent ?? null,
      bodyAlias: body?.querySelector("a[data-slopsidian-link]")?.textContent ?? null,
      task: input ? { checked: input.checked, disabled: input.disabled } : null,
      glyph: glyph?.dataset.slopsidianCalloutIcon, iconClasses: icon?.getAttribute("class"), iconUse: icon?.querySelector("use")?.getAttribute("href") ?? null,
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
      gap: titleStyle?.columnGap, alignItems: titleStyle?.alignItems, titleLineHeight: titleStyle?.lineHeight,
      foldPaddingEnd: foldStyle?.paddingInlineEnd, foldFollowsTitle: Boolean(fold && fold.previousElementSibling === inner),
      contentOverflowX: body ? getComputedStyle(body).overflowX : null,
      callout: rect(callout), titleBox: rect(title), innerBox: rect(inner), icon: rect(icon), fold: rect(fold), foldIcon: rect(foldIcon),
      titleClientWidth: title?.clientWidth, titleScrollWidth: title?.scrollWidth,
    }];
  }));
}

/** Parent selects and runs this through its hidden target; this module never opens a host. */
export async function checkReadingCalloutPresentation(tools) {
  const { directory, evaluate, command, wait, report, capture } = tools;
  const folder = "Reading callout presentation", path = folder + "/Presentation.md";
  const markerLine = "> [!  Custom Type |  meta|flag ]+ **Rich** `title`";
  const nestedLine = "> > [!TIP]- Nested content", defaultLine = "> [!CUSTOM-LONG-TYPE]", titleOnlyLine = "> [!note]- **Title without a body**";
  const quoteLine = "> [!quote] Quotation", longLine = "> [!note]+ A deliberately long callout title that wraps onto several lines in a narrow reading section while its icon and chevron keep their original geometry";
  const text = ["---", 'opaque: "Preserve presentation λ 😀"', "---", "# Callout presentation", "", markerLine,
    "> Rich **body** with [[Target|Rendered alias]] and `inline`.", "> - [ ] Original task", ">", nestedLine, "> > Nested **content**.", "> > - [ ] Nested original task", "",
    defaultLine, "> Default normalized title body.", "", titleOnlyLine, "", quoteLine, "> Quote glyph body.", "", longLine, "> Narrow body remains available.", "", "Untouched final prose Ω.", ""].join("\r\n");
  const sourceLines = text.split("\r\n"), lines = { metadata: sourceLines.indexOf(markerLine), nested: sourceLines.indexOf(nestedLine), fallback: sourceLines.indexOf(defaultLine), titleOnly: sourceLines.indexOf(titleOnlyLine), quote: sourceLines.indexOf(quoteLine), long: sourceLines.indexOf(longLine) };
  assert.ok(Object.values(lines).every(line => line >= 0));
  const bytes = Buffer.from("\ufeff" + text), configPath = join(directory, ".obsidian", "app.json"), originalConfig = await readFile(configPath);
  const checkedText = text.replace("> > - [ ] Nested original task", "> > - [x] Nested original task"), taskLine = sourceLines.indexOf("> > - [ ] Nested original task");
  const config = { ...JSON.parse(originalConfig.toString("utf8").replace(/^\ufeff/, "")), markdownAutosave: false };
  await evaluate("(async()=>{await app.saveAll();await app.workspace.flushLayout()})()");
  const layout = await evaluate("app.workspace.getLayout()"), localRoot = await evaluate("app.vault.rootPath"), originalProfile = await evaluate(`app.loadLocalStorage(${q(key)})`);
  await mkdir(join(directory, folder), { recursive: true }); await writeFile(join(directory, path), bytes, { flag: "wx" });
  let stage = "marker metadata and rich original content";
  const at = line => marker + ` .callout[data-source-line=${q(String(line))}]`;
  const near = (actual, expected, message, tolerance = .6) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${message}: ${actual} (expected ${expected} ± ${tolerance})`);
  const geometry = (entry, name) => {
    assert.deepEqual(entry.padding, ["12px", "12px", "12px", "24px"], name + " original asymmetric padding");
    assert.equal(entry.gap, "4px", name + " title gap"); assert.equal(entry.alignItems, "flex-start", name + " first-line icon alignment");
    assert.equal(entry.foldPaddingEnd, "8px", name + " fold trailing padding"); assert.equal(entry.foldFollowsTitle, true);
    near(entry.icon.width, 16, name + " icon width"); near(entry.icon.height, 16, name + " icon height");
    near(entry.foldIcon.width, 16, name + " chevron width"); near(entry.foldIcon.height, 16, name + " chevron height");
    near(entry.icon.y, entry.foldIcon.y, name + " icon and chevron share their first-line position");
    near(entry.fold.x - entry.innerBox.right, 4, name + " fold follows the title rather than consuming an automatic leading margin");
    assert.ok(entry.titleScrollWidth <= entry.titleClientWidth + 1, name + " title fits its owned row");
    assert.ok(entry.fold.right <= entry.callout.right - 12 + 1, name + " fold stays within trailing padding");
  };
  try {
    await writeFile(configPath, encode(config));
    await evaluate(`(async()=>{await app.configuration.read("app");app.markdownAutosave.configure();await app.vault.refresh();await app.openFile(${q(path)});app.workspace.activeLeaf.view.setEditingMode("source",false);app.editor.setCursor(app.editor.lastLine(),0);app.editor.focus()})()`);
    await command("Input.insertText", { text: "Presentation history-only λ" }); await evaluate("app.editor.undo()"); assert.equal(await evaluate("app.editor.getValue()"), text);
    await reading(tools, path);
    await wait(`document.querySelector(${q(at(lines.metadata) + ' .callout-content input[type="checkbox"]')})?.disabled===false`, "original callout task bridge remains available");
    await evaluate(`(()=>{const r=${root},section=r.firstElementChild;globalThis.__readingCalloutPresentationProbe={section,style:section.getAttribute("style"),editor:app.editor,cm:app.editor.cm,doc:app.editor.cm.state.doc,selection:app.editor.cm.state.selection,nodes:[...r.querySelectorAll('.callout,.callout-title,.callout-title-inner,.callout-content,input[type="checkbox"]')],events:[]};const p=__readingCalloutPresentationProbe;p.event=event=>{if(event.target.closest('[data-reading-callout-toggle]')&&(event.type==="click"||["Enter"," "].includes(event.key)))p.events.push({type:event.type,trusted:event.isTrusted,detail:event.detail});};r.addEventListener("click",p.event,true);r.addEventListener("keydown",p.event,true)})()`);
    await evaluate(`(()=>{const p=__readingCalloutPresentationProbe;p.pointerEvents=[];p.pointerNativeEvents=[];p.pointerActive=false;p.pointerEvent=event=>{if(!p.pointerActive)return;const target=event.target,record={type:event.type,trusted:event.isTrusted,x:event.clientX,y:event.clientY,tag:target.tagName,classes:target.getAttribute?.("class"),foldLine:target.closest?.(".callout-title")?.dataset.readingCalloutToggle??null,insideOriginalSection:p.section.contains(target),preventedAtCapture:event.defaultPrevented};p.pointerEvents.push(record);p.pointerNativeEvents.push(event)};for(const type of ["mousedown","mouseup","click"])document.addEventListener(type,p.pointerEvent,true)})()`);
    report.calloutPalette = await checkCalloutPalette(evaluate);
    const initial = await evaluate(invoke(presentationState, lines));
    assert.equal(initial.metadata.type, "custom-type"); assert.equal(initial.metadata.metadata, "  meta|flag "); assert.equal(initial.metadata.foldMarker, "+");
    assert.equal(initial.metadata.titleStrong, "Rich"); assert.equal(initial.metadata.titleCode, "title"); assert.equal(initial.metadata.bodyStrong, "body"); assert.equal(initial.metadata.bodyAlias, "Rendered alias");
    assert.equal(initial.metadata.tag, "DIV"); assert.equal(initial.metadata.titleTag, "DIV"); assert.equal(initial.nested.tag, "DIV"); assert.equal(initial.nested.titleTag, "DIV");
    assert.deepEqual(initial.metadata.task, { checked: false, disabled: false }); assert.equal(initial.metadata.open, true); assert.equal(initial.metadata.collapsed, false); assert.equal(initial.metadata.foldCollapsed, false);
    assert.deepEqual(initial.metadata.titleChildren, [{ tag: "DIV", kind: "callout-icon" }, { tag: "DIV", kind: "callout-title-inner" }, { tag: "DIV", kind: "callout-fold" }]);
    assert.equal(initial.fallback.type, "custom-long-type"); assert.equal(initial.fallback.title, "Custom long type");
    assert.equal(initial.titleOnly.title, "Title without a body"); assert.equal(initial.titleOnly.foldMarker, "-"); assert.equal(initial.titleOnly.tag, "DIV");
    assert.equal(initial.titleOnly.collapsible, false); assert.equal(initial.titleOnly.bodyCount, 0); assert.equal(initial.titleOnly.foldCount, 0);
    assert.equal(initial.nested.type, "tip"); assert.equal(initial.nested.open, false); assert.equal(initial.nested.collapsed, true); assert.equal(initial.nested.foldCollapsed, true);
    assert.ok(["quote-glyph", "lucide-quote"].includes(initial.quote.glyph), "the quote icon accepts its original alias and canonical CSS name"); assert.ok(initial.quote.iconClasses?.split(/\s+/).includes("lucide-quote") || initial.quote.iconUse?.endsWith("#quote"), "the rendered quote glyph resolves its original registry alias");
    geometry(initial.metadata, "wide metadata callout"); geometry(initial.long, "wide wrapping callout");
    await capture?.("reading-callout-presentation-wide");
    pass(report, "Actual Reading callouts normalize spaced/custom markers and default titles while preserving exact metadata, rich title/body/wiki/task DOM and nested minus defaults. A title-only marker has no body or inactive fold control; quote-glyph resolves to the original quote icon.");

    stage = "narrow title, padding and icon geometry";
    await evaluate(`(async()=>{const section=__readingCalloutPresentationProbe.section;section.style.width="320px";section.style.maxWidth="320px";section.style.marginInline="0";await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)})()`);
    const narrow = await evaluate(invoke(presentationState, lines));
    geometry(narrow.metadata, "narrow metadata callout"); geometry(narrow.long, "narrow wrapping callout");
    assert.ok(narrow.long.callout.width <= 321 && narrow.long.callout.width >= 220, "the original section is measured at a bounded narrow width");
    assert.ok(narrow.long.innerBox.height >= parseFloat(narrow.long.titleLineHeight) * 2 - 1, "the long title actually wraps across multiple lines");
    assert.equal(narrow.metadata.contentOverflowX, "auto"); assert.equal(narrow.metadata.task.disabled, false);
    await evaluate(`document.querySelector(${q(at(lines.long))}).scrollIntoView({block:"center"})`); await capture?.("reading-callout-presentation-narrow");
    pass(report, "The same original Reading DOM at a measured narrow width keeps 12/12/12/24px padding, a 4px first-line title gap, 16px icon/chevron geometry and 8px fold trailing padding. Long titles wrap within their owned row and preserve the real rich/task body.");

    stage = "trusted keyboard and chevron state reflection";
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await evaluate(`(()=>{const p=__readingCalloutPresentationProbe,proto=Element.prototype;p.animationDescriptor=Object.getOwnPropertyDescriptor(proto,"animate");p.originalAnimate=proto.animate;p.animations=[];p.animate=function(...args){const animation=p.originalAnimate.apply(this,args);if(this.classList.contains("callout-content")&&${root}.contains(this)){const effect=animation.effect,timing=effect.getTiming(),record={duration:timing.duration,easing:timing.easing,frames:effect.getKeyframes(),ended:false,cancelled:false};p.animations.push(record);animation.finished.then(()=>record.ended=true,()=>{record.ended=true;record.cancelled=true})}return animation};Object.defineProperty(proto,"animate",{...p.animationDescriptor,value:p.animate})})()`);
    await keyboard(tools, lines.metadata);
    await wait(`(()=>{const c=document.querySelector(${q(at(lines.metadata))});return c.classList.contains("is-collapsed")&&c.classList.contains("is-collapsed")&&c.querySelector('.callout-fold').classList.contains("is-collapsed")&&!c.querySelector('.callout-content').checkVisibility()})()`, "Enter collapses the original body and both original state hooks");
    await assertRemembered(tools, path, [lines.metadata, lines.nested].sort((a, b) => a - b));
    await keyboard(tools, lines.metadata, true);
    await wait(`(()=>{const c=document.querySelector(${q(at(lines.metadata))});return !c.classList.contains("is-collapsed")&&!c.classList.contains("is-collapsed")&&!c.querySelector('.callout-fold').classList.contains("is-collapsed")&&c.querySelector('.callout-content').checkVisibility()})()`, "Space restores body visibility and clears both collapsed hooks");
    await wait(`(()=>{const p=__readingCalloutPresentationProbe;return p.animations.length>=2&&p.animations.every(animation=>animation.ended)&&[...${root}.querySelectorAll('.callout-content')].every(body=>!body.getAnimations().length&&!['min-height','height','padding-top','padding-bottom','margin-top','margin-bottom','overflow-y'].some(key=>body.style.getPropertyValue(key)))})()`, "the preceding body expansion releases moving layout before the next chevron hit is measured");
    await evaluate(`(async()=>{const target=document.querySelector(${q(at(lines.long) + " > .callout-title > .callout-fold")});target.scrollIntoView({block:"center",behavior:"instant"});await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);const p=__readingCalloutPresentationProbe;p.pointerBefore={box:target.getBoundingClientRect().toJSON(),line:target.parentElement.dataset.readingCalloutToggle,originalOwner:p.section.contains(target),expanded:!target.parentElement.parentElement.classList.contains("is-collapsed")};p.pointerActive=true})()`);
    await tools.click(at(lines.long) + " > .callout-title > .callout-fold");
    await evaluate('__readingCalloutPresentationProbe.pointerActive=false');
    await wait(`document.querySelector(${q(at(lines.long))}).classList.contains("is-collapsed")`, "the single trusted chevron click collapses its original long callout");
    await isOpen(tools, lines.long, false);
    const pointerReceipt = await evaluate('(()=>{const p=__readingCalloutPresentationProbe;return {before:p.pointerBefore,events:p.pointerEvents.map((record,index)=>({...record,preventedAfterDispatch:p.pointerNativeEvents[index].defaultPrevented}))}})()');
    assert.equal(pointerReceipt.before.originalOwner, true); assert.equal(pointerReceipt.before.expanded, true);
    assert.deepEqual(pointerReceipt.events.map(event => event.type), ["mousedown", "mouseup", "click"]);
    assert.ok(pointerReceipt.events.every(event => event.trusted && event.insideOriginalSection && event.foldLine === String(lines.long)));
    assert.equal(pointerReceipt.events.at(-1).preventedAfterDispatch, true);
    await keyboard(tools, lines.long); await assertRemembered(tools, path, [lines.nested]);
    await wait(`(()=>{const p=__readingCalloutPresentationProbe;return p.animations.length>=4&&p.animations.every(a=>a.ended)&&[...${root}.querySelectorAll('.callout-content')].every(body=>!body.getAnimations().length&&!['min-height','height','padding-top','padding-bottom','margin-top','margin-bottom','overflow-y'].some(key=>body.style.getPropertyValue(key)))})()`, "actual callout body animations finish and release their transient styles");
    const motion = await evaluate('__readingCalloutPresentationProbe.animations.map(({duration,easing,frames,ended,cancelled})=>({duration,easing,frames,ended,cancelled}))');
    for (const animation of motion) {
      assert.equal(animation.duration, 100); assert.ok(["cubic-bezier(0.3, 0.2, 0.5, 1)", "cubic-bezier(0.02, 0.01, 0.47, 1)"].includes(animation.easing));
      assert.ok(animation.frames.length >= 2); assert.ok(animation.frames.some(frame => Object.hasOwn(frame, "height") || Object.hasOwn(frame, "minHeight")));
    }
    report.readingCalloutMotion = { status: "passed", nativeWebAnimations: motion, chevronPointer: pointerReceipt, physicalDesktopInput: false, reducedMotion: false };
    pass(report, "Canonical DIV callout titles and fold glyphs drive actual 100ms body animations with the original expand/collapse easing. Completed transitions release their height, padding, margin and overflow styles without replacing rich/task DOM.");
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    const motionCount = motion.length;
    await keyboard(tools, lines.metadata); await isOpen(tools, lines.metadata, false);
    await keyboard(tools, lines.metadata, true); await isOpen(tools, lines.metadata, true);
    assert.equal(await evaluate('__readingCalloutPresentationProbe.animations.length'), motionCount);
    await assertRemembered(tools, path, [lines.nested]);
    report.readingCalloutMotion.reducedMotion = true;
    pass(report, "Renderer-emulated reduced motion folds and expands the same real callout owners immediately without starting animations; explicit local intent and source history stay intact.");
    await command("Emulation.setEmulatedMedia", { features: [] });
    const retained = await evaluate(`(()=>{const r=${root},p=__readingCalloutPresentationProbe;return {original:app.editor===p.editor&&app.editor.cm===p.cm&&app.editor.cm.state.doc===p.doc&&app.editor.cm.state.selection.eq(p.selection)&&r.firstElementChild===p.section&&p.nodes.every(node=>r.contains(node)),events:p.events}})()`);
    assert.equal(retained.original, true); assert.equal(retained.events.length, 6); assert.ok(retained.events.every(event => event.trusted));
    await capture?.("reading-callout-presentation-keys");
    assert.equal(await evaluate("app.editor.getValue()"), text); assert.deepEqual(await readFile(join(directory, path)), bytes); assert.deepEqual(await readFile(configPath), encode(config));
    stage = "original Source redo and undo history";
    await evaluate('app.workspace.activeLeaf.view.setEditingMode("source",false);app.editor.redo()');
    assert.equal(await evaluate("app.editor.getValue()"), text + "Presentation history-only λ", "the original undone Source operation remains the next Redo after callout interactions");
    await evaluate("app.editor.undo()"); assert.equal(await evaluate("app.editor.getValue()"), text); assert.deepEqual(await readFile(join(directory, path)), bytes);
    report.readingCalloutPresentation = { markerMetadata: true, normalizedTypesAndDefaultTitles: true, richTitleBodyAndTaskOwners: true, noEmptyFoldTarget: true, quoteAlias: true, wide: initial, narrow,
      trustedEnterSpaceAndChevron: retained.events, reflectedCollapsedState: true, originalDomEditorSelectionHistory: true, exactBomCrLfBytes: true, foldPreferencesProfileOnly: true };
    pass(report, "Trusted Enter, Space and the actual chevron hit target update native visibility plus original collapsed hooks without replacing title/body/task nodes or changing hidden Source document/selection/history. Only local fold intent changes; fixture/configuration BOM/CRLF/Unicode bytes remain exact.");

    stage = "opened minus callout task and source history continuity";
    await reading(tools, path); await keyboard(tools, lines.nested); const originalIntent = await assertRemembered(tools, path, []);
    const taskSelector = at(lines.nested) + ` input[data-reading-task-line=${q(String(taskLine))}]`;
    await wait(`document.querySelector(${q(taskSelector)})?.disabled===false`, "the opened nested minus callout owns a writable original task");
    await wait(`[...${root}.querySelectorAll('.callout-content')].every(body=>!body.getAnimations().length&&!['min-height','height','padding-top','padding-bottom','margin-top','margin-bottom','overflow-y'].some(key=>body.style.getPropertyValue(key)))`, "the opened nested body finishes expansion and releases clipping before the task hit is measured");
    await evaluate(`(async()=>{const input=document.querySelector(${q(taskSelector)});input.scrollIntoView({block:"center",behavior:"instant"});await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);const p=__readingCalloutPresentationProbe;p.task={input,editor:app.editor,cm:app.editor.cm,selection:app.editor.cm.state.selection.toJSON(),section:${root}.firstElementChild,before:{source:app.editor.getValue(),box:input.getBoundingClientRect().toJSON(),checked:input.checked,disabled:input.disabled},capture:true,events:[],nativeEvents:[]};const t=p.task;t.event=event=>{if(!t.capture)return;const target=event.target;t.events.push({type:event.type,trusted:event.isTrusted,tag:target.tagName,inputType:target.type??null,taskLine:target.dataset?.readingTaskLine??null,originalInput:target===t.input,insideOriginalSection:t.section.contains(target),checkedAtCapture:"checked"in target?target.checked:null,x:event.clientX??null,y:event.clientY??null});t.nativeEvents.push(event)};for(const type of ["mousedown","mouseup","click","change"])document.addEventListener(type,t.event,true)})()`);
    await tools.click(taskSelector);
    await installed(tools, path);
    await evaluate('__readingCalloutPresentationProbe.task.capture=false');
    await wait(`(()=>{const input=document.querySelector(${q(taskSelector)}),p=__readingCalloutPresentationProbe.task;return app.editor.getValue()===${q(checkedText)}&&input&&input.checked&&!input.disabled&&document.activeElement===input&&!p.input.isConnected&&document.querySelector(${q(selector(lines.nested))}).parentElement.matches(":not(.is-collapsed)")&&document.querySelector(${q(selector(lines.metadata))}).parentElement.matches(":not(.is-collapsed)")})()`, "checking an opened nested minus task preserves expansion and restores focus to its fresh input");
    const checkedIntent = await assertRemembered(tools, path, []); assert.notEqual(checkedIntent.source, originalIntent.source);
    const taskPointer = await evaluate('(()=>{const t=__readingCalloutPresentationProbe.task;return {before:t.before,events:t.events.map((record,index)=>({...record,preventedAfterDispatch:t.nativeEvents[index].defaultPrevented}))}})()');
    assert.ok(taskPointer.events.some(event => event.type === "change" && event.trusted && event.originalInput && event.insideOriginalSection && event.checkedAtCapture === true));
    report.readingCalloutMotion.taskPointer = taskPointer;
    assert.equal(await evaluate("app.editor===__readingCalloutPresentationProbe.task.editor&&app.editor.cm===__readingCalloutPresentationProbe.task.cm&&JSON.stringify(app.editor.cm.state.selection.toJSON())===JSON.stringify(__readingCalloutPresentationProbe.task.selection)"), true);
    assert.deepEqual(await readFile(join(directory, path)), bytes);
    await evaluate('app.workspace.activeLeaf.view.setEditingMode("source",false);app.editor.undo();app.workspace.activeLeaf.view.setEditingMode("preview",false)'); await installed(tools, path);
    await isOpen(tools, lines.nested, true); assert.equal(await evaluate("app.editor.getValue()"), text); assert.equal((await assertRemembered(tools, path, [])).source, originalIntent.source);
    assert.equal(await evaluate(`document.querySelector(${q(taskSelector)}).checked`), false);
    await evaluate('app.workspace.activeLeaf.view.setEditingMode("source",false);app.editor.redo();app.workspace.activeLeaf.view.setEditingMode("preview",false)'); await installed(tools, path);
    await isOpen(tools, lines.nested, true); assert.equal(await evaluate("app.editor.getValue()"), checkedText); assert.equal((await assertRemembered(tools, path, [])).source, checkedIntent.source);
    await keyboard(tools, lines.nested); await assertRemembered(tools, path, [lines.nested]);
    await evaluate('app.workspace.activeLeaf.view.setEditingMode("source",false);app.editor.undo();app.workspace.activeLeaf.view.setEditingMode("preview",false)'); await installed(tools, path);
    await isOpen(tools, lines.nested, false); await assertRemembered(tools, path, [lines.nested]); await keyboard(tools, lines.nested); await isOpen(tools, lines.nested, true);
    assert.equal(await evaluate("app.editor.getValue()"), text); assert.deepEqual(await readFile(join(directory, path)), bytes); assert.deepEqual(await readFile(configPath), encode(config));
    await capture?.("reading-callout-task-history");
    report.readingCalloutPresentation.taskHistory = { nestedMinusStaysOpen: true, freshInputFocus: true, exactSingleMarkerEdit: true, sourceUndoRedo: true, laterExplicitRefold: true, exactFinalBytes: true, lastRecordedTransitionOnly: true };
    pass(report, "The actual task checkbox inside an opened nested minus callout changes one source marker, keeps its user's expansion and restores fresh-input focus. Source Undo/Redo retains that one recorded fold transition, and a later explicit refold is respected without changing final BOM/CRLF note/configuration bytes; broader history is not inferred.");
    stage = "rendered print-preview expansion without system output";
    await keyboard(tools, lines.nested); await isOpen(tools, lines.nested, false);
    await wait(`!document.querySelector(${q(at(lines.nested) + ' > .callout-content')}).checkVisibility()`, "the main nested body is actually collapsed before output preview");
    await evaluate(`(()=>{const p=__readingCalloutPresentationProbe;p.print={section:${root}.firstElementChild,doc:app.editor.cm.state.doc,selection:app.editor.cm.state.selection,profile:JSON.stringify(app.loadLocalStorage(${q(key)}))}})()`);
    assert.equal(await evaluate('app.commands.executeCommandById("workspace:export-pdf")'), true);
    await wait('document.querySelector(".print-export-modal [data-print-export-document]")?.dataset.printExportState==="ready"', "the real printable note preview finishes preparing");
    const preview = await evaluate(`(()=>{const root=document.querySelector('.print-export-modal [data-print-export-document]');return {mainMarkers:root.querySelectorAll('[data-reading-callout-toggle]').length,callouts:[...root.querySelectorAll('.callout.is-collapsible')].map(callout=>({tag:callout.tagName,expanded:!callout.classList.contains('is-collapsed'),body:callout.querySelector(':scope>.callout-content').checkVisibility()})),tasks:[...root.querySelectorAll('input[type=checkbox]')].map(input=>input.disabled)}})()`);
    assert.equal(preview.mainMarkers, 0); assert.equal(preview.callouts.length, 3); assert.ok(preview.callouts.every(callout => callout.tag === "DIV" && callout.expanded && callout.body)); assert.ok(preview.tasks.length >= 2 && preview.tasks.every(Boolean));
    await capture?.("reading-callout-print-preview");
    await tools.click('.print-export-modal [data-print-export-action="close"]');
    await wait('!document.querySelector(".print-export-modal")', "the printable preview closes without submitting Print or PDF");
    assert.equal(await evaluate(`(()=>{const p=__readingCalloutPresentationProbe.print;return ${root}.firstElementChild===p.section&&app.editor.cm.state.doc===p.doc&&app.editor.cm.state.selection.eq(p.selection)&&JSON.stringify(app.loadLocalStorage(${q(key)}))===p.profile})()`), true);
    await isOpen(tools, lines.nested, false); assert.deepEqual(await readFile(join(directory, path)), bytes);
    report.readingCalloutMotion.printPreview = { status: "passed", ...preview, systemPrintOrPdfSubmitted: false, mainSourceAndIntentUnchanged: true };
    pass(report, "The real print preview expands all renderer-owned DIV callout bodies, including a collapsed main-note default, while keeping preview tasks disabled. Closing submits no system Print/PDF operation and preserves the original main DOM, source, caret and fold preferences.");
  } catch (error) {
    report.readingCalloutTaskFailure = await evaluate(`(()=>{const t=globalThis.__readingCalloutPresentationProbe?.task;if(!t)return null;const input=document.querySelector(${q(at(lines.nested) + ` input[data-reading-task-line=${q(String(taskLine))}]`)});return {before:t.before,events:t.events.map((record,index)=>({...record,preventedAfterDispatch:t.nativeEvents[index].defaultPrevented})),currentSource:app.workspace.getActiveFile()?.path===${q(path)}?app.editor.getValue():null,expectedSource:${q(checkedText)},oldInput:{connected:t.input.isConnected,checked:t.input.checked,disabled:t.input.disabled},currentInput:input?{connected:input.isConnected,checked:input.checked,disabled:input.disabled,focused:document.activeElement===input,visible:input.checkVisibility()}:null,activeElement:{tag:document.activeElement?.tagName,taskLine:document.activeElement?.dataset?.readingTaskLine??null},nestedExpanded:document.querySelector(${q(at(lines.nested))})?.matches(":not(.is-collapsed)"),parentExpanded:document.querySelector(${q(at(lines.metadata))})?.matches(":not(.is-collapsed)")}})()`).catch(() => null);
    report.readingCalloutGestureFailure = await evaluate('(()=>{const p=globalThis.__readingCalloutPresentationProbe;return p?{events:p.events,pointerEvents:p.pointerEvents?.map((record,index)=>({...record,preventedAfterDispatch:p.pointerNativeEvents[index].defaultPrevented})),pointerBefore:p.pointerBefore,animations:p.animations?.map(({duration,easing,ended,cancelled})=>({duration,easing,ended,cancelled}))}:null})()').catch(() => null);
    try { report.readingCalloutPresentationFailure = { stage, ...await evaluate(`(()=>({file:app.workspace.getActiveFile()?.path,mode:app.workspace.activeLeaf.view.getMode(),presentation:${invoke(presentationState, lines)},profile:${invoke(remembered, path)}}))()`) }; await capture?.("reading-callout-presentation-precleanup-failure"); } catch { report.readingCalloutPresentationFailure ??= { stage }; }
    throw error;
  } finally {
    await evaluate('(()=>{const t=globalThis.__readingCalloutPresentationProbe?.task;if(t?.event)for(const type of ["mousedown","mouseup","click","change"])document.removeEventListener(type,t.event,true)})()');
    await evaluate('(()=>{const p=globalThis.__readingCalloutPresentationProbe;if(p?.pointerEvent)for(const type of ["mousedown","mouseup","click"])document.removeEventListener(type,p.pointerEvent,true)})()');
    if (await evaluate('Boolean(document.querySelector(".print-export-modal [data-print-export-action=close]"))').catch(() => false)) { await tools.click('.print-export-modal [data-print-export-action="close"]'); }
    await command("Emulation.setEmulatedMedia", { features: [] });
    await evaluate('(()=>{const p=globalThis.__readingCalloutPresentationProbe;if(p?.animationDescriptor){if(Element.prototype.animate!==p.animate)throw Error("The callout animation observation owner changed before cleanup");Object.defineProperty(Element.prototype,"animate",p.animationDescriptor)}})()');
    if (await evaluate("app.vault.rootPath").catch(() => null) === localRoot) {
      await evaluate(`(()=>{const p=globalThis.__readingCalloutPresentationProbe,t=p?.task;if(t&&app.editor===t.editor&&app.editor.cm===t.cm&&app.workspace.getActiveFile()?.path===${q(path)}&&app.editor.getValue()===${q(checkedText)})app.editor.undo()})()`);
      await evaluate(`(()=>{const p=globalThis.__readingCalloutPresentationProbe;if(p){const r=${root};r.removeEventListener("click",p.event,true);r.removeEventListener("keydown",p.event,true);if(r.firstElementChild===p.section){if(p.style===null)p.section.removeAttribute("style");else p.section.setAttribute("style",p.style);}}delete globalThis.__readingCalloutPresentationProbe;for(const r of document.querySelectorAll('[data-reading-callouts-probe]'))delete r.dataset.readingCalloutsProbe})()`);
      await writeFile(configPath, originalConfig);
      await evaluate(`(async()=>{await app.configuration.read("app");app.markdownAutosave.configure();await app.workspace.changeLayout(${q(layout)});await app.workspace.flushLayout();app.saveLocalStorage(${q(key)},${q(originalProfile)})})()`);
    }
  }
}

/** Real original-main callout titles retain exact-source local preferences. */
export async function checkReadingCallouts(tools) {
  const { directory, evaluate, command, wait, report, restart, afterReload, capture } = tools;
  const folder = "Reading callout workflows", path = folder + "/Callouts.md", other = folder + "/Other.md", embedded = folder + "/Embedded.md";
  const text = ["---", 'opaque: "Callout local intent λ"', "---", "# Callout workflows", "", "[[Callouts#Nested heading|Reveal heading]]", "[[Callouts#^callout-deep|Reveal nested block]]", "",
    "> [!note]+ Outer λ", "> Opening body.", ">", "> > [!tip]- Nested tip", "> > calloutneedle nested target 😀 ^callout-deep", ">", "> ### Nested heading", ">", "> calloutneedle outer body.", "",
    "> [!warning]- Separate warning", "> calloutneedle independent.", "", "> [!quote] Ordinary untoggled", "> calloutneedle plain.", "",
    "<details><summary>Raw details</summary><p>calloutneedle raw-hidden</p></details>", "", "![[Embedded]]", "", "outside calloutneedle.", ""].join("\r\n");
  const lines = text.split("\r\n"), a = lines.indexOf("> [!note]+ Outer λ"), nested = lines.indexOf("> > [!tip]- Nested tip"), b = lines.indexOf("> [!warning]- Separate warning");
  const bytes = Buffer.from("\ufeff" + text), otherBytes = Buffer.from("\ufeff# Other callout workflow\r\n"), embedBytes = Buffer.from("\ufeff> [!tip]- Embedded default\r\n> calloutneedle embedded.\r\n");
  await evaluate("(async()=>{await app.saveAll();await app.workspace.flushLayout()})()");
  const layout = await evaluate("app.workspace.getLayout()"), localRoot = await evaluate("app.vault.rootPath"), originalProfile = await evaluate(`app.loadLocalStorage(${q(key)})`);
  const configPath = join(directory, ".obsidian", "app.json"), originalConfig = await readFile(configPath), config = { ...JSON.parse(originalConfig.toString("utf8").replace(/^\ufeff/, "")), markdownAutosave: false };
  await mkdir(join(directory, folder), { recursive: true }); await writeFile(join(directory, path), bytes, { flag: "wx" }); await writeFile(join(directory, other), otherBytes, { flag: "wx" }); await writeFile(join(directory, embedded), embedBytes, { flag: "wx" });
  let stage = "trusted callout title activation";
  try {
    await writeFile(configPath, encode(config));
    await evaluate(`(async()=>{await app.configuration.read("app");app.markdownAutosave.configure();await app.vault.refresh();await app.openFile(${q(path)});app.workspace.activeLeaf.view.setEditingMode("source",false);app.editor.setCursor(app.editor.lastLine(),0);app.editor.focus()})()`);
    await command("Input.insertText", { text: "Callout history Ω" }); await evaluate("app.editor.undo()"); assert.equal(await evaluate("app.editor.getValue()"), text);
    await reading(tools, path); await wait(`${root}.querySelector('.markdown-embed-content.markdown-preview-view div.callout')`, "embedded callout has independent original rendering");
    const initial = await evaluate(invoke(state)); assert.equal(initial.callouts.length, 3); assert.equal(initial.embeddedControls, 0); assert.deepEqual(initial.rawDetailsOpen, [false]);
    await isOpen(tools, a, true); await isOpen(tools, nested, false); await isOpen(tools, b, false);
    await evaluate(`(()=>{const r=${root},p=globalThis.__readingCalloutProbe={events:[]};p.retained={editor:app.editor,cm:app.editor.cm,doc:app.editor.cm.state.doc,selection:app.editor.cm.state.selection,section:r.firstElementChild,nodes:[...r.querySelectorAll('div.callout,div.callout-title,.callout-content')],embed:r.querySelector('.markdown-embed-content')};p.event=e=>{if(e.target.closest('[data-reading-callout-toggle]')&&(e.type==='click'||['Enter',' '].includes(e.key)))p.events.push({type:e.type,trusted:e.isTrusted,detail:e.detail})};r.addEventListener('click',p.event,true);r.addEventListener('keydown',p.event,true)})()`);
    await pointer(tools, nested); await keyboard(tools, b, true); await keyboard(tools, nested); await pointer(tools, a);
    const intended = await assertRemembered(tools, path, [a, nested]);
    await isOpen(tools, a, false); await isOpen(tools, nested, false); await isOpen(tools, b, true);
    report.readingCalloutEvents = await evaluate("__readingCalloutProbe.events"); assert.equal(report.readingCalloutEvents.length, 4); assert.ok(report.readingCalloutEvents.every(event => event.trusted));
    assert.equal(await evaluate(`(()=>{const r=${root},s=__readingCalloutProbe.retained;return app.editor===s.editor&&app.editor.cm===s.cm&&app.editor.cm.state.doc===s.doc&&app.editor.cm.state.selection.eq(s.selection)&&r.firstElementChild===s.section&&s.nodes.every(node=>r.contains(node))&&r.querySelector('.markdown-embed-content')===s.embed})()`), true);
    assert.deepEqual(await readFile(join(directory, path)), bytes); assert.deepEqual(await readFile(configPath), encode(config)); await capture?.("reading-callouts-explicit-intent");
    pass(report, "Trusted pointer, Enter and Space callout titles persist complete explicit callout intent, including opening a Markdown-minus default. Original rendered/embedded nodes, hidden Source document/selection/history and exact BOM/CRLF/Unicode note/configuration bytes remain intact.");

    stage = "reread and temporary navigation reveal";
    await evaluate(`app.openFile(${q(other)})`);
    await reading(tools, path); await isOpen(tools, a, false); await isOpen(tools, nested, false); await isOpen(tools, b, true); assert.deepEqual(await evaluate(invoke(remembered, path)), intended);
    await tools.click(marker + ' a[data-slopsidian-link="Callouts#Nested heading"]');
    await wait(`!app.workspace.isChangingFiles&&app.editor.getCursor().line===${lines.indexOf("> ### Nested heading")}&&${root}.querySelector('[data-source-line="${lines.indexOf("> ### Nested heading")}"]')?.checkVisibility()`, "callout heading navigation reaches its exact caret and visible owner");
    await installed(tools, path); await isOpen(tools, a, true); await isOpen(tools, nested, false);
    assert.deepEqual(await evaluate(invoke(remembered, path)), intended);
    await tools.click(marker + ' a[data-slopsidian-link="Callouts#^callout-deep"]');
    const blockLine = await evaluate(`app.metadataCache.getDocument(${q(path)}).cache.blocks["callout-deep"].position.start.line`);
    assert.equal(blockLine, nested, "the nested paragraph owner begins at its callout directive");
    await wait(`!app.workspace.isChangingFiles&&app.editor.getCursor().line===${blockLine}&&${root}.querySelector('[data-reading-callout-toggle="${nested}"]')?.parentElement.matches(":not(.is-collapsed)")&&${root}.querySelector('[data-source-line="${blockLine}"]')?.checkVisibility()`, "nested callout block navigation reaches its exact metadata caret and visible owner");
    await installed(tools, path); await isOpen(tools, a, true); await isOpen(tools, nested, true);
    assert.deepEqual(await evaluate(invoke(remembered, path)), intended);
    await pointer(tools, b); const closed = await assertRemembered(tools, path, [a, nested, b]);
    await evaluate(`app.openFile(${q(other)})`); await reading(tools, path);
    await isOpen(tools, a, false); await isOpen(tools, nested, false); await isOpen(tools, b, false);
    pass(report, "Rereading restores explicit open and closed defaults. Actual heading and nested block links temporarily reveal only owning callout bodies, and a later explicit sibling choice retains the original collapsed intent of those temporarily opened ancestors.");

    stage = "Find indexes closed captured bodies without changing intent";
    await find(tools, "calloutneedle");
    assert.equal(await evaluate(`document.querySelector(${q(panel)}).dataset.readingSearchCount`), "5");
    await isOpen(tools, a, true); await isOpen(tools, nested, true); await isOpen(tools, b, false);
    await tools.click(panel + ' button[name="next"]'); await tools.click(panel + ' button[name="next"]');
    await wait(`document.querySelector(${q(panel)}).dataset.readingSearchActive==="3"`, "Find stays on the third result after callout transition callbacks");
    await isOpen(tools, b, true); assert.deepEqual(await evaluate(invoke(remembered, path)), closed);
    assert.deepEqual((await evaluate(invoke(state))).rawDetailsOpen, [false]); await capture?.("reading-callouts-find-reveal"); await closeFind(tools);
    pass(report, "Reading Find includes closed captured callout bodies and reveals nested ancestors/independent owners when their actual result is selected. Callout transition callbacks do not reset navigation. Ordinary closed HTML details and embedded note text remain excluded, and local fold intent is unchanged.");

    stage = "source identity and programmatic refusal";
    await evaluate(`(()=>{const summary=document.querySelector(${q(selector(a))});summary.parentElement.classList.add("is-collapsed");summary.parentElement.classList.remove("is-collapsed");summary.click()})()`);
    await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))"); assert.deepEqual(await evaluate(invoke(remembered, path)), closed);
    await evaluate(`(()=>{app.workspace.activeLeaf.view.setEditingMode("source",false);app.editor.setCursor(app.editor.lastLine(),0);app.editor.focus()})()`);
    await command("Input.insertText", { text: "Unsaved source identity λ" });
    await evaluate('app.workspace.activeLeaf.view.setEditingMode("preview",false)'); await installed(tools, path);
    await isOpen(tools, a, true); await isOpen(tools, nested, false); await isOpen(tools, b, false); assert.deepEqual(await evaluate(invoke(remembered, path)), closed);
    await evaluate('app.workspace.activeLeaf.view.setEditingMode("source",false);app.editor.undo();app.workspace.activeLeaf.view.setEditingMode("preview",false)'); await installed(tools, path);
    await isOpen(tools, a, false); await isOpen(tools, nested, false); await isOpen(tools, b, false);
    assert.equal(await evaluate("app.editor.getValue()"), text); assert.deepEqual(await readFile(join(directory, path)), bytes);
    const changed = text.replace("Outer λ", "Other λ"); assert.equal(changed.length, text.length);
    await writeFile(join(directory, path), Buffer.from("\ufeff" + changed)); await evaluate("app.vault.refresh()"); await wait(`app.editor.getValue()===${q(changed)}`, "physical same-length source change reaches the shared session"); await installed(tools, path);
    await isOpen(tools, a, true); await isOpen(tools, nested, false); await isOpen(tools, b, false); assert.deepEqual(await evaluate(invoke(remembered, path)), closed);
    await writeFile(join(directory, path), bytes); await evaluate("app.vault.refresh()"); await wait(`app.editor.getValue()===${q(text)}`, "exact source identity restored"); await installed(tools, path); await isOpen(tools, a, false);
    pass(report, "Programmatic open/toggle events and .click() cannot persist intent. Unsaved editor changes and physical same-length source replacements refuse prior preferences; Undo or exact-source restoration restores them without saving drafts or rewriting disk bytes.");

    stage = "corrupt or denied profile";
    const fullProfile = await evaluate(`app.loadLocalStorage(${q(key)})`);
    await evaluate(`app.saveLocalStorage(${q(key)},{version:1,records:[{...${q(closed)},value:[${a},${a}]}]})`);
    await evaluate(`(async()=>{await app.openFile(${q(other)});await app.openFile(${q(path)});app.workspace.activeLeaf.view.setEditingMode("preview",false)})()`); await installed(tools, path);
    await isOpen(tools, a, true); await isOpen(tools, nested, false); await isOpen(tools, b, false);
    await evaluate(`app.saveLocalStorage(${q(key)},${q(fullProfile)})`); await evaluate(`(async()=>{await app.openFile(${q(other)});await app.openFile(${q(path)});app.workspace.activeLeaf.view.setEditingMode("preview",false)})()`); await installed(tools, path);
    await evaluate(`(()=>{globalThis.__readingCalloutSave=app.saveLocalStorage;app.saveLocalStorage=function(name,value){if(name===${q(key)})throw Error("Expected denied callout fold profile");return __readingCalloutSave.call(this,name,value)}})()`);
    try { await pointer(tools, a); await isOpen(tools, a, true); assert.deepEqual(await evaluate(invoke(remembered, path)), closed); }
    finally { await evaluate("app.saveLocalStorage=__readingCalloutSave;delete globalThis.__readingCalloutSave"); }
    await evaluate(`(async()=>{await app.openFile(${q(other)});await app.openFile(${q(path)});app.workspace.activeLeaf.view.setEditingMode("preview",false)})()`); await installed(tools, path); await isOpen(tools, a, false);
    assert.deepEqual(await readFile(join(directory, path)), bytes); assert.deepEqual(await readFile(join(directory, embedded)), embedBytes); assert.deepEqual(await readFile(configPath), encode(config));
    pass(report, "Malformed profile snapshots fall back to the original Markdown +/- defaults. A denied profile write leaves actual callout folding usable and retains prior saved intent, source, configuration and embedded note bytes.");

    stage = "fresh document restoration";
    await evaluate("(async()=>{await app.saveAll();await app.workspace.flushLayout()})()"); if (restart) await restart(); else await command("Page.reload"); await afterReload(); await installed(tools, path);
    await isOpen(tools, a, false); await isOpen(tools, nested, false); await isOpen(tools, b, false); assert.deepEqual(await evaluate(invoke(remembered, path)), closed);
    await keyboard(tools, a); await keyboard(tools, a); await isOpen(tools, a, false); await capture?.("reading-callouts-restored");
    assert.equal(await evaluate("app.editor.getValue()"), text); assert.deepEqual(await readFile(join(directory, path)), bytes); assert.deepEqual(await readFile(join(directory, other)), otherBytes); assert.deepEqual(await readFile(configPath), encode(config));
    report.readingCallouts = { trustedPointerEnterSpace: true, minusExpansionPersisted: true, originalDomAndSourceHistory: true, exactBomCrLfBytes: true, nestedAndIndependentOwners: true, reread: true, temporaryHeadingAndBlockReveal: true, intentSurvivesLaterSiblingAction: true, findClosedCallouts: true, stableAsyncToggleNavigation: true, rawDetailsAndEmbedsExcluded: true, programmaticRefusal: true, dirtyAndPhysicalSourceIdentity: true, corruptProfileFallback: true, deniedStorageStillFolds: true, freshDocumentRestore: true, profileOnly: true };
    pass(report, "A full native restart or fresh browser document/reconnection restores nested callout intent with immediately usable callout title keys. Exact source/configuration bytes survive; all preferences stay in the local profile.");
  } catch (error) {
    try { report.readingCalloutsFailure = { stage, ...await evaluate(`(()=>({file:app.workspace.getActiveFile()?.path,mode:app.workspace.activeLeaf.view.getMode(),source:app.editor.getValue(),folds:${invoke(state)},profile:${invoke(remembered, path)}}))()`) }; await capture?.("reading-callouts-precleanup-failure"); } catch { report.readingCalloutsFailure ??= { stage }; }
    throw error;
  } finally {
    if (await evaluate("app.vault.rootPath").catch(() => null) === localRoot) {
      await closeFind(tools); await evaluate("(()=>{if(globalThis.__readingCalloutSave){app.saveLocalStorage=__readingCalloutSave;delete globalThis.__readingCalloutSave}const p=globalThis.__readingCalloutProbe;if(p)for(const r of document.querySelectorAll('[data-reading-callouts-probe]')){r.removeEventListener('click',p.event,true);r.removeEventListener('keydown',p.event,true)}delete globalThis.__readingCalloutProbe;for(const r of document.querySelectorAll('[data-reading-callouts-probe]'))delete r.dataset.readingCalloutsProbe})()");
      await writeFile(join(directory, path), bytes); await writeFile(configPath, originalConfig);
      await evaluate(`(async()=>{await app.configuration.read("app");app.markdownAutosave.configure();await app.workspace.changeLayout(${q(layout)});await app.workspace.flushLayout();app.saveLocalStorage(${q(key)},${q(originalProfile)})})()`);
    }
  }
}

export const readingCalloutReadOnlyFixture = { sourceAddition: ["", "# Cached callout controls", "", "> [!note]+ Cached outer λ", "> cachedcalloutneedle outer body.", ">", "> > [!tip]- Cached nested", "> > cachedcalloutneedle inner body 😀", "", "> [!warning]- Cached separate", "> cachedcalloutneedle separate body.", ""].join("\r\n") };

/** Parent audits genuine cached blobs and zero API/raw calls through local return. */
export async function checkReadingCalloutsReadOnly(tools) {
  const { evaluate, wait, command, afterReload, report, capture } = tools, path = "Read only.md";
  assert.equal(await evaluate("app.vault.readOnly"), true); await reading(tools, path);
  const cachedRoot = await evaluate("app.vault.rootPath"), [repository, ref, folder] = JSON.parse(decodeURIComponent(cachedRoot.slice("github-vault:".length)));
  const text = await evaluate("app.editor.getValue()"), beforeProfile = await evaluate(`app.loadLocalStorage(${q(key)})`), beforeConfig = await evaluate('(async()=>(await app.configuration.read("app")).data)()');
  const lines = text.split(/\r\n|\n|\r/), a = lines.indexOf("> [!note]+ Cached outer λ"), nested = lines.indexOf("> > [!tip]- Cached nested"), b = lines.indexOf("> [!warning]- Cached separate");
  assert.ok(a >= 0 && nested > a && b > nested);
  try {
    await pointer(tools, nested); await keyboard(tools, b, true); await keyboard(tools, nested); await pointer(tools, a);
    const intended = await assertRemembered(tools, path, [a, nested]); await isOpen(tools, b, true);
    await evaluate('app.workspace.activeLeaf.view.setEditingMode("source",false);app.workspace.activeLeaf.view.setEditingMode("preview",false)'); await installed(tools, path);
    await isOpen(tools, a, false); await isOpen(tools, nested, false); await isOpen(tools, b, true);
    await find(tools, "cachedcalloutneedle"); assert.equal(await evaluate(`document.querySelector(${q(panel)}).dataset.readingSearchCount`), "3");
    await isOpen(tools, a, true); assert.deepEqual(await evaluate(invoke(remembered, path)), intended); await closeFind(tools);
    assert.equal(await evaluate("app.editor.getValue()"), text); assert.deepEqual(await evaluate('(async()=>(await app.configuration.read("app")).data)()'), beforeConfig);
    assert.deepEqual(await evaluate("(()=>{const {api,raw}=app.githubVaults.state().counters;return {api,raw}})()"), { api: 0, raw: 0 });
    pass(report, "A genuine cache-only read-only vault permits trusted callout keys/pointers and exact-source local preferences. Rereading restores them and Find temporarily reveals captured bodies without changing cached text/configuration or making GitHub API/raw calls.");
    await evaluate("app.workspace.flushLayout()"); await command("Page.reload"); await afterReload({ cachedRoot });
    await evaluate(`app.githubVaults.open(${q({ url: repository, ref, folder, cached: true })})`); await wait(`app.vault.rootPath===${q(cachedRoot)}&&!app.changingVault`, "fresh document reopens the same actual cached vault"); await reading(tools, path);
    await isOpen(tools, a, false); await isOpen(tools, nested, false); await isOpen(tools, b, true); assert.deepEqual(await evaluate(invoke(remembered, path)), intended);
    await keyboard(tools, a); await keyboard(tools, a); await capture?.("reading-callouts-readonly");
    assert.equal(await evaluate("app.editor.getValue()"), text); assert.deepEqual(await evaluate('(async()=>(await app.configuration.read("app")).data)()'), beforeConfig);
    report.readingCalloutsReadOnly = { genuineCacheOnly: true, trustedPointerAndKeys: true, exactSourceProfileOnly: true, temporaryFindReveal: true, rereadAndFreshDocumentRestore: true, sourceAndConfigExact: true };
    pass(report, "A fresh document restores the same cached callout choices with usable summary controls; the parent retains exact cached blobs and zero API/raw counters through returning to the local vault.");
  } catch (error) {
    try { report.readingCalloutsReadOnlyFailure = { ...await evaluate(`(()=>({file:app.workspace.getActiveFile()?.path,readOnly:app.vault.readOnly,folds:${invoke(state)},profile:${invoke(remembered, path)}}))()`) }; await capture?.("reading-callouts-readonly-precleanup-failure"); } catch { /* Preserve first failure. */ }
    throw error;
  } finally {
    await closeFind(tools); await evaluate(`app.saveLocalStorage(${q(key)},${q(beforeProfile)});app.workspace.activeLeaf.view.setEditingMode("source",false)`);
    assert.equal(await evaluate("app.editor.getValue()"), text);
  }
}
