# Slopsidian and Obsidian UI/UX checkup

Reviewed 2026-11-27 against Obsidian **1.15.1, default theme**. This pass prioritizes shared menus, icons, tabs, Settings and discovery of existing actions. New roadmap features were paused for this work.

The [official 1.15.1 release](https://github.com/obsidianmd/obsidian-releases/releases/tag/v1.15.1) remained the latest public release when checked on 2026-11-27. The retained original-app captures were made on 2026-11-22 using the verified 1.15.1 updater payload with installer 1.12.7 / Electron 39.8.3. They establish application observations, not equivalence with the latest native installer or every platform.

## Completed in this checkup

| Area | Result |
|---|---|
| Icons | Shell controls use the canonical Lucide catalog and consistent stroke treatment. Existing custom fallbacks no longer shadow 33 canonical icons. Markdown and empty main tabs use the compact title treatment; other view icons remain available. |
| Menus | Shared menus use compact spacing, aligned SVG icons/checkmarks, clearer disabled items and sections, cancellable submenu hover and appropriate keyboard focus. Pointer opening does not immediately highlight an unrelated first command. Handled keys and composition events are respected. |
| Tab actions | Close and Pin are easier to find; existing move/dock commands live under Move tab. The actual scrolling tab header now ends before the overlaid right-sidebar control. Measuring the outer group also prevents caption-reservation oscillation. Overflowing tabs can be selected and dragged again. |
| File navigation | Writable and read-only dockable Files panes and the legacy tree share guarded Open in new tab / Open to the right actions. Reveal in file navigation is offered when the real enabled provider supports it. Actions recheck the selected file and current owner before dispatch; plugin menu dispatch does not create duplicate rows. |
| Files controls | Dockable Files keeps five primary icon controls and a native More file options disclosure for additional working commands. Its keyboard activation and narrow-pane reachability are exercised. The legacy toolbar remains supported, with its different command inventory recorded below. |
| Settings navigation | Supported pages have grouped headings, canonical icons and a consistent order. Search filters page names, including dynamic plugin entries. Filtering retains the current page until a result is chosen; Enter selects a result, ArrowDown moves focus and Escape first clears a nonempty query. Empty results are explicit. |
| Palette and switcher | Visible shortcut chips come from current bindings. Picker instructions reflect the available interaction, literal Unicode highlighting remains intact, and composing/handled keyboard events do not accidentally execute a result. |
| Dialogs | Shared dialogs have an accessible close control and useful initial focus while retaining existing explicit focus, validation, review and cancellation behavior. Settings adapts to narrow widths. |
| Inline image controls | Editable Live Preview embeds reserve the intrinsic size of their overlaid Edit control. Even a 2 × 3 image retains its actual size while its button stays inside the widget and outside the folding gutter. Source reveal, source bytes and resource cleanup retain their existing behavior. |
| Tooltips and sidebar | Shared controls show literal, document-owned tooltips with cancellable hover/focus lifetimes and restored native titles/descriptions. The single right-sidebar toggle remains reachable when the sidebar is closed. |

These are implemented controls and interaction fixes. Broader original menus, Settings workflows and editor presentation are still partial.

## Comparison and evidence

Final source: `6faf917c00a379a581572bc9f8a5f8e2860ccf9cb3fae04c6e489af8f3bc6edb` across 981 inputs. The normal default roster retains all 219 starting modules and adds Settings navigation coverage: **3937/3937 tests in 220 modules**, plus **49/49** separate GitHub regressions. Type checking, UI and desktop builds, WASM publishing and static-web verification pass.

**18 fresh desktop/browser collections / 294 checks** exercise menus, tab movement, docking, Files, folder dialogs, hotkeys, shared modal focus/layout and editor chrome. Reports require the final source/build identities, clean process exit, acknowledged/drained shutdown and no unexpected application error records. Failed and superseded attempts are excluded from these passing counts.

Static review covers **35 PNGs** after all validation and comparison processes close: 22 current actual-host control captures, two tiny-inline-image control captures, six isolated final comparison captures and five retained original-app reference captures. The Welcome comparison uses the same 235-byte note, Live Preview mode and 1024 × 800 viewport. This improves on the earlier uncontrolled Welcome/Live Preview versus Archive/Notes/Source comparison. Physical DPI, native window frame and installed font conditions remain distinct; no pixel-equality claim is made.

| Surface | Original | Slopsidian |
|---|---|---|
| Same Welcome note | [Reference](../../.runtime/ui-ux-checkup-2026-11-22/obsidian-note-wide.png) | [Final](../../.runtime/ui-ux-checkup-2026-11-27/slopsidian-note-final.png) |
| File context menu | [Reference](../../.runtime/ui-ux-checkup-2026-11-22/obsidian-file-menu-wide.png) | [Final](../../.runtime/ui-ux-checkup-2026-11-27/slopsidian-file-menu-final.png) |
| Main note tab menu | [Reference](../../.runtime/ui-ux-checkup-2026-11-22/obsidian-main-tab-menu-wide.png) | [Final](../../.runtime/ui-ux-checkup-2026-11-27/slopsidian-tab-menu-final.png) |
| Command palette | [Reference](../../.runtime/ui-ux-checkup-2026-11-22/obsidian-palette-wide.png) | [Final](../../.runtime/ui-ux-checkup-2026-11-27/slopsidian-palette-final.png) |
| Settings | [Reference](../../.runtime/ui-ux-checkup-2026-11-22/obsidian-settings-wide.png) | [Final](../../.runtime/ui-ux-checkup-2026-11-27/slopsidian-settings-final.png) |

The controlled Welcome pair makes the next editor work concrete: Slopsidian shows an empty Properties/Add property section, underlined Markdown headings, fold arrows, list bullets alongside task checkboxes, and a visible `[!note]` marker with quote styling in the captured caret state. The original capture shows plain headings, task controls without the extra bullets and a filled blue callout. These are observed presentation differences; the single caret state does not establish every callout-editing behavior. Both applications show the inline note title and the Markdown Welcome heading.

The Settings captures show different selected pages (original General, Slopsidian Core plugins), so their page bodies are not a controlled typography comparison. Current web control-test captures also retain the upstream sample plugin, whose document-click handler deliberately produces `Click` notices. Those fixture notifications appear behind some picker/tooltips; the isolated final comparisons contain no such plugin or notices.

The [accepted local receipt](../../.runtime/evidence/ui-ux-checkup-accepted-2026-11-27/receipt.json) preserves input/build hashes, reports, logs, source changes, image observations and failed-attempt provenance. This run made no commits or pushes. The starting HEAD, logical index entries, dependency lock and unrelated tracked files are preserved; prior accepted bundles are verified against their receipts.

## Remaining UI work, in priority order

| Priority | Area | Next concrete work |
|---|---|---|
| P1 | Settings workflow | Add a separate Settings window and preference-level search. Current filtering intentionally searches page labels only. The retained original capture shows a separate Settings target and search control; its complete search behavior still needs dedicated observation. |
| P1 | Context menu inventories | Audit and wire supported copy/path, bookmarks, view modes, find/replace, export, history and window actions for the actual selected context. The original Markdown fixture had 13 file-menu rows and 25 main-tab rows; these are contextual observations, not universal menu quotas. Slopsidian retains a smaller supported action set. |
| P1 | Editor and Reading presentation | Extend the controlled Welcome/Live Preview comparison to Reading and further fixtures, then tune empty Properties presentation, headings, task lists, margins, breadcrumbs, folding and callout chrome. Current editor chrome and content layout still differ; mode/style parity is not completed by the shared shell pass. |
| P1 | Files consistency | Unify action discovery between the legacy and dockable Files toolbars. They still expose different primary actions: legacy includes Current file actions and Refresh; dockable includes Filter and Auto reveal, with further commands in More. |
| P1 | Initial empty tab | Compare clean profiles without restored layouts and decide the intended initial surface. The original retained startup showed New tab, while Slopsidian deliberately opens the first Markdown file when no layout is restored for a non-lazy vault. Preserve session restoration and unsaved-draft behavior. |
| P2 | Footer/status hierarchy | Review the placement of path, save, attachment and app-health controls against the original compact status area. Keep useful commands and accurate independent-build identity. |
| P2 | Popouts and platform acceptance | Install/verify automatic tooltip handling in separate popout documents and renew real DPI, floating/maximized windows, caption hit targets, keyboard layouts, physical IME, screen readers and other platforms. Synthetic composition guards do not establish physical IME acceptance. |

These UI priorities supplement the remaining feature, service/hardware and release work elsewhere on the roadmap. Full original private APIs and visual/native parity remain open.

## Development failures and limits

The earlier overflowing-tab browser failure exposed a real overlay hit-target bug; the stable outer-group measurement and shorter scrollport correct it. The final host runs renew that path.

One candidate-2 browser prelude selected `.obsidian` instead of the requested vault in the OS picker. One unchanged bounded renewal passed. The mis-selection remains undiagnosed; exact directory assertions remain enforced.

The first real Files keyboard check used a shared raw Enter helper that omits Enter's character/keypress event. The disclosure-specific check now uses native Space key-up activation, retaining focus, native-open state, ownership and source/history assertions. The actual browser and desktop flows are renewed rather than inferring success from the fixture alone.

The first complete suite exposed nine older modal-fixture failures because their fake DOMs lacked `createElementNS` for the new real SVG close control. Four fixtures now implement that SVG factory. All existing assertions remain; focused red/green logs and the complete renewed suite are retained.

The real modal keyboard collection also exposed older assumptions that dialogs initially focused their container and pointer-open menus immediately selected their first command. The scenarios now explicitly assert initial input focus, traverse the close control and positive tab indexes in both directions, and use ArrowDown before choosing a neutral pointer-open menu. Existing trapping, state, geometry, ownership and exact-byte assertions remain enforced.

The desktop editor check exposed a real tiny-image control bug: absolute positioning put Edit outside a 2-pixel-wide inline widget and under the folding gutter. The scoped grid overlay now reserves the control's intrinsic footprint. Both hosts verify its bounds and actual hit target, capture the hovered control, then exercise the original source reveal and owned-resource cleanup assertions.

Earlier recorded native CLR formatting, large-board restart crashes, renderer/CDP/drain and screenshot stalls retain their unexplained status. Current passing runs do not establish those causes as fixed. No signing, machine policy, driver or dependency change is implied.
