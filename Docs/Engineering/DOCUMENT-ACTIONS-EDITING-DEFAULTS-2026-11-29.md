# Document actions and editing defaults — 2026-11-29

This continues the default Obsidian UI/UX checkup with linked document views,
Editor defaults, accent controls and normal-note paste/drop handling. The
comparison uses retained default Obsidian 1.15.1 shipped JavaScript/CSS and the
preceding verified release-check chain. It includes no fresh original-app
runtime observation or whole-app pixel-parity claim.

## Changed behavior

- **Open linked view** offers Local graph, Backlinks, Outgoing links, Outline
  and File properties with the selected original split directions. Actual
  providers follow source file changes and Back/Forward, retain pinned group
  navigation, and ignore an unrelated active note. **Link tab** uses the real
  pane overlay and pointer release, including an inactive source; **Unlink tab**
  retires only that membership. Source replacement, Escape, closed targets and
  stale menus are fenced. Descendant input blur during target activation no
  longer cancels the gesture; actual window blur still does.
  Backlinks and Outgoing links use the two exact retained custom SVG symbols,
  now registered through the existing icon system; the icon system is unchanged.
- Joining retains an existing pin and inherits pinning from the target group;
  subsequent explicit pin changes propagate.
  Bound providers adopt a sibling file immediately, while an ordinary Markdown
  tab keeps its own file until later linked navigation. A linked Bases view
  changes only its real query context, preserving its own `.base` file,
  session, serializer and physical bytes. Its context remains usable across
  no-op navigation, and retired source/group authority cannot open a stale
  export or note-creation flow.
- Editor Settings expose the default view, default editing mode and HTML
  conversion controls. An absent editing preference opens Live Preview. Saved
  per-view flags take precedence; changing the editing default updates existing
  editing views without changing Reading views or replacing held documents,
  selections or Undo. Awaited public Vault configuration uses the same validated
  live behavior and version-conflict checks.
- The accent control uses the selected native rounded HSL/foreground rules
  and rounded color swatch geometry. Restore returns to the authored theme.
  A real separate Settings document
  receives loaded theme styles and live accent changes through the production
  mirror. Attribute-only theme/accent updates retain the identities of already
  loaded stylesheet nodes; actual sheet-content changes keep their rebuild path.
  Color values use a declared non-picker boundary; no system color dialog is
  opened.
- Source and Live Preview respect Markdown clipboard priority, authored copy
  markers, selected-text URL wrapping and the saved rich-HTML conversion switch.
  Plugin prevention and intervening source edits are respected. Authenticated
  Files, Outline, Bookmarks and rendered internal links drop at actual
  CodeMirror coordinates with contextual link generation and one Undo. Forged
  tokens and raw pathnames cannot fall through into a source write. Clipboard
  and drag payloads use explicit renderer event boundaries, not the OS clipboard
  or physical drag.

## Validation

Frozen source: `57349a7b985c95525a64b7ad9b01281d8a54bfca8a39d6b90a108f176f40ddfc` (1090 inputs).

| Collection | Count | UI checks |
| --- | ---: | ---: |
| Hidden native | 11 | 317 |
| Published WASM, genuine cached readonly | 3 | 109 |
| Published WASM, genuine writable OPFS | 1 | 33 |
| Total | 15 | 459 |

All 4980 default tests across the exact 258-module manifest,
plus 49 GitHub-vault tests, passed with no failed, skipped or cancelled cases.
The six added feature modules preserve the prior 252-module prefix. All five
build/typecheck/web steps passed. 9 current screenshots
were individually reviewed. 15265 foreground samples recorded
zero intrusions; final ownership audit found no live owned process
(1232 retained records / 303
identifiers). Each routine window, including the separate Settings window,
remained hidden/offscreen with zero show/focus events and no foreground fallback.

The three cached readonly browser collections require renderer Node disabled,
unchanged genuine cache blobs, zero raw/API fallback and real editing refusal.
The separate writable collection mounts a genuine OPFS directory through the
actual chooser route, with an explicit chooser-boundary fixture and no external
system picker. Its 33 workflows exercise the same public
drivers. Full layout, original owners, note/config bytes, inventory, global
recents and per-leaf histories are checked again after settling and cleanup.
Only the actual managed `.obsidian/vault-dotnet-workspace.json` may be
reserialized; its captured opaque state, recents, full layout and histories must
match the live serializer proof. Original `.obsidian/workspace.json` remains
byte-exact. Shutdown is nonce-acknowledged and unforced, with final error-log,
source/artifact and process audits.

