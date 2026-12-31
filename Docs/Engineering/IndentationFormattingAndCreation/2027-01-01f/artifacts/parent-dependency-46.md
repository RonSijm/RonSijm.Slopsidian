# Bases scalar inference

Bounded local delivery for Slopsidian-dej.22.5 under the unchanged Slopsidian-dej.22 parent, 2026-12-30. Its authoritative tracker is D:/Source/RonSijm/Beads/Slopsidian. The broader item remains in progress; this iteration adds native Duration serialization and corrects target classification while preserving the delivered creation review and writer.

Duration-valued defaults now become the original readable text, including values nested in lists and produced by formulas or collection operations. For example, duration("1d") supplies "a day" and a nested duration("2d") supplies "2 days". An incompatible numeric widget keeps this exact text in the preserved source review instead of coercing or discarding it. Ordinary metadata maps with internal-looking duration tags remain data.

Computed literal targets use the native note/file/formula namespace rules and retain exact numeric or Boolean property names. An access into an ordinary note value, such as other["key"], no longer invents the flattened other.key default. Dotted legacy note names remain supported. These are classifier rules: actual object-index evaluation retains its original string-key requirement, and query diagnostics still apply.

The full filename and exact note text are reviewed before any write. Native readable Duration text can still fail the original filter after creation, so the existing message that filters/search/limits can hide the new file remains accurate. Saved template properties retain precedence; their body stays excluded and placeholders remain literal. Existing OR/conflict/case/presence safeguards and the reversed-equality extension are preserved explicitly.

| Evidence | Result |
| --- | --- |
| Isolated C2 baseline | c478732b34dd9999c263936a027524f171ae6ca473fbe823f18b2682ab6b7512, 1,330 inputs |
| Isolated implementation | c465baecf5bd9619d560e61d73f5c102a57a40df9f14675e27e0d4df9221eae8, 1,330 inputs; three changed core paths |
| Integrated final C4 | 66ef07d2f247ce0b549b05b247ba7613cb279da0c686f79ad6fad5de83a91f92, 1,335 inputs; all three integrated Bases hashes identical |
| Integrated checks | TypeScript, Debug, 7,286 default +50 separate GitHub tests passed; 1,462 focused integration tests overlap, zero failures/cancellations/skips/todos |
| Same final tests on immutable C2 | 68 total, 62 pass/six meaningful failures; final integrated tests pass |
| Pinned original component comparison | 69 matched results plus five explicit safeguards/extensions; 48 previous differences corrected; zero unexpected differences/driver errors in this corpus |
| Actual local hidden hosts | Six checks per host, 12 total; unsigned native Release and fresh standalone WASM/genuine OPFS |
| Exact created files | Two per host, Unicode/CRLF/null/Boolean/nested signed zero verified through actual provider and raw physical bytes |
| Preservation | Original eight files stay byte-exact; seven visible/ten total final files per host; no base/template/peer writes |
| Owned lifecycle | Actual dirty peer view/editor/session/CodeMirror document and nonempty selection, navigation history and Undo/Redo depths retained; real Undo works; acknowledged file retained after owner closes |
| Background/teardown | All four accepted before/after sessions exit normally; zero exceptions, console errors, dialogs, window show or focus events |
| Portable package | ZIP SHA-256 dbcda5f102fc43cb4c27b67710f8057333cc5b0032b601131e134748167f577a; source unchanged during build |
| Frozen source archive | Integrated C4 SHA-25624b75e04f17b72ce19d358265c76dd324695d36f346f3a423246c242f0c435bb,1,335 core members; isolated three-path implementation archive cc32e415d7cf7a99bec2d5992e7ecb7980507b0a70869155dd053a71d48d1e64 also retained |

All after images below show integrated C4; the two before views show immutable C2. All images are unedited actual local Slopsidian runs with clearly synthetic, non-sensitive fixtures. Native is default dark; standalone WASM/OPFS is default light, 1280×900. They were inspected for readable controls and unintended clipping. Long draft/refusal states use the normal modal scroll area. These are not original Obsidian UI, deployment, mobile or other-platform evidence.

![Saved synthetic base and New action, browser light](images/browser-overview.png)

![Before: C2 missing Duration values, native dark](images/before-native-review.png)

The same missing scalar/nested values appear in the [browser before capture](images/before-browser-review.png). Cancellation writes nothing.

![After: editable readable Duration text, native dark](images/native-duration-fields.png)

![Exact filename and full text before Create, browser light](images/browser-exact-preview.png)

![Acknowledged exact creation, native dark](images/native-created-note.png)

