# Bases scalar and collection expressions

Local acceptance for `Slopsidian-dej.19.1`, 2026-12-29, in the authoritative tracker `D:\Source\RonSijm\Beads\Slopsidian`. This continues [value semantics](../../BasesValueSemantics/2026-12-29/README.md). Parent `Slopsidian-dej.19` remains in progress; the demonstrated lazy metadata wrapping difference is open as `Slopsidian-dej.19.2`.

Bases now applies the observed original scalar and collection rules across saved filters, formula columns, custom summaries and eligible inferred note defaults. A shared signature table handles selected registered function names, receiver/argument types, arity, null propagation and optional defaults.

| Area | Implemented behavior |
| --- | --- |
| Syntax | Native decimal forms such as `.5` and `1.`, exact observed Unicode identifier classes, quote-specific string escaping and named/dot calls. Scientific notation, unary plus, computed-call targets and JavaScript syntax are rejected according to the observed grammar. Empty raw expressions become null; formula editors still require a nonempty definition. |
| Access and arithmetic | Negative numeric list indices, native string indexing, typed map/list/string access, null receiver/index short circuiting and list concatenation. Missing note/map keys remain null; unknown built-in fields produce diagnostics. Summaries use the same arithmetic behavior. |
| Calls | Case-insensitive ordinary registry lookup, native required/optional/variadic checks, typed-null short circuiting, native title/reverse/repeat/split, rounding/fixed precision, number conversion, map/filter/reduce, stable natural sort and bounded recursive flat. Native lowercase lazy special forms and mixed-case ordinary registry calls retain their observed differences. |
| Dates | Invalid date conversion returns null. A relative date retains Date type/equality/fields while its cell and explicit value string show human relative text. |
| Filenames | `file.name` is the native short name: Markdown omits `.md`; other extensions remain. `file.fullname` includes the extension and works as a real navigable cell and a Properties catalog choice. `file.folder` is `/` at the vault root. |
| Creation | Saved context, computed collections and prospective short/full filenames supply correctly typed inferred defaults. Root-folder inference maps `/` to the actual root destination. Exact review and source/dirty/input/create-only witnesses still govern creation. |

Use `file.fullname` in saved filters that intentionally include the filename extension. File paths and link targets retain their full names. Regression fixtures changed only where original-code observations contradicted earlier assumptions, including short-name display/search/export, unsupported literals, invalid dates and missing built-in fields.

Collection traversal, copying, concatenation and comparison remain bounded by existing query, size, depth, exact-number and prototype safeguards. Metadata provenance prevents an ordinary `kind` field from impersonating an internal Date/Link value. The exact 40-level direct context copy remains intact under its independent YAML/copy limits. Query callbacks restore nested value/key/index/acc scopes. No JavaScript evaluation or user-code execution was introduced.

## Runtime evidence

Every image is an actual **local Slopsidian run with synthetic data**. Native captures use an unsigned Windows Release build and default dark theme. Current browser captures use a fresh standalone WASM build, genuine OPFS and default light theme; both before hosts use default dark. All four accepted sessions had show=0/focus=0, normal unforced shutdown, and clean exception/console/dialog/error-log audits including teardown. These are local results, not deployment or original Obsidian UI.

| Evidence | Result |
| --- | --- |
| Source | `06c8c553702a7553917e9e0671e8ca3e146c7b84fea330e859376b4c36e0d2a1`, 1,299 inputs; 19 inputs changed from the accepted 1,297-input before source |
| Main suite | 6536 passed, zero failures/cancellations/skips/todos |
| Separate GitHub-vault suite | 49 passed; 6585 total across both suites |
| Focused Bases suite | 795 passed, overlapping the main suite |
| New original-component corpus | 2,488/2,488 matched; the same final corpus against the frozen before archive records 349 genuine mismatches and zero driver errors |
| Earlier component regressions | 2,303 value, 18 summary-selection/cache and 3 link-identity cases matched; 4,812 component cases total with the new corpus |
| Identifier classes | 2,228,224 matched initial/continuation checks over U+0000..U+10FFFF, including unpaired BMP surrogates; this is character-class evidence, not proof of arbitrary expressions |
| Direct context copy | Exact 40-level value retained in both frozen before and final feature bundles |
| Current app checks | 15 per host, 30 total; 2 exact created files, 264 expected files and 261 visible files per host |
| Before app checks | 5 per host, 10 total; 262 expected files and 259 visible files per host, no created note |
| Source archives | All 3 source ZIPs checked by CRC/raw/normalized member hashes; final SHA-256 `49721c821b23aa61e44eff1e0bf5fca30dedfb1761fe953edf6b5314357ddccf` |
| Portable ZIP | 1,134 members checked by CRC against staged bytes; SHA-256 `6191a28423c7a00bbd097f4764d72231c70829169117f3ea62fbdbbf499f81ed` |
| Browser shell | `a30b639e6050849b20ee34c1aaa5b420`, matching core source catalog and standalone serving/compression verification |

