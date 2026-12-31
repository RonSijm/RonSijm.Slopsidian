# Bases inferred note defaults

Local acceptance for `Slopsidian-dej.22.3`, 2026-12-29. The authoritative tracker is `D:\Source\RonSijm\Beads\Slopsidian`. Parent `Slopsidian-dej.22` remains in progress for the remaining original parser, evaluator, type and context behavior and complete original-application comparison. The previous [creation-settings and template iteration](../../BasesCreationRules/2026-12-29/README.md) remains sealed separately.

The Bases **New** dialog now suggests properties from required base and active-view filters, including inclusive bounds, positive text/list methods, tags, property-presence tests and visible note columns. Supported right-hand expressions can use formulas, dates, links, lists and the saved linked note context. Folder placement is inferred before property values; file-dependent property defaults are evaluated against the prospective empty new file at the chosen destination. Changing that destination refreshes untouched defaults during Review while preserving explicit edits, renames, additions and removals.

| Source | Result |
| --- | --- |
| `==`, `>=`, `<=` | Supplies an eligible exact right-hand value; strict inequalities do not invent a value. |
| `startsWith`, `endsWith`, `contains`, `containsAny`, `containsAll` | Supplies supported positive text/list candidates, respecting current property widget types. |
| `file.hasTag`, `file.hasProperty`, `!property.isEmpty()` | Supplies accumulated tags, a null presence placeholder, or the original empty-string nonempty hint. The hint may still require an explicit edit to satisfy the filter. |
| Visible note properties | Adds null placeholders when no stronger suggestion supplies a value. File/formula columns and inactive views do not add note properties. |
| Saved existing template | Replaces filter/column defaults with its properties. Its body remains excluded. A missing template retains the previously verified fallback behavior. |

Rich maps, mixed/numeric lists, booleans, nulls and exact evaluated numbers survive the complete source review. Sixteen ordinary fields can be edited directly; additional or incompatible-widget values remain in the source and can be removed explicitly. The 24-property fixture retains all values, removes one preserved tail property, reviews the remaining 23 and cancels without writing. Inferred context values come from the query's observed metadata values; this is not a general promise to copy raw frontmatter lexemes. Saved template copying retains its separate raw-source behavior.

The reviewed content is create-only: cancellation writes nothing, existing files are not overwritten and no failed confirmation automatically retries. Saved context/link inputs and property types are bound to the review. A dirty, changed, renamed, deleted or replaced observed input retires the offer. Physical saved version/content is checked around destination preflight. An unrelated dirty note and its real editor/session/document remain intact. A file already acknowledged by the host remains when the dialog or its input ownership is later retired.

Query fixes found during this work include single-list arguments to list `containsAny`/`containsAll`, `this.property` access to linked context metadata, and missing/null propagation through ordering and numeric operations. Text containment is case insensitive; prefix/suffix tests are case sensitive. `contains("")` is false, while the separate any/all empty-needle behavior follows the retained reference cases. Date-only and explicit link-alias provenance are retained without changing the existing query wire shape.

## Runtime evidence

All 24 screenshots show actual **local Slopsidian runs with synthetic fixtures**. Native captures use the unsigned Windows Release package and default dark theme. Browser captures use fresh standalone WASM, genuine OPFS and default light theme in the hidden browser harness. Both before captures use default dark. These are not deployment or original Obsidian UI captures. Images are 1280×900 and were inspected directly for readable principal states and clipping; long forms and previews scroll normally.

| Check | Result |
| --- | --- |
| Final core source | `8ab0f463f5df4ec5317f9e0af713d086f25c1c146a856f28d84003f97035cf58`, 1,296 inputs; 9 changed inputs from the accepted before build |
| Main default suite | 6,475 passed; zero failures, cancellations, skips or todos |
| Separate GitHub-vault suite | 49 passed; 6,524 tests across the two suites |
| Focused Bases suite | 734 passed, overlapping the default suite |
| Actual app cohort | 11 checks per host, 22 total; 5 exact created files per host |
| Before app cohort | 1 check per host, 2 total; the same saved base offered no method, bound or visible-column defaults |
| File preservation | 18 expected files, including hidden configuration, and 14 visible files per host; exact bytes, model and native/OPFS inventories verified; no base settings written |
| Background operation | Zero window show/focus events; no unexpected exceptions, console errors, dialogs or error-log records including final teardown; normal unforced shutdown |
| Original component checks | 14 typed predicate cases, 25 null/operator cases and 20 inference cases matched; 5 inference differences are explicit safeguards/extensions |
| Portable package | ZIP SHA-256 `445a234ebf671b3dcbf58bb74aabd0405f03c9a26334dcdb3d7904456565dcab`; CRC and staged bytes verified for every member |

