# Bases inline authoring — 2026-11-30

Ordinary standalone Bases configuration now opens in the toolbar's inline pages instead of requiring Review/Apply dialogs. Views, Properties, Sort, Filter, Group and Results submit accepted changes through one version-checked authoring queue. The existing reviewed configuration, formula/label, filter, summary, group-order, presentation, export and note-creation extensions remain reachable through the visible tab context menu's **Advanced base controls** routes (right-click the tab, or focus it and press Shift+F10).

This is a bounded reconstruction of selected Obsidian **1.15.1** shipped JavaScript and default CSS. Selected owners were read and parsed inertly, with exact ranges and hashes; the retained REA graph is partial. No fresh original application was run for this iteration. The reference proves the selected control/storage contracts, not original runtime focus order, platform clipboard behavior, pixel equivalence or complete Bases API compatibility.

## Delivered ordinary workflows

| Surface | Current behavior and persistence boundary |
| --- | --- |
| Views | Search and select saved views without rewriting the base. Open a view's configuration, add a draft view, rename, choose Table/List/Cards and change supported layout options. Name changes commit on blur/Enter or a control/page transition that flushes the field. The view menu offers Set as default, Duplicate and Delete; the supported implementation retains at least one view. |
| Properties | Search the available property catalog, show/hide columns and reorder shown properties. Explicit `order: []` keeps no displayed columns. A property subpage changes its shared display label and supported summary assignment. Add a named note-property column or a formula column; formula source uses a real CodeMirror editor with a 250 ms buffer and blur/close flush. |
| Sort | Add an initially uncommitted sort row, choose a property and direction, remove it, and reorder keys. A meaningful accepted selection saves against the latest acknowledged view. An unused blank row does not invent a saved sort key. |
| Filter | **All views** starts collapsed and **This view** expanded. Add conditions and nested All/Any/None groups, remove/reorder them, and move them between groups or scopes. Supported basic values use assigned Text, Number, Checkbox, Date or DateTime controls. Advanced expressions use a real CodeMirror buffer and persist on blur/page closure. |
| Group | Choose one grouping property and ascending, descending or manual order. Manual mode retains the stored `groupBy.direction` and uses typed `groupOrder` values for visibility/order. Show/hide values, add a supported value and reorder visible groups directly. |
| Results | Change the saved result limit, choose Show all, Copy the current complete query, export CSV, or open the retained Advanced export dialog. A blank limit or numeric zero means unlimited within the existing query/export budgets. |

Table configuration includes the supported row-height setting. List configuration retains markers, property indentation and the separator, with an authored empty separator rendering through the retained default separator rule. Cards configuration exposes supported cover property, fit, size and aspect controls. Unknown layout data is kept; selecting Table/List/Cards does not grant support for an imported renderer or a third-party option.

Opening a page, searching a picker, or selecting a different saved view is passive. An accepted setting change is persistent: Escape or closing the popover does not undo a change that has already been acknowledged. Advanced expression buffers can flush when leaving/closing their page. The old explicit Review/Apply/Cancel workflows remain useful when reviewing a complete change before saving.

## Important data semantics

**No displayed columns, no visible groups and no row limit are different states.** `order: []` displays no columns. Manual `groupOrder: []` hides every group. A missing/removed manual order restores automatic grouping, while zero or a blank result limit removes the row limit. This supersedes the older configuration milestone's interpretation of zero as no rows.

Automatic/manual switching caches the previous manual order only inside the still-owned Group page. Returning to Manual can restore that cache; changing the grouping property clears it. A changed property starts a new manual order rather than carrying values from another property. Typed saved values that no longer occur in the current query remain representable, including configured empty groups; the supported manual encodings remain string, Boolean, safely representable finite number and null.

Basic filters compile the supported typed comparison/predicate subset. Date/DateTime comparisons use date expressions rather than untyped string comparisons. Blank basic conditions/groups remain draft state until meaningful. Advanced empty or invalid expression strings are retained as source data, with visible errors. Invalid expressions are non-executable and produce bounded query errors/no matching rows; they do not run arbitrary JavaScript or cause the document and its other configuration to disappear. Full native operators, completion and widget families remain outside this claim.

