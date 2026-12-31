# Files and links controls — 2026-12-30

Verified scope: **Slopsidian-v16.15.2**, under the original in-progress Settings and visual-defaults parents. This iteration adds the reference's three note locations, four attachment locations, conditional folder controls and **Use [[Wikilinks]]** presentation. It also fixes legacy `.` attachment placement, applies the saved link policy to actual attachment imports, and stops binary imports from saving unrelated manual drafts.

The before build is Slopsidian, source `0f7f76b2e77a7529436c2322ed26fca64b9e73940599faa36a4ee0c055c622b9`. The accepted candidate is source **`b578160e1b21500819a6ee656c219c62f91eaa91c0fa33480300f208124099ec`**, covering 1,320 normalized core inputs. The supplied original reference is **Obsidian 1.12.7**, default theme. The screenshots are actual **local synthetic runs**, with emulated light/dark system colors; they do not prove deployment, an authenticated GitHub integration or latest-version/full-app parity.

![Before: raw attachment path and reversed label](images/before-native-before-files-light.png)

![Current: location controls and Wikilinks](images/current-native-files-light.png)

## Behavior and persistence

| Preference | Measured behavior |
| --- | --- |
| New notes | Root, current folder and specified existing folder. The folder field appears only in specified mode; opening an imported `/` displays the native blank example field without rewriting it. Explicit blank remains a valid root fallback. |
| Attachments | Root `/`, current `./`, subfolder `./name`, specified `name`. `Attachments` supplies the translated default for an explicitly selected blank folder. Legacy `.` imports as current without normalization and now resolves against the actual source folder. |
| Draft folders | Specified-folder and subfolder drafts stay independent while switching modes within the same owned page. Reopening derives controls from the one persisted canonical path. |
| Wikilinks | The displayed positive switch writes only the inverse canonical `useMarkdownLinks` Boolean. Existing notes are not rewritten. Actual imported images now use the same path/link policy as generated file links; Markdown imports retain descriptive filename labels. |
| Ownership | Root, adapter, root node, config directory, configuration, workspace, document/window, read-only state and mounted row leases gate writes. Queued work serializes against the last acknowledged document; stale or detached controls cannot write. |
| Failures | Inline failures survive unrelated successful writes and veto the real close API. Explicit retry or explicit Reload can recover. Older acknowledgements preserve newer typed choices; close waits for all accepted queued saves. |
| Unknown data | Opaque keys and unsupported imported canonical values survive opening, search and unrelated edits. Unsupported dropdown values are visible. Reload is an explicit Slopsidian extension for discarding pending choices and reading external data. |

The [source and page inventory](inventory.md) accounts for all **18 static original Files display labels**, including the two labels from other translation groups. Conditional/native branches are inventoried rather than presented as executed original UI. Nine original controls are not exposed by this Files page; existing trash choices/defaults remain partial. The broader parents remain open.

