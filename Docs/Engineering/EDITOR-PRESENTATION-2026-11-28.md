# Editor and Reading presentation checkup

Reviewed 2026-11-28 against **Obsidian 1.15.1, default theme**, continuing the [shared UI/UX checkup](UI-UX-CHECKUP-2026-11-27.md). This iteration closes concrete editor presentation gaps while retaining the remaining UI and roadmap work.

The [official latest release](https://github.com/obsidianmd/obsidian-releases/releases/tag/v1.15.1) was rechecked on 2026-11-28. Fresh original-app observations use its hash-verified updater payload with installer 1.12.7 / Electron 39.8.3. They establish application behavior; equivalence with the latest native installer is not claimed.

## Delivered

| Area | Result |
|---|---|
| Empty inline Properties | A Markdown note without frontmatter no longer begins with an empty Properties/Add property section. Explicit empty or comment-only frontmatter, errors, existing values and active drafts remain visible. Dedicated Properties panes retain their controls. |
| First property | The ordinary command palette offers **Add property** for the current editable Markdown note. It opens the existing focused dialog. Cancel preserves the entire note and history; Save adds the first field, reveals inline Properties and uses the existing guarded save and Undo path. Stale, read-only and changing owners are refused. |
| Headings | Passive Live Preview headings lose CodeMirror's generic source underline. Explicit link underlines, strike, strong/emphasis and inline-code font/background/padding remain. Expanded heading fold markers appear on gutter hover or keyboard focus; collapsed headings and non-hover pointers retain visible markers. |
| Task lists | Native checkboxes share the note accent and size. Actual task items no longer show an extra bullet; ordinary and nested non-task list bullets remain. A caret in any hidden task-prefix whitespace keeps that source editable. |
| Rich callouts | Passive top-level quote owners containing valid callout headers use the existing sanitized Reading renderer, including formatted content and nested callouts. A caret/range inside the quote reveals source; the Edit control and ordinary body click provide the source handoff, and moving the caret out restores preview. |
| Callout icons | Known types and aliases use canonical Lucide icons, with a pencil fallback for unknown types and the existing custom CSS icon override. Collapsible callouts show a decorative chevron that follows their open state; the native summary retains its control semantics. |
| Callout controls | Original source-mapped quoted tasks change only their exact marker with one Undo step. Trusted original summary controls fold in place without changing text, the caret, saved owner or history. Stale, replaced or plugin-created controls do not acquire the source bridge. Owned resources and bindings are released on replacement and disposal. |

CodeMirror creates widget DOM before its update listeners synchronize the shared document session. A real task edit/Undo exposed an empty callout that otherwise remained cached. Structural rendering now tolerates that brief synchronization lag; every interactive source mutation still requires complete CM/session/source agreement. Focused regression cases and both actual hosts renew that lifecycle.

The in-document Properties change is scoped to empty presentation. This pass does not assign new semantics to the separately retained `propertiesInDocument` preference.

## Validation and controlled comparison

Final source: `a521f16f0740e7c125c912d2ddd66f4633f334a2c1067b0edcb42713a903403c` across 982 inputs. **3976/3976 default tests in 220 modules** and **49/49 separate GitHub regressions** pass with no skips, cancellations or failures. The starting 220-module default roster is retained; Markdown, Properties and callout-style regressions cover the new behavior. Type checking, UI build, native Debug build, WASM publishing and static-web verification pass.

**12 fresh desktop/browser collections / 230 checks** cover editor chrome and presentation, Properties, math/embeds, unmodified pinned community-plugin startup/settings/helper workflows, menus and modal keyboard focus. Reports bind the held source/build identities, require clean acknowledged shutdown and reject unexpected application errors. Plugin startup acceptance does not establish complete third-party plugin functionality.

**50 PNGs were individually inspected after all validation and comparison apps exited.** The isolated comparison uses the same 235-byte Welcome note and 1024 × 800 viewport in both applications. It separates passive Live Preview, caret inside the callout title/body, a body-click source handoff and Reading mode. The comparison vault has no community plugins; known `Click` notices in some browser control-test captures come from the upstream sample plugin's document-click handler.

| State | Original application | Slopsidian |
|---|---|---|
| Passive Live Preview | [Original](../../.runtime/ui-editor-parity-2026-11-27/obsidian-callout-passive.png) | [Current](../../.runtime/ui-editor-parity-2026-11-27/slopsidian-live-preview-final.png) |
| Caret in callout title | [Original](../../.runtime/ui-editor-parity-2026-11-27/obsidian-callout-title-caret.png) | [Current](../../.runtime/ui-editor-parity-2026-11-27/slopsidian-callout-title-caret-final.png) |
| Caret in callout body | [Original](../../.runtime/ui-editor-parity-2026-11-27/obsidian-callout-body-caret.png) | [Current](../../.runtime/ui-editor-parity-2026-11-27/slopsidian-callout-body-caret-final.png) |
| Body-click source handoff | [Original](../../.runtime/ui-editor-parity-2026-11-27/obsidian-callout-body-click.png) | [Current](../../.runtime/ui-editor-parity-2026-11-27/slopsidian-callout-body-click-final.png) |
| Reading | [Original](../../.runtime/ui-editor-parity-2026-11-27/obsidian-reading-final.png) | [Current](../../.runtime/ui-editor-parity-2026-11-27/slopsidian-reading-final.png) |

The original's passive callout renders as a card; moving the caret into either its title or body exposes quote source. This corrects the earlier single-caret-state comparison. Its body-click capture visibly selects the quote; Slopsidian's corresponding capture exposes source without an equivalent visible selection. Exact click-selection behavior remains open. Physical DPI, fonts, native frames and all margins remain distinct acceptance questions; pixel equality is not claimed.

The [accepted local receipt](../../.runtime/evidence/editor-presentation-accepted-2026-11-28/receipt.json) preserves the final source, build/report/log hashes, visual observations and superseded-attempt provenance. The starting dirty tree, HEAD, logical index, dependency lock, existing CSS prefix and unrelated starting files are preserved. The prior accepted UI and two roadmap bundles are reverified. No commits or pushes were made.

**Reading/Outline follow-up (2026-11-28):** The [next checkup](READING-OUTLINE-STATUS-2026-11-28.md) implements measured spacing/title alignment, chevrons, plain labels and compact status controls, and records the correction to the earlier Welcome count impression. Its validation distinguishes current background desktop results from retained browser evidence and deferred native interaction.

## Remaining work

- Complete callouts inside list containers, persistent Live Preview fold choices, exact original selection behavior, and broader Markdown fixtures, callout colors/spacing, source highlighting/quote gutters, breadcrumbs and folding presentation.
- Continue broader Reading/editor colors, grammar and shell/vertical layout. The follow-up implements the measured paragraph/heading spacing and fold-control changes; complete Reading parity remains open.
- Match the original Properties text-widget presentation and private DOM more closely. Current text values use genuine native inputs; the original scalar widget is contenteditable, so its container text differs.
- Add separate Settings windows and preference-level search; current Settings filtering searches page names.
- Complete context-menu action inventories, legacy/dockable Files consistency, clean-profile initial empty-tab behavior and footer/status hierarchy.
- Extend full Outline grammar beyond the supported plain labels in the follow-up. The follow-up inspection of the retained PNGs and JSON confirms that both original and Slopsidian Welcome footers already show 34 words and 235 characters; the earlier 35-word interpretation was a visual misread. A pre-change compiled snapshot also reports the configured sans-serif body font, so a serif-font defect was not established. Independently observed mixed numeric/letter counter cases remain separate from this correction.
- Renew popout tooltip installation, real DPI/window/caption behavior, physical IME, screen-reader and other-platform acceptance.
- Continue the remaining feature, hardware/service, release/signing/publication and private-API work already recorded elsewhere on the roadmap.

Callout fold state in this implementation belongs to the current widget; changing the CM document can recreate it. Full original editor/Reading/native parity remains open.

## Retained development failures

The first callout candidate failed after an ordinary task edit/Undo because rendering required session text before CM had synchronized it; the lifecycle correction above is exercised by the final hosts.

A later collapse/reopen test failed because its second trusted click used coordinates measured before CM's folding reflow settled. A full event trace showed that click landing on a text line while the original callout/task remained intact. The scenario now waits for stable measured geometry, verifies every trusted event reached the same summary and retains exact caret/source/history/byte assertions. No product folding change was made for that test race.

The first community-plugin check stopped before loading plugins because its local pinned fixture cache was absent. Eighteen original assets were restored from exact upstream releases and checked against all existing hashes and manifest contracts before placement. A later run correctly blocked clicks behind Excalidraw's first-run release dialog. The scenario now dismisses that actual dialog through its native controls, verifies acknowledgement and retained Settings ownership, and closes plugin dialogs before their underlying Settings window. Both hosts renew the full original startup/settings/helper/navigation/cleanup assertions.

The old Excalidraw 2.22.3 fixture also exposed an upstream unbound settings callback. A separate original-Obsidian probe confirmed that the native base class does not bind subclass methods; opening its real Settings window failed earlier on the plugin's null icon dereference. The current official [Excalidraw 2.29.4 release](https://github.com/zsviczian/obsidian-excalidraw-plugin/releases/tag/2.29.4) replaces both problematic code paths. The compatibility fixture now pins its untouched, hash-verified assets; the previous cache and failures remain retained. This is a test-fixture version update, with the five other fixture pins retained.

The shared SDK probe also assumed a scalar row's container text was its value. Live inspection showed the real connected input held the correct value while the container included an Edit text button. The assertion now checks the genuine input value and complete row containment/ownership, while retaining mode, actual edit/cancel, Dataview observation and exact-byte checks. No empty placeholder was introduced.

An initial restricted full suite failed seven Windows-dependent checks. The shell ran as a sandbox account while profile paths pointed to Ron; logs show denied profile access and Data Protection failures, plus guarded Recycle Bin refusals. All 35 cases in the four affected modules passed unchanged as Ron, followed by complete passing renewals. The original failures remain retained; this does not declare earlier intermittent native/browser failures fixed. No machine policy, signing setup, drivers or application dependency versions were changed.
