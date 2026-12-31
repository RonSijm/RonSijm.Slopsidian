# Web viewer pane menus, 2026-12-28

Actual local native application with disposable synthetic data. All 19 original
images were individually opened and checked for readable text, controls and
clipping: 17 current captures and two labelled pre-change captures. Source:
8d735242cea74cabf1f6df657e48cd5e86bf448dd4c125d10dc3e3d4c04124b9. Separate before/after runs use different viewport/fixture layouts and
are not a simultaneous upstream comparison or deployment evidence.

The visible pane header and shared ellipsis now expose Save to vault, Find...,
Open in default browser, Zoom in, Reset zoom and Zoom out with painted icons.
Visible inactive main/popup tabs offer their own page actions; hidden tabs keep
ordinary tab actions. Existing command IDs stay unchanged; Save/zoom command
labels and glyphs follow the menu. The retained upstream global Zoom out command
uses the zoom-in glyph; this implementation keeps the matching zoom-out glyph.

Capability checking reads no page, opens/focuses nothing and sends no native IPC.
Each action retains and rechecks the offered native page URL/navigation/zoom,
provider, vault/root/adapter, view/document/window and tree/parent/pin/group.
Queued or retired owners refuse rather than redirect. Actual Find locates the
two native page matches. Actual 110% zoom is measured in native devicePixelRatio
and acknowledged native getZoomFactor, and reset restores 100%.

Article reviews use actual isolated local extraction and the offered document.
Main and popup Cancel create no note. A real popup Save creates the exact reviewed
UTF-8 Markdown and opens the actual note in the source popup group. Its raw byte
readback is retained as [created-article.md](created-article.md). The independently
typed peer keeps its exact editor/session/CodeMirror document, history, text
and selection. Intentional light/dark theme switches reconfigure EditorState;
both transitions preserve document, selection, Undo/Redo depth and history identity.
Original stored peer bytes remain unchanged. Actual
note creation, editor readiness and exact owned native window release are awaited
separately. Full layout/Recents/theme/preferences and source ownership restore.
Disposable split creation materializes an absent dimension; only that verified
100% fixture dimension and known last-file choice are restored before full-layout
equality. No original user pane is reconstructed to make that check pass.

The shared popup stylesheet mirror now retains unchanged linked stylesheet nodes
and their loaded CSSStyleSheet objects while inline styles are added or updated.
The previous remove/recreate loop unloaded the actual core sheet; the failing
native continuity probe is retained in candidate-19. With the fix, the same
link/sheet remains loaded through both updates, and the light narrow menu and
subsequent real popup Save work. Five focused DOM-port tests cover updates,
add/remove ordering, same-URL replacement, real URL changes and duplicate links;
the native probe independently checks actual loaded browser objects. This closes
only child Slopsidian-7re.8.1; broader popup behavior in Slopsidian-7re.8 stays open.

The smoke-only hidden host now gives native Web guests genuine offscreen rendering
and disables their background throttling. Its regular-launch behavior and sandbox,
node isolation, permissions and network policy remain. This fixes the observed
background native scale remaining at 2.5 despite an acknowledged 110% setting;
the actual final guest reaches 2.75 and returns to 2.5 without showing a window.
The source and popup stay hidden/unfocused with zero native show/focus. Popup
error monitoring begins at creation; logs and acknowledged shutdown remain clean.

Validation passes five build/check steps, 5711 default tests across 292 modules,
49 separate GitHub tests and 64 native UI checks, including ten new Web menu
checks. Focused Web viewer/clip/Reader/zoom/popup regressions pass 158/158 across 12 modules.
The independent OPFS acceptance read/inventory port now shares the existing vault
write lock (Slopsidian-2d4), preventing a File snapshot from racing a later automatic
workspace write. Four deterministic serialized-helper concurrency tests cover it;
the original strict complete byte/layout/inventory/Recents checks remain intact.
The previous 36-UI-check run with a failed final readback is retained unaccepted.
Published-WASM popup/menu regressions also pass: 36 checks on writable OPFS and
34 on a read-only ZIP, each using three hidden windows with zero show/focus. Reproduce from
Code in an environment able to start the installed native host and Chromium:

```powershell
node tools/smoke.mjs --web-pane-menus
```

See [actual observations](validation.json), including the exact OPFS persistence/
cleanup and acknowledged shutdown results, and [image identities](manifest.json).
The evidence receipt is Code/.runtime/evidence/web-pane-menus-validated-2026-12-28/receipt.json.
Earlier failed fixture, scale and readiness attempts remain retained and unaccepted.
Beads tracks the current remaining work; broader parents stay open.

