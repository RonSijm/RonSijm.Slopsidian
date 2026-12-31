# Bases metadata collection caching

Local acceptance for `Slopsidian-dej.19.2`, 2026-12-29, in `D:\Source\RonSijm\Beads\Slopsidian`. This resolves the lazy raw/materialized sorting counterexample retained by [scalar and collection expressions](../../BasesExpressionGrammar/2026-12-29/README.md). Parent `Slopsidian-dej.19` retains its original broader contract and remains in progress.

For metadata `items = [{label: "z"}, {label: "a"}]`, a fresh `items.sort()` now preserves `z,a`; `items.map(value).sort()` returns `a,z`; an unread `items.slice(0).sort()` preserves `z,a`. Native sorting distinguishes raw metadata entries from evaluated Value objects. A previous read can therefore affect later sorting. This is implemented as shared lazy collection behavior, rather than a special case for those expressions.

| Behavior | Result |
| --- | --- |
| Saved metadata | Private shallow snapshots own cached entries. Reads and derived lists leave saved JSON, frozen source objects and raw aliases unchanged. |
| Reads/cache | Index and object access cache the converted value for that slot. Repeated reads reuse it; two raw aliases wrap independently. Equality can skip materialization when raw entries are already identical. |
| Derived collections | Slice, reverse, concatenation, flat, sort and object values preserve each copied slot's evaluated state. Later reads of the original do not retroactively evaluate a prior copy. Already evaluated nested values retain shared identity. |
| Iteration and conversion | Map/filter/reduce, containment, unique, value strings, displayed lists and inferred rich-value copying read the entries they actually consume. Raw sort coercion is emulated without calling metadata-owned getters or conversion methods. |
| Native metadata types | Supported ISO dates and wiki links normalize on metadata reads, including nested values. An unread generic slice uses ordinary value conversion; previously evaluated genuine Date/Link values survive copies and filtered maps. Internal-looking `kind` maps remain ordinary data. |
| Context and formulas | Each row owns its note cache. A query shares the local context note cache across its row evaluators; a fresh query receives a fresh cache. Cached formula results retain the same collection state. |
| Queries/defaults | Saved filters, ordered formula columns, rendered custom summaries, exact inferred defaults and rich note serialization use the common behavior. Query work, recursion/list/number/prototype limits and existing dirty/external/create-only witnesses remain. |

Twenty new regressions cover the original counterexample, prior and copied reads, alias identity, nested values, real Date/Link provenance, query/context separation, summaries, inferred defaults, frozen source, accessor/conversion hooks, JavaScript escape attempts and work/cycle/precision limits. One historical manual-group test expected a date-looking metadata string to remain text. It now verifies that normalized metadata dates refuse unsupported manual date ordering, while an explicit date-looking formula string retains literal string identity.

## Runtime evidence

All images show actual **local Slopsidian runs with synthetic fixtures**, not deployment or original Obsidian UI. Native captures use an unsigned Windows Release build and default dark theme. Current browser captures use a fresh standalone WASM build, genuine OPFS and default light theme; both before hosts use default dark. All four accepted sessions report show=0/focus=0, normal unforced shutdown and no unexpected exceptions, console errors, dialogs or error-log entries, including teardown. No foreground desktop input or OS picker was used.

