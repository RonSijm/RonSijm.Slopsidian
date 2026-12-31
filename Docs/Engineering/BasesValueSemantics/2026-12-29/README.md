# Bases value semantics

Local acceptance for `Slopsidian-dej.22.4`, 2026-12-29. The authoritative tracker is `D:\Source\RonSijm\Beads\Slopsidian`. Parent `Slopsidian-dej.22` remains in progress for the complete original parser, evaluator, type/context and application contract. This iteration follows [inferred note defaults](../../BasesFilterInference/2026-12-29/README.md); its earlier sealed evidence is unchanged.

Bases now uses the retained original value rules consistently in saved filters, conditionals, list filtering/containment, automatic groups, summaries and eligible inferred expressions. Empty lists and maps are false-like. Boolean operators return booleans and short circuit; `if` and receiver-style `value.if(...)` choose lazily. `!null` and methods on an ordinary missing value propagate null. Unsupported operations on a non-null receiver remain explicit errors.

| Rule | Behavior |
| --- | --- |
| Filter `==`/`!=` | Coerces the native scalar family, recursively compares lists and unwraps a singleton list against a scalar. Null does not become false or zero. |
| Strict comparison | Compares lists/maps structurally, keeps exact map keys and strict nested scalar types, date precision and link alias/source provenance. |
| Dates and links | Loose dates can match a date-only calendar day or supported date text. Links resolve against the captured query catalog; ambiguous resolver results do not choose an arbitrary file. Two actual links that resolve to different files remain unequal even when their raw link text matches. |
| Ordering | Uses original numeric/value-string and directional date/text conversion, with missing/null results propagated. |
| Value strings and unique | Explicit value strings retain null, lists, maps, file paths and wiki link aliases separately from shorter cell labels. Unique uses native strict comparison and string buckets, including integer-key bucket order. A safe dictionary retains prototype-shaped user strings instead of dropping them. |
| Property access/type tests | Note/map keys prefer an exact match, then the first case-insensitive match. Built-in value fields/lengths support case-insensitive lookup. Type tests recognize case-insensitive names and `Any`/link-as-`String` inheritance. |
| Automatic grouping | Uses the first native loose match and keeps each group contiguous, including when a collator treats distinct labels as equal. Ordinary scalar candidates are indexed to preserve bounded large-query behavior. |
| Manual group editing | Still offers every exact typed input before automatic coalescing. Existing explicit typed `groupOrder` behavior and its source-preserving review remain unchanged. |
| Recognized summaries | An incompatible, empty or all-null built-in summary returns **No value** without disabling an otherwise valid query. Custom definitions still run on empty inputs. Unknown/unsafe definitions and failed cells keep explicit diagnostics. |

This corrects earlier bounded assumptions about automatic scalar groups, `Unchecked`, alias-sensitive `Unique`, explicit link/list/map strings, null negation/methods, and built-in summaries on empty inputs. Old acceptance records remain historical evidence rather than claims about these newly corrected rules. Manual typed ordering is a separate preserved contract, not proof of complete original `groupOrder` parity.

Compared-link targets used to compute an inferred boolean now become saved input dependencies, even when the final value is no longer a link. The existing physical version/content, model, vault/root/adapter, editor and property-type witnesses still apply. Exact note review, rich/null/signed-zero preservation, create-only behavior, no automatic retry and acknowledgement retention remain. Unrelated dirty notes retain their actual view/editor/session/document tuple and saved bytes.

Ordinary metadata maps with internal-looking `kind` keys remain data. Metadata provenance marking is iterative and charged to the query budget; it does not impose the comparison-depth limit on a direct rich-property copy. A retained counterexample showed an intermediate candidate silently turning a valid 40-level context value into null. The final implementation retains that value within the existing separate YAML/inference limits. Comparison/value-string recursion remains bounded to 32 levels and 65,536 visits, with work charged to the query budget. The existing complete-note/YAML limits still govern copying and review.

## Runtime evidence

