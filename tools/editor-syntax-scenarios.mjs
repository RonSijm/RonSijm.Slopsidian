import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";

export const EDITOR_SYNTAX_SOURCE = [
  "---", "title: '# Literal YAML'", "count: 42", "enabled: true", "# YAML comment", "---", "",
  "# Heading one **strong** *emphasis* ~~deleted~~ [target label](Target.md) `code`", "",
  "## Heading two", "", "### Heading three", "", "#### Heading four", "", "##### Heading five", "", "###### Heading six", "",
  "Setext one", "===", "", "Setext two", "---", "", "Body **body strong** and *body emphasis* with #project/nested.", "",
  "```md", "# Literal fenced", "```", "", "    # Literal indented", "",
  "```JS extra", "const count = 42; // code comment", "function demo() { return count; }", "const result = object.answer + demo(count);", "const pattern = /ab+/;", "// " + "long comment ".repeat(40), "```", "",
  "```json", '{"count": 42, "ready": true}', "```", "",
  "```yml", 'name: "fence YAML"', "```", "",
  "```python3", "def demo():", '    return "value" # python comment', "```", "",
  "```made-up", "const unknown = 7;", "```", "",
  "```html", '<a title="text">Link</a>', "```", "",
  "> ```js", "> const quoted = 42;", "> ```", "",
  "- ```js", "  const listed = 42;", "  ```", "", "End λ 😀. Inline `text`.", "",
].join("\r\n");
const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(value => JSON.stringify(value)).join(",")})`;

async function beginSyntax(path, expected) {
  if (globalThis.__editorSyntax) throw Error("Syntax presentation already owns the renderer");
  const w = app.workspace, root = app.vault.rootPath, file = app.vault.getFileByPath(path), commands = app.plugins.modules["@codemirror/commands"];
  if (!file || app.changingVault || app.core.busy || w.isChangingLayout || w.isChangingFiles || [...w.sessions.values()].some(s => s.dirty || s.isSaving || s.isReloading)) throw Error("Syntax presentation needs its real file and idle clean vault");
  const snapshot = leaf => { const v = leaf.view, e = v.editor, cm = e?.cm; return { leaf, view: v, editor: e, cm, doc: cm?.state.doc, saved: v.session?.document, text: e?.getValue(), selection: cm && JSON.stringify(cm.state.selection.toJSON()), undo: cm && commands.undoDepth(cm.state), redo: cm && commands.redoDepth(cm.state), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex }; };
  const p = globalThis.__editorSyntax = { root, file, path, previous: w.activeLeaf, baseline: w.leaves().map(snapshot), layout: JSON.stringify(w.getLayout()), recent: w.recentFiles.serialize(), lastFile: w.lastFile };
  const leaf = p.leaf = w.getLeaf("tab"); await leaf.openFile(file); const v = p.view = leaf.view, e = p.editor = v.editor, cm = p.cm = e.cm;
  v.setEditingMode("live-preview", false); e.setCursor(e.lastLine(), 0);
  Object.assign(p, { doc: cm.state.doc, saved: v.session.document, session: v.session, text: e.getValue(), selection: JSON.stringify(cm.state.selection.toJSON()), undo: commands.undoDepth(cm.state), redo: commands.redoDepth(cm.state), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex });
  if (p.text !== expected) throw Error("The actual syntax note does not match the retained BOM/CRLF fixture");
  p.targets = app.metadataCache.getDocument(file.path).cache.headings.map(h => ({ line: h.position.start.line, level: h.level, heading: h.heading }));
  p.properties = ["--h1-font", "--h1-size", "--h1-weight", "--h1-style", "--h1-variant", "--h1-line-height", "--h1-letter-spacing", "--h1-color", "--bold-modifier", "--bold-color", "--link-external-color", "--text-faint", "--line-height-normal"];
  p.properties.push("--font-smaller", "--font-monospace", "--text-muted", "--code-size", "--code-normal", "--code-background", "--code-comment", "--code-keyword", "--code-string", "--code-value", "--code-property");
  p.properties.push("width", "max-width", "--code-function", "--code-operator", "--code-punctuation", "--code-tag", "--code-important", "--code-border-width", "--code-border-color", "--code-radius", "--code-white-space", "--size-4-3", "--size-4-4");
  p.styles = p.properties.map(name => [name, v.contentEl.style.getPropertyValue(name), v.contentEl.style.getPropertyPriority(name)]);
  p.proof = () => ({ root: app.vault.rootPath === root, leaf: w.getLeafById(leaf.id) === leaf && w.activeLeaf === leaf,
    view: leaf.view === v && v.isLoaded && v.file === file && app.vault.getFileByPath(path) === file, editor: v.editor === e && e.cm === cm,
    session: v.session === p.session && w.sessions.get(path) === p.session && p.session.originRoot === root, document: cm.state.doc === p.doc, saved: p.session.document === p.saved,
    text: e.getValue() === p.text && p.session.text === p.text, selection: JSON.stringify(cm.state.selection.toJSON()) === p.selection,
    undo: commands.undoDepth(cm.state) === p.undo, redo: commands.redoDepth(cm.state) === p.redo, history: JSON.stringify(leaf.history) === p.history && leaf.historyIndex === p.historyIndex, clean: !p.session.dirty });
  return { root, path, readOnly: app.vault.readOnly, targets: p.targets, theme: document.body.classList.contains("theme-light") ? "light" : "dark" };
}

async function setSyntaxTheme(theme) {
  const p = globalThis.__editorSyntax;
  if (app.vault.readOnly || !Object.values(p.proof()).every(Boolean)) throw Error("Syntax theme reconfiguration refuses a changed or read-only owner");
  await app.configuration.update("appearance", data => { data.theme = theme; }); await app.appearance.restore(); await app.appearance.whenIdle(); return true;
}

async function inspectSyntax(mode, index, custom) {
  const p = globalThis.__editorSyntax, v = p.view, cm = p.cm;
  if (!Object.values(p.proof()).every(Boolean)) throw Error("Syntax presentation lost its exact source owner");
  for (const [name, value, priority] of p.styles) { if (value) v.contentEl.style.setProperty(name, value, priority); else v.contentEl.style.removeProperty(name); }
  if (custom) for (const [name, value] of Object.entries({ "--h1-font": "monospace", "--h1-size": "1.9em", "--h1-weight": "500", "--h1-style": "italic", "--h1-variant": "small-caps", "--h1-line-height": "1.7", "--h1-letter-spacing": ".04em", "--h1-color": "rgb(90, 200, 210)", "--bold-modifier": "100", "--bold-color": "rgb(210, 150, 90)", "--link-external-color": "rgb(34, 187, 153)", "--text-faint": "rgb(187, 119, 170)" })) v.contentEl.style.setProperty(name, value);
  if (custom) v.contentEl.style.setProperty("--line-height-normal", "1.65");
  if (custom === "inherit") v.contentEl.style.setProperty("--h1-font", "inherit");
  v.setEditingMode(mode, false); v.contentEl.scrollTop = 0; v.editor.refresh();
  const target = p.targets[index], from = cm.state.doc.line(target.line + 1).from;
  p.editor.scrollIntoView({ from: { line: target.line, ch: 0 }, to: { line: target.line, ch: 0 } }, true);
  for (let i = 0; i < 3; i++) await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Syntax line measurement did not settle")), 5000);
    cm.requestMeasure({ read: () => null, write: () => requestAnimationFrame(() => { clearTimeout(timer); resolve(); }) });
  });
  const point = cm.domAtPos(from), node = point.node instanceof Element ? point.node : point.node.parentElement, line = node?.closest(".cm-line");
  if (!line?.classList.contains("HyperMD-header-" + target.level)) throw Error("The original source-mapped heading line is missing from the real viewport");
  const pick = e => { if (!e) return null; const s = getComputedStyle(e); return { text: e.textContent, font: s.fontFamily, size: parseFloat(s.fontSize), weight: Number(s.fontWeight), style: s.fontStyle, variant: s.fontVariant, lineHeight: parseFloat(s.lineHeight), spacing: parseFloat(s.letterSpacing) || 0, color: s.color, decoration: s.textDecorationLine, paddingTop: parseFloat(s.paddingTop), paddingBottom: parseFloat(s.paddingBottom) }; };
  const color = (name, fallback) => { const probe = document.createElement("span"); probe.style.cssText = "position:absolute;pointer-events:none;width:0;height:0"; probe.style.color = `var(${name},${fallback})`; v.contentEl.append(probe); const value = getComputedStyle(probe).color; probe.remove(); return value; };
  const underlines = [line, ...line.querySelectorAll("*")].filter(e => !e.closest(".cm-link,.cm-url,.cm-live-link,.cm-strikethrough,.cm-live-strike") && getComputedStyle(e).textDecorationLine.includes("underline")).map(e => e.textContent);
  const links = [...line.querySelectorAll(".cm-link,.cm-url,.cm-live-link")].filter(element => element.textContent.includes("target label")).sort((a, b) => a.childElementCount - b.childElementCount);
  const word = (selector, text) => [...line.querySelectorAll(selector)].filter(e => e.textContent.includes(text)).sort((a, b) => a.childElementCount - b.childElementCount)[0];
  return { mode: v.getEditingMode(), theme: document.body.classList.contains("theme-light") ? "light" : "dark", custom, target,
    line: pick(line), baseSize: parseFloat(getComputedStyle(cm.contentDOM).fontSize), baseFont: getComputedStyle(cm.contentDOM).fontFamily, strong: pick(word(".cm-strong,.cm-live-strong", "strong")), emphasis: pick(word(".cm-em,.cm-live-emphasis", "emphasis")), strike: pick(word(".cm-strikethrough,.cm-live-strike", "deleted")), link: pick(links[0]), code: pick(word(".cm-monospace,.cm-live-inline-code", "code")), marker: pick(line.querySelector(".cm-formatting")),
    expected: { link: color("--link-external-color", "var(--text-accent)"), faint: color("--text-faint", "gray") }, genericUnderlines: underlines, proof: p.proof() };
}

async function inspectSyntaxCode(mode, key, custom) {
  const p = globalThis.__editorSyntax, v = p.view, cm = p.cm;
  if (!Object.values(p.proof()).every(Boolean)) throw Error("Code presentation lost its exact source owner");
  for (const [name, value, priority] of p.styles) { if (value) v.contentEl.style.setProperty(name, value, priority); else v.contentEl.style.removeProperty(name); }
  if (custom) for (const [name, value] of Object.entries({ "--font-smaller": ".9em", "--font-monospace": "monospace", "--text-muted": "rgb(170, 160, 190)", "--code-size": ".95em", "--code-normal": "rgb(238, 210, 180)", "--code-background": "rgb(44, 50, 60)", "--code-comment": "rgb(160, 170, 180)", "--code-keyword": "rgb(200, 130, 240)", "--code-string": "rgb(140, 200, 120)", "--code-value": "rgb(230, 170, 110)", "--code-property": "rgb(120, 180, 230)" })) v.contentEl.style.setProperty(name, value);
  const cases = {
    "yaml-string": { needle: "title: '# Literal YAML'", yaml: true, tokens: [["title", "cm-atom", "--text-muted"], ["'# Literal YAML'", "cm-string", "--code-string"]] },
    "yaml-number": { needle: "count: 42", yaml: true, tokens: [["42", "cm-number", "--code-value"]] },
    "yaml-boolean": { needle: "enabled: true", yaml: true, tokens: [["true", "cm-keyword", "--code-keyword"]] },
    "yaml-comment": { needle: "# YAML comment", yaml: true, tokens: [["# YAML comment", "cm-comment", "--code-comment"]] },
    "js": { needle: "const count = 42; // code comment", tokens: [["const", "cm-keyword", "--code-keyword"], ["42", "cm-number", "--code-value"], ["// code comment", "cm-comment", "--code-comment"]] },
    "json": { needle: '{"count": 42, "ready": true}', tokens: [["42", "cm-number", "--code-value"], ["true", "cm-atom", "--code-value"]] },
    "yml": { needle: 'name: "fence YAML"', tokens: [["name", "cm-atom", "--code-value"], ['"fence YAML"', "cm-string", "--code-string"]] },
    "python": { needle: '    return "value" # python comment', tokens: [["return", "cm-keyword", "--code-keyword"], ['"value"', "cm-string", "--code-string"], ["# python comment", "cm-comment", "--code-comment"]] },
    "unknown": { needle: "const unknown = 7;", tokens: [] },
  };
  const target = cases[key], from = cm.state.doc.toString().indexOf(target.needle); if (from < 0) throw Error("Missing actual code fixture line " + key);
  v.setEditingMode(mode, false); const pos = v.editor.offsetToPos(from); v.editor.scrollIntoView({ from: pos, to: pos }, true);
  for (let i = 0; i < 3; i++) await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error("Code line measurement did not settle")), 5000); cm.requestMeasure({ read: () => null, write: () => requestAnimationFrame(() => { clearTimeout(timer); resolve(); }) }); });
  const point = cm.domAtPos(from), node = point.node instanceof Element ? point.node : point.node.parentElement, line = node?.closest(".cm-line");
  if (!line || !line.textContent.includes(target.needle.trim())) throw Error("Original code line is missing from the real viewport " + key);
  const style = e => { const s = getComputedStyle(e); return { text: e.textContent, font: s.fontFamily, size: parseFloat(s.fontSize), weight: Number(s.fontWeight), color: s.color, background: s.backgroundColor, decoration: s.textDecorationLine }; };
  const probe = document.createElement("span"); probe.style.cssText = "position:absolute;pointer-events:none;width:0;height:0"; v.contentEl.append(probe);
  const color = (name, fallback = "inherit") => { probe.style.color = `var(${name},${fallback})`; return getComputedStyle(probe).color; };
  const tokens = target.tokens.map(([text, cls, variable]) => { const span = [...line.querySelectorAll("." + cls)].filter(e => e.textContent.includes(text)).sort((a, b) => a.childElementCount - b.childElementCount)[0]; return { text, cls, variable, actual: span ? style(span) : null, expected: color(variable) }; });
  probe.style.fontFamily = "var(--font-monospace)"; probe.style.fontSize = target.yaml ? "var(--font-smaller,.875em)" : "var(--code-size,var(--font-smaller,.875em))";
  const expected = { font: getComputedStyle(probe).fontFamily, size: parseFloat(getComputedStyle(probe).fontSize), color: color(target.yaml ? "--text-muted" : "--code-normal", "var(--text-normal)"), background: color("--code-background", "var(--background-secondary)") }; probe.remove();
  const result = { key, yaml: Boolean(target.yaml), mode: v.getEditingMode(), theme: document.body.classList.contains("theme-light") ? "light" : "dark", custom, line: style(line), classes: [...line.classList], expected, tokens, genericHeadings: line.querySelectorAll(".cm-header,.cm-live-heading,.cm-strong,.cm-em").length, programTokens: line.querySelectorAll(".cm-keyword,.cm-number,.cm-string").length, proof: p.proof() };
  return result;
}

async function inspectCodeBlocks(mode, custom, narrow) {
  const p = globalThis.__editorSyntax, v = p.view, cm = p.cm;
  if (!Object.values(p.proof()).every(Boolean)) throw Error("Code block presentation lost its exact source owner");
  for (const [name, value, priority] of p.styles) { if (value) v.contentEl.style.setProperty(name, value, priority); else v.contentEl.style.removeProperty(name); }
  if (custom) for (const [name, value] of Object.entries({ "--code-size": "1em", "--code-radius": "9px", "--code-border-width": "2px", "--code-border-color": "rgb(110, 130, 150)", "--code-background": "rgb(34, 40, 50)", "--code-white-space": "pre", "--code-function": "rgb(220, 180, 120)", "--code-operator": "rgb(200, 120, 110)", "--code-punctuation": "rgb(160, 170, 180)", "--code-property": "rgb(120, 200, 210)", "--code-important": "rgb(230, 150, 90)", "--size-4-3": "10px", "--size-4-4": "20px" })) v.contentEl.style.setProperty(name, value);
  if (narrow) { v.contentEl.style.width = "340px"; v.contentEl.style.maxWidth = "340px"; }
  v.setEditingMode(mode, false);
  const text = cm.state.doc.toString(), start = text.indexOf("```JS extra"), closing = text.indexOf("\n```", start + 3), end = closing + 1;
  if (start < 0 || closing < start || cm.state.doc.lineAt(end).text.trim() !== "```") throw Error("The actual CM document has no complete JS fixture fence");
  const style = element => { const s = getComputedStyle(element), r = element.getBoundingClientRect(); return { text: element.textContent, classes: [...element.classList], color: s.color, background: s.backgroundColor, size: parseFloat(s.fontSize), font: s.fontFamily, left: parseFloat(s.paddingLeft), right: parseFloat(s.paddingRight), top: parseFloat(s.paddingTop), bottom: parseFloat(s.paddingBottom), border: [s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth].map(parseFloat), borderColor: s.borderTopColor, radius: [s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomRightRadius,s.borderBottomLeftRadius].map(parseFloat), whiteSpace: s.whiteSpace, x:r.x, width:r.width, height:r.height, scrollWidth:element.scrollWidth, clientWidth:element.clientWidth }; };
  const probe = document.createElement("span"); probe.style.cssText = "position:absolute;pointer-events:none;width:0;height:0";v.contentEl.append(probe);
  const color = name => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
  const palette = Object.fromEntries(["normal","background","comment","function","important","keyword","operator","property","punctuation","string","tag","value"].map(name=>[name,color("--code-"+name)]));
  probe.style.fontSize="var(--code-size)";probe.style.fontFamily="var(--font-monospace)";const expected={palette,size:parseFloat(getComputedStyle(probe).fontSize),font:getComputedStyle(probe).fontFamily,comment:color("--text-faint"),normal:color("--text-normal"),background:color("--background-primary-alt"),punctuation:color("--text-muted")};probe.remove();
  let block, tokens, nested=[];
  const pick = (root, word, cls) => [...root.querySelectorAll("."+cls)].filter(e=>e.textContent===word).sort((a,b)=>a.childElementCount-b.childElementCount)[0];
  if (mode === "preview") {
    let pre;
    for (let attempt=0;attempt<100;attempt++) { pre=[...v.previewEl.querySelectorAll("pre[data-source-line]")].find(e=>e.querySelector("code")?.textContent.startsWith("const count = 42;")); if(pre?.querySelector("code")?.dataset.codeHighlighted==='javascript') break; await new Promise(resolve=>setTimeout(resolve,50)); }
    if (!pre || pre.querySelector("code")?.dataset.codeHighlighted!=='javascript') throw Error("Actual Reading code did not render/highlight");
    pre.scrollIntoView({block:"center"});const code=pre.querySelector("code");
    block={pre:style(pre),code:style(code),sourceLine:Number(pre.dataset.sourceLine),sameText:code.textContent===text.slice(text.indexOf("const count = 42;",start),end).replace(/\r\n/g,"\n")};
    const cases=[["const","keyword","keyword"],["count","variable","property"],["42","number","value"],["=","operator","operator"],[";","punctuation","punctuation"],["demo","function","function"],["answer","property","property"],["/ab+/","regex","important"]];
    tokens=cases.map(([word,cls,key])=>{const element=pick(code,word,cls);return{word,cls,key,actual:element?style(element):null,expected:palette[key]};});
    const html=[...v.previewEl.querySelectorAll("pre code")].find(e=>e.classList.contains("language-html"));
    for (const [word,cls,key] of [["title","attr-name","string"],['"text"',"attr-value","function"],["a","tag","tag"]]) { const element=html&&pick(html,word,cls);tokens.push({word,cls,key,actual:element?style(element):null,expected:palette[key]}); }
    const inline=[...v.previewEl.querySelectorAll("p > code")].find(e=>e.textContent==='text');block.inline=inline?style(inline):null;
  } else {
    const from=v.editor.offsetToPos(start),to=v.editor.offsetToPos(end+3);v.editor.scrollIntoView({from,to},true);
    for(let i=0;i<3;i++)await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("Code block measurement did not settle")),5000);cm.requestMeasure({read:()=>null,write:()=>requestAnimationFrame(()=>{clearTimeout(timer);resolve();})});});
    const elementAt = offset => {const point=cm.domAtPos(offset),element=point.node instanceof Element?point.node:point.node.parentElement;return element?.closest(".cm-line");};
    const first=cm.state.doc.lineAt(start),last=cm.state.doc.lineAt(end),rows=[];
    for(let number=first.number;number<=last.number;number++){const element=elementAt(cm.state.doc.line(number).from);if(!element)throw Error("Actual code row was not rendered");rows.push(style(element));}
    block={rows,sourceLine:first.number-1,sourceMarkersVisible:rows[0].text.includes("```JS extra")&&rows.at(-1).text.includes("```")};
    const codeRoot=cm.contentDOM,cases=[["const","cm-keyword","keyword"],["count","cm-variable","property"],["42","cm-number","value"],["=","cm-operator","operator"],[";","cm-punctuation","punctuation"],["demo","cm-function","function"],["answer","cm-property","function"]];
    tokens=cases.map(([word,cls,key])=>{const element=pick(codeRoot,word,cls);return{word,cls,key,actual:element?style(element):null,expected:palette[key]};});
    for(const needle of ["> const quoted = 42;","  const listed = 42;"]){const offset=text.indexOf(needle),pos=v.editor.offsetToPos(offset);v.editor.scrollIntoView({from:pos,to:pos},true);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));const element=elementAt(offset);nested.push(element?style(element):null);}
    v.editor.scrollIntoView({from,to},true);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  }
  return{mode:v.getEditingMode(),custom,narrow,theme:document.body.classList.contains("theme-light")?"light":"dark",expected,palette,block,tokens,nested,proof:p.proof()};
}

