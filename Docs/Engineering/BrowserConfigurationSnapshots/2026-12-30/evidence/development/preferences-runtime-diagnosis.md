# Deletion-controls OPFS configuration-read diagnosis

This investigation is read-only with respect to production code, existing tests and prior evidence. Every new run uses the immutable **candidate-2** source fingerprint `c478732b34dd9999c263936a027524f171ae6ca473fbe823f18b2682ab6b7512`, its retained native package identity and published WASM assets. Current source has separate consumer work underway; these runs are diagnostic evidence, not final-source acceptance.

## Original failed collection

`actual-apps-2/report.json` retains seven passing native groups and seven functionally passing OPFS groups. OPFS fails its pre-shutdown console audit with three identical Host404 configuration-read errors. The read-only host was never reached. The original arrays/journals have not been cleared, allowed or overwritten.

The original OPFS journal `actual-apps-2/opfs/session/browser-performance-errors.jsonl` has two `notification` records at **09:15:06.561Z** and **09:15:06.580Z**, with the same `Browser filesystem NotFoundError` message and VaultConfiguration.read stack. The screenshot filesystem timestamps bracket these between `deletion-choices-saved.png` (**09:15:05.811Z**) and `deletion-opaque-import.png` (**09:15:07.468Z**). The separate Settings popup was not created until **09:15:09.954Z**. This failure therefore occurred during the five external raw `app.json` import vectors, and was merely detected at teardown. It was not caused by popup shutdown.

The failed journal does not itself retain request IDs or physical File operation names. The exact original request cannot be reconstructed as a directly observed ID from those strings alone. The following source and actual-host observations identify the affected `app` reader family and exclude a normally missing synthetic document as an adequate explanation.

## Readers, paths and error fanout

The import loop writes **`.obsidian/app.json`** directly through the actual OPFS FileSystemFileHandle writable. Its configuration ID is **`app`**, route `/api/configuration/app?root=...`.

- `client/configuration.ts`: `read(id)` requests that route. `startPolling` calls read and fans a failure out to the document's registered error listeners.
- `client/browser-vault.ts`: the GET/PUT configuration route calls `configurationState(root,id)`. An initial absent optional file returns `{data:{},version:null}`. Once a handle is found, the method calls `documentFrom` → `handle.getFile()` → `documentFromFile` → `File.arrayBuffer()` without reacquiring a File after a read/replace failure. The outer request maps native NotFoundError to404 and NotReadableError to409.
- The actual runtime `app` error-listener inventory, retained in `preferences-runtime-getfile-1/report.json`, has exactly three callbacks: InterfaceSettings' callback, the shared `reportError` callback used by the Files presentations, and Files Settings' `error => console.error(error)` callback. InterfaceSettings calls `recordFailure` → `reportError`; both reportError calls record a notification and console error. The Files Settings callback adds one console error. This gives **two notification records and three console errors from one poll failure**, matching the original fanout. The shared function is deduplicated by the listener Set.

Relevant source locations: `configuration.ts` watch/startPolling/read; `browser-vault.ts` optionalFile/documentFrom/documentFromFile/configurationState; `interface-settings.ts` restore/watch/recordFailure; `sidebar-explorer.ts` watchTypes; `file-explorer-view.ts` configuration watch; `file-settings.ts` open/watch; and `dom.ts` reportError. Exact-checkout graph access remains unavailable; this is source-read and actual-runtime evidence.

## Controlled actual-host results

All diagnostic programs are newly named siblings; their full executed collector source, full traces and session journals are retained. The source fingerprint is explicitly bound to C2 instead of borrowing current source identity. Hosts remain wholly hidden.

1. **`preferences-runtime-diagnostic-1`** replays the full existing controls workflow with observational configuration ID/caller and File get/read tracing. All seven groups and normal unforced shutdown pass, with zero show/focus events, empty full error audits, and no console exceptions/errors. It observes 533 operations, including56 configuration reads across `app`, `appearance`, `vault-dotnet-ribbon` and `daily-notes`. This clean replay does not erase the original failed run or prove the intermittent defect fixed.

2. **`preferences-runtime-snapshot-1`** obtains real File snapshots before an external `createWritable` commit, then reads them afterward. Both File.text and File.arrayBuffer reject **NotReadableError**. Actual isolated VaultConfiguration.read('app') held at the File-read boundary rejects **Host409** through configurationState/documentFromFile; a fresh read returns the complete new document. A same-root configuration-owner clear while held prevents acceptance of a stale cache document. A normally absent `hotkeys` configuration returns `{data:{},version:null}` cleanly. The collector initially expected the exact original NotFoundError/404 signature, so its assertion failed; full actual outcomes are retained. It is a useful counterexample, not a passing acceptance run.

