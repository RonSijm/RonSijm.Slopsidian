# Adapter I/O checkpoint — 2026-12-29

Slopsidian-6rz.5.2 remains in progress under parent Slopsidian-6rz.5. This checkpoint verifies its hidden/path-based I/O, configuration coherence and native helper implementation. It does not complete the adapter roadmap or claim full Obsidian parity.

Executable source: `568775c4baec0ab8f482116c979bc4c29711b133137a861ef39c83504e32b6f7`, 1278 LF-normalized inputs. [Source manifest](source.json), [build results](results.json), [SDK declaration audit](sdk-contract.json), [actual applications](actual-apps.json), [unchanged performance policy verdict](performance/budget-verdict.json).

## Implemented and exercised

| Contract | Current behavior |
| --- | --- |
| Hidden/configuration I/O | Adapter read/readBinary/write/writeBinary/append/appendBinary/process operate on actual hidden files without manufacturing visible TFile objects. Missing-file append creates its file. Existing visible files retain their established Vault methods and size behavior. |
| Checked native transport | Text/binary bytes, last-read SHA-256 version, file identity and ancestor directory identities bind guarded native writes. Same-byte replacement and moving the original file into a replacement ancestor reject. Native replacement rechecks parents and identity; saved-but-unconfirmed acknowledgements explicitly require inspection before retry. |
| Checked browser transport | Real file/directory handles bind bounded identity tickets and write preconditions. Parent replacement aborts the staged writable stream before close, even if the same file handle was moved into the new parent. Permission/version/identity failures propagate. Tickets are bounded to 256 recent reads; a retired private transport ticket requires a fresh read. |
| Queues and cached discovery | Adapter hidden operations and existing Vault processing share a per-source/path FIFO. The queue stays ordered when an unloaded visible file gains its first TFile. Failed synchronous callbacks release later work; asynchronous/non-text callbacks refuse. Caller-owned binary input is captured before yielding. Adapter writes to known files also join this queue; ordinary Vault.modify/write retain their existing conflict semantics. |
| Encoding/bytes | Hidden text is strict UTF-8 with preserved BOM/CRLF and validated Unicode strings. Binary APIs retain arbitrary bytes; invalid UTF-8 cannot enter a processing callback or silently overwrite the original. Hidden/path transport remains capped at 16 MiB including BOM; over-limit content refuses. |
| Configuration coherence | Observed app/appearance/etc. JSON documents refresh after raw adapter writes. Windows case aliases refresh the canonical document. Stale versions still refuse; invalid JSON remains on disk with an explicit saved-but-refresh-failed result and an invalidated getter. Neither late reads nor late earlier write acknowledgements can re-adopt stale cached values. |
| Native root identity | Opening/creating captures a physical Windows directory identity. Subsequent requests refuse a removed/replaced mounted root until an explicit reopen selects its new identity. Filesystems unable to provide this identity explicitly refuse with 501. Native identity checks here were exercised on local Windows storage; remote-volume integration is not claimed. |
| Physical existence | exists(path, true) checks each stored path segment, including hidden directories. It does not rely on loaded TFile names or turn permission errors into absence. Default existence follows the filesystem's own case behavior. |
| SDK helpers | Adapter getName uses the mounted source name. Native getFullPath/getFilePath preserve root aliases, drive/UNC syntax, hidden names and Unicode while escaping URI-significant characters; lexical helpers make no existence claim. |
| Native static methods | FileSystemAdapter.readLocalFile and static mkdir use explicit native OS paths independently of a mounted vault, as distinct from the instance's vault-relative methods. Actual Electron verified nested creation and exact binary reads above the 16 MiB adapter transport cap. Standalone browsers refuse both before OS I/O. Native plugins already run with Node filesystem capabilities; these are not a browser or read-only-repository local-path fallback. |

Malformed Unicode paths refuse before URI/USVString conversion can alias a different physical filename. Native traversal/reparse checks stay in place; actual hidden junctions could not read or change outside originals. Browser File System Access does not provide native ancestry or symlink inspection, so native reparse equivalence is not claimed.

These are guarded operations, not cross-process/crash-durable transactions. Newly created parent directories can remain after a failed create; no rollback deletes unknown data. Post-commit failures explicitly preserve saved bytes and request inspection. The earlier write-options checkpoint's native timestamp bounds and explicit browser timestamp refusal remain in force.