The collector drives real controls using CDP pointer/keyboard events. It reads actual rendered rows and cells. It edits `items[-1]` to `items[-2]`, observes 7 become 3, then restores exact saved BOM/CRLF/opaque source and 7. These are the only two base-file writes per current host. A 250-note query pages 100/100/50 and searches the displayed filename. Actual fullname cell navigation opens the correct note. A physical context edit refreshes the real rounded result and is restored byte-for-byte.

Creation uses a real linked context leaf and exact Unicode/CRLF review. A physical context change while destination preflight is held refuses the stale offer without output or retry. A real context draft disables review and is restored with real Undo. Closing the modal at actual acknowledgement preserves the exact confirmed file and completed receipt. An unrelated dirty peer retains its actual editor/view/session/document tuple and saved bytes until its own controlled Undo. Final model inventories and physical native/OPFS bytes match the complete expected file set.

Initial picker return, fixture setup, physical external changes, preflight barrier and acknowledgement-retirement hook are controlled and labelled. The browser has no desktop `require`, and the fixture picker adapter is restored. All windows remain hidden; no desktop foreground input or real OS picker is used. The existing `NU1903` advisory for `Microsoft.Extensions.Validation` 10.0.13 and missing optional `wasm-tools` optimization workload remain in publish logs.

## Inspected before/current screenshots

All 36 retained images were directly inspected at 1280×900. Relevant values, editor inputs, review content and statuses are readable; long tables and the sidebar scroll normally. Inline editors intentionally overlay unrelated cells. No mobile acceptance is claimed for these desktop expression changes.

| State and caption | Native default dark | Browser (current default light; before dark) |
| --- | --- | --- |
| Before: extension-bearing name, missing fullname and negative index, old rounding | [Before calls](images/before-native-calls-and-names.png) | [Before calls](images/before-browser-calls-and-names.png) |
| Current: short/full link cells, native index, title, rounding and mixed-case number call | [Calls](images/native-native-calls-and-names.png) | [Calls](images/browser-native-calls-and-names.png) |
| Before: unsupported collection operations | [Collections before](images/before-native-missing-collection-calls.png) | [Collections before](images/before-browser-missing-collection-calls.png) |
| Current: actual object map/filter, recursive flat and stable natural sort | [Collections](images/native-native-collection-calls.png) | [Collections](images/browser-native-collection-calls.png) |
| Before: fullname absent from Properties search | [Catalog before](images/before-native-fullname-not-listed.png) | [Catalog before](images/before-browser-fullname-not-listed.png) |
| Current: built-in fullname offered without modifying the base | [Catalog](images/native-fullname-property-picker.png) | [Catalog](images/browser-fullname-property-picker.png) |
| Before: typed-null operations report errors | [Null before](images/before-native-null-argument-errors.png) | [Null before](images/before-browser-null-argument-errors.png) |
| Current: null receiver, typed argument, index and invalid date short circuit correctly | [Null](images/native-native-null-short-circuiting.png) | [Null](images/browser-native-null-short-circuiting.png) |
| Current: human relative text with Date type and formatted calendar value | [Dates](images/native-native-relative-date-values.png) | [Dates](images/browser-native-relative-date-values.png) |
| Actual inline formula edit saves `items[-2]` and renders 3 | [Editor](images/native-native-negative-index-edited.png) | [Editor](images/browser-native-negative-index-edited.png) |
| 250-note query, first page | [First page](images/native-large-query-first-page.png) | [First page](images/browser-large-query-first-page.png) |
| Final 50-row page begins at Row 201 | [Last page](images/native-large-query-last-page.png) | [Last page](images/browser-large-query-last-page.png) |
| Before: exact incorrect defaults reviewed then cancelled | [Review before](images/before-native-wrong-exact-defaults.png) | [Review before](images/before-browser-wrong-exact-defaults.png) |
| Current: all seven exact inferred keys, rich values and explicit body | [Exact review](images/native-native-defaults-exact-review.png) | [Exact review](images/browser-native-defaults-exact-review.png) |
| Real Create acknowledgement and matching query row | [Created](images/native-native-defaults-created.png) | [Created](images/browser-native-defaults-created.png) |
| Physically changed saved context refuses creation without output | [Changed input](images/native-changed-context-refused.png) | [Changed input](images/browser-changed-context-refused.png) |
| Unsaved context refuses inferred review | [Dirty input](images/native-dirty-context-refused.png) | [Dirty input](images/browser-dirty-context-refused.png) |
| Closing at acknowledgement retains both exact created files and refreshed rows | [Retained output](images/native-acknowledged-output-retained.png) | [Retained output](images/browser-acknowledged-output-retained.png) |

