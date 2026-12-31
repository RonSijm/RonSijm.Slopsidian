# Bookmarks

**2026-12-28 — Tab-group menus, live stacking and group bookmarks:** source-owned dropdowns, sticky horizontal live stacks, pin/veto-aware Close all and captured Bookmark N tabs are implemented on supported main/popup/sidebar/read-only states. Saved main/popup stacks restore and reveal the selected pane after native restart or OPFS reload/Recent Reconnect. Five build/check steps, 5775 default +49 GitHub tests, 82 hidden UI checks, 18 reviewed originals and actual saved JSON support this bounded delivery. Broader parity remains tracked in Beads. [Behavior, captures and validation](../Engineering/CONTEXT-MENU-INVENTORY.md#tab-group-menus-stacking-and-captured-group-bookmarks-2026-12-28).

**2026-12-28 — Search results menus and copy review:** actual default-sidebar/workspace/popup More menus now offer full-result editable Copy (24 formatting choices and remembered writable preferences) and captured-query Bookmark. Read-only copy remains usable and Bookmark is disabled. Five build/check steps, 5748 default +49 GitHub tests, 80 hidden UI checks, 20 reviewed originals and actual configuration/clipboard transcripts support this bounded delivery. Broader parity remains in Beads. [Behavior, captures and validation](../Engineering/CONTEXT-MENU-INVENTORY.md#search-results-menu-and-copy-review-2026-12-28).

**2026-12-28 — Graph and Web bookmark controls:** captured Graph snapshots, native Web Bookmark/Edit and saved-URL header indicators now retain exact main/popup owners. Current-view commands edit existing file/URL items and review URL removal. Five build/check steps, 5732 default +49 GitHub tests, 90 hidden UI checks, 21 reviewed before/current originals and six actual saved JSON outputs support this bounded delivery; broader parity remains in Beads. [Behavior, captures and validation](../Engineering/CONTEXT-MENU-INVENTORY.md#graph-and-web-bookmark-controls-2026-12-28).

[Feature-parity index](../FEATURE-PARITY.md)

**Reviewed:** 2026-12-27. This is an independently implemented shared
desktop/WASM subset, not the original private Bookmarks controller.

## Open and organize

Enable **Bookmarks** in Core plugins. **Show bookmarks** opens or reveals its
registered pane; **Open Bookmarks in a tab** creates another real workspace
view. Each pane has its own filter and group folds.

Existing `.obsidian\bookmarks.json` groups, order, native creation times and
unknown configuration/item fields are retained. The controls add supported
bookmarks/groups, edit titles/targets, reorder, move and review removals.
Missing or unsupported targets report an error rather than discarding data.
Writes use the existing root/version guards; reloading is explicit when an
external configuration change conflicts.

## File and folder entry points

With Bookmarks enabled, an actual saved file or non-root folder offers
**Bookmark...** in its contextual file actions. A visible saved-file tab or
pane includes that same contribution for its own file, including an inactive
or pinned split. Opening the menu or dialog does not activate a different
pane. A whole-file/folder bookmark changes the action to **Edit bookmark...**;
heading and block bookmarks do not replace the whole-file action.

The contextual dialog fixes the offered file/folder target and focuses its
title. Choose an existing group when adding the item. Editing retains
the item's creation time and unknown fields. If duplicate whole-file entries
exist, the last matching entry is edited, following the retained reference's
lookup behavior. The Bookmarks pane remains the place to remove an item.

An eligible visible saved-file header shows a filled **Bookmarked** action
when its whole-file bookmark exists; it opens the same Edit dialog. The
unbookmarked action stays hidden, matching the retained default reference.
Read-only vaults keep the applicable menu action and existing indicator
disabled. The vault root has no contextual Add bookmark action.

These controls capture their original file, pane, vault, provider and bookmark
configuration. Closing or replacing the pane, replacing/renaming the file,
reloading the configuration or changing permissions/provider invalidates a
retained dialog. A queued save checks the captured owner again before writing;
a refused write keeps its draft available for review. Hidden tabs do not
publish visible-pane file hooks. Graph/browser-specific header contributions,
full private target APIs, drag/drop and ambiguous rename/path identity remain
separate work.

The header offers **Collapse all bookmark groups** and **Expand all bookmark
groups** alongside Add, Add group and Reload. Its actions wrap in a narrow
sidebar instead of clipping. Filtering temporarily reveals matching
descendants without replacing ordinary folds; folds made while filtering
are temporary.

## Graph, Search and folder targets

| Action | Behavior |
|---|---|
| **Bookmark current view** in Graph | Captures detached current graph options, not the last Markdown file. |
| Open an original `type: "graph"` bookmark | Opens a global Graph with its saved filters/options; Ctrl-click opens a new tab. Graph view must be enabled. |
| **Bookmark current search**, or **Bookmark current view** in Search | Captures the actual active Search pane's query, ahead of any older global sidebar query. |
| Ordinary saved-search click | Replaces the normal global Search query and runs it. Search must be enabled. |
| Ctrl-click a saved search | Adds its literal query fragment, or removes the first literal occurrence if already present, then trims the result. This is not token-aware query editing. |
| Open a folder bookmark | Reveals the current folder in a real registered Files pane, including an empty folder. Files must be enabled. |

Graph bookmarks are global presets; local-graph center/depth are not part of
this capture format. The Add/Edit dialog supports Graph, preserves an existing
preset's unknown options and focuses the visible title field.

**Intentional persistence difference:** opening a native graph bookmark does
not overwrite canonical `.obsidian\graph.json`. Its subsequent controls and
camera save with that leaf's independent layout; the saved bookmark is also
unchanged. Ordinary global Graph controls continue to save canonical options.
**Reload controls** can adopt current module options without turning a preset
leaf into a canonical writer.

## Keyboard and independent state

Focus a bookmark row to use the tree keys. Buttons, selects and filter inputs
retain their own normal keyboard handling.

| Key | Action |
|---|---|
| Up / Down; Home / End | Move among visible rows; jump to the first/last row. |
| Right | Expand a group, or enter its first visible child. |
| Left | Collapse an expanded group, or move to the parent. |
| Enter / Space | Open a target or toggle a group; Ctrl opens supported targets in another tab. |
| F2 | Edit this bookmark, not the previously active note's filename. Ordinary file F2 is unchanged. |
| Delete | Open reviewed removal; cancel leaves the item intact. |

Unique original group creation times keep fold identity through rename,
reorder and moves. Undated or ambiguous groups use distinct ancestry/title/
occurrence keys; changing that ancestry/title may reset their folds. Nested
fallback keys grow with the ancestry, not recursively escaped previous keys.
Keyboard focus follows an unambiguous original item and resets safely when
that identity disappears or becomes ambiguous.

The per-leaf `collapsedGroups` state accepts at most 4,096 string keys, each
at most 8,192 characters. Invalid fold state rejects before replacing the
current state. Opaque leaf state is retained and returned arrays are detached.
Independent filters/folds and edited graph presets restore through core
disable/re-enable and full native restart or actual-folder browser reconnection.
Detached old controls cannot mutate the replacement owner.

Read-only GitHub mounts may open cached graph/folder targets and save local
view preferences without editing remote bookmark/note/configuration blobs.
This does not fetch or index an entire remote vault.

## Quick switcher

With Bookmarks enabled, nonempty Ctrl+O queries also match bookmark titles and
their slash-delimited group ancestry. Literal titles, target detail and a
Bookmark flair distinguish these from file/alias rows; group containers are
not suggested. Empty queries remain recent-file suggestions only.

Activation reuses this controller's actual file/heading, saved Search, folder,
Graph and URL dispatch rather than a second navigation implementation.
Ctrl+Enter follows the target's existing modified behavior, including new
file/Graph tabs and saved Search fragment toggling. The new runtime scope opens
file/heading/Search/folder/Graph targets; URL coverage is rendering only.

Configuration reload and disable/re-enable update an open picker. Obsolete
versions, removed/replaced targets, disabled owners and retained old-vault
rows cannot activate. Real cached read-only heading navigation preserves note
and configuration bytes.
[Navigation scope](DISCOVERY.md#quick-switcher-recent-files-and-bookmarks) and
[source-bound acceptance](../Engineering/SWITCHER-NAVIGATION-2026-10-28.md).

## Evidence and remaining work

[Source-bound acceptance](../Engineering/BOOKMARKS-WORKFLOWS-2026-10-28.md)
records both hosts, physical preservation, reviewed captures and focused REA
static provenance. No original runtime or native visual-equivalence claim is
made. Full private trees/controllers, drag/drop, exhaustive target/rename/
shortcut/accessibility behavior and broader durability remain separate.

[Contextual file/folder actions and header acceptance, 2026-12-27](../Engineering/CONTEXT-MENU-INVENTORY.md#contextual-bookmarks-2026-12-27) records the current background native/OPFS/cached-read-only checks and durable captures. The older evidence above retains its original scope.