- Retained default 1.15.1 static reference, not a fresh latest-upstream runtime or pixel-equivalence comparison.
- The existing independent native viewer and extra toolbar remain; complete upstream chrome, private APIs and native platform gestures stay open.
- WASM intentionally has no native Web viewer provider. This feature has genuine native application evidence, not invented cross-host acceptance.
- External-browser dispatch alone stops at a declared recording boundary; no OS browser, clipboard or native picker is accessed.
- The native WebContentsView bitmap is captured separately: app-host CDP images show the reserved guest area rather than compositing guest pixels.
- Unchanged linked CSS stays loaded across inline-style updates; real URL or source-order changes retain normal asynchronous loading behavior. This is not atomic loading for arbitrary theme replacements.
- All windows and native guests are hidden/offscreen; narrow screenshots use CDP viewport emulation, not a physical mobile device or native-window resize; no deployment or remote integration acceptance.

## before: web-pane-baseline-header

Actual local pre-change Web viewer. Its header is hidden and the real tab menu omits all six reference page actions. The application source matches the preceding accepted source; the added test harness is distinct. Synthetic local capture.

![web-pane-baseline-header](before-web-pane-baseline-header.png)

## before: web-pane-baseline-tab-menu

Actual local pre-change Web viewer. Its header is hidden and the real tab menu omits all six reference page actions. The application source matches the preceding accepted source; the added test harness is distinct. Synthetic local capture.

![web-pane-baseline-tab-menu](before-web-pane-baseline-tab-menu.png)

## native: web-pane-main-inactive-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-inactive-menu](native-web-pane-main-inactive-menu.png)

## native: web-pane-main-header-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-header-menu](native-web-pane-main-header-menu.png)

## native: web-pane-main-zoom-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-zoom-menu](native-web-pane-main-zoom-menu.png)

## native: web-pane-main-zoomed

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-zoomed](native-web-pane-main-zoomed.png)

## native: web-pane-native-page-zoomed

Actual sandboxed native guest bitmap after native 110% zoom. This is the separate WebContentsView target; the app-host CDP screenshots show its reserved surface rather than compositing guest pixels. Synthetic local capture.

![web-pane-native-page-zoomed](native-web-pane-native-page-zoomed.png)

## native: web-pane-main-reset-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-reset-menu](native-web-pane-main-reset-menu.png)

## native: web-pane-main-find-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-find-menu](native-web-pane-main-find-menu.png)

## native: web-pane-main-find

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-find](native-web-pane-main-find.png)

## native: web-pane-main-external-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-external-menu](native-web-pane-main-external-menu.png)

## native: web-pane-main-save-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-main-save-menu](native-web-pane-main-save-menu.png)

## native: web-pane-main-article-review

Actual offered article Markdown review in its captured main/popup document. Preparation uses the real local isolated extraction pipeline; Cancel preserves the independent draft and creates no note. Synthetic local capture.

![web-pane-main-article-review](native-web-pane-main-article-review.png)

## native: web-pane-popup-inactive-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-popup-inactive-menu](native-web-pane-popup-inactive-menu.png)

## native: web-pane-popup-article-review

Actual offered article Markdown review in its captured main/popup document. Preparation uses the real local isolated extraction pipeline; Cancel preserves the independent draft and creates no note. Synthetic local capture.

![web-pane-popup-article-review](native-web-pane-popup-article-review.png)

## native: web-pane-popup-light-narrow-menu

Actual emulated 420×560 light popup viewport menu, opened with Shift+F10. This is a bounded narrow layout check; full mobile/platform acceptance remains open. Synthetic local capture.

![web-pane-popup-light-narrow-menu](native-web-pane-popup-light-narrow-menu.png)

## native: web-pane-popup-save-menu

Actual local native Web viewer menu or principal interaction. Real trusted input exercises the shared controls in hidden/offscreen windows, with an independent typed draft preserved. Synthetic local capture.

![web-pane-popup-save-menu](native-web-pane-popup-save-menu.png)

## native: web-pane-popup-created-article

Actual acknowledged UTF-8 article note opens in the source popup group. Its retained byte readback matches the reviewed Markdown exactly. Synthetic local capture.

![web-pane-popup-created-article](native-web-pane-popup-created-article.png)

## native: web-pane-hidden-tab-menu

Actual hidden Web tab retains its ordinary tab actions and omits the pane-specific page rows. Synthetic local capture.

![web-pane-hidden-tab-menu](native-web-pane-hidden-tab-menu.png)
