/**
 * Renderer-safe fixture lease. Serialize this factory itself into the renderer;
 * it has no module/global application dependencies and never substitutes an
 * application mutation. Unexpected calls still reach the original producer.
 */
export function captureFixtureRecents(app, { scope, createdPaths = [] } = {}) {
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const fingerprint = value => {
    const seen = new Set(); let count = 0;
    const visit = (item, depth) => {
      if (++count > 100000 || depth > 64) throw Error("The recent-file wrapper exceeds the bounded snapshot");
      if (item === null || typeof item !== "object") {
        if (["function", "symbol"].includes(typeof item)) throw Error("The recent-file wrapper contains an unsupported value");
        return [typeof item, typeof item === "number" && Object.is(item, -0) ? "-0" : String(item)];
      }
      if (seen.has(item)) throw Error("The recent-file wrapper is cyclic"); seen.add(item);
      const result = [Array.isArray(item) ? "array" : "object", Reflect.ownKeys(item).map(key => {
        const descriptor = Object.getOwnPropertyDescriptor(item, key);
        if (typeof key !== "string" || !Object.hasOwn(descriptor, "value")) throw Error("The recent-file wrapper contains a symbol or accessor");
        return [key, descriptor.enumerable, descriptor.configurable, descriptor.writable, visit(descriptor.value, depth + 1)];
      })]; seen.delete(item); return result;
    };
    return JSON.stringify(visit(value, 0));
  };
  const pathIsValid = path => typeof path === "string" && path.length > 0 && path.length <= 4096 && !/[\\\0]/.test(path)
    && path.split("/").every(part => part && part !== "." && part !== "..");
  if (typeof scope !== "string" || !scope || !Array.isArray(createdPaths) || createdPaths.length > 512
    || !createdPaths.every(pathIsValid) || new Set(createdPaths).size !== createdPaths.length) throw Error("Invalid recent-file fixture declaration");
  const workspace = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter;
  const globalApp = globalThis.app, model = workspace.recentFiles, prototype = Object.getPrototypeOf(model), Constructor = model.constructor;
  const methods = Object.fromEntries(["load", "collect", "serialize", "rename"].map(name => [name, model[name]]));
  if (Object.values(methods).some(method => typeof method !== "function") || typeof Constructor !== "function") throw Error("The actual RecentFiles owner is unavailable");
  const before = methods.serialize.call(model), mirror = new Constructor(); methods.load.call(mirror, before);
  const opaque = workspace.recentFilesState, opaqueBefore = fingerprint(opaque), opaqueSnapshot = structuredClone(opaque), recentRoot = workspace.recentFilesRoot;
  const originalLeaves = new Set(workspace.leaves()), commands = app.plugins?.modules?.["@codemirror/commands"];
  const failures = [], effects = [], created = new Map(), targets = new Map(), imports = new Map();
  let disposed = false, restored = false, departure = null, departureUsed = false, rename = null;
  const declared = new Set(createdPaths);
  for (const path of declared) if (vault.getAbstractFileByPath(path)) throw Error("A declared recent-file fixture already exists: " + path);
  const ownDescriptor = Object.getOwnPropertyDescriptor(workspace, "addRecentFile"), originalAdd = workspace.addRecentFile;
  const renameDescriptor = Object.getOwnPropertyDescriptor(model, "rename");
  const sameDescriptor = (left, right) => Boolean(left) === Boolean(right) && (!left || ["value", "get", "set", "writable", "enumerable", "configurable"].every(key => left[key] === right[key]));
  const inherited = (owner, key) => {
    for (let parent = Object.getPrototypeOf(owner); parent; parent = Object.getPrototypeOf(parent)) {
      const descriptor = Object.getOwnPropertyDescriptor(parent, key); if (descriptor) return { owner: parent, descriptor };
    }
    return null;
  };
  const sameInherited = (left, right) => left?.owner === right?.owner && sameDescriptor(left?.descriptor, right?.descriptor);
  const workspacePrototype = Object.getPrototypeOf(workspace), inheritedAdd = inherited(workspace, "addRecentFile"), inheritedRename = inherited(model, "rename");
  const addLease = { configurable: true, writable: true, enumerable: ownDescriptor?.enumerable ?? false, value: observeAdd };
  const renameLease = { configurable: true, writable: true, enumerable: renameDescriptor?.enumerable ?? false, value: observeRename };
  if (typeof originalAdd !== "function" || ownDescriptor && !ownDescriptor.configurable || renameDescriptor && !renameDescriptor.configurable
    || !ownDescriptor && !Object.isExtensible(workspace) || !renameDescriptor && !Object.isExtensible(model)) throw Error("Recent-file observation cannot be restored exactly");

  function snapshot(view) {
    if (!view) return null;
    const leaf = workspace.leaves().find(candidate => candidate.view === view), file = view.file;
    if (!leaf || !file || vault.getFileByPath(file.path) !== file) return null;
    const editor = view.editor, cm = editor?.cm, session = view.session;
    return { leaf, view, file, path: file.path, parent: leaf.parent, root: leaf.getRoot(), document: view.containerEl.ownerDocument,
      editor, cm, session, saved: session?.document, doc: cm?.state.doc, selection: cm?.state.selection,
      text: editor?.getValue(), undo: cm && commands?.undoDepth(cm.state), redo: cm && commands?.redoDepth(cm.state), mode: view.getMode?.() };
  }
  const origin = snapshot(workspace.getActiveFileView()), lastNotified = workspace.lastNotifiedFile;
  if (origin && (workspace.getActiveFile() !== origin.file || lastNotified !== origin.file)) throw Error("The original recent-file departure is not settled");
  function sourceCurrent(owner, exact = true) {
    return owner && workspace.getLeafById(owner.leaf.id) === owner.leaf && owner.leaf.view === owner.view && owner.leaf.parent === owner.parent
      && owner.leaf.getRoot() === owner.root && owner.view.containerEl.ownerDocument === owner.document && owner.view.containerEl.isConnected
      && owner.view.file === owner.file && owner.file.path === owner.path && vault.getFileByPath(owner.path) === owner.file
      && owner.view.editor === owner.editor && owner.editor?.cm === owner.cm && owner.view.session === owner.session
      && owner.view.getMode?.() === owner.mode && (!exact || owner.view.session?.document === owner.saved
        && owner.cm?.state.doc === owner.doc && (!owner.cm || owner.cm.state.selection.eq(owner.selection)
          && owner.editor.getValue() === owner.text && commands?.undoDepth(owner.cm.state) === owner.undo && commands?.redoDepth(owner.cm.state) === owner.redo));
  }
  function ownersCurrent() {
    if (app.workspace !== workspace || app.vault !== vault || globalApp !== undefined && globalThis.app !== globalApp
      || vault.rootPath !== root || vault.getRoot() !== vaultRoot || vault.adapter !== adapter || app.changingVault
      || workspace.recentFiles !== model || workspace.recentFilesRoot !== recentRoot || recentRoot !== root
      || workspace.recentFilesState !== opaque || fingerprint(workspace.recentFilesState) !== opaqueBefore
      || Object.getPrototypeOf(model) !== prototype || model.constructor !== Constructor || model.load !== methods.load
      || model.collect !== methods.collect || model.serialize !== methods.serialize
      || Object.getPrototypeOf(workspace) !== workspacePrototype || !sameInherited(inherited(workspace, "addRecentFile"), inheritedAdd)
      || !sameInherited(inherited(model, "rename"), inheritedRename)
      || !sameDescriptor(Object.getOwnPropertyDescriptor(workspace, "addRecentFile"), addLease)
      || !sameDescriptor(Object.getOwnPropertyDescriptor(model, "rename"), renameLease)) {
      throw Error("The original recent-file model, root, wrapper or observer owner changed");
    }
    if (origin && !sourceCurrent(origin)) throw Error("The original recent-file source/session/document owner changed");
  }
  function reject(error) { failures.push(String(error?.message ?? error)); }
  function read(owner) {
    try { return methods.serialize.call(owner); }
    catch (error) { return { snapshotError: String(error?.message ?? error) }; }
  }
  function assertChain() {
    ownersCurrent();
    if (!same(methods.serialize.call(model), methods.serialize.call(mirror))) throw Error("Unrelated recent-file paths or ordering changed");
  }
  function liveFile(file, path = file?.path) { return file && file.vault === vault && file.path === path && vault.getFileByPath(path) === file; }
  function admitted(file) {
    if (!liveFile(file)) throw Error("A recent-file effect has a retired file identity");
    const entry = created.get(file.path) ?? imports.get(file.path);
    if (entry) {
      if (entry.current && !entry.current() || entry.owner && !sourceCurrent(entry.owner, false)) throw Error("The provisional import source owner changed");
      if (entry.file && entry.file !== file) throw Error("A created recent-file identity changed");
      entry.file = file; return entry.kind;
    }
    const target = targets.get(file);
    if (target && target.path === file.path) return "owned-target";
    if (origin && file === origin.file && departure && !departureUsed && sourceCurrent(origin)
      && workspace.activeLeaf === departure.leaf && workspace.getLeafById(departure.leaf.id) === departure.leaf
      && departure.leaf.view.file === departure.file && liveFile(departure.file, departure.path)
      && workspace.getActiveFile() === departure.file && workspace.lastNotifiedFile === departure.file) {
      departureUsed = true; departure.observed = true; return "original-departure";
    }
    throw Error("An unowned recent-file producer ran: " + file.path);
  }
  function observeAdd(...args) {
    if (disposed) return Reflect.apply(originalAdd, this, args);
    const record = { effect: "collect", path: args[0]?.path ?? null, before: read(model), admitted: false };
    let valid = false;
    try {
      assertChain(); if (this !== workspace || args.length !== 1) throw Error("Unexpected recent-file producer receiver/arguments");
      record.kind = admitted(args[0]); valid = true;
    } catch (error) { record.error = String(error?.message ?? error); reject(error); }
    let result;
    try { result = Reflect.apply(originalAdd, this, args); }
    catch (error) { record.producerError = String(error?.message ?? error); reject(error); throw error; }
    finally {
      record.after = read(model);
      if (valid && !record.producerError) {
        try {
          methods.collect.call(mirror, record.path); record.expected = read(mirror);
          record.admitted = same(record.after, record.expected);
          if (!record.admitted) reject("The actual recent-file collect differed from the original model replay");
        } catch (error) { record.replayError = String(error?.message ?? error); reject(error); }
      }
      effects.push(record);
    }
    return result;
  }
  function observeRename(...args) {
    if (disposed) return Reflect.apply(methods.rename, this, args);
    const record = { effect: "rename", from: args[0], path: args[1], before: read(model), admitted: false };
    let valid = false;
    try {
      assertChain();
      if (this !== model || args.length !== 2 || !rename || rename.from !== args[0] || rename.to !== args[1]
        || !liveFile(rename.file, rename.to) || rename.observed) throw Error("An unowned recent-file rename ran");
      rename.observed = true; valid = true;
    } catch (error) { record.error = String(error?.message ?? error); reject(error); }
    let result;
    try { result = Reflect.apply(methods.rename, this, args); }
    catch (error) { record.producerError = String(error?.message ?? error); reject(error); throw error; }
    finally {
      record.after = read(model);
      if (valid && !record.producerError) {
        try {
          const expectedResult = methods.rename.call(mirror, ...args); record.expected = read(mirror);
          record.admitted = result === expectedResult && same(record.after, record.expected);
          if (!record.admitted) reject("The actual recent-file rename differed from the original model replay");
        } catch (error) { record.replayError = String(error?.message ?? error); reject(error); }
      }
      effects.push(record);
    }
    return result;
  }
  Object.defineProperty(workspace, "addRecentFile", addLease);
  Object.defineProperty(model, "rename", renameLease);
  function open() { if (disposed || restored) throw Error("The recent-file fixture lease is retired"); assertChain(); if (failures.length) throw Error(failures.join("; ")); }
  function diagnostics() {
    const retained = value => { try { return structuredClone(value); } catch (error) { return { snapshotError: String(error) }; } };
    return { scope, before: [...before], current: read(model), actualOwnerPaths: read(workspace.recentFiles), expected: read(mirror), effects: structuredClone(effects), failures: [...failures],
      opaqueBefore: retained(opaqueSnapshot), opaqueCurrent: retained(workspace.recentFilesState), owners: { workspace: app.workspace === workspace, vault: app.vault === vault,
        root: vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter, model: workspace.recentFiles === model,
        wrapper: workspace.recentFilesState === opaque, producer: disposed ? sameDescriptor(Object.getOwnPropertyDescriptor(workspace, "addRecentFile"), ownDescriptor)
          && workspace.addRecentFile === originalAdd : sameDescriptor(Object.getOwnPropertyDescriptor(workspace, "addRecentFile"), addLease),
        rename: disposed ? sameDescriptor(Object.getOwnPropertyDescriptor(model, "rename"), renameDescriptor)
          && model.rename === methods.rename : sameDescriptor(Object.getOwnPropertyDescriptor(model, "rename"), renameLease) },
      departure: { original: origin?.path ?? null, originalLastNotified: lastNotified?.path ?? null, observed: departureUsed, target: departure?.path ?? null },
      created: [...created].map(([path, entry]) => ({ path, observed: Boolean(entry.file) })),
      imports: [...imports].map(([path, entry]) => ({ path, observed: Boolean(entry.file), confirmed: entry.confirmed })), restored, disposed };
  }
  function dispose() {
    if (disposed) return; disposed = true;
    const problems = [];
    if (sameDescriptor(Object.getOwnPropertyDescriptor(workspace, "addRecentFile"), addLease)) { if (ownDescriptor) Object.defineProperty(workspace, "addRecentFile", ownDescriptor); else delete workspace.addRecentFile; }
    else problems.push("A newer recent-file producer observer was preserved");
    if (sameDescriptor(Object.getOwnPropertyDescriptor(model, "rename"), renameLease)) { if (renameDescriptor) Object.defineProperty(model, "rename", renameDescriptor); else delete model.rename; }
    else problems.push("A newer recent-file rename observer was preserved");
    for (const issue of problems) reject(issue);
    if (problems.length) throw Error(problems.join("; "));
  }
  return {
    created(paths) {
      open();
      if (!Array.isArray(paths) || new Set(paths).size !== paths.length || !paths.every(path => declared.has(path) && !created.has(path) && !vault.getAbstractFileByPath(path))) throw Error("Only acknowledged exclusive absent-path writes may be enrolled");
      for (const path of paths) created.set(path, { kind: "exclusive-create", file: null });
    },
    confirmCreated(path, file) {
      open(); const entry = created.get(path);
      if (!entry || !liveFile(file, path) || entry.file && entry.file !== file) throw Error("An acknowledged exclusive create needs its exact registered file identity");
      entry.file = file;
    },
    departTo(leaf, file) {
      open();
      if (departure || originalLeaves.has(leaf) || workspace.getLeafById(leaf.id) !== leaf || !liveFile(file)
        || !leaf.parent || leaf.getRoot() !== workspace.rootSplit || origin && !sourceCurrent(origin)) throw Error("The departure target is not an exact owned new tab");
      targets.set(file, { path: file.path }); departure = { leaf, file, path: file.path, observed: false };
    },
    endDeparture() {
      open(); if (!departure || workspace.activeLeaf !== departure.leaf || departure.leaf.view.file !== departure.file
        || workspace.getActiveFile() !== departure.file || workspace.lastNotifiedFile !== departure.file
        || origin && origin.file !== departure.file && !departure.observed) throw Error("The owned original-note departure was not observed");
      departure = null;
    },
    expectRename(file, from, to) {
      open();
      if (rename || !pathIsValid(from) || !pathIsValid(to) || !liveFile(file, from) || vault.getAbstractFileByPath(to)
        || ![...created.values(), ...imports.values()].some(entry => entry.file === file) && !targets.has(file)) throw Error("The requested rename has no owned fixture identity");
      rename = { file, from, to, observed: false };
    },
    endRename() {
      open(); if (!rename || !rename.observed || !liveFile(rename.file, rename.to)) throw Error("The requested recent-file rename was not acknowledged");
      for (const map of [created, imports]) if (map.has(rename.from)) { const entry = map.get(rename.from); map.delete(rename.from); map.set(rename.to, entry); }
      if (targets.has(rename.file)) targets.set(rename.file, { path: rename.to }); rename = null;
    },
    provisionImport(path, view, base64, current) {
      open(); const owner = snapshot(view);
      if (!pathIsValid(path) || !declared.has(path) || vault.getAbstractFileByPath(path) || created.has(path) || imports.has(path) || !owner || originalLeaves.has(owner.leaf)
        || typeof current !== "function" || !current() || !sourceCurrent(owner, false) || typeof base64 !== "string"
        || base64.length > 32 * 1024 * 1024 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64) || !base64) throw Error("An image-create lease needs an absent path, exact owned source and bounded bytes");
      const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      imports.set(path, { kind: "provisional-import", file: null, confirmed: false, owner, current, attachments: app.attachments, previous: app.attachments.last, bytes });
    },
    async confirmImport(path) {
      open(); const entry = imports.get(path), result = app.attachments?.last, receipt = result?.confirmed?.find(item => item.path === path);
      if (!entry || !entry.file || entry.confirmed || app.attachments !== entry.attachments || result === entry.previous || result?.root !== root
        || result.note !== entry.owner.path || result.inserted !== true || result.error !== "" || !receipt || !entry.current() || !sourceCurrent(entry.owner, false)
        || !liveFile(entry.file, path)) throw Error("The provisional image-create has no exact accepted import receipt");
      const bytes = new Uint8Array(await vault.readBinary(entry.file)); open();
      if (app.attachments !== entry.attachments || app.attachments.last !== result || !result.confirmed.includes(receipt) || !entry.current()
        || !sourceCurrent(entry.owner, false) || !liveFile(entry.file, path) || bytes.length !== entry.bytes.length || bytes.some((value, index) => value !== entry.bytes[index])) throw Error("The imported bytes or receipt/source owner changed");
      entry.confirmed = true;
    },
    restore() {
      open();
      if (departure || rename || [...imports.values()].some(entry => !entry.confirmed)) throw Error("An unfinished recent-file effect cannot be restored");
      if ([...created, ...imports].some(([path, entry]) => !liveFile(entry.file, path))
        || [...targets].some(([file, entry]) => !liveFile(file, entry.path))) throw Error("An owned recent-file fixture was replaced, removed or never acknowledged");
      const result = diagnostics(); dispose(); methods.load.call(model, before); restored = true;
      if (!same(methods.serialize.call(model), before) || workspace.recentFiles !== model || workspace.recentFilesState !== opaque
        || fingerprint(opaque) !== opaqueBefore || workspace.recentFilesRoot !== recentRoot) throw Error("The original recent-file restoration failed");
      return { ...result, restored: true, disposed: true, after: methods.serialize.call(model), descriptorRestored: workspace.addRecentFile === originalAdd && model.rename === methods.rename };
    },
    dispose, diagnostics,
  };
}