| Evidence | Result |
| --- | --- |
| Source | `7dfac84c035ddd2363657beac225b9e5f3904448fc47e4da1a962a4dcc4f6e5c`, 1,301 inputs; six changed from the accepted 1,299-input before source |
| Main suite | 6556 passed, zero failures/cancellations/skips/todos |
| Separate GitHub-vault suite | 49 passed; 6605 across both suites |
| Focused Bases suite | 815 passed, overlapping the main suite |
| New original-frame comparison | 534/534 matched; the same final corpus against the frozen before source records 183 mismatches and zero driver errors |
| Earlier component regressions | 2,488 scalar/collection, 2,303 value, 18 summary-selection/cache and 3 link-identity cases matched; 5,346 component cases including the new corpus |
| Deep copy | Exact 40-level direct context value retained by frozen before and current bundles |
| Current app checks | 17 per host, 34 total; two exact created notes, 265 expected files and 262 visible files per host |
| Before app checks | Two per host, four total; 263 expected/260 visible files per host, no created note |
| Archives | 2 source ZIPs checked by CRC/raw/normalized member hashes; final SHA-256 `433ea02c9f603ed6c5514b107007f839f29100efaf2c085028ad71651a49a4f1` |
| Portable ZIP | 1,134 members checked by CRC against staged bytes; SHA-256 `2ef687f7e7a001607079b7e317790ee85fcbb13ce72ade32d73cedc368b161f4` |
| Browser shell | `da0570f4db8f7da40d9fbe9a791f46e3`, matching core catalog and standalone serving/compression verification |

Actual rendered columns show `z|a`, `a|z`, `a|z` for raw copy, materialized and later cached values. Real custom summaries match those results. Unread date copies report `false|false`, while native metadata reads report `true|false` for Date type. Trusted inline edits change the raw formula to the materializing expression and its visible result to `a|z`, then restore exact BOM/CRLF/opaque source and `z|a` in a fresh query. The two metadata-base saves plus the two retained scalar-index saves are the only base writes per current host.

The exact new-note review includes `"raw": "z|a"`; the before preview incorrectly contains `a|z` and is cancelled. Actual Create writes the complete exact Unicode/CRLF note and its row satisfies every saved filter. A physically changed saved context during held destination preflight refuses the stale offer without output or retry. A real context draft disables review and is restored using real Undo. Closing at acknowledgement retains the confirmed file and completed receipt. An unrelated dirty peer retains its actual view/editor/session/document tuple and saved bytes until its own controlled Undo. A 250-note query still pages 100/100/50, searches correctly and refreshes after a physical metadata edit. Final physical native/OPFS bytes and visible inventories match all expected files.

Initial picker return, fixture setup, physical changes, preflight barrier and acknowledgement-retirement hook are controlled and labelled. The browser has no desktop `require` and its fixture picker adapter is restored. The existing `NU1903` advisory for `Microsoft.Extensions.Validation` 10.0.13 and missing optional `wasm-tools` optimization workload remain in publish logs; dependencies and installed workloads were not changed.

## Inspected before/current screenshots

All 34 images were directly inspected at 1280×900. Relevant values, full exact review, controls and status are readable. The inline formula wraps normally, and its popover intentionally overlays unrelated cells. Long tables/sidebar scroll normally. Mobile acceptance is outside this desktop expression change.

| Principal state | Native dark | Browser (current light; before dark) |
| --- | --- | --- |
| Before: eager raw sorting and missing date normalization, with actual summaries | [Before metadata](images/before-native-eager-metadata.png) | [Before metadata](images/before-browser-eager-metadata.png) |
| Current: raw/materialized/cached values, Date checks and real custom summaries | [Metadata](images/native-native-lazy-metadata-and-summaries.png) | [Metadata](images/browser-native-lazy-metadata-and-summaries.png) |
| Actual inline materializing formula, changed row and summary | [Editor](images/native-native-metadata-inline-edit.png) | [Editor](images/browser-native-metadata-inline-edit.png) |
| Before: exact incorrect `raw` default, cancelled without output | [Before review](images/before-native-wrong-exact-defaults.png) | [Before review](images/before-browser-wrong-exact-defaults.png) |
| Current: all eight exact inferred properties and body | [Exact review](images/native-native-defaults-exact-review.png) | [Exact review](images/browser-native-defaults-exact-review.png) |
| Actual creation acknowledgement | [Created](images/native-native-defaults-created.png) | [Created](images/browser-native-defaults-created.png) |
| Physical changed-context refusal | [Changed input](images/native-changed-context-refused.png) | [Changed input](images/browser-changed-context-refused.png) |
| Real unsaved-context refusal | [Dirty input](images/native-dirty-context-refused.png) | [Dirty input](images/browser-dirty-context-refused.png) |
| Acknowledged output retained and refreshed query rows | [Retained](images/native-acknowledged-output-retained.png) | [Retained](images/browser-acknowledged-output-retained.png) |