Formula buffers likewise retain error-bearing source with error feedback. The formula/date/link engine remains the documented finite interpreter. Renaming/removing definitions with uncertain references still requires the guarded existing flow or Source; this iteration does not supply native-wide reference rewriting.

## Copy, CSV and retained Advanced routes

Results **Copy** creates the four selected native representations of displayed table values:

- `text/plain`: quoted TSV with headings;
- `text/markdown`: a pipe table with pipe escaping and padded columns;
- `text/html`: an HTML representation of the generated Markdown table (the current implementation uses Marked with GFM enabled and hard-break conversion disabled);
- `obsidian/table`: JSON containing `header`, `rows` and null column alignments.

The production renderer uses its copy-event publication path. Current UI validation uses a declared renderer ClipboardEvent/DataTransfer boundary and checks the actual four payloads. It does not read or overwrite the operating system clipboard, nor prove paste behavior in another application. The bounded simple-table HTML structure is checked; full multiline-cell/native-parser HTML equivalence is not established. A rejected private composed-multiline row-count assumption remains a diagnostic, not accepted coverage. It is retained in `.runtime/ui-bases-inline-authoring-2026-11-30/export-sink-independent-review-1/first-contract-attempt.json` alongside the bounded accepted serializer/boundary checks.

Direct **Export CSV** serializes the same displayed text with headings, LF row separators and ordinary CSV quoting. It preserves leading spreadsheet formula characters, matching the selected native serializer; it is not a raw typed-data round trip. **Advanced export…** retains the existing reviewed preview and spreadsheet-formula protection option. Validation captures the actual Blob/anchor boundary without a system Save dialog or physical download claim.

The current complete-query export remains bounded by the existing worker deadline, row/cell/field budgets and the 2 MiB output budget. Rich Copy also bounds the combined UTF-8 payload and Markdown padding expansion. Group headers, summaries and covers are not exported as data rows. A changed selected view, search, source version, linked query context, provider or vault refuses a stale publication.

Source, Refresh and Reload from disk remain pane actions. Advanced routes retain Manage views, Configure view, Filters, Formulas and labels, Manage summaries, Group visibility/order, Table presentation, List/Cards settings, reviewed note creation and Advanced export. Adapting their menu setup does not remove their original source-preservation, conflict, Cancel or review assertions.

## Ownership, source precision and readonly behavior

An inline authoring context captures the actual file/path registration, base view, leaf/parent/tree, document/container, vault/root/adapter, provider, selected view, linked context, saved source/version and BOM state. Each queued intent plans from the latest **own acknowledged** source and verifies the physical saved version before committing. Its successor must match the exact planned source and selection with a new confirmed version. It never adopts an arbitrary later disk read as its new baseline.

Opening controls requires a clean current owner. Rapid authorized edits serialize without disabling a focused input merely because another own save is pending. A failed local validation retains its draft and does not consume the authoring owner; stale source/owner/save failures retire the context. Accepted intents can drain after ordinary page closure; file/root/provider retirement cancels work that has not been written. Page pushes retain the hidden parent's DOM/drafts, while disposal aborts listeners, observers, overlays and owned CodeMirror instances.

The planners update proved CST spans and compare the complete expected document semantics. Accepted edits retain unrelated YAML, unknown fields, comments, untouched large-number lexemes, BOM and established line endings. Ambiguous/aliased/anchored/comment-owned changed fields can require Source instead of being reformatted. Foreign Markdown documents, sessions, selections and Undo/Redo histories remain separately guarded by the runtime fixtures.

Genuine cached readonly vaults can open/search/select Views and inspect Results, Copy/CSV availability and Advanced export. Configuration/add controls and Limit/Show all are disabled; forced mutation callbacks must refuse. This is a passive readonly boundary, not permission escalation or a claim that every readonly export was physically published.

## Validation and retained evidence

The application/build/test runs below were recorded on **2026-11-30**. Acceptance closeout on **2026-12-27** independently rehashed the exact current 1,141 source inputs, all 1,213 built artifacts and the retained reports/source copies; it did **not** relaunch the application or rerun those tests. All 83 retained screenshots were reviewed individually at closeout. The private OPFS wrapper required a field its runner never emitted; its original failure remains intact, and a separate revalidation checks the runner's actual source/artifact identities, acknowledgements and cleanup.

