import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { startWebServer } from "../../tools/serve-web.mjs";
import { prepareBrowserFixture } from "../../tools/performance/browser-fixture.mjs";
import { coreVerificationInputs } from "../../tools/core-verification-inputs.mjs";
import { launchPerformanceSession } from "./hidden-session.mjs";

const root = resolve(import.meta.dirname, "../.."), campaign = import.meta.dirname;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const q = JSON.stringify;
const foldingHash = "0cca62fc396c9f739f7c7d08fbc59917101e39afa20200b6fc515086a7a4c406";
const source = '---\r\nopaque: [ kept ]\r\n---\r\n# Heading λ\r\nBody 😀.\r\n\r\n- Parent\r\n  - Child\r\n    - Grandchild\r\n\r\n```md\r\n# Literal heading\r\n- Literal item\r\ncode body\r\n```\r\n\r\nSetext Ω\r\n========\r\nLast body.\r\n' + Array.from({ length: 2500 }, (_, index) => "Owned parser continuation " + index + ".\r\n").join("");
const seedText = "# Owned folding fixture\r\n";
const cases = ["canonical", "stream", "oversized"];

/** Executes in the actual app realm. No imported, copied or duplicate CM constructors. */
function installFoldingProbe(options) {
  if (globalThis.__foldProof) { throw Error("A folding probe already owns this page"); }
  const S = app.plugins.modules["@codemirror/state"], L = app.plugins.modules["@codemirror/language"], C = app.plugins.modules["@codemirror/commands"], V = app.plugins.modules["@codemirror/view"];
  const check = (condition, message) => { if (!condition) { throw Error(message); } };
  check(S?.StateField && L?.ensureSyntaxTree && C?.undoDepth && V?.EditorView, "Use the application's existing CM module registry");
  let created = 0;
  const field = S.StateField.define({ create: () => ({ owner: options.id, ordinal: ++created }), update: value => value });
  const mode = new S.Compartment(), stream = L.StreamLanguage.define({ token(input) { input.skipToEnd(); return "comment"; } });
  app.workspace.addEditorExtension(options.id, [field, mode.of([])]);
  const probe = globalThis.__foldProof = { options, S, L, C, V, field, mode, stream, check, current: null, cases: [], observations: [] };
  const line = (state, text) => { for (let n = 1; n <= state.doc.lines; n++) { const item = state.doc.line(n); if (item.text === text) { return item; } } throw Error("Missing synthetic line: " + text); };
  const ranges = cm => { const out = []; L.foldedRanges(cm.state).between(0, cm.state.doc.length, (from, to) => out.push({ from, to })); return out; };
  const same = () => {
    const c = probe.current, s = c.stamp, cm = c.editor.cm;
    check(app.workspace.activeLeaf === c.leaf && c.leaf.view === c.view && c.view.editor === c.editor && cm === s.cm, "Keep the actual leaf/view/editor/CM identity");
    check(c.view.session === s.session && c.view.file === s.file && c.view.session.document === s.document, "Keep the actual loaded session and saved-document identity");
    check(cm.state.doc === s.doc && cm.state.selection === s.selection && c.editor.getValue() === s.text, "Parser progress preserves exact Text, selection and source bytes");
    check(cm.state.field(field) === s.plugin && C.undoDepth(cm.state) === s.undo && C.redoDepth(cm.state) === s.redo, "Keep plugin field and Undo/Redo state");
    check(c.view.session.text === s.text && c.view.session.dirty && app.markdownAutosave.suspended, "Keep the synthetic dirty session with autosave paused");
    check(cm.state.facet(L.language) === s.language, "Do not replace the active canonical/stream language during recovery");
    return { sameText: true, sameSelection: true, sourceExact: true, undoDepth: s.undo, redoDepth: s.redo, samePluginField: true, pluginOrdinal: s.plugin.ordinal, sameSession: true, autosaveSuspended: true };
  };
  probe.begin = async name => {
    check(options.cases.includes(name), "Unknown folding case");
    await app.configuration.update("app", data => { data.foldHeading = false; data.foldIndent = false; });
    await app.openFile("Folding/" + name + ".md");
    const leaf = app.workspace.activeLeaf, view = leaf.view, editor = view.editor, cm = editor?.cm;
    check(view.getViewType() === "markdown" && cm instanceof V.EditorView && cm.state instanceof S.EditorState, "Probe the actual Workspace Markdown editor with its own CM constructors");
    check(!app.vault.readOnly, "This owned-edit probe requires a writable native or OPFS fixture");
    view.setEditingMode("source", false);
    check(editor.getValue() === options.seedText && !view.session.dirty, "Start from the exact clean synthetic seed");
    const text = name === "oversized" ? options.source + "\r\n" + "owned-large ".repeat(96000) : options.source;
    const plugin = cm.state.field(field), originalNow = Date.now; let ticks = 0, initial;
    // The clock port exists only during this synchronous actual editor operation.
    // It expires CodeMirror's real deadline; finally restores it before any await.
    Date.now = () => ticks += 100;
    try {
      cm.dispatch({ changes: { from: 0, to: cm.state.doc.length, insert: text }, selection: { anchor: 0 }, effects: mode.reconfigure(name === "stream" ? S.Prec.highest(stream) : []), annotations: C.isolateHistory.of("full") });
      const opening = line(cm.state, "```md"), closing = line(cm.state, "```");
      const offeredCode = { from: opening.to, to: closing.from - 1 };
      cm.dispatch({ effects: L.foldEffect.of(offeredCode), annotations: S.Transaction.addToHistory.of(false) });
      initial = { clockTicks: ticks, realParserComplete: L.syntaxTreeAvailable(cm.state, cm.state.doc.length), codeFoldRefused: ranges(cm).length === 0, documentLength: cm.state.doc.length, offeredCode };
      probe.observations.push({ case: name, phase: "initial-clock-operation", ...initial });
      check(initial.codeFoldRefused, "Incomplete/oversized classification conservatively refuses a real native code-fold effect");
      check(name === "oversized" || !initial.realParserComplete, "The owned clock operation must establish an actually incomplete native parse");
      check(name !== "oversized" || cm.state.doc.length > 1048576, "Exercise a document above the unchanged 1MiB boundary");
    } finally { Date.now = originalNow; }
    check(Date.now === originalNow && ticks > 0, "Restore the actual realm clock immediately");
    check(cm.state.field(field) === plugin, "The caller's plugin state survives the initial source transaction");
    const stamp = { cm, doc: cm.state.doc, selection: cm.state.selection, text, plugin, undo: C.undoDepth(cm.state), redo: C.redoDepth(cm.state), session: view.session, file: view.file, document: view.session.document, language: cm.state.facet(L.language) };
    check(stamp.undo > 0, "Keep a meaningful Undo history for the synthetic source edit");
    check(name !== "stream" || stamp.language === stream, "The highest-priority registered StreamLanguage is actually active");
    const record = { name, initial, clockRestored: true, extensionsViaWorkspace: true, actualModuleConstructors: true };
    probe.current = { leaf, view, editor, stamp, record }; probe.cases.push(record);
    record.initialPreservation = same();
    return record;
  };
  probe.recover = () => {
    const c = probe.current, cm = c.editor.cm; check(c.record.name !== "oversized", "Never complete a >1MiB classification fallback");
    const opening = line(cm.state, "```md"); let recovered = false, steps = 0, codeRange = null;
    for (; steps < 64 && !recovered; steps++) {
      L.ensureSyntaxTree(cm.state, cm.state.doc.length, 50);
      cm.dispatch({ annotations: S.Transaction.addToHistory.of(false) });
      codeRange = L.foldable(cm.state, opening.from, opening.to);
      if (codeRange) {
        cm.dispatch({ effects: L.foldEffect.of(codeRange), annotations: S.Transaction.addToHistory.of(false) });
        recovered = ranges(cm).some(range => range.from === codeRange.from && range.to === codeRange.to);
      }
    }
    check(recovered, "The existing parser/state progress must recover a native code fold without a source edit");
    c.record.recovery = { stateOnlySteps: steps, ensureSyntaxTreeBudgetMs: 50, realParserComplete: L.syntaxTreeAvailable(cm.state, cm.state.doc.length), codeRange, codeFoldAllowed: true, preservation: same() };
    cm.dispatch({ effects: L.unfoldEffect.of(codeRange), annotations: S.Transaction.addToHistory.of(false) });
    const frontmatter = { from: cm.state.doc.line(1).to, to: cm.state.doc.line(3).from - 1 };
    cm.dispatch({ effects: L.foldEffect.of(frontmatter), annotations: S.Transaction.addToHistory.of(false) });
    check(ranges(cm).some(range => range.from === frontmatter.from && range.to === frontmatter.to), "Ready frontmatter is other, allowed through the actual disabled-kind transaction guard");
    cm.dispatch({ effects: L.unfoldEffect.of(frontmatter), annotations: S.Transaction.addToHistory.of(false) });
    c.record.recovery.frontmatterOther = { via: "native plugin fold-effect port, not a built-in frontmatter fold-service claim", allowedWithHeadingsAndListsDisabled: true };
    for (const text of ["# Heading λ", "- Parent", "Setext Ω"]) {
      const target = line(cm.state, text), range = L.foldable(cm.state, target.from, target.to);
      check(Boolean(range), "The completed actual grammar supplies a fold for " + text);
      cm.dispatch({ effects: L.foldEffect.of(range), annotations: S.Transaction.addToHistory.of(false) });
      check(!ranges(cm).some(fold => fold.from === range.from), "Disabled heading/list guards reject " + text);
    }
    c.record.recovery.disabledGuards = { atx: true, list: true, setext: true };
    same(); return c.record.recovery;
  };
  probe.markers = async (enabled, keepCodeFold = false) => {
    await app.configuration.update("app", data => { data.foldHeading = enabled; data.foldIndent = enabled; });
    const c = probe.current, cm = c.editor.cm;
    check(cm.dom.dataset.editorFoldHeadings === String(enabled) && cm.dom.dataset.editorFoldLists === String(enabled), "Actual preferences reconfigure the existing editor");
    if (keepCodeFold) {
      const target = line(cm.state, "```md"), range = L.foldable(cm.state, target.from, target.to);
      check(Boolean(range), "A native code fold remains available with headings/lists disabled");
      cm.dispatch({ effects: L.foldEffect.of(range), annotations: S.Transaction.addToHistory.of(false) });
      check(ranges(cm).some(fold => fold.from === range.from), "Code remains folded after disabling heading/list folds");
    }
    const targets = [["# Heading λ", "heading"], ["- Parent", "list"], ["```md", "other"], ["Setext Ω", "heading"]], observed = [];
    for (const [text, kind] of targets) {
      const target = line(cm.state, text);
      cm.dispatch({ effects: V.EditorView.scrollIntoView(target.from, { y: "center" }), annotations: S.Transaction.addToHistory.of(false) });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const marker = cm.dom.querySelector('[data-editor-fold-line="' + target.number + '"]');
      if (enabled || kind === "other") { check(marker?.dataset.editorFoldMarker === kind, "Actual gutter kind for " + text + " is " + kind); }
      else { check(!marker, "Disabled actual gutter omits " + text); }
      observed.push({ text, line: target.number, expected: enabled || kind === "other" ? kind : null, actual: marker?.dataset.editorFoldMarker ?? null });
    }
    c.record[enabled ? "enabledGutter" : "disabledGutter"] = { observed, codeRemainsFolded: keepCodeFold, preservation: same() };
    return c.record[enabled ? "enabledGutter" : "disabledGutter"];
  };
  probe.oversized = () => {
    const c = probe.current, cm = c.editor.cm; check(c.record.name === "oversized", "Run the actual large-document case");
    for (let update = 0; update < 3; update++) {
      cm.dispatch({ effects: L.foldEffect.of(c.record.initial.offeredCode), annotations: S.Transaction.addToHistory.of(false) });
      check(ranges(cm).length === 0, "Above1MiB remains conservative through actual state updates");
    }
    c.record.boundary = { limit: 1048576, actualLength: cm.state.doc.length, conservativeAcrossUpdates: true, noExplicitParserCompletion: true, preservation: same() };
    return c.record.boundary;
  };
  probe.cleanupCase = () => {
    const c = probe.current, cm = c.editor.cm;
    c.editor.exec("unfoldAll"); same();
    c.editor.undo();
    check(c.editor.getValue() === options.seedText && c.view.session.text === options.seedText && !c.view.session.dirty, "Actual Undo restores exact clean fixture bytes");
    c.record.cleanup = { restoredViaActualUndo: true, sourceExact: true, dirty: c.view.session.dirty, undoDepth: C.undoDepth(cm.state), redoDepth: C.redoDepth(cm.state) };
    probe.current = null;
    return c.record;
  };
  probe.finish = async () => {
    check(!probe.current && !app.workspace.hasUnsavedChanges, "No dirty fixture remains");
    app.workspace.removeEditorExtensions(options.id);
    check(!app.workspace.editorExtensions.has(options.id), "Dispose the owned actual Workspace extension");
    await app.workspace.whenIdle(); await app.core.whenIdle();
    return { status: "passed", cases: probe.cases, ownedExtensionRemoved: true, dirty: app.workspace.hasUnsavedChanges };
  };
  return { installed: true, actualModuleConstructors: true, ownedExtension: options.id };
}

