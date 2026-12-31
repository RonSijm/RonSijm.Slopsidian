# History presentation and modifier captures, 2026-12-27

This candidate-5 gallery is superseded. Its runtime and resize stress checks passed, but the complete regression run retained two native fixture socket bind failures. See the [final candidate-6 collection](../candidate-6/README.md). These original images are preserved.

These are 18 unmodified actual Slopsidian captures of disposable synthetic local
fixtures. Native uses the real local .NET host; OPFS and cached read-only hosts
use the genuine published WASM application. They are not upstream screenshots,
remote GitHub integration or deployment evidence. Every image was individually
reviewed for readable history rows/icons and contained principal controls. Each
host includes an actual separate popout capture, obtained through its own CDP
target after verifying the exact owned window name and leaf/document identity.
All native windows remained hidden and unfocused with zero show/focus events.

The before/after sequence shows the source's recorded Graph/file menu, its new
independent tab, its file split and its genuine application window. Light mode
is transient renderer Appearance; the narrow state checks only the history
menu. Existing Graph controls, split proportions and full mobile/platform
presentation are outside this acceptance.

Reproduce after building, from the Code checkout with new browser output paths:

```powershell
node tools/smoke.mjs --navigation-controls
node tools/document-actions-web-smoke.mjs --history-menus --output=.runtime/history-branches-opfs-review
node tools/settings-web-smoke.mjs --history-menus --output=.runtime/history-branches-readonly-review
```

The established test hosts enforce hidden background windows. Only this focused
browser history mode opts in to the existing same-origin named-popup policy;
other popup types remain denied. The runtime execution context must allow
local .NET and sandboxed Chromium subprocesses. No OS picker, physical clipboard,
foreground popout input or native-window gesture equivalence is inferred.

[Behavior, tests and remaining inventory](../../../CONTEXT-MENU-INVENTORY.md#history-presentation-and-modified-navigation-2026-12-27).

- [native: history-branch-menu-dark](native-menu-dark.png) — The inactive pinned file pane offers its recorded Graph view title and git-fork icon alongside the actual file titles/icons; the four rows are readable and contained.
- [native: history-branch-tab](native-tab.png) — The actual Ctrl+Enter result is a separate unpinned Graph tab with retained Back/Forward history; the peer remains present. Existing Graph controls and full Graph presentation are outside this acceptance. This native capture shows the initial Building graph state; the popup capture shows its completed synthetic graph.
- [native: history-branch-split-dark](native-split-dark.png) — The actual Ctrl+Alt result is a separate file split beside the pinned source. Narrow fixture columns wrap note text; complete pane proportion/layout parity is separate.
- [native: history-branch-window](native-window.png) — The actual Ctrl+Alt+Shift result is a genuine owned 900x700 popout renderer containing Graph and its navigation controls. The native window remains hidden/unfocused; this is not physical foreground input evidence.
- [native: history-branch-menu-light](native-menu-light.png) — The same four captured titles/icons remain readable in transient light Appearance; no saved theme setting changed.
- [native: history-branch-menu-narrow](native-menu-narrow.png) — The complete file/Graph history menu stays within the 420px viewport. Full mobile, note layout and status-bar presentation are separate scopes.
- [opfs: history-branch-menu-dark](opfs-menu-dark.png) — The inactive pinned file pane offers its recorded Graph view title and git-fork icon alongside the actual file titles/icons; the four rows are readable and contained.
- [opfs: history-branch-tab](opfs-tab.png) — The actual Ctrl+Enter result is a separate unpinned Graph tab with retained Back/Forward history; the peer remains present. Existing Graph controls and full Graph presentation are outside this acceptance.
- [opfs: history-branch-split-dark](opfs-split-dark.png) — The actual Ctrl+Alt result is a separate file split beside the pinned source. Narrow fixture columns wrap note text; complete pane proportion/layout parity is separate.
- [opfs: history-branch-window](opfs-window.png) — The actual Ctrl+Alt+Shift result is a genuine owned 900x700 popout renderer containing Graph and its navigation controls. The native window remains hidden/unfocused; this is not physical foreground input evidence.
- [opfs: history-branch-menu-light](opfs-menu-light.png) — The same four captured titles/icons remain readable in transient light Appearance; no saved theme setting changed.
- [opfs: history-branch-menu-narrow](opfs-menu-narrow.png) — The complete file/Graph history menu stays within the 420px viewport. Full mobile, note layout and status-bar presentation are separate scopes.
- [readonly: history-branch-menu-dark](readonly-menu-dark.png) — The inactive pinned file pane offers its recorded Graph view title and git-fork icon alongside the actual file titles/icons; the four rows are readable and contained.
- [readonly: history-branch-tab](readonly-tab.png) — The actual Ctrl+Enter result is a separate unpinned Graph tab with retained Back/Forward history; the peer remains present. Existing Graph controls and full Graph presentation are outside this acceptance.
- [readonly: history-branch-split-dark](readonly-split-dark.png) — The actual Ctrl+Alt result is a separate file split beside the pinned source. Narrow fixture columns wrap note text; complete pane proportion/layout parity is separate.
- [readonly: history-branch-window](readonly-window.png) — The actual Ctrl+Alt+Shift result is a genuine owned 900x700 popout renderer containing Graph and its navigation controls. The native window remains hidden/unfocused; this is not physical foreground input evidence.
- [readonly: history-branch-menu-light](readonly-menu-light.png) — The same four captured titles/icons remain readable in transient light Appearance; no saved theme setting changed.
- [readonly: history-branch-menu-narrow](readonly-menu-narrow.png) — The complete file/Graph history menu stays within the 420px viewport. Full mobile, note layout and status-bar presentation are separate scopes.
