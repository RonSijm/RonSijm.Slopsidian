# Note columns and menu spacing, 2026-11-28

Main note titles and text now share a column in Source, Live Preview and Reading. The baseline wide Source/Live Preview content could sit more than 100px left of its title. This iteration corrects that geometry, reference title spacing and typography, the common empty-tab pill controls and the redundant popup focus border. Full UI/UX parity remains open.

## Delivered behavior

- Main notes use the same readable column for the separate title, inline Properties and body. Default top/horizontal margins are 32px; narrow note containers use the existing 12px responsive inset. Readable width, scoped file margins and inline-title font/size/weight/style/variant/line-height/color/gap variables remain configurable. The title now defaults to the reference H1 size and 0.5em bottom gap.
- Source and Live Preview reserve actual folding/line-number gutter widths inside CodeMirror's required flex scroller. Its nodes are not moved or replaced. A keyed measurement publishes geometry only for the live visible editor, rechecks document/state/DOM ownership before writing, rejects stale callbacks and releases only its own inline values. Reading mode uses its own symmetric column. Existing unwrapped horizontal scrolling remains reachable.
- Readable line length off also applies to the separate title, Properties and Reading column. Real native configuration reconfiguration covers line numbers, hidden titles and unwrapped lines while retaining the existing CM document, caret and Undo/Redo. Layout changes do not issue note edits or saves.
- Empty-tab buttons use the reference 8px list gap, 8px/12px pill padding, half-pixel border, 2em default pill/shortcut rounding, normal text color and shortcut padding. Their original action/permission owners and accessible names remain intact. Keyboard focus remains visible, and scoped pill, shortcut and typography variables are respected.
- Focused menu roots no longer show the redundant browser outline. Their 8px default corners and selected-row background remain; trusted Home/ArrowDown still moves visible keyboard selection and ordinary cancellation/action callbacks remain authoritative.

## Validation

TypeScript, UI bundle, native Debug, published WASM and static-web verification pass. Complete npm test passes **4165/4165 in 230 modules**, retaining every starting default module; separate GitHub checks pass **49/49**. No skipped, cancelled or todo tests are accepted. Eight new measurement-lifecycle checks exercise coalescing, scaling, stale state/document/owner rejection, teardown, external style overrides and replacement ownership.

**10 current hidden collections / 201 UI checks** use source fingerprint **d3abfeee76d748098c63d6adae37d57b04719f76431a4d19d2dd5e8c95c6211d** (1011 inputs) and the same held builds:

| Collection | Checks |
| --- | ---: |
| Desktop navigation-controls | 47 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 30 |
| Desktop settings-workflow | 10 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Published WASM navigation | 34 |
| Published WASM settings | 9 |

The native editor collection includes 14 measured layout states across three modes, a 420 CSS-pixel note container, custom theme tokens and actual writable vault preference changes. Browser navigation includes nine measured states in the actual cache-only read-only GitHub mount. Both retain exact view/editor/session/CM document/saved owners, text, selection and Undo/Redo/navigation history. Native note/configuration bytes are restored exactly; browser cached blobs stay exact with zero raw/API downloads. The narrow cases constrain the owned note's CSS container; they do not claim a physical window resize or DPI test.

16 selected current PNGs are individually reviewed with the retained reference and computed measurements. This is a bounded presentation check, not pixel-perfect equivalence. A transient redundant empty-button title tooltip is visible in a keyboard frame; tooltip and compact empty-state parity remain open.

## Background checks and preservation

Every current UI host runs hidden/offscreen and nonfocusable, with foreground mode explicitly off. Continuous owned-window visibility/focus audits and **6667 foreground-owner samples record zero intrusions** in the accepted wave. Users may switch among their own applications. Autosave remains outside the background allowlist because its native Reload confirmation previously interrupted the desktop; no foreground-only or system-dialog collection is requested. No policy, signing, registry or focus workaround is applied.

Earlier diagnostic/setup failures remain retained and are not counted as accepted runs. They include an outer-versus-client scrollbar-width assertion, a screenshot-label mismatch and a CSSOM style-attribute serialization issue in fixture cleanup. Exact cleanup now flushes the pending attribute before restoring its original absence; both browser and native controls retain their original owners. The final process audit covers the retained attempts and distinguishes later PID reuse.

The preservation audit checks all 3619 starting files, permits only the reported edits/new files, retains every pre-existing CSS byte before the appended rules, verifies unchanged HEAD/index/lockfile, and re-verifies 10 previous immutable receipts and all 8136 outputs. No commit or staging operation is performed.

## Reference and remaining work

The comparison uses retained Obsidian **1.15.1/default theme** CSS (SHA-256 1bca212a6bd589fbfbbb8db28b6274524e79de8d20a455e3b25ad69b358e4895), exact selected declarations/default tokens and the earlier original Live Preview frame. It does not claim a new original-app capture. The unchanged compiled baseline and current runtime both use Segoe UI/sans serif for note text; no serif-font defect or font-family replacement is claimed.

- Complete original menu inventories, original trash preference and copy/system/window actions; remaining ribbon/tab/empty responsive layout and redundant tooltips.
- Remaining Source/Live Preview heading and markup presentation, Reading/editor/search and Settings details, full sidebar/popout/split coverage and physical DPI/accessibility checks.
- Foreground OS picker/clipboard/drag/IME and autosave confirmation acceptance, other platforms, external services/hardware, release checks and the remaining feature roadmap.

Evidence: [receipt](../../.runtime/evidence/note-columns-validated-2026-11-28/receipt.json), [validation](../../.runtime/evidence/note-columns-validated-2026-11-28/runs/candidate-4-collected.json), [visual review](../../.runtime/evidence/note-columns-validated-2026-11-28/runs/visual-review-candidate-4.json), [foreground wave](../../.runtime/evidence/note-columns-validated-2026-11-28/runs/candidate-4-wave.json), [file preservation](../../.runtime/evidence/note-columns-validated-2026-11-28/runs/preservation-final.json), [process audit](../../.runtime/evidence/note-columns-validated-2026-11-28/runs/processes-final.json), [reference declarations](../../.runtime/evidence/note-columns-validated-2026-11-28/runs/reference-css-ranges.json), [reference default tokens](../../.runtime/evidence/note-columns-validated-2026-11-28/runs/reference-default-tokens.json). Prior acceptance: [Files, Outline and tab menus](SIDEBAR-MENUS-2026-11-28.md).
