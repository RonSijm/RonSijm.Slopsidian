# Ribbon and Interface settings, 2026-11-29

Ribbon visibility and Interface preferences now follow the bounded behavior supported by the retained Obsidian 1.15.1/default reference. The shell retains its sidebar and Settings access when the ribbon is hidden. Full UI/UX parity remains open.

## Delivered behavior

- A vault with no configuration directory starts with the ribbon hidden and persists showRibbon=false in appearance.json. Existing configuration directories keep the visible fallback. Explicit saved values win; legacy app.json values keep precedence and their existing owner, while new ribbon/title-bar values use appearance.json. No multi-document migration or malformed-file repair is attempted.
- A separate Interface entry, with the reference monitor icon, exposes Show ribbon, Show tab title bar and Show inline title. Their real switches persist both states and update existing shell/title elements. Inline titles remain decorative and do not edit note text.
- The left sidebar toggle is independent of the ribbon. With a hidden ribbon and open left sidebar it sits at the right edge of that header; with the sidebar collapsed it retains its own space beside the first main tab. The right control retains its existing independent space. Settings and Manage vaults share the left footer, with canonical icons and the original guarded callbacks.
- Pointer and Shift+F10 sidebar context menus expose checked Left sidebar and Ribbon entries. The ribbon has a real Hide ribbon action. The ordinary command palette exposes Toggle ribbon; the awaited public showRibbon configuration API agrees with the accepted shell state. Ctrl+, opens ordinary Settings even when the ribbon and sidebar footer are hidden.
- Versioned configuration writes preserve unrelated fields and reject stale focused Settings pages. Repeated Interface watcher failures are reported once per preference document/message, preserve accepted values and reset after an accepted recovery. Vault/page lifetime checks retire old callbacks and late writes. Changes observed from disk repaint the current shell; queues drain through the existing leave/settings lifecycle.

## Validation

TypeScript, UI bundle, native Debug, published WASM and static-web verification all pass. The held source fingerprint is **e5fa570f7718148f33debb6ab0442d68785b2c22bc4d4a2b0d5dd9b8322f81e5** (1017 inputs). Complete npm tests pass **4198/4198 in 232 modules**; separate GitHub tests pass **49/49**. The existing 231 default modules remain present, with only the new Interface test module appended; dependencies, lockfile and all other package fields remain exact. Focused tests pass **95/95**. Twelve new tests exercise fresh/legacy/imported configuration, precedence/opaque fields, queued writes, observed changes, stale versions, vault/page retirement, real SettingTab controls and invalid saved/API values.

**12 hidden collections / 253 UI checks** use the same held builds:

| Collection | Checks |
| --- | ---: |
| Desktop fresh-interface | 3 |
| Desktop settings-workflow | 16 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 43 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Desktop navigation-controls | 54 |
| Published WASM settings | 15 |
| Published WASM navigation | 44 |
| Published WASM syntax-light | 7 |

The fresh native collection verifies the configuration directory is actually absent immediately before launch, then measures the hidden ribbon, persisted appearance value and real sidebar/footer hit targets. Re-reading the newly persisted preferences preserves every original empty-workspace owner and exact configuration bytes. It does not use renderer Reload, native confirmation or a foreground workaround. The separate existing-configuration navigation collection remains intact.

The disposable browser Settings fixture explicitly enables Command palette alongside Files, Outline and Word count so its new palette check exercises an available plugin; no runtime override enables a user-disabled feature. Native and published-WASM Settings collections each add six checks: real footer/Interface navigation, both states of all three switches, pointer/keyboard menus, palette/public API, actual 1100px/620px renderer hit targets and collapsed-sidebar Ctrl+, access, plus exact cleanup. Every state retains the original view/editor/session, CM document, saved owner, text, caret, Undo/Redo and navigation history. Cleanup closes only the owned clean note/Settings surfaces, restores active layout/recent state and all original editors, preserves source bytes and restores native configuration bytes or browser-local preference data exactly.

