# Pane menus, core icons and sidebar defaults, 2026-11-28

The pane ellipsis now opens an anchored menu instead of the former searchable command dialog. Fresh sidebars use the observed 300px default. Core icons load before app construction, including when no community plugin is enabled. Full UI/UX and roadmap parity remain open.

## Delivered behavior

- Item views contribute icon-labelled split actions through the public `View.onPaneMenu(menu, source)` hook. Markdown adds checked Reading/Source modes, current Find/Replace, available Add property/export commands and guarded file confirmations. Source mode disappears in Reading; Replace is disabled in Reading and read-only vaults. The ordinary pane-options command opens the same dropdown.
- File views publish `file-menu` with the original file, source and leaf. The ellipsis and tab-header menus publish `leaf-menu`; tab-header composition retains Close, Pin and Move before added pane actions. Current native captures also show the existing Note composer merge extension through this hook. The injected “Pane menu probe” row is a temporary acceptance fixture.
- Built-in callbacks capture their pane, file, parent, workspace and vault-root identities, recheck them before dispatch and after selecting their owner, and reject retained callbacks after replacement/closure. Pending-close panes cannot open or dispatch menus. Write actions recheck vault permission before opening their existing confirmation; Delete file uses the supported explicit vault-trash review. This does not establish every asynchronous/plugin callback's lifecycle behavior.
- Menu opening/closure updates accessible expanded state and uses the owning document. Retiring owners dismiss their menu and remove temporary event subscriptions. Existing keyboard/outside dismissal and submenu behavior remain covered by the shared Menu regressions.
- Core icon catalogs load before any editor host is constructed. The initializer waits for assets, rejects concurrent/repeated initialization and releases its initialization guard on failure. The actual published browser with no community plugins reports 1,587 registered icons; current menu icons and checked-state shapes are inline SVGs and visibly paint. Blazor already awaits this initializer.
- Only absent sidebar widths change from 260px to 300px in the workspace and CSS defaults. Explicit saved widths and collapsed intent remain authoritative. Tests cover the real restore method; fresh native/browser runtime observations cover both 300px defaults.

## Validation

All five checks pass: TypeScript, UI bundle, native Debug, published WASM and static-web verification. Complete `npm test` retains all 228 starting modules and adds the pane-menu/icon-bootstrap modules: **4130/4130 tests in 230 modules**, plus **49/49 GitHub checks**, with no skipped/cancelled/todo tests. The focused menu/bootstrap/empty-view set passes 55 checks.

**11 current background collections / 179 UI checks** use canonical source fingerprint **1ad12c078230b0f89b24cd3c964e0f879994d321a476a8569871bea77c1b5562** (1007 inputs) and held build identities:

| Collection | Checks |
| --- | ---: |
| Desktop navigation-controls | 34 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 24 |
| Desktop settings-workflow | 10 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Desktop autosave | 14 |
| Published WASM navigation | 17 |
| Published WASM settings | 9 |

The new menu cases run through trusted renderer input in the actual native host and published WASM. They exercise the dropdown, hook arguments, Source/Live Preview/Reading toggles, Reading Find/Escape, native Rename cancellation, read-only disabled actions, tab context composition, real split creation/closure and a retained callback from the closed split. Original file/view/session/CodeMirror Text/selection/Undo/Redo/history remain exact. The enclosing native fixture also verifies physical note bytes and restores its five original configuration/layout files. The browser uses an actual cache-only read-only GitHub mount with unchanged blobs and zero raw/API downloads. It does not establish editable browser-folder or service acceptance.

**13 selected images were reviewed individually**, with real hashes/source identities. [Native editing menu](../../.runtime/evidence/pane-menus-icons-validated-2026-11-28/workflows/desktop-navigation/navigation-controls/navigation-pane-editing-desktop.png), [native Reading menu](../../.runtime/evidence/pane-menus-icons-validated-2026-11-28/workflows/desktop-navigation/navigation-controls/navigation-pane-reading-desktop.png), [plugin-free browser menu](../../.runtime/evidence/pane-menus-icons-validated-2026-11-28/workflows/browser-navigation/navigation-web-smoke-pane-editing.png), [fresh default sidebar](../../.runtime/evidence/pane-menus-icons-validated-2026-11-28/workflows/desktop-navigation/navigation-controls/navigation-empty-desktop.png).

Every acceptance window remains hidden/nonfocusable, with zero native show/focus events and **7021 foreground samples / zero intrusions**. Real OS focus, folder pickers, physical clipboard/drag, IME and screen-reader checks remain deferred. Broader tab/docking/popout suites outside the background allowlist were not enabled.

## Reference and rejected evidence

The retained Obsidian 1.15.1/default-theme app.js establishes sectioned pane menus, view/file/leaf hooks, checked modes and 300px sidedocks. Exact hashed source ranges and the retained empty/note frames are preserved. The reference uses installer 1.12.7; this pass does not claim a new live original-menu capture, exact native-frame/DPI matching or complete localized labels. The earlier REA result has partial coverage/provider-timeout limitations; selected source observations are not a complete call graph.

An earlier candidate passed all 4,127 tests plus 49 GitHub checks and all 179 behavior checks, but its browser PNGs omitted menu icons/checks despite existing SVG nodes, valid geometry and successful asset responses. It had zero registered icons and used external sprite references. A private diagnostic awaited fonts and two additional frames; its Reading PNG remained byte-identical. That candidate was rejected visually. Core catalog loading was previously reached only through community-plugin enablement. The current app loads the same catalogs before host construction; fresh browser PNGs now paint the icons/check and the DOM confirms inline canonical shapes. The screenshot method was unchanged. [Diagnosis](../../.runtime/evidence/pane-menus-icons-validated-2026-11-28/proof/browser-icon-loading-diagnosis.json).

Development fixture failures involving a private Component getter and an unavailable compiler API were corrected in the fixtures. The current tests execute actual class methods and the actual transpiled public initializer; current full-suite and UI evidence above follow those corrections. The earlier built candidates, visually rejected run and diagnostic remain separate from acceptance.

The [validated local snapshot](../../.runtime/evidence/pane-menus-icons-validated-2026-11-28/receipt.json) retains reports, logs, images, source/build identities and preservation checks. All 3,611 initial dirty files, HEAD/index, lockfile, CSS except its two width values, and seven preceding receipt trees remain checked. No staging, commits, pushes, signing or machine-policy changes were made.

## Still open

- Remove/rework the extra Files/Outline More disclosure presentation, complete their secondary pane menus and reconcile ribbon/tab spacing. Empty-action spacing and remaining Reading/editor tokens still differ.
- Complete original menu inventories, linked-view/copy-path/system/window actions, original trash-preference routing, exact tooltip/localization text and all view/plugin-specific entries. Sidebar/popout split behavior needs broader runtime acceptance; only the existing supported commands/guards are exposed here.
- Full Settings inventory/style/chrome, list-contained callouts/fold persistence, broader search grammar/ranking, native/platform/accessibility acceptance and the remaining hardware/service/private-API/release roadmap.
- Earlier intermittent configuration read-lock and cancelled-metadata shutdown diagnosis remain separate; current passes do not establish those causes fixed.
