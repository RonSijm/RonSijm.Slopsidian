> Superseded attempt: runtime checks passed, but the complete regression failed in two incomplete isolation fixtures. Candidate 5 is the final collection; these actual candidate-4 captures and their original reviews remain retained. See [attempt validation](validation.json) and the [final gallery](../candidate-5/README.md).

# Contextual window actions, 2026-12-27

These are 33 unmodified actual Slopsidian captures of disposable synthetic local
fixtures. Native uses the local .NET host; OPFS and cached read-only hosts use
the published WASM application. They are local runs, not upstream screenshots,
remote GitHub integration or deployment evidence. Every image was individually
reviewed for readable menus/icons and clipping in the principal controls.

Each host includes a selected-file context menu and its real new window, a
keyboard menu on an inactive hidden pinned tab, the moved editor, its shared
file menu and second editor, a popup tab menu and subsequent move, and the
restored note. Writable native/OPFS fixtures use real unsaved typing and trusted
Undo after two window moves. Cached read-only fixtures remain unchanged and
noneditable. Every popup capture comes from its own CDP target after matching
its exact owned window name and actual document/leaf identity.

All native windows remained hidden and unfocused with zero show/focus events.
Transient light Appearance and a 420px viewport cover these menus; physical OS
input, native chrome, full mobile presentation and complete upstream parity
remain outside this collection. The reference is retained default Obsidian
1.15.1 inspected statically, not a fresh run of the latest version.

Reproduce after building, from the Code checkout with new browser output paths:

```powershell
node tools/smoke.mjs --window-menus
node tools/document-actions-web-smoke.mjs --window-menus --output=.runtime/window-menus-opfs-review
node tools/settings-web-smoke.mjs --window-menus --output=.runtime/window-menus-readonly-review
```

