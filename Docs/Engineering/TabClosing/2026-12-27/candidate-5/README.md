# Bulk tab closing, 2026-12-27

These are 39 unmodified actual Slopsidian captures of disposable synthetic local
fixtures. Native uses the local .NET host; OPFS and cached read-only collections
use the published WASM application. They are local runs, not upstream captures,
remote GitHub integration or deployment evidence. Every image has an individually
inspected original with readable principal controls/icons and no menu clipping.
The manifest identifies two exact-SHA prior reviewed originals and 37 current
individual inspections.

Each host covers the three tab closing menu rows, real command-palette choices,
pinned survivors, an unrelated popup excluded by the active-window command,
bulk closing inside a popup, and transient light/420px menus. The current theme
and menu owner are real application state. Writable collections pause autosave
and use trusted multiline typing, real saves of intended synthetic targets and
trusted Undo for kept drafts. The reports separately record the eight verified
synthetic target writes restored per writable host. Read-only cached blobs stay
unchanged. Complete original owners, layout, Recents, source bytes and theme
are checked after fixture cleanup.

Popup images come from their exact owned renderer targets; replacement views'
CodeMirror roots are verified against their popup documents before input. Both
actual popups per host close through acknowledged lifecycle paths. Error and
rejection listeners run from popup creation. All nine application windows stay
hidden/unfocused with zero show/focus events. Physical foreground input, OS
chrome, full mobile presentation and complete upstream equivalence remain
outside this collection. The reference is retained default Obsidian 1.15.1
inspected statically, not a new run of the latest upstream version.

Reproduce after building, from the Code checkout with new browser output paths:

```powershell
node tools/smoke.mjs --tab-close-menus
node tools/document-actions-web-smoke.mjs --tab-close-menus --output=.runtime/tab-close-opfs-review
node tools/settings-web-smoke.mjs --tab-close-menus --output=.runtime/tab-close-readonly-review
```

