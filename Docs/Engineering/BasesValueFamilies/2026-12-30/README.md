# Bases value families and dependency semantics

This delivery implements the missing File, Image, HTML, icon and regular-expression families, native-shaped link lookup and context/formula namespaces for Slopsidian-dej.19. It also carries typed rich/link values through Table, List, Cards, custom summaries and saved-note embeds. The parent stays open for dynamic expression/source reference rewriting; rebuilding a query after metadata changes does not rewrite expression source.

The comparison target is the locally supplied **Obsidian 1.12.7** artifact. Original selected implementations were executed through explicit parser, clock, metadata and component ports. This is a versioned component comparison, not a full original application run, a latest-version UI audit or deployment evidence.

## Results

- The 766-expression identical-before/current corpus improves from 232 matching outcomes, 531 unexplained differences and three declared guards in the immutable main C5 baseline, to **763 matching outcomes, three declared guards and no unexplained differences**. Successful outcomes compare type, exact text and truthiness. Errors compare error-versus-value classification; native localized messages are retained, not claimed text-identical to current English errors.
- The exact original metadata lookup methods match **1,332 ordered lookup cases** across six catalogs, 38 path spellings and six origins. Raw image/linksTo lookup is deliberately distinguished from the first-`#` normalization used by file/asFile/image(Link).
- The original entry/frame/namespace corpus has **38 expressions**, with six additional context/dependency/query regressions. All 80 native core function registrations have a corresponding declared current signature; the roster is a coverage inventory, not proof for every possible argument.
- **12,438 Bases tests pass**. This includes 9,388 regex-oracle cases, portable original vectors and existing Bases tests; these counts overlap the native corpora and must not be added as independent totals.
- Seven new regression tests reproduce six failures against the immutable private C5 review source, preserve the existing true-owner refusal, and pass in private C6. They cover scalar Link/URL custom summaries, exact aliases/empty labels, folded/inactive/held image reads, true owner loss and body/summary safe HTML pointer/Enter navigation. The actual standalone summary consumer also verifies that labels appear once.
- Final hidden native and genuine OPFS runtime results, byte inventories, window/error/normal-close audits and exact sources are in `runtime.json` and `verification.json`. The screenshots below are synthetic local captures from those hosts. They show working UI; they do not prove integration or deployment.

## Principal states

![Synthetic local hidden native baseline: retained source with missing-function errors](images/before-native-table.png)

![Synthetic local hidden native current: Table values and rich summaries](images/after-native-table.png)

![Synthetic local hidden native current: Cards expose the complete rich values](images/after-native-cards.png)

![Synthetic local standalone WASM with genuine OPFS: current List values and summaries](images/after-opfs-list.png)

![Synthetic local hidden native current: external metadata change refreshes the dependent values](images/after-native-external.png)

![Synthetic local standalone WASM with genuine OPFS: saved-note embed in List](images/after-opfs-embed-list.png)

All copied images are unedited. `image-review.json` records their original paths, hashes, host/source labels, readability notes and principal-state captions. The default fixed-height Table crops tall body images; List, Cards and summaries show their full height. A nine-column table inside a narrow Markdown embed also wraps/crops heavily; the retained raw Table capture records that limitation, while the named List capture provides a readable principal view. This delivery does not claim general menu/theme/layout parity.

## Implemented behavior

- `file`, `image`, `icon`, `html`, `escapeHTML`, regular-expression literals, RegExp.matches, regex string replacement, Link.asFile and Link.linksTo preserve their native Value types and typed argument rules. File links/embeds keep unresolved text and aliases, and backlinks use all accepted live reference keys, including zero-count keys.
- Compact date casts and overflowing calendar dates follow the measured original behavior. Finite timestamps, exact integers, bounded strings, query fuel and prototype/constructor access guards remain explicit current constraints.
- Case-insensitive FILE/NOTE/THIS/FORMULA namespaces and formula names preserve native ThisFile/Formulas provenance and identity. Lazy value/index/acc/key remain case-sensitive. `this.formula` uses the saved containing-note context, with one context evaluation cache per query; failed formula evaluation is not replayed within one frame.
- Current metadata/query snapshots rebuild dynamic file dependencies after external changes. Query eligibility only filters candidate rows; the full catalog remains available to resolvers and inference. Root integration supplies configured ignored-file eligibility separately.
- Rich and nested values use a shared renderer. Local images bind exact source/root/provider/config/document/parent ownership and before/read/after versions, decode before readiness, limit concurrency and release resources through a real component. Passive image work survives folded/inactive presentation, while navigation still requires active interaction ownership.
- HTML uses the existing sanitizer with a restricted non-resource subset; safe HTTP(S) links share the existing webviewer/native/browser policy. Internal embed links require an existing exact vault file and never create missing notes. Unsafe schemes, stale owners and inactive controls cannot navigate.