The historical validation started at Git `2a11991e2b24ecebc57149ad828abdac28cce8d7`; the current continuation starts at `f479a9f71551fdf40c50218e08dd44b943d55e3b`. Those are separate epochs. The final receipt verifies the current continuation HEAD/index and retains the original snapshot; it makes no claim that Git was unchanged between sessions. The recorded-PID audit was performed at closeout: 103 identifiers were absent and two were decisively reused by newer processes. A first date-conversion attempt is retained as failed; the corrected UTC query has no unresolved identities.

| Gate | Retained candidate-8 values, revalidated at closeout |
| --- | --- |
| Frozen source fingerprint / source count | `2c0e30eec4c112094e6c6d059557c8f62197c67172509f44f95e3d7347b0aa0f` / `1141` |
| Build/check steps | `5` — typecheck, UI build, native build, WASM publish and static-web verification |
| Complete default tests | `5489` cases / `279` modules; `0` failures and `0` skips |
| Separate GitHub regressions | `49` cases / `0` failures |
| Hidden native collections/checks | `1` / `16` |
| Writable genuine WASM/OPFS collections/checks | `1` / `15` |
| Genuine cached readonly collections/checks | `1` / `67` |
| Current visual review | `83` individually viewed images; `0` blockers |
| Native application-window event/state audit | `6` records / `3` windows; `0` show and `0` focus events |
| Process identity audit | `0` unknown and `0` known-live identities |
| Accepted capsule / receipt paths | `.runtime/evidence/bases-inline-authoring-validated-2026-11-30` / `.runtime/evidence/bases-inline-authoring-validated-2026-11-30/receipt.json` |
| Independently verified output status | `See the separate full-output rehash result at .runtime/evidence/bases-inline-authoring-verification-2026-11-30/result.json`; the receipt hash is supplied after sealing, outside documents hashed by that receipt |

The new unit coverage separates planner/CST preservation, actual serialized authoring authority, popover lifetime/focus, each page's own-save continuation/refusal, invalid expression persistence and four-MIME export. DOM/CodeMirror models provide focused regressions; they do not replace current native and genuine WASM runtime acceptance.

Runtime drivers exercise the actual inline controls, their original owned hit targets and trusted keyboard/pointer input. Writable browser validation uses genuine OPFS handles and the same portable file operations. Original file bytes, foreign sessions/history, full layout, recents/preferences and created-fixture inventory are compared through strict cleanup. Scoped model-bound reconciliation accounts only for proved fixture effects. The 83 source-bound images were reviewed individually; a successful later candidate does not relabel retained earlier failures.

All application validation stays hidden/offscreen/nonfocusable with application window event/state auditing and no foreground fallback. This iteration makes no sampled global OS-foreground claim. No OS clipboard, system picker, calendar popup, microphone or policy change is needed for the declared boundaries. Early background startup protection and its earlier incident evidence remain part of the previously accepted milestone, not a new assertion of original platform behavior.

Private producer/evidence roots for final collection are `.runtime/ui-bases-inline-authoring-2026-11-30/reference-discovery`, `inline-panels`, `test-discovery`, the final candidate build/test/runtime directories and the final process/visual/collector receipts. The selected native JS/CSS owner ledgers and supplemental storage/export ledger separate static facts from model/runtime evidence. Final acceptance must bind those files to the fingerprint above and preserve the previous accepted chain.

## Working feature captures and reproduction

These are **local synthetic-fixture captures from the retained 2026-11-30 runs**, copied byte-for-byte into this reviewable documentation directory. They are neither hosted/deployment evidence nor a fresh original-Obsidian comparison. All show the recorded dark-theme state; broader light/mobile/platform comparison remains open.

After building the corresponding native/WASM hosts, the repository drivers create isolated fixtures and run in the background:

```powershell
node tools/smoke.mjs --bases-inline-authoring
node tools/document-actions-web-smoke.mjs --bases-inline-authoring --output=.runtime/example-inline-opfs-review
node tools/settings-web-smoke.mjs --navigation-controls --output=.runtime/example-inline-readonly-review
```

