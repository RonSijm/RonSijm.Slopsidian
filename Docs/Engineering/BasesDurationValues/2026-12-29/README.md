# Bases Duration values and calendar arithmetic

Local acceptance for `Slopsidian-dej.19.4`, 2026-12-29, in `D:\Source\RonSijm\Beads\Slopsidian`. This extends the accepted [URL/Tag values](../../BasesUrlTags/2026-12-29/README.md). Parent `Slopsidian-dej.19` retains its original wider acceptance and remains in progress.

`date("2026-12-29") - date("2026-12-28")` now produces a Duration displayed as `a day`; its `.hours` is 24. `date("2026-01-31") + "1M"` follows the supplied original runtime and returns March 3, using sequential local calendar setters. The old implementation returned plain milliseconds for date differences and clamped the latter addition to February 28.

| Behavior | Delivered contract |
| --- | --- |
| Duration construction | `duration(String)` retains seven separate year/month/day/hour/minute/second/millisecond components. Native unit spelling, one optional space, required ISO `T`, substring recognition and integer truncation are preserved. In the pinned runtime `1ms`, `1.5d`, `+1d` and `P1D` return null; `PT1.9S` represents one second. |
| Type and truth | Duration is distinct from Number/String/Object. Any/Duration type checks and universal calls work. Zero components are false; mixed nonzero components can be true even when their elapsed milliseconds cancel. |
| Date and component arithmetic | Date differences retain millisecond provenance. Date ± Duration or recognized duration text uses sequential local setters, including month/year overflow and DST behavior. Duration ± Duration combines components; Duration ×/÷ Number scales them directionally. Fractional calendar components retain setter truncation. |
| Date precision | Nonzero clock components promote date-only values to date-time; zero clock components do not. Invalid duration text follows the original string-concatenation or rejection path. |
| Fields and comparison | Plural fields, including weeks, convert relative to the fixed query clock. Strict equality retains components; loose equality compares elapsed calendar time and recognized strings. Relational conversion retains native left-string asymmetry. |
| Strings and collections | Humanization uses the shared Moment locale. Raw/cached/derived lists, rich URL aliases, reduce/map/filter/sort/join/strict unique and real summary frames retain genuine Duration values. Number/date aggregates exclude Duration values rather than implicitly casting them. |
| Query and presentation | Table/List/Cards/embed cells and custom summaries show duration text. CSV exports displayed text. Automatic groups use indexed loose equality; local folds retain exact typed component identities. Manual rich-group ordering keeps its explicit source-review boundary. A 10,000-unique-Duration grouping regression fits the existing query budget. |
| Inferred defaults | Explicit numeric units, text conversion and resulting dates supply exact serializable defaults. Raw or nested Duration objects require manual input rather than invented internal-map serialization. A visible column can retain its ordinary null placeholder with a warning; this is not an inferred Duration value. |

Existing finite/safe-number, invalid-Date, work/depth, prototype/accessor, saved-source, dirty/external-input and create-only guards remain. Duration values are privately branded and immutable. The new comparison corpus records eight native NaN-producing division-by-zero cases separately; Slopsidian deliberately rejects them. They are **not counted as matched original values**. Calendar overflow is implemented within the existing valid Date/numeric bounds, not as permission for arbitrary unsafe arithmetic.

## Verified local evidence