![Current lazy metadata and custom summaries, local browser light](images/browser-native-lazy-metadata-and-summaries.png)

![Actual inline metadata formula edit, local native dark](images/native-native-metadata-inline-edit.png)

![Exact native defaults, local browser light](images/browser-native-defaults-exact-review.png)

Retained regression captures: scalar calls and filename links ([native](images/native-native-calls-and-names.png), [browser](images/browser-native-calls-and-names.png)); object iteration/flat/sort ([native](images/native-native-collection-calls.png), [browser](images/browser-native-collection-calls.png)); Properties catalog ([native](images/native-fullname-property-picker.png), [browser](images/browser-fullname-property-picker.png)); null handling ([native](images/native-native-null-short-circuiting.png), [browser](images/browser-native-null-short-circuiting.png)); relative dates ([native](images/native-native-relative-date-values.png), [browser](images/browser-native-relative-date-values.png)); actual negative-index edit ([native](images/native-native-negative-index-edited.png), [browser](images/browser-native-negative-index-edited.png)); 250-note first page ([native](images/native-large-query-first-page.png), [browser](images/browser-large-query-first-page.png)) and final page ([native](images/native-large-query-last-page.png), [browser](images/browser-large-query-last-page.png)).

## Original reference and remaining scope

The supplied artifact is pinned Obsidian **1.12.7**, `.runtime/obsidian-1.12.7/app/resources/obsidian.asar`, SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`; its `app.js` member SHA-256 is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. No original desktop app was launched or new original artifact fetched. This does not claim comparison with the latest release.

The [new report](metadata-report.json) executes unmodified original row/local `oY` frames, `AW.fromFrontMatter`, formula cache `aY/lY`, summary frame `ZK`, compiled grammar/conversion/expression/registry/value/operation bodies and original short-name method. Installed `@lezer/lr` 1.4.11 interprets the original grammar. Synthetic in-memory metadataCache/file descriptors, a finite link resolver, standard URL constructor, fixed Date/Moment clock, circular-error label and installed primitive/inheritance helpers replace the surrounding application. Prelude expressions are deliberately not serialized by the collector: observing their rich results would itself materialize entries and invalidate the access-order experiment. Only final values are compared. Source JSON stays unchanged. Error cases compare rejection/value behavior rather than localized wording.

The [before report](metadata-before-report.json) uses the same final checker and verified frozen archive. Earlier [scalar/collection](corpus-report.json), [value](native-values-report.json), [summary-selection/cache](native-summary-report.json), [link identity](link-identity-report.json) and [deep-copy](context-depth-report.json) checks retain their separate scopes. Exact original bodies remain private with recorded hashes/UTF-16 offsets; no original application body is copied into these durable docs. The earlier REA partial syntax result is retained as historical partial evidence, not a new complete provider analysis. The graph server still refuses this exact checkout root; focused current-source inspection supplied the fallback without changing server policy.

The historical accepted=false sorting counterexample is unchanged. Its defect is resolved by this scoped task and the stronger original-frame comparison; historical non-passing reports remain non-passing records. Parent 19 remains open for other special value families (complete URL/tag/regex/duration/image/HTML/icon semantics), unverified date/calendar/timezone ranges, full host/context/resolver and namespace behavior, dynamic reference rewrites, localization and complete original-application comparison. Strict date validation, bounded work/precision/prototype rules and refusal to invoke metadata-owned JavaScript hooks remain explicit limits. Arbitrary plugin objects and every unobserved host value are not established by the synthetic metadata corpus.

Observable saved version/content and editor/configuration witnesses do not establish atomicity, crash durability or general physical OPFS identity. Same-path replacement with matching exposed identity/metadata/content can remain indistinguishable. Distribution/signing, other platforms/devices and independent reliability/performance work remain open. No signing/security policy was changed.

## Reproduction and retained attempts

The [executed collector](check-apps.mjs), [fixture](fixture.mjs), [original reader](native-source.mjs), [runtime adapter](native-runtime.mjs), [original frame adapter](native-context.mjs), [metadata checker](check-metadata.mjs), [scalar corpus checker](check-corpus.mjs), [value checker](check-native-values.mjs), [summary checker](check-native-summary-absence.mjs), [link checker](check-link-resolution-identity.mjs), [deep-copy checker](check-deep-context.mjs), [frozen source loader](frozen-source.mjs) and [machine-readable evidence](evidence.json) accompany this guide. Snapshots run from a two-level `.runtime/<campaign>` directory with matching dependencies, source/builds/archives, supplied ASAR and earlier retained inventory. A clean checkout needs fresh builds. Do not fetch an original artifact to replace missing access.

From `Code`, with installed Node on PATH and `DOTNET_ROOT=.runtime/dotnet` prepended to PATH:

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test --test-concurrency=1 (Get-ChildItem tests/bases*.test.mjs | ForEach-Object FullName)
node node_modules/typescript/bin/tsc --noEmit
node tools/package-desktop.mjs --isolated-work --no-installer
node tools/publish-web.mjs --out=.runtime/bases-metadata-repro/published-web
node tools/verify-web.mjs --out=.runtime/bases-metadata-repro/published-web
node .runtime/bases-metadata-wrapping-2026-12-29/check-apps.mjs candidate-2 actual-apps-repro
node .runtime/bases-metadata-wrapping-2026-12-29/check-apps.mjs candidate-2 before-apps-repro --before
node .runtime/bases-metadata-wrapping-2026-12-29/check-metadata.mjs metadata-repro.json
node .runtime/bases-metadata-wrapping-2026-12-29/check-metadata.mjs metadata-before-repro.json --before
node .runtime/bases-metadata-wrapping-2026-12-29/check-corpus.mjs scalar-repro.json
node .runtime/bases-metadata-wrapping-2026-12-29/check-native-values.mjs values-repro.json
node .runtime/bases-metadata-wrapping-2026-12-29/check-native-values.mjs values-before-repro.json --before
node .runtime/bases-metadata-wrapping-2026-12-29/check-native-summary-absence.mjs summary-repro.json
node .runtime/bases-metadata-wrapping-2026-12-29/check-link-resolution-identity.mjs links-repro.json
node .runtime/bases-metadata-wrapping-2026-12-29/check-deep-context.mjs depth-repro.json
```