Use new output directories. Native uses a temporary test vault; writable browser validation uses genuine OPFS and a declared chooser boundary; the read-only run uses a cached GitHub fixture. The browser runs do not establish OS folder-picker or live-GitHub integration. New runs produce new evidence and do not replace the retained acceptance epoch.

**Windows native: configure an inactive List view while the current Table stays selected.**

![Windows native: configure an inactive List view while the current Table stays selected.](BasesInlineAuthoring/2026-11-30/views-native.png)

**Windows native, 420px frame: Properties search, visibility and ordering stay inside the viewport. The expanded sidebar leaves the table horizontally scrollable.**

![Windows native, 420px frame: Properties search, visibility and ordering stay inside the viewport. The expanded sidebar leaves the table horizontally scrollable.](BasesInlineAuthoring/2026-11-30/properties-narrow-native.png)

**Writable WASM/OPFS: two sort priorities and their displayed descending result order.**

![Writable WASM/OPFS: two sort priorities and their displayed descending result order.](BasesInlineAuthoring/2026-11-30/sort-opfs.png)

**Writable WASM/OPFS: separate global/view filters and typed numeric comparison.**

![Writable WASM/OPFS: separate global/view filters and typed numeric comparison.](BasesInlineAuthoring/2026-11-30/filter-opfs.png)

**Writable WASM/OPFS: typed manual group visibility and two matching rows.**

![Writable WASM/OPFS: typed manual group visibility and two matching rows.](BasesInlineAuthoring/2026-11-30/group-opfs.png)

**Windows native: unlimited Results with Copy, CSV and retained Advanced export.**

![Windows native: unlimited Results with Copy, CSV and retained Advanced export.](BasesInlineAuthoring/2026-11-30/results-native.png)

**Writable WASM/OPFS, 360px frame: inline configuration and Advanced route remain contained.**

![Writable WASM/OPFS, 360px frame: inline configuration and Advanced route remain contained.](BasesInlineAuthoring/2026-11-30/narrow-opfs.png)

**Writable WASM/OPFS: a retained draft and explicit changed-source refusal.**

![Writable WASM/OPFS: a retained draft and explicit changed-source refusal.](BasesInlineAuthoring/2026-11-30/conflict-opfs.png)

**Genuine cached read-only fixture: disabled mutation controls and available result export actions.**

![Genuine cached read-only fixture: disabled mutation controls and available result export actions.](BasesInlineAuthoring/2026-11-30/readonly-results.png)

## Remaining work and chronology

This report supersedes **ordinary standalone configuration entrypoints and zero/empty-order semantics** in the older feature descriptions. It does not erase their historical receipts or change the bounds of embedded/Source review flows. The earlier November 20–21 reports describe the then-delivered review dialogs; the previous accepted tables/Bases/file-actions report describes compact toolbar reachability before this inline-authoring pass. Their dated counts and then-open items must not be added to or presented as the current acceptance total.

Remaining work includes:

- Kanban rendering/configuration, third-party layouts and broader Bases APIs;
- exact native view-name/collision, last-view removal and external reference-update rules, global property-key rename and uncertain formula/reference rewriting;
- full CodeMirror language/completion behavior, every native operator/value widget, physical IME/mobile/drag/autoscroll and OS clipboard/picker/download behavior;
- wider manual group shapes, date/link/complex manual encodings and all original group presentation/default rules;
- the original direct New note workflow and filter-derived note defaults; the existing reviewed note-creation extension remains available;
- broader formula/date/link/type semantics, unsupported source layouts, remote/arbitrary covers, virtualization, larger vaults and wider embed authoring;
- fresh original-runtime/controlled visual comparison and remaining application UI/UX/roadmap work.

Accessible move controls, strict ownership/version checks, bounded validation and retained Advanced review flows are reconstruction choices where wider original behavior is not proved. None establishes full application parity or roadmap completion.

[Bases feature guide](../Features/BASES.md) · [Feature-parity index](../FEATURE-PARITY.md) · [Evidence index](EVIDENCE.md) · [Roadmap](../Project/ROADMAP.md)
