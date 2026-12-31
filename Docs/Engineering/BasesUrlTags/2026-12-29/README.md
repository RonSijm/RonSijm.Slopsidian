# Bases URL and tag values

Local acceptance for `Slopsidian-dej.19.3`, 2026-12-29, tracked in `D:\Source\RonSijm\Beads\Slopsidian`. This extends the accepted [lazy metadata collections](../../BasesMetadataWrapping/2026-12-29/README.md) with URL and tag values throughout expressions, queries, summaries, rendered cells and inferred note defaults. Parent `Slopsidian-dej.19` retains its original wider acceptance and remains in progress.

A note containing `address: https://example.invalid/Docs` and `tags: [Work/Sub, Other]` now supplies a URL value and tagged list. `link(address,"Project docs")` displays its label and keeps the address as its target; `tags[0]` displays `#Work/Sub`; `tags.contains("work")` and `tags[0].matches("WORK")` are true. A generic derived list such as `tags.slice(0)` preserves Tag elements but loses the original tag-list hierarchy matching, so `tags.slice(0).contains("work")` is false. These differences follow the supplied original runtime.

| Behavior | Delivered contract |
| --- | --- |
| URL construction | Metadata and global `link` have their distinct native URL recognition, including the metadata restriction on literal spaces. Original URL text and the typed display value are retained. Empty display text stays empty. |
| URL type and equality | URL supports inherited String operations and URL/String type checks. Strict identity includes the URL class, original address and recursive typed display identity; loose comparison follows scalar data. |
| Tag construction | Metadata tag strings receive a leading `#` only when absent. Stored spelling/case is preserved. Tag inherits native String type: `isType("String")` is true; `isType("Tag")` is false. |
| Tag matching | `Tag.matches`, specialized tag-list containment and indexed `file.hasTag` match case-insensitively with an exact or `/` hierarchy boundary. Generic derived lists use ordinary containment. |
| Lazy and nested values | Raw/cached/copied/nested metadata, typed URL aliases, identity, null handling, derived lists and summaries use the common value model. Summary lists are generic and retain their element classes. |
| Queries and grouping | URL/Tag display, comparisons, stable sort/unique, loose indexed groups, fold identities and scalar custom summaries retain the correct classes and data. A 10,000-URL grouping/tag-filter regression runs within the existing work bound. |
| Table/List/Cards/embed cells | HTTP(S) URL values use the existing external-link routing and accessible target labels. Explicit empty labels remain exact. Other schemes remain computable values with no navigation button; literal `<safe>` is text. |
| Export and creation | CSV retains an empty URL label. Inferred URL/Tag values serialize to raw URL and `#tag` text, including nested values and lists, without invoking the vault link resolver for them. Exact preview/save witnesses remain. |
| Covers and manual groups | Existing color/local-cover rules consume URL/Tag string data. Remote images and manual rich-group authoring retain their explicit limits; no implicit lossy string conversion was added to those authoring controls. |

The actual browser campaign also exposed a timing defect: metadata could finish while an acknowledged creation still held its workspace file lock, causing a linked query to report that its context had changed. The query now defers during that lock and retries after release. It still checks the exact source, group, file, provider, view, vault and document owners before launching a worker. Four regressions cover recovery, genuine source/group retirement and unload. Queries, export and new creation remain unavailable while the lock is held.

Twenty-six new URL/tag tests cover the contracts above, inherited dispatch/arity/null errors, frozen source, JavaScript getter/conversion/prototype spoof attempts, rich alias identity and work/precision limits. No metadata-owned JavaScript hooks are invoked.

## Runtime evidence

All screenshots show actual **local Slopsidian runs with synthetic fixtures**. Native captures use an unsigned Windows Release build and default dark theme. Current browser captures use a fresh standalone WASM build, genuine OPFS and default light theme. Both before hosts use default dark. These are local workflow captures, not deployment or original Obsidian UI evidence.

