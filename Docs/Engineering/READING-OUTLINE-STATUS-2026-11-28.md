# Reading, Outline, tab navigation and status controls

Reviewed 2026-11-28 against **Obsidian 1.15.1, default theme**, continuing the [editor presentation](EDITOR-PRESENTATION-2026-11-28.md) and [shared UI/UX checkup](UI-UX-CHECKUP-2026-11-27.md). This implements the measured Reading, Outline and footer changes below. Wider UI/UX and roadmap work remains open.

The retained original-app observations use the hash-verified 1.15.1 updater payload on installer 1.12.7 / Electron 39.8.3. The updater reported 1.15.1 as current on 2026-11-28. Latest-installer frames, physical DPI and native-platform equivalence remain separate work.

## Delivered behavior

| Area | Result |
|---|---|
| Reading spacing | Main Reading uses the measured paragraph and heading spacing: 16px paragraph margins, H1/H2 line-height 1.2 and a 40px heading-after-paragraph gap, with a 32px fallback inset. The first rendered block keeps zero start margin. Explicit font longhands retain configured text-font/size and heading variables. |
| Separate title | Reading's inline title now shares the body inset and readable-width variables. A real-app measurement found the earlier 20px horizontal mismatch; the corrected default left-edge difference is 0px. Actual-host checks exercise custom width/inset variables and preserve Source/Live Preview title styles. Remaining upper title/shell spacing is recorded below. |
| Heading controls | Persistent canonical Lucide chevrons replace font-dependent triangle text. Expanded controls appear on hover or keyboard focus; collapsed controls and non-hover pointers retain visible markers. Trusted complete Enter input folds and expands the original mapped heading without changing source, caret, saved owner or history. |
| Outline labels | Both legacy and dockable Outline show plain labels for supported formatted headings. Twelve direct original-app cases cover emphasis/highlight/code, links and aliases, images, entities, escapes, comments/HTML, malformed references and tab-separated list markers. Tokenization mounts no heading HTML, processors, links or resources. Raw cache text, source lines, filters, duplicate identity and reorder guards remain authoritative. |
| Closing/opening tabs | Generic navigation skips a tab as soon as its close is pending, including time spent waiting in the close queue. It selects a live eligible tab or creates one. Bookkeeping clears after success or failure and handles duplicate closes. Direct operations on detached or foreign leaves continue to reject. |
| Word counts | Confirmed mixed numeric/letter or punctuation chunks count as one token: for example, 42abc is one word. Six original-worker/live-footer vectors and actual Source/Live Preview selection checks cover this change. Long mixed inputs remain iterative; numeric punctuation and the existing CJK/kana behavior are retained. Singular labels read 1 word and 1 character. Character counting retains UTF-16 semantics. |
| Mode and selection counts | Source and Live Preview count the selected raw Markdown, include explicitly selected frontmatter and remove frontmatter only for a whole unselected document. Reading counts the whole frontmatter-stripped source even when rendered text is selected; returning to Source preserves its selection. |
| Footer actions | Attachment file/folder actions use compact canonical icons with accessible labels and tooltips. Healthy idle autosave uses an icon; pending, saving, paused, changing and error states retain visible text and save-issue review. Existing import/save/owner guards remain. |

## Validation and scope

Current source: `14ad81fdeed5896abf676b6d4b7518eee0d6603a26c71756b71aa2ed942fd963`, **985 inputs**. **3995/3995 default tests in 220 modules** and **49/49 separate GitHub regressions** pass with no failures, skips or cancellations. The starting 220-module roster and application dependencies are retained. Type checking, UI/native Debug builds, WASM publishing and static-web verification pass.

**10 fresh background desktop collections / 134 checks** cover editor presentation/statistics, Properties, math/embeds, Outline, autosave and failure recovery, isolated Mermaid output, themes, pinned plugin startup/settings, menus and modal keyboard behavior. Every actual native window audit remains hidden and unfocused; restarts exit cleanly and reports retain their source/build identities and application-error audit. Renderer focus is emulated for trusted input; these results do not claim real OS focus or drag coverage.

The latest **36-check external-folder browser editor collection** remains retained under its actual source12 identity, `59dabeda5cd04cdfa50e43f5a93363f2b2f16c0ad4b22629e1beb1228f689c44`. All 381 client/shared/src/plugins/package inputs are identical to the current epoch. Actual CSS, browser bridge and managed host bytes are identical; both editor bundles reproduce their recorded source12 hashes after replacing exactly one core-verification fingerprint constant. [The explicit equivalence proof](../../.runtime/ui-reading-outline-2026-11-28/background-renderer-equivalence.json) preserves that distinction. Previous browser runs have not been relabelled as current-source renewals.

