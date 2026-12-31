# Adapter text, file kinds and observed filesystem witnesses: 2026-12-29

This checkpoint completes the bounded I/O hardening and contract-matrix work in **Slopsidian-6rz.5.2.3**. Original parents Slopsidian-6rz.5.2 and Slopsidian-6rz.5 remain in progress. Native/browser adapter I/O is more consistent; complete upstream semantic parity, selected-root mutation behavior and broader durability are not certified here.

Source: `2267122fc87ab15f0652cea88bda6037f0f30a052ab8a929269d39d2de2cb9d2`, 1286 LF-normalized inputs. [Manifest](source.json), [11 build/check stages](results.json), [SDK inventory](sdk-contract.json), [scope/preservation audit](scope.json).

## Delivered behavior

- Loaded, unloaded and hidden writable adapter text paths share the checked text transport. `read`, `write`, `append` and `process` retain the selected owner, path queue and existing loaded TFile guards while verifying stored byte versions and host witnesses. Loaded binary paths now use the checked binary transport too. Existing read-only repository reads and typed write refusals retain their provider behavior.
- Explicit text writes inspect the previous byte version and witness without decoding the previous contents. A caller can intentionally replace an invalidly encoded visible file with valid UTF-8. `read` and `process` reject invalid UTF-8; a processing callback never receives replacement-decoded text. Native adapter invalid-UTF8 reads produce an expected 422 error rather than an unexpected server failure.
- Visible text retains its existing behavior above the 16 MiB binary/path ceiling. Both actual hosts created, read, processed and appended a 17 MiB visible text file, independently verified its exact stored bytes, then reduced it to a smaller file. Runtime, memory, string and HTTP request limits still apply; this is not unlimited-size acceptance. Hidden text remains limited to 16 MiB including BOM; binary and resource transports retain their 16 MiB limit.
- The matrix covers Markdown, TXT, JSON, CSV, SVG, Canvas, BIN and extensionless files as API byte/text containers. It exercises loaded/unloaded files, UTF-8, BOM/CRLF, NUL and embedded BOM characters, explicit leading BOM and arbitrary binary bytes. It refuses BOM-marked UTF-16/UTF-32 and malformed/overlong/truncated/surrogate/out-of-range UTF-8 samples as text, while binary reads retain their exact bytes. This does not add viewers for those extensions or automatic foreign-encoding conversion.
- Existing Slopsidian text conventions remain explicit: a leading UTF-8 BOM is excluded from returned logical text and preserved on subsequent text writes; an explicitly supplied leading BOM is not duplicated. Raw binary writes remain exact. This preserves current application behavior and does not establish exact upstream raw-text/BOM equivalence.
- Root aliases work for existence, stat and listing. File-only methods reject the selected root and known folders without invoking callbacks or performing storage requests. Traversal, drive paths, malformed Unicode, wrong kinds and stale selection receipts refuse. Selected-root mutation policy has not been widened.
- Source buffers remain separate from stored adapter data. Actual selected and unrelated dirty CodeMirror documents, selections, undo, sessions and old saved versions survive stored text processing. The retained old version rejects a subsequent stale save. Observed hidden configuration writes refresh the cache; malformed JSON remains saved with an explicit refresh failure, and a later valid write recovers.
- Native text uses physical Windows file and ancestor identities, SHA-256 versions and selection generations, through checked reads and staged writes. Binary read identities now also retire after native same-root reselection. Browser text/binary tickets clear on reopening a selected root.
- Browser text/binary writes and adapter tree operations additionally bind actual `File.size` and `File.lastModified`. Writes recheck them before reading/replacing bytes and immediately before closing the staged writable stream. Tree source/copy/output/removal/cleanup checks retain observed metadata as well as handles, paths and hashes. Unacknowledged output metadata causes retention and an explicit partial outcome, rather than destructive cleanup on an unproven match.

## Important browser boundary

**FSA handle equality is not a general physical file-ID guarantee.** The actual Chromium/OPFS run returned `isSameEntry: true` after deleting and recreating a same-path file with identical bytes; the previous handle/hash-only receipt accepted a write. It also returned `true` for a recreated empty directory. Model handles that compare JavaScript object identity did not expose this behavior.

The final source refuses old text, binary and removal receipts for that actual replacement because its observed modification time changed, despite handle equality. The three operations return 409 and retain the replacement bytes. [Current actual report](actual-apps.json), [retained pre-witness counterexample](diagnostics/opfs-locator-counterexample.json), [detailed boundary and evidence qualification](BROWSER-IDENTITY.md).

