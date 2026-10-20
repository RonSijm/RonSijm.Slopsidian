# Default code palettes and block presentation, 2026-11-29

Code presentation now follows the retained default-theme colors and block declarations across Source, Live Preview and Reading. This closes the concrete palette and basic block-geometry differences recorded by the previous syntax pass; full UI/UX parity remains open.

## Delivered behavior

- Dark/light default code colors use the upstream red/orange/yellow/green/cyan/purple/pink values through named theme tokens. Normal/background/comment/punctuation inherit the shared text and background tokens instead of the previous independent hardcoded code palette.
- Source grammars distinguish variable, property and HTML-attribute classes. Their colors, functions, operators and punctuation use their own code variables. Reading applies the retained rendered-token mappings, including variables/properties, attribute names/values, constants, regexes, operators and punctuation. Source and rendered token conventions remain distinct where the reference CSS distinguishes them.
- Source and Live Preview code lines have a 16px default inset, the shared code background, zero default border, and 4px outer corners. Complete original block boundaries supply edge classes; list/quote code retains its container inset. Cached metadata is reused, container ranges are merged and searched rather than compared quadratically, and line classes remain attached to the original immutable CM document.
- Reading blocks use 12px/16px padding, zero default border, 4px corners, shared code font/size/background and pre-wrap. Nested code has no duplicate background, padding or border. Long spaced lines wrap in narrow panes; configured pre whitespace retains horizontal scrolling. Ordinary inline code uses the same named size/color/background/border variables.
- Scoped size, palette, background, padding, border/color, radius and whitespace overrides apply to the actual elements without editing text or replacing editor/plugin/history owners. Live Preview border/inset rules select visible code lines so specialized widgets retain their own presentation.

## Validation

All five checks pass: TypeScript, UI bundle, native Debug, published WASM and static-web verification. The held source fingerprint is **73f468d071992c8ee317d54b6a7d5340afbc4aea2b3002b743d9c2a33f970f2c** (1014 inputs). Complete npm tests pass **4186/4186 in 231 modules**; separate GitHub tests pass **49/49**. Every starting default module remains present, with no skipped/cancelled/todo cases or dependency/script/lockfile edits. Focused code grammar/rendering tests pass **76/76**. Two new tests cover actual variable/property/attribute/operator/punctuation grammar tokens and root/list/quote/indented code edges through reconfiguration and source edits.

**11 hidden collections / 238 UI checks** use the same held builds:

| Collection | Checks |
| --- | ---: |
| Desktop navigation-controls | 54 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 43 |
| Desktop settings-workflow | 10 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Published WASM navigation | 44 |
| Published WASM syntax-light | 7 |
| Published WASM settings | 9 |

The actual editor fixture adds **24 native / 12 dark browser / 12 light browser code-block states**, covering all three modes, wide/narrow panes and default/custom tokens. They measure original CM rows or actual highlighted Reading DOM, exact palette vectors, computed padding/borders/corners/background/font, nested-container inset, raw fence visibility, default wrapping and configured horizontal overflow. Existing 56 native / 28 per-browser-theme YAML/code states and 48 native / 24 per-browser-theme heading states remain intact.

Every measured state retains exact editor/view/session/file/CM document/saved owner, source, caret, Undo/Redo and navigation ownership. The owned clean fixture tab closes and original layout/recent state returns exactly. Native note BOM/CRLF bytes and appearance bytes remain exact; published read-only WASM uses its actual cache-only GitHub mount with unchanged cached blobs, zero raw/API downloads and no requested note/configuration writes. Existing menus, Outline, Settings, modal focus, reported-plugin, theme, navigation, empty-tab and note-column checks also pass.

Fourteen selected current screenshots are individually reviewed. The first hidden attempt passed the existing checks and exposed a CRLF-only delimiter lookup in the new measurement helper, corrected to use actual CM newline coordinates. Focused diagnostics also corrected the fixture's list-continuation and Text serialization assumptions. Those failed attempts remain retained; final acceptance comes from the complete fresh held candidate. No failed result is counted as final acceptance.

## Background validation and preservation

All UI hosts remain hidden/offscreen and nonfocusable with foreground mode explicitly disabled. Owned-window audits and **6384 continuous foreground samples record zero intrusions**. Autosave stays outside the background allowlist; OS clipboard/picker/drag/IME/native confirmations and machine signing/policy changes remain excluded. The recorded process audit is read-only and distinguishes later PID reuse; no user process is killed.

All **3627 starting files** are audited. Only this iteration's reported changes/new report are permitted; every earlier CSS byte remains an exact prefix, and HEAD, index, package and lockfile remain unchanged. Thirteen prior immutable receipts and all **9530 outputs** are re-verified. No staging or commit is performed.

## Reference and remaining work

The reference is retained exact Obsidian **1.15.1/default** CSS (SHA-256 1bca212a6bd589fbfbbb8db28b6274524e79de8d20a455e3b25ad69b358e4895), with selected rules and palette declarations/offsets retained. The [official changelog](https://obsidian.md/changelog/) checked on 2026-11-29 lists [1.15.1, released November 12](https://obsidian.md/changelog/2026-11-12-desktop-v1.15.1/) as the latest public Desktop release. No fresh original runtime capture or exhaustive pixel-perfect comparison is claimed.

- Complete language/copy controls, exact hidden-marker row geometry in Live Preview, YAML semantic/error presentation and further language-specific grammar behavior. CSS/token alignment is bounded evidence, not proof of every upstream parser's output or every theme's contrast.
- Complete original menu inventories/system/window actions, remaining Reading/Properties/callout/editor/search/Settings presentation, ribbon/tab/sidebar/split/popout and broader roadmap packages.
- Physical DPI/native frames, accessibility/screen readers, OS focus/clipboard/drag/IME/pickers and autosave confirmation, other platforms, hardware/services and release acceptance.

Evidence: [receipt](../../.runtime/evidence/code-presentation-validated-2026-11-29/receipt.json), [validation](../../.runtime/evidence/code-presentation-validated-2026-11-29/runs/candidate-2-collected.json), [visual review](../../.runtime/evidence/code-presentation-validated-2026-11-29/runs/visual-review-candidate-2.json), [foreground wave](../../.runtime/evidence/code-presentation-validated-2026-11-29/runs/candidate-2-wave.json), [file preservation](../../.runtime/evidence/code-presentation-validated-2026-11-29/runs/preservation-final.json), [process audit](../../.runtime/evidence/code-presentation-validated-2026-11-29/runs/processes-final.json), [exact reference rules/defaults](../../.runtime/evidence/code-presentation-validated-2026-11-29/runs/reference.json), [release check](../../.runtime/evidence/code-presentation-validated-2026-11-29/runs/reference-release.json). Prior acceptance: [YAML and fenced grammars](SOURCE-YAML-AND-FENCED-CODE-2026-11-28.md).