The native fixture imports an original empty tab, so its original loaded-file
owner inventory is zero. Native and writable-browser input runs each retain 20
real edit/Undo receipts; the writable browser also retains its pre-existing
loaded file owner. The native empty-start evidence binds original workspace
bytes, the actual imported version and final empty layout. The original file
copy is a post-run observation; its frozen producer and matching runtime import
version establish the fixture origin.

## Evidence and limits

The selected static owners establish the implemented menu, group, history,
Settings and conversion contracts. Runtime proof comes from this application's
hidden native and published-WASM executions. It does not establish all private
workspace/DragManager/plugin APIs, full HTML conversion equivalence, locale/DPI
or accessibility equivalence, general physical focus/drag behavior or whole-app
visual parity. Readonly behavior and writable OPFS are separate observed scopes.
The editor's noneditable-facet proof is separate from genuine readonly-vault
validation. The metadata teardown smoke check retains the actual trusted close
key and running 100ms native effect, then requires that same effect to be
cancelled; no animation clock or duration is changed. The external Properties
fixture retries only an owned EBUSY/open with repeated byte and owner checks,
and never retries a write failure or newer source.

The existing Bases toolbar can stack beyond the visible area of a narrow pane.
That layout remains in the UI checkup; the Bases proof here covers linked query
context and source preservation, with no full Bases UX-parity claim.

Direct editing and alignment of rendered Markdown table cells, the Copy path
submenu (vault path, native full path and Obsidian URL), the global preference
for updating internal links, asynchronous embedded image paste and broader
default palette alignment remain follow-up work. Table rendering, source editing and HTML-table
conversion already exist. Native Number fields use the parsed decimal value,
which can round beyond JavaScript safe precision; exact authored digits remain
in Source and the original-number hint, and unchanged values are not rewritten.
Lossless visible arbitrary-YAML-number presentation is not claimed.

Stable owner/source/request guards and one-transaction drop history are
reconstruction safeguards. Retaining a pre-existing fixed provider preference
on Unlink is an explicit application extension. The implementation does not
claim original-runtime equivalence for these additions. Failed and superseded
runs retain their original reports and are not counted as accepted collections.

All 3,693 starting files remain present, with exact baseline copies retained;
changes are limited to the declared files. The prior 21-receipt/35153-output
chain, complete starting CSS prefix, package/lock, Git HEAD and index are
preserved. No commit or history rewrite is part of this pass.

- [Retained validation receipt](../../.runtime/evidence/document-actions-editing-defaults-validated-2026-11-29/receipt.json)
- [Current collection audit](../../.runtime/ui-document-settings-2026-11-29/candidate-12-collected.json)
- [Native custom link-glyph provenance](../../.runtime/ui-document-settings-2026-11-29/reference-link-icons-revision-1/reference.json)
- [Native Accent swatch owners and scoped styling proposal](../../.runtime/ui-document-settings-2026-11-29/accent-swatch-reference-revision-1/proposal.json)
- [Selected group and overlay owners](../../.runtime/ui-document-settings-2026-11-29/linked-views/reference-group-and-overlay.json)
- [Selected join and pin semantics](../../.runtime/ui-document-settings-2026-11-29/linked-views/reference-join-semantics.json)
- [Selected history and Bases owners](../../.runtime/ui-document-settings-2026-11-29/bases-linked-context/reference-history-bases-sync.json)
- [Selected Settings owners](../../.runtime/ui-document-settings-2026-11-29/settings-defaults/reference-ledger-revision-1.json)
- [Selected editor-input owners](../../.runtime/ui-document-settings-2026-11-29/editor-input/reference-findings.json)
- [Visual review](../../.runtime/ui-document-settings-2026-11-29/visual-review-candidate-12.json)
- [Final process audit](../../.runtime/ui-document-settings-2026-11-29/processes-final.json)
- [Bound native empty-start evidence](../../.runtime/ui-document-settings-2026-11-29/native-empty-owner-audit-revision-1/evidence.json)
- [Animation teardown observation correction](../../.runtime/ui-document-settings-2026-11-29/list-motion-teardown-revision-1/root-integration.json)
- [External Properties fixture guard](../../.runtime/ui-document-settings-2026-11-29/settings-defaults/properties-external-write-revision-2/source-ready.json)
- [Current-source remaining UI follow-ups](../../.runtime/ui-document-settings-2026-11-29/remaining-ui-followups.json)
- [Large Number presentation diagnosis](../../.runtime/ui-document-settings-2026-11-29/settings-defaults/large-number-display-candidate-11-diagnosis.json)
- [Previous accepted List pass](PROPERTY-LIST-CONTROLS-2026-11-29.md)
