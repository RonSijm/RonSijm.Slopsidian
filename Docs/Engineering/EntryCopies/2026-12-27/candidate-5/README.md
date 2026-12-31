# Make a copy, 2026-12-27

These 27 unmodified actual Slopsidian images show disposable synthetic local
fixtures. Native uses the local .NET host; OPFS and cached read-only runs use
the published WASM application. They are local captures, not upstream,
remote GitHub integration or deployment evidence. Every original was
individually inspected for readable principal controls/icons and clipping.

The writable runs exercise pointer and keyboard menus, file and folder name
collisions, stored BOM/CRLF and binary bytes, empty descendants, automatic rename,
clean destination reuse, Mod-click, the exact current-file command and real popup
editor/rename ownership. Independent dirty source, hidden, pinned peer and popup
owners retain editor/session/selection/Undo/history identities. Copying saves none
of those drafts. Trusted Undo restores the known fixture text before verified
created-copy removal. The original source/collision bytes, full layout, Recents,
theme and preferences are checked after cleanup. Cached read-only actions remain
disabled; no remote reads or writes are substituted.

All six main/popup application windows remain hidden and unfocused, with zero
show/focus events and acknowledged clean exit. Popup error/rejection listeners run
from creation. This does not claim global OS foreground sampling, physical input,
OS chrome, full mobile presentation or complete upstream parity. The comparison
uses retained default Obsidian 1.15.1 JS inspected statically.

After building, reproduce from the Code checkout with fresh output directories:

```powershell
node tools/smoke.mjs --entry-copy
node tools/document-actions-web-smoke.mjs --entry-copy --output=.runtime/entry-copy-opfs-review
node tools/settings-web-smoke.mjs --entry-copy --output=.runtime/entry-copy-readonly-review
```

The browser test host explicitly permits only owned same-origin named popups.
Local .NET and sandboxed Chromium subprocess execution are required; these checks
open no system folder picker. [Validation](validation.json), [SHA-bound image
manifest](manifest.json) and [behavior and inventory](../../../CONTEXT-MENU-INVENTORY.md#make-a-copy-2026-12-27).

- [native: entry-copy-file-menu-dark](native-file-menu-dark.png) — Actual file menu with the painted files icon and Make a copy row; writable hosts retain the dirty source and pinned peer, and read-only hosts paint the writer disabled.
- [native: entry-copy-file-rename-dark](native-file-rename-dark.png) — The next available Copy source 2.md opens beside the hidden dirty source; only the new basename is selected for rename.
- [native: entry-copy-file-renamed](native-file-renamed.png) — The created file has been renamed through the actual dialog while the independent pinned peer keeps its unsaved draft.
- [native: entry-copy-folder-menu-keyboard](native-folder-menu-keyboard.png) — Shift+F10 opens the actual non-root folder menu with its Make a copy action and existing management rows.
- [native: entry-copy-folder-rename](native-folder-rename.png) — The copied folder selects its full new name; the copied Empty and Nested descendants remain visible in Files.
- [native: entry-copy-binary-rename](native-binary-rename.png) — An unregistered binary receives the new entry rename selection without inventing a renderer or replacing the existing file editor.
- [native: entry-copy-command-palette](native-command-palette.png) — The actual palette exposes Make a copy of the current file under its exact registered command identity.
- [native: entry-copy-modified-file](native-modified-file.png) — Trusted Mod-click creates Copy source 4.md in a further tab while retaining the clean previous copy and independent drafts.
- [native: entry-copy-light](native-light.png) — The real file menu in transient light Appearance mode retains its readable copy row and painted icon.
- [native: entry-copy-narrow](native-narrow.png) — The actual 420px file menu keeps its complete copy row and principal controls inside the viewport; this is a contained-menu check, not full mobile acceptance.
- [native: entry-copy-popup-rename](native-popup-rename.png) — The copied file and basename rename selection belong to the actual popup renderer document; its dirty source tab remains separate.
- [opfs: entry-copy-file-menu-dark](opfs-file-menu-dark.png) — Actual file menu with the painted files icon and Make a copy row; writable hosts retain the dirty source and pinned peer, and read-only hosts paint the writer disabled.
- [opfs: entry-copy-file-rename-dark](opfs-file-rename-dark.png) — The next available Copy source 2.md opens beside the hidden dirty source; only the new basename is selected for rename.
- [opfs: entry-copy-file-renamed](opfs-file-renamed.png) — The created file has been renamed through the actual dialog while the independent pinned peer keeps its unsaved draft.
- [opfs: entry-copy-folder-menu-keyboard](opfs-folder-menu-keyboard.png) — Shift+F10 opens the actual non-root folder menu with its Make a copy action and existing management rows.
- [opfs: entry-copy-folder-rename](opfs-folder-rename.png) — The copied folder selects its full new name; the copied Empty and Nested descendants remain visible in Files.
- [opfs: entry-copy-binary-rename](opfs-binary-rename.png) — An unregistered binary receives the new entry rename selection without inventing a renderer or replacing the existing file editor.
- [opfs: entry-copy-command-palette](opfs-command-palette.png) — The actual palette exposes Make a copy of the current file under its exact registered command identity.
- [opfs: entry-copy-modified-file](opfs-modified-file.png) — Trusted Mod-click creates Copy source 4.md in a further tab while retaining the clean previous copy and independent drafts.
- [opfs: entry-copy-light](opfs-light.png) — The real file menu in transient light Appearance mode retains its readable copy row and painted icon.
- [opfs: entry-copy-narrow](opfs-narrow.png) — The actual 420px file menu keeps its complete copy row and principal controls inside the viewport; this is a contained-menu check, not full mobile acceptance.
- [opfs: entry-copy-popup-rename](opfs-popup-rename.png) — The copied file and basename rename selection belong to the actual popup renderer document; its dirty source tab remains separate.
- [readonly: entry-copy-file-menu-dark](readonly-file-menu-dark.png) — Actual file menu with the painted files icon and Make a copy row; writable hosts retain the dirty source and pinned peer, and read-only hosts paint the writer disabled.
- [readonly: entry-copy-folder-readonly](readonly-folder-readonly.png) — The cached read-only folder menu paints Make a copy disabled while retaining the existing navigation rows.
- [readonly: entry-copy-light](readonly-light.png) — The real file menu in transient light Appearance mode retains its readable copy row and painted icon.
- [readonly: entry-copy-narrow](readonly-narrow.png) — The actual 420px file menu keeps its complete copy row and principal controls inside the viewport; this is a contained-menu check, not full mobile acceptance.
- [readonly: entry-copy-popup-readonly](readonly-popup-readonly.png) — The actual cached read-only popup displays its source note; the current-file copy command remains unavailable.