Use fresh cohort/report/output names; collectors refuse replacement. The deep checker uses bundles produced by the current and frozen-before value checkers. Source archives cover the accepted before build and frozen candidate 2. Final accepted app cohorts are `before-apps-1` and `actual-apps-3`.

Failures remain separate from acceptance. The initial 188-case native comparison had one genuine remaining Date/Link normalization mismatch; the corrected expanded corpus matches 534 cases. The initial focused suite exposed the old date-looking group fixture expectation. An initial new security test expected a missing property chained to a method to throw, although native null propagation correctly returns null without exposing a JavaScript function; the assertion now verifies that result.

The first current app collector checked for an expression already present in another formula and read the row before the editor debounce saved it. The second collector waited for the exact document but incorrectly included the separately retained BOM in decoded view text; its physical saved file was already byte-for-byte correct. The final collector waits for exact decoded source and separately verifies physical BOM/CRLF bytes. Both failed cohorts, their executed scripts/fixtures, diagnostics and screenshots remain retained. No production change or repeated main test run was needed for these collector corrections. All 6,605 suite tests passed on the same frozen source.

The immutable local receipt is `.runtime/evidence/bases-metadata-wrapping-2026-12-29/receipt.json`. It records the guide and 34 inspected images, accepted reports/logs, retained failures, published assets, two verified source archives, every portable member and thirteen unchanged prior receipts. Independent closeout rehashes outputs, validates guide links, verifies current source and unchanged HEAD/empty index, and confirms all 1,805 original dirty status entries remain. No staging, commit, push, deployment or Dolt remote sync is part of this acceptance.