| Evidence | Result |
| --- | --- |
| Final source | `f151d4ed132932efe5d0b761c1a096fefe4b348da9b4f4c6bf4b743b0ab951b7`, 1,305 inputs; ten changed from the accepted 1,303-input before source |
| Main suite | 6611 passed; zero failures, cancellations, skips or todos |
| Separate GitHub-vault suite | 49 passed; 6660 total across both suites |
| Focused suite | 929 Bases/linked-view tests passed, overlapping the main suite; typecheck passed |
| New original-component corpus | 1,787/1,787 in-bound Duration cases matched; same final checker records 1,343 before mismatches with zero driver errors |
| Clock/timezone matrix | 15 actual Node processes: UTC, Europe/Amsterdam, America/New_York, Australia/Lord_Howe and Asia/Kathmandu; December, spring and autumn clocks; 26,805 matched comparisons. These runs overlap the default corpus. Eight intentional finite-guard rejections are separate in each run. |
| Earlier component regressions | 1,222 URL/Tag, 534 metadata, 2,488 scalar/collection, 2,303 value, 18 summary and three link-identity cases matched. 8,355 default-clock component cases including the new Duration corpus. Exact 40-level deep context is preserved. |
| Current actual app checks | 26 per host, 52 total; two exact created notes, 268 expected physical files and 265 visible files per host |
| Before actual app checks | Two per host, four total; 266 expected/263 visible files and no created note |
| Source ZIPs | 2 complete source archives checked by CRC/raw/normalized member hashes; final SHA-256 `14c9e402fca921a041ccaca51b6b53689bd305b77b584486188bbae17bf7decc` |
| Portable ZIP | 1,134 members checked by CRC against staged bytes; SHA-256 `b063647d2cb26b69da3755464857f227bfae8bb920fd4f3f3482e9a9a66566b5` |
| Browser shell | `c814592011218f7545deaecad91313c7`, with matching physical compiled JavaScript/catalog source and standalone serving/compression verification |

All screenshots are actual **local Slopsidian runs with synthetic fixtures**. Native uses an unsigned Windows Release build and default dark theme. Current WASM uses genuine OPFS and default light; both before hosts use default dark. These are local workflow captures, not deployment or original Obsidian UI evidence. All four accepted sessions have show=0/focus=0, normal unforced shutdown and clean exception/console/dialog/error logs including teardown. No foreground desktop input or real OS picker was used.

Real rendered Duration columns show `Context`, `a day`, `a day`, `24`, `true`, `2026-03-03`, `2026-12-30T00:00:00`, `true`, `0`. Actual custom summaries preserve Duration display. Real Views controls switch to List/Cards and back. Trusted inline editing changes `duration("1d")` to `duration("2d")`, updates the cell and summary to `2 days`, then restores the exact BOM/CRLF and opaque source. The two Duration saves plus the six retained scalar/metadata/URL saves are the only eight `.base` writes per current host.

Exact note review includes all thirteen inferred properties and the explicit Unicode body, including `elapsed: 24` and `due: "2026-03-03"`. The before preview lacks both Duration-derived defaults and is cancelled without output. Actual Create writes the exact UTF-8/CRLF note and the refreshed row satisfies every saved filter. The raw-Duration review warns that exact supported defaults could not be supplied, preserves a manual `wait: null` placeholder and explicit `elapsed: 24`, exposes no internal component map, and is cancelled without output.

Retained workflows verify dirty-peer editor/view/session/document identity and real Undo, changed saved-context refusal during held preflight, unsaved-context refusal, acknowledged-file retention and a deliberately held post-acknowledgement file lock. While held, no query worker/export/new creation is allowed; the prior row remains visible with inert controls. After release both exact matching notes appear. A 250-note query still pages 100/100/50, searches correctly and refreshes after a physical metadata edit. Final physical native/OPFS bytes and inventories match every expected file.

Fixture setup/picker return, physical changes, preflight/acknowledgement barriers and viewer transport are labelled adapters. The browser has no desktop `require`; its fixture picker adapter is restored. Retained URL clicking reaches the real button/routing branch with a controlled viewer transport; no actual external URL or OS shell navigation is exercised. Existing `NU1903` and optional `wasm-tools` publish warnings remain; dependencies, workloads and signing/security policy were not changed.

## Inspected screenshots