The focused browser mode opts in to the existing owned same-origin named-popup
policy. The hosts require a context that can run local .NET and sandboxed
Chromium subprocesses; they do not open system folder pickers. Source identity,
the complete original byte inventory, owners, layout, Recents, popup errors
recorded from creation, window event audits and clean shutdown are separately
validated. [Machine-readable validation](validation.json) and
[menu behavior and remaining inventory](../../../CONTEXT-MENU-INVENTORY.md#contextual-window-actions-2026-12-27).

- [native: window-menu-files-dark](native-files-dark.png) — The selected Window actions note offers one painted Open in new window row; the CRLF peer remains active. All menu rows are readable and contained.
- [native: window-menu-file-popup](native-file-popup.png) — The selected saved note is rendered in its own real 900x700 application popup, with an independent tab and principal navigation controls visible.
- [native: window-menu-hidden-tab-dark](native-hidden-tab-dark.png) — Shift+F10 on the inactive hidden pinned Window actions tab offers Move to new window and Copy path without publishing visible-pane actions. The menu and distinct move icon are readable.
- [native: window-menu-moved-popup](native-moved-popup.png) — The same pinned source editor now occupies its real popup, with tab pin and navigation controls visible. The Window draft text and unsaved tab marker are visible.
- [native: window-menu-popup-pane](native-popup-pane.png) — The actual popup pane menu offers Open in new window beside the retained view and split actions. Rows, distinct file-window icon and checked Source mode are readable and contained.
- [native: window-menu-shared-file-popup](native-shared-file-popup.png) — The unpinned additional file window renders the same note in a separate editor; actual shared-session identity is established by the runtime report. The Window draft text and unsaved tab marker are visible.
- [native: window-menu-popup-tab](native-popup-tab.png) — The actual visible pinned popup tab menu offers both distinct Move to new window and Open in new window actions. The full menu, disabled rows and painted icons fit within 900x700.
- [native: window-menu-second-popup](native-second-popup.png) — The same pinned source editor has moved to its second real popup; the source window retires through acknowledged close, verified separately in runtime state. The Window draft text and unsaved tab marker are visible.
- [native: window-menu-restored-popup](native-restored-popup.png) — The twice-moved pinned source remains visible, with its tab and navigation controls intact. Trusted Undo removed Window draft and cleared the unsaved marker without saving.
- [native: window-menu-tab-light](native-tab-light.png) — The main tab menu in transient light Appearance contains both window actions and the retained principal rows with readable labels/icons and no menu clipping.
- [native: window-menu-tab-narrow](native-tab-narrow.png) — The complete light tab menu stays within the 420px viewport, including both window actions and the final removal row. Background notes wrap in the narrow split and the status bar wraps; full mobile/split presentation is outside this menu acceptance.
- [opfs: window-menu-files-dark](opfs-files-dark.png) — The selected Window actions note offers one painted Open in new window row; the CRLF peer remains active. All menu rows are readable and contained.
- [opfs: window-menu-file-popup](opfs-file-popup.png) — The selected saved note is rendered in its own real 900x700 application popup, with an independent tab and principal navigation controls visible.
- [opfs: window-menu-hidden-tab-dark](opfs-hidden-tab-dark.png) — Shift+F10 on the inactive hidden pinned Window actions tab offers Move to new window and Copy path without publishing visible-pane actions. The menu and distinct move icon are readable.
- [opfs: window-menu-moved-popup](opfs-moved-popup.png) — The same pinned source editor now occupies its real popup, with tab pin and navigation controls visible. The Window draft text and unsaved tab marker are visible.
- [opfs: window-menu-popup-pane](opfs-popup-pane.png) — The actual popup pane menu offers Open in new window beside the retained view and split actions. Rows, distinct file-window icon and checked Source mode are readable and contained.
- [opfs: window-menu-shared-file-popup](opfs-shared-file-popup.png) — The unpinned additional file window renders the same note in a separate editor; actual shared-session identity is established by the runtime report. The Window draft text and unsaved tab marker are visible.
- [opfs: window-menu-popup-tab](opfs-popup-tab.png) — The actual visible pinned popup tab menu offers both distinct Move to new window and Open in new window actions. The full menu, disabled rows and painted icons fit within 900x700.
- [opfs: window-menu-second-popup](opfs-second-popup.png) — The same pinned source editor has moved to its second real popup; the source window retires through acknowledged close, verified separately in runtime state. The Window draft text and unsaved tab marker are visible.
- [opfs: window-menu-restored-popup](opfs-restored-popup.png) — The twice-moved pinned source remains visible, with its tab and navigation controls intact. Trusted Undo removed Window draft and cleared the unsaved marker without saving.
- [opfs: window-menu-tab-light](opfs-tab-light.png) — The main tab menu in transient light Appearance contains both window actions and the retained principal rows with readable labels/icons and no menu clipping.
- [opfs: window-menu-tab-narrow](opfs-tab-narrow.png) — The complete light tab menu stays within the 420px viewport, including both window actions and the final removal row. Background notes wrap in the narrow split and the status bar wraps; full mobile/split presentation is outside this menu acceptance.
- [readonly: window-menu-files-dark](readonly-files-dark.png) — The selected Window actions note offers one painted Open in new window row; the CRLF peer remains active. All menu rows are readable and contained. Write rows remain disabled while window navigation is enabled.
- [readonly: window-menu-file-popup](readonly-file-popup.png) — The selected saved note is rendered in its own real 900x700 application popup, with an independent tab and principal navigation controls visible.
- [readonly: window-menu-hidden-tab-dark](readonly-hidden-tab-dark.png) — Shift+F10 on the inactive hidden pinned Window actions tab offers Move to new window and Copy path without publishing visible-pane actions. The menu and distinct move icon are readable.
- [readonly: window-menu-moved-popup](readonly-moved-popup.png) — The same pinned source editor now occupies its real popup, with tab pin and navigation controls visible. The cached read-only fixture stays unchanged and shows no dirty marker.
- [readonly: window-menu-popup-pane](readonly-popup-pane.png) — The actual popup pane menu offers Open in new window beside the retained view and split actions. Rows, distinct file-window icon and checked Source mode are readable and contained. Write rows remain disabled while window navigation is enabled.
- [readonly: window-menu-shared-file-popup](readonly-shared-file-popup.png) — The unpinned additional file window renders the same note in a separate editor; actual shared-session identity is established by the runtime report. The cached read-only fixture stays unchanged and shows no dirty marker.
- [readonly: window-menu-popup-tab](readonly-popup-tab.png) — The actual visible pinned popup tab menu offers both distinct Move to new window and Open in new window actions. The full menu, disabled rows and painted icons fit within 900x700. Write rows remain disabled while window navigation is enabled.
- [readonly: window-menu-second-popup](readonly-second-popup.png) — The same pinned source editor has moved to its second real popup; the source window retires through acknowledged close, verified separately in runtime state. The cached read-only fixture stays unchanged and shows no dirty marker.
- [readonly: window-menu-restored-popup](readonly-restored-popup.png) — The twice-moved pinned source remains visible, with its tab and navigation controls intact. The cached read-only source text remains unchanged.
- [readonly: window-menu-tab-light](readonly-tab-light.png) — The main tab menu in transient light Appearance contains both window actions and the retained principal rows with readable labels/icons and no menu clipping. Write rows remain disabled while window navigation is enabled.
- [readonly: window-menu-tab-narrow](readonly-tab-narrow.png) — The complete light tab menu stays within the 420px viewport, including both window actions and the final removal row. Background notes wrap in the narrow split and the status bar wraps; full mobile/split presentation is outside this menu acceptance. Write rows remain disabled while window navigation is enabled.
