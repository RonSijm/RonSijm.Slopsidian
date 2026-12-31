# Graph and Canvas image menus, 2026-12-27

These 33 unmodified actual application screenshots and six actual PNG outputs
show disposable synthetic local Slopsidian fixtures. Native uses the local .NET
host; OPFS and cached read-only use the published WASM application. They are local
evidence. The comparison uses retained default Obsidian 1.15.1 JavaScript inspected
statically, without a fresh latest-upstream runtime comparison.

All 39 images were individually opened and inspected. Dark/light, pointer/keyboard,
permission denial, hidden tabs, 420px menu containment and real popup documents
are represented. Existing Canvas review text puts preview and download below the
fold; these upper-control captures retain that visible scroll/presentation limit.
The actual downloaded PNGs show the lower workflow's output. Advanced review-copy
presentation, richer export fidelity and broader UI/UX work remain in Beads.

Graph SVG capture, PNG encoding/decoding, dimensions, transparency and group-alpha
pixels are actual. Only navigator.clipboard.write is replaced by a declared
recording, denial and delayed-acknowledgement boundary. The user's system clipboard
is never read or overwritten. Canvas downloads are real files in owned output
directories through CDP, opening no native picker. Its browser pane action is an
explicit extension to the retained desktop-only reference row.

Each host passes seven image-menu checks. Independent editors, dirty text,
selection/Undo/history, pin/group/root/document identity, original files, full
layout, Recents, theme and preferences are preserved/restored. Known Markdown
drafts use trusted typing and Undo; known Canvas drafts use its normal data/dirty
notification without scheduling a save. All six main/popup application windows
remain hidden and unfocused with zero show/focus events and clean acknowledged
shutdown. Popup error/rejection listeners run from creation.

After all build/check steps, reproduce in the Code checkout with fresh outputs:

```powershell
node tools/smoke.mjs --view-image-menus
node tools/document-actions-web-smoke.mjs --view-image-menus --output=.runtime/view-image-opfs-review
node tools/settings-web-smoke.mjs --view-image-menus --output=.runtime/view-image-readonly-review
```

