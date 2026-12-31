# Native file actions

Verified bounded delivery for Beads `Slopsidian-v16.14.18`. These unmodified screenshots show the actual local application with explicitly synthetic notes in hidden/offscreen/unfocused windows. They are local runs, not deployment or third-party integration evidence. Earlier failed attempts are retained and unaccepted.

Native files offer **Open in default app**; native files, folders and the vault root offer **Show in system explorer** (**Reveal in Finder** on macOS). The vault switcher adds a compact root menu with Copy path and supports Shift+F10. Current-file commands use the actual active file. Public `App.openWithDefaultApp(path, explicit)` and `App.showInFolder(path)` accept current-vault relative paths (empty means root for reveal). Unregistered file types use the OS default handler before allocating or changing a renderer.

Menu preparation does not activate a pane, save a draft or read note bytes. Actions capture file/vault/adapter, parent/stat/provider and optional leaf/view/pin/group/tree/document/window identity. The desktop validates the authenticated selected vault and ordinary filesystem components, then binds a short-lived single-use prepared ticket to the actual local sender/frame. Foreign, closing/navigated, stale, expired/reused or replaced targets are refused; links/junctions and unsafe paths are rejected. Validation precedes the final OS handoff; this does not promise atomic exclusion of external filesystem changes after validation.

**Explicit delivery boundaries:** the final Electron shell.openPath/showItemInFolder calls are recorded instead of launching apps/Explorer. Root clipboard delivery is recorded instead of changing the physical clipboard. The application/backend/filesystem/owner checks are real. A smoke boundary delays acknowledgement of an actually prepared ticket; changing its source pin cancels it with zero OS handoffs. A synthetic final OS refusal propagates, and a fresh action retries successfully. Physical default associations, OS delivery, macOS/Linux behavior and clipboard permissions are not claimed as exercised.

The writable OPFS and cached read-only runs use their genuine adapters and storage; native rows are absent, native commands are unavailable and public native APIs refuse. Existing browsing remains usable. Strict original and owned editor/session/CodeMirror document/selection/Undo/history/frame identities, note bytes, theme, recents and full workspace layout are checked and restored. Only owned fixtures are released.

The comparison contract is the retained default **Obsidian 1.15.1** app.js (SHA256 31c39502ad7ca49b003ea3fb2fef5889b00160c0290e548e3cc5c6506b8c4d31), not a fresh latest-upstream runtime comparison. Wider menu/private/platform acceptance remains open in Beads.

Source fingerprint: `a06f041edf5254e4161f296606086bd7c98222f6b76e6656f23c52ad8e10c761` (1196 inputs). Five build/check steps; 5810 default tests across 296 modules +49 GitHub tests; 81 focused tests; 70 actual UI checks in 6 created hidden windows, zero show/focus events. See [validation](validation.json) and [image manifest](manifest.json).

Reproduce locally from Code with the current Node and .runtime/dotnet on PATH: run `node .runtime/ui-native-file-actions-2026-12-28/run.mjs build candidate-N`, then `native`, `opfs`, `readonly` and `tests` using fresh candidate directories. Native smoke always requests background mode; the wrapper enables only the declared final delivery recorder. Before captures come from candidate-0 and its retained pre-product build/catalog; do not run baseline assertions against current product sources.

## before: native-file-before-note

Actual synthetic local pre-product native state; inspected for readability, painted icons and menu clipping.

![native-file-before-note](before-native-file-before-note.png)

## before: native-file-before-folder

Actual synthetic local pre-product native state; inspected for readability, painted icons and menu clipping.

![native-file-before-folder](before-native-file-before-folder.png)

## before: native-file-before-root

Actual synthetic local pre-product native state; inspected for readability, painted icons and menu clipping.

![native-file-before-root](before-native-file-before-root.png)

## before: native-file-before-popup

Actual synthetic local pre-product native state; inspected for readability, painted icons and menu clipping.

![native-file-before-popup](before-native-file-before-popup.png)

