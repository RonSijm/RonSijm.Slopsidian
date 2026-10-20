# Inline Properties and callout motion — 2026-11-29

This continues the requested default Obsidian UI/UX checkup. Visible note and File properties owners now create properties inline, and committed rows support selection and the original values-only clipboard protocol. Callouts use the original DIV structure and body motion instead of native DETAILS/SUMMARY. The broader UI/UX inventory and roadmap remain open.

## Finished in this iteration

- Add property starts one owned blank name row. Empty opening, blur and cancellation leave the note untouched. Known unused names appear in an owner-document picker: Enter accepts its selection, Tab commits the literal query, and Shift+Enter keeps the literal name. Escape closes suggestions before cancelling the draft. An acknowledged name creates a null-valued property and then focuses its actual value widget. Name and value saves are separate undoable edits. Repeated Add, legitimate rerenders, duplicate/empty names, composition, read-only state and stale source/pane/file/session guards are covered. Source mode retains the complete-value dialog fallback; a stale or hidden inline owner cannot fall through into that dialog.
- Committed Properties rows support the original Alt/Shift selection and row keyboard actions. Copy writes YAML Text plus the values-only obsidian/properties JSON format; assigned types are not transferred. Cut and Delete apply one guarded source transaction. Paste uses the original recursive object merge, array union and truthy/null rules in one transaction. Descendant text inputs retain ordinary clipboard behavior. Unsupported or lossy clipboard/source values refuse locally. Accepted edits consume only changed/removed rows, preserve unrelated drafts, retire deleted focused rows and restore focus only while the captured owner/source and user gesture remain current. Cutting every row removes the header, hides the empty inline projection and returns to the body; Undo restores the exact header/comments/body.
- Desktop Properties menu Cut/Copy/Paste delegate native edit commands to the owning local main frame or registered workspace popout through a narrow operation-only bridge. Native menu focus routing is exercised with an explicit renderer clipboard boundary fixture. No clipboard contents cross that bridge. Real system clipboard behavior remains separate platform acceptance.
- Reading and Live Preview callouts use original DIV title/icon/fold/body ownership and collapsed hooks. Title activation defers until descendant handlers can claim the event; the chevron acts immediately. Body motion uses the retained 100 ms expansion/collapse easing and viewport/scale-aware box properties. Rapid changes, stale owners, disconnection and disposal cancel owned work; cleanup preserves later style priorities and external overrides. Keyboard controls and reduced-motion handling are deliberate accessibility additions to the selected original owner.
- Main Reading alone retains mapped task/search/bulk authority and local fold intent. Footnotes, embeds and renderer fragments receive separate nonpersistent local controls for their original generated chrome. Tasks cannot write through a closing/inert callout even while animation geometry remains visible. Live Preview preserves intact callout state across verified document adoption, recreates motion in the new Window and refuses old queued title/Space events or invalid handoffs.
- Print preview expands renderer-owned callout bodies without changing the main note's fold intent or source. The real preview is opened and cancelled in hidden validation; no system Print/PDF operation is submitted.
- Scoped key-picker/row selection/focus tokens and canonical fold transforms follow the retained default stylesheet. All starting CSS bytes remain intact; the appended class-based state overrides obsolete native-open selectors without fake DOM compatibility properties.

- Clean focused Properties rows refresh after shared Undo and external source edits, so a second guarded Paste uses current values. Row focus stays on the row; clean text/number/checkbox/empty-list controls do not restore obsolete input snapshots. Actual focused typing keeps its immutable comparison value and caret, explicit drafts and pending own saves remain guarded after focus moves, and an externally removed clean final row returns focus to the body. The exact new regressions reproduce the original stale-row failures against retained pre-fix source.
- Reading and Live Preview clear armed Space gestures when release is composing or carries Ctrl, Meta or Alt. The next ordinary Space gesture still works without a source/history edit. These accessibility guards match their keydown handling.
- Live Preview claims a current noninteractive title's native mousedown before browser selection can move the CodeMirror caret and retire its widget. Deferred title folding retains the original callout, title, source document, selection and history; link/button descendants, explicit Edit and task actions keep their separate routes. Native pointer-phase receipts verify the actual in-place interaction.
- The command palette's delayed close event respects a connected visible control already focused by its chosen action. Inline Add on an empty note keeps its new blank name field instead of blurring and cancelling it; ordinary fallback focus and other modal/menu ownership remain covered.

## Validation