All 54 accepted 1280×900 screenshots were directly inspected. Principal values, complete exact previews and controls are readable. The inline editor intentionally overlays unrelated cells and wraps long formulas. Tables/sidebar scroll normally. Mobile acceptance is outside this desktop expression change. [All screenshots and captions](screenshots.md) include retained URL, metadata, scalar, null, date, editing, pagination and guard regressions.

| Principal state | Native dark | Browser (current light; before dark) |
| --- | --- | --- |
| Before: missing Duration and old date/month behavior | [Before](images/before-native-duration-and-calendar.png) | [Before](images/before-browser-duration-and-calendar.png) |
| Current: Duration/calendar cells and summaries | [Table](images/native-duration-values-and-summaries.png) | [Table](images/browser-duration-values-and-summaries.png) |
| Current List | [List](images/native-duration-list.png) | [List](images/browser-duration-list.png) |
| Current Cards | [Cards](images/native-duration-cards.png) | [Cards](images/browser-duration-cards.png) |
| Actual Duration formula edit | [Editor](images/native-duration-inline-edit.png) | [Editor](images/browser-duration-inline-edit.png) |
| Manual raw-Duration warning and null placeholder | [Review](images/native-duration-default-needs-explicit-conversion.png) | [Review](images/browser-duration-default-needs-explicit-conversion.png) |
| Before: missing numeric/date defaults, cancelled | [Before review](images/before-native-missing-duration-defaults.png) | [Before review](images/before-browser-missing-duration-defaults.png) |
| Current: all thirteen exact defaults and body | [Exact review](images/native-native-defaults-exact-review.png) | [Exact review](images/browser-native-defaults-exact-review.png) |
| Confirmed output and refreshed rows after held lock release | [Retained](images/native-acknowledged-output-retained.png) | [Retained](images/browser-acknowledged-output-retained.png) |

![Duration/calendar values, local browser light](images/browser-duration-values-and-summaries.png)

![Actual Duration formula edit, local native dark](images/native-duration-inline-edit.png)

![Exact Duration-derived defaults, local browser light](images/browser-native-defaults-exact-review.png)

## Reference and remaining scope