| Evidence | Result |
| --- | --- |
| Final source | `e78e5266654e3ec1e4ab2c56cecb033db30ecab77b8e26133b4f7f9636805999`, 1,303 inputs; 14 changed from the accepted 1,301-input before source |
| Main suite | 6586 passed, zero failures/cancellations/skips/todos |
| Separate GitHub-vault suite | 49 passed; 6635 total across both suites |
| Focused suite | 904 Bases/linked-view tests passed, overlapping the main suite; typecheck passed |
| New original-component corpus | 1,222/1,222 URL/Tag cases matched; the same final checker records 317 before mismatches with zero driver errors |
| Earlier component regressions | 534 metadata, 2,488 scalar/collection, 2,303 value, 18 summary-selection/cache and 3 link-identity cases matched; 6,568 component cases including the new corpus |
| Deep copy | The exact synthetic 40-level context value is retained by frozen before and current bundles |
| Current app checks | 22 per host, 44 total; two exact created notes, 266 expected files and 263 visible files per host |
| Before app checks | Two per host, four total; 264 expected/261 visible files, no created note |
| Source ZIPs | 3 archived sources checked by CRC/raw/normalized member hashes; final SHA-256 `97311198d1615be74b67f66897b4c76e02121386a4d5495fd5f84287feb49ab6` |
| Native portable ZIP | 1,134 members checked by CRC against staged bytes; SHA-256 `c5ca63897276b946486a9238988d944cd5b89409943b9177ea828bb478a923f2` |
| Browser shell | `4981cee4128b796b0518dee0d18caeea`, with matching physical compiled JavaScript/catalog source and standalone serving/compression verification |

All four accepted sessions report show=0/focus=0, normal unforced shutdown and no unexpected exceptions, console errors, dialogs or error-log entries, including teardown. No foreground desktop input or real OS picker was used. URL clicking exercises the actual rendered button and viewer-routing branch with a **labelled controlled viewer transport**. No real external URL, network viewer or OS shell navigation was opened; this does not establish those integrations.

The nine rendered Types columns are `Context`, `Project docs`, `true`, `#Work/Sub`, `true`, `false`, `true`, an exact empty label, and non-navigable `Blocked URL`. Actual custom summaries show the URL label and Tag text. Real Views controls switch to List and Cards and back. Trusted inline editing changes the URL label to literal `<safe>` in both the cell and summary; restoring the formula restores exact BOM/CRLF/opaque source bytes. The two URL-base saves plus the four retained scalar/metadata saves are the only six `.base` writes per current host.

Exact note review contains all eleven inferred properties, including `address`, `label: "#Work/Sub"` and `tags: ["#Work/Sub", "#Other"]`, plus the explicit Unicode body. The frozen before build shows unnormalized strings and is cancelled without output. Actual Create writes the exact UTF-8/CRLF note and its row satisfies every saved filter. A physically changed context during held preflight refuses a stale offer without output or retry. A real context draft blocks review and is restored using real Undo. An unrelated dirty peer retains its actual editor/view/session/document tuple and saved bytes until its own Undo.

The final acknowledgement scenario closes the actual creation modal at acknowledgement, then holds the return from that already confirmed fixture creation. During the held interval, the recorded DOM query status stays `Updating base…`, starts no worker, publishes no export query and disables creation. The screenshot shows the prior result with inert controls; the pending status and worker/export guards are established by the accompanying `heldCreation` record rather than a visible progress banner. After release it displays both matching notes and retains the exact completed creation receipt without replay or rollback. The hold and release are controlled test barriers, not ordinary app behavior. A 250-note regression still pages 100/100/50, searches correctly and refreshes after a physical metadata edit. Final physical native/OPFS bytes and visible inventories match all expected files.