The collector uses trusted CDP pointer/keyboard input on real controls. Only the initial folder-picker result and documented setup/external-change barriers are controlled. It establishes real grouped leaves and production linked navigation rather than injecting a fake context. The saved context is physically edited during a held real destination-existence check, then its original bytes are restored. An actual context-editor draft blocks inference and is restored using real Undo. The acknowledgement-retention case retires the modal/proof only after the actual create acknowledgement. Exact created text includes Unicode, CRLF, nested maps, nulls, booleans and signed zero. Existing template, source and unrelated peer bytes remain exact.

![Before: no filter-method defaults, native dark](images/before-native-filter-method-defaults-missing.png)

Before: the same saved synthetic base offers an empty properties list. [Browser before, dark](images/before-browser-filter-method-defaults-missing.png).

![Inferred fields, native dark](images/native-filter-method-defaults.png)

Positive filters populate fields, while null presence and visible-column values remain in the full source. [Browser light](images/browser-filter-method-defaults.png).

![Destination and exact reviewed content, browser light](images/browser-destination-exact-review.png)

The chosen destination refreshes the untouched file-basename value, retains manual edits and keeps an explicitly removed property removed. [Native dark](images/native-destination-exact-review.png).

![Acknowledged new file, native dark](images/native-inferred-note-created.png)

The exact file was acknowledged and retained. [Browser light](images/browser-inferred-note-created.png). The created row matches the real query: [native dark](images/native-created-query-result.png), [browser light](images/browser-created-query-result.png).

![Manual rename and path-value override, browser light](images/browser-manual-overrides-review.png)

A renamed numeric property and an explicit path-derived override survive destination refresh. [Native dark](images/native-manual-overrides-review.png).

![More inferred values than editable fields, native dark](images/native-many-defaults-draft.png)

All 24 initial values survive the 16 editable-field limit. [Browser light](images/browser-many-defaults-draft.png). After removing one tail property, the 23-property source is reviewed and cancelled: [native dark](images/native-many-defaults-review.png), [browser light](images/browser-many-defaults-review.png).

![Template precedence, browser light](images/browser-template-precedence-review.png)

An existing saved template replaces filter and column defaults and excludes its body. [Native dark](images/native-template-precedence-review.png).

![Saved linked-context values, native dark](images/native-saved-context-rich-review.png)

Real grouped-leaf context supplies the saved status and nested data with null, boolean and signed zero preserved. [Browser light](images/browser-saved-context-rich-review.png).

![Changed physical context refused, browser light](images/browser-changed-context-refused.png)

The physical saved input changes during preflight. The terminal message states that creation was not attempted; no output or automatic retry occurs. [Native dark](images/native-changed-context-refused.png).

![Unsaved context refused, browser light](images/browser-dirty-context-refused.png)

An actual unsaved context draft cannot supply inferred defaults, and Review remains disabled. Its draft survives until real Undo. [Native dark](images/native-dirty-context-refused.png).

## Original reference and limits

The provided local original artifact is `.runtime/obsidian-1.12.7/app/resources/obsidian.asar`, retained version **1.12.7**, SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. Its `app.js` member SHA-256 is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. This does not claim that 1.12.7 is the latest release. No original desktop app was launched or new original build fetched.

The extractors verify the original artifact and member bytes, parse declarations and compile the unmodified selected operation/function bodies. Offsets in reports are UTF-16 code units in decoded `app.js`. Canonical extraction filenames include hex character identifiers because Windows paths are case insensitive. Earlier naïve per-symbol extracts collided for differently cased symbols and are not the accepted evidence. Original application bodies are not copied into these durable docs.

| Component report | Qualified scope |
| --- | --- |
| [Predicates](native-predicates-report.json) | Unmodified original string/list method bodies; synthetic typed scalar/list wrappers. The list adapter uses strict structural equality for these fixtures, not the complete original loose-equality implementation. 14 matches. |
| [Null/operator values](native-null-values-report.json) | Unmodified original ordering, arithmetic and negation `getValue` bodies; synthetic primitive/null and AST wrappers. 25 matches. |
| [Inference](native-inference-report.json) | Unmodified `FY`, `NY`, `RY`, `BY`, `tY` and original filter grouping/negation definitions. Synthetic AST, right-hand value evaluation, entry, metadata and Vault adapters. 20 matches and 5 intentional safeguards/extensions. |

The five inference differences avoid donating values from OR branches, conflicting equalities, case-ambiguous property names and a presence hint that would overwrite an explicit value; the existing reversed-equality extension is retained. The inference report also identifies the original New-menu caller (`fd18682be9be819e0a8ecc8f86b6bcb6e752294ce07e853281e28716376b45ac`). Original flow infers placement without an entry, creates a file, then infers properties against that new file. Slopsidian previews eligible values against a prospective empty file so the exact content can be reviewed before a single create attempt.

