# Mixed local vault-trash recovery

Beads `Slopsidian-j8j.8.1` extends recovery to binary files and complete folder trees. The child is closed; the broader `Slopsidian-j8j.8` recovery task remains open ([tracker closeout](tracker-closeout.json)). This page records accepted isolated local implementation and validation.

Use **Recover vault trash** from More in a main or popup Files pane, or the original Files sidebar. Inspect the actual stored names, inert Markdown text, file sizes or a complete tree including empty directories. Filtering and inspection do not write to the vault. Stored names are retained; recovery does not guess original locations or repair links.

On Windows native, select 1–20 roots, choose an existing destination folder or the vault root, then **Review destinations**. The complete paths are shown before the separate **Restore items** confirmation. Changed files, replaced physical items, changed trees, occupied targets and stale pane/window intents refuse. No overwrite, generated collision name or folder merging is offered. Each request checks the whole remaining group. Later failures keep actual acknowledgements, stop the group and retire the review; uncertain moved data remains available for inspection rather than being reconstructed or deleted.

Writable browser mounts can inspect mixed entries and download an exact file copy up to 16 MiB. The downloaded bytes are read and hashed again; they are not reconstructed from preview text. Direct browser review and restore refuse before storage. The browser API does not provide the required directory-move capability; there is no copy/delete fallback. Cached read-only mounts disable the menu and refuse all five typed methods before transport. [Browser API capability reference](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access).

The dialog keeps its action row outside scrolling content. Its source document is explicit, so popup recovery stays in that popup. Independent dirty editors do not need saving and retain their sessions, documents, selections, Undo, history and frame owners.

## Bounds

- Root listing: at most 4,096 entries and 500 eligible roots; unsafe/protected roots are counted as unavailable. A folder with unsafe, linked, cyclic or ambiguous descendants refuses complete inspection rather than presenting a partial restorable tree.
- Native review: at most 20 roots, 4,096 files, 16,384 entries and 512 MiB of saved data across the selected group. Browser tree inspection is bounded to 128 MiB. Markdown text previews are limited to valid UTF-8 files up to 1 MiB; other bytes remain binary data.
- Copy: one file up to 16 MiB. Folder export/ZIP and direct browser restoration remain outside this child task.
- Reviews are transient, identity/version-bound and consumed. Restores are sequential moves without editor Undo. Atomic/crash-durable transactions, the inherited close-handle-to-path-rename race, malicious concurrent mutation, automatic original-path repair, other native platforms and broader system-trash batches remain open.
- Local synthetic fixture acceptance does not establish installed/release acceptance, physical mobile or screen-reader behavior, complete Obsidian parity, deployment or resolution of the separate acknowledged-quit hang.

## Reproduce in the background

From `Code`, with the project's installed Node/.NET/Electron dependencies and the local SDK on PATH:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node tools/build.mjs
dotnet build src/RonSijm.Slopsidian/RonSijm.Slopsidian.csproj --configuration Debug --nologo
node tools/publish-web.mjs --base=/
node tools/verify-web.mjs --base=/
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test --test-concurrency=1 tests/mixed-trash-recovery.test.mjs tests/mixed-trash-recovery-host.test.mjs tests/trash-recovery.test.mjs tests/trash-recovery-host.test.mjs
node tools/smoke.mjs --mixed-trash-recovery
node tools/document-actions-web-smoke.mjs --mixed-trash-recovery --output=.runtime/review-mixed-trash-opfs
node tools/settings-web-smoke.mjs --mixed-trash-recovery --output=.runtime/review-mixed-trash-readonly
```

These focused runners use hidden, offscreen windows and trusted protocol input. They use no real native picker or OS clipboard. Genuine OPFS setup, fixture focus changes and final download delivery interception are labelled boundaries; product list/inspect/copy/review/restore methods are unchanged. The download boundary inspects the actual Blob without opening a save dialog. Raw API tests separately exercise actual native filesystem operations. Client unit tests that emulate native replies label that boundary explicitly.

The older full structured-recovery collection includes additional workflows that require foreground interaction; it is not substituted for this background acceptance. Its note-recovery expectations are maintained for the expanded shared dialog, but no new full foreground collection run is claimed.

## Acceptance evidence

All five build/check steps, **6,257 default tests in 308 modules +49 GitHub tests**, **323 overlapping focused tests**, **34 new mixed-trash cases** and **59 hidden UI checks across six windows** pass at source `74ed75cf1c2cdc20d148743434e0e234a248fa378c2790d60a9af399e81bcfa7` (1257 inputs). No tests skip, cancel or remain TODO. All 850 generated scripts across the 11 adapted Files scenarios compile, including 35 scripts in the new mixed-trash scenario.

Every application window records show/focus zero. Actual native restoration acknowledges three roots with exact binary/BOM/CRLF bytes and empty directories; a real late collision refuses the complete group. Eleven original native fixture files remain byte-exact after normal shutdown. Ten retained view/session/CM document/selection/Undo/history/frame owners, including four dirty drafts in each writable host, remain exact. Genuine OPFS original inventory, config/layout, stored-handle and owned-directory cleanup pass; cached read-only blobs and zero API/raw remote requests remain checked. Both browser helpers retain strict 10-second real OS-exit gates, source-bound JS/OS shutdown timelines and normal unforced code-zero exits. Exact recorded application process IDs are absent after completion. This does not resolve the older acknowledged-quit hang in `Slopsidian-b98.9.1`.

[Individually inspected before/current gallery](GALLERY.md), [image hashes and captions](images.json), [actual runtime evidence and limits](validation.json), [full default output](logs/default-regressions.log), [GitHub output](logs/github-regressions.log) and [focused output](logs/focused-regressions.log) are durable review artifacts. The copy capture intercepts only final anchor delivery to inspect the actual Blob; it does not claim that a real OS save dialog ran.

Immutable local capsule: `.runtime/evidence/mixed-trash-recovery-2026-12-28/receipt.json`, SHA-256 `025c5faebd08ff34f62ff5e9814e7f1337ad75eb844efe0acb76e01867054065`. Its 3482 outputs and 6 complete source archives were independently reopened and hashed. The preceding shutdown-diagnostics receipt remains unchanged. Failed/superseded candidates, an outdated menu inventory, a CSP-blocked test fetch, the popup document defect, the exact-event assertion correction, the read-only fixture binding correction and the old generated-script count are retained separately and are not passing evidence. Two intermediate ad-hoc client epochs retain logs/catalogues without full raw-source archives; no acceptance rests on them.

The builds retain their existing `Microsoft.Extensions.Validation 10.0.13` NU1903 advisory warning ([publish output](logs/publish-web.log)). No dependency, timeout, signing, security-policy, credential or driver change, commit, push, deployment or tracker remote sync was made. Source-graph indexing was unavailable for this exact checkout under the configured index roots; findings were checked against current source and actual tests.