![Current scalar calls and filename links, local browser light](images/browser-native-calls-and-names.png)

![Actual inline formula editor and changed row, local native dark](images/native-native-negative-index-edited.png)

![Exact inferred defaults, local browser light](images/browser-native-defaults-exact-review.png)

## Reference provenance and unfinished scope

The supplied local Obsidian artifact is retained version **1.12.7**, `.runtime/obsidian-1.12.7/app/resources/obsidian.asar`, SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`; its `app.js` member SHA-256 is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. This does not claim comparison with the latest release. No original desktop app was launched or new original build fetched.

The [new corpus](corpus-report.json) executes the unmodified original compiled grammar with installed `@lezer/lr` 1.4.11 as a labelled parser runtime adapter, original PK/FK syntax conversion, expression/access/arithmetic classes, typed registry/parameter machinery, value classes and selected registered operations. All 80 original top-level registrations are loaded; that does not imply every special value or surrounding host behavior has been implemented. Standard inheritance/primitive helpers, fixed clock/Moment binding, finite raw context frame/file descriptor and finite resolver replace original host integration. Original `TFile.getShortName` is executed for filename evidence. [Before corpus](corpus-before-report.json) records the exact same comparable cases against the verified archive. Input JSON is checked unchanged. Error cases compare rejection/value behavior, not localized wording.

[Earlier values](native-values-report.json), [summary selection/cache](native-summary-report.json), [link identity](link-identity-report.json), [deep-copy regression](context-depth-report.json) and [identifier classes](identifier-report.json) retain their separate scopes. Original component bodies are revalidated, privately retained with UTF-16 offsets and hashes, and omitted from durable docs. The retained REA partial syntax result `ev_3d2d466fe787a072c4896a0fd433abc79e3525498d49e093cf2e6406fcb1873a` is not exhaustive semantic evidence. The exact checkout has no usable graph index because the registered server refuses its root; current-source reads and literal searches supplied the fallback without changing server policy.

**Known unfinished behavior: `Slopsidian-dej.19.2`.** The [retained counterexample](metadata-sorting-counterexample.json) shows that lazy raw metadata maps inside a list sort differently from objects materialized by `map(value)`. For `items = [{label: "z"}, {label: "a"}]`, the original keeps `z,a` for `items.sort()` and `items.slice(0).sort()`, but produces `a,z` after `items.map(value).sort()`. The current implementation produces `a,z` for all three. This candidate-2 counterexample remains accepted=false and is excluded from passing counts; candidate 3 changes only relative-date cell presentation and its regression assertion. A dedicated issue records the native lazy SW versus materialized AW value distinction. Parent 19 remains open for this and complete regex/duration/image/HTML/icon/tag/URL families, host/context/resolver behavior, unverified dynamic reference rewrites, localization and full original-application comparison.

Saved version/content and editor/configuration ownership witnesses do not establish atomicity, crash durability or physical OPFS identity. Same-path replacement with matching exposed identity/metadata/content can remain indistinguishable. Distribution/signing, other platforms/devices and separate performance/reliability work remain open. No signing/security policy was changed.

## Reproduction and retained attempts

The [executed app collector](check-apps.mjs), [fixture](fixture.mjs), [original reader](native-source.mjs), [runtime adapter](native-runtime.mjs), [corpus checker](check-corpus.mjs), [value checker](check-native-values.mjs), [summary checker](check-native-summary-absence.mjs), [link checker](check-link-resolution-identity.mjs), [deep-context checker](check-deep-context.mjs), [identifier checker](check-identifiers.mjs), [original identifier observer](check-native-identifiers.mjs), [frozen source loader](frozen-source.mjs) and [machine-readable evidence](evidence.json) accompany this guide. Snapshots preserve relative imports and run from a two-level `.runtime/<campaign>` directory with matching dependencies, builds/source archives, supplied ASAR and earlier retained inventory. A clean checkout requires fresh builds. No original artifact should be fetched to replace missing access.

From `Code`, with installed Node on PATH and `DOTNET_ROOT=.runtime/dotnet` prepended to PATH:

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test --test-concurrency=1 (Get-ChildItem tests/bases*.test.mjs | ForEach-Object FullName)
node node_modules/typescript/bin/tsc --noEmit
node tools/package-desktop.mjs --isolated-work --no-installer
node tools/publish-web.mjs --out=.runtime/bases-expression-repro/published-web
node tools/verify-web.mjs --out=.runtime/bases-expression-repro/published-web
node .runtime/bases-expression-grammar-2026-12-29/check-apps.mjs candidate-3 actual-apps-repro
node .runtime/bases-expression-grammar-2026-12-29/check-apps.mjs candidate-3 before-apps-repro --before
node .runtime/bases-expression-grammar-2026-12-29/check-corpus.mjs corpus-repro.json
node .runtime/bases-expression-grammar-2026-12-29/check-corpus.mjs corpus-before-repro.json --before
node .runtime/bases-expression-grammar-2026-12-29/check-native-values.mjs values-repro.json
node .runtime/bases-expression-grammar-2026-12-29/check-native-summary-absence.mjs summary-repro.json
node .runtime/bases-expression-grammar-2026-12-29/check-link-resolution-identity.mjs links-repro.json
node .runtime/bases-expression-grammar-2026-12-29/check-deep-context.mjs depth-repro.json
node .runtime/bases-expression-grammar-2026-12-29/check-identifiers.mjs identifiers-repro.json
```