These are component comparisons, not execution of the original parser, complete right-hand evaluator, application, storage or UI. REA retained partial syntax evidence `ev_3d2d466fe787a072c4896a0fd433abc79e3525498d49e093cf2e6406fcb1873a` after a provider timeout; it is not exhaustive semantic evidence. Parent `.22` remains open for broader parsing, evaluation, type coercion/loose equality, context/formula/file-property behavior and complete original-app comparison.

Preview evaluation is bounded. Unsupported, ambiguous or unsafe values remain explicit rather than becoming rounded defaults. File timestamps use the frozen preview instant and the UI explains that actual host timestamps can differ. The general edited-value, body, YAML and complete-note limits from the previous iteration remain. Observable saved metadata/content checks do not establish atomicity, crash durability or physical inode identity. In OPFS, delete/recreate at the same path can keep `isSameEntry` true; matching exposed metadata/content can remain indistinguishable. Distribution/signing, other platforms/devices and separate browser reliability/performance work remain open.

## Reproduction and retained history

Durable [machine-readable evidence](evidence.json), the exact [executed app collector](check-apps.mjs), its [fixture](fixture.mjs), the [original-source reader](native-source.mjs) and the three component checkers accompany this guide. Their relative imports are preserved; run snapshots from a two-level `.runtime/<campaign>` directory. They require this matching local checkout, installed dependencies, frozen source/build artifacts and the provided original artifact plus the previous campaign's retained inventory. A clean checkout requires a fresh build and publish. Do not fetch original protected material to replace missing access.

From `Code`, with the installed Node executable on PATH and `DOTNET_ROOT` set to `.runtime/dotnet` and prepended to PATH, the accepted commands are reproducible as follows. Use fresh output directory/report names; the collectors refuse to replace a cohort.

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test (Get-ChildItem tests/bases-*.test.mjs | ForEach-Object FullName)
node node_modules/typescript/bin/tsc --noEmit
node tools/verify-web.mjs --out=.runtime/bases-filter-inference-2026-12-29/candidate-5/published-web
node .runtime/bases-filter-inference-2026-12-29/check-apps.mjs candidate-5 actual-apps-repro
node .runtime/bases-filter-inference-2026-12-29/check-apps.mjs candidate-5 before-apps-repro --before
node .runtime/bases-filter-inference-2026-12-29/check-native-predicates.mjs native-predicates-repro.json
node .runtime/bases-filter-inference-2026-12-29/check-native-null-values.mjs native-null-values-repro.json
node .runtime/bases-filter-inference-2026-12-29/check-native-inference.mjs native-inference-repro.json
```

The accepted native packaging command was `node tools/package-desktop.mjs --isolated-work --no-installer`. Its isolated work directory is `.runtime/package/run-wGvH9u`. The fresh browser shell is `58c75dc61147a08ac401b9644b4961a5`, with 269 offline files and 94,133,852 bytes. The archived final source ZIP SHA-256 is `7126df430d894caae98715ead03457c997f87fb8a61c72959efbfaae1b49e05f`. Each of five source archives is checked by ZIP CRC, raw member hash and normalized core-catalog hash. The portable ZIP is checked against staged member bytes, and package/browser core fingerprints match the final catalog.

Earlier failed runs remain distinguished from acceptance. Candidate 2 actual cohorts exposed the valid single-list `containsAll` query mismatch. A diagnostic variadic cohort later stopped at a malformed private collector expression. Candidate 3's direct original-method comparison exposed incorrect prefix/suffix and empty-string handling. Candidate 4's actual app run exposed warnings from ordering missing values, which disabled New. These failures led to the final fixes; only candidate 5's complete green cohort establishes the final UI result.

The initial restricted full suite failed 141 of 6,471 tests, including native permission/socket errors. Its raw unsealed log was inadvertently overwritten before the approved host rerun; only the explicitly labelled tool-returned counts/excerpts summary remains, not a reconstruction of the raw log. The separate host runs passed. An initial nonisolated package process was stopped before the installer, its log retained, and an audit of 114 existing receipts found no enumerated references to those rewritten default paths. Accepted packages use isolated work directories. Earlier failed naïve extracts and a synthetic inference-adapter setup error are likewise excluded from passing reference claims.

The immutable local receipt is `.runtime/evidence/bases-filter-inference-2026-12-29/receipt.json`. It records the guide and all 24 images, accepted reports/logs, retained failures, published assets, five source archives, portable member verification and ten preserved prior receipts. The independent closeout record rehashes the receipt and outputs, checks durable guide links, verifies current source and confirms unchanged HEAD, empty index and preservation of the original dirty worktree entries. No commit, staging, push, deployment, original-app launch or Dolt remote synchronization is part of this acceptance.