The focused browser mode uses the established owned same-origin named-popup
policy. Local .NET and sandboxed Chromium subprocess execution are required;
these checks open no system folder picker. [Validation](validation.json) and
[behavior and remaining menu inventory](../../../CONTEXT-MENU-INVENTORY.md#bulk-tab-closing-2026-12-27).

- [native: tab-close-after-menu-dark](native-after-menu-dark.png) — Keyboard menu of the hidden offered tab while the peer remains active; Close others, Close tabs after and Close all use painted x icons.
- [native: tab-close-after-result](native-after-result.png) — After closing the later unpinned tabs, the offered owner and pinned sibling remain beside the other panes.
- [native: tab-close-others-menu-dark](native-others-menu-dark.png) — Pointer menu of the original hidden owner, with the three conditional bulk actions in the Close section.
- [native: tab-close-all-menu-dark](native-all-menu-dark.png) — Keyboard menu before Close all; pinned tabs are excluded from the offered target set.
- [native: tab-close-pinned-result](native-pinned-result.png) — Close all leaves the pinned tab in its original group and the separate peer pane present. The kept synthetic draft is visible.
- [native: tab-close-command-group-others](native-command-group-others.png) — The actual command palette offers Close others in tab group for the active owner.
- [native: tab-close-command-group](native-command-group.png) — The actual command palette offers Close this tab group.
- [native: tab-close-command-window](native-command-window.png) — The actual command palette offers Close all other tabs, whose scope is the active window.
- [native: tab-close-foreign-window](native-foreign-window.png) — The separate foreign popup remains open after the main-window command; its synthetic note is outside the action scope. The kept synthetic draft is visible.
- [native: tab-close-popup-menu](native-popup-menu.png) — The same bulk-close rows and x icons appear in the actual popup tab menu.
- [native: tab-close-popup-pinned](native-popup-pinned.png) — Close all inside the popup leaves its pinned note and tab intact. The kept synthetic draft is visible.
- [native: tab-close-light](native-light.png) — Transient light Appearance on a visible tab exposes the three bulk actions alongside its existing pane/file actions.
- [native: tab-close-narrow](native-narrow.png) — At 420px, the entire tab menu and all three bulk rows are contained; the narrow source columns do not establish full mobile layout parity.
- [opfs: tab-close-after-menu-dark](opfs-after-menu-dark.png) — Keyboard menu of the hidden offered tab while the peer remains active; Close others, Close tabs after and Close all use painted x icons.
- [opfs: tab-close-after-result](opfs-after-result.png) — After closing the later unpinned tabs, the offered owner and pinned sibling remain beside the other panes.
- [opfs: tab-close-others-menu-dark](opfs-others-menu-dark.png) — Pointer menu of the original hidden owner, with the three conditional bulk actions in the Close section.
- [opfs: tab-close-all-menu-dark](opfs-all-menu-dark.png) — Keyboard menu before Close all; pinned tabs are excluded from the offered target set.
- [opfs: tab-close-pinned-result](opfs-pinned-result.png) — Close all leaves the pinned tab in its original group and the separate peer pane present. The kept synthetic draft is visible.
- [opfs: tab-close-command-group-others](opfs-command-group-others.png) — The actual command palette offers Close others in tab group for the active owner.
- [opfs: tab-close-command-group](opfs-command-group.png) — The actual command palette offers Close this tab group.
- [opfs: tab-close-command-window](opfs-command-window.png) — The actual command palette offers Close all other tabs, whose scope is the active window.
- [opfs: tab-close-foreign-window](opfs-foreign-window.png) — The separate foreign popup remains open after the main-window command; its synthetic note is outside the action scope. The kept synthetic draft is visible.
- [opfs: tab-close-popup-menu](opfs-popup-menu.png) — The same bulk-close rows and x icons appear in the actual popup tab menu.
- [opfs: tab-close-popup-pinned](opfs-popup-pinned.png) — Close all inside the popup leaves its pinned note and tab intact. The kept synthetic draft is visible.
- [opfs: tab-close-light](opfs-light.png) — Transient light Appearance on a visible tab exposes the three bulk actions alongside its existing pane/file actions.
- [opfs: tab-close-narrow](opfs-narrow.png) — At 420px, the entire tab menu and all three bulk rows are contained; the narrow source columns do not establish full mobile layout parity.
- [readonly: tab-close-after-menu-dark](readonly-after-menu-dark.png) — Keyboard menu of the hidden offered tab while the peer remains active; Close others, Close tabs after and Close all use painted x icons. Cached read-only synthetic note.
- [readonly: tab-close-after-result](readonly-after-result.png) — After closing the later unpinned tabs, the offered owner and pinned sibling remain beside the other panes. Cached read-only synthetic note.
- [readonly: tab-close-others-menu-dark](readonly-others-menu-dark.png) — Pointer menu of the original hidden owner, with the three conditional bulk actions in the Close section. Cached read-only synthetic note.
- [readonly: tab-close-all-menu-dark](readonly-all-menu-dark.png) — Keyboard menu before Close all; pinned tabs are excluded from the offered target set. Cached read-only synthetic note.
- [readonly: tab-close-pinned-result](readonly-pinned-result.png) — Close all leaves the pinned tab in its original group and the separate peer pane present. Cached read-only synthetic note.
- [readonly: tab-close-command-group-others](readonly-command-group-others.png) — The actual command palette offers Close others in tab group for the active owner. Cached read-only synthetic note.
- [readonly: tab-close-command-group](readonly-command-group.png) — The actual command palette offers Close this tab group. Cached read-only synthetic note.
- [readonly: tab-close-command-window](readonly-command-window.png) — The actual command palette offers Close all other tabs, whose scope is the active window. Cached read-only synthetic note.
- [readonly: tab-close-foreign-window](readonly-foreign-window.png) — The separate foreign popup remains open after the main-window command; its synthetic note is outside the action scope. Cached read-only synthetic note.
- [readonly: tab-close-popup-menu](readonly-popup-menu.png) — The same bulk-close rows and x icons appear in the actual popup tab menu. Cached read-only synthetic note.
- [readonly: tab-close-popup-pinned](readonly-popup-pinned.png) — Close all inside the popup leaves its pinned note and tab intact. Cached read-only synthetic note.
- [readonly: tab-close-light](readonly-light.png) — Transient light Appearance on a visible tab exposes the three bulk actions alongside its existing pane/file actions. Cached read-only synthetic note.
- [readonly: tab-close-narrow](readonly-narrow.png) — At 420px, the entire tab menu and all three bulk rows are contained; the narrow source columns do not establish full mobile layout parity. Cached read-only synthetic note.
