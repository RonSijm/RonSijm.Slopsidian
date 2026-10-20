/** Renderer-owned fixture cleanup. The function is self-contained for CDP serialization. */
export function captureFixturePreferences(app, { scope, createdFolders = [] } = {}) {
  const w = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter;
  const sidebar = app.sidebars, options = w.viewOptions;
  if (!scope || !root || app.changingVault || w.isChangingFiles || w.isChangingLayout || app.core.busy || !sidebar || !(options instanceof Map)) throw Error("Preference capture requires an idle owned workspace");
  const validPath = path => typeof path === "string" && path.length > 0 && path.length <= 4096 && !/[\\\0]/.test(path) && path.split("/").every(part => part && part !== "." && part !== "..");
  if (!Array.isArray(createdFolders) || !createdFolders.every(validPath) || new Set(createdFolders).size !== createdFolders.length) throw Error("Declare distinct absent fixture folders");
  const declared = new Set(createdFolders), created = new Set();
  for (const path of declared) if (vault.getAbstractFileByPath(path)) throw Error("A fixture folder already exists: " + path);
  const clone = value => structuredClone(value);
  const encoded = (value, seen = new Set()) => {
    if (value === undefined) return ["undefined"];
    if (value === null) return ["null"];
    if (typeof value === "string" || typeof value === "boolean") return [typeof value, value];
    if (typeof value === "number" && Number.isFinite(value)) return ["number", value];
    if (!value || typeof value !== "object" || seen.has(value) || !Array.isArray(value) && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw Error("Preference values require finite acyclic data");
    seen.add(value);
    const result = Array.isArray(value) ? ["array", value.map(item => encoded(item, seen))] : ["object", Object.keys(value).sort().map(key => [key, encoded(value[key], seen)])];
    seen.delete(value); return result;
  };
  const same = (left, right) => JSON.stringify(encoded(left)) === JSON.stringify(encoded(right));
  const entry = id => ({ id, present: options.has(id), value: clone(options.get(id)) });
  const before = [entry("file-explorer-sidebar"), entry("sidebars")], preferred = clone(sidebar.preferred);
  const explorer = before[0], sidebars = before[1];
  const normalizeExplorer = (value, removeCreated) => {
    if (value !== undefined && (!value || typeof value !== "object" || Array.isArray(value))) throw Error("Invalid Files preference owner");
    const raw = value ?? {}, folds = raw.collapsedFolders === undefined ? [] : raw.collapsedFolders;
    if (!Array.isArray(folds) || folds.length > 4096 || !folds.every(validPath)) throw Error("Invalid Files folder preferences");
    const sorts = ["alphabetical", "alphabeticalReverse", "byModifiedTime", "byModifiedTimeReverse", "byCreatedTime", "byCreatedTimeReverse"];
    if (raw.sortOrder !== undefined && !sorts.includes(raw.sortOrder)) throw Error("Invalid Files sort preference");
    for (const key of ["autoReveal", "showSearch"]) if (raw[key] !== undefined && typeof raw[key] !== "boolean") throw Error("Invalid Files toggle preference");
    if (raw.searchQuery !== undefined && (typeof raw.searchQuery !== "string" || raw.searchQuery.length > 1024)) throw Error("Invalid Files search preference");
    // SidebarExplorer.storeFolds emits a set in current DOM order. Only the
    // successfully created absent folders may enter/leave that known set.
    return { ...raw, sortOrder: raw.sortOrder === undefined ? "alphabetical" : raw.sortOrder, autoReveal: raw.autoReveal === undefined ? false : raw.autoReveal,
      showSearch: raw.showSearch === undefined ? false : raw.showSearch, searchQuery: raw.searchQuery === undefined ? "" : raw.searchQuery,
      collapsedFolders: [...new Set(folds.filter(path => !removeCreated || !created.has(path)))].sort() };
  };
  normalizeExplorer(explorer.value, false); encoded(preferred); before.forEach(item => encoded(item.value));
  for (const path of declared) if (explorer.value?.collapsedFolders?.includes(path)) throw Error("Fixture folder collides with a retained fold preference: " + path);
  let disposed = false, restored = false;
  const current = () => !disposed && app.workspace === w && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
    && w.viewOptions === options && app.sidebars === sidebar && !app.changingVault && !w.isChangingFiles && !w.isChangingLayout && !app.core.busy;
  const requireCurrent = () => { if (!current()) throw Error("The captured fixture preference owner changed"); };
  const validate = () => {
    requireCurrent();
    if (options.has(sidebars.id) !== sidebars.present || !same(options.get(sidebars.id), sidebars.value) || !same(sidebar.preferred, preferred)) throw Error("Unrelated Sidebar preferences changed");
    if (!same(normalizeExplorer(explorer.value, false), normalizeExplorer(options.get(explorer.id), true))) throw Error("Unrelated Files preferences changed");
    return { status: "passed", scope, before: clone(before), current: [entry(explorer.id), entry(sidebars.id)], createdFolders: [...created], sidebarPreferredExact: true };
  };
  return {
    created(paths) {
      requireCurrent();
      if (restored || !Array.isArray(paths) || !paths.length || paths.some(path => !declared.has(path) || created.has(path)) || new Set(paths).size !== paths.length) throw Error("Only successful declared folder creations may be recorded once");
      for (const path of paths) created.add(path);
    },
    validate,
    project(layout) {
      const proof = validate(), projected = clone(layout);
      if (!projected.views || typeof projected.views !== "object" || Array.isArray(projected.views)) throw Error("A complete workspace layout is required");
      if (explorer.present) projected.views[explorer.id] = clone(explorer.value); else delete projected.views[explorer.id];
      return { layout: projected, proof };
    },
    restore() {
      if (restored) throw Error("Fixture preferences were already restored");
      const proof = validate();
      if (explorer.present) options.set(explorer.id, clone(explorer.value)); else options.delete(explorer.id);
      restored = true; w.layoutChanged();
      if (!current() || before.some(item => options.has(item.id) !== item.present || !same(options.get(item.id), item.value)) || !same(sidebar.preferred, preferred)) throw Error("Fixture preference restoration lost its owner");
      return { ...proof, restored: true, after: [entry(explorer.id), entry(sidebars.id)] };
    },
    diagnostics() { return { scope, current: current(), restored, disposed, before: clone(before), currentEntries: [entry(explorer.id), entry(sidebars.id)], preferred: clone(preferred), currentPreferred: clone(sidebar.preferred), createdFolders: [...created] }; },
    dispose() { disposed = true; },
  };
}
