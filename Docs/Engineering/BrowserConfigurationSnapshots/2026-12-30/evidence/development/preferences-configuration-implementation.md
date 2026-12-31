# Browser configuration snapshot recovery implementation

Independent claimed item: **Slopsidian-6rz.5.2.4**. Parent owns registration, final builds, acceptance evidence and Beads closure. No broader adapter or Settings contract is closed by this report.

## Source

Owned production change is confined to `client/browser-vault.ts`, in `configurationState`:

- An initially absent configuration keeps its existing empty object/null version behavior.
- After a file handle has been observed, only native DOM `NotFoundError` and `NotReadableError` from the configuration document read permit one fresh current-path handle acquisition and one fresh document read.
- If that fresh lookup finds no file, the original explicit error is thrown; it cannot publish an absent/default configuration. The second read has no retry loop.
- Parse/shape checks run on the chosen complete document after the read boundary. Permission/cancellation/generic/unsupported-ID errors keep their existing behavior. A malformed fresh replacement is still a parse error.
- The returned handle and metadata come from the same fresh document. Existing PUT version/conflict handling and the outer VaultConfiguration root/epoch/read-sequence/write-epoch acceptance checks remain active.

The generic documentFrom helper and mutation preflight policy were not changed. The one-retry boundary is a configuration-specific recovery, not an assertion of physical identity or atomicity from FSA locator handles.

## Focused regression evidence

New owned file: `tests/browser-configuration-snapshot.test.mjs`, **28 tests**. It uses actual BrowserVault requests and VaultConfiguration with declared deterministic FSA and transport ports. It covers both native error names at getFile and arrayBuffer, exact complete JSON/byte version/opaque data, absent and persistently missing files, finite persistent failure, real error classes versus similarly named ordinary errors, permissions/cancellation, malformed/non-object JSON and malformed replacements, wrong-kind entries, unsupported IDs, lifecycle retirement, older read/acknowledgement ordering, stale PUT baselines and polling without incidental writes.

The adapter/config-directory retirement cases explicitly model the existing lifecycle clear; they do not claim that assigning an arbitrary raw object property directly triggers a scope reset.

Commands from Code, using `C:\Users\Ron\AppData\Local\Programs\GitNexus\node.exe`:

```text
node --test tests/browser-configuration-snapshot.test.mjs
node --test tests/browser-configuration-snapshot.test.mjs tests/browser-vault.test.mjs tests/browser-folder-operations.test.mjs tests/configuration-lifecycle.test.mjs tests/file-settings.test.mjs tests/core-settings-refresh.test.mjs
node node_modules/typescript/bin/tsc --noEmit
git diff --check -- client/browser-vault.ts
```

- `preferences-configuration-before.log`: original reader, **11 pass / 17 fail / 28 total**, no cancelled/skipped/todo. These are actual recovery/guard assertions against the former reader, not fabricated failures.
- `preferences-configuration-after.log`: first fixed-source run, 27 pass and one test-port assertion failure because TextDecoder stripped a BOM from an exact-byte comparison. The assertion was strengthened to compare Buffer bytes; this failed run remains retained.
- `preferences-configuration-after-2.log`: **28 pass**, zero fail/cancelled/skipped/todo.
- `preferences-configuration-focused-1.log`: **161 pass**, zero fail/cancelled/skipped/todo across the six listed suites.
- `preferences-configuration-typecheck-1.log`: exit0 and empty output. Scoped git diff --check also exits0 with empty output.

No existing test file was changed for this independent fix. Parent registers the new test in its default list. Shared worktree consumers continue independently; these focused results are not a frozen full-build claim.

## Actual OPFS witness

New owned producers: `preferences-configuration-runtime.mjs` and `preferences-configuration-probes.mjs`. They bind the selected candidate's source and actual published-web core identity. Final mode also verifies current normalized core inputs before and after the host run. The same requirements execute in explicit immutable-before mode.

```text
node .runtime/settings-deletion-2026-12-30/preferences-configuration-runtime.mjs candidate-2 preferences-configuration-runtime-before-2 --before
node .runtime/settings-deletion-2026-12-30/preferences-configuration-runtime.mjs <final-candidate> <unused-preferences-configuration-runtime-output>
```

The runtime cases use actual Chromium OPFS, real writable commits/removals/native errors, and the bundled configuration constructor. Isolated configuration contexts allow explicit owner resets while preserving the mounted application. Native failures are caught only by declared probe callers and retained in result objects; application error listeners, console arrays and full journals stay active.

`preferences-configuration-runtime-before-2` binds original C2 fingerprint `c478732b34dd9999c263936a027524f171ae6ca473fbe823f18b2682ab6b7512`. It completes all **8 cases**: initial missing and persistent disappearance pass, while **6 final requirements fail** on the original reader: stale-File and getFile recovery, both owner-reset results after recovery, malformed replacement reaching the proper parse layer, and the one-retry budget under persistent snapshot invalidation. All **31 untouched seed files** retain exact hashes; temporary types.json is removed. Despite the expected failing product assertions, the owned host shuts down normally and unforced with browser acknowledgement, zero show/focus events, empty console/exception/dialog arrays and a complete clean final error audit. Exit1 records the failed requirements.

`preferences-configuration-runtime-before-1` is excluded: the new collector initially omitted the required absolute native fixture argument, causing the smoke shell's Path must be absolute startup error. The original host log and failed attempt remain retained; the helper terminated its owned failed host. Before-2 corrects the argument using its own synthetic physical fixture. Neither attempt overwrites prior evidence.

**Final-candidate execution passed on integrated candidate3**, source `319b908fc3744abc38ef8dbed6964bbb5656ee9e7ae67dbb6f510099ebefe7ad`. All8 cases pass in `preferences-configuration-runtime-current-1`, with complete clean normal hidden teardown. The separate read-only `preferences-configuration-runtime-verify.mjs` pass verifies source identity, identical before/current probe and assertion sources, complete recovered documents/versions, error/owner/cache dispositions,31 untouched OPFS seed hashes per host, physical fixture bytes and both full final empty audits. Its result is `preferences-configuration-current-verification.json`; details and limitations are in `preferences-configuration-final-report.md`.

No source freeze, native/WASM build, staging/commit, signing/security change, credential operation, foreground window or Beads closure was performed by this worker. Parent retains full integrated gates and sealed acceptance.
