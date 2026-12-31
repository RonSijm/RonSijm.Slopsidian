import { lstat, readFile, readdir, rm } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

export const packageRunMarker = ".slopsidian-package-work";
export const packageRunOwnership = "fresh isolated package work\n";
export const packageProcessMarker = ".slopsidian-package-process.json";
const runName = /^run-[A-Za-z0-9]{6}$/;

async function inspect(path) {
  try { return await lstat(path); } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

// Inspect every ancestor before recursively removing anything under this root.
async function checkParent(root) {
  for (let path = root; ; path = dirname(path)) {
    const entry = await inspect(path);
    if (!entry && path === root) return false;
    if (!entry?.isDirectory() || entry.isSymbolicLink()) throw new Error(`Package cleanup refuses a linked or non-directory parent: ${path}`);
    if (dirname(path) === path) return true;
  }
}

async function isOwnedRun(directory) {
  const entry = await inspect(directory), marker = join(directory, packageRunMarker);
  if (!entry?.isDirectory() || entry.isSymbolicLink()) return false;
  const ownership = await inspect(marker);
  return ownership?.isFile() && !ownership.isSymbolicLink() && await readFile(marker, "utf8") === packageRunOwnership;
}

async function completionTime(directory) {
  const output = join(directory, "out"), file = join(output, "release-manifest.json");
  const entry = await inspect(output);
  if (!entry?.isDirectory() || entry.isSymbolicLink()) return null;
  const manifestEntry = await inspect(file);
  if (!manifestEntry?.isFile() || manifestEntry.isSymbolicLink()) return null;
  let manifest;
  try { manifest = JSON.parse(await readFile(file, "utf8")); } catch (error) {
    if (error instanceof SyntaxError || error.code === "ENOENT") return null;
    throw error;
  }
  const time = typeof manifest?.completedUtc === "string" ? Date.parse(manifest.completedUtc) : NaN;
  return manifest?.product === "Slopsidian" && manifest.sourceUnchangedDuringBuild === true && Number.isFinite(time) ? time : null;
}

async function activity(directory) {
  const marker = join(directory, packageProcessMarker), entry = await inspect(marker);
  if (!entry) return "legacy";
  if (!entry.isFile() || entry.isSymbolicLink()) return "unknown";
  let owner;
  try { owner = JSON.parse(await readFile(marker, "utf8")); } catch (error) {
    if (error instanceof SyntaxError || error.code === "ENOENT") return "unknown";
    throw error;
  }
  if (!Number.isSafeInteger(owner?.pid) || owner.pid <= 0) return "unknown";
  try { process.kill(owner.pid, 0); return "active"; } catch (error) {
    // Permission errors and other uncertain process states must retain the run.
    return error.code === "ESRCH" ? "inactive" : "active";
  }
}

// Keep the newest successful build plus live builders. A failed new build never
// evicts the last good package; its abandoned work is collected on the next run.
export async function prunePackageRuns(parent, { completedWork, completedUtc } = {}) {
  const root = resolve(parent), result = { removed: [], kept: [], warnings: [] };
  const current = completedWork === undefined ? null : resolve(completedWork);
  const currentTime = typeof completedUtc === "string" ? Date.parse(completedUtc) : NaN;
  if (current !== null) {
    const difference = relative(root, current);
    if ((difference && (!runName.test(difference) || isAbsolute(difference))) || !Number.isFinite(currentTime)) {
      throw new Error("Completed package work must be the package root or a direct owned run, with a completion time.");
    }
  }
  if (!await checkParent(root)) return result;
  const runs = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!runName.test(entry.name)) continue;
    const directory = join(root, entry.name);
    try {
      if (await isOwnedRun(directory)) runs.push({ directory, completed: await completionTime(directory) });
    } catch (error) { result.warnings.push(`${directory}: ${error.message}`); }
  }
  if (current && current !== root && !runs.some(run => run.directory === current)) throw new Error(`Completed package run is not owned: ${current}`);
  const successes = runs.filter(run => run.completed !== null);
  const ordinaryTime = await completionTime(root);
  if (ordinaryTime !== null) successes.push({ directory: root, completed: ordinaryTime });
  if (current) successes.push({ directory: current, completed: currentTime });
  // Directory modification times change during builds and are not release order.
  successes.sort((a, b) => b.completed - a.completed || Number(b.directory === current) - Number(a.directory === current) || b.directory.localeCompare(a.directory));
  const latest = successes[0];
  for (const run of runs) {
    if (run.directory === latest?.directory || run.directory === current) { result.kept.push(run.directory); continue; }
    try {
      // Recheck ownership, containment and liveness immediately before removal.
      const difference = relative(root, resolve(run.directory));
      if (!runName.test(difference) || isAbsolute(difference)) throw new Error("Run escaped the package root.");
      await checkParent(root);
      if (!await isOwnedRun(run.directory)) throw new Error("Run ownership changed before cleanup.");
      const state = await activity(run.directory), completed = await completionTime(run.directory);
      if (state === "active" || state === "unknown" || (state === "legacy" && completed === null) || (completed !== null && completed > (latest?.completed ?? -Infinity))) {
        result.kept.push(run.directory);
        continue;
      }
      await rm(run.directory, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 });
      result.removed.push(run.directory);
    } catch (error) { result.kept.push(run.directory); result.warnings.push(`${run.directory}: ${error.message}`); }
  }
  return result;
}