All captures show actual **local Slopsidian runs with synthetic fixtures**, not deployment or original Obsidian UI. Native captures use an unsigned Windows Release package and default dark theme. Current browser captures use a fresh standalone WASM build, genuine OPFS and default light theme; both before hosts use default dark. Windows stay hidden and unfocused throughout. Images are 1280×900. Long draft forms scroll normally; the exact-review captures show all principal inferred values together. The retained images were inspected directly for readable content and clipping.

| Evidence | Result |
| --- | --- |
| Final core source | `ac8f2de947bbb8300dc435f3abf28c20c93e0e49f0c4e1539f709d302fac6013`, 1,297 inputs and 12 changed inputs from the accepted before build |
| Main suite | 6508 passed, zero failures/cancellations/skips/todos |
| Separate GitHub-vault suite | 49 passed; 6557 total across the two suites |
| Focused Bases suite | 767 passed, overlapping the default suite |
| Original value comparison | 2,303 matched cases; the same expanded checker against the verified before archive records 1,245 mismatches |
| Original summary selection/cache | 18 matched cases; the intermediate candidate's retained red report records 15 mismatches |
| Original link identity | 3 matched cases: different resolved files, the same resolved file, and both unresolved; the intermediate candidate's retained red report exposes its incorrect scalar fallback |
| Deep context copy | The exact 40-level synthetic value is retained by both the frozen before source and final source; comparison limits remain independently enforced |
| Actual app workflows | 11 checks per host, 22 total; 2 exact created notes, 18 expected files and 15 visible files per host |
| Before app workflows | 3 checks per host, 6 total; 4 before states per host, including exact incorrect content reviewed and cancelled |
| Foreground/teardown | Show=0 and focus=0; no unexpected exceptions, console errors, dialogs or error records including final teardown; normal unforced shutdown |
| Final source archive | SHA-256 `b27d826e4b8149703a3aa5dfa0c8808ebb7e670528194ee8c3772f0f967710a7`; all 5 source ZIPs checked by CRC/raw/normalized member hashes |
| Final portable ZIP | SHA-256 `b6a251c6f19e721b8d20a515caf9a7df4a5b219ded3c78558d890792575fb580`; every member checked by CRC against staged bytes |
| Browser shell | `1896fc876d89ded9a8d0056676ef1554`; matching final core catalog and standalone serving/compression verification |

The retained publish log still reports the existing `NU1903` advisory for `Microsoft.Extensions.Validation` 10.0.13 and the missing optional `wasm-tools` optimization workload. These builds are not warning-free; this iteration does not change dependencies or installed workloads.

The collector uses trusted CDP pointer/keyboard input on real controls and reads actual rendered rows, cells, group headers and summary values. It does not substitute a separate query evaluation for the rendered result. The initial picker result, fixture setup, physical external-change barrier and acknowledgement-retirement hook are explicitly controlled. Real grouped-leaf linked navigation supplies the saved context. Physical target bytes change while the actual destination-existence preflight is held, and the original bytes are restored afterward. An actual context-editor draft blocks creation and is restored using real Undo. The unrelated dirty peer stays untouched until its own real Undo at the end.

### Before and current views

![Before: empty containers match, native dark](images/before-native-empty-containers-match.png)

The retained before build includes four rows, including empty containers. [Browser before, dark](images/before-browser-empty-containers-match.png).

![Current: only nonempty containers match, browser light](images/browser-empty-containers-excluded.png)

Only the two nonempty values satisfy the same saved filter. [Native dark](images/native-empty-containers-excluded.png).

![Native value comparisons, native dark](images/native-native-value-comparisons.png)

Real metadata maps, scalar containment, same-day dates and resolved links produce true cells. [Browser light](images/browser-native-value-comparisons.png). Explicit value strings and native unique order: [native dark](images/native-native-value-strings.png), [browser light](images/browser-native-value-strings.png).

![Before: separate groups and summary errors, native dark](images/before-native-distinct-scalar-groups.png)

The before build separates all five values and exposes its actual incompatible-summary errors. [Browser before, dark](images/before-browser-distinct-scalar-groups.png).

![Current: native loose groups and compatible summary, browser light](images/browser-native-loose-groups.png)

Compatible false/zero/text values share a three-row group. Incompatible group summaries show No value; the complete column reports three unchecked values. [Native dark](images/native-native-loose-groups.png). Folding that group: [native dark](images/native-coalesced-group-folded.png), [browser light](images/browser-coalesced-group-folded.png).

