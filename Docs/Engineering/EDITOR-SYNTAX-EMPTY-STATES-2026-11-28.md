# Editor syntax and compact empty tabs, 2026-11-28

Main Source and Live Preview headings now share reference sizes, weights, line heights and theme variables. Source no longer uses the generic library heading underline or fixed light-theme link colors. Empty-tab actions adapt to narrow containers and avoid redundant labelled tooltips. Full UI/UX parity remains open.

## Delivered behavior

- One named-class syntax fallback replaces the two overlapping CodeMirror fallbacks. Markdown formatting and programming tokens resolve through existing theme variables; explicit links, strikethrough, emphasis, inline code and hashtag chips keep their semantics. Regular plugin highlighters still supersede the fallback.
- The six ATX heading levels and both Setext levels use the reference heading font, size, weight, style, variant, line-height, color and letter-spacing tokens. Separate longhands allow an inherited font family without invalidating other heading properties. H5/H6 respect the normal line-height token. Bold weight derives from its heading context; Source keeps zero added heading inset and Live Preview uses paragraph spacing.
- Source heading line decorations reuse the existing cached Markdown metadata. They retain original source ranges and tag decorations, skip literal YAML/fenced/indented/escaped lookalikes, rebuild for document changes and remain stable on caret movement. This does not claim that the underlying Source frontmatter grammar has been corrected.
- Expanded empty-tab pills retain their labels, shortcuts, accessible names and original action/permission owners. At an empty-state container width of 230px or less they become a two-column icon grid; at 120px they use one column, and at 70px the list hides. An odd final action centers below the others. The runtime also checks the actual three-action state with Bases disabled.
- Labelled pills suppress redundant renderer tooltips and have no native title. Compact icons expose literal tooltips through pointer or keyboard interaction. A document-owned resize observer removes the tooltip when its anchor expands, disappears or detaches; delayed publication rechecks suppression. Existing description ownership and disposal rules remain authoritative.

## Validation

TypeScript, UI bundle, native Debug, published WASM and static-web verification pass for source fingerprint **0da06c01620383bbf8413c1cdf41ee248367dd96e7e66039f75ef74aac01b9c1** (1013 inputs). Complete npm test passes **4174/4174 in 231 modules**, retaining every starting default module; separate GitHub tests pass **49/49**. No skipped, cancelled or todo tests are accepted. New tests cover real grammar tokens, source-line/tag mapping, preference/plugin precedence, retained document/history ownership and tooltip suppression/resize lifecycles.

**11 current hidden collections / 222 UI checks** use the same held builds:

| Collection | Checks |
| --- | ---: |
| Desktop navigation-controls | 54 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 35 |
| Desktop settings-workflow | 10 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Published WASM navigation | 40 |
| Published WASM syntax-light | 3 |
| Published WASM settings | 9 |

The native editor collection measures 48 syntax states across actual dark/light appearance configurations; published WASM measures 24 states in each theme using the actual cache-only read-only GitHub adapter. Both modes cover all six ATX and two Setext levels, explicit inline formatting, custom heading/bold/link/formatting tokens, inherited fonts and the H5/H6 line-height fallback. Exact CM document, saved session, text, selection and Undo/Redo/navigation owners remain intact. The owned fixture tab closes cleanly and existing layout/recent state returns exactly. Native BOM/CRLF note and appearance configuration bytes are restored exactly; browser cached blobs remain exact with zero raw/API downloads and no requested source/configuration writes.

Empty-tab measurements exercise both sides of every container boundary at 231/230, 121/120 and 71/70 CSS pixels, real four/three-action layouts, trusted keyboard focus, compact tooltips and expansion cleanup. These constrain the owned CSS container; they do not claim a physical pane/window resize or DPI test. Existing menus, note columns, editor preferences, Settings, modal focus, reported plugins, Outline and theme collections also pass.

18 selected current PNGs are individually reviewed alongside computed measurements and the retained original Live Preview frame. Native frames retain their existing fixture draft-recovery notice and spellcheck squiggles; these are not generic syntax underlines. Source frontmatter still receives generic Markdown grammar styling and remains a recorded follow-up. This is a bounded presentation acceptance, not pixel-perfect equivalence.

## Background checks and preservation

All current UI hosts run hidden/offscreen and nonfocusable with foreground mode explicitly off. Continuous owned-window visibility/focus audits and **8511 foreground-owner samples record zero intrusions** in the accepted wave; users may switch among their own applications. Autosave stays outside the background allowlist because its native Reload confirmation previously interrupted the desktop. No foreground-only/system-dialog collection or machine policy/signing/registry/focus workaround is requested.

Earlier build candidates and the failed first syntax probe remain retained. The failed probe selected a link opening bracket instead of its label; the corrected probe was first observed against the held build in both themes, then adopted into the public helper and rebuilt before the complete accepted wave. Diagnostic-only runs are not counted as final acceptance. All retained UI attempts have zero observed foreground intrusions.

The preservation audit covers all 3622 starting files, permits only this iteration's reported edits/new files, preserves every pre-existing CSS byte before the appended rules, checks unchanged HEAD/index/lockfile and re-verifies 11 earlier immutable receipts with all 8581 outputs. The read-only process audit covers recorded hosts and runners across every retained attempt and distinguishes later PID reuse. No commit or staging operation is performed.

## Reference and remaining work

The reference is retained Obsidian **1.15.1/default theme** CSS (SHA-256 1bca212a6bd589fbfbbb8db28b6274524e79de8d20a455e3b25ad69b358e4895), exact selected rules/default token declarations and the previously captured original Live Preview frame. This does not claim a fresh original Source capture, exhaustive theme/plugin equivalence or current latest-version discovery.

- Source frontmatter grammar styling, remaining markup/programming-language detail, Live Preview/callout/Properties spacing, Reading/editor/search and Settings presentation.
- Complete original menu inventories, original trash preference and copy/system/window actions; remaining ribbon/tab/sidebar/split/popout presentation.
- Physical DPI, screen-reader/accessibility, foreground OS picker/clipboard/drag/IME and autosave confirmation acceptance; other platforms, external services/hardware, release checks and the remaining feature roadmap.

Evidence: [receipt](../../.runtime/evidence/editor-syntax-validated-2026-11-28/receipt.json), [validation](../../.runtime/evidence/editor-syntax-validated-2026-11-28/runs/candidate-4-collected.json), [visual review](../../.runtime/evidence/editor-syntax-validated-2026-11-28/runs/visual-review-candidate-4.json), [foreground wave](../../.runtime/evidence/editor-syntax-validated-2026-11-28/runs/candidate-4-wave.json), [file preservation](../../.runtime/evidence/editor-syntax-validated-2026-11-28/runs/preservation-final.json), [process audit](../../.runtime/evidence/editor-syntax-validated-2026-11-28/runs/processes-final.json), [reference rules](../../.runtime/evidence/editor-syntax-validated-2026-11-28/runs/reference-styles.json), [reference default tokens](../../.runtime/evidence/editor-syntax-validated-2026-11-28/runs/reference-default-tokens.json). Prior acceptance: [note columns and menu spacing](NOTE-COLUMNS-AND-MENU-SPACING-2026-11-28.md).
