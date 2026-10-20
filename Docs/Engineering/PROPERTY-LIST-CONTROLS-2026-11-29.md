# Default Properties List controls — 2026-11-29

This continues the requested default Obsidian UI/UX checkup. Ordinary List, tag and alias values now use direct editable DIV fields, focusable pills and the retained default widget styling. Routine native and browser validation stays hidden and non-focusable, including popouts; it has no foreground fallback.

## Completed in this bounded pass

- Ordinary items use double-click/Enter to edit, Escape to cancel, Enter or blur to accept, native pill arrow navigation, Backspace removal and direct remove icons. Permanent Edit/Apply buttons are removed from ordinary values. Explicit multiline values keep their existing reviewed textarea extension.
- Empty add fields, no-op edits and scalar-backed authored lists keep exact YAML until an intentional change. Ordinary List duplicates and literal delimiters are retained. Aliases trim new values and reject exact duplicates; tags preserve their supplied spelling and use their own validation, duplicate feedback and global tag completion.
- Recognized note links, external List links and tag searches retain their actual navigation. Original source/session, pending/composition, readonly, stale type and owner checks guard edits and returned focus. Accepted source changes retain the original BOM, CRLF, unrelated YAML/body bytes and one Undo.
- Authenticated app-local sources supply internal note, selected-note, heading, bookmark and rendered internal-link drops into ordinary Lists. Current source/view/vault/file/settings identities are rechecked inside the queued write. Real OS drag is not part of this acceptance.
- Cancelling a stale List after an incompatible external Text preference now keeps one stable readonly presentation of the original array. The renderer no longer repeats its focus/rebuild cycle; source, saved state and Undo history are unchanged.
- Properties collapse uses the selected original 100ms box motion and curves, all three collapsed classes, final hidden state and transient cleanup. The original row-hide rule runs before measurement; this report does not claim that all rows visibly slide closed. Stable owner, reduced-motion and teardown fences are reconstruction safeguards.
- The preceding accepted scalar Text/Number/Date/DateTime/Checkbox flows are retained and exercised again on the current application. The native contenteditable input helper remains byte-identical to its accepted newline lab.

## Validation

Frozen source: `21cd19797dfd9a16340dfd982328ea335640b69ae9aa9c2492e865dd17cfa6ec` (1072 inputs).

| Collection | UI checks |
| --- | ---: |
| Native properties | 13 |
| Native editor-chrome | 109 |
| Native fresh-interface | 3 |
| Native settings-workflow | 33 |
| Native menus | 12 |
| Native outline-panes | 15 |
| Native modal-focus | 16 |
| Native reported-plugins | 12 |
| Native appearance-themes | 16 |
| Native navigation-controls | 54 |
| Published WASM navigation | 63 |
| Published WASM settings | 23 |
| Published WASM syntax-light | 23 |

13 hidden collections passed 392 UI checks. The exact default manifest retains all previous 249 modules and adds three meaningful feature modules: 4783 tests across 252 modules, plus 49 GitHub-vault tests. Five build/typecheck/web checks passed. The expanded editor collection has a bounded five-minute smoke-only host budget; other smoke scopes retain 90 seconds and normal application startup ignores the override. First-error receipts are persisted before renderer diagnostics. 9 current screenshots were individually reviewed. 10858 foreground samples recorded zero intrusions. Final process ownership audit found no live recorded or recovered owned identifier (980 retained entries / 234 identifiers).

Actual published WASM uses a genuine cached readonly GitHub vault with renderer Node disabled, unchanged cached blobs and zero API/raw fallback. Its List/tag/alias editing barriers, source/history invariants and native collapse motion pass in dark and light appearances. Clipboard/paste and drag acceptance use explicitly declared in-renderer event boundaries. No real OS clipboard, physical pointer drag/focus, calendar, microphone, directory picker, system print confirmation or machine policy changes are exercised.

## Evidence and limits

The comparison uses retained default Obsidian 1.15.1 selected JS owners and CSS, with the preceding verified release-check/evidence chain. The new REA analysis is bounded to inert selected wrappers. It is static reference evidence, not a new original-app runtime observation. Normal file drags in this pass provide List copies; the existing selected-note move review remains. Four actual renderer source channels are exercised; selected-file batches and URL-bookmark details have separate model/source coverage. Whole-app pixel/semantic/DPI/locale/accessibility equivalence, full private DragManager/plugin API parity, complete ranking/conversion behavior and broader roadmap work remain open.

Guarded multi-item drops use one complete source transaction/Undo, an explicit reconstruction safety/history addition to the selected original per-item emissions. URL-bookmark sources are a scoped addition; they are not attributed to the original file-bookmark branch. The remaining multiline/structured extensions keep their separate reviewed authoring behavior.

The earlier forced C2/C3 native probes and private stale diagnostic retain their original unclassified sampling receipts. A separate supplemental replay checks their immutable historical samples against bounded retained host/runner identifiers. Missing continuous native visibility/show/focus lifecycle records, exact historical process creation times and markerless descendants are not reconstructed. This is separate from the strict accepted-run window/foreground proof above.

All 3683 starting files and their exact copies, all earlier accepted receipts/outputs, the complete starting CSS prefix, package/lock, Git HEAD and index are preserved. Failed/superseded probes remain retained and are not accepted. This pass introduces no commit or history rewrite.

- [Retained validation receipt](../../.runtime/evidence/property-list-controls-validated-2026-11-29/receipt.json)
- [Current collection audit](../../.runtime/ui-property-list-controls-2026-11-29/candidate-6-collected.json)
- [Selected original owner/CSS findings](../../.runtime/ui-property-list-controls-2026-11-29/reference-findings-revision-1.json)
- [Visual review](../../.runtime/ui-property-list-controls-2026-11-29/visual-review-candidate-6.json)
- [Final process audit](../../.runtime/ui-property-list-controls-2026-11-29/processes-final.json)
- [Previous accepted scalar pass](PROPERTY-VALUE-WIDGETS-2026-11-29.md)