## Verification

- 6341 default tests and 49 GitHub plugin tests passed, zero skips/failures. [Default log](logs/default-tests.log), [GitHub log](logs/github-tests.log).
- UI build, Debug native build, fresh unsigned portable Release packaging, fresh standalone Release WASM publish and output verification passed. Existing CA1416 and package-advisory warnings remain visible in logs; no signing or machine policy was changed.
- 28 checks passed in the actual hidden native/WASM apps. Genuine OPFS, independent physical byte reads, real cached configuration, trusted dirty-editor input and native static filesystem calls were used. Both hosts exited normally with zero show/focus events and no unexpected diagnostics, including final teardown. Two original fixture files per host retained exact bytes after deliberate configuration restoration and explicit reload of the owned synthetic draft.
- The established full performance workload ran on these same artifacts: 5000 notes, 13 core plugins, 2000 Canvas cards, 5000-row Bases and 3 cold + 3 warm processes per host. 566 checks passed against the unchanged policy. [Performance measurement](performance/measurement.json), [verdict](performance/budget-verdict.json). No reduced calibration or threshold increase substitutes for acceptance.
- The first broad regression run retained an old test expecting all hidden binary reads to refuse. That test now verifies supported hidden I/O plus the still-required mutation/root guards. A subsequent GitHub regression identified a changed read-only error operation label; the established contract was restored. Final candidate-3 includes these fixes and the Windows configuration case-alias correction; superseded attempts are retained locally and are not final acceptance evidence.

The SDK declaration audit reports method presence only: getResourcePath remains absent. Presence of remove/rmdir/rename/copy/trash does not prove hidden-path or directory behavior; their current restrictions remain and this task stays open. Hidden/unloaded-entry mutation, usable native/browser resource URLs with source/CSP/lifetime guards, and the original wider encoding/root/concurrency/durability acceptance remain on Beads. No remaining scope was deleted or declared complete by this checkpoint.

## Actual consuming-editor captures

All captures are synthetic local native Release or standalone WASM runs, not deployment or upstream-comparison evidence. This API feature has no new product screen. The editor illustrates retention of an unrelated draft; JSON and independent byte checks prove hidden-file behavior.

![Native dirty editor](images/native-dirty-editor.png)
Native: trusted unsaved text, selection and undo remain while hidden adapter/configuration operations complete.

![Native clean editor](images/native-saved-editor.png)
Native: explicit reload restores the unchanged original note after the owned test draft is retired.

![Browser dirty editor](images/browser-dirty-editor.png)
Standalone WASM/genuine OPFS: corresponding retained draft during hidden-file and configuration operations.

![Browser clean editor](images/browser-saved-editor.png)
Standalone WASM: the original note after explicit reload and byte-exact restoration of the original configuration.

## Reproduction and immutable local evidence

Copy the four files in [reproduction](reproduction/) into a fresh single-level directory below Code/.runtime (for example .runtime/adapter-reproduction-UNIQUE). Prepend .runtime/dotnet to PATH, set DOTNET_ROOT to that SDK directory, and use the installed Node runtime and normal npm dependencies. Run node .runtime/adapter-reproduction-UNIQUE/build-and-test.mjs candidate-1, then check-apps.mjs candidate-1, check-performance.mjs candidate-1, and check-sdk-contract.mjs from that same directory. Each output must be fresh. The build harness executes the ordinary build/regressions and isolated packaging; no production credentials are needed. The test hosts stay hidden and assert normal shutdown and zero window-show/focus events.

The original campaign is Code/.runtime/adapter-contract-2026-12-29, accepted candidate-3. The immutable local capsule is Code/.runtime/evidence/adapter-io-2026-12-29/receipt.json. It hashes baseline/final executable source ZIPs, the actual published WASM archive and portable ZIP, complete performance output and these durable evidence/reproduction copies. ZIP members were independently CRC/hash checked. Earlier write-options, performance and trash-recovery capsules were rehashed unchanged; their different source epochs are not acceptance for this change. New documentation follows packaging; the executable input fingerprint and actual runtime artifact hashes remain bound to the verified source.

No Git commit, push, PR, deployment or tracker remote sync was performed. Full issue/goal completion remains unproven.