async function finishSyntax() {
  const p = globalThis.__editorSyntax; if (!p) return null;
  const w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  if (app.vault.rootPath !== p.root || w.getLeafById(p.leaf.id) !== p.leaf || p.leaf.view !== p.view || p.view.session?.dirty || p.view.file !== p.file) throw Error("Syntax cleanup refuses a changed, dirty or foreign source owner");
  for (const [name, value, priority] of p.styles) { if (value) p.view.contentEl.style.setProperty(name, value, priority); else p.view.contentEl.style.removeProperty(name); }
  const source = p.proof(); if (!Object.values(source).every(Boolean)) throw Error("Syntax cleanup will not hide a source ownership or history failure");
  await w.closeLeaf(p.leaf); w.setActiveLeaf(p.previous, { focus: false }); w.recentFiles.load(p.recent); w.lastFile = p.lastFile; await w.flushLayout();
  const restored = { sourceRetained: Object.values(source).every(Boolean), ownedLeafClosed: !w.getLeafById(p.leaf.id), active: w.activeLeaf === p.previous, layout: JSON.stringify(w.getLayout()) === p.layout, recent: JSON.stringify(w.recentFiles.serialize()) === JSON.stringify(p.recent),
    baseline: p.baseline.every(o => { const v = o.leaf.view, e = v.editor, cm = e?.cm; return w.getLeafById(o.leaf.id) === o.leaf && v === o.view && e === o.editor && cm === o.cm && (!cm || cm.state.doc === o.doc && v.session.document === o.saved && e.getValue() === o.text && JSON.stringify(cm.state.selection.toJSON()) === o.selection && commands.undoDepth(cm.state) === o.undo && commands.redoDepth(cm.state) === o.redo) && JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex; }) };
  const result = { checks: restored, evidence: { layoutBefore: p.layout, layoutAfter: JSON.stringify(w.getLayout()), recentBefore: p.recent, recentAfter: w.recentFiles.serialize() } };
  delete globalThis.__editorSyntax; return result;
}