Matching locators, bytes and exposed metadata can still be indistinguishable, and directories expose no corresponding file modification witness. The API does not provide an atomic compare-and-unlink transaction or a portable physical inode/file-ID capability. Empty-directory/ancestor replacement, metadata-preserving replacements, timestamp coincidences and last-check-to-mutation races remain explicit limits. The [File System Standard](https://fs.spec.whatwg.org/#api-filesystemhandle-issameentry) defines the handle/locator model; [File.lastModified](https://developer.mozilla.org/en-US/docs/Web/API/File/lastModified) exposes filesystem modification time, not an identity token. No overlay timestamps, Node fallback or synthetic physical IDs are used.

This qualification governs interpretation of older FSA identity claims, including the [adapter I/O](../../AdapterIo/2026-12-29/README.md) and [mutation](../../AdapterMutations/2026-12-29/README.md) checkpoints. Their sealed evidence remains intact as historical bounded runs. The native physical-ID guarantees and observed browser handle/metadata guarantees must remain distinct.

## Verification

- **6383 default tests + 49 GitHub tests** passed, with zero failures, cancellations or skips. [Default](logs/default-tests.log), [GitHub](logs/github-tests.log).
- All **11 build/check stages** passed: UI/native build, authenticated resource-worker MIME/byte check, fresh unsigned portable Release packaging, fresh standalone WASM publication/verification, new actual I/O apps, prior mutation and resource campaigns, and both full suites. Existing warnings remain in the logs. [Results](results.json).
- **32 functional real-app checks and one explicit engine-boundary observation** passed in the new native/WASM campaign. The native and OPFS copies independently agreed on the 17,825,821-byte stored result and SHA-256 before reduction. All three original fixture files were byte-exact after explicitly reloading the owned drafts. [Report](actual-apps.json).
- The earlier **25 mutation** and **23 resource URL** actual-app checks passed on the same artifacts, including genuine OPFS, byte-exact hidden trees, clean-view retirement, resource lifetime/worker restart and prepared offline shell/OPFS reads with network disabled. [Mutations](mutation-regressions.json), [resources](resource-regressions.json).
- All actual application processes exited normally, with zero show/focus events and no unexpected runtime diagnostics, including final teardown. No desktop browser, visible window, native picker, audio playback or volume change was used.
- The unchanged established full performance workload passed all **566 checks**: 5000 notes, 13 core plugins, 2000 Canvas cards, 5000-row Bases, three cold and three warm runs in each host. [Measurement](performance/measurement.json), [verdict](performance/budget-verdict.json).
- The installed SDK **1.14.4** inventory still contains all 19 DataAdapter and 24 FileSystemAdapter method declarations. The retained local upstream **1.15.1** adapter definition uses UTF-8 filesystem calls for text methods. Its constructor and operations were not executed; it is not a fresh latest-upstream application capture. The installed declaration has no text-encoding argument. [Retained reference inspection](reference-audit.json). Method presence and UTF-8 call inspection alone do not prove full semantic parity.

Only final candidate-2 is accepted. Earlier attempts are retained separately: two harness faults were corrected, then the actual pre-witness OPFS replacement was reproduced and its missing metadata guard was fixed. The final candidate reran all stages, full regressions and the unchanged performance policy; earlier-source or partial runs do not substitute for these results.

## Inspected actual application captures

The first capture in each host shows the actual dirty editor after stored bytes changed. The second uses a temporary consuming-plugin Modal populated after the runtime assertions passed. It is a synthetic local backend-contract fixture, not shipping product UI, deployment evidence or an upstream visual comparison. All four final images were inspected for readability and clipping; the long browser fixture name uses normal sidebar ellipsis.

![Native dirty editor after stored processing](images/native-dirty-stored-write.png)
Native unsigned Release: Working and Original retain their unsaved drafts after public adapter processing.

![Native verified I/O results](images/native-contract-summary.png)
Native unsigned Release: consuming-plugin results for large text, invalid-byte repair, drafts, configuration and checked replacement refusal.

![Browser dirty editor after stored processing](images/browser-dirty-stored-write.png)
Standalone WASM/genuine OPFS: corresponding stored-write and retained-editor state.

![Browser verified I/O results](images/browser-contract-summary.png)
Standalone WASM/genuine OPFS: corresponding verified results. Browser replacement refusal uses observed metadata and retains the limitations above.

## Reproduction and preservation

Copy the seven files in [reproduction](reproduction/) into a fresh single-level directory below `Code/.runtime`, such as `.runtime/adapter-matrix-reproduction-UNIQUE`. From Code, use the installed Node runtime and normal dependencies; set DOTNET_ROOT to the existing `.runtime/dotnet` SDK and prepend it to PATH. Run serially with fresh output paths:

```text
node .runtime/adapter-matrix-reproduction-UNIQUE/build-and-test.mjs candidate-1
node .runtime/adapter-matrix-reproduction-UNIQUE/check-sdk-contract.mjs candidate-1
node .runtime/adapter-matrix-reproduction-UNIQUE/check-performance.mjs candidate-1
```

The build harness runs all three actual-app campaigns and both full suites. Run performance after builds/tests/application processes finish. Apps remain hidden and must exit normally with zero show/focus. The regression catalog retains real Windows Recycle Bin tests with exact owned-item restoration and the fixture-only non-deletable source-copy/ACL restoration test; no machine policy or production credentials are required.

Original campaign: `Code/.runtime/adapter-contract-matrix-2026-12-29`, accepted candidate-2. The immutable capsule is `Code/.runtime/evidence/adapter-contract-matrix-2026-12-29/receipt.json`, with baseline/pre-witness/final source archives, published WASM, actual portable ZIP identity/CRC checks, all output hashes and six older receipts. Durable reports, logs, four inspected images, raw counterexample and reproduction scripts accompany this guide outside the ignored capsule.

HEAD, empty staging area and all 1382 starting dirty entries were retained. No source Git commit, staging, push, PR, deployment or tracker remote sync was performed. [Scope](scope.json). The original broader adapter/root/upstream-semantic and concurrency/durability acceptance remains tracked in the open parents.
