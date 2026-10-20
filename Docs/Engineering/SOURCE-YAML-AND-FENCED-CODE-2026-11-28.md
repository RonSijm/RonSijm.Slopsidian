# Source YAML and fenced-code grammars, 2026-11-28

Source YAML no longer becomes a fake Markdown heading. Fenced code in Source and Live Preview now uses the existing language grammars and theme tokens while preserving original source and editor ownership. Full default-theme/UI/UX parity remains open.

## Delivered behavior

- A document-opening YAML block has its own Markdown syntax region and real YAML tokens. BOM/CRLF and horizontal delimiter whitespace are accepted; later, indented, quoted or malformed openers remain ordinary Markdown. A bare horizontal rule at EOF remains a rule. Unclosed or malformed YAML stays opaque until the actual closing delimiter, so its content cannot become a note heading or emphasis. The metadata/Properties parser still owns semantic YAML validation.
- Frontmatter uses smaller monospaced text and muted keys/delimiters, with separate string, numeric, boolean and comment tokens. The number token is distinct from YAML keys, and metadata punctuation uses the comment token. Source mappings remain exact; source line/tag decorations reuse the existing cached metadata.
- Source/Live Preview fences reuse the same installed inert parser registry as rendered code, including language aliases. Mixed-language overlays cover code text while keeping Markdown fence, list and quote markers outside. Unknown and over-limit regions stay readable. Per-parse code limits retain 65,536 characters per fence, 262,144 embedded characters and 64 nonempty supported fences; no input is evaluated or downloaded.
- Visible code lines use configurable monospaced size, normal color and background. This is basic code presentation: complete reference padding, corners, hidden-marker spacing, language/copy controls and palette equivalence remain open.
- Frontmatter folds use the original delimiter boundaries. Embedded Markdown headings/lists remain code for note folding preferences, so disabling note heading/list folding does not disable language-local code folds. YAML regions also suppress automatic Markdown emphasis pairing, including whitespace-bearing delimiters. Note text, selection/history and plugin field owners are retained.

## Validation

TypeScript, UI bundle, native Debug, published WASM and static-web verification pass for source fingerprint **4a91d30ef5e9a99cc4d195a6d9ce59de66be67d0c9ae5821902dc73feb0412e0** (1014 inputs). Complete npm test passes **4184/4184 in 231 modules**, retaining every starting default module; separate GitHub tests pass **49/49**. No skipped, cancelled or todo tests are accepted. Focused grammar/folding/pairing/rendered-code checks pass **131/131**. Ten new tests cover YAML boundaries and malformed input, actual grammar tokens/ranges, aliases, nested quote/list markers, inert text, limits, incremental edits and code/YAML folding/pairing classification.

**11 current hidden collections / 230 UI checks** use the same held builds:

| Collection | Checks |
| --- | ---: |
| Desktop navigation-controls | 54 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 39 |
| Desktop settings-workflow | 10 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Published WASM navigation | 42 |
| Published WASM syntax-light | 5 |
| Published WASM settings | 9 |

The native editor measures 56 YAML/code states across actual dark/light appearance configurations. Published WASM measures 28 states in each theme through its actual cache-only read-only GitHub mount. Source YAML and Source/Live Preview JavaScript, JSON, YAML and Python aliases are inspected at their actual source-mapped CM lines, including custom font/size/color/background variables and literal unknown code. Existing heading checks retain another 48 native and 24 states per browser theme.

Every state retains the exact view/editor/session/CM document/saved owner, text, caret and Undo/Redo/navigation state. The owned clean fixture tab closes, existing layout/recent state returns exactly, and native BOM/CRLF note and appearance bytes remain exact. Browser cached blobs remain unchanged with zero raw/API downloads and no requested note/configuration writes. Existing navigation/empty controls, menus, Outline, Settings, modal focus, reported plugins, themes and note-column checks also pass.

12 selected current PNGs are individually reviewed against computed measurements and retained reference evidence. Native frames retain the pre-existing fixture recovery notice and spellcheck squiggles; these are not generic syntax styling failures. Early focused diagnostics and corrected fixture assumptions remain retained separately from final acceptance. The first complete run also exposed a direct Node TypeScript import in the Markdown suite; the existing bundle setup now supplies that grammar, all 116 Markdown checks pass, and a fresh held candidate provides the final complete acceptance.

## Background checks and preservation

All UI hosts run hidden/offscreen and nonfocusable with foreground mode explicitly off. Continuous owned-window visibility/focus audits and **6231 foreground-owner samples record zero intrusions**. Users may switch among their own applications. Autosave remains outside the background allowlist because its native Reload confirmation previously interrupted the desktop. No native-dialog/OS-focus collection or machine policy/signing/registry workaround is requested.

The preservation audit covers all 3625 starting files, allows only this iteration's reported edits/new files, preserves every previous CSS byte before the appended rules and checks unchanged HEAD/index/package/lockfile. It re-verifies 12 earlier immutable receipts and all 8998 outputs. The read-only process audit verifies recorded hosts/runners have exited and distinguishes later PID reuse. No commit or staging operation is performed.

## Reference and remaining work

The comparison retains exact Obsidian **1.15.1/default** CSS (SHA-256 1bca212a6bd589fbfbbb8db28b6274524e79de8d20a455e3b25ad69b358e4895), selected YAML/code rules/default declarations and the earlier original Live Preview frame. No new original Source capture or current latest-version discovery is claimed.

- Align default code-palette values and remaining operator/property mappings with the retained upstream declarations; complete fence padding/corners, hidden-marker spacing, language/copy controls and YAML error presentation. The existing palette is still different from upstream, so token-variable support is not claimed as exact default-palette parity.
- Complete original menu inventories and trash/copy/system/window actions, remaining editor/Reading/Properties/callout/search/Settings presentation, ribbon/tab/sidebar/split/popout and broader roadmap work.
- Physical DPI, accessibility/screen readers, OS picker/clipboard/drag/IME and autosave confirmation acceptance, other platforms, hardware/services and release checks.

Evidence: [receipt](../../.runtime/evidence/source-code-validated-2026-11-28/receipt.json), [validation](../../.runtime/evidence/source-code-validated-2026-11-28/runs/candidate-3-collected.json), [visual review](../../.runtime/evidence/source-code-validated-2026-11-28/runs/visual-review-candidate-3.json), [foreground wave](../../.runtime/evidence/source-code-validated-2026-11-28/runs/candidate-3-wave.json), [file preservation](../../.runtime/evidence/source-code-validated-2026-11-28/runs/preservation-final.json), [process audit](../../.runtime/evidence/source-code-validated-2026-11-28/runs/processes-final.json), [reference rules](../../.runtime/evidence/source-code-validated-2026-11-28/runs/reference-styles.json), [reference defaults and remaining palette difference](../../.runtime/evidence/source-code-validated-2026-11-28/runs/reference-defaults.json). Prior acceptance: [heading syntax and compact empty tabs](EDITOR-SYNTAX-EMPTY-STATES-2026-11-28.md).
