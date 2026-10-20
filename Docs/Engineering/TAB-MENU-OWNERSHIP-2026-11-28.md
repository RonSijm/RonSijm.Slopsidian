# Tab menu ownership and background validation, 2026-11-28

Inactive tabs now keep their tab actions without exposing a hidden pane's actions or emitting pane/file/leaf hooks. Visible notes in nonactive split panes offer Add property and Export based on their own note, while opening the menu preserves the active peer. This closes two bounded menu differences; full UI/UX and roadmap parity remain open.

## Delivered behavior

- The public leaf visibility check distinguishes a selected, loaded, connected pane from a hidden tab or collapsed surface. Tab menus invoke pane/leaf hooks only for visible views. Visible sidebar panes use the reference's `sidebar-context-menu` source; main panes use `tab-header`. Close, Pin and all existing Move tab submenu actions remain available for inactive tabs.
- Add property and Export share their ordinary command's owner-aware availability guards. Menu construction does not activate a different pane to check eligibility. Invocation still selects the captured owner, rechecks its identities and uses normal command execution/availability checks. Read-only notes disable Add property and retain Export availability. The ordinary Add property command still supports the current note when a Properties pane is active.
- Export eligibility is in a small module with type-only imports. Workspace menu construction no longer imports the print renderer, export modal or its runtime dependency graph. Export remains restricted to a loaded main-document note with a live file/session and original leaf/view ownership.
- The new real-host cases create a split and a disposable empty peer, right-click the visible nonactive note, open/cancel its actual native Properties dialog, right-click the hidden Markdown tab, and close only fixture-created tabs. The original view/file/CodeMirror Text/selection/Undo/Redo/navigation history remain exact. Existing configuration/note-byte restoration and callback-retirement checks continue to pass.

## Validation

TypeScript, UI bundle, native Debug, published WASM and static-web verification all pass. Complete `npm test` passes **4137/4137 tests in 230 modules**, retaining all 230 starting modules; separate GitHub checks pass **49/49**. No skipped, cancelled or todo tests are accepted. The focused menu/Properties/Markdown/print regression set passes 190 checks.

**11 current background collections / 185 UI checks** use canonical source fingerprint **402be9df2cc6ced79ea47da6e6ca4d5e40244f04d15824d461a1f6be3787e9fd** (1008 inputs) and held build identities:

| Collection | Checks |
| --- | ---: |
| Desktop navigation-controls | 37 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 24 |
| Desktop settings-workflow | 10 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Desktop autosave | 14 |
| Published WASM navigation | 20 |
| Published WASM settings | 9 |

The browser fixture explicitly enables Properties in its cached core-plugin configuration, so its real read-only menu is tested rather than an absent command. It remains a real cache-only GitHub mount: original cached blobs stay exact and raw/API download counters stay zero. No browser source write, OS picker or native export is requested. Sidebar source arguments have focused method coverage; broad sidebar/popout split acceptance remains open.

**9 current selected images were reviewed individually**, including lossless crops linked to their original browser PNG hashes. [Native visible nonactive pane](../../.runtime/evidence/tab-menu-ownership-validated-2026-11-28/runs/candidate-3-desktop-navigation/navigation-controls/navigation-tab-visible-inactive-desktop.png), [native hidden tab](../../.runtime/evidence/tab-menu-ownership-validated-2026-11-28/runs/candidate-3-desktop-navigation/navigation-controls/navigation-tab-hidden-desktop.png), [browser visible nonactive pane](../../.runtime/evidence/tab-menu-ownership-validated-2026-11-28/runs/candidate-3-browser-navigation/navigation-web-smoke-tab-visible-inactive.png), [browser hidden tab](../../.runtime/evidence/tab-menu-ownership-validated-2026-11-28/runs/candidate-3-browser-navigation/navigation-web-smoke-tab-hidden.png).

All current acceptance windows stay hidden, offscreen and nonfocusable, with zero native show/focus events and **6838 foreground samples / zero intrusions**. The runner defaults to background mode. Suites requiring visible native windows, OS focus, pickers, clipboard/drag, IME or screen readers remain outside this acceptance and require explicit foreground authorization.

## Reference and corrected attempts

The retained Obsidian 1.15.1/default-theme shipped source gates pane/leaf hooks on visibility and selects the sidebar-context-menu source. Its exact hash and selected source range are preserved. This is a static reference observation, not a new live original-menu capture or a claim about latest-installer frame/DPI equivalence.

The first browser attempt correctly stopped because Properties was absent from its fixture's enabled plugins. The fixture now enables the actual core feature. A subsequent complete test attempt caught a new import path from workspace into the print renderer and three incomplete Properties owner fixtures; 37 checks failed. Moving the pure availability function out of the export UI and supplying the fixture's real workspace ownership corrected those failures. All failed attempts remain separate from current acceptance.

A capture initially looked as if the browser source had disappeared. The open left-tab menu covered every short fixture heading. The right-tab menu capture reveals them unchanged; retained DOM/layout observations and an extra two-frame capture do not show a rendering defect. No product or screenshot paint workaround was introduced. [Diagnostic](../../.runtime/evidence/tab-menu-ownership-validated-2026-11-28/runs/source-paint-diagnostic-1-result.json).

The [validated local snapshot](../../.runtime/evidence/tab-menu-ownership-validated-2026-11-28/receipt.json) preserves current reports/logs/images, failed attempts, source/build identities and the exact changed files. All 3,615 starting worktree files, HEAD/index, lockfile and CSS remain checked outside the bounded changes. Eight preceding receipt trees remain verified. No staging, commits, pushes, signing or machine-policy changes were made.

## Still open

- Replace/rework Files and Outline's extra More disclosures and complete their secondary pane menus; reconcile ribbon/tab/empty spacing and remaining Reading/editor tokens.
- Complete original menu inventories and the separate public onTabMenu extension hook, linked/copy-path/system/window entries, trash-preference routing, tooltips and localization. Hook-failure cleanup and asynchronous split ownership need broader review.
- Full Settings inventory/style/chrome, list-contained callouts/fold persistence, broader search behavior and native/platform/accessibility/hardware/service/release acceptance remain on the roadmap. Earlier intermittent configuration read-lock and cancelled-metadata shutdown causes are not called fixed.