Initial picker return, fixture setup, physical changes, preflight/acknowledgement barriers and viewer transport are labelled adapters. The browser has no desktop `require`; its fixture picker adapter is restored. Existing publish warnings for `Microsoft.Extensions.Validation` 10.0.13 (`NU1903`) and the optional `wasm-tools` optimization workload remain in logs; dependencies, workloads and security policy were not changed.

## Inspected screenshots

All 44 accepted images were directly inspected at 1280×900. Principal values, complete exact previews, controls and status are readable. The inline editor intentionally overlays unrelated cells and wraps long formulas. Long tables/sidebar scroll normally. Mobile acceptance is outside this desktop expression change.

| Principal state | Native dark | Browser (current light; before dark) |
| --- | --- | --- |
| Before: missing URL/Tag typing and actual errors | [Before](images/before-native-untyped-url-tags.png) | [Before](images/before-browser-untyped-url-tags.png) |
| Current Table, custom summaries and safe URL controls | [Table](images/native-native-url-tags-and-summaries.png) | [Table](images/browser-native-url-tags-and-summaries.png) |
| Current List | [List](images/native-native-url-tags-list.png) | [List](images/browser-native-url-tags-list.png) |
| Current Cards | [Cards](images/native-native-url-tags-cards.png) | [Cards](images/browser-native-url-tags-cards.png) |
| Actual literal URL-label edit | [Editor](images/native-native-url-literal-alias-edit.png) | [Editor](images/browser-native-url-literal-alias-edit.png) |
| Before: exact unnormalized tag defaults, cancelled | [Before review](images/before-native-untyped-exact-defaults.png) | [Before review](images/before-browser-untyped-exact-defaults.png) |
| Current: all eleven exact defaults and body | [Review](images/native-native-defaults-exact-review.png) | [Review](images/browser-native-defaults-exact-review.png) |
| Actual created-note acknowledgement | [Created](images/native-native-defaults-created.png) | [Created](images/browser-native-defaults-created.png) |
| Changed saved-context refusal | [Changed input](images/native-changed-context-refused.png) | [Changed input](images/browser-changed-context-refused.png) |
| Unsaved-context refusal | [Dirty input](images/native-dirty-context-refused.png) | [Dirty input](images/browser-dirty-context-refused.png) |
| Controlled post-acknowledgement lock hold | [Waiting](images/native-acknowledged-creation-waits-for-file-lock.png) | [Waiting](images/browser-acknowledged-creation-waits-for-file-lock.png) |
| Exact acknowledged output and refreshed rows after release | [Retained](images/native-acknowledged-output-retained.png) | [Retained](images/browser-acknowledged-output-retained.png) |

![URL/Tag Table and summaries, local browser light](images/browser-native-url-tags-and-summaries.png)

![Literal alias edit, local native dark](images/native-native-url-literal-alias-edit.png)

![Exact URL/Tag creation defaults, local browser light](images/browser-native-defaults-exact-review.png)

Retained regression captures show scalar calls and filename links ([native](images/native-native-calls-and-names.png), [browser](images/browser-native-calls-and-names.png)); collection operations ([native](images/native-native-collection-calls.png), [browser](images/browser-native-collection-calls.png)); Properties ([native](images/native-fullname-property-picker.png), [browser](images/browser-fullname-property-picker.png)); null behavior ([native](images/native-native-null-short-circuiting.png), [browser](images/browser-native-null-short-circuiting.png)); relative dates ([native](images/native-native-relative-date-values.png), [browser](images/browser-native-relative-date-values.png)); actual negative-index editing ([native](images/native-native-negative-index-edited.png), [browser](images/browser-native-negative-index-edited.png)); 250-note first page ([native](images/native-large-query-first-page.png), [browser](images/browser-large-query-first-page.png)) and final page ([native](images/native-large-query-last-page.png), [browser](images/browser-large-query-last-page.png)); lazy metadata and summaries ([native](images/native-native-lazy-metadata-and-summaries.png), [browser](images/browser-native-lazy-metadata-and-summaries.png)); and materializing inline edits ([native](images/native-native-metadata-inline-edit.png), [browser](images/browser-native-metadata-inline-edit.png)).