![Manual editor retains exact typed candidates, browser light](images/browser-manual-typed-candidates-retained.png)

Automatic coalescing does not erase the manual editor's five typed candidates. This inspection is cancelled without a base save. [Native dark](images/native-manual-typed-candidates-retained.png).

![Before: exact incorrect defaults, native dark](images/before-native-wrong-exact-review.png)

The same saved context previously produced `full`, `false` and `false`. Its exact review was cancelled; no before file was created. [Browser before, dark](images/before-browser-wrong-exact-review.png). Initial before drafts: [native dark](images/before-native-wrong-inferred-values.png), [browser dark](images/before-browser-wrong-inferred-values.png).

![Current: exact native defaults, browser light](images/browser-native-defaults-exact-review.png)

The current review offers `empty`, `true` and `true`, retaining rich data, null and signed zero. [Native dark](images/native-native-defaults-exact-review.png). Actual acknowledgement: [native dark](images/native-native-defaults-created.png), [browser light](images/browser-native-defaults-created.png). The created note matches the real query: [native dark](images/native-created-note-matches-query.png), [browser light](images/browser-created-note-matches-query.png).

![Changed compared target refused, native dark](images/native-changed-compared-link-refused.png)

A physically changed compared-link input retires the reviewed create offer without output or retry. [Browser light](images/browser-changed-compared-link-refused.png). Unsaved context refusal: [native dark](images/native-dirty-context-refused.png), [browser light](images/browser-dirty-context-refused.png).

![Acknowledged output retained, browser light](images/browser-acknowledged-output-retained.png)

Closing the modal at the actual acknowledgement keeps the exact confirmed file and a completed receipt. [Native dark](images/native-acknowledged-output-retained.png).

## Reference provenance and remaining scope

The provided local artifact is `.runtime/obsidian-1.12.7/app/resources/obsidian.asar`, retained version **1.12.7**, SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. Its `app.js` member SHA-256 is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. No original desktop app was launched or new original build fetched; this is not a latest-release claim.

[Value comparisons](native-values-report.json) execute unmodified original selected value classes, registered operation bodies and comparison/not/if expression bodies. Synthetic expression leaves, standard inheritance/primitive helpers and an explicitly finite in-memory link resolver replace surrounding host integration. Composed filter/group driver cases use those original truth/equality bodies with labelled synthetic iteration. The [summary report](native-summary-report.json) executes the original constructor map, type-chain helper and summary selection/cache methods. Its absent/incompatible cases never evaluate a formula; the explicit custom-override case uses a labelled constant-expression/frame adapter. The [link identity report](link-identity-report.json) checks unmodified original link/shared-equality bodies with a finite source-sensitive resolver and the equivalent actual comparison callback. The separate [deep-context report](context-depth-report.json) verifies exact decoded copied values against the frozen before source.

These are component comparisons, not the original parser, complete registry/right-hand evaluator, app, storage or UI. Extraction revalidates the ASAR/member hashes, retains exact selected bodies privately and records UTF-16 code-unit offsets and hashes. Canonical filenames encode symbol characters to avoid Windows case collisions. No original application body is copied into these durable docs. The retained REA partial syntax evidence `ev_3d2d466fe787a072c4896a0fd433abc79e3525498d49e093cf2e6406fcb1873a` is not exhaustive semantic evidence. The code graph index is unavailable for this exact checkout because its registered server refuses this root; focused current-source inspection was used without changing that policy.

Parent work remains for complete native parsing/function registration, wider metadata type normalization, tag/URL/duration/regex/image value families, additional file/context/formula behavior, remaining group value/presentation/manual-order parity and full original-application comparison. Unknown/unsafe saved summary definitions keep explicit diagnostics; ambiguous link resolution, exact-number limits, prototype guards and safe unique dictionaries remain intentional safeguards. The captured catalog is the basis for link comparisons, not a proof of every unobserved physical path or native resolver behavior.

