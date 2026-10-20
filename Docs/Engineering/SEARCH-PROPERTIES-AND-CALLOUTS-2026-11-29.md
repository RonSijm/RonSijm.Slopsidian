# Search, Properties and callouts — 2026-11-29

This continues the default Obsidian UI/UX checkup. Find controls, Properties chrome/actions and callout presentation now follow the selected original owners and stylesheet more closely. The broader UI/UX inventory and roadmap remain in progress.

## Finished in this iteration

- Source/Live Preview and Reading share compact Find controls with native labels, glyphs, an in-field counter, empty/no-match feedback and keyboard focus behavior. Input text reserves space for its magnifier and counter even under CodeMirror's injected theme styles. Advanced native capabilities remain in the context menu. The default query and replacement treat backslashes literally. Source Find navigates an independent highlight without moving the source caret until closing from a search field; Find all explicitly highlights all results. Native close, read-only mode, stale controls, literal CRLF/Unicode and fenced-code visibility are covered.
- Properties gains the original heading/content hierarchy, exact fold glyph, real type icons, automatic/fixed type menus, editable key inputs and the narrow-pane breakpoint. Renaming rejects empty/duplicate/stale owners and preserves source values, numeric tokens and comments. Header Sort uses locale/numeric ordering and writes only on a later explicit edit. Clear removes the whole header, retains the exact body/BOM and is undoable. Type preferences never silently convert the YAML value; incompatible values require an explicit editor save. Async completions cannot open a modal in a retired pane, and teardown/document moves retire owned menus.
- Metadata folds use bounded per-file profile preferences independent of body offsets, preserve malformed/future profile payloads and follow confirmed file moves. They do not insert metadata or alter notes.
- Callouts accept the original marker/metadata grammar, including spaced/numeric/non-Latin names, normalized default titles and rich title breaks. Title-only callouts gain no empty folding target. Original title/icon/fold classes and collapsed hooks, quote aliases, padding, gaps, glyph sizes, default-theme colors and narrow wrapping are checked. Verified original main Reading callout bodies retain their task controls and source ownership. A confirmed checkbox edit retains explicit fold intent through synchronous rerender and its corresponding Undo/Redo; refused/stale writes and unrelated documents cannot inherit it. Ordinary quotes, raw HTML and embeds remain outside that task scope.
- All application checks remain hidden, offscreen and nonfocusable. Writable browser-folder tests that need a real picker stay separate; browser acceptance uses real published WASM with genuinely read-only cached files.
- The native error audit exposed a workspace-save failure when a note disappeared between an existence check and an attribute read. The path guard now uses one attribute read and handles only missing-file/directory results as missing references, preserving the existing path and link checks. Native API coverage exercises missing references and unsafe-path refusal; the full desktop deletion/recreation workflow retains its strict error audit.
- The expanded default test command crossed Windows' command-shell length limit. A short Node runner now runs the same typecheck followed by the exact explicit test-file list in the same order and concurrency. Child processes use argument arrays, preserve failure/signal handling and stay hidden; the integration runner shares that manifest. Every previous default module remains included.

## Validation

- 13 accepted hidden collections / **335 UI checks**, all on one held source fingerprint.
- **4471 default tests in 244 modules**, plus **49 GitHub tests**. Every previous default module remains included; no failed, cancelled, skipped or TODO checks are accepted.
- TypeScript, UI build, native build, web publish and web verification pass with the existing local SDK.
- 8 current screenshots reviewed; **7759 foreground samples, zero intrusions**. Each owned native-window audit separately requires zero show/focus events and invisible/unfocused windows.
- All 2258 recorded process entries (428 identifiers) audited: no recorded owned hosts/runners remain alive. Reused identifiers are retained without touching unrelated processes.
- All 3656 starting files are retained. The index, HEAD, lockfile and complete previous CSS prefix are preserved; 17 prior receipts / 14344 output hashes remain valid. No staging, commits, pushes or history changes were made.

| Collection | UI checks |
| --- | ---: |
| Native editor-chrome | 62 |
| Native properties | 13 |
| Native fresh-interface | 3 |
| Native settings-workflow | 33 |
| Native menus | 12 |
| Native outline-panes | 15 |
| Native modal-focus | 16 |
| Native reported-plugins | 12 |
| Native appearance-themes | 16 |
| Native navigation-controls | 54 |
| Browser navigation | 58 |
| Browser settings | 23 |
| Browser syntax-light | 18 |

Source fingerprint: `c5bc6895caf95c8d1caa2f9e0e33e2e452ed43bacd5e96b9494fb96889dc5369` (1050 inputs). Failed collections and test attempts are retained as diagnostics and excluded from accepted counts. Independently passed proofs are reused only where the documented source/artifact identity checks permit. Fixture setup establishes trusted native carets before baselining and restores the exact Files preference entry after disposable folders disappear. A traced browser failure proved that an immediate pointer coordinate became stale during panel scrolling; the browser scope now waits for stable actual geometry and verifies the trusted target before accepting navigation.

One full-suite attempt aborted a Canvas worker before its 39 cases ran. That unchanged module passed in isolation, and the accepted full-suite replay is retained alongside the failed attempt. The abort trigger remains unresolved. The replay reused the passed build and browser navigation proof only after verifying identical source and artifact inventories; its full test suite ran again without skips.

## Reference and evidence

The [official changelog](https://obsidian.md/changelog/) listed [1.15.1 Desktop](https://obsidian.md/changelog/2026-11-12-desktop-v1.15.1/) as the latest public desktop release when checked on 2026-11-29, matching the retained source/CSS artifacts. This is source-backed comparison plus measured Slopsidian runtime evidence; no fresh original-app execution, global pixel equality, installer/frame/DPI or complete semantic/a11y parity is inferred. Selected REA syntax parses are clean; dynamic/unselected relationships remain partial.

- [Validated receipt](../../.runtime/evidence/search-properties-callouts-validated-2026-11-29/receipt.json)
- [Exact reference findings](../../.runtime/ui-search-properties-callouts-2026-11-29/reference-findings.json)
- [Collected held-source results](../../.runtime/ui-search-properties-callouts-2026-11-29/candidate-16-collected.json)
- [Current visual review](../../.runtime/ui-search-properties-callouts-2026-11-29/visual-review-candidate-16.json)

## Still open

- Task-editing acceptance in this pass is for verified main Reading callout bodies. Live Preview callout task widgets and broader task/history/fold combinations remain separate work.
- Properties still uses the existing Add/value-conversion dialogs. Original blank inline drafts, row clipboard commands, multi-row selection, complete widget/conversion/plugin behavior and collapse animation remain unfinished. Text controls keep their normal context handling.
- Collapsible callouts retain native DETAILS/SUMMARY internally. Original DIV/body-animation behavior, all custom themes/processors, general quoted tasks and complete embedded-note interactions remain separate acceptance work.
- Search retains bounded regular expressions and native selection/advanced options. Hidden formatting and code matches now expose source in Live Preview; the separate pre-existing frontmatter/Properties projection still hides YAML source. Arbitrary regex behavior and the full original search/fold/scope matrix are not claimed.
- The rest of the default menu/icon/layout inventory and broader roadmap remain open. Physical clipboard, pickers, OS focus/drag, IME, microphone, confirmations, signing/policy and native frame/DPI tests are outside these routine background checks.