## Reference and remaining scope

The supplied reference is pinned Obsidian **1.12.7**, `.runtime/obsidian-1.12.7/app/resources/obsidian.asar`, SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. Its `app.js` member SHA-256 is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. No original desktop app was launched or new original artifact fetched. This does not claim comparison with the latest release.

The [new report](url-tags-report.json) executes the original URL/Tag/tag-list classes, tag aggregation helpers, registry calls, row/local frames, metadata factory, formula cache and summary frame, with original grammar/conversion/expression/operation bodies. Runtime class and typed display shapes are compared without flattening them into strings. The [before report](url-tags-before-report.json) uses the same final checker and verified frozen archive. Original strict comparison can return a falsey null; comparison records retain that raw return and compare its Boolean equality result explicitly.

Installed `@lezer/lr` 1.4.11 interprets the original grammar. Synthetic metadataCache/file descriptors, finite context/link resolver, standard URL constructor, fixed Date/Moment clock, circular-error label and installed primitive/inheritance helpers replace the surrounding application. Errors compare value/rejection behavior rather than localized wording. The corpus preserves raw/cached/copied/nested/alias, strict/loose, summary and derived-list states. No URL in the corpus is navigated. This is component evidence with finite host adapters, not full original-application execution.

Earlier [metadata](metadata-report.json), [scalar/collection](corpus-report.json), [value](native-values-report.json), [summary-selection/cache](native-summary-report.json), [link identity](link-identity-report.json) and [deep-copy](context-depth-report.json) reports retain their separate scopes. Exact original bodies remain private with recorded hashes and UTF-16 offsets; no original application body is copied into these durable docs. The code graph server did not permit indexing this exact checkout; focused current-source inspection supplied the fallback without changing server policy or relying on another checkout's index.

Parent 19 remains open for complete regex/duration/image/HTML/icon value families, unverified date/calendar/timezone ranges, full host/context/resolver/namespace behavior, rich original-widget composition, dynamic reference rewrites, localization and complete original-application comparison. This child establishes value/display/routing contracts but does not implement every rich original URL alias widget. Other views, arbitrary remote covers, manual rich-group authoring and broader Bases APIs retain their separate remaining tasks. The parent description and acceptance have not been weakened.

Strict date validation, bounded work/precision/prototype rules and refusal to invoke metadata-owned JavaScript hooks remain explicit limits. Saved version/content and editor/configuration witnesses do not establish atomicity, crash durability or general physical OPFS identity. Same-path replacement with matching exposed identity/metadata/content can remain indistinguishable. Distribution/signing, other platforms/devices and independent reliability/performance work remain open.

## Reproduction and retained attempts

The [executed collector](check-apps.mjs), [fixture](fixture.mjs), [URL/tag checker](check-url-tags.mjs), [original reader](native-source.mjs), [runtime adapter](native-runtime.mjs), [frame adapter](native-context.mjs), [metadata checker](check-metadata.mjs), [scalar checker](check-corpus.mjs), [value checker](check-native-values.mjs), [summary checker](check-native-summary-absence.mjs), [link checker](check-link-resolution-identity.mjs), [deep-copy checker](check-deep-context.mjs), [frozen source loader](frozen-source.mjs), [publication diagnosis](publication-identity.json) and [machine-readable evidence](evidence.json) accompany this guide. Snapshots run from a two-level `.runtime/<campaign>` directory with matching dependencies, archives/source/builds and the supplied ASAR. A clean checkout needs fresh builds. Do not fetch a different original artifact to replace missing access.