Published WASM uses its actual cache-only read-only GitHub mount. Preference changes remain local to that browser; cached source blobs stay unchanged with zero raw/API downloads. Existing menu, Outline, editor grammar/palette/block, theme, modal, reported-plugin, navigation and empty-tab checks also pass.

Eighteen selected current images are individually reviewed. Earlier hidden attempts exposed an old selector that assumed only one sidebar-toggle container, an old helper that clicked an unavailable collapsed-footer gear, missing waits for accepted Blazor sidebar transitions, and a transient recovered-draft notice covering the narrow footer. The theme regression then exposed repeated malformed-preference notifications from the new watcher; document/message deduplication and a regression test correct that product defect. These diagnostic failures remain retained. The corrected helpers keep the original geometry/plugin assertions and use the real Settings command where the footer is hidden. An additional browser diagnostic identified that its previous three-plugin Settings fixture intentionally omitted Command palette; the isolated fixture now includes that required plugin. Final acceptance uses a complete fresh held candidate.

## Background validation and preservation

Foreground mode remains explicitly disabled. Every UI host stays hidden/offscreen and nonfocusable. Owned-window audits and **6787 continuous foreground samples record zero intrusions**. Autosave stays outside the background allowlist; OS picker/clipboard/drag/IME/native-confirmation acceptance and signing/policy/registry/ACL changes remain excluded. The final read-only process audit covers recorded hosts/runners across retained attempts and distinguishes later PID reuse; no user process is killed.

All **3628 starting files** are audited. Only the 16 reported starting-file edits and four new files are permitted. Earlier CSS bytes remain an exact prefix; HEAD, index and lockfile remain unchanged. Fourteen prior immutable receipts and all **9923 outputs** are re-verified. No staging or commit is performed.

## Reference and remaining work

The retained exact Obsidian **1.15.1/default** JavaScript (SHA-256 31c39502ad7ca49b003ea3fb2fef5889b00160c0290e548e3cc5c6506b8c4d31), CSS (SHA-256 1bca212a6bd589fbfbbb8db28b6274524e79de8d20a455e3b25ad69b358e4895), configuration-loading excerpts and previously captured original shell/Settings frames supply the reference. The [official changelog](https://obsidian.md/changelog/) checked on 2026-11-29 lists [1.15.1, released November 12](https://obsidian.md/changelog/2026-11-12-desktop-v1.15.1/) as the latest public Desktop release. The shipped source explicitly distinguishes absent/existing configuration directories, merges legacy app values over appearance, classifies ribbon/header values as appearance preferences, registers Toggle ribbon and exposes the checked sidebar/Ribbon menus.

REA parsed the full source syntax but its provider timed out during semantic reconstruction. The timeout and partial evidence are retained; exact inert source excerpts supply these limited observations. No new original runtime capture, complete semantic reconstruction or exhaustive pixel-perfect comparison is claimed.

- Complete ribbon action visibility/reordering, original menu/system/window inventories and further tab/sidebar/split/popout behavior, and crowded status-bar labels at narrow widths.
- Separate Keychain navigation and the complete footer Help/action inventory; remaining Reading/Properties/callout/editor/search/Settings presentation; code language/copy controls, exact Live Preview marker-row geometry and YAML semantic/error presentation.
- Physical DPI/native frames, accessibility/screen readers, OS focus/clipboard/drag/IME/pickers/autosave confirmation, other platforms, real hardware/services and release acceptance.

Evidence: [receipt](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/receipt.json), [validation](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/candidate-8-collected.json), [visual review](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/visual-review-candidate-8.json), [foreground wave](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/candidate-8-wave.json), [file preservation](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/preservation-final.json), [process audit](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/processes-final.json), [configuration reference](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/reference-configuration.json), [shell reference](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/reference-shell.json), [partial REA](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/rea-partial-summary.json), [release check](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/reference-release.json), [concrete follow-ups](../../.runtime/evidence/ribbon-interface-validated-2026-11-29/runs/next-findings.json). Prior acceptance: [default code presentation](DEFAULT-CODE-PRESENTATION-2026-11-29.md).
