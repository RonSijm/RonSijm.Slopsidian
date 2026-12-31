# Bases note defaults — 2026-12-29

Bases **New** now suggests editable note properties and an existing destination folder from required base/view filters. The existing **Review note → Create note** flow still shows the full filename and exact new file text before one create-only write. Validation and completion feedback scrolls into view in long property forms.

This accepts the bounded task `Slopsidian-dej.22.1`. Its parent `Slopsidian-dej.22` retains wider inference, templates/configuration and complete native comparison. This is actual local native/WASM behavior with synthetic data, not a deployment or complete Obsidian equivalence claim.

## Supported suggestions

| Filter | Suggested draft |
| --- | --- |
| `status == "open"` or `"open" == note.status` | Exact text value |
| `amount == -0`, `enabled == false` | Number, including negative zero; unchecked Checkbox |
| `note["Display name"] == "Typed λ"` | Quoted property name and exact Unicode text |
| `labels == ["alpha", "β"]` | Exact ordered string list |
| `file.inFolder("Rows")` | Existing `Rows/New note` destination |
| `file.folder == ""` | Explicit root destination; unrestricted `inFolder("")` retains the ordinary placement preference |

Global filters and the active view's filters are combined. Required `and` groups and `&&` expressions contribute values. Identical repeated requirements produce one field. Conflicting literals or case-ambiguous names produce an explanation and no winning value. Compatible folder constraints select their most specific existing folder; conflicting or unsupported paths stay manual. A missing suggested folder is reported without creating directories.

Assigned property widgets must retain the literal exactly. No conversion from a string to a number/checkbox/list is assumed. Numbers that lose source precision, unsupported values, duplicate or trimmed list items, unsafe names and values outside the existing creation bounds stay manual. Inference uses the existing expression parser with exact numeric-literal validation; functions are not executed. The property type registry is unchanged.

OR/NOT branches, formulas, general comparisons, null/object/numeric-list defaults, tag/existence defaults, dynamic dates, filename inference and templates remain outside this child. Suggestions can be edited or removed. Search, limits or other filters can still hide the created note. An acknowledged file is retained even when a later presentation step or dialog owner changes.

