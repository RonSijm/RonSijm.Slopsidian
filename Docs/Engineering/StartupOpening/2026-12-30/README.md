# Default opening files and startup — 2026-12-30

Verified scope: **Slopsidian-v16.15.4**. Files and links now exposes **Default file to open** and conditional **File to open** controls, using the original single canonical `openBehavior` string. The actual shared startup path applies Last opened, New note, Specific file and enabled Daily note choices after workspace restoration. It also migrates legacy daily autorun without overriding an explicit choice, preserves unrelated manual drafts and refuses stale work. Screenshot review found and fixed 16px gaps between highlighted filename fragments.

The immutable before build is Slopsidian source `25e47c30e5607d0df83073c82145ce54d459d197435bc1fce12233c40f469171`. The final source is **`10bfe97f990e470f09f2556becc66a7164c6c11a24e99b7be33e403e084ebddc`**, with **1,327 normalized core inputs and 18 changed paths**. Intermediate source `9c95ec308c6d78e0951ed0fe3008df03058a666748a47c4b540ca41aa0c1b7d7` has complete passing functional checks but retains the measured filename-layout defect; it is historical evidence, not the final candidate.

The supplied original comparison is pinned to **Obsidian 1.12.7**, default theme. Captures show actual **local synthetic runs**, not deployment, live authenticated GitHub integration or latest/full-app equivalence. Startup captures use the host's default dark scheme; preference captures explicitly emulate light/dark system colors. Narrow captures are desktop windows.

![Before: opening controls absent](images/before-native-before-opening-settings.png)

![Current: opening mode and conditional path](images/current-native-opening-settings-light.png)

![Intermediate: unwanted gaps inside a highlighted filename](images/intermediate-native-before-highlight-layout.png)

![Current: continuous highlighted filename](images/current-native-highlight-layout-fixed.png)

## Behavior

| Choice or surface | Accepted behavior |
| --- | --- |
| Last opened | Canonical empty string. Keeps the restored active note or empty workspace; does not choose an arbitrary first Vault file. |
| New note | Canonical `new`. Reuses an active Markdown view whose live body is empty after the original leading closed-frontmatter split. Otherwise creates a collision-safe Untitled through the existing root/current/specified-folder policy. Startup does not save unrelated manual drafts. |
| Specific file | Canonical `file:` plus the exact text. The conditional field retains its independent draft while switching modes. Saving does not normalize the path. Startup applies the original slash/backslash collapse, NBSP/narrow-NBSP replacement and NFC normalization, checks extension over the whole path, and looks up the actual file case-insensitively. Missing files and folders are no-ops; no missing specific file is created. |
| Daily note | Canonical `daily`, offered while the actual module is enabled. Disabling it retains the saved choice with an unavailable presentation. Startup resolves/creates the target through the existing guarded daily pipeline once, without the interactive command's unrelated saveAll. |
| Legacy daily autorun | On an actual enable transition, truthy raw legacy autorun changes global behavior to daily only when the effective global value is strictly the empty string. The app write is acknowledged first, then the unchanged legacy key is deleted from a freshly read daily document. Unknown app/plugin values survive. Failure retains retryable durable intent. Falsey legacy keys remain untouched. |
| File suggestions | Every actual TFile is eligible, including unsupported/custom types. The exact native token-first/fuzzy scoring, stable ties, untrimmed query and first-100-matches-before-sorting admission rule are retained. Empty query preserves enumeration order; one ASCII space returns none. Markdown display/selection omits its extension; other types retain it. Actual Enter selection fires input/change and closes. |
| Ownership | One captured action/promise per actual adapter selection. Same-root reselection, provider/root/configuration reset, source/view/file/leaf/selection replacement, newer requests and changed intent retire stale work. The Markdown loader checks the offered owner after deferred reads and before replacing/saving the old session. Broken local layouts keep their recovery protection. |
| Explicit browser file link | A matching new mount's present file parameter suppresses startup creation before it begins, including invalid/empty/duplicate requests. The existing navigation owner resolves or reports the request afterward. Actual cached explicit-file startup selects the requested target and creates no unwanted note. |
| Save and close | Opening and canonical-key search make no preference writes. Older acknowledgements retain newer path text; close waits for all accepted writes. Inline refusal vetoes close until explicit retry/Reload. Hidden, detached or replaced row owners cannot write. Imported opaque/unsupported preferences remain intact until explicit supported intent. |
| Unsupported native file | Matches original ordinary leaf routing through the existing owned native prepare/dispatch/cancel bridge. Actual validation uses the existing record-only final shell boundary; **no OS application is launched**. Hosts without that native capability retain their ordinary unsupported-view refusal. |

