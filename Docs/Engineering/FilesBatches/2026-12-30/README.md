# Files selections and tree/binary batches — 2026-12-30

This is the private Files iteration for **Slopsidian-6rz.4**, building on its eight closed children. It preserves the original acceptance: mixed files/folders, destination/collision/reference preflight, partial results, exact saved bytes/live panes under external/root changes, and comparison of native selection/drag behavior. It does not redefine the parent as one narrower child.

The source baseline is C5 `a30d390eaed979d75d9599660e994cc8cee4634777cc9a158e7ae3461f3d852a` (1,335 inputs). This worker's final visual candidate is C3 `55b3f18702d057fa3d3ecb644a52ad2242ae55ad1d205576d9487799c4f03dda` (1,338 inputs). C2 `e9b0b72574e7114e7f05c88fac96b5410481850532c887ce316aa503485e7a73` contains the same functional code/tests; C3 adds one workspace selection CSS selector. Repository models normalize CRLF to LF before each SHA-256, then hash the JSON array of sorted `{path, sha256}` entries. ZIP receipts additionally verify raw bytes, member CRC and every normalized source hash.

## Changes and behavior

- Native-shaped pointer selection works without entering Select files first: Alt toggles, Shift adds the visible range, and Ctrl/Meta retains normal new-tab opening. The existing explicit mode and 64-entry safety cap remain deliberate extensions. Selection identity is transient and independent per tree/document.
- Ordinary folders drag directly from workspace Files, popups and the original sidebar. Actual native drag payloads carry only the opaque same-app token. Receiving folders/root use the existing reviewed move/copy engine, including modifier-copy; the source window owns its chooser.
- Six sort modes follow the supplied Obsidian 1.12.7 component: folders stay natural ascending; file name order uses basename; equal basename/time keys retain supplied sibling order. Both workspace JavaScript and Razor/sidebar ordering were corrected.
- Captured mixed source, menu and receiving owners now include adapter selection epoch and configuration directory. A same-root reselection cannot revive an earlier offer merely because paths, adapter, file and pane objects survived. New offers remain usable.
- Files selection/drag no longer opens an obstructive Page preview. Existing previews dismiss before a Files pointer gesture; pending previews recheck ownership. Ordinary Ctrl/Meta browsing previews remain available.
- Workspace/popup mixed selections now use the same visible theme selection highlight as the sidebar, with `.is-active` reserved for the actual active file.

The meaningful red-before cases are retained: seven stale-owner/queued-operation regressions, seven sort cases, seven preview-interference cases, and the real rendered-style failure (transparent selected folder versus the nontransparent theme selection color). Failed fixture drafts/build invocations/host attempts are separately recorded, never counted as acceptance.

## Evidence and limits

See [manifest.json](manifest.json), [acceptance.json](acceptance.json), and [verify.mjs](verify.mjs). The manifest identifies accepted cohorts separately from diagnostic failures. Recorded source ZIPs, models, builds, complete runtime reports, error journals, driver revisions and principal screenshots make the results reviewable without an ignored cache.

Actual checks use disposable synthetic data in hidden/offscreen/unfocused Windows Electron hosts, published writable OPFS, and a cache-only GitHub mount with zero remote reads. Main/popup/default-sidebar pointer states, six actual orders against the exact original comparator, ordinary folder move/copy/root drops, read-only refusal, stale epoch/fresh review, retained dirty editor/session/CodeMirror document/selection/Undo/history/pin/group owners, one iframe, original bytes and acknowledged cleanup are checked. Complete mixed copy/move cohorts additionally exercise collisions, references, external source changes and partial acknowledgement/retry.

The original comparison runs exact selected methods extracted from the **supplied Obsidian 1.12.7** archive, plus declared tree/range/drag ports. Archive SHA-256 is `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`; `app.js` SHA-256 is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. It establishes the selected component contracts, not a full original application bootstrap, latest-upstream equivalence or physical OS drag/input. The 48 component cases and actual current sorting/gesture results remain distinct measurements.