The [official syntax](https://obsidian.md/help/bases/syntax) combines global and view filters as a conjunction; [Views](https://obsidian.md/help/bases/views) describes creation in the current view. The [1.10.5 changelog](https://obsidian.md/changelog/2025-11-19-desktop-v1.10.5/) also documents existence-filter defaults, which remain part of the wider parent. A fresh latest-version native reference capture was not made in this iteration.

## Verification

Final core source: `129f4f8c1f45f25097b42058ab7334e4b53421eb34b8306b119acda37cc00f3f` — 1,289 inputs. The previous application baseline was `c04e97714089e5d2c101e38b72630fd9e793cd04e0c1c99470c02fbd95b52cda`. Eight core inputs changed; existing mixed working-tree changes were preserved.

| Check | Result |
| --- | --- |
| Full default suite, including TypeScript | 6,408 passed; no failures, cancellations, skips or TODOs |
| GitHub-vault unit suite | 49 passed |
| Focused note creation/inference suite | 40 passed, including 10 new inference cases; overlaps the full suite |
| Native package and fresh WASM publish/static verification | Passed, same final core fingerprint |
| Actual new UI checks | 12 native + 12 genuine OPFS/WASM; Table, List and Cards |
| Previous-app baseline checks | 1 native + 1 WASM |
| Accepted application sessions | Normal unforced exits, zero window show/focus events, no unexpected JS/console/dialog/teardown-log errors |
| Retained data | All eight original fixture files per final host exact; three exact created files per host; unrelated dirty peer preserved and restored by real Undo |
| Source/portable archives | Both candidate source ZIPs checked by CRC and raw/normalized member hashes; final portable ZIP checked against the staged files |

Actual checks cover the visible exact preview, typed bytes and matching Table row, forbidden replay, edited List defaults hidden by filters, preservation of a dirty peer's editor/session/document identity, Cards collisions, property removal, cancellation, stale source/query refusal, contradictory filters and controlled post-acknowledgement dialog closure. Setup and the last failure injection use labelled application APIs; product pointer/keyboard interactions use trusted CDP input. The browser uses genuine OPFS handles with only the initial picker return supplied by the fixture and immediately restored. No real picker, clipboard, audio or visible application windows were used.

The first collector attempt addressed a hidden compatibility adapter instead of the visible Bases New button. Later development attempts incorrectly serialized a complex review object or checked completion at the earlier acknowledgement phase. Those failures and their owned forced diagnostic teardowns are retained and excluded from accepted sessions. A separate measured UI failure put the collision explanation at y=896–917 in a 900px viewport. The final source scrolls feedback into view and the same assertion passes on both hosts. No native crash or browser-quit fix is inferred from those collector corrections. The separate browser/CDP reliability Beads remain open.

Raw intermediate collections and archives remain under `Code/.runtime/bases-note-defaults-2026-12-29/`. The intermediate `default-tests-final.log` spans the final visibility edit and is not the final source acceptance; `candidate-2/default-tests.log` is the complete final run. Existing build warnings remain in the logs. No new 5,000-note performance result is claimed for this creation-dialog change.

The [durable evidence](evidence.json) includes the complete accepted application reports, checks, versions, source changes, exact created text, screenshot hashes, feedback measurements and archive identities. The [executed collector](check-apps.mjs) is retained byte-for-byte. The immutable local receipt is `Code/.runtime/evidence/bases-note-defaults-2026-12-29/receipt.json`; the eight preceding receipt hashes were rechecked unchanged.

## Screenshots

All captures are actual local applications at 1280×900 with synthetic non-sensitive notes and no image editing. Native uses the default dark theme; final WASM uses the default light theme. The long editable form deliberately scrolls: the top and lower-fields images show complementary portions. Exact previews and conflict warnings fit in the viewport. The collision capture shows the long form scrolled to its validation outcome.

| State | Native | WASM |
| --- | --- | --- |
| Previous explicit-only dialog, both dark | [Before](images/before-native-before-explicit-draft.png) | [Before](images/before-browser-before-explicit-draft.png) |
| Suggested folder, text and number; top of form | [Dark](images/native-defaults-draft.png) | [Light](images/browser-defaults-draft.png) |
| Checkbox, quoted name and list; lower form | [Dark](images/native-defaults-values.png) | [Light](images/browser-defaults-values.png) |
| Full exact review and actions | [Dark](images/native-exact-review.png) | [Light](images/browser-exact-review.png) |
| Confirmed file and matching new row | [Dark](images/native-created-receipt.png) | [Light](images/browser-created-receipt.png) |
| Existing destination; explanation in view | [Dark](images/native-collision-refusal.png) | [Light](images/browser-collision-refusal.png) |
| Contradictory base/view filter warning | [Dark](images/native-conflicting-filters.png) | [Light](images/browser-conflicting-filters.png) |

The [earlier clipped feedback](images/native-clipped-status-before.png) is retained as a labelled failure from source `d58fac0ad8e9f92c745639fa647b2c779abce581957dd782985003ad37df4ce7`, before the visibility correction. All fifteen images were inspected for readable text, intended scroll position and outcome visibility. These desktop captures do not establish mobile, physical screen-reader, other-platform, popout or exhaustive zoom acceptance.

![Exact native review — local synthetic fixture, default dark theme](images/native-exact-review.png)

![Conflicting requirements — local WASM/OPFS synthetic fixture, default light theme](images/browser-conflicting-filters.png)

## Reproduce

Use a disposable vault with an existing `Rows` folder and this `Catalog.base`:

```yaml
filters: file.inFolder("Rows") && file.ext == "md" && status == "open" && amount == -0 && enabled == false
views:
  - type: table
    name: Table
    filters: note["Display name"] == "Typed λ" && labels == ["alpha", "β"]
    order: [file.name, note.status, note.amount, note.enabled, note.labels]
```

1. Enable Bases, open the file and let its query complete. Select **New** in its toolbar. Inspect the suggested `Rows/New note` path and five editable property values.
2. Choose a new filename, enter a body and use **Review note**. Check the exact destination and YAML, then create once. Inspect the new saved Markdown file and matching row.
3. Use **Edit draft**, change a value or destination, or remove a suggestion. The exact preview follows the edited draft; creation can succeed while the result is hidden by the view's filters. Cancel writes nothing.
4. Choose an existing filename. Review refuses and scrolls the explanation into view. Add conflicting base/view `status` requirements to see a manual-value warning instead of an arbitrary suggestion.

For automated reproduction, run from `Code`. Copy the retained collector into a **fresh** `Code/.runtime/<review-run>/check-apps.mjs`; its relative tool imports expect that location. Create that run's `candidate-2` directory and capture `coreVerificationInputs(process.cwd())` as `candidate-2/source.json`. Run `tools/package-desktop.mjs --isolated-work --no-installer`, retaining output as `candidate-2/package.log`, then `tools/publish-web.mjs --out=.runtime/<review-run>/candidate-2/published-web` and `tools/verify-web.mjs` for that output. Require success at each step. Run the copied collector with a new collection name and `--candidate-2`. It launches only owned hidden sessions and requires normal teardown; it does not operate a personal vault or browser. Historical `--before` requires the preserved baseline artifacts and is not a fresh upstream reference capture.

Regression commands are `node tools/test.mjs`, `node --test tests/github-vault.test.mjs` and `node --test tests/bases-note-defaults.test.mjs tests/bases-note-creation.test.mjs`. The repository .NET SDK must be on PATH for native checks. No Git staging, source commit, push or remote tracker sync was performed.