## Deliberate limits and open work

The three measured corpus differences retain the existing finite-number, exact-integer and constructor/prototype guards. Regex execution is fuelled rather than delegated wholesale to host JavaScript: patterns are limited to 1,024 characters, input to 65,536, captures to 128, instructions to 16,384 and backtracking states to 4,096. Larger compiled repetition and unsupported Unicode string sets/legacy octal fail explicitly. Policy compile/test exports distinguish invalid syntax from execution-budget errors.

Formula image values retain external/filesystem URLs visibly but do not fetch them. Local image reads support the declared raster/SVG set with 4 MiB per image and 16 MiB per render. HTML styles, scripts, active resources and media are removed. General Markdown link resolution/live-cache generation was not replaced; the native Bases resolver is separate. Existing stricter ambiguous-link equality remains a declared integration guard.

Dynamic expression/source reference rewriting remains open on the parent. Version-independent behavior, original full-app runtime parity, all private APIs and general default-theme/UI/menu parity are not claimed. Existing package warnings remain: two platform analyzer warnings, the pinned Microsoft.Extensions.Validation audit warning and optional WASM optimization notice; no dependency/security check was disabled.

## Reproduce and inspect

Use the private checkout recorded in `source.json`, its existing dependencies and SDK. No install or foreground launch is needed. The checked-in test modules are `bases-regexp`, `bases-value-families`, `bases-context-values`, `bases-link-resolver`, `bases-rich-render` and `bases-rich-embed`, under `tests/`. Run the TypeScript compiler and the Bases test set with Node; exact commands and terminal results are copied in `commands.json` and `builds-commands.json`.

The native adapter replay modules and collector live under the unique `.runtime/bases-value-families-2026-12-30` campaign. `native-reference.json` records version/artifact/definition hashes and adapter boundaries; the portable expression/lookup/context vectors contain values and source pins, not executable original implementations. `source.json`, `delta.json` and `source-archive.json` bind the before/current source and archive. `runtime.json` binds executed host/config/collector paths and full original-byte inventories.

Each runtime cohort opens synthetic Peer, Rich, Large and Embed files through the actual application, queries 5,000 Markdown rows with 100-row pagination, makes and preserves an unrelated real editor draft/session/Undo identity, refreshes Target score 7→19 through an owned external fixture write, follows the returned File Value, uses real view/keyboard controls and finishes with real Undo. All 5,012 original fixture files are checked for exact final bytes, allowing only the declared Target change and one owned workspace file. OPFS evidence comes from executed raw handles; its Node fixture directory is only a seed mirror. The session harness audits all windows as hidden with zero show/focus calls and checks normal shutdown/errors.

[OWNED-LAYOUT-REVIEW.json](OWNED-LAYOUT-REVIEW.json) distinguishes the original 5,012 files from the one added workspace file. The old native baseline's workspace changed from 4,102 bytes at its preclose inventory to 4,098 bytes after normal close; the current native capture remains 7,286 bytes with the same digest before/after close. Both final native workspace JSON files are retained and checked for version, tree, declared paths, active Peer owner and pagination. All original native files were independently rehashed after close. The old preclose workspace capture retained only a digest, so its precise changed fields are not claimed. Raw OPFS data was captured after public flush/drain and before acknowledged normal close; no postexit raw OPFS workspace snapshot is claimed.

`failed-attempts.json` preserves the classifications and hashes of prior failed attempts. In particular, the private C5 default run recorded 374 failures; its first and repeated backend errors explicitly report the expected Debug host DLL missing. Its complete log is retained and the run is not counted as a pass. The first private C6 packaging attempt was refused by the sandbox's NuGet socket restriction; the normal approved-host retry kept all existing security checks. A private C5 OPFS attempt timed out at a single 60-second CDP await; final collection uses short progress polls for the same full refresh and preserves actual errors. Main integration runs its own serial Debug/default/build gates and is not inferred from private screenshots.