The supplied reference is pinned Obsidian **1.12.7**, `.runtime/obsidian-1.12.7/app/resources/obsidian.asar`, SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`; its `app.js` member SHA-256 is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. No original desktop app was launched or new original artifact fetched. This does not claim comparison with the latest release.

The [Duration report](duration-report.json), [same-checker before report](duration-before-report.json) and [timezone matrix](timezone-matrix.json) execute original Duration/registry/arithmetic/comparison and row/local/summary frames with original grammar/conversion/value/operation bodies. Component shapes, date/time provenance, loose/strict identity, errors and source preservation are compared. Installed Lezer 1.4.11, finite synthetic metadataCache/file/resolver descriptors, standard inheritance/primitive helpers, installed Moment and explicit clock/Date bindings replace surrounding host code. Error behavior is compared rather than localized wording. Native NaN results and implementation guard rejections are retained separately with their numeric paths. These are finite component adapters, not full original-application execution.

Earlier [URL/Tag](url-tags-report.json), [metadata](metadata-report.json), [scalar/collection](corpus-report.json), [value](native-values-report.json), [summary-selection/cache](native-summary-report.json), [link identity](link-identity-report.json) and [deep-copy](context-depth-report.json) reports retain their separate scopes. Exact original bodies remain private with recorded hashes/UTF-16 offsets; no original application body is copied into these durable docs. The code graph server still refuses this exact checkout root; focused current-source inspection supplied the fallback without changing server policy or relying on another checkout's index.

Parent 19 remains open for regex/image/HTML/icon families, unverified wider date/calendar/timezone ranges, full host/context/resolver/namespace behavior, rich original-widget composition, dynamic reference rewrites, localization and complete original-application comparison. The five-zone/three-clock corpus does not exhaust timezone transitions, historical calendars or locale behavior. Raw Duration note serialization and manual rich-group authoring retain explicit review boundaries. General OPFS physical identity, atomicity and crash durability are not established; matching same-path locator/content/exposed metadata can remain indistinguishable. Distribution/signing, other platforms/devices and other roadmap work remain open. The parent description and acceptance have not been weakened.

## Reproduction and retained attempts

The [executed collector](check-apps.mjs), [fixture](fixture.mjs), [Duration checker](check-duration.mjs), [matrix runner](check-reference-matrix.mjs), [original reader](native-source.mjs), [runtime adapter](native-runtime.mjs), [frame adapter](native-context.mjs), [frozen source loader](frozen-source.mjs) and [machine-readable evidence](evidence.json) accompany this guide. Snapshots run from a two-level `.runtime/<campaign>` directory with matching dependencies, source/builds/archives and supplied ASAR. A clean checkout needs fresh builds; do not fetch a different original artifact to replace missing access.

From `Code`, with installed Node on PATH and `DOTNET_ROOT=.runtime/dotnet` prepended to PATH:

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test --test-concurrency=1 @(Get-ChildItem tests/bases*.test.mjs | ForEach-Object FullName) tests/linked-view-menu.test.mjs
node node_modules/typescript/bin/tsc --noEmit
node tools/package-desktop.mjs --isolated-work --no-installer
# Complete UI generation before browser publication; use a fresh output path.
node tools/publish-web.mjs --out=.runtime/bases-duration-repro/published-web
node tools/verify-web.mjs --out=.runtime/bases-duration-repro/published-web
node .runtime/bases-duration-values-2026-12-29/check-apps.mjs candidate-2 actual-apps-repro
node .runtime/bases-duration-values-2026-12-29/check-apps.mjs candidate-2 before-apps-repro --before
node .runtime/bases-duration-values-2026-12-29/check-duration.mjs duration-repro.json
node .runtime/bases-duration-values-2026-12-29/check-duration.mjs duration-before-repro.json --before
node .runtime/bases-duration-values-2026-12-29/check-duration.mjs duration-spring-repro.json --clock=2026-03-28T12:00:00Z
```

Use fresh report/cohort names. Set `TZ` on a new Node process to reproduce an individual matrix zone, and verify its recorded resolved time zone. The matrix runner itself uses fixed output names and refuses replacement; copy it to a fresh campaign or change all output names for a complete rerun. For rebuilt app candidates, record their source/package log and place their fresh web publication at the candidate's `published-web` path. Both catalog and physical JavaScript identities are checked before either host launches. Accepted cohorts are `before-apps-1` and `actual-apps-2`. Two source ZIPs retain the accepted before build and frozen candidate 2.

Failed attempts remain separate from acceptance. The initial checker supplied a boxed list where the original summary adapter requires an ordinary array; its failed report and exact script are retained. The corrected checker passes that array, preserves raw native results and separates eight nonfinite guard cases from the equivalence count. One new CSV test initially treated the serializer's structured result as a string; it now verifies its `.text`. The first focused suite exposed an old milliseconds display expectation for date Range and an error-message wording regression. Range now explicitly expects the demonstrated native Duration text; the established date/link error wording was preserved while adding Duration guidance.

The first current app collector expected an unsupported raw default to be omitted entirely. Actual review correctly kept a visible-column null placeholder and a manual-input warning. Its failed cohort is retained. The corrected collector verifies the null, warning, explicit numeric value and absence of an internal component map. This correction required no production change, rebuilt candidate or repeated main test run.

The immutable local receipt is `.runtime/evidence/bases-duration-values-2026-12-29/receipt.json`. It records the guide and 54 inspected images, accepted reports/logs, retained failures, published assets, two verified source archives, every final portable member and fifteen unchanged prior receipts. Independent closeout rehashes outputs, validates guide links, verifies current source and unchanged HEAD/empty index, and confirms all 1,936 original dirty status entries remain. No staging, commit, push, deployment or Dolt remote sync is part of this acceptance.