Use fresh cohort/report/output names: collectors refuse replacement. The deep checker uses bundles prepared by the value checker and verified frozen-source loader. Identifier comparison uses the retained original BMP/astral observations and revalidates their hashes. Retained exact candidate source archives are separately checked against source catalogs. Current and before build paths and expected identities are recorded in the collector/reports.

Failures remain separate from acceptance. Initial original-runtime bootstrap attempts exposed missing helpers and registry scaffolding; snapshots/logs retain those errors. Intermediate corpus attempts exposed a missing `window.moment` binding and relative-date class binding; corrected final before/after corpora have zero driver errors. Initial focused runs exposed old expected behaviors and source guards; the final 795 tests pass. Candidate 2 passed focused/reference checks but actual UI showed relative dates displayed as absolute timestamps. Its main run was deliberately cancelled through its freshly identified owned process tree; the complete partial log and cancellation record remain and are not claimed as passing. Candidate 3 corrects cell presentation and passes the full suite.

The first before-app cohort used an invalid fixture label rejected by the existing OPFS helper; the collector label was corrected without weakening that guard. The second current cohort passed actual inline save/restore but the collector wrongly expected a single Escape from the nested formula editor to close the whole Properties popover. The final collector follows the existing Back-then-close navigation; no production menu change was needed. Final accepted cohorts are `before-apps-2` and `actual-apps-3`. Other red attempts and the separate metadata sorting counterexample remain retained. Exact source archives cover the before build and packaged candidates 2/3; not every intermediate development edit was separately archived.

The first sealing attempt was rejected by independent closeout because the publisher hashed its own log before its final output was appended (101 recorded bytes versus 336 final bytes). The rejected receipt, original publisher, guide and log are retained separately; they do not establish acceptance. Final sealing writes console output directly to the tool, leaving every included file stable for independent verification.

The local immutable receipt is `.runtime/evidence/bases-expression-grammar-2026-12-29/receipt.json`. It records the guide and 36 inspected images, accepted reports/logs, retained failures, published assets, three verified source archives, portable member verification and twelve unchanged prior receipts. Independent closeout rehashes outputs, validates guide links, verifies current source and confirms unchanged HEAD, empty index and all 1,737 original dirty status entries retained. No staging, commit, push, deployment or Dolt remote sync is part of this acceptance.
