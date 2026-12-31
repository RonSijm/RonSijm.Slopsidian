# Shared H UI hook

Import `inputs`, `requirements`, and `runCases` from `ui-cases.mjs`. Importing the module starts no app and writes no files. The inputs are ten synthetic files below `H Note workflows`; tags and generated prefixes are namespaced too. Merge `requirements.corePlugins`, `requirements.coreSettings` and `requirements.appSettings` into the one provider seed. The module supplies no `.obsidian/app.json` or `core-plugins.json` input. It requires `markdownAutosave:false`; flag a conflicting shared requirement before launch.

```js
const pending = await runCases({
  provider, // native | opfs | cached-readonly
  page, session, output, source, capture, openPopout,
});
// Store only the scalar summary; keep this callback in Node, not JSON.
mergeExpectedFiles(pending.expectedFiles);
mergeExpectedConfigFields(pending.expectedConfigFields);
// Run the other lanes, then perform ONE Root-owned shared restart per provider.
const complete = await pending.afterRestart({
  page: freshPage, session: freshSession, capture: freshCapture,
  witness: optionalRootRestartWitness,
});
```

`source.sourceFingerprint` must identify the final integrated runtime. `page` uses the existing CDP `evaluate/send/wait/click/press` API and its unchanged budgets. `capture(id,caption,page?)` saves the actual target image; for a popout the module uses its bound `capture` helper. Root owns all actor launch, native/Web/cache preparation, API/error/window monitoring, journals, normal unforced 10-second close, PID/target cleanup, packages and screenshots' durable publication. This module never launches, attaches, quits or restarts an app.

`openPopout({path,label})` must return `{page,leafId,close,capture,appExpression?}` from the existing hidden popup helper. It opens the real Markdown file and registers/audits the exact target. The module accesses `globalThis.app` only when genuinely supplied, otherwise the real `window.opener.app`; it injects no fake App global. `close()` must close/restore that exact leaf/target, preserve the normal host lifetime, finish its journal/audit and propagate a failure. The module retains a popup failure snapshot/image before calling this cleanup.

Writable native/OPFS each finish nine cases before shared restart and ten afterward, with eleven principal captures. They exercise existing/missing/today Daily paths and prev/next, raw date/time formats with backward-head insertion, real main picker keyboard and popout picker pointer selection, source/property/Undo/Redo invariants, one held-read stale refusal, multiple/backward and empty Unique links, default-parent occupied-prefix creation, and one unmodified Random sample from the full shared Markdown inventory.

Cached read-only finishes two cases before restart and three afterward, with two captures: cached existing Daily navigation, actual eligible Random opening and registered Unique/Templates refusal, then persisted files/settings. The hook asserts the actual vault's read-only value; Root must supply the genuine cache-only fixture and independently verify unchanged blobs/records and zero API/raw writes. It never sets a read-only flag.

`expectedFiles` contains known seeded text plus deliberately computed Daily/Unique output text, not an oracle made by rereading the results. It excludes other lanes' files. The Unique default-parent case temporarily writes only the existing `newFileLocation`/`newFileFolderPath` and `zk-prefixer.folder/format/template` fields through versioned APIs, then restores the imported values and checks all unknown module fields. `expectedConfigFields` declares these expected restored semantics for Root's shared configuration verification; JSON formatting is owned by the existing writer. The pre-existing collision is deliberately created before the registered Unique command; it is not a concurrent Host409 runtime claim.

The after-restart callback does not close an actor. It verifies exact known files, restored settings/unknown fields and global preferences, plus replacement of a nonpersistent renderer sentinel. Root's independent session/PID/normal-close proof establishes the actual host restart. The callback then opens a fresh owned note, captures it, clears its renderer namespace and returns the final scalar result. Count this lane as passed only after that callback succeeds.

Commands are real registered `app.commands.execute` calls. Source selection/Undo setup uses installed actual CM APIs and is labelled accordingly. Input uses the original center-checked CDP click, `Input.insertText`, and key events; no OS keyboard, picker or clipboard is used. Trusted events are retained before assertions. The controlled stale fixture wraps one exact selected template read only after the picker is ready, claims it synchronously after that picker closes, then changes the selection and releases it once. It restores only its own wrapper. Failure cleanup cancels its own held fixture before it could publish a write. No extra product authority predicates, application-clock changes, input replay or extended deadlines are added.

The stale refusal's caught command message is in raw evidence; the source screenshot shows preservation, not an invented error UI. Selection-only history bookkeeping may differ in that deliberate stale case; source, document owner and Undo depth are asserted. Selected retained Obsidian1.15.1 semantics are distinguished from current synthetic Slopsidian runtime and controlled fixture instrumentation. No original-app/private/platform equivalence is claimed. No actual run or image is claimed by static readiness checks.