After the user requested uninterrupted desktop use, real Windows directory/Save pickers, system clipboard, native window focus and OS drag tests were deferred. Unsupported collections refuse before launching without an explicit foreground opt-in. A separate current hidden sandboxed browser-host probe passes trusted typing, a DOM modal, an allowed hidden popup and screenshot capture with zero observed focus takeovers; it does not renew the full WASM folder-picker suite. [Background execution proof](../../.runtime/ui-reading-outline-2026-11-28/background-mode-receipt.json).

**11 selected PNGs were individually reviewed**, with matching hashes before/after viewing: five current background Reading/Outline states and three retained original/source12 comparison pairs. No new visible blocker was found in those frames. This is a bounded visual review; the superseded 71-image plan was not completed or silently reused as acceptance. [Selected-image observations](../../.runtime/ui-reading-outline-2026-11-28/background-reading-visual-review.json).

| State | Original application | Slopsidian |
|---|---|---|
| Reading | [Reference](../../.runtime/ui-reading-outline-2026-11-28/original-reading-welcome.png) | [Revised](../../.runtime/ui-reading-outline-2026-11-28/slops-reading-final-r2.png) |
| Live Preview | [Reference](../../.runtime/ui-reading-outline-2026-11-28/original-live-preview-welcome.png) | [Revised](../../.runtime/ui-reading-outline-2026-11-28/slops-live-preview-final-r2.png) |
| Formatted Outline labels | [Reference](../../.runtime/ui-reading-outline-2026-11-28/original-formatting-outline.png) | [Revised](../../.runtime/ui-reading-outline-2026-11-28/slops-formatting-outline-final-r2.png) |

The isolated comparison starts with the same five exact notes and no copied hidden configuration or community plugins. Welcome is 235 bytes; both controlled viewports are 1024 × 800 at DPR1. Current background workflow frames retain their real test-fixture state and desktop scale. Pixel equality is not claimed.

## Corrections and retained failures

- The retained Welcome PNGs and JSON both show **34 words / 235 characters**. The earlier 35-word interpretation was a visual misread. A fresh pre-change compiled snapshot reports the configured sans-serif body font. No serif-font defect or Welcome counter fix is attributed to those impressions. The independently confirmed mixed numeric/letter discrepancy is corrected.
- A held-close real-app probe reproduces the old generic-open failure and verifies the new live-tab choice, exact unchanged bytes and the original direct stale-leaf refusal. Complete unit tests and the current autosave workflow renew the closing path.
- Source11 passed its behavior collections but static review caught a newly widened 20px separate-title/body offset. Its incomplete visual reviews remain superseded. The source12 correction has direct default/custom geometry checks and the current hidden editor run renews them.
- Reading/appearance/Mermaid vector checks now retain the actual source-mapped button/SVG and accept only its exact canonical catalog or factory fallback. Extra vectors/iframes and diagram-engine output in Reading remain refused. The Mermaid capture targets the visible original heading instead of the unreachable center of a long root.
- A quoted-task timeout had no failed event trace, so its cause remains unproven. Renewed checks settle geometry and retain original target identity, trusted event journals, exact source/marker/caret/history and file-byte assertions. Complete Enter events now include native character activation; no product keyboard workaround was added.
- One owned Outline fixture hit EBUSY; an unchanged renewal passed. Earlier intermittent native/browser failures remain undiagnosed.
- The source12 multi-collection controller was deliberately stopped when foreground execution was withdrawn. Its interrupted exit remains retained separately from passed child collections. Later hidden-window screenshot capture initially timed out; independent offscreen rendering passes without showing a window. Neither failed attempt is counted as passing acceptance.

The [validated local snapshot](../../.runtime/evidence/reading-outline-status-validated-2026-11-28/receipt.json) retains source changes, reports, test logs, reviewed frames and comparison provenance. This records bounded delivered behavior and its current evidence. It does not claim a completed 22-collection current-source desktop/browser acceptance bundle. Prior accepted editor/UI/roadmap receipts remain intact; HEAD, Git index, dependency lock and initial CSS prefix are checked separately from new source changes. No staging, commits, pushes, signing or machine-policy changes were made.

## Remaining work

- Separate Settings windows, preference-level search and fuller contextual file/tab/menu action inventories.
- Consistent legacy/dockable Files and Outline toolbars, clean-profile initial empty-tab behavior and the remaining status hierarchy.
- The upper Reading title is still about 10px below the retained original. Shell/sidebar/checkbox presentation, Live Preview body inset/spacing, source/backslash/HTML token rendering and exact selection behavior remain open; differing caret/source states limit some current comparisons.
- Full Markdown/Outline grammar and native Unicode counting, list-contained Live Preview callouts, persistent widget fold state, remaining editor/Reading colors/spacing and tooltip labels.
- Properties text-widget/private-DOM equivalence, popout tooltip installation, latest-installer frames, physical DPI/IME, screen-reader and other-platform acceptance.
- Renewal of deferred real-picker/clipboard/window/drag collections when desktop interaction is explicitly available, plus the remaining hardware/service, private API, release/signing/publication and broader roadmap work.
