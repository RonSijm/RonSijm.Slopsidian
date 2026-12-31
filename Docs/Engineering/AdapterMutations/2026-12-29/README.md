# Hidden and unloaded adapter mutations: local acceptance, 2026-12-29

This checkpoint completes **Slopsidian-6rz.5.2.2**, the path-mutation portion of Slopsidian-6rz.5.2. The broader adapter tasks Slopsidian-6rz.5.2 and Slopsidian-6rz.5 remain in progress. This is bounded native/browser implementation evidence, not a certificate of complete Obsidian compatibility.

Executable source: `c5fe0991fa264b5a024b725a65b9691caac621a8fbf0d65521ae1ce3e82b452e`, 1284 LF-normalized inputs. [Source manifest](source.json), [build stages](results.json), [installed SDK inventory](sdk-contract.json), [scope and preservation audit](scope.json).

## Delivered behavior

| Public adapter operation | Native Windows | Standalone WASM / File System Access |
| --- | --- | --- |
| `mkdir` | Creates actual hidden/unloaded directories and missing ancestors using checked, exclusive directory creation. | Creates actual directories through the selected handles, with checked ancestors. |
| `remove` | Removes the reviewed file through its original checked handle. | Rechecks file/parent handles and bytes before physical removal. |
| `rmdir` | Removes reviewed complete directory trees, hidden descendants and empty folders. | Removes the reviewed actual tree; changed or foreign descendants stop the operation. |
| `rename` | Moves files/folders through the checked original Windows handle, including case-only changes. | Performs a checked stored-byte copy/delete move, including case-only alias handling. |
| `copy` | Copies stored binary bytes and empty directories through a private checked staging tree. Does not require source DELETE permission. | Copies stored binary bytes and empty directories through genuine selected handles and private staging. |
| `trashLocal` | Moves hidden files/folders into the actual vault `.trash` directory. | Performs the checked copy/delete move into the actual vault `.trash` directory. |
| `trashSystem` | Uses the existing Windows Recycle Bin integration for hidden files/folders. Exact owned test items are restored after verification. | Returns `false` for an existing path without deleting it; no system-trash capability is invented. |

Source paths no longer need to have a loaded visible TFile/TFolder. Hidden-only operations can run during plugin startup/unload without entering an unrelated editor save barrier. Visible namespace changes use the real FileManager/workspace mutation path.

Raw renames retain the original visible TFile, open source editor, session, CodeMirror document, selection, undo and saved version. They preserve dirty source buffers and unrelated drafts, and do not rewrite stored links. Copies read stored bytes, including BOM/CRLF and arbitrary binary bytes, rather than a live editor's unsaved buffer. Removal and visible-to-hidden moves refuse dirty affected views; clean views close only after acknowledged storage mutation. Namespace events and the native file tree reflect the acknowledged result.

Observed configuration documents refresh after raw copies, moves and removals, including hidden configuration paths. Invalid JSON remains saved on disk with an explicit refresh failure and invalidated cache. A late operation, including same-root reopen, cannot adopt stale inventory/configuration or silently return an old sensitive-existence result.

## Mutation guards and boundaries

Short-lived, single-use prepare/commit tickets bind the selected root/selection epoch, file and directory identities, complete source membership, file lengths/SHA-256 and destination absence. Replaced files with identical bytes, replaced ancestors, new descendants, replay and same-root reselection reject. Root mutation, traversal, reserved or unrepresentable Windows tree names, wrong file/folder operations, overlapping trees, collisions and nonrecursive deletion of nonempty directories refuse. Copy never overwrites an existing destination, as required by the installed SDK declaration.

