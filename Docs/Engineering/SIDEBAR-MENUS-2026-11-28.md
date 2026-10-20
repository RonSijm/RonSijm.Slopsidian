# Files, Outline and tab menu cleanup, 2026-11-28

Files and Outline keep their compact primary toolbars and expose secondary choices through actual menus. The extra More disclosures and native sort selector are removed. Selected core sidebar tabs now support right-click, Context Menu and Shift+F10 menus; dockable views use their ordinary pane menus. This closes the secondary-control presentation item and the separate tab-menu extension hook; full UI/UX parity remains open.

## Delivered behavior

- Files retains its five primary controls. Sorting offers six checked choices through the shared renderer menu. Filter, auto-reveal, reveal, expansion, current-file actions, refresh, selection mode and trash recovery remain accessible from the dockable pane menu. The legacy Razor tree keeps its original owner and the existing sort callback, preferences, folds and reveal behavior.
- Outline retains its three primary controls. Its dockable menu offers checked Follow active note, Follow cursor and Filter headings choices, plus Expand all headings. The legacy sidebar offers filter, follow-cursor and explicit collapse/expand choices. Existing filtering, focus, source mapping and saved folds remain intact.
- The labelled selection controls appear only in actual selection mode. Its menu check agrees with the tree's multiselect state. Read-only hosts retain selection and navigation while write controls and recovery stay disabled. Current-file menus also disable and recheck write actions in read-only vaults.
- Each offered action revalidates its captured view, registration, vault and current-file owner as applicable. Menu construction does not switch the active editor. Closed, replaced, hidden or transitioning owners cannot reuse stale sidebar actions. Partial menus are cleaned up after a hook fails or retires its owner.
- The public View.onTabMenu hook runs for visible and hidden tabs. Pane/file/leaf hooks remain limited to visible panes. Close, Pin and Move tab remain available, and Context Menu/Shift+F10 opens the same tab menu. The runtime probe row is a temporary acceptance fixture, restored during cleanup.
- Popups are positioned against the opener in its own document without being mounted inside an interactive button or tab. This prevents a selected sort choice from bubbling into the opener and immediately reopening the popup. Pointer and keyboard choices dismiss normally and restore focus.

## Validation

TypeScript, UI bundle, native Debug, published WASM and static-web verification pass. Complete npm test passes **4157/4157 tests in 230 modules**, retaining all 230 starting modules; separate GitHub checks pass **49/49**. No skipped, cancelled or todo tests are accepted. The six focused menu/navigation modules pass 124 checks, including real Menu DOM ownership and the popup reopening regression. The existing scope-policy module additionally verifies autosave refuses before launching in background mode.

**10 current hidden collections / 187 UI checks** use canonical source fingerprint **8de5735ac5bfa453e8343ae2018167b1cd8d8474f9fa534a76d0a4d93b964bb5** (1009 inputs) and the same held builds:

| Collection | Checks |
| --- | ---: |
| Desktop navigation-controls | 45 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 24 |
| Desktop settings-workflow | 10 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Published WASM navigation | 28 |
| Published WASM settings | 9 |

The new native and WASM navigation cases exercise actual trusted pointer/key events, the six sort orders, sidebar and pane menus, checked toggles, selection controls and the public tab hook. Native checks retain the original editor/view/file/CodeMirror document, caret, Undo/Redo and navigation history, restore exact configuration/note bytes, and release owned fixture observers. The browser fixture uses an actual cache-only read-only GitHub mount; cached blobs remain exact and raw/API download counters stay zero. No browser source write is requested.

15 selected current PNGs are reviewed; six browser frames are byte-identical to the individually reviewed prior frames, with a retained hash proof. The native fixture is 1024×800 at scale 1; the browser captures retain their runner viewport/scale. This does not assert physical-DPI or native-frame equivalence.

## Background checks

Every current UI host runs hidden/offscreen and nonfocusable with foreground mode explicitly off. Continuous owned-window visibility/focus event audits and **5576 foreground-owner samples record zero intrusions**. Users may switch among their own applications. The final read-only process audit covers all three failed attempts and the accepted wave, distinguishes later PID reuse and requires every recorded owned host to have exited. No system policy, signing, registry or focus workaround is applied.

The earlier third wave passed all 201 functional UI checks but is **not accepted as a clean background run**: the foreground monitor recorded 115 samples across about 7.2 seconds for the live autosave host, coinciding with its native Reload confirmation. BrowserWindow show/focus events alone did not catch this foreground ownership. Autosave is now excluded from the background allowlist, and its CLI refusal is checked before any fixture or host is launched. The current accepted wave omits autosave; it remains foreground-only until its confirmation path can be tested without interrupting the desktop.

## Reference and correction

The comparison uses retained Obsidian **1.15.1**, default-theme source (SHA-256 31c39502ad7ca49b003ea3fb2fef5889b00160c0290e548e3cc5c6506b8c4d31) and the existing reference workspace frame. Exact retained source ranges support the compact Files/Outline primary controls and separate tab/pane hook order. The moved secondary choices are Slopsidian's supported existing operations; their full inventory is not claimed identical to Obsidian. This iteration does not claim a new live original-app menu capture.

The first hidden attempt failed because a popup was mounted inside its opener: selecting the checked sort persisted its preference, then the bubbling click reopened the menu. The retained failure and subsequent successful real-host checks establish the correction. Vault inventory identity was investigated and was not the cause; its existing ownership checks are retained. A second attempt passed navigation but exposed four older test fixtures still referring to removed controls. They now exercise the actual primary sort control and pane-menu availability; no default test module is removed.

Ten broader Files scenario modules now drive the actual menus and renderer sort choices. Their evaluated expressions are parser-checked, and shared helper behavior has focused VM coverage. Their separate full move/rename/trash/OS-drag workflows are **not** counted as current background runtime acceptance.

## Still open

- Complete original menu inventories, original trash preference, copy/system/window actions, ribbon/tab/empty spacing, typography and remaining Settings/Reading/editor/search presentation. Menu focus-ring styling still needs a polish pass.
- Broader sidebar/popout splits, OS drag/clipboard/IME, screen-reader and physical-DPI checks, other platforms, external services/hardware and release acceptance.
- The rest of the feature roadmap. Foreground-only checks, including the autosave runtime collection, remain deferred until explicitly authorized; this iteration never enables foreground smoke mode.

Evidence: [receipt](../../.runtime/evidence/sidebar-menus-validated-2026-11-28/receipt.json), [validation](../../.runtime/evidence/sidebar-menus-validated-2026-11-28/runs/candidate-4-collected.json), [visual review](../../.runtime/evidence/sidebar-menus-validated-2026-11-28/runs/visual-review-candidate-4.json), [foreground wave](../../.runtime/evidence/sidebar-menus-validated-2026-11-28/runs/candidate-4-wave.json), [file preservation](../../.runtime/evidence/sidebar-menus-validated-2026-11-28/runs/preservation-final.json), [process audit](../../.runtime/evidence/sidebar-menus-validated-2026-11-28/runs/processes-final.json), [reference ranges](../../.runtime/evidence/sidebar-menus-validated-2026-11-28/runs/reference-navigation-source.json). Earlier acceptance remains available in [Tab menu ownership](TAB-MENU-OWNERSHIP-2026-11-28.md).