The original whole-path extension rule has an observable edge: `Folder.with.dot/Home` does not gain `.md`. This behavior is retained and compared explicitly. The current [18-row Files inventory](inventory.md) lists **six still-unexposed controls** and partial trash/rename behavior. The [primary Settings help](https://obsidian.md/help/settings) supplies newer comparison leads but does not enumerate these two supplied-reference opening rows; that documentation does not establish their latest-app disposition. Full latest/default-theme comparison stays open.

## Verification

**7,051 default + 50 separate GitHub-provider = 7,101 non-overlapping tests pass**, with **361 overlapping focused checks**. This iteration adds **150 regressions** to the default suite. TypeScript, the required Debug API host build, isolated unsigned desktop packaging, standalone WASM publishing and asset/static serving pass on the final core identity.

The [current controls matrix](../../../../.runtime/settings-startup-2026-12-30/actual-apps-2/report.json) and [before controls matrix](../../../../.runtime/settings-startup-2026-12-30/before-apps-1/report.json) cover 41 groups across nine windows. Each current host compares four real picker queries with the original matcher on its actual enumeration. Native/OPFS acknowledge 20 observed public `configuration.write` app calls each; cache-only acknowledges 19. Raw updates, physical imports, plugin saves and initial provider overlays are separate declared boundaries; those counters are not all configuration IO.

The [current startup matrix](../../../../.runtime/settings-startup-2026-12-30/startup-apps-3/report.json) accepts **32 actual bootstrap cases / 95 groups**; the [matching before matrix](../../../../.runtime/settings-startup-2026-12-30/before-startups-3/report.json) accepts **31 cases / 62 groups**. Actual cases cover default restoration, normalized and mixed-case targets, missing files, dotted parents, frontmatter-only reuse, collision-safe new notes, existing/created daily notes, legacy truthiness/explicit-choice migration, unavailable cached daily and explicit browser navigation. Duplicate calls through the actual editor-host ready export create no second file. The bootstrap action's existing private promise is observed after the real pipeline starts it; the collector does not substitute a startup helper for that pipeline.

The [intermediate layout counterexample](../../../../.runtime/settings-startup-2026-12-30/before-highlight-layout-1/report.json) measures two real **16px** gaps between filename fragments. The [final layout probe](../../../../.runtime/settings-startup-2026-12-30/highlight-layout-1/report.json) verifies one inline title and adjacent text-range gaps below **0.75px**. The resulting total is **200 accepted groups across 74 wholly hidden windows**. Show/focus counts are zero, shutdown is normal and unforced, browser quit is acknowledged, and full main/auxiliary error audits include final teardown.

One isolated cached-read-only New note case intentionally refuses creation. The mounted vault remains usable with the exact dismissible banner and one full `notification` diagnostic, accounted by its exact ID/source/message/callsite and test purpose. It has no console.error, uncaught exception or unhandled framework rejection. All other accepted journals are empty. This is a handled negative case, not an empty-journal claim or a global message allowlist. One unsupported native delivery is recorded after the real native guards; it does not prove OS handler delivery.

| Host | Persistence evidence |
| --- | --- |
| Native filesystem | Each main fixture has 24 seeds; all 22 untouched files retain exact bytes, including BOM/CRLF/non-ASCII notes, original workspace, appearance and plugin data. Complete final app/daily JSON and explicit core-enable state match. Startup fixtures verify every seed except intentional migrated app/daily documents, and exact zero-byte created notes. |
| Genuine OPFS | The same seed hashes and complete final documents are checked through actual directory/file handles. Writable startup creates exactly one collision-safe empty note and one declared empty daily target in their respective isolated cases. This uses Chromium OPFS. |
| Cached read-only repository | All 24 original cached blobs per fixture remain byte-identical. Preferences are local overlays; the pre-existing livePreview=false overlay remains explicit. Existing targets and frontmatter reuse work; unavailable daily data is retained. New-note creation is refused, and explicit file navigation suppresses it before any write. No live authenticated GitHub session is claimed. |

The controls workflow retains independent peer view/editor/session/document/selection/Undo/history, then undoes only its controlled insertion. Host captures and fixture paths identify synthetic data. Adversarial held-read, stale-owner/config-reset/request, migration failure/retry and dirty-destination cases additionally run the actual modules with declared transport/DOM ports; not every physical filesystem race is claimed exercised in the clean host matrix.

## Original evidence and integration differences

The [exact original-component report](../../../../.runtime/settings-startup-2026-12-30/reference-cases-4/report.json) covers 16 control comparisons, 12 path comparisons, 10 body-split comparisons, 27 ranked queries, 51 renderer and 51 selection comparisons, 80 original opening vectors, 80 full original Daily.onEnable vectors, three controlled daily failures, two await-boundary observations and three original leaf-dispatch cases. **33 unmodified definitions/data** are offset/hash bound to the supplied inner ASAR and actual app.js member; original English data is bound to i18n.js. The full Files display and initialization functions are inventoried; isolated callbacks and methods execute with explicit file/Markdown/base/inheritance/DOM/config/workspace/plugin ports. Registered command/menu/protocol callbacks are retained without execution. The original module/bootstrap and latest app are not run; the known outer-launcher integrity limitation remains.

The original has unawaited plugin-save and unsupported-handler calls. Slopsidian waits for its owned versioned acknowledgements before retiring durable intent. A dirty ordinary destination gets a fresh tab, preserving its manual draft. Stronger cancellation after newer preference/source/owner intent is an owned integration contract, rather than proof of identical original race timing. Internal daily target resolution does not implement a public native-shaped getDailyNote API. Daily remains unavailable in the cached provider; its merge-overlay deletion semantics were not changed. Phone-only preload/creation, background resume and platform OS delivery remain outside this result.

Fresh graph discovery had no exact-checkout index; indexing was refused outside the configured allowed root. Focused source reads and literal searches were used without changing that boundary or borrowing another checkout's graph. The retained bounded REA analysis has explicit unknowns and is reused without claiming full-runtime coverage.

## Evidence and retained attempts

The [receipt](../../../../.runtime/evidence/settings-startup-2026-12-30/receipt.json) binds all outputs, **three CRC/raw/normalized source archives**, 1134 portable/staged members and **27 unchanged preceding receipts**. A [separate verification pass](../../../../.runtime/settings-startup-2026-12-30/closeout-verification.json) rehashes outputs, archive members, original offsets/English data, Debug host identity, native fixture bytes/full JSON and every portable/staged member. OPFS/IndexedDB assertions ran in the actual hosts; the verifier rehashes their retained evidence rather than claiming a new live integration.

Portable ZIP SHA-256: `1c6ffeaba52fb60f06ad995c5465f116f78a6010e0518610c44ec2bdfd1a607b`.

The initial reference extraction's ambiguous async-helper name, missing test core-event port, sandbox-only native refusal result and corrected timing/clock/lease fixtures remain retained. Before startup attempts 1–2 used an invalid owned OPFS fixture prefix and then omitted the cached provider's existing local overlay from the expected document. Current startup attempt 1 used an incorrect duplicate-ready module URL. Those attempts are excluded. Candidate 2's complete passing functional runs remain historical because screenshot review subsequently found the filename-layout gap. Candidate 3 includes the renderer fix, its strengthened regression and the measured before/after geometry; final captures and application checks use candidate 3. The first closeout preflight rejected Git's informational CRLF conversion warning despite a successful whitespace check; that collector assertion and the exact warning are retained, with no source formatting changes. No error arrays, journals or logs were cleared or broadly allow-listed.

Existing advisory **Slopsidian-5ke.13** stays open, with its NU1903/GHSA-rqwp-67g9-2w53 warning retained where emitted; existing native trash CA1416 warnings are not suppressed. Complete Settings, visual-defaults, menu, SDK, adapters and filesystem parents stay open. Original HEAD, all original dirty records and empty index are retained. No source staging/commit/push, deployment, signing/security-policy changes or remote Beads sync occurred.

## Captures and reproduction

All **26 selected original PNGs** were opened directly for readability and clipping. Main views are 1280×900; separate dark Settings windows are 700×740, with normal page scrolling. The immutable before peer is clean; writable current controls fixtures carry a deliberate manual draft. Startup-result captures precede that insertion. [Image metadata and hashes](image-review.json) bind every durable copy to its actual run. The two layout captures are explicitly intermediate-before/final-after.

- [Before / native: the saved chosen-file preference is ignored and the original-workspace peer remains active.](images/before-native-before-startup-file.png)
- [Before / native / light: both original opening controls are absent.](images/before-native-before-opening-settings.png)
- [Before / opfs / light: both original opening controls are absent.](images/before-opfs-before-opening-settings.png)
- [Before / readonly / light: both original opening controls are absent.](images/before-readonly-before-opening-settings.png)
- [Current / native: the actual shared bootstrap applies the saved chosen-file preference after original layout restoration.](images/current-native-startup-file-applied.png)
- [Current / opfs: the actual shared bootstrap applies the saved chosen-file preference after original layout restoration.](images/current-opfs-startup-file-applied.png)
- [Current / readonly: the actual shared bootstrap applies the saved chosen-file preference after original layout restoration.](images/current-readonly-startup-file-applied.png)
- [Current / native / light: the one canonical value decodes into its mode and conditional path without opening writes.](images/current-native-opening-settings-light.png)
- [Current / opfs / light: the one canonical value decodes into its mode and conditional path without opening writes.](images/current-opfs-opening-settings-light.png)
- [Current / readonly / light: the one canonical value decodes into its mode and conditional path without opening writes.](images/current-readonly-opening-settings-light.png)
- [Current / native / dark: mode and path after explicit save failure/recovery.](images/current-native-opening-settings-dark.png)
- [Current / native: actual keyboard-ready suggestions match the exact original ordering for the fixture query.](images/current-native-opening-file-suggestions.png)
- [Current / opfs: actual keyboard-ready suggestions match the exact original ordering for the fixture query.](images/current-opfs-opening-file-suggestions.png)
- [Current / readonly: actual keyboard-ready suggestions match the exact original ordering for the fixture query.](images/current-readonly-opening-file-suggestions.png)
- [Current / native: empty query retains original enumeration order and the actual file-input popup.](images/current-native-opening-empty-suggestions.png)
- [Current / genuine OPFS: unsupported custom extensions remain eligible in the opening-file picker.](images/current-opfs-opening-all-file-types.png)
- [Current / native: Daily note is offered while the real module is enabled.](images/current-native-opening-daily-available.png)
- [Current / genuine OPFS: disabling Daily notes retains the saved choice and shows its unavailable state.](images/current-opfs-opening-daily-disabled-saved.png)
- [Current / cache-only: an opaque imported opening value remains intact until explicit supported intent.](images/current-readonly-opening-opaque-import.png)
- [Current / genuine OPFS: declared write refusal stays inline and vetoes close.](images/current-opfs-opening-save-failure.png)
- [Current / native / actual separate dark Settings window at 700×740; desktop narrow view.](images/current-native-separate-opening-narrow.png)
- [Current / opfs / actual separate dark Settings window at 700×740; desktop narrow view.](images/current-opfs-separate-opening-narrow.png)
- [Current / readonly / actual separate dark Settings window at 700×740; desktop narrow view.](images/current-readonly-separate-opening-narrow.png)
- [Current / native: a newer typed path is retained while an older real save is held.](images/current-native-newer-opening-path-pending.png)
- [Intermediate before / native: direct highlighted fragments had measured 16px flex gaps inside the filename.](images/intermediate-native-before-highlight-layout.png)
- [Current / native: one inline title keeps the filename contiguous; actual text-range gaps are below 0.75px.](images/current-native-highlight-layout-fixed.png)

Reproduce in an isolated checkout with an exact source archive, installed dependencies and the supplied SDK. Copy campaign helpers into a **new sibling directory** under `.runtime`; do not rerun writers over sealed evidence. Retain relative imports, explicit immutable-before/intermediate build identities and unused output names. Build the Debug API host before `node tools/test.mjs`, then run `node --test tests/github-vault.test.mjs` separately and `node node_modules/typescript/bin/tsc --noEmit`. The [candidate command inventory](../../../../.runtime/settings-startup-2026-12-30/candidate-3/commands.json) records the 12 focused test paths, corresponding result logs and reproduction invocations.

Build with `node tools/package-desktop.mjs --isolated-work --no-installer`; publish and verify with `node tools/publish-web.mjs --out <new-output>` and `node tools/verify-web.mjs --out=<new-output>`. Run `reference-cases.mjs <unused-output>`, `check-apps.mjs <candidate> <unused-output> [--before]`, `check-startups.mjs <candidate> <unused-output> [--before]` and `check-suggestion-layout.mjs <candidate> <unused-output> [--before]`. The native smoke helper sets SLOPSIDIAN_NATIVE_FILE_SHELL_RECORD=1 before bootstrap; keep that boundary to avoid OS handler launches. No foreground desktop/browser automation or clipboard manipulation is needed.