[Manual override/removal review, browser light](images/browser-manual-removal.png) shows an explicit edit and removed nested value; Cancel leaves that offered path absent. [Existing destination refusal, native dark](images/native-existing-refused.png) occurs during Review before Create is offered. [Template precedence, browser light](images/browser-template-precedence.png) retains template text/placeholders and excludes its body. [Acknowledged owner retirement, native dark](images/native-retained-ack.png) keeps the confirmed file and completed receipt after closing the dialog at the real acknowledgement callback.

## Reproduction

From the repository root, run node --test --test-concurrency=1 tests/bases-duration.test.mjs tests/bases-inferred-defaults.test.mjs for the 68 focused portable tests, or use the checked-in default test list filtered to tests/bases- for the full 852-test Bases cohort. TypeScript validation is node node_modules/typescript/bin/tsc --noEmit.

The self-contained original component runner uses the pinned local Obsidian1.12.7 artifact and existing installed dependencies, without fetching or publishing the original implementation. Run node Docs/Engineering/BasesInference/2026-12-30/reproduce-native.mjs fresh-label. Each label needs a fresh output directory under .runtime. Set SLOPSIDIAN_ORIGINAL_ASAR to an authorized local obsidian.asar path if it is not at the established .runtime location. The runner verifies the artifact/app hashes and every retained source byte offset/hash, executes bounded original compiled grammar/AST/value/inference bodies through declared adapters, and writes the comparison report under .runtime/bases-scalar-native-fresh-label. No original app bootstrap, OS UI or media playback occurs.

For manual reproduction, create an existing Rows folder and a saved .base with newItemFolder: Rows and a table view. Use the filter file.inFolder("Rows") && span == duration("1d") && elapsed == duration("1d").hours && nested == [duration("2d"), null, -0, false]. A matching seed note has span: "1d", elapsed: 24 and nested: ["2d", null, -0, false]. Open New, edit/remove values, choose Rows/Chosen λ, and inspect Review note before Create or Cancel. Try an existing destination, and then a saved template containing literal placeholders and a body to inspect precedence/body exclusion.

The [executed app collector](evidence/executed-app-collector.mjs) records the exact trusted CDP pointer/keyboard operations and controlled setup/lifecycle barriers used here. It uses the checked-in hidden performance hosts. To recapture, put a copy in a fresh .runtime campaign directory, supply before-hosts.json/candidate-hosts.json with staged native/WebAssembly paths and the exact core fingerprint, and run it with fresh output labels. Normal host shutdown and error-log audits are required; do not turn a failed or forced run into acceptance.

## Scope and retained failures

[Summary and limitations](evidence/summary.json), [actual-host report](evidence/actual-apps.json), [before-host report](evidence/before-apps.json), [original comparison](evidence/native-comparison.json), [reference offsets/hashes/adapters](evidence/native-reference.json), [three-path delta](evidence/delta-manifest.json), [image review](evidence/image-review.json), [focused test log](evidence/bases-tests.log) and [native manifest](evidence/native-release-manifest.json) retain the evidence. Exact-worktree graph indexing was unavailable because that worktree is outside the configured allowed root; [recorded discovery/coverage results](evidence/graph-inspection.json) explain the focused source fallback. No other checkout index or configuration change was used.

The native comparison is a selected component corpus with finite metadata/type/catalog/identifier frames; it is not full original frontmatter auto-detection, context, UI or storage acceptance. The complete native parser/function/type/context/metadata inference and arbitrary configuration/templates remain open, along with mobile/localization and wider original application behavior. The historical C2 baseline had unrelated deletion/menu-inventory gaps. Integrated C4 passes the full7,286default+50 separate GitHub tests, while the broader original feature contracts remain open.

Earlier failed collector/test attempts remain in the isolated runtime campaign and are listed in summary.json: sandbox localhost access, physical BOM checking through File.text, a new rename-test payload missing its required removedProperties field, and a collector expecting existing-file refusal later than the product's actual Review guard. The complete accepted cohorts use corrected collectors and unchanged frozen product source. Build logs retain unchanged CA1416 trash diagnostics, the existing NU1903 Microsoft.Extensions.Validation10.0.13 advisory warning, and the installed standalone WASM fallback without wasm-tools. No dependency, policy or SDK update was performed. The first portable reproduction adapter missed its registration inventory and was corrected before the accepted integrated comparison; its failed log is preserved.

The [complete bounded acceptance audit](evidence/acceptance-audit.json), [same-final-tests baseline failure proof](evidence/final-tests-on-c2.json), [complete saved-byte documents](evidence/saved-byte-documents.json), [integrated stage commands](evidence/integrated-checks-commands.json) and [integrated build commands](evidence/integrated-builds-commands.json) connect every child requirement to its evidence. The 1,462 focused integration tests and 852 isolated Bases tests overlap the default suite and are not added to the 7,336 distinct default/GitHub total. Tracker closure remains the parent agent's final reviewed action.