## native: native-file-note-dark

Actual synthetic local native state; inspected for readability, painted icons and menu clipping.

![native-file-note-dark](native-native-file-note-dark.png)

## native: native-file-folder-dark

Actual synthetic local native state; inspected for readability, painted icons and menu clipping.

![native-file-folder-dark](native-native-file-folder-dark.png)

## native: native-file-root-dark

Actual synthetic local native state; inspected for readability, painted icons and menu clipping.

![native-file-root-dark](native-native-file-root-dark.png)

## native: native-file-queued-owner

Actual synthetic local native state; inspected for readability, painted icons and menu clipping.

![native-file-queued-owner](native-native-file-queued-owner.png)

## native: native-file-popup-dark

Actual synthetic local native state; inspected for readability, painted icons and menu clipping.

![native-file-popup-dark](native-native-file-popup-dark.png)

## native: native-file-hidden-tab

Actual synthetic local native state; inspected for readability, painted icons and menu clipping.

![native-file-hidden-tab](native-native-file-hidden-tab.png)

## native: native-file-note-light

Actual synthetic local native state; inspected for readability, painted icons and menu clipping.

![native-file-note-light](native-native-file-note-light.png)

## native: native-file-note-narrow

Actual synthetic local native state; inspected for readability, painted icons and menu clipping.

![native-file-note-narrow](native-native-file-note-narrow.png)

## opfs: native-file-unavailable-browser-writable-opfs

Actual synthetic local opfs state; inspected for readability, painted icons and menu clipping.

![native-file-unavailable-browser-writable-opfs](opfs-native-file-unavailable-browser-writable-opfs.png)

## opfs: native-file-folder-browser-writable-opfs

Actual synthetic local opfs state; inspected for readability, painted icons and menu clipping.

![native-file-folder-browser-writable-opfs](opfs-native-file-folder-browser-writable-opfs.png)

## opfs: native-file-popup-browser-writable-opfs

Actual synthetic local opfs state; inspected for readability, painted icons and menu clipping.

![native-file-popup-browser-writable-opfs](opfs-native-file-popup-browser-writable-opfs.png)

## opfs: native-file-hidden-tab

Actual synthetic local opfs state; inspected for readability, painted icons and menu clipping.

![native-file-hidden-tab](opfs-native-file-hidden-tab.png)

## opfs: native-file-note-light

Actual synthetic local opfs state; inspected for readability, painted icons and menu clipping.

![native-file-note-light](opfs-native-file-note-light.png)

## opfs: native-file-note-narrow

Actual synthetic local opfs state; inspected for readability, painted icons and menu clipping.

![native-file-note-narrow](opfs-native-file-note-narrow.png)

## readonly: native-file-unavailable-browser-cached-readonly

Actual synthetic local readonly state; inspected for readability, painted icons and menu clipping.

![native-file-unavailable-browser-cached-readonly](readonly-native-file-unavailable-browser-cached-readonly.png)

## readonly: native-file-folder-browser-cached-readonly

Actual synthetic local readonly state; inspected for readability, painted icons and menu clipping.

![native-file-folder-browser-cached-readonly](readonly-native-file-folder-browser-cached-readonly.png)

## readonly: native-file-popup-browser-cached-readonly

Actual synthetic local readonly state; inspected for readability, painted icons and menu clipping.

![native-file-popup-browser-cached-readonly](readonly-native-file-popup-browser-cached-readonly.png)

## readonly: native-file-hidden-tab

Actual synthetic local readonly state; inspected for readability, painted icons and menu clipping.

![native-file-hidden-tab](readonly-native-file-hidden-tab.png)

## readonly: native-file-note-light

Actual synthetic local readonly state; inspected for readability, painted icons and menu clipping.

![native-file-note-light](readonly-native-file-note-light.png)

## readonly: native-file-note-narrow

Actual synthetic local readonly state; inspected for readability, painted icons and menu clipping.

![native-file-note-narrow](readonly-native-file-note-narrow.png)
