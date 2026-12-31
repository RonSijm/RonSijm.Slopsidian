# Bases reference renaming — runtime verified, final receipt pending

This guide describes the implemented source-reference extension for `Slopsidian-dej.19`. It is an ignored preparation draft. Final integrated C8 source is `cc8359ea6af12d070b7d9aa9d402ca1bd95fcec8fb5d82950c739b684716f426` / 1,383 inputs. The hidden native and genuine-OPFS workflows now pass 11 groups each, including exact raw bytes, dirty history and external/large queries. Root-owned full-suite gates, durable publication and fresh tracker disposition remain pending; this is not a completion receipt or a claim that the broader Bases roadmap is finished.

## Operations a user can perform

- In a clean, saved standalone base, open **Properties → formula editor → Property options → Rename formula and references…**. Enter the new name, choose **Review changes**, inspect the changes and exact resulting YAML, then choose **Rename and update references**. Enter reviews and then applies; Cancel/Escape discard the name draft. The advanced formula-management modal exposes the same preserve-reference rename. Formula removal still requires references to be absent.
- With file link updates enabled, an existing file/folder rename or move also prepares affected saved `.base` sources and supported saved Markdown `base` fences. Turning updates off, or declining the existing link-update review, retains the explicitly chosen move-only behavior.
- A vault-wide note-property rename updates proved Bases property uses with the affected frontmatter. This includes direct/bare/computed metadata names, `File.hasProperty(...)`, and property access through proved File-valued formula aliases, `if` branches and `Link.asFile()`.

The saved-note `.base` preview remains a preview: use **Open base** to edit configuration. Supported inline fences remain Source-backed configuration; this delivery does not add a separate hidden configuration editor for them.

## Supplied original versus extension

The exact supplied **Obsidian 1.12.7** name callback rekeys a formula definition and its active-view order. It leaves dependent expression strings unchanged. Its note-property case delegates to original FileManager frontmatter/type migration. Automatically preserving expression source here is therefore an **explicit Slopsidian extension**, labelled in its review UI.

[Original bodies and offsets](../parallel-config-references-2026-12-30a/bases-references/.runtime/bases-references-2026-12-30/native-reference-rewrites.json) and the [independent four-case replay](../parallel-config-references-2026-12-30a/bases-references/.runtime/bases-references-2026-12-30/native-rewrite-replay.json) bind that distinction. Replay SHA-256: `bca0e9617172fb532f4292032ba87502a8fa725d2d5ccf170c4eee102e9feb4a`. Supplied ASAR SHA-256: `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`.

This is not a full original-app, latest-version or pixel-parity claim. The newer retained 1.15.1 UI statements in [BASES.md](../../Docs/Features/BASES.md) describe a separate comparison scope.

## Preserved source and explicit refusals

Parser-owned expression ranges map back to exact YAML scalar/key spans. Supported consumers include formula definitions and dependencies, global/view filters, custom summary expressions and Table/List/Cards property identifiers. File references include proved literal/finite formula-derived file/link/image destinations, supported file-field comparisons and folder predicates. Direct computed formula/property keys use ordinary Bases list/map/if expressions, evaluated once with lazy-variable scope retained; no JavaScript escape is introduced.

Only the affected spans change. BOM flags/raw BOM bytes, CRLFs, comments, opaque numeric spelling and unrelated YAML are retained. The existing top-level closed-fence extractor and a second source proof retain Markdown and fence indentation; other-language/nested/code-indented/unclosed fences keep their existing unsupported-preview boundary.

Unknown affected owners, computed method names without a proof, conflicting destinations, mixed ignored/migrated property targets, affected shared aliases/anchors/tags, unsupported views and layouts without exact source mapping refuse before storage. Ordinary metadata objects and method names are not guessed to be File metadata. Explicit ignored-note lookups retain unmigrated property names; contextual or computed destinations whose eligibility is ambiguous refuse. Arbitrary plugin settings and arbitrary string predicates are not advertised as universally refactorable.

Planning remains bounded: complete catalog up to 10,000 files, 256 observed Bases/containing-note sources, 256 moved files/aggregate edits, 8 MiB aggregate source, 128 inline fences/note, plus the existing expression and traversal budgets. A refusal requires explicit Source review or a narrower operation; it does not silently rewrite an import.

## Drafts, ownership and storage

File/folder rename uses the existing mutation path while preserving unrelated dirty views. Affected source/reference drafts still refuse. Root/provider/configuration/source-epoch, ignore policy, exact file identities and saved versions are checked; existing collision/transaction guards remain. Prepared Bases edits compose into the same existing file edit/move batch as Markdown links/frontmatter, rather than a second writer. Existing type-configuration handling remains separate and versioned.

The formula review uses the existing serialized authoring/acknowledgement owner. Submitted valid saves can finish through review closure; replacement/stale owners cannot adopt a later arbitrary source. Lost acknowledgements and storage failures do not trigger automatic replay. The regression fixtures use real CodeMirror State/history/Undo and check unrelated editor/session/document/selection/history identity.

## Measured planning improvement and proof anchors

The actual 5,000-row native fixture exposed quadratic generic Markdown link planning. Zero-reference helpers now return without reading the catalog. Dense file/folder planning explicitly prepares one immutable resolver context per operation, with constant-time per-note binding checks and linear validation only at plan boundaries. There is no global cache over mutable catalogs, timeout relaxation or extra writer; composer expansion is deferred.

The same counted-getter proof observes 5,000 zero-reference calls completing with **zero** catalog reads. For 200 linked notes and 1,201 catalog files, reads fall from **720,800 to 3,603**, with all output source strings exact. These are deterministic work counts, not a claimed wall-clock speedup.

