# Filesystem write contract — 2026-12-29

Beads: Slopsidian-6rz.5.1. Parent Slopsidian-6rz.5 remains in progress; Slopsidian-6rz.5.2 retains the remaining adapter, encoding and native/root contracts. This is a bounded implementation against the installed Obsidian SDK 1.14.4 declarations, not a full compatibility or deployment claim.

Accepted executable source: `435fe73de17e081c517d642ccdaf19f7e2e34a75aee33c9e0b97fdd354ea4504`, 1274 LF-normalized inputs. [Source manifest](source.json), [build results](results.json), [actual application evidence](actual-apps.json), [timestamp boundary reads](timestamp-edges.json).

## Delivered contract

- Vault create/createBinary/modify/modifyBinary/process accept ctime and mtime write options. The internal acknowledged-create callback remains supported for existing callers.
- Vault append and appendBinary, and adapter append/appendBinary/process, operate on current loaded visible files. Adapter write/writeBinary forward validated options. Text process and both append types share one FIFO per TFile; a rejected operation releases later queued work. Ordinary modify/write calls retain version-conflict behavior rather than joining that queue.
- Text uses strict Unicode/UTF-8 and preserves existing BOM/CRLF bytes. Binary appends copy caller-owned ArrayBuffers before yielding, preserve arbitrary bytes, and reject totals above the unchanged 16 MiB binary transport limit.
- Options are captured before an asynchronous operation or callback. Empty options and undefined timestamp fields retain defaults; malformed, custom, fractional and out-of-range values are rejected. Timestamp-only process operations write even when text is unchanged. No-option text no-ops and empty binary appends skip writes.
- Native Windows writes set and read back physical creation/last-write times. The supported inclusive Unix-millisecond range is -11644473599999 through 253402214399999 (1601-01-01T00:00:00.001Z through 9999-12-30T23:59:59.999Z). The zero FILETIME and last UTC day are deliberately excluded after local Windows/.NET read-back failures. Unix epoch zero and pre-1970 values are supported. Independent PowerShell disk reads verify the endpoints; this machine's Node fs.stat returned wrapped values outside its ordinary date range, retained alongside the independent results for review.
- Native staging checks requested timestamps before replacement. After replacement, it opens a handle excluding writers/renames, verifies the staged Windows file identity and exact saved bytes, then reapplies and verifies metadata that Windows replacement can preserve from the destination. Default writes retain normal physical times and existing creation time.
- Browser File System Access/OPFS cannot set physical timestamps: supplied ctime/mtime fail explicitly with status 501 on raw routes and before callbacks/transport in public APIs. Creation time remains the existing explicit zero/unknown value; modification time comes from File.lastModified. No simulated metadata is presented as physical support.
- Open dirty Markdown buffers, their saved base, selection and undo history survive plugin appends. A stale dirty-session save rejects; explicit reload is required to adopt the changed disk contents.

Data and metadata are not a crash-durable transaction. If a failure occurs after native replacement, the API explicitly reports that bytes were saved and timestamps could not be fully confirmed, and requests inspection before retrying. It does not roll back or retry saved bytes automatically. Wider cross-process atomicity, unrestricted encodings, hidden/configuration path mutation, native static filesystem helpers, sensitive-case existence, resource/path helpers and remaining root contracts stay with the open parent/remaining child; this acceptance does not assert those methods are complete.

## Verification

- 6325 default regressions and 49 GitHub plugin regressions passed, zero skips/failures. [Default log](logs/default-tests.log), [GitHub log](logs/github-tests.log).
- UI build, Debug native build, fresh unsigned portable Release packaging, fresh standalone Release WASM publish and output verification passed. Build logs retain existing CA1416 and package-advisory warnings; no signing or machine policy was changed.
- 20 checks passed in the actual hidden native and standalone WASM applications, using synthetic local files and genuine OPFS handles. Both applications exited normally, with zero show/focus events and no unexpected diagnostics, including final teardown. Two original fixture files per host retained exact bytes.
- Actual runtime checks cover trusted editor input, dirty-buffer/selection/history retention, stale-save conflict, callback failure recovery, mixed text/binary FIFO, BOM/CRLF/Unicode and non-UTF8 binary bytes, independent physical native timestamps, browser timestamp refusal, and custom-option refusal. See per-host checks and independent physical reads in actual-apps.json.
- The first implementation's staged writable handle prevented Windows replacement. It was corrected to close before replacement and check identity/bytes on the reopened saved handle. Early failed attempts and superseded candidate-1 are retained under the local campaign; they are not acceptance evidence. The final candidate-2 includes the timestamp-boundary correction and a new full regression run.
- No foreground window, system picker, clipboard, volume change, external vault or user profile was used. This backend/API feature has no new product screen; the consuming editor captures below illustrate actual state, while JSON and byte checks provide runtime evidence. No PR was created. Previous performance and trash-recovery capsules were verified unchanged; their different source epochs are not acceptance for this change.

## Captures

All four captures are local runs with synthetic data, not hosted or deployment evidence.

![Native dirty editor](images/native-dirty-editor.png)
Native Release: local unsaved input remains while a plugin append has changed saved bytes. The JSON checks bind editor ownership, selection, undo and the saved version.

![Native saved editor](images/native-saved-editor.png)
Native Release: saved result after explicit reload and queued mixed appends.

![Browser dirty editor](images/browser-dirty-editor.png)
Standalone Release WASM with genuine OPFS: the corresponding retained local draft.

![Browser saved editor](images/browser-saved-editor.png)
Standalone Release WASM: the final saved result with its original BOM/CRLF/Unicode bytes verified independently.

## Reproduction and immutable local evidence

Use the installed SDK/node runtime and normal local credentials/cache. From Code, copy the four files in [reproduction](reproduction/) into a new single-level directory below .runtime (for example .runtime/fs-reproduction-UNIQUE). Prepend .runtime/dotnet to PATH and set DOTNET_ROOT to that SDK directory. Run node .runtime/fs-reproduction-UNIQUE/build-and-test.mjs candidate-1, then node .runtime/fs-reproduction-UNIQUE/check-apps.mjs candidate-1, then node .runtime/fs-reproduction-UNIQUE/check-timestamp-edges.mjs reproduction. Each run must use fresh output directories. The build harness executes the UI build, default/GitHub regressions, fresh isolated portable packaging and fresh --out WASM publish/verification. It requires the ordinary npm dependencies and installed .NET SDK; no production credentials are needed.

The exact executed background harness, logs, original source copies and candidate-2 outputs are under `.runtime/filesystem-write-contract-2026-12-29/`. The harness uses the existing hidden test hosts and genuine OPFS fixture helper, with window-event and normal-exit assertions; it never requires controlling the user's desktop. Durable reproduction copies, the timestamp boundary script and the read-only independent PowerShell reader are included above.

The immutable local capsule is `.runtime/evidence/filesystem-write-contract-2026-12-29/receipt.json`. It hashes the current/baseline executable source archives, actual portable ZIP, actual published WASM archive, evidence files and these durable review copies. ZIP members are independently CRC/hash checked. No Git commit, push, PR, deployment or tracker remote sync was performed.
