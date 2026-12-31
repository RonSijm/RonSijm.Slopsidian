# Browser mutation and recovery witnesses

Beads scope: `Slopsidian-6rz.5.3`, the non-adapter follow-up under `Slopsidian-6rz.5`, and discovered performance bug `Slopsidian-5ke.12.1`. This is a local verification record for actual unsigned native and standalone WASM builds with synthetic vaults. It is not a deployment, signing, upstream UI-parity or physical browser file-identity certificate.

Frozen source: `c04e97714089e5d2c101e38b72630fd9e793cd04e0c1c99470c02fbd95b52cda`, 1287 core inputs, using the repository's LF-normalized input fingerprint. Raw archives separately preserve and verify actual file bytes and ZIP members. The prior accepted source was `2267122fc87ab15f0652cea88bda6037f0f30a052ab8a929269d39d2de2cb9d2`. The source Git HEAD remains `f479a9f71551fdf40c50218e08dd44b943d55e3b`; the existing mixed working tree is preserved and nothing was staged or committed.

## The reproduced problem

Chromium OPFS treats a filesystem handle as a locator: deleting a file and recreating it at the same path can leave `isSameEntry` true. Matching bytes alone therefore do not establish that an output is still the file observed by a transaction. See the [earlier actual-engine counterexample and qualification](../../AdapterContractMatrix/2026-12-29/BROWSER-IDENTITY.md). The [File System specification](https://fs.spec.whatwg.org/#api-filesystemhandle-issameentry) describes locator comparison; `lastModified` is [observable metadata with platform precision limits](https://developer.mozilla.org/en-US/docs/Web/API/File/lastModified), not a physical file ID.

Two tests failed against the pre-change source: a FileManager move deleted a recreated same-byte source, and an edit rollback silently restored old bytes over a recreated same-byte acknowledged output. The [baseline failures](diagnostics/reproductions-before.log) and [targeted final tests](diagnostics/targeted-final.log) retain the concrete results.

## What changed

| Scope reviewed | Current guard and failure behavior |
| --- | --- |
| Shared ordinary text/binary writes | Capture real size/lastModified, check the observed file, bytes and parent locators before close, then read back the committed bytes, path and metadata. Refuse an unacknowledged result explicitly. |
| Per-write receipts | Record the handle/version immediately after commit and metadata only after successful read-back. A receipt belongs to one write. After failed acknowledgement, later observations never silently become proof of that write's ownership. |
| FileManager move, permanent delete and reference edits | Carry the source observation through inventory/reference planning and removal. Recheck acknowledged destination output before returning documents. |
| Edit rollback | Restore or remove only a confirmed output whose locator, metadata and hash still match that write's receipt. Preserve replacements and unconfirmed commits with a visible incomplete-rollback error. |
| File/folder copies and folder moves/trash/deletion | Capture each source file's observed metadata; preserve it through checks/removal. Verify and clean destination files using their own acknowledged receipts. Report a verified destination plus remaining source after a partial removal. |
| Theme install/update | Carry reviewed asset handles/metadata into writes. Roll back only acknowledged outputs; retain changed or unconfirmed files. |
| Community package install/update/uninstall | Observe package/data files, guard publication/removal and carry receipts into rollback and private-stage cleanup. Preserve originals/stages when rollback cannot be proved safe. Management does not execute or enable the fixture plugin. |
| Configuration and core settings | Carry request-local read observations through JSON serialization and final writes, including core settings and enablement read-modify-write paths. Preserve BOMs and unknown fields. |
| Legacy Markdown trash preview | Recheck selection ticket, trash/path and observed metadata after reading/hashing; reject a same-byte replacement that changed observable metadata. |
| Mixed trash inspection/download | Retain complete-tree checks and add final exact-length/metadata checks for download reads. Direct browser restore remains explicitly unavailable; inspection/download remains usable. |
| Selection lifecycle | Retire browser trash tickets after a successful open/create, including the same root. Failed selections do not retire the current vault's valid tickets. |
| Bulk browser metadata | Read inventory stats and Markdown bytes through one fresh File obtained from each enumerated handle in that request. Every document still reads every byte and hashes it; parent-directory revalidation, bounded read concurrency and queue draining remain. No File, bytes, version or metadata is cached across scans. This removes one unnecessary path lookup and one duplicate File acquisition per note, and keeps each document's bytes and inventory stats coherent. |

Source review used current files and literal searches after the exact checkout's graph index could not be used. The four client TypeScript files containing literal `isSameEntry` calls were reviewed: `browser-vault.ts`, `adapter-operations-browser.ts`, `explorer-trash-recovery-browser.ts` and `trash-recovery-browser.ts`. Adapter operations retain their previously verified guards; this iteration changes the other paths. This is a scoped source audit, not a claim that dynamic behavior is exhaustively represented by an index.

## Verification

- 6398 default tests and 49 GitHub regressions passed, with no failures, cancellations or skips; type checking passed.
- 144 targeted mutation/trash/metadata tests passed, including 15 added regression cases. Operation-bound regressions fail against archived intermediate source, and the coherent-stat regression demonstrates the old mixed inventory/document observations. Same-size/same-mtime changes, late locator replacement, replaced containing directories and failure draining remain covered.
- 27 checks in actual hidden native/WASM sessions passed. The browser cases include controlled delete/recreate interleavings on genuine OPFS and record real timestamps, locator equivalence and exact-byte hashes in [the runtime report](actual-apps.json).
- The previous adapter text/identity, mutation and resource suites passed on the same frozen artifacts: 33 checks including one browser directory-boundary observation, 25 mutation checks and 23 resource checks. See [contract](contract-regressions.json), [mutation](mutation-regressions.json) and [resource](resource-regressions.json) reports.
- The unchanged performance policy passed all 566 checks against actual packaged native and WASM builds: 5,000 notes, 13 plugin modules, 2,000 Canvas nodes and 5,000 Bases rows, with three cold and three warm runs per host. The accepted measurement joins two independently complete, sequential host cohorts after asserting identical source, package, web tree, environment, fixture, original-byte verification and workload. All six samples from each cohort are retained; none was selected from a failed run. [Budget verdict](performance/budget-verdict.json), [measurement](performance/measurement.json), [native cohort](performance/cohort-native.json), [browser cohort](performance/cohort-browser.json).
- Accepted sessions exited normally, reported zero show/focus calls, checked final teardown logs and retained all three original fixture files exactly. Controlled host errors are expected results, not ignored runtime exceptions.

The new actual browser checks cover FileManager move, edit rollback, folder copy cleanup, folder move partial removal, theme rollback, plugin rollback and uninstall data, configuration write, trash preview/copy and unconfirmed configuration acknowledgement. The native session confirms the corresponding healthy operations and selection/recovery behavior; OPFS-specific interleavings are browser evidence.

Native and browser same-root recovery ticket behavior is recorded separately: existing native identity-bound tickets remain valid for the unchanged root, while the browser retires its listed tickets and requires a fresh list. Earlier harness attempts are retained under `diagnostics` and are not accepted evidence: the first assumed native ticket retirement, the second assumed OPFS enumeration order, the third encountered a generated-expression syntax error, and the fourth configuration fault exercised OPFS's writable lock instead of completing the intended recreation. The accepted configuration interleaving recreates the file before acquiring its writable stream, verifies `isSameEntry === true` plus a changed real modification time, and then checks rejection by the metadata guard. The accepted run uses the same frozen build, order-independent fault injection and separately compiled check expressions.

Two performance measurements of intermediate source `62d07f7898a791ab58f473ad8a74e1ca6f0929662ef6b25706348bfeef0f5960` stopped at the first browser cold run: the owned `Runtime.evaluate` call awaiting `app.metadataCache.refresh(true)` hit the existing 10-second CDP timeout. Their last pre-call checkpoints showed a complete 5,000-note index and no application error. Both failures and completed native samples are retained under `diagnostics/performance-attempt-*` and are not accepted performance evidence.

A bounded hidden diagnostic polled a rooted refresh task and observed normal completion in 11,586 ms: roughly 10,002 file observations and 5,006 byte reads completed, followed by a roughly 550 ms managed snapshot notification and a completed editor notification. It exited normally without an application error. The previous accepted artifact also completed slowly, at approximately the same duration under current conditions; the read helpers and inventory/metadata scan source were unchanged by the non-adapter hardening. The finding was slow filesystem work, rather than a demonstrated permanent deadlock or an introduced mutation-guard regression.

That investigation is tracked as `Slopsidian-5ke.12.1`. An initial optimization removed the repeated path lookups but still exceeded the deadline; that third failed measurement, of intermediate source `8d09d09405fd75259d6b4ba7a0e3f0349c8cae18266d2a51114752d25ad5cc91`, is also retained. The final candidate combines inventory and document reads, removing both 5,000 redundant path lookups and 5,000 duplicate File acquisitions per full scan. Stats and bytes come from the same observation. It retains fresh content hashes, directory guards, the fixed read-concurrency bound and failure draining. A separate regression demonstrates that the old two-read path could also return different stats in the inventory and the document after a concurrent edit.

The final source also had an unsuccessful combined measurement: one normally exited browser cold sample recorded an 8,915.8 ms refresh, and the next browser target closed while the refresh command was pending. That run remains failed. Its report, session/progress/host logs and retained profile are preserved; an empty runtime error log does not establish a clean shutdown. No cause or fix for that termination is claimed. The existing open reliability investigation `Slopsidian-b98.10` retains this case; the separate acknowledged-quit issue also stays open.

Controlled private overlays compared 32 and 64 concurrent reads. Both were about 2.1 seconds with the frame observer, so production keeps its existing bound of 32. An exact-artifact diagnostic completed normal awaited, polled and overlapping-revision calls at 3.3–3.9 seconds. These are diagnostic results, not accepted full-workload measurements. A label qualification accompanies the exact-artifact report: its copied CLI limit field says 64, but its module hash proves it served the unmodified candidate using 32 readers.

The accepted performance evidence uses two fresh complete host cohorts on the final frozen artifact. Every cohort completed all three cold and three warm runs, complete workload checks and strict normal teardown. Browser refreshes were 2,526.1–3,287.6 ms. The unchanged verifier evaluated their full combined report for 566 checks after asserting identical inputs, artifacts, workloads, environment and original-byte results. The accepted report records this collection method and hashes both original cohort reports. It does not convert an earlier failed run into a passing run or prove the unexplained termination harmless. Broader optimization/resource work `Slopsidian-5ke.12` and reliability work `Slopsidian-b98.10` remain open; this is not a hardware-independent performance guarantee or a general timeout/hang fix.

## Screenshots

These are captures from the working local applications with representative synthetic data, captured through hidden CDP sessions. They show local state and measured results, not integration or deployment. The two editor captures show the consuming application. The three diagnostic dialogs are harness-owned summaries rendered through the app's Modal API; they are not production workflow/error-dialog screenshots. API status/body evidence is retained in the runtime JSON. Images were inspected for readable text and clipping; the narrow vault footer's normal UUID ellipsis is not lost document content.

![Native working FileManager result](images/native-working-mutations.png)

Native: an actual renamed BOM/CRLF note remains open after successful FileManager rename, copy, installation/configuration and trash checks.

![Browser working FileManager result](images/browser-working-mutations.png)

WASM: the same healthy operations on genuine OPFS, before fault injection.

![Browser rollback preserves the replacement](images/browser-retained-rollback.png)

WASM: harness-owned diagnostic modal containing the actual host error and retained replacement state after an injected later edit failure. `First.md` remains `After first`; `Second.md` remains `Before second`. This is a runtime report, not a production rollback dialog.

![Native verification summary](images/native-verification-summary.png)

Native: harness-owned, labeled local fixture summary in the actual app after recovery ticket revalidation.

![Browser verification summary](images/browser-verification-summary.png)

WASM: harness-owned, labeled local summary after the genuine OPFS replacement checks and recovery ticket revalidation.

## Reproduction and immutable evidence

Use the [build runner](reproduction/build-and-test.mjs) and [actual-app runner](reproduction/check-apps.mjs) from this directory as retained scripts. Their relative imports expect a campaign directory two levels below `Code`, as in the original `.runtime/browser-mutation-witnesses-2026-12-29`; copy the reproduction scripts there or into a new owned `.runtime/<campaign>` directory before running. Supply an unused `candidate-N`. Set `DOTNET_ROOT` and prepend `Code/.runtime/dotnet` to `PATH`; use the installed Node binary. Do not run these scripts in an interactive or visible Electron profile.

The retained build runner snapshots core inputs, builds UI/native, packages a fresh unsigned desktop app, publishes/verifies fresh WASM, then runs actual-host and prior regressions. Its original combined performance attempt failed and is retained as diagnostics. Acceptance continued with the complete [browser collector](reproduction/check-performance-browser.mjs), [native collector](reproduction/check-performance-native.mjs), [strict cohort verifier](reproduction/merge-performance-cohorts.mjs), and [correctness continuation](reproduction/finish-accepted-candidate.mjs). No other application/test validation ran during measurement. Use a new owned campaign/candidate and adjust the retained scripts' explicit candidate paths; never overwrite an accepted or failed evidence directory.

The OPFS fixture replaces only the picker return while mounting its isolated owned directory and restores the picker immediately. All fault hooks use actual browser filesystem streams and are restored in `finally` blocks. No fake filesystem, synthetic timestamps, Node fallback in WASM or computer automation is used. Retained profiles and failed runs remain available for the open reliability investigation; no machine, driver or signing policy change is implied.

The [source input manifest](source.json), [stage results](results.json), [scope/preservation report](scope.json), raw logs under `logs`, runtime records under `runtime`, original failure diagnostics and executable reproduction scripts are durable review material. The immutable capsule is `.runtime/evidence/browser-mutation-witnesses-2026-12-29/receipt.json`; it hashes these outputs, raw baseline/final source archives, published WASM archive and the CRC-checked portable package, and verifies all seven older sealed receipts unchanged.

## Remaining boundaries

Browser locators plus matching bytes, size and exposed modification time remain indistinguishable after replacement. A recreation before the first post-commit observation can also be indistinguishable; a successful receipt does not prove native physical identity. Directory/ancestor locators and same-looking empty directories have no portable file-mtime equivalent. Metadata may have coarse or reduced precision. A hash-only legacy request cannot detect an earlier same-byte recreation that occurred before its request-local observation.

Checks reduce observable races; they do not provide an atomic compare/unlink or compare/close primitive across the browser namespace. A final-check/commit interval, cross-process writes, crashes and multi-entry operations remain non-atomic. Partial source removals, uncertain ownership and unacknowledged commits remain explicit inspect/recovery states. Browser direct trash restoration is still unavailable for its previously documented exclusive-create reasons; this work neither disables supported operations nor claims to add native guarantees.

The bounded non-adapter follow-up and specific metadata-read performance fix can close on this evidence. The broader filesystem/SDK parent `Slopsidian-6rz.5`, adapter semantics parent `Slopsidian-6rz.5.2`, performance parent `Slopsidian-5ke.12`, multi-selection/tree work, menu parity, release signing and the separate acknowledged-quit investigation retain their independent acceptance criteria. No complete-roadmap or complete-Obsidian-parity claim follows from these tests.