- **13 hidden collections / 348 UI checks** on one held source fingerprint.
- **4594 complete default tests in 246 modules**, plus **49 GitHub tests**; zero failures, cancellations, skipped or TODO tests. All 244 previous default modules remain in their original order.
- TypeScript, UI build, native build, web publish and web verification pass with the existing local SDK.
- 11 current screenshots reviewed; 11242 foreground samples, **zero intrusions**. Owned window audits separately require invisible/unfocused windows and no show/focus events.
- 1263 recorded process entries / 305 identifiers audited: no recorded owned hosts or runners remain alive. Later PID reuse is recorded without touching unrelated processes.
- All 3668 starting files, HEAD, index, package manifest, lockfile and the complete starting CSS prefix are preserved. All 18 prior receipts / 16704 output hashes remain valid. No stage, commit, push or history change was made.

| Collection | UI checks |
| --- | ---: |
| Native editor-chrome | 73 |
| Native properties | 13 |
| Native fresh-interface | 3 |
| Native settings-workflow | 33 |
| Native menus | 12 |
| Native outline-panes | 15 |
| Native modal-focus | 16 |
| Native reported-plugins | 12 |
| Native appearance-themes | 16 |
| Native navigation-controls | 54 |
| Browser navigation | 59 |
| Browser settings | 23 |
| Browser syntax-light | 19 |

Source fingerprint: `47f34330b6a202125caa9564aa125abba72a9a60970e9cca9d6588721d93ade9` (1056 inputs). Failed or superseded attempts remain diagnostics and are excluded from accepted counts. Fixture APIs isolate ClipboardEvent data and native command routing from the operating-system clipboard. Ordinary trusted renderer gestures still invoke the real controls, guards and source queue. Browser checks use actual published WASM and a genuinely read-only cached GitHub vault without a native picker, raw/API downloads or cached-blob changes.

## Reference and evidence

Comparison uses retained Obsidian **1.15.1 / default** JavaScript and CSS, matching the official latest-release check retained in the preceding iteration. The new reference ledger records 32 selected owners, 243 CSS rules and 153 related variables, with 17 clean selected REA syntax parses. Selected semantics and dynamic relationships remain partial. No fresh original-app execution, global pixel equality, complete animation/frame/DPI or accessibility equivalence is claimed.

The selected original Live Preview owner unconditionally projects valid YAML through Properties outside source mode, while Find scans the full document. No raw-YAML reveal exception was found in its selected highlight/fold route. That projection is retained, rather than treating raw YAML reveal as an established parity requirement.

- [Validated receipt](../../.runtime/evidence/metadata-authoring-callout-motion-validated-2026-11-29/receipt.json)
- [Exact reference findings](../../.runtime/ui-metadata-authoring-callout-motion-2026-11-29/reference-findings.json)
- [Prioritized remaining value-widget differences](../../.runtime/ui-metadata-authoring-callout-motion-2026-11-29/value-widget-reference-inventory.json)
- [Live Preview spacing regression triage](../../.runtime/ui-metadata-authoring-callout-motion-2026-11-29/spacing-triage.json)
- [Collected held-source results](../../.runtime/ui-metadata-authoring-callout-motion-2026-11-29/candidate-12-collected.json)
- [Current visual review](../../.runtime/ui-metadata-authoring-callout-motion-2026-11-29/visual-review-candidate-12.json)
- [Preceding search, Properties and callout pass](SEARCH-PROPERTIES-AND-CALLOUTS-2026-11-29.md)

## Still open

- Complete original Properties value widgets, conversion/plugin behavior, name-ranking equivalence and metadata collapse animation. The independent fuzzy scorer, local inline validation feedback and explicit value-editor extension retain their documented differences.
- The next ordinary-widget pass has six evidence-backed targets: the single multiline Text/link surface, empty-value clearing to null, Date/DateTime controls and daily-note links, Number control presentation while retaining lossless source guards, indeterminate null checkboxes, and Enter/Escape row-focus styling. The linked static reference inventory records exact owners and runtime/locale/picker unknowns; it is prioritization, not completed-widget acceptance.
- Broader YAML clipboard shapes and real OS clipboard compatibility/permissions across supported systems. Unsafe, shared/cyclic or precision-losing states retain source and show local refusal.
- Full callout behavior with arbitrary custom themes/processors, broader task/history/fold combinations and Live Preview intent beyond the supported widget/adoption lifetime. Selected body-motion geometry is verified; full frame/performance equivalence is not.
- Complete Live Preview body-spacing equivalence remains part of the broader inventory. The observed callout crop matches the preceding accepted build exactly, so its generous existing spacing is not a new canonical-DIV regression. The static nested-margin difference still needs complete original-cascade/runtime evidence before choosing a parity change.
- Complete default menu/icon/layout/Settings inventories and the rest of the roadmap. Physical clipboard, native pickers, OS focus/drag, IME, microphone, system confirmations, signing/distribution and native frame/DPI acceptance remain separate from routine background tests, which have no foreground fallback.
