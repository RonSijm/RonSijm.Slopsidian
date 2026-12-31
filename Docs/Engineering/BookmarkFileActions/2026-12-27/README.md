# Contextual bookmark captures, 2026-12-27

These are unmodified actual Slopsidian captures of disposable synthetic local
fixtures. Native uses the real local .NET host; OPFS and cached read-only runs
use the genuine published WASM application. They are not upstream screenshots,
proof of remote GitHub integration or deployment. Light mode is a transient
renderer Appearance fixture. All 17 images were individually inspected for
readable controls, icons, labels and viewport containment. Disabled write rows
are intentionally subdued. The adjacent manifest records exact hashes/dimensions.

The before/after state is visible in each writable host: the initial dark menu
has Bookmark and no indicator on its target; after saving, the header has a
filled indicator and the light menu offers Edit bookmark. Native menus include
host-specific actions; the cached read-only host keeps write actions disabled.

From the Code checkout, reproduce in new output directories after building:

```powershell
node tools/smoke.mjs --navigation-controls --bookmark-file-actions
node tools/document-actions-web-smoke.mjs --bookmark-file-actions --output=.runtime/bookmark-file-opfs-review
node tools/settings-web-smoke.mjs --bookmark-file-actions --output=.runtime/bookmark-file-readonly-review
```

All three commands enforce hidden background windows. The runtime execution
context must support sandboxed Chromium and local .NET subprocesses. No OS
folder picker, physical clipboard, foreground/popout input or complete mobile
parity is inferred. Writable runs use reviewed product removals to restore
logical original bookmarks, then restore only acknowledged synthetic fixture
configuration bytes through the real storage port and reload the provider.

[Behavior, validation and remaining scope](../../CONTEXT-MENU-INVENTORY.md).

- [native: bookmark-file-menu-dark](native-menu-dark.png) — The pinned inactive saved-file tab offers one Bookmark row with a painted icon; the peer remains active and its existing bookmark indicator is filled.
- [native: bookmark-file-add-dialog](native-add-dialog.png) — The actual Add dialog fixes the offered file path and uses the existing Pinned group; every field and the save control is readable and contained.
- [native: bookmark-file-header-edit](native-header-edit.png) — The filled header indicator opens Edit for the original file and retains its title; both saved-file indicators remain visible behind the modal.
- [native: bookmark-file-folder-dialog](native-folder-dialog.png) — The Files folder context opens a title-focused folder dialog with the selected folder fixed as its target.
- [native: bookmark-file-menu-light](native-menu-light.png) — The actual light-mode menu retains its painted bookmark icon and correct Edit action, or a disabled Add action on the read-only host.
- [native: bookmark-file-narrow](native-narrow.png) — The actual 420px viewport contains the complete Edit dialog, or the disabled bookmark menu on the read-only host; full mobile/status-bar parity is outside this scope.
- [opfs: bookmark-file-menu-dark](opfs-menu-dark.png) — The pinned inactive saved-file tab offers one Bookmark row with a painted icon; the peer remains active and its existing bookmark indicator is filled.
- [opfs: bookmark-file-add-dialog](opfs-add-dialog.png) — The actual Add dialog fixes the offered file path and uses the existing Pinned group; every field and the save control is readable and contained.
- [opfs: bookmark-file-header-edit](opfs-header-edit.png) — The filled header indicator opens Edit for the original file and retains its title; both saved-file indicators remain visible behind the modal.
- [opfs: bookmark-file-folder-dialog](opfs-folder-dialog.png) — The Files folder context opens a title-focused folder dialog with the selected folder fixed as its target.
- [opfs: bookmark-file-menu-light](opfs-menu-light.png) — The actual light-mode menu retains its painted bookmark icon and correct Edit action, or a disabled Add action on the read-only host.
- [opfs: bookmark-file-narrow](opfs-narrow.png) — The actual 420px viewport contains the complete Edit dialog, or the disabled bookmark menu on the read-only host; full mobile/status-bar parity is outside this scope.
- [readonly: bookmark-file-menu-dark](readonly-menu-dark.png) — The pinned inactive saved-file tab offers one Bookmark row with a painted icon; the peer remains active and its existing bookmark indicator is filled.
- [readonly: bookmark-file-readonly](readonly-readonly.png) — Keyboard-opened file actions visibly disable Bookmark for the real cached read-only vault; its existing saved-file header indicator is also disabled.
- [readonly: bookmark-file-folder-readonly](readonly-folder-readonly.png) — The real cached read-only folder menu visibly disables Bookmark alongside its other write actions, while navigation remains available.
- [readonly: bookmark-file-menu-light](readonly-menu-light.png) — The actual light-mode menu retains its painted bookmark icon and correct Edit action, or a disabled Add action on the read-only host.
- [readonly: bookmark-file-narrow](readonly-narrow.png) — The actual 420px viewport contains the complete Edit dialog, or the disabled bookmark menu on the read-only host; full mobile/status-bar parity is outside this scope.