The [current primary Settings help](https://obsidian.md/help/settings) documents the same placement policies and Wikilinks switch. It also describes newer comparison leads: a default note template, three default view modes, date/time formats and minus/plus font-size controls. The supplied 1.12.7 artifact cannot establish those latest-app behaviors; a current original-app comparison remains part of the wider parity work.

## Verification

**6,877 default + 49 separate GitHub-provider = 6,926 non-overlapping tests**, with 112 overlapping focused checks. Sixty-one regressions were added: 54 owned preference/page cases, six actual attachment/real FileManager policy cases and one standalone policy/embed case. TypeScript, isolated unsigned native packaging, standalone WASM publishing and asset/static serving pass on the same core identity.

The [accepted current matrix](../../../../.runtime/settings-core-pages-2026-12-30/actual-apps-4/report.json) and [immutable before matrix](../../../../.runtime/settings-core-pages-2026-12-30/before-apps-2/report.json) cover **43 accepted groups over nine wholly hidden windows**. Show/focus counts are zero. Main and separate Settings windows have complete clean error audits and normal unforced shutdown; browser quit is acknowledged. All three current hosts acknowledge 32 app-preference writes, including the explicit popout preference changes. Read-only writes are local overlays.

| Host | Accepted actual behavior |
| --- | --- |
| Native filesystem | Three real empty notes plus six exact PNG imports; complete final JSON, original BOM/CRLF/non-ASCII note bytes and independent dirty peer view/editor/session/document/selection/Undo/history remain intact. |
| Genuine OPFS | The same three note and six attachment files are checked through actual directory/file handles; original seed hashes and full persisted JSON match. This uses Chromium OPFS, rather than a mocked filesystem. |
| Cached read-only repository | Actual local preference overlay data/version are checked directly in IndexedDB. Original cached repository blobs remain byte-identical. Note creation, recorder and attachment routes refuse mutation; observed external fetches remain empty. This synthetic cache does not prove a live authenticated GitHub session. |

The note-creation runtime probe uses the production **reviewed missing-link creation method** with a declared review guard; production root, source, destination and parent checks remain active. It does not claim every note-creation entry point. Picker imports use the actual toolbar/input and Chromium file chooser interception, avoiding OS dialogs. Source inserts are undone through CodeMirror while confirmed attachment files remain.

Five actual AudioRecorder opens per writable current host verify the resolved destination folder, including legacy dot. The filename field stays blank until recording data exists. **This is destination-preview evidence, not microphone capture or an audio-file save.** No microphone recording is started.

The [original-component report](../../../../.runtime/settings-core-pages-2026-12-30/reference-cases/report.json) verifies eight standard import/encoding cases and twelve original destination cases. The unmodified original Files initializer, display, path helpers, PC defaults, async helpers and actual English translation data are offset/hash bound to the supplied artifact. Only isolated functions/data run with declared base/inheritance/field/path/folder ports; the original module/bootstrap is not executed. The known outer-launcher integrity limitation is unchanged. Current source exploration used focused reads because the exact checkout had no usable graph index and indexing was refused outside the configured allowed root; the tool configuration was not changed.

Version conflict, failed reopen, stale owner/config/row, stable-tail drain and retry behavior are covered by actual FileSettings/model tests with declared versioned configuration ports. Actual hosts additionally exercise durable queued writes, a declared transport refusal, physical external native/OPFS refresh and explicit Reload. The clean browser matrix does not claim a real HTTP conflict response was induced.

## Evidence and exclusions

The [receipt](../../../../.runtime/evidence/settings-core-pages-2026-12-30/receipt.json) binds all current outputs, four CRC/raw/normalized source archives, 1134 portable/staged members and 25 unchanged preceding receipts. [Independent verification](../../../../.runtime/settings-core-pages-2026-12-30/closeout-verification.json) rehashes them, verifies original artifact offsets/English data, and rechecks the native destination files and complete final preferences.

Final portable ZIP SHA-256: `0d5f942e74b7d7cc8c630f7e26134d0f75920583fa31517b1e156e04fdb69fe4`.

The initial focused legacy dot expectation, sandbox native-host failure, interrupted candidate-3 regression/held fixture and failed collector attempts are retained and excluded. Candidate 2's complete passing run is historical. Before capture attempt 1 incorrectly expected a pre-recording filename. Current attempts 1–3 used a wrong search-result selector, a cross-reopen draft expectation, then a BOM-unaware evidence reader. None counts as an accepted host. The final matrix uses unchanged production candidate 4; error arrays and audit logs were not cleared or broadly allow-listed. An accidental repeated reference-report directory creation was also corrected before sealing.

The existing dependency advisory **Slopsidian-5ke.13** remains open; NU1903/GHSA-rqwp-67g9-2w53 is retained in build logs. Full Settings, visual-defaults, SDK, adapters and filesystem contracts remain open. No signing/security-policy change, source staging/commit/push, deployment or remote Beads sync occurred.

## Captures and reproduction

All 24 selected original PNGs were opened directly for readability and clipping. Main views are 1280×900, narrow main views 780×760, and narrow separate Settings views 700×740; these are desktop widths. The older narrow screenshot intentionally records poor wrapping. Long settings pages scroll; the captions describe the visible region. [Image metadata and hashes](image-review.json) bind each copied PNG to the actual host capture.

- [Before / native / light: raw attachment path and reversed Markdown label.](images/before-native-before-files-light.png)
- [Before / opfs / light: raw attachment path and reversed Markdown label.](images/before-opfs-before-files-light.png)
- [Before / readonly / light: raw attachment path and reversed Markdown label.](images/before-readonly-before-files-light.png)
- [Before / native / dark: same synthetic fixture after dot resolves to root.](images/before-native-before-files-dark.png)
- [Before / cache-only / narrow 780×760: raw path; older long-row wrapping is a retained counterexample.](images/before-readonly-narrow-files.png)
- [Current / native / light: conditional locations and Wikilinks; no opening writes.](images/current-native-files-light.png)
- [Current / opfs / light: conditional locations and Wikilinks; no opening writes.](images/current-opfs-files-light.png)
- [Current / readonly / light: conditional locations and Wikilinks; no opening writes.](images/current-readonly-files-light.png)
- [Current / native / dark: restored supported values after external import.](images/current-native-files-dark.png)
- [Current / opfs / dark: restored supported values after external import.](images/current-opfs-files-dark.png)
- [Current / readonly / dark: restored supported values after external import.](images/current-readonly-files-dark.png)
- [Current / native: specified-note folder is visible only for that mode.](images/current-native-specified-note-folder.png)
- [Current / native: actual Assets Ω attachment destination.](images/current-native-attachment-specified-folder.png)
- [Current / genuine OPFS: actual Sub Ω destination under Notes.](images/current-opfs-attachment-subfolder.png)
- [Current / native: historical attachmentFolderPath alias from inactive Files page.](images/current-native-search-attachmentFolderPath.png)
- [Current / cache-only: historical useMarkdownLinks alias without a write.](images/current-readonly-search-useMarkdownLinks.png)
- [Current / genuine OPFS: declared write refusal remains inline and vetoes close.](images/current-opfs-file-location-save-failure.png)
- [Current / native: unsupported externally imported preferences remain intact.](images/current-native-unsupported-external-preferences.png)
- [Current / native / actual separate Settings window at 700×740; desktop narrow view.](images/current-native-separate-files-narrow.png)
- [Current / opfs / actual separate Settings window at 700×740; desktop narrow view.](images/current-opfs-separate-files-narrow.png)
- [Current / readonly / actual separate Settings window at 700×740; desktop narrow view.](images/current-readonly-separate-files-narrow.png)
- [Current / native: newer typed folder retained while an earlier real save is held.](images/current-native-newer-location-pending.png)
- [Current / genuine OPFS: final acknowledged canonical folder after queued close/reopen.](images/current-opfs-acknowledged-subfolder.png)
- [Current / cache-only / main window 780×760: final local overlay and usable wrapping.](images/current-readonly-narrow-files.png)

For a fresh reproduction, use an isolated checkout with the exact source archive and installed dependencies/SDK. Copy the campaign helpers into a **new sibling campaign directory** under `.runtime`; do not rerun writers over these accepted outputs. Keep relative imports and the explicit immutable-before build identity, and give the collector unused output directory names. The tools used are `node tools/test.mjs`, the five focused test files listed in the receipt, `node --test tests/github-vault.test.mjs`, `node node_modules/typescript/bin/tsc --noEmit`, `node tools/package-desktop.mjs --isolated-work --no-installer`, `node tools/publish-web.mjs --out <new-output>` and `node tools/verify-web.mjs --out=<new-output>`.

The copied `reference-cases.mjs` re-extracts/compares the pinned local artifact with declared ports. `check-apps.mjs <candidate-name> <unused-output-name> [--before]` launches only owned hidden hosts, with separate synthetic vaults/profiles, genuine OPFS and cache-only fixtures. Set the supplied local SDK on PATH, retain the native `--no-installer` package output and use the fresh candidate's WASM output. No visible desktop/browser automation or clipboard manipulation is needed.