export async function collectFoldingReadiness({ candidate, output, host, rootAuthorized = false }) {
  assert.equal(rootAuthorized, true, "Root must authorize launching this prepared hidden-app collector");
  assert.ok(["native", "opfs"].includes(host), "Choose an owned writable native or genuine OPFS fixture");
  candidate = resolve(campaign, candidate); output = resolve(campaign, output);
  assert.equal(isAbsolute(relative(campaign, output)), false, "Output must remain on this campaign's filesystem");
  assert.match(relative(campaign, output).replaceAll("\\", "/"), /^[^./][^/]*(?:\/[^./][^/]*)*$/, "Output must be a new owned directory within this campaign");
  const sourceModel = JSON.parse(await readFile(join(candidate, "source.json"), "utf8"));
  assert.deepEqual(await coreVerificationInputs(root), sourceModel, "Run only against the exact frozen candidate source");
  assert.equal(sourceModel.sources.find(entry => entry.path === "client/editor-folding.ts")?.sha256, foldingHash);
  const packageLog = await readFile(join(candidate, "package.log"), "utf8"), packageWork = packageLog.match(/^PACKAGE_WORK (.+)\r?$/m)?.[1]?.trim();
  assert.ok(packageWork, "Use the normal packaged native candidate, never build from this collector");
  assert.match(relative(join(root, ".runtime", "package"), resolve(packageWork)).replaceAll("\\", "/"), /^run-[A-Za-z0-9]+$/);
  const executable = await realpath(host === "native" ? join(packageWork, "stage/Slopsidian/Slopsidian.exe") : join(root, "node_modules/electron/dist/electron.exe"));
  const webOutput = join(candidate, "published-web");
  assert.equal(JSON.parse(await readFile(join(webOutput, "wwwroot/core-verification.json"), "utf8")).sourceFingerprint, sourceModel.sourceFingerprint);
  await mkdir(output);
  for (const name of ["check-folding-apps.mjs", "hidden-session.mjs"]) { await copyFile(join(campaign, name), join(output, "executed-" + name)); }
  const seed = [
    [".obsidian/app.json", q({ markdownAutosave: false, foldHeading: false, foldIndent: false, livePreview: false, defaultViewMode: "source", futureFolding: { keep: [true, "Ω"] } }, null, 2) + "\r\n"],
    [".obsidian/core-plugins.json", q(["file-explorer", "command-palette"])],
    [".obsidian/appearance.json", q({ theme: "moonstone" })],
    ...cases.map(name => ["Folding/" + name + ".md", seedText]),
  ];
  const manifest = seed.map(([path, text]) => ({ path, bytes: Buffer.byteLength(text), sha256: sha(text) }));
  const report = { status: "running", collectorRevision: "2-multiline-deadline-fixture", sourceFingerprint: sourceModel.sourceFingerprint, sourceInputs: sourceModel.sources.length, host, scope: "Actual wholly hidden Workspace Markdown editors, existing CM module registry, registered local plugin field/stream fixture, synchronous owned deadline clock port. Native and writable genuine OPFS only; no full-original, cache-only editing, universal plugin or performance claim.", candidate, packageWork, executable, executableSha256: sha(await readFile(executable)), seed: manifest, captures: [], checks: [] };
  const save = () => writeFile(join(output, "report.json"), q(report, null, 2) + "\n");
  await save();
  const vault = join(output, "fixture"), profile = join(output, "profile");
  await mkdir(vault); await mkdir(profile);
  for (const [path, text] of seed) { await mkdir(dirname(join(vault, path)), { recursive: true }); await writeFile(join(vault, path), text); }
  let server, session;
  try {
    if (host === "opfs") { server = await startWebServer({ port: 0, output: webOutput }); }
    session = await launchPerformanceSession({ root, host: host === "native" ? "native" : "browser", executable, vault, profile, dataDirectory: join(output, "data"), url: server?.endpoint, output: join(output, "session") });
    const page = session.page;
    await page.evaluate('(()=>{globalThis.__foldExternalFetches=[];const previous=globalThis.fetch;globalThis.fetch=function(input,options){const target=new URL(typeof input==="string"?input:input.url??String(input),location.href);if(["http:","https:"].includes(target.protocol)&&target.origin!==location.origin){__foldExternalFetches.push(target.href);throw Error("External fetch refused by owned folding fixture boundary")}return previous.call(this,input,options)}})()');
    if (host === "opfs") {
      await page.evaluate(`(${prepareBrowserFixture.toString()})(${q("Budget-" + randomUUID())},${q(seed)},${q(manifest)})`);
      await page.wait("__budgetMount.ready||__budgetMount.error", "owned genuine OPFS seed");
      assert.equal(await page.evaluate("__budgetMount.error"), null);
      if (!await page.evaluate('document.querySelector("#vault-dialog")?.open===true')) { await page.click("#open-vault"); }
      await page.click("#browser-open-vault");
    }
    await page.wait('Boolean(app.vault.rootPath)&&!app.changingVault&&!app.core.busy', "owned selected vault");
    await page.evaluate('(async()=>{await app.workspace.whenIdle();await app.core.whenIdle();if(app.core.opening?.prepared?.promise)await app.core.opening.prepared.promise;await app.markdownAutosave.suspend()})()');
    assert.equal(await page.evaluate('(async()=>(await(await fetch(new URL("core-verification.json",document.baseURI),{cache:"no-store"})).json()).sourceFingerprint)()'), sourceModel.sourceFingerprint);
    report.installed = await page.evaluate(`(${installFoldingProbe.toString()})(${q({ id: "local-folding-proof-" + randomUUID(), seedText, source, cases })})`);
    const capture = async name => {
      await page.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
      const path = join(output, name + ".png");
      await writeFile(path, Buffer.from((await page.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false })).data, "base64"));
      report.captures.push({ name, path, sha256: sha(await readFile(path)), caption: "Synthetic local " + host + " fixture in a wholly hidden actual application: " + name }); await save();
    };
    for (const name of cases) {
      await page.evaluate(`__foldProof.begin(${q(name)})`);
      if (name === "oversized") { await page.evaluate("__foldProof.oversized()"); await capture("oversized-conservative"); }
      else {
        await page.evaluate("__foldProof.recover()");
        await page.evaluate("__foldProof.markers(true)"); await capture(name + "-recovered-gutter");
        await page.evaluate("__foldProof.markers(false,true)"); await capture(name + "-disabled-heading-list-code-retained");
      }
      report.checks.push(await page.evaluate("__foldProof.cleanupCase()")); await save();
    }
    report.result = await page.evaluate("__foldProof.finish()");
    assert.equal(report.result.status, "passed"); assert.equal(report.result.cases.length, 3);
    if (host === "native") { for (const [path, text] of seed.filter(([path]) => path.startsWith("Folding/"))) { assert.equal(sha(await readFile(join(vault, path))), sha(text)); } }
    else {
      report.opfs = await page.evaluate(`(async()=>{const out=[];for(const entry of __budgetMount.manifest.filter(entry=>entry.path.startsWith('Folding/'))){let directory=__budgetMount.handle;const parts=entry.path.split('/'),name=parts.pop();for(const part of parts)directory=await directory.getDirectoryHandle(part);const bytes=await(await(await directory.getFileHandle(name)).getFile()).arrayBuffer(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');if(bytes.byteLength!==entry.bytes||hash!==entry.sha256)throw Error('Owned OPFS note changed: '+entry.path);out.push({path:entry.path,bytes:bytes.byteLength,sha256:hash})}return out})()`);
      assert.equal(report.opfs.length, 3);
    }
    report.seedNoteBytesExact = true;
    report.externalFetches = await page.evaluate("__foldExternalFetches"); assert.deepEqual(report.externalFetches, []);
    await session.close(); report.session = session.report; report.status = "passed";
    assert.deepEqual(await coreVerificationInputs(root), sourceModel, "Source remains exact through the actual app cohort");
    await save();
    return { status: report.status, host, sourceFingerprint: report.sourceFingerprint, cases: report.checks.length, captures: report.captures.length, seedNoteBytesExact: true, strictHiddenWindows: report.session.windows.count };
  } catch (error) {
    report.status = "failed"; report.error = error.stack;
    if (session?.report.status === "running") { try { report.failureObservations = await session.page.evaluate("globalThis.__foldProof?.observations??[]"); } catch (inspectionError) { report.failureInspectionError = String(inspectionError); } }
    if (session && session.report.status === "running") { await session.abort(error); }
    if (session) { report.session = session.report; }
    await save(); throw error;
  } finally { if (server) { await server.close(); } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = key => process.argv.find(value => value.startsWith("--" + key + "="))?.slice(key.length + 3);
  assert.ok(arg("candidate") && arg("output") && arg("host"), "Use --candidate=... --output=... --host=native|opfs --root-authorized");
  process.stdout.write(q(await collectFoldingReadiness({ candidate: arg("candidate"), output: arg("output"), host: arg("host"), rootAuthorized: process.argv.includes("--root-authorized") })) + "\n");
}
