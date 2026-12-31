# All 31 core plugins

## Slides menus and SVG embeds, 2026-12-28

Slides now contributes Start presentation to Markdown file/pane menus and keeps its exact command, captured live/saved source, native selection and dialog in the actual main/popup document. Navigation, scoped shortcuts, Exit/Escape, links and window retirement preserve independent drafts/history. Local SVG content uses the shared sanitized renderer. Full Reveal-style rendering/animations/private APIs remain open. [Behavior, actual captures and validation](../Engineering/CONTEXT-MENU-INVENTORY.md#slides-menus-and-svg-embeds-2026-12-28).

## Canvas selection commands, 2026-12-28

Canvas now offers the exact **Jump to group** and **Convert to file...** core
commands through its actual source-document palette. Group-only navigation handles
duplicate/untitled labels, no results and cached read-only. Conversion requires one
supported writable text card, reuses the reviewed acknowledged writer, preserves
card geometry/connections/unknown data and restores the original Canvas on Undo
while keeping the created note. Independent drafts/history remain exact. The
all-card Jump and its Mod+F stay separate. Original native chooser and broader
Canvas presentation remain open. [Behavior, captures, validation and limits](../Engineering/CONTEXT-MENU-INVENTORY.md#canvas-selection-commands-2026-12-28).

## Canvas export command and palette windows, 2026-12-28

An active visible nonempty Canvas now offers **Export as image** through Ctrl+P,
using the exact core command id and the shared PNG-first review. The palette stays
in the popup where invoked and returns to main on later main-window use. Empty,
hidden and inactive Canvas contexts omit the row; captured invocation/provider
guards preserve unsaved boards and independent notes. Toolbar SVG and pane PNG
defaults remain. Browser exposure is an explicit extension to the retained
desktop-only reference. [Behavior, images, validation and limits](../Engineering/CONTEXT-MENU-INVENTORY.md#canvas-export-command-and-palette-windows-2026-12-28).

## Compact Canvas image review, 2026-12-27

**Export as image** keeps primary image choices, the actual prepared preview and
Cancel/Download visible initially in desktop and popup windows. Native **Content
options** and **Export details** disclosures retain optional content and detailed
review; status, errors and actions stay outside scrolling content on narrow or
short layouts. Source omissions, clipped text and lossy compression remain visible
warnings. PNG previews now show the exact prepared PNG rather than an intermediate
SVG. Existing whole/selected-card, format/quality/background, explicit local-content
and no-save defaults remain; the pane action starts at PNG and toolbar at SVG.
[Behavior, images, validation and limits](../Engineering/CONTEXT-MENU-INVENTORY.md#canvas-image-export-review-2026-12-27).

## Graph and Canvas image menus, 2026-12-27

Graph and Local graph pane menus now offer **Copy screenshot**, capturing the
current rendered transparent PNG at the pane document's pixel ratio, including
partial read-only graphs. Canvas pane menus offer **Export as image**, opening
the existing review on PNG in the actual board's document, including popups;
the toolbar retains SVG as its default. Unsaved boards and independent note
drafts are preserved. The browser Canvas entry is an explicit extension to the
retained desktop-only reference. Existing image bounds and optional local-content
choices remain; the compact review is described above and richer exports stay open in Beads.
[Behavior, images, validation and limits](../Engineering/CONTEXT-MENU-INVENTORY.md#graph-and-canvas-image-menus-2026-12-27).

## Table presentation, nested restructuring and Canvas layouts, 2026-11-21

Bases adds reviewed saved Table column widths and row heights, shared by standalone tables and file/inline embeds. Nested Properties adds reviewed Map/List wrapping, singleton unwrapping and entry promotion. Canvas adds reviewed grid, row, column and connected-hierarchy layouts for selected cards and group families. The offline GitHub dialog also waits for its initial cache and index status before enabling Prepare index. 20 fresh desktop/browser collections / 420 checks, 3850 complete default tests in 213 modules and 49 separate GitHub regressions pass; type checking, UI/native/WASM builds and static-web verification pass. [Delivered behavior, evidence and remaining work](../Engineering/PRESENTATION-STRUCTURE-LAYOUT-2026-11-21.md).

In Canvas select at least two independent cards or group frames and choose **Layout selection**. Choose Grid, Single row, Single column, or a left-to-right/top-to-bottom connection hierarchy, then columns/spacing where applicable. Choose **Review layout** after changing those choices, inspect the abstract preview and affected counts, then choose **Apply layout**. Selected groups move with their contents once; unsafe membership changes refuse. One Canvas Undo restores the previous layout; normal Canvas Save applies.


## Group visibility, cross-property transfers and Canvas arrangement, 2026-11-21

Bases implements supported typed group visibility and manual ordering across Table/List/Cards and embeds. Nested Properties copies or moves entries between existing top-level properties in one reviewed transaction. Canvas adds alignment, distribution, grouping and ungrouping for selected cards and frames. 22 fresh desktop/browser collections / 468 checks, 3722 complete default tests in 209 modules and 49 separate GitHub regressions pass; type checking, UI/native/WASM builds and static-web verification pass. [Delivered behavior, evidence and remaining work](../Engineering/GROUPS-CROSS-PROPERTIES-ARRANGE-2026-11-21.md).

In Canvas, select cards or frames and choose **Arrange selection**. Align edges/centers, distribute spacing, group the selected cards or ungroup frames. Groups move with their contained cards once; ambiguous overlap, changed group membership, out-of-range coordinates and no-op actions refuse. Ungrouping keeps contained cards and explicitly reviews incident frame connections. Each applied operation is one Canvas Undo; normal Canvas Save applies.


## Summary management, subtree transfers and background/WebP exports, 2026-11-21

Saved standalone Bases adds reviewed custom summary management and current-view assignments. Nested Properties adds Duplicate, Copy to… and Move into… within the same top-level property. Canvas adds opt-in static local group backgrounds and WebP exports with quality and transparency choices. 18 fresh desktop/browser collections / 366 checks, 3644 complete default tests in 206 modules and 49 separate GitHub regressions pass; type checking, UI/native/WASM builds and static-web verification pass. [Delivered behavior, evidence and remaining work](../Engineering/SUMMARIES-TRANSFERS-BACKGROUNDS-2026-11-21.md).

In Canvas **Export image…**, select **Include static local group backgrounds** to review supported local cover, ratio and repeat images. This choice is independent of local file-card content. Choose **WebP**, its quality and a white/dark/transparent background to preview the actual encoded image before download. Every fresh review starts with content opt-ins disabled.


## Formula authoring, mixed flow and table/JPEG exports, 2026-11-21

Saved standalone Bases now reviews formula authoring and global display labels. Nested Properties extends structural editing to proved mixed-layout flow maps/lists and inline trailing commas. Canvas adds bounded formatted pipe tables and JPEG exports with explicit quality and opaque backgrounds. 20 fresh desktop/browser collections / 430 checks, 3549 complete default tests in 203 modules and 49 separate GitHub regressions pass; type checking, UI/native/WASM builds and static-web verification pass. [Delivered behavior, evidence and remaining work](../Engineering/FORMULAS-FLOW-TABLES-2026-11-21.md).


## Visual filters, nested positions and formatted Canvas exports, 2026-11-21

Saved standalone Bases Table/List/Cards now offer reviewed global and current-view filters, recursive All/Any/None groups and typed property conditions. Nested Properties adds arbitrary final-position moves with First/Last shortcuts and shared Undo. Canvas optionally formats supported Markdown in self-contained SVG/PNG exports, with per-card literal fallbacks and clipping review. 16 fresh desktop/browser collections / 316 checks, 3471 complete default tests in 200 modules and 49 separate GitHub regressions pass; type checking, UI/native/WASM builds and static-web verification pass. [Delivered behavior, evidence and remaining work](../Engineering/FILTERS-POSITION-FORMATTING-2026-11-21.md).


## Bases configuration, multiline YAML and local Canvas export, 2026-11-21

Bases now reviews ordered displayed properties, sort keys and limits. Nested Properties adds exact multiline-text review and structural controls for supported multiline flow collections. Canvas optionally includes local Markdown text and static raster bytes in self-contained SVG/PNG exports. 20 fresh desktop/browser collections / 392 checks, 3385 default tests in 197 modules and 49 separate GitHub regressions pass; type checking and UI/native/WASM builds pass. [Delivered behavior, validation and remaining work](../Engineering/CONFIG-MULTILINE-EXPORT-2026-11-21.md).

In **Export image…**, explicitly choose local file content to include supported existing Markdown note/heading/block text and static PNG/JPEG/WebP bytes. Review identifies inclusions and omissions; note text is literal and clipped to card geometry. Website/rich HTML rendering and other attachment formats remain outside this workflow. Saved versions, live buffers and owners are checked again before downloading. Cached read-only export uses genuine cached content.


## Named Bases views, Canvas scale and nested links, 2026-11-20

Bases now offers reviewed Add, Duplicate, Rename, Move and Remove actions for named views. Canvas mounts content by viewport with bounded detailed cards and lightweight dense-board outlines. Nested Properties displays supported stored note links and offers existing-destination completion with explicit Apply. 20 fresh desktop/browser collections / 382 checks, 3260 default tests in 194 modules and 49 GitHub regressions pass; type checking, native/WASM builds and static serving pass. [Delivered scope, validation and remaining work](../Engineering/VIEWS-SCALE-LINKS-2026-11-20.md).

Canvas now culls offscreen HTML cards and rich resources while preserving full-model selection, fit/jump and history. Dense visible boards retain lightweight outlines and model-based selection instead of allocating one detailed card per node. This is bounded viewport rendering; unrestricted scale and original rendering equivalence remain separate.


## Bases note creation, nested moves and Canvas Jump, 2026-11-20

Standalone Bases Table/List/Cards now review creation of one absent Markdown note with explicit typed properties and exact text. Nested Properties offers reviewed adjacent Move up/down in proven YAML layouts, preserving source spans and shared Undo. Canvas Jump searches existing cards, filters by type and centers selection without changing the model. 22 fresh desktop/browser collections / 442 checks, 3146 complete default tests in 190 modules and 49 GitHub regressions pass; type checking, native/WASM builds and static serving pass. [Behavior, validation and remaining work](../Engineering/NAVIGATION-CREATION-2026-11-20.md).


The [2026-10-28 error logging and read-only I/O acceptance](../Engineering/ERROR-LOGS-2026-10-28.md) renewed both 123-case requested core runs and all 27 source-matched settings badges, with complete error-log audits.

The [pane-resizing snapshot](../Engineering/PANE-RESIZING-2026-10-28.md) also
passes both 123-case runs and all 27 badges. Its receipt separates later
community-plugin edits by another agent; these badges apply only to its tested
source, while newer working-tree source requires a matching record.

[Feature-parity index](../FEATURE-PARITY.md)

**Last reviewed:** 2026-11-20

## How to read this table

The [2026-10-27 verification](../Engineering/CORE-VERIFICATION-2026-10-27.md)
renews the 27 modules requested from Core plugins settings: **123 cases per
host**, with original-reference registration/settings observations. The settings
screen now describes the features individually and obtains **Verified
workflows** from a source- and host-matched completed record. **Available**
means this build lacks that completed record. Neither status is a declaration
of complete native equivalence; the remaining-work column below still applies.

All 27 requested modules now pass all their cases on both hosts. Their wider
implementation status and remaining work below are separate from that verified
workflow scope. Bases and Web viewer retain their earlier evidence.

The whole-catalog **accepted cases** baseline was reaggregated on 2026-10-23: **132/140
cases and 29/31 candidate-complete modules**. The current native core run passes
134 checks across 44 process sessions with 54 stable artifact hashes.
The matching actual-folder WASM scope passes 150 checks. This does not make
the wider renewal complete: its separate native community scope remains
unaccepted, and both exact-release settings corpora remain failed.
[Current evidence and limits](../Engineering/EVIDENCE.md#lifecycle-and-leaf-app-renewal).
Each module includes three common cases: lifecycle,
settings behavior, and full desktop-process restart persistence. Functional
cases account for the remaining denominator.

Matching settings behavior includes matching the **absence** of a settings page
when that is what the reference provides. Adding an invented page does not make
the corresponding case pass.

| Core module / ID | Current implementation status | Accepted cases | Principal remaining work |
|---|---|---|---|
| Files / `file-explorer` | Verified bounded panes, folder/binary operations and trash workflows | 5/5 | [Files panes](FILE-EXPLORER.md) retain imported main/sidedock state, navigation, external refresh and configured Iconize emoji. The combined collection also covers guarded folder rename/move/delete, Windows file/folder Recycle Bin operations and registered PDF/SVG/video/raster viewers; standalone WASM explicitly refuses system trash. Complete private tree/adapter contracts, broader root/concurrent mutations, event equivalence and native interaction remain. |
| Search / `global-search` | Candidate-complete; real workspace-pane subset | 5/5 | [Search workspace panes](DISCOVERY.md#search-workspace-panes) add imported main/sidebar leaves, independent queries/display state, source navigation, owned workers and restart/reconnect. Full native behavior, ranking/presentation/explanation, private result trees/controllers and unindexed remote-vault coverage remain. |
| Quick switcher / `switcher` | Verified settings/filter/alias/navigation subset | 5/5 | Options/creation with shared note placement, literal aliases, real recent-file order and nested bookmark dispatch pass both hosts, including restart/reconnection, stale owners and cache-only GitHub. Exact native ranking/ignored-file/result-limit behavior, full viewers and private/modal comparison remain. [Scope](DISCOVERY.md#quick-switcher-recent-files-and-bookmarks). |
| Graph view / `graph` | Verified independent graph, sharing and control subsets | 5/5 | [Saved graph bookmarks](BOOKMARKS.md#graph-search-and-folder-targets) now open leaf-local presets without replacing canonical options. [Bounded SVG/PNG export, group opacity and section defaults](../Engineering/VISUAL-AUTHORING-2026-11-20.md) are also accepted. Native physics/rendering, private API and visual equivalence; broader worker/resource/scale acceptance remain. |
| Backlinks / `backlink` | Candidate-complete; real workspace-pane subset accepted separately | 4/4 | [Imported main/sidebar panes](BACKLINKS.md) add independent targets/filter/sorts/context/folds, guarded Source navigation and restart/read-only workflows. Original-runtime equivalence, per-note overrides and complete private interfaces remain. The historical 4/4 contract is unchanged. |
| Canvas / `canvas` | Verified settings/interaction and bounded vault-transition subset | 5/5 | Eight observed options and six modifier-drag creation modes retain their shared-host evidence. The later teardown failure is now fixed through shared preflight persistence and non-saving post-unload cleanup; [actual dirty Canvas vault changes](VAULT-TRANSITIONS.md) preserve saved data, pins and opaque state on both hosts. [Exact Markdown sections, searchable choices, real low-zoom retirement and connection previews](../Engineering/VISUAL-AUTHORING-2026-11-20.md) are now accepted. [Literal SVG/PNG export and reviewed text-card conversion](../Engineering/EDITABLE-DATA-AND-CANVAS-2026-11-20.md) are now accepted. [Optional local note/static-image export](../Engineering/CONFIG-MULTILINE-EXPORT-2026-11-21.md) extends literal exports. Broader original-picker/device/gesture behavior, further large-board performance, wider formats/rich-content exports and private/visual parity remain. |
| Outgoing links / `outgoing-link` | Verified registered-target/workspace-pane subset | 4/4 | [Imported main/sidebar ItemViews](DISCOVERY.md#outgoing-links-workspace-panes) add independent targets/folds, guarded heading/block/attachment and exact alias-source navigation, live metadata, cleanup and restart/read-only workflows on both hosts. Both interfaces now share Files and links placement and refuse missing subpath creation. Full private/native grouped views, linkification and reference comparison remain. Historical core counts are unchanged, not renewed by these slices. |
| Tags view / `tag-pane` | Verified imported workspace-pane subset | 4/4 | [Tags panes](DISCOVERY.md#tags-workspace-panes) add independent native-shaped state, nested defaults, real Search/tree keys and lifecycle/persistence. Original counting/case semantics, private filter/trees, shared fold import, broader scale and presentation remain. |
| Footnotes / `footnotes` | Verified bounded workspace-pane, authoring and inline/Reading workflows | 4/4 | [Footnotes panes](DISCOVERY.md#footnotes-workspace-panes) retain independent targets and async ownership. [Definition editing](DISCOVERY.md#editing-a-footnote-definition) adds guarded drafts and source-editor Undo/Redo. [Inline/Reading support](DISCOVERY.md#inline-footnotes-and-reading) adds generated definitions, mixed numbering, exact ranges, sanitized endnotes and local reference/back navigation; final 2026-11-14 host acceptance passes with restart/read-only refusal and renderer renewal. Native editable-embed UI/API equivalence, broader/nested grammar, grouped following, full private APIs and runtime scale remain. The historical 4/4 contract is unchanged. |
| Properties view / `properties` | Verified typed/workspace-pane and bounded numeric/control subset | 5/5 | [Local/catalog ItemViews](APPLICATION.md#properties-workspace-panes) retain independent state, guarded inline edits, exact YAML-key navigation, live file/factory APIs and lifecycle/restart/read-only workflows. Supported lossless numeric literals and composition/control guards also pass the combined collection. Full native/private provider/FileView shape, all types/serialization, physical IME, keyboard/groups/scale and original comparison remain. Historical core counts are not renewed. |
| Page preview / `page-preview` | Verified Markdown subset | 4/4 | Custom/binary target views, full native enum/private preview machinery, broader sources and visual/timing comparison. |
| Daily notes / `daily-notes` | Candidate-complete | 5/5 | Original-runtime equivalence and any behavior beyond the fixed candidate contract. |
| Templates / `templates` | Candidate-complete | 5/5 | Original-runtime equivalence and additional template/editor edge cases. This is not Templater support. |
| Note composer / `note-composer` | Verified guarded shared subset | 5/5 | [Merge/selection/heading, templates/settings, reference repair and real file/editor menus](NOTE-COMPOSER.md). Imported shared link preferences now apply to replacements. Full template semantics, cross-file undo, native/private behavior and reference comparison remain. |
| Command palette / `command-palette` | Candidate-complete | 5/5 | Original-runtime equivalence and commands introduced by the remaining application/features. |
| Slash commands / `slash-command` | Verified independent editor subset | 4/4 | Original ranking/hotkey presentation and complete context rules remain. A bounded public EditorSuggest host is implemented and exercised separately; full native suggestion/scoring/private API equivalence is not established. |
| Editor status / `editor-status` | Verified owned modes/status subset | 4/4 | Actual checked Source/Reading/Live Preview menu, active-file visibility, no-settings behavior, unknown data, disabled-control cleanup and restart/reconnect pass both hosts; all four native candidate cases pass. Full private/list/visual equivalence remains; [editing scope](APPLICATION.md#editing-modes-and-ownership). |
| Bookmarks / `bookmarks` | Verified organization/graph/navigation/tree subset | 5/5 | [Bookmarks](BOOKMARKS.md) supports actual Graph/Search capture, native modified searches, registered Files reveal, independent folds/tree keys and [Quick switcher dispatch](BOOKMARKS.md#quick-switcher). Full native target types/private APIs, drag/drop, ambiguous identity/rename resolution and original-runtime comparison remain. |
| Format converter / `markdown-importer` | Verified seven-format shared subset | 4/4 | Native sequential cancellation/failure counts, bulk-undo/timestamp semantics, original link-format preferences and original-runtime/private interface comparison. |
| Unique note creator / `zk-prefixer` | Candidate-complete | 4/4 | Original-runtime equivalence and wider format/collision edge cases. |
| Random note / `random-note` | Candidate-complete | 4/4 | Original-runtime equivalence and any additional reference configuration/selection behavior. |
| Outline / `outline` | Verified bounded metadata/pane/authoring subset | 5/5 | [Outline panes](OUTLINE.md) add imported main/sidebar leaves, independent targets/filter/folds, guarded navigation/owner cleanup and source-preserving subtree drag/keyboard/menu reorder with one-step Undo/Redo, peer refresh, exact BOM/CRLF save and conflict/read-only refusal. Complete native15/WASM27 collections are renewed on main `212ef2f3`; this separate application scope does not renew the core-module benchmark. Full private trees/controllers, physical OS/IME/scale, exhaustive Unicode/metadata/native presentation and original comparison remain. |
| Word count / `word-count` | Verified selection-aware subset | 5/5 | Frontmatter/Source selection, fixture script rules and UTF-16 counts have shared acceptance. Exhaustive legacy Unicode equivalence, rendered-text selections, native timing/presentation and wider APIs remain. |
| Slides / `slides` | Verified independent presentation subset | 4/4 | Richer renderer/embeds, native Reveal.js animations and private interfaces remain unclaimed. |
| Audio recorder / `audio-recorder` | Verified synthetic-audio subset — Codex claim completed 2026-10-21 | 4/4 | Four shared groups pass for explicit permission/start/stop, preview, exact binary attachments, guarded note insertion, playback and lifecycle/restarts, including full native integration. Native controls retain a usable minimum width in scrollable narrow panes. [Scope and evidence](AUDIO-RECORDER.md): physical devices/OS permissions, duration/seek behavior, full native/private APIs and original comparison remain. |
| Workspaces / `workspaces` | Verified named-profile/import-export subset; first-open import is separate application behavior | 5/5 | Named-profile exchange, opaque data, staged loads, conflict guards and restarts retain their accepted scope. Separate application workflows add first-open import and explicit replacement when Workspaces is disabled; the observed original one-window floating command-import/persistence subset now passes both hosts. This does not renew the core-module benchmark. [Scope](WORKSPACES.md): missing providers, stacking/group variants, runtime floating-profile exchange, multiple/maximized/zoomed windows, cursor/scroll/history and full native module/API equivalence remain. |
| File recovery / `file-recovery` | Verified saved-text recovery subset — Codex claim completed 2026-10-21 | 5/5 | Durable per-vault snapshots for Markdown/Canvas/Bases, searchable history/preview, guarded restore/recreation, retention and lifecycle pass four actual groups on each host. [Scope and evidence](FILE-RECOVERY.md): native database import/storage parity, visual diffs, full private/CLI interfaces and abrupt-failure acceptance remain. Unsaved text is handled by the separate shared draft/provider workflow, not saved-file snapshots. |
| Publish / `publish` | Missing; service-dependent | 0/4 | Authorized account/site flow, selection/upload/update and actual published-site verification. |
| Sync / `sync` | Missing; service-dependent | 0/4 | Authorized remote/account flow, second-client changes, attachments, conflict handling and service compatibility. |
| Bases / `bases` | Verified table/query/summary subset — Codex claim completed 2026-10-21 | 5/5 | Table views, guarded edits and configurable whole-result/group summaries with bounded custom formulas pass four original and four summary groups on each host. [Explicit local file/inline embed property editing](../Engineering/EDITABLE-DATA-AND-CANVAS-2026-11-20.md) extends the later Table/List/Cards subset. Standalone Table/List/Cards also offer [reviewed columns, sort keys and row limits](../Engineering/CONFIG-MULTILINE-EXPORT-2026-11-21.md). [Remaining scope](BASES.md): additional view types, wider embed contexts, complete formula/type/plugin APIs and original-runtime comparison. |
| Web viewer / `webviewer` | Verified desktop browsing/article/network-filtering subsets — Codex history title/address order claim completed 2026-10-25 | 4/4 | [Visit context menus](WEB-VIEWER.md#visit-context-menu) add right-click/keyboard open-new-tab, open-in-owning-unpinned-tab, guarded removal and explicit write-only URL copying with native overlay/focus protection. One hundred and sixty-five focused groups renew browsing/history/[Reader](WEB-READER.md)/[clipping with supported ordered-list starts](WEB-CLIPPING.md#ordered-list-numbering)/[zoom](WEB-ZOOM.md)/[ad blocking](WEB-ADBLOCK.md)/appearance/progress/menus/copy/list numbering/[table span expansion](WEB-CLIPPING.md#merged-cell-tables)/[selected text](WEB-CLIPPING.md#selected-text)/[optional clipping properties](WEB-CLIPPING.md#note-properties) and [vault-local clipping defaults](WEB-CLIPPING.md#property-defaults) and [Reader font-size/spacing](WEB-READER.md#font-size-and-line-spacing) and [Reader selected text](WEB-CLIPPING.md#reader-selection) and [paragraph spacing](WEB-READER.md#paragraph-spacing) and [letter spacing](WEB-READER.md#letter-spacing) and [custom width](WEB-READER.md#custom-article-width) and [custom font families](WEB-READER.md#custom-font-family) and [per-article positions](WEB-READER.md#per-article-progress-history) and [reviewed matching-visit removal](WEB-VIEWER.md#remove-matching-visits) and [local date filters](WEB-VIEWER.md#history-date-range-filters) and [checkbox selection](WEB-VIEWER.md#select-and-remove-visits) and [one-step removal undo](WEB-VIEWER.md#undo-a-history-removal) and [reviewed one-step redo](WEB-VIEWER.md#redo-a-history-removal) and [reviewed history-note snapshots](WEB-VIEWER.md#save-shown-history-to-a-note) and [checked-visit note snapshots](WEB-VIEWER.md#save-selected-history-to-a-note) and [chronological history ordering](WEB-VIEWER.md#history-order) and [automatic age retention](WEB-VIEWER.md#automatic-age-retention) and [reviewed visit limits](WEB-VIEWER.md#visit-limit) and [cached site icons](WEB-VIEWER.md#site-icons) and [per-site zoom](WEB-ZOOM.md#site-preferences) and [full-page Markdown](WEB-CLIPPING.md#full-page-markdown) and [selected-history tab opening](WEB-VIEWER.md#open-selected-visits) and [title/address order](WEB-VIEWER.md#title-and-address-order) across 73 processes; the latest transition-bound renewal has 150 hashes. [Remaining scope](WEB-VIEWER.md): wider history actions and additional icon formats, original private APIs, richer clipping/media, unsupported cosmetic rules/scriptlets and automatic subscription refresh, font-file imports/semantic anchors and reference comparison. WASM is explicitly unavailable. |

**Accepted snapshot totals:** 132/140 cases; 29 candidate-complete, no partial
and two not-tested modules. No cases failed in that completed report, but
**eight requirements remain untested**: four each for Publish and Sync.
Counts are not percentages of the whole product.

**Historical baselines:** the editor-mode milestone passed 130/140 and 28/31
across 115 native groups, 37 process sessions and 37 stable hashes. Its named
accepted copies remain unchanged. The Canvas milestone passed 126/140 and 27/31 across
109 native groups and 34 process sessions. The earlier 2026-10-21 report passed 119/140 cases and
21 complete modules across 85 groups and 26 process sessions. The 2026-10-20
report passed 60/140 cases and nine complete modules; fourteen subsets had
lifecycle/vault-isolation/restart coverage. These snapshots are candidate-contract evidence, not full
original-runtime/API parity.

## Important details about the existing implementations

**Editor status** is an independently owned active-Markdown button/menu, not
just the earlier header toggle. Source/Live Preview choices persist separately
per leaf; Reading remembers the editing choice. Standard state uses
`mode: "source" | "preview"` plus Boolean `source`, with no third public
`getMode()` value. A same-file transition preserves dirty text and undo without
saving. Missing source on a loaded leaf retains its choice; only a new
unspecified view consults `app.json.livePreview`. Missing global preference
retains this project's Source default, unlike the reference's Live Preview
default. There is no module settings page. Disabling removes the owned button,
open menu and listeners, not the underlying mode capability. The reference's
hidden-module list, private editor machinery and visual/timing behavior are
not reproduced or established. Six new real mode groups and the existing four
editor-chrome groups pass on both hosts, including widget/task edits, shared
extension ownership, exact bytes, conflicts and restart/reconnect.

**Quick switcher** reads and preserves `showExistingOnly`, `showAttachments`
and `showAllFileTypes`, with defaults false/true/false. The all-types checkbox
appears only when `app.json.showUnsupportedFiles` is enabled; hiding it does
not discard its stored value. Markdown and actual registered file-view types
are supported; all-types can additionally list unsupported files, whose open
action still fails explicitly rather than pretending a viewer exists.
Unresolved references retain their source context and Markdown URI decoding
for guarded creation. Existing-only removes those suggestions without disabling
explicit creation, including Shift+Enter. Actual desktop and permissioned-folder
WASM workflows cover Canvas opening, filtering, cancellation, relative targets,
unknown/BOM preservation and reload/reconnect. Distinct literal frontmatter
aliases now add actual file/new-tab opening, dirty/external/rename updates,
stale-control refusal and cache-only GitHub workflows. Empty queries now use
vault-owned recent-file order; nonempty queries include actual nested bookmark
targets. Canvas/Base remain documents with attachments hidden when their
provider is registered. History imports at original-layout startup, survives
restart/reconnection and stays outside named-profile snapshots. Exact native
ranking/ignored-file/result-limit behavior, the complete attachment-viewer set
and private interfaces remain unestablished.
[Navigation scope](DISCOVERY.md#quick-switcher-recent-files-and-bookmarks).

**Format converter** implements all seven observed choices: Roam tags,
Roam highlights/tasks, Bear highlights, numeric Zettelkasten links, numeric
links with readable aliases, and legacy frontmatter names/list values.
Every choice is opt-in. Its real modal provides read-only per-file previews,
explicit apply confirmation and version-guarded inverse undo while the dialog
remains open. Matching raw code/comments are converted too, as the warning
states; these are not parser-excluded transformations. The shared batch refuses
dirty views, changed roots/versions, ambiguous numeric IDs, unreadable notes,
applicable invalid YAML and more than 256 changed notes. Supported YAML edits
retain precise numeric literals, comments/anchors, BOM/CRLF and untouched data.
Actual desktop and real-folder browser scenarios cover cancellation, a retained
closed-dialog action, apply/undo, clean editor refresh, concurrent changes,
disable-owned cleanup and restart/reconnect. Native sequential/bulk-undo
behavior and timestamp preservation are not claimed.

**Daily notes, Templates and Unique note creator** read compatible module
configuration, preserve unknown fields, and implement the exercised date/time,
folder, template and collision workflows. Existing notes/templates must not be
silently overwritten. Core Templates implements its supported
`{{title}}` / `{{date}}` / `{{time}}` substitutions; it is not a JavaScript
template engine.

**Outgoing links** supports grouped destination/subpath occurrences, resolved
and unresolved note targets, safe missing-note creation, headings/blocks,
unlinked note-name/alias mentions, dirty edits, undo/redo, external changes and
target rename refresh. Pin/follow and linked/unlinked collapse state persist.
Registered file views can open attachments instead of restricting every action
to Markdown. Actual PNG and Canvas navigation, modified-click tabs, provider
disable/re-enable and exact-byte preservation pass the expanded eight-group
shared scenario. Unknown extensions and non-Markdown subpaths remain disabled;
there is no fake PDF/SVG/video viewer. Reading links share the registered-target
navigation. The [raster leaf subset](APPLICATION.md#raster-image-leaves) includes
fit/zoom, live refresh, decode errors, rename and restart/reconnect.
Real imported main/sidebar `outgoing-link` ItemViews now add independent
follow/fixed notes, section folds, guarded stale-source navigation, provider
cleanup and restart/reconnection. Both hosts pass cache-only read-only GitHub
navigation and refuse missing-note creation. The existing sidebar remains.
[Pane scope and evidence](DISCOVERY.md#outgoing-links-workspace-panes).
Outgoing still does not supply complete native grouped/private views, one-click
unlinked mention linkification or all new-note-location preferences. Guarded FileManager
renames now rewrite supported note/property/Canvas references; this is distinct
from automatically repairing arbitrary external filesystem renames.

**Tags and Footnotes workspace panes** now restore real main/sidebar providers
with independent state, guarded navigation, live metadata, core cleanup and
restart/reconnect on both hosts, including genuine cache-only GitHub browsing.
Their [bounded acceptance](../Engineering/DISCOVERY-PANES-2026-10-28.md) does not
renew whole-core badges or accept the then-separate Backlinks implementation.
The [Backlinks follow-up](../Engineering/BACKLINK-PANES-2026-10-29.md) fixes those
compilation errors and adds its own source-bound workspace-pane acceptance.
Native editable footnote embeds and complete private views
remain unimplemented; the fixed case totals above are unchanged.

**Bookmarks** reads existing `bookmarks.json` data and preserves unknown fields,
groups and unsupported items. Actual controls add supported files/folders/
headings/blocks/searches/graphs, rename/reorder/move/remove items and filter
views. [Graph/Search capture, registered Files reveal, independent folds and
keyboard controls](BOOKMARKS.md) pass both hosts with restart/reconnection and
cache-only GitHub navigation. Graph presets intentionally keep options per leaf,
not in canonical `graph.json`. Writes are root/version guarded. A missing target
is an error, not a reason to discard its bookmark or silently create a file.

**Workspaces** has a real named-profile manager, distinct from automatic
layout persistence. Its guarded `.obsidian\vault-dotnet-workspaces.json` retains
split/tab/pin/Source/Reading/Live Preview/sidebar/custom state and unknown data. Reviewed imports
copy compatible original named profiles and retain their full original JSON;
explicit exports merge supported state back into `workspaces.json`, preserving
other profiles, active selection, BOM and opaque fields. Original automatic
`workspace.json` is untouched. Staged loading handles tested creator/close/save
failures without abandoning the previous editors. [Usage, evidence and limits](WORKSPACES.md).

**Properties** has current-file and vault-catalog controls with supported
typed values and case-insensitive type assignments in `types.json`. YAML edits
retain the body, BOM/CRLF, supported comments/anchors and untouched numeric
lexemes. Invalid numeric/calendar values, duplicate keys, unsupported
alias-changing edits, stale dialogs and conflicting external versions are
refused rather than coerced. Vault-wide property renames preflight all notes.
Live Preview/Reading also exposes real inline rows and Add/edit/remove controls
while Properties is enabled; raw Source hides that panel. Existing guarded
dialogs perform the writes, and actual Dataview sees the changed properties
through real metadata resolution events. Cancelled Add writes nothing.
Explicit YAML edits can normalize whitespace. This does not establish every
native type, serialization, sidebar/private provider or metadata API.

**Word count** excludes frontmatter from whole-document counts and counts a
nonempty Source selection verbatim, including selected frontmatter. Characters
use UTF-16 string length, including CRLF and emoji surrogate pairs, not code
points or graphemes. Independent word rules cover the exercised numeric,
apostrophe/hyphen, Han, kana, Korean, Tamil and Tibetan cases. Reading counts the
whole Markdown body rather than a hidden Source selection. Four actual shared
editor-chrome groups passed on desktop and real-folder WASM, including real
selection, edit/undo/redo, lifecycle and restart/reconnect. The modern Unicode
letter categories are not proven equivalent to every entry in the reference's
legacy table; rendered-text selections, exact timing/presentation and broader
native/API behavior remain unestablished.

**Outline** uses the actual metadata heading cache, with a parser fallback for
current text, rather than a separate ATX-only scan. ATX and Setext headings nest
under the nearest preceding shallower heading, including skipped levels.
Supported frontmatter, comments, indented code and variable-length fences are
excluded. Actual buttons fold individual sections or collapse/expand all;
Source selection and Reading scroll update the active heading. Dirty edits,
undo/redo, guarded saves and external replacements refresh the tree. The shared
scenario exercises exact BOM/CRLF bytes, navigation, public event payloads,
retained-listener cleanup and restart/reconnect. Search/follow controls,
drag/reorder, richer state and generic core-leaf/private interfaces remain.

**Graph** is a real independent SVG/worker global/local graph with resolved,
unresolved, orphan and tag nodes, navigation, filters/groups/depth/display
controls, pan/zoom/drag and live metadata updates. Global configuration uses
guarded versioned writes; local controls/camera live in leaf state. Work is
bounded to 10,000 nodes, 100,000 links and a three-second worker deadline.
The reference's physics, animation, private renderer and pixel output are not
reproduced or accepted by these scenarios.

Graph image review now freezes a completed, current, issue-free indexed scene
without fetching missing content. SVG/PNG offer camera or whole-matching frames
and white/dark/transparent backgrounds. Images are bounded to 4,096 pixels per
side, 16,000,000 total pixels and 8 MiB each for prepared SVG/PNG. Group opacity
and individual Filters/Display/Forces defaults retain unknown settings and respect
global versus leaf-local state; retired workers cannot fail a newer graph.
[Detailed independent scope and both-host evidence](../Engineering/VISUAL-AUTHORING-2026-11-20.md).

**Canvas** opens actual JSON Canvas files with text/file/web cards, groups and
edges, independent DOM/SVG interaction, pan/zoom, selection/move/resize,
connections, undo/redo and guarded two-second autosaves. Supported writes
preserve unknown JSON fields; stale saves retain dirty data. Limits are 5,000
cards, 20,000 edges, integer geometry within +/-10,000,000 and 100 undo states.
Inspector/Graph controls use responsive top-layer panels in narrow leaves.
Desktop embedded website loading is currently disabled by Electron policy;
explicit external opening exists. Browser iframe previews are opt-in,
sandboxed and no-referrer; real external-page loading has not been accepted.

### Canvas settings and interaction

All eight observed options are implemented through actual controls, guarded
native/browser settings persistence and the shared Canvas view:

| Preference | Supported behavior |
|---|---|
| `newFileLocation` | Root, current folder or specified folder for actual new Canvas files. |
| `newFileFolderPath` | Conditional specified-folder control; hiding it retains its saved value. |
| `defaultWheelBehavior` | Pan or zoom; Ctrl/Cmd or held Space inverts the preference, Shift pans horizontally, and line/page deltas are normalized. |
| `defaultModDragBehavior` | Ctrl/Cmd-drag an empty rectangle, then use a creation menu or directly add a text card, note, media, website or group. Reverse drags retain normalized geometry. |
| `cardLabelVisibility` | Always, on hover or never. |
| `snapToGrid` | Grid snapping for movement and resizing; Ctrl/Cmd bypasses snapping. |
| `snapToObjects` | Object-edge snapping for movement and resizing; Ctrl/Cmd bypasses snapping. |
| `zoomBreakpoint` | Numeric range -0.7 to 2.4 in 0.01 steps, live value output and Restore default to zero. Detail visibility uses `scale > 2 ** (-1.7 - value)`. |

Creation uses undoable, autosaved Canvas nodes rather than modifying referenced
notes or attachments. Note/media choices now review searchable existing files
and indexed Markdown headings/blocks; source/target changes retire the review.
The bounded shared completion ranking does not establish original-picker parity.
Website creation accepts only HTTP(S) without embedded
credentials and reports invalid input visibly. Cancelled, detached and stale
dialog actions cannot create a node in another view/vault.

Nine actual feature groups pass on each host, with twelve additional browser
storage/bootstrap groups. They cover real selects, slider bounds/reset,
pointer rectangles, every creation preference, exact bytes, saved undo,
conditional folder values and provider/process restart or folder reconnect.
The settings case is recorded only after these workflows and restoration pass.

Low zoom now actually disposes Markdown/image/background owners and removes
iframe content, retaining board geometry, selection, inspector draft and history.
Remount uses current source; website previews require another explicit action.
File cards use the existing exact Markdown heading/block resolver. Connection
drags show a transient SVG path; Escape cancels without history and a valid
release makes one normal undoable edit, including after inspector focus. Genuine cached read-only vaults retain supported Canvas previews; mutation
and history actions refuse. [Both-host acceptance and bounds](../Engineering/VISUAL-AUTHORING-2026-11-20.md).
General virtualization, full-content image export beyond the supported formatted-text/raster subset, additional formats,
original device/gesture/private/visual parity and original-runtime execution remain open.

### Canvas image export and text-card conversion

**Export image…** reviews the whole board or current selection as self-contained
literal SVG/PNG/JPEG/WebP, with explicit dimensions. SVG/PNG/WebP support white, dark or
transparent backgrounds; JPEG requires white or dark and reviews 10–100% quality.
By default, text cards are plain text; referenced notes, media, websites and group
backgrounds use path/URL placeholders, without reading referenced content. Explicitly
select **Include local note text and static local images** to review supported
Markdown note/heading/block text and PNG/JPEG/WebP bytes. Note text is escaped and
clipped; websites, rich HTML and other attachments retain placeholders. Saved and
live referenced sources are checked again before download.
[Local-content scope and limits](../Engineering/CONFIG-MULTILINE-EXPORT-2026-11-21.md).
Choose **Format supported Markdown** to include supported inline styles and bounded
pipe tables in text cards and included notes. Review lists literal fallbacks and
clipping; unsupported Markdown retains its literal text.
[Table/JPEG behavior and bounds](../Engineering/FORMULAS-FLOW-TABLES-2026-11-21.md).
Limits are 4,096 pixels per side, 16,000,000 pixels and 8 MiB per SVG/PNG/JPEG/WebP; local
PNG/JPEG/WebP preparation has a five-second deadline. Stale model/selection/owner reviews
refuse and owned resources are released. Cached read-only boards may export.

For one selected text card, **Convert to Markdown…** reviews an absent destination
in an existing folder and the exact text (at most 262,144 characters). Creation
uses the actual host acknowledgement, then rechecks source and target after
workspace cleanup before replacing the card in one Undo step. Identity, geometry,
edges and opaque JSON survive. **Undo restores the card and keeps the created
file**; normal Canvas saving applies. Cancel before creation writes nothing.
Confirmed files remain after later refusal; an unconfirmed outcome asks the user
to inspect the path. Read-only conversion refuses before authoring IO.
[Both-host validation and remaining limits](../Engineering/EDITABLE-DATA-AND-CANVAS-2026-11-20.md).

**Page preview** uses real top-layer Markdown popovers without creating
hidden workspace leaves. Reading links default to no modifier; editor/Search/
tab headers and the registered Files/Outline/Graph sources default to Mod.
Boolean overrides and dynamically registered sources use `page-preview.json`.
Actual note/heading/block previews, local images, sanitized content, dirty/
external refresh, dismissal, public HoverPopover and CommonJS source ownership
passed on native and real-folder WASM. Other file types, native hover-state enum
values and private preview views remain unsupported/unestablished.

**Bases** now opens real `.base` documents in shared table views with bounded
worker queries, supported formulas, sorting/grouping and guarded typed note
property writes. Configurable column summaries cover the whole filtered/limited
result and full groups across pages. Built-in numeric/date/checkbox/count
formulas and bounded custom `values` expressions are supported. Four table and
four summary groups pass on each host, including external conflicts, unknown
YAML, dirty edits/undo, stale actions and restart/reconnect.
[Explicit local file/inline embed property editing](../Engineering/EDITABLE-DATA-AND-CANVAS-2026-11-20.md) now uses visible Source review.
[Remaining scope](BASES.md) includes other view renderers, wider embed contexts, complete
functions/type/plugin APIs and original comparison.

**Sync and Publish** cannot be marked compatible based on an enabled switch,
a local-only imitation, or untested service calls. The required authorized
end-to-end service scenarios remain outstanding.

**File recovery** snapshots saved Markdown/Canvas/Bases text on open/save and
scheduled checks, with five-minute/seven-day defaults. History lives in the
independent, root/version-guarded `.obsidian/vault-dotnet-recovery.json` and
survives full native/browser restarts. Restore reviews reject dirty views and
external replacements; the replaced saved text is retained before writing.
Missing files/parents can be recreated. [Remaining scope](FILE-RECOVERY.md)
includes native history import/storage behavior, visual diffs, broader APIs,
abrupt-failure testing and unsaved-draft recovery.