Native operations require supported stable Windows file identities. The native source handle and existing ancestors are retained where Windows permits; directory rename releases descendant handles and then verifies identities/bytes at the destination. Handle-based renames follow the documented [Windows file-rename contract](https://learn.microsoft.com/en-us/windows/desktop/api/winbase/ns-winbase-file_rename_info). Native mutation limits are 4096 files, 16384 descendant entries and 512 MiB of file data per operation. The root directory itself is additional to the descendant count.

Browser operations verify genuine file/directory handles and full tree bytes. Limits are 4096 files, 16384 total entries including the source itself, 16 MiB per file and 128 MiB of file data per operation. FSA provides neither an exclusive namespace transaction nor a handle-bound unlink primitive. Checks immediately around mutations reduce races but do not make browser moves atomic across applications/processes. Staging cleanup only removes still-owned, unchanged outputs. Partial publication/removal and unconfirmed acknowledgements report the affected/retained paths; they do not automatically overwrite newer data to pretend a rollback succeeded.

This checkpoint does not add crash-durable cross-file transactions or broader encoding support. Existing strict UTF-8/BOM rules, 16 MiB adapter path-I/O/resource transport limits and native/browser timestamp capabilities remain documented in the [adapter I/O](../../AdapterIo/2026-12-29/README.md), [write-contract](../../FilesystemWriteContract/2026-12-29/README.md) and [resource URL](../../ResourceUrls/2026-12-29/README.md) checkpoints. The original parent acceptance still needs its wider encoding/file-type/root and concurrency/durability audit. Method presence alone does not close that scope.

## Verified evidence

- **6371 default tests and 49 GitHub tests** passed with zero failures, cancellations or skips. [Default log](logs/default-tests.log), [GitHub log](logs/github-tests.log).
- All **10 build/check stages** passed: UI/native build, authenticated native resource-worker byte/MIME check, fresh unsigned portable Release package, fresh standalone WASM publication/verification, actual mutation apps, actual resource regressions and both full test suites. [Results](results.json). Existing compiler/advisory warnings remain visible in the logs.
- **25 mutation checks** passed in the actual hidden native Release and standalone WASM applications, using synthetic local vaults and genuine OPFS. They cover dirty source rename, stored-byte copy, hidden trees/binary/empty folders, configuration coherence, removal refusal, clean-view retirement, root guards and independent physical reads. All three original fixture files were byte-exact after the owned test drafts were explicitly reloaded. [Mutation report](actual-apps.json).
- **23 resource URL checks** passed again against those artifacts: actual image/CSS/silent-media metadata, worker restart, vault selection lifetime, retained editor and browser prepared offline shell/OPFS access with network disabled. No audio was played. [Resource regression report](resource-regressions.json).
- Native regression tests exercise the real Recycle Bin with both a hidden file and a hidden directory tree, verify original paths/bytes/empty directories and restore the exact owned items. The new Windows permission regression proves source rename is refused while adapter copy succeeds, then compares saved fixture ACLs to confirm exact restoration. Reserved/trailing-dot/space tree-name refusals and late missing-listing selection retirement have focused regressions.
- The installed **Obsidian SDK 1.14.4** exposes 19 DataAdapter and 24 FileSystemAdapter method declarations; all are structurally present and mapped to bounded runtime evidence. [Inventory and remaining scope](sdk-contract.json). This does not assert every behavior or host capability matches Obsidian.
- The established full performance workload ran on the same artifacts: **5000 notes, 13 core plugins, 2000 Canvas cards, 5000-row Bases, three cold and three warm runs per host**. All **566 checks** passed against the unchanged policy. [Measurement](performance/measurement.json), [verdict](performance/budget-verdict.json).
- Application processes exited normally, with zero show/focus events and no unexpected runtime diagnostics, including final teardown. No desktop browser, visible window, picker or system-volume change was used.

Only final candidate-2 is accepted here. Candidate-1's full run exposed an outdated menu test boundary missing the new request export; all 68 menu tests subsequently passed with the corrected fixture. The final source also includes the non-deletable copy-source and tree-name guards. Earlier partial/failing runs do not substitute for the final full evidence.

## Actual application captures

These are synthetic local vaults in the actual applications, using public adapter and workspace paths. They demonstrate working editor/namespace behavior, not deployment, authenticated remote integration, new product UI or upstream visual parity. All four final captures were inspected for readability and clipping; the browser's long synthetic vault name uses its normal sidebar ellipsis.

![Native dirty folder rename](images/native-dirty-rename.png)
Native unsigned Release: the selected source remains dirty under its new folder, while the unrelated Original draft and stored copy remain present.

![Native retained unrelated draft](images/native-retained-editor.png)
Native unsigned Release: acknowledged removal retires the affected clean tree; the unrelated Original draft remains open and unsaved.

![Browser dirty folder rename](images/browser-dirty-rename.png)
Standalone WASM/genuine OPFS: corresponding dirty-source rename and stored-byte copy.

![Browser retained unrelated draft](images/browser-retained-editor.png)
Standalone WASM/genuine OPFS: corresponding clean-tree removal with the unrelated draft preserved.

## Reproduction and preservation

Copy the six files in [reproduction](reproduction/) into a fresh single-level directory below `Code/.runtime`, such as `.runtime/adapter-mutation-reproduction-UNIQUE`. From Code, set DOTNET_ROOT to the existing `.runtime/dotnet` SDK and prepend it to PATH; use the installed Node runtime and normal project dependencies. Run these serially, with fresh output paths:

```text
node .runtime/adapter-mutation-reproduction-UNIQUE/build-and-test.mjs candidate-1
node .runtime/adapter-mutation-reproduction-UNIQUE/check-sdk-contract.mjs candidate-1
node .runtime/adapter-mutation-reproduction-UNIQUE/check-performance.mjs candidate-1
```

The build harness runs both real-app campaigns, followed by the full regressions. The performance runner requires the completed package/WASM outputs and should run without competing build/test processes. The hosts remain hidden and assert normal shutdown and zero window-show/focus events. The ACL regression uses Windows [icacls](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/icacls) only on newly created test directories, restores its added rules in finally and checks the original saved ACLs byte-for-byte; it changes no machine policy. Native system-trash tests restore their exact owned items. No production credentials are required.

Original campaign: `Code/.runtime/adapter-mutations-2026-12-29`, accepted candidate-2. The immutable local capsule is `Code/.runtime/evidence/adapter-mutations-2026-12-29/receipt.json`, containing source-before/source-final/WASM archives, actual portable ZIP identity and CRC checks, output hashes and the five older receipts. Durable logs, four inspected images, runtime reports and reproduction harnesses accompany this guide outside the ignored capsule.

HEAD, the empty staging area and all 1330 starting dirty entries were preserved. No source Git commit, staging, push, pull request, deployment or tracker remote sync was performed. [Scope and preservation audit](scope.json).