The browser host permits only owned named same-origin popups. Launching the local
.NET/Chromium subprocesses requires a suitable host execution context. Renderer
CDP input is not physical OS input or full mobile/device acceptance.
[Validation](validation.json), [SHA-bound images](manifest.json),
[behavior and inventory](../../../CONTEXT-MENU-INVENTORY.md#graph-and-canvas-image-menus-2026-12-27).

- [native: view-image-graph-menu-dark](native-graph-menu-dark.png) — Actual dark Graph tab menu with its painted image icon and Copy screenshot action; the visible graph and independent note panes retain their owners.
- [native: view-image-copy-result](native-copy-result.png) — The menu closes and the original graph reports clipboard acknowledgement through the declared recording boundary; the system clipboard is untouched.
- [native: view-image-clipboard-error](native-clipboard-error.png) — A declared permission denial appears in the graph and its notice; the existing graph and source owners remain visible.
- [native: view-image-hidden-graph](native-hidden-graph.png) — The genuinely hidden Graph tab offers ordinary tab actions and omits the screenshot pane hook; the earlier late-acknowledgement notice reports the completed copy honestly.
- [native: view-image-local-menu-light](native-local-menu-light.png) — The actual keyboard Local graph menu in light Appearance at Chromium 2× scaling keeps Copy screenshot enabled, including for a cached read-only center node.
- [native: view-image-canvas-menu](native-canvas-menu.png) — The actual Canvas tab menu paints Export as image for its offered board. Writable hosts show the known unsaved board and note drafts; cached read-only retains export while writers are disabled.
- [native: view-image-canvas-review](native-canvas-review.png) — The existing scrollable Canvas image review opens on PNG, showing its upper format/dimension/content controls. Preview and download controls are further down the dialog; the actual downloaded PNG is shown separately. Reducing the existing long explanatory prose remains a presentation follow-up.
- [native: view-image-narrow](native-narrow.png) — At 420px, the entire Canvas context menu and Export as image row fit inside the viewport. The retained three-pane desktop fixture is intentionally narrow; this does not accept a complete mobile workspace.
- [native: view-image-popup-graph-menu](native-popup-graph-menu.png) — The real popup renderer owns the Graph menu, current computed paint and Copy screenshot action. Its controls and graph are readable within the popup.
- [native: view-image-popup-canvas-menu](native-popup-canvas-menu.png) — The actual popup Canvas offers Export as image for its own file while retaining independent main-window owners.
- [native: view-image-popup-canvas-review](native-popup-canvas-review.png) — The PNG review belongs to the actual popup document. Upper choices are readable inside its scrollable dialog; the lower preview/actions remain accessible by scrolling. Existing explanatory density remains a follow-up.
- [native: output-global-transparent](native-output-global-transparent.png) — Unmodified actual transparent PNG captured from the rendered Graph, with the current camera, labels, links and translucent green group. Transparent pixels may appear black in an image viewer; decoded alpha is verified separately.
- [native: output-view-image-canvas](native-output-view-image-canvas.png) — Unmodified actual downloaded Canvas PNG: two literal text cards and their labelled connection. Writable hosts include the known unsaved card text; the cached read-only host uses its saved board. This uses the existing independent exporter rather than upstream pixel reproduction.
- [opfs: view-image-graph-menu-dark](opfs-graph-menu-dark.png) — Actual dark Graph tab menu with its painted image icon and Copy screenshot action; the visible graph and independent note panes retain their owners.
- [opfs: view-image-copy-result](opfs-copy-result.png) — The menu closes and the original graph reports clipboard acknowledgement through the declared recording boundary; the system clipboard is untouched.
- [opfs: view-image-clipboard-error](opfs-clipboard-error.png) — A declared permission denial appears in the graph and its notice; the existing graph and source owners remain visible.
- [opfs: view-image-hidden-graph](opfs-hidden-graph.png) — The genuinely hidden Graph tab offers ordinary tab actions and omits the screenshot pane hook; the earlier late-acknowledgement notice reports the completed copy honestly.
- [opfs: view-image-local-menu-light](opfs-local-menu-light.png) — The actual keyboard Local graph menu in light Appearance at Chromium 2× scaling keeps Copy screenshot enabled, including for a cached read-only center node.
- [opfs: view-image-canvas-menu](opfs-canvas-menu.png) — The actual Canvas tab menu paints Export as image for its offered board. Writable hosts show the known unsaved board and note drafts; cached read-only retains export while writers are disabled.
- [opfs: view-image-canvas-review](opfs-canvas-review.png) — The existing scrollable Canvas image review opens on PNG, showing its upper format/dimension/content controls. Preview and download controls are further down the dialog; the actual downloaded PNG is shown separately. Reducing the existing long explanatory prose remains a presentation follow-up.
- [opfs: view-image-narrow](opfs-narrow.png) — At 420px, the entire Canvas context menu and Export as image row fit inside the viewport. The retained three-pane desktop fixture is intentionally narrow; this does not accept a complete mobile workspace.
- [opfs: view-image-popup-graph-menu](opfs-popup-graph-menu.png) — The real popup renderer owns the Graph menu, current computed paint and Copy screenshot action. Its controls and graph are readable within the popup.
- [opfs: view-image-popup-canvas-menu](opfs-popup-canvas-menu.png) — The actual popup Canvas offers Export as image for its own file while retaining independent main-window owners.
- [opfs: view-image-popup-canvas-review](opfs-popup-canvas-review.png) — The PNG review belongs to the actual popup document. Upper choices are readable inside its scrollable dialog; the lower preview/actions remain accessible by scrolling. Existing explanatory density remains a follow-up.
- [opfs: output-global-transparent](opfs-output-global-transparent.png) — Unmodified actual transparent PNG captured from the rendered Graph, with the current camera, labels, links and translucent green group. Transparent pixels may appear black in an image viewer; decoded alpha is verified separately.
- [opfs: output-view-image-canvas](opfs-output-view-image-canvas.png) — Unmodified actual downloaded Canvas PNG: two literal text cards and their labelled connection. Writable hosts include the known unsaved card text; the cached read-only host uses its saved board. This uses the existing independent exporter rather than upstream pixel reproduction.
- [readonly: view-image-graph-menu-dark](readonly-graph-menu-dark.png) — Actual dark Graph tab menu with its painted image icon and Copy screenshot action; the visible graph and independent note panes retain their owners.
- [readonly: view-image-copy-result](readonly-copy-result.png) — The menu closes and the original graph reports clipboard acknowledgement through the declared recording boundary; the system clipboard is untouched.
- [readonly: view-image-clipboard-error](readonly-clipboard-error.png) — A declared permission denial appears in the graph and its notice; the existing graph and source owners remain visible.
- [readonly: view-image-hidden-graph](readonly-hidden-graph.png) — The genuinely hidden Graph tab offers ordinary tab actions and omits the screenshot pane hook; the earlier late-acknowledgement notice reports the completed copy honestly.
- [readonly: view-image-local-menu-light](readonly-local-menu-light.png) — The actual keyboard Local graph menu in light Appearance at Chromium 2× scaling keeps Copy screenshot enabled, including for a cached read-only center node.
- [readonly: view-image-canvas-menu](readonly-canvas-menu.png) — The actual Canvas tab menu paints Export as image for its offered board. Writable hosts show the known unsaved board and note drafts; cached read-only retains export while writers are disabled.
- [readonly: view-image-canvas-review](readonly-canvas-review.png) — The existing scrollable Canvas image review opens on PNG, showing its upper format/dimension/content controls. Preview and download controls are further down the dialog; the actual downloaded PNG is shown separately. Reducing the existing long explanatory prose remains a presentation follow-up.
- [readonly: view-image-narrow](readonly-narrow.png) — At 420px, the entire Canvas context menu and Export as image row fit inside the viewport. The retained three-pane desktop fixture is intentionally narrow; this does not accept a complete mobile workspace.
- [readonly: view-image-popup-graph-menu](readonly-popup-graph-menu.png) — The real popup renderer owns the Graph menu, current computed paint and Copy screenshot action. Its controls and graph are readable within the popup.
- [readonly: view-image-popup-canvas-menu](readonly-popup-canvas-menu.png) — The actual popup Canvas offers Export as image for its own file while retaining independent main-window owners.
- [readonly: view-image-popup-canvas-review](readonly-popup-canvas-review.png) — The PNG review belongs to the actual popup document. Upper choices are readable inside its scrollable dialog; the lower preview/actions remain accessible by scrolling. Existing explanatory density remains a follow-up.
- [readonly: output-global-transparent](readonly-output-global-transparent.png) — Unmodified actual transparent PNG captured from the rendered Graph, with the current camera, labels, links and translucent green group. Transparent pixels may appear black in an image viewer; decoded alpha is verified separately.
- [readonly: output-view-image-canvas](readonly-output-view-image-canvas.png) — Unmodified actual downloaded Canvas PNG: two literal text cards and their labelled connection. Writable hosts include the known unsaved card text; the cached read-only host uses its saved board. This uses the existing independent exporter rather than upstream pixel reproduction.