/** Actual file/CM/appearance APIs. Read-only hosts never request a preference or source write. */
export async function checkEditorSyntax({ report, evaluate, command, capture, directory }, { path = "Syntax.md" } = {}) {
  const detail = report.editorSyntax = { status: "running", states: [], codeStates: [], blockStates: [], checks: [], themeConfigurations: [] }, pass = message => { detail.checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  let owner, appearanceBefore, bytesBefore, appearanceOwned = false, failure;
  const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < .8, `${message}: ${actual} versus ${expected}`);
  try {
    owner = detail.owner = await evaluate(invoke(beginSyntax, path, EDITOR_SYNTAX_SOURCE)); assert.deepEqual(owner.targets.map(t => t.level), [1, 2, 3, 4, 5, 6, 1, 2]);
    if (directory) { assert.equal(resolve(owner.root), resolve(directory)); bytesBefore = await readFile(join(directory, path)); appearanceBefore = await readFile(join(directory, ".obsidian", "appearance.json")).catch(error => { if (error.code === "ENOENT") return null; throw error; }); appearanceOwned = true; }
    const themes = directory && !owner.readOnly ? ["obsidian", "moonstone"] : [null], ratios = [1.618, 1.462, 1.318, 1.188, 1.076, 1], heights = [1.2, 1.2, 1.3, 1.4, 1.5, 1.5], weights = [700, 680, 660, 640, 620, 600], spacing = [-.015, -.011, -.008, -.005, -.002, 0];
    for (const theme of themes) {
      if (theme) { await evaluate(invoke(setSyntaxTheme, theme)); const config = JSON.parse((await readFile(join(directory, ".obsidian", "appearance.json"), "utf8")).replace(/^\ufeff/, "")); assert.equal(config.theme, theme); detail.themeConfigurations.push({ theme, data: config }); }
      for (const mode of ["source", "live-preview"]) {
        for (let index = 0; index < owner.targets.length; index++) {
          const value = await evaluate(invoke(inspectSyntax, mode, index, false)); detail.states.push(value); for (const [key, ok] of Object.entries(value.proof)) assert.equal(ok, true, "Syntax retained " + key);
          if (theme) assert.equal(value.theme, theme === "moonstone" ? "light" : "dark"); const level = value.target.level - 1;
          near(value.line.size, value.baseSize * ratios[level], "Real heading size"); near(value.line.lineHeight, value.line.size * heights[level], "Real heading line height"); near(value.line.spacing, value.line.size * spacing[level], "Real heading letter spacing"); assert.equal(value.line.weight, weights[level]); near(value.line.paddingTop, mode === "source" ? 0 : value.baseSize, "Source/Live Preview heading inset"); near(value.line.paddingBottom, 0, "No extra heading bottom padding"); assert.deepEqual(value.genericUnderlines, []);
          if (index === 0) { assert.ok(value.strong.weight >= value.line.weight); assert.equal(value.emphasis.style, "italic"); assert.ok(value.strike.decoration.includes("line-through")); assert.equal(value.link.color, value.expected.link); assert.ok(value.link.decoration.includes("underline")); assert.match(value.code.font, /mono|Consolas/i); if (mode === "source") assert.equal(value.marker.color, value.expected.faint); if (capture) await capture("editor-syntax-" + value.theme + "-" + mode); }
          if (index === 5 && mode === "source" && capture) await capture("editor-syntax-" + value.theme + "-six");
        }
      }
      pass("Actual " + (theme === "moonstone" || !theme && owner.theme === "light" ? "light" : "dark") + " Source and Live Preview render all six ATX levels and both Setext levels with reference size, weight, line-height, letter spacing and mode-specific inset; plain headings have no generic underline while explicit links, strike, emphasis and code remain styled.");
      for (const mode of ["source", "live-preview"]) {
        const value = await evaluate(invoke(inspectSyntax, mode, 0, true)); detail.states.push(value); assert.ok(Object.values(value.proof).every(Boolean)); near(value.line.size, value.baseSize * 1.9, "Custom heading size"); near(value.line.lineHeight, value.line.size * 1.7, "Custom heading line height"); assert.equal(value.line.font, "monospace"); assert.equal(value.line.style, "italic"); assert.equal(value.line.variant, "small-caps"); assert.equal(value.line.weight, 500); assert.equal(value.strong.weight, 600); assert.equal(value.line.color, "rgb(90, 200, 210)"); assert.equal(value.strong.color, "rgb(210, 150, 90)"); assert.equal(value.link.color, "rgb(34, 187, 153)"); if (mode === "source") assert.equal(value.marker.color, "rgb(187, 119, 170)"); assert.deepEqual(value.genericUnderlines, []); if (mode === "source" && capture) await capture("editor-syntax-" + value.theme + "-custom");
        for (const index of [4, 5]) { const normal = await evaluate(invoke(inspectSyntax, mode, index, true)); detail.states.push(normal); assert.ok(Object.values(normal.proof).every(Boolean)); near(normal.line.lineHeight, normal.line.size * 1.65, "H5/H6 inherit the supported normal line-height token"); }
        const inherited = await evaluate(invoke(inspectSyntax, mode, 0, "inherit")); detail.states.push(inherited); assert.ok(Object.values(inherited.proof).every(Boolean)); assert.equal(inherited.line.font, inherited.baseFont); near(inherited.line.size, inherited.baseSize * 1.9, "A CSS-wide inherited font does not invalidate the other heading properties"); assert.equal(inherited.line.weight, 500); near(inherited.line.lineHeight, inherited.line.size * 1.7, "Inherited family keeps the independent heading line-height");
      }
      pass("Scoped heading font/size/style/variant/weight/line-height/color and bold/link/formatting variables affect the real " + (theme === "moonstone" || !theme && owner.theme === "light" ? "light" : "dark") + " source and preview spans without changing the source, caret or history.");
      for (const custom of [false, true]) {
        for (const mode of ["source", "live-preview"]) for (const key of ["yaml-string", "yaml-number", "yaml-boolean", "yaml-comment", "js", "json", "yml", "python", "unknown"]) {
          if (mode === "live-preview" && key.startsWith("yaml-")) continue;
          const value = await evaluate(invoke(inspectSyntaxCode, mode, key, custom)); detail.codeStates.push(value);
          assert.ok(Object.values(value.proof).every(Boolean)); assert.equal(value.genericHeadings, 0); assert.equal(value.line.decoration, "none");
          assert.equal(value.line.font, value.expected.font); near(value.line.size, value.expected.size, "Reference smaller YAML/code size");
          assert.ok(value.classes.includes(value.yaml ? "cm-hmd-frontmatter" : mode === "source" ? "HyperMD-codeblock" : "cm-live-code-line"));
          if (value.yaml) { assert.equal(value.line.weight, 400); assert.equal(value.line.color, value.expected.color); }
          else { assert.equal(value.line.color, value.expected.color); assert.equal(value.line.background, value.expected.background); }
          if (custom && !value.yaml) { assert.equal(value.line.color, "rgb(238, 210, 180)"); assert.equal(value.line.background, "rgb(44, 50, 60)"); }
          if (key === "unknown") assert.equal(value.programTokens, 0);
          for (const token of value.tokens) { assert.ok(token.actual, "Real " + key + " " + token.cls); assert.equal(token.actual.color, token.expected); near(token.actual.size, value.line.size, "Code tokens inherit their line size"); }
          if (capture && ((!custom && mode === "source" && key === "yaml-string") || (!custom && key === "js") || (custom && mode === "source" && key === "js"))) await capture("editor-code-" + value.theme + "-" + (value.yaml ? "yaml" : custom ? "custom" : mode));
        }
        pass((custom ? "Scoped code font/size, muted YAML keys and code color/background variables apply to real" : "Actual YAML frontmatter and JavaScript/JSON/YAML/Python alias fences use inert grammar tokens in") + " " + (theme === "moonstone" || !theme && owner.theme === "light" ? "light" : "dark") + " Source/Live Preview, keeping unknown code literal and exact document, caret and history owners unchanged.");
      }
      for (const custom of [false,true]) {
        for (const mode of ["source","live-preview","preview"]) for (const narrow of [false,true]) {
          const value=await evaluate(invoke(inspectCodeBlocks,mode,custom,narrow));detail.blockStates.push(value);assert.ok(Object.values(value.proof).every(Boolean));
          if(!custom){const rgb=hex=>"rgb("+hex.match(/../g).map(byte=>parseInt(byte,16)).join(", ")+")",light=value.theme==='light',colors=light?{keyword:'d53984',string:'08b94e',value:'7852ee',function:'e0ac00',operator:'e93147',property:'00bfbc',tag:'e93147',important:'ec7500'}:{keyword:'fa99cd',string:'44cf6e',value:'a882ff',function:'e0de71',operator:'fb464c',property:'53dfdd',tag:'fb464c',important:'e9973f'};for(const[key,hex]of Object.entries(colors))assert.equal(value.palette[key],rgb(hex),'Actual default '+key+' palette');assert.equal(value.palette.comment,value.expected.comment);assert.equal(value.palette.background,value.expected.background);assert.equal(value.palette.punctuation,value.expected.punctuation);assert.equal(value.palette.normal,value.expected.normal);}
          for(const token of value.tokens){assert.ok(token.actual,'Actual '+mode+' '+token.cls+' '+token.word);assert.equal(token.actual.color,token.expected);}
          const inset=custom?20:16,border=custom?2:0,radius=custom?9:4;
          if(mode==='preview'){const b=value.block;assert.equal(b.sameText,true);assert.equal(b.pre.left,inset);assert.equal(b.pre.right,inset);assert.equal(b.pre.top,custom?10:12);assert.equal(b.pre.bottom,custom?10:12);assert.deepEqual(b.pre.border,[border,border,border,border]);assert.deepEqual(b.pre.radius,[radius,radius,radius,radius]);assert.equal(b.pre.background,value.palette.background);assert.equal(b.pre.whiteSpace,custom?'pre':'pre-wrap');assert.equal(b.code.whiteSpace,b.pre.whiteSpace);assert.equal(b.code.color,value.palette.normal);assert.equal(b.code.size,value.expected.size);assert.equal(b.code.font,value.expected.font);assert.equal(b.code.left,0);assert.equal(b.code.top,0);assert.ok(b.inline);assert.equal(b.inline.color,value.palette.normal);near(b.inline.size,value.expected.size,'Actual inline code font size');if(narrow)assert.equal(b.pre.scrollWidth>b.pre.clientWidth,custom,'Reading wraps spaced long lines by default and preserves horizontal scrolling when configured');}
          else{const rows=value.block.rows;assert.ok(rows.length>=6);for(const row of rows){assert.equal(row.left,inset);assert.equal(row.right,inset);assert.equal(row.background,value.palette.background);assert.equal(row.size,value.expected.size);assert.equal(row.font,value.expected.font);assert.equal(row.border[1],border);assert.equal(row.border[3],border);}assert.deepEqual(rows[0].radius,[radius,radius,0,0]);assert.deepEqual(rows.at(-1).radius,[0,0,radius,radius]);assert.equal(rows[0].border[0],border);assert.equal(rows.at(-1).border[2],border);assert.equal(value.block.sourceMarkersVisible,mode==='source');assert.equal(value.nested.length,2);for(const nested of value.nested){assert.ok(nested);assert.ok(nested.classes.includes('HyperMD-codeblock-container'));assert.equal(nested.left,0);assert.equal(nested.right,0);}}
          if(capture&&!narrow)await capture('editor-code-block-'+value.theme+'-'+mode+(custom?'-custom':''));
        }
        pass((custom?'Scoped block padding, border/radius, whitespace and distinct operator/property/function/punctuation overrides apply across':'Reference default code palettes and block padding/borders/corners apply across')+' actual '+(theme==='moonstone'||!theme&&owner.theme==='light'?'light':'dark')+' Source, Live Preview and Reading at wide/narrow widths, preserving source, history and nested container insets.');
      }
    }
  } catch (error) { failure = error; detail.error = String(error.stack ?? error); }
  finally {
    const errors = [];
    if (appearanceOwned) try { const configPath = join(directory, ".obsidian", "appearance.json"); if (appearanceBefore === null) await unlink(configPath).catch(error => { if (error.code !== "ENOENT") throw error; }); else await writeFile(configPath, appearanceBefore); await evaluate('app.appearance.restore().then(()=>true)'); assert.deepEqual(await readFile(configPath).catch(error => { if (error.code === "ENOENT") return null; throw error; }), appearanceBefore); } catch (error) { errors.push(error); }
    try { if (await evaluate('Boolean(globalThis.__editorSyntax)')) { detail.restored = await evaluate(invoke(finishSyntax)); for (const [key, ok] of Object.entries(detail.restored.checks)) assert.equal(ok, true, "Syntax restoration " + key); } } catch (error) { errors.push(error); }
    if (bytesBefore) try { assert.deepEqual(await readFile(join(directory, path)), bytesBefore, "Syntax note BOM/CRLF bytes remain exact"); } catch (error) { errors.push(error); }
    if (errors.length) failure = new AggregateError([...(failure ? [failure] : []), ...errors], "Syntax presentation or exact cleanup failed");
  }
  if (failure) throw failure;
  pass("Syntax presentation closes only its owned clean tab, restores the original active layout/recent state and every existing editor/document/caret/history owner; native appearance and note bytes remain exact and read-only hosts request no writes."); detail.status = "passed";
}