From `Code`, with installed Node on PATH and `DOTNET_ROOT=.runtime/dotnet` prepended to PATH:

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test --test-concurrency=1 @(Get-ChildItem tests/bases*.test.mjs | ForEach-Object FullName) tests/linked-view-menu.test.mjs
node node_modules/typescript/bin/tsc --noEmit
node tools/package-desktop.mjs --isolated-work --no-installer
# Package completes UI generation first; do not run publication concurrently.
node tools/publish-web.mjs --out=.runtime/bases-url-tags-repro/published-web
node tools/verify-web.mjs --out=.runtime/bases-url-tags-repro/published-web
node .runtime/bases-url-tags-2026-12-29/check-apps.mjs candidate-3 actual-apps-repro
node .runtime/bases-url-tags-2026-12-29/check-apps.mjs candidate-3 before-apps-repro --before
node .runtime/bases-url-tags-2026-12-29/check-url-tags.mjs url-tags-repro.json
node .runtime/bases-url-tags-2026-12-29/check-url-tags.mjs url-tags-before-repro.json --before
node .runtime/bases-url-tags-2026-12-29/check-metadata.mjs metadata-repro.json
node .runtime/bases-url-tags-2026-12-29/check-corpus.mjs scalar-repro.json
node .runtime/bases-url-tags-2026-12-29/check-native-values.mjs values-repro.json
node .runtime/bases-url-tags-2026-12-29/check-native-values.mjs values-before-repro.json --before
node .runtime/bases-url-tags-2026-12-29/check-native-summary-absence.mjs summary-repro.json
node .runtime/bases-url-tags-2026-12-29/check-link-resolution-identity.mjs links-repro.json
node .runtime/bases-url-tags-2026-12-29/check-deep-context.mjs depth-repro.json
```

Use fresh cohort/report/output names; collectors refuse replacement. For a rebuilt candidate, record its source and package log and place the fresh browser publication at that candidate's `published-web` path before running the collector. Catalog and physical JavaScript identities are checked before either host launches. The deep checker uses bundles produced by the current and frozen-before value checkers. Three source ZIPs retain the accepted before build and both frozen implementation candidates. Final accepted cohorts are `before-apps-1` and `actual-apps-3`.

Failures remain separate from acceptance. The initial reference bootstrap lacked the exact original `Jx` helper; its ReferenceError and script are retained. The first strict-identity comparison incorrectly compared native falsey null directly to a Boolean; the raw native returns remain recorded and the final checker explicitly compares Boolean equality. One new escape test initially omitted the properties needed to reach its intended receiver, so native null propagation correctly short-circuited it; the final populated fixture checks the intended security boundary. These corrections did not alter original runtime bodies.

The first native package attempt collided with concurrent UI asset writes; its failure log is retained. The first browser publication then paired a new catalog with an old physical JavaScript bundle. `actual-apps-1` correctly rejected that source mismatch before mounting fixtures. A fresh serial publication resolved the build mismatch; this was a campaign invocation error, not evidence that the old bundle passed. The normal `npm run build:web` already orders typecheck/UI generation before publication.

`actual-apps-2` retained the browser post-acknowledgement linked-query failure after its note was created. `diagnostic-linked-1` passed with read-only observation, showing timing sensitivity; it is not acceptance of a fix. `diagnostic-linked-2` used a controlled post-acknowledgement hold to record false current ownership solely from the temporary file lock; later metadata scheduling happened to recover that diagnostic run. Candidate 3 includes the actual deferral fix, four deterministic regressions and the stronger held-lock checks on both actual hosts. Failed or instrumented runs are retained with their executed scripts, fixtures, logs and images, and are not substituted for the final source-bound acceptance.

The immutable local receipt is `.runtime/evidence/bases-url-tags-2026-12-29/receipt.json`. It records the guide and 44 inspected images, accepted reports/logs, retained failures/diagnostics/publications, three source archives, every final portable member and fourteen unchanged prior receipts. Independent closeout rehashes outputs, validates guide links, verifies current source and unchanged HEAD/empty index, and confirms that all 1,862 original dirty status entries remain. No staging, commit, push, deployment or Dolt remote sync is part of this acceptance.