3. **`preferences-runtime-commit-1`** starts eight ordinary configuration reads during each of16 actual pending writable-close windows. All128 reads and all16 complete newer document checks succeed in this schedule. Its explicit assertion that the original404 be reproduced fails. No errors are fabricated or hidden; this negative reproduction result stays retained.

4. **`preferences-runtime-replacement-1`** repeats the held File snapshot checks with an explicitly declared same-path remove/recreate instead of a writable-only rewrite. Snapshot invalidation again yields NotReadableError/Host409, and its exact404 expectation fails. This physical boundary differs from the original collector writer and is not presented as its mechanism.

5. **`preferences-runtime-getfile-1`** holds the actual configuration `getFile` after a successful current-path handle lookup, removes only the synthetic app.json, resumes that native call, observes its real **NotFoundError**, then commits the full replacement **before rethrowing that original error into the unchanged BrowserVault reader**. Actual `VaultConfiguration.read('app')` still returns the exact original **Host404** while a fresh read returns the complete newer document. Both ordinary and same-root owner-clear variants pass their declared diagnostic assertions. No stale cache is accepted after the clear. The clean one-window host has zero show/focus events, zero unexpected diagnostics, acknowledged normal unforced shutdown and full teardown audit. This binds the exact error/ID/path/read layer and a recoverable stable-current-path window; it does not prove that the original writable-only operation exposed this precise physical sequence.

Native DOM exceptions and Host failures in cases2–5 are caught only by the explicit diagnostic callers and retained in the trace/result objects. Existing application's console/error-log collectors remain active. No global allowlist, error-array clearing, fabricated DOM exception or source patch is used.

## Proposed implementation scope

The smallest appropriate read layer is **BrowserVault.configurationState**, optionally a private configuration-specific snapshot helper immediately below it. A generic documentFrom change would affect mutation preflights and unrelated adapter semantics unnecessarily.

Use a bounded fresh-handle/current-path read when a configuration that was already observed present encounters native NotFoundError or NotReadableError. Read a fresh real File, preserve exact parsed data and the bytes' version/metadata, and let the existing outer VaultConfiguration epoch, root, sequence and write-epoch checks decide whether it can be accepted. A changed owner must reject after recovery rather than adopting the new document into an old scope. Retain normal missing-on-first-lookup semantics, but never turn an error after observed presence into an empty absent document. If the current path remains absent, becomes a folder, remains unreadable or cannot be read stably within the bound, propagate an explicit failure. Do not retry/mask malformed JSON, permission denial, unsupported IDs or unrelated errors. Preserve existing mutation version/conflict witnesses.

Required focused evidence before accepting that fix: deterministic actual-OPFS getFile and File-snapshot boundary cases against final source; full current document/unknown-field/version checks; no empty-cache publication after a previously present file disappears; persistent failure and permission/JSON cases still observable; same-root reset/new root/newer write/sequence ownership; and the full ordinary controls matrix with complete clean main/auxiliary teardown. The original actual-apps-2 failed run remains a real blocker until that evidence exists.

No production/test edit has been made by this diagnosis. Source/test ownership must be coordinated with the parent before implementation.

## Commands

From Code, using `C:\Users\Ron\AppData\Local\Programs\GitNexus\node.exe`:

```text
node .runtime/settings-deletion-2026-12-30/preferences-runtime-build-probe.mjs
node .runtime/settings-deletion-2026-12-30/preferences-runtime-probe.mjs candidate-2 preferences-runtime-diagnostic-1
node .runtime/settings-deletion-2026-12-30/preferences-runtime-build-snapshot-probe.mjs
node .runtime/settings-deletion-2026-12-30/preferences-runtime-snapshot-probe.mjs candidate-2 preferences-runtime-snapshot-1
node .runtime/settings-deletion-2026-12-30/preferences-runtime-build-commit-probe.mjs
node .runtime/settings-deletion-2026-12-30/preferences-runtime-commit-probe.mjs candidate-2 preferences-runtime-commit-1
node .runtime/settings-deletion-2026-12-30/preferences-runtime-build-replacement-probe.mjs
node .runtime/settings-deletion-2026-12-30/preferences-runtime-replacement-probe.mjs candidate-2 preferences-runtime-replacement-1
node .runtime/settings-deletion-2026-12-30/preferences-runtime-build-getfile-probe.mjs
node .runtime/settings-deletion-2026-12-30/preferences-runtime-getfile-probe.mjs candidate-2 preferences-runtime-getfile-1
```

Each host command's complete output is retained as the corresponding `.log`. Exit codes were0 for the observational full workflow and exact getFile boundary, and1 for the three explicitly failed exact-signature assertions described above. Reproduction must use new output names; none of these producers or collection directories should be overwritten.