| Proof | Exact anchor |
| --- | --- |
| [Scaling three-file delta](bases-scaling-revision-1/delta-manifest.json) | SHA-256 `2deed8a5a899c6abd3a2b759101ce61edd56831a4c769785d26469449435f043`; includes raw and normalized C3 baselines/finals |
| [Before/after work counts](bases-scaling-revision-1/work-proof.json) | SHA-256 `e9a8abd2f5a9399ad4d833ccdeb3852806a8331107af4990beac078556a12649` |
| [Property-reference three-file delta](bases-property-reference-revision-1/delta-manifest.json) | SHA-256 `78d83b2625adb364a66e8f4a794f7f871dd418a5f357495bbe69bab705614c1f` |
| [Eight failing before cases](bases-property-reference-revision-1/red-before.log) | SHA-256 `9809622008036d34e1c1371b215b90517f4a59282345ec9dc24c1c87a4cd3bdb`; includes silent changed-query and actual aggregate/no-refusal regressions |
| [Final focused cases](bases-property-reference-revision-1/focused-1.log) | 12,791/12,791 pass, zero failures/skips/cancellations; SHA-256 `a8d19cd0c4b74d2f9619e92b36e3d10173331bd7603967a41dcb56cdc0e22891` |
| [TypeScript](bases-property-reference-revision-1/typecheck-1.log) | Exit 0; empty-log SHA-256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

The table retains each earlier source/declared-port campaign under its original source. The subsequent aggregate-writer gap is fixed in the existing native/browser writer: `.base` joins `.md` and `.canvas` in the same versioned aggregate preflight and receipt path. The [four-file transport delta](../bases-writer-working-1/.runtime/writer-delta/delta-manifest.json), SHA-256 `148531e722d1b81f3eb08271454a5d183cc9cecb591b23aa90a656a539cadf53`, retains 9 meaningful failing-before cases, 15 final focused passes and 12,764 overlapping broader passes. Browser transport unit tests use declared handles; genuine OPFS is checked separately below.

Current C8 application results are [native7](bases-native-7/report.json), SHA-256 `d7ac41404b68325abae666c453825b670df97f06eb194541d6445ad1963895db`, and [genuine OPFS1](bases-opfs-1/report.json), SHA-256 `51fd9c4eadfae579be492137e25c4e4894fad190b16d52f1dbaec8677d6c0e9c`: **11 groups per host**. Both prove actual pointer/key formula review/duplicate refusal/Cancel/Enter; composed property/file/folder events; affected dirty-source refusal; exact unrelated CodeMirror/session/document/selection/history preservation and real final Undo; external dependency updates in standalone and the owned saved-note preview; and the 5,000-row worker query/pagination.

Each run independently checks all **5,012 expected fixture files** against exact raw bytes/SHA, including BOM/CRLF/comments and 5,000 rows. Native checks physical bytes again after normal close; OPFS reads actual raw browser handles before close (its Node folder is only a seed mirror). The sole additional file is the owned workspace-layout JSON, for **5,013 actual files** each. Both hosts have one wholly hidden window, show/focus counters zero, normal unforced exit 0 within the existing ten-second gate, and zero console errors, exceptions, dialogs and audited error-log records through final teardown. Native shutdown is 475.44 ms; OPFS acknowledged quit is 614.33 ms.

The [current collector](bases-validation-v2.mjs), SHA-256 `8c5b03183c9a1345c99018ac26f7b71ad840fe14f75980b65ef7284b6f0bc79a`, scopes saved-note reads to the actual owning leaf. Both runs record four document-global rows but exactly two owned preview rows and two attached inactive Inline rows, all with Target 19. This directly explains the older collector’s global-count timeout; it is not evidence of failed app refresh. The [driver revision](bases-driver-revision-2.json) preserves old SHA `266458003288fc8299b39c79167f0082958256dd1328bc23501a7c38f1d4c921`, exact assertions and time bounds.

All earlier failures remain retained: native1 restricted GPU startup, native2 driver BOM-protocol mismatch, native3/4 quadratic planning, native5 aggregate `.base` transport refusal, and native6 overbroad global-selector timeout. None is relabelled as a passed host. The 20 unedited current dark/light captures, including 760-pixel desktop review controls, were inspected; [image review](bases-c8-image-review.json) records captions, exact report pointers and readability limits. The dirty-source screenshot depicts the retained draft, while the error/refusal itself is proved by the operation record; no visible error banner is claimed.

## Broader scope still requiring separate acceptance

The unchanged parent contract is in [selected-contracts.json](selected-contracts.json). This iteration does not close wider reference renderers/Kanban, remote/arbitrary covers and virtualization, full completion/value widgets, broader nested/static/other-document embed authoring and self-row editing, public/private plugin APIs, larger-scale/unbounded behavior, newer-original rules, general theme/menu/UI equivalence, or release/platform/durability acceptance. Prior bounded inference/export/value-family deliveries retain their own receipts; this list must not be used to reopen those completed children or declare their entire broader domains finished. The [Value-family guide](../../Docs/Engineering/BasesValueFamilies/2026-12-30/README.md) retains exact finite-number/integer/regex/resource guards and supplied-version limits.

Final disposition still requires Root-owned fresh Beads status, final C8 default/GitHub gate records and durable reviewed-capture publication. The two hidden native/genuine-OPFS runtime cohorts and their byte/ownership/query/normal-shutdown/error checks are now passed as detailed above. Prior bounded deliveries retain their own receipts; no historical source epoch is relabelled.