Source/type/editor/configuration ownership and observable saved version/content witnesses do not establish atomicity, crash durability or physical OPFS identity. Same-path replacement with matching exposed identity/metadata/content can remain indistinguishable. Distribution/signing, other platforms/devices and separate browser reliability/performance work remain open. No signing/security policy was changed.

## Reproduction and retained attempts

The [exact executed collector](check-apps.mjs), [fixture](fixture.mjs), [original-source reader](native-source.mjs), [value checker](check-native-values.mjs), [summary checker](check-native-summary-absence.mjs), [link identity checker](check-link-resolution-identity.mjs), [deep-context checker](check-context-depth.mjs), [before-source loader](frozen-source.mjs) and [machine-readable evidence](evidence.json) accompany this guide. Snapshots preserve their relative imports and run from a two-level `.runtime/<campaign>` directory. They require the matching source/dependencies, frozen local builds/source archives, provided ASAR and the earlier retained inventory. A clean checkout needs a fresh build/publish. Do not fetch an original artifact to replace missing access.

From `Code`, with the installed Node executable on PATH and `DOTNET_ROOT` set to `.runtime/dotnet` and prepended to PATH:

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test --test-concurrency=1 (Get-ChildItem tests/bases*.test.mjs | ForEach-Object FullName)
node node_modules/typescript/bin/tsc --noEmit
node tools/package-desktop.mjs --isolated-work --no-installer
node tools/publish-web.mjs --out=.runtime/bases-value-semantics-repro/published-web
node tools/verify-web.mjs --out=.runtime/bases-value-semantics-repro/published-web
# The following app collectors use the retained frozen final and before builds.
node .runtime/bases-value-semantics-2026-12-29/check-apps.mjs candidate-5 actual-apps-repro
node .runtime/bases-value-semantics-2026-12-29/check-apps.mjs candidate-5 before-apps-repro --before
node .runtime/bases-value-semantics-2026-12-29/check-native-values.mjs native-values-repro.json
node .runtime/bases-value-semantics-2026-12-29/check-native-values.mjs native-values-before-repro.json --before
node .runtime/bases-value-semantics-2026-12-29/check-native-summary-absence.mjs native-summary-repro.json
node .runtime/bases-value-semantics-2026-12-29/check-link-resolution-identity.mjs link-identity-repro.json
node .runtime/bases-value-semantics-2026-12-29/check-context-depth.mjs context-depth-repro.json
```

Use fresh cohort/report/output names; collectors refuse to replace a run. Native packaging uses isolated work and no installer. Current and before build paths and expected source identities are recorded by the collector and evidence.

Retained failures stay separate from acceptance. The initial reference checker had 186 genuine mismatches plus one invalid object-literal driver fixture; the corrected expanded before run establishes the 1,245 comparable mismatches. Candidate 2's complete 6,506-test main suite passed, but actual baseline inspection and the new summary component check exposed the remaining summary difference. Candidate 3 passed 22 UI checks, but the separate deep-context comparison found its silent null regression. Its superseded full test run was deliberately stopped by its freshly identified owned process tree; the complete partial log and cancellation record remain, and that run is not claimed as passing. The original C3 feature bundle and exact counterexample are retained separately. The first before-app collector stopped because it incorrectly required an error-free baseline query despite the actual legacy summary errors; later baseline collection records those errors explicitly without weakening current-build gates. Intermediate typecheck/expected-result failures and all red reports/logs remain retained. Only the final frozen candidate establishes current acceptance.

Candidate 4 passed its complete 6,508-test main suite and 22 actual-app checks, but a further original-code comparison showed two links resolving to different files were incorrectly compared again as raw strings. Candidate 5 fixes that fallback and adds three assertions to the existing link regression test. The candidate 4 feature bundle, checker, provenance and red report remain separate from final acceptance.

The immutable local receipt is `.runtime/evidence/bases-value-semantics-2026-12-29/receipt.json`. It records the guide and inspected images, accepted reports/logs, retained failures, published assets, source archives, portable member verification and eleven preserved prior receipts. Independent closeout rehashes the outputs, validates guide links, verifies current source and confirms unchanged HEAD, empty index and all original dirty entries retained. No staging, commit, push, deployment, original-app launch or Dolt remote sync is part of this acceptance.