The same-root witness invokes real `Vault.beginSelection()` followed by resource resume while retaining root/adapter/file objects. It explicitly tests that source epoch boundary; it is not labelled a complete `App.setVault` transition. Physical FSA identity beyond what its provider exposes, other operating systems/input layouts, OS clipboard/picker/cross-app transport, arbitrary plugin/private APIs, atomic/crash-durable transactions and unrestricted scale are separate limits; they are not added as new conditions to this ticket.

The first full private C1 default suite ran 7,295 tests: 7,294 passed and the Mermaid HTTP fixture forced its host to stop. A deterministic two-case native probe reproduced the unread 5.35 MB asset response holding shutdown for 5,064 ms, versus normal exit in 83.56 ms when response bodies were consumed. The parent owns the focused shared-test correction and final combined full-suite/default-registration gates. The private failed suite is retained as a failure, not converted into a passing gate. A separate actual Electron close timeout is also retained under host reliability; it is not conflated with that HTTP-response leak.

The OPFS copy fixture's original post-fault cleanup raced an already-running metadata scan while deleting its own injected empty directory. The correct snapshot guard returned 409, without publishing an incomplete snapshot or producing a destination. Its revised collector drains that scan before removing only the known fixture directory and awaits a fresh scan afterward. No production retry, diagnostic suppression or relaxed storage assertion was introduced.

## Reproduction

Use the recorded candidate source archive in a separate disposable checkout with the repository's existing pinned SDK/Electron/Node dependencies. Do not initialize a tracker or install new dependencies for this evidence. Materialize `evidence/collectors/` back into `.runtime/files-batches-2026-12-30/`, preserving the relative names, and use the exact candidate/build paths in the driver manifests. The drivers derive the checkout root and validate the embedded core fingerprint before interactions.

The focused command is:

```powershell
node --test tests/files-native-selection.test.mjs tests/files-selection-ownership.test.mjs tests/files-hover-selection.test.mjs tests/file-explorer.test.mjs tests/explorer-file-drag.test.mjs tests/file-move.test.mjs tests/file-copy.test.mjs tests/file-copy-menu.test.mjs tests/menu-ux.test.mjs tests/sidebar-explorer.test.mjs tests/sidebar-tree-keyboard.test.mjs tests/file-tree-keyboard.test.mjs
```

Use `node tools/package-desktop.mjs --isolated-work --no-installer` and a fresh `node tools/publish-web.mjs --out=<owned fresh path>`, followed by `node tools/verify-web.mjs --out=<same path>`. Existing runtime copies record only the declared synthetic fixture preferences, explicit package entry, source CDP drag interception and owned fixture-cleanup fence. Every actual host sets `SLOPSIDIAN_SMOKE_FOREGROUND=0`; never launch bare Electron, a foreground smoke, a user folder picker, or use the system clipboard for these checks.

Run the independent local verifier with `node Docs/Engineering/FilesBatches/2026-12-30/verify.mjs`. It verifies retained artifacts, models/ZIP receipts, current result/error/hidden-window/normal-exit assertions and the scope of accepted versus failed attempts. It starts no host, touches no tracker and does not change application state.

## Screenshots

All images are actual local synthetic Slopsidian captures. They demonstrate the shown state, not integration/deployment or original-application parity. Review `screenshots/captions.json` for source/cohort and inspection notes. Before captures intentionally show the failed old state; current dark/light/narrow states include readable selection/menu/review controls. Narrow means a 420 px owned renderer, not mobile/physical-device acceptance.

![Current native mixed selection, dark](screenshots/current-selection-dark.png)

![Current native popup selection, light](screenshots/current-selection-light.png)

![Current native popup at 420 px](screenshots/current-selection-narrow.png)

![Ordinary sidebar folder copy review](screenshots/current-sidebar-folder-copy.png)

The parent integrates this delta with its independent settings/metadata/other roadmap work, records final combined source-bound gates, reviews the complete original ticket and controls its Beads disposition. This private report alone makes no global or epic-level completion claim.
