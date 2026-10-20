# Ordinary Properties value controls — 2026-11-29

This continues the requested default Obsidian UI/UX checkup. Ordinary Properties previously used single-line text fields, permanent Edit text controls and text-form number/date editors. They now use the retained multiline Text/link structure, typed native controls and null-checkbox presentation. The broader Properties and application parity inventory remains open.

## Delivered behavior

- Ordinary Text uses one `DIV.metadata-input-longtext` contenteditable, including multiline values. Shift+Enter inserts a line break; Enter commits, Escape restores the original value and returns row focus, and a genuine edited blur applies trailing-space trimming. Recognized single-link values use a link projection and pencil instead of a permanent Edit text button. Wiki/HTTPS display, keyboard/pointer pencil editing and the existing note/heading creation and suggestion routes retain guarded source ownership.
- Text handles native text/BR/block DOM and plain-text paste without inserting rich HTML. It preserves the real selection, subsequent insertion position and native draft Undo/Redo without flattening browser-owned editing DOM. A node-identity marker separates the native trailing editing placeholder from authored newline data, preserving deliberate repeated and trailing line breaks. Composition, readonly state, pending writes, shared Undo, external updates and stale file/pane/root/session/mode guards remain explicit. A newly started clean field captures current source after unrelated body changes; dirty or refused drafts retain their original baseline. Known stale edits refuse before the save queue and are checked again inside it. Refused Text Enter retains the editable field; Escape discards only the local draft and reveals current acknowledged metadata/type without a write or Undo transaction. Normal cancellation retains row identity, and delayed acknowledgement/refusal respects later focus gestures.
- Number uses the original decimal input, decimal input mode, arbitrary numeric step and hidden spin controls. Unchanged hexadecimal/octal/decimal source spelling is preserved. Deliberate edits retain finite/safe/precision checks; incomplete or lossy values stay editable with local feedback. Escape restores the original display and clears the error. Accepted/no-op Enter returns to the acknowledged row without stealing a later user gesture.
- Date and DateTime use actual date/datetime-local inputs with original classes, maximums, empty-state and calendar-indicator styling. Local time edits use the selected original canonical seconds form. Untouched authored seconds, separators, offsets and fractional precision remain exact. Nonempty edits that would discard an offset or fraction require Source; deliberate clearing remains available.
- Explicitly clearing ordinary Text, Number, Date or DateTime stores null. Untouched empty source is preserved. Checkbox null uses the native indeterminate state and the default mixed mark; a genuine checkbox click and one shared Undo restore the appropriate value and null projection.
- A valid Date gains the enabled Daily notes link. It uses the property's selected calendar day and the configured format/folder, including the original default-parent rule, rather than today's date. Current-tab and trusted Ctrl-click/new-tab navigation are exercised against an existing chosen-day note. Real CoreNotes/FileManager model tests separately cover creation, templates, conflicts, read-only behavior and source/root/settings guards. Today's command shares the guarded implementation.
- Scoped default-theme styling covers the actual native/longtext/link classes, control geometry, date segments, number spins, checkbox marks, hover pencils and narrow rows. The complete starting stylesheet prefix remains byte-exact. The focusable pencil is also visible during keyboard editing.

Selection preservation through multiline Text editing and the visible keyboard pencil are deliberate usability/accessibility additions: the selected original normalizer moves to the end when it rewrites such DOM. Refused ordinary scalar value edits keep field focus so the user can correct or cancel them; exact original invalid-Date blur behavior is not claimed.

The selected original's empty-Daily-folder creation versus previous/next-folder asymmetry is retained. The private alternative-navigation probes document a different unimplemented policy; they are excluded from required acceptance rather than treated as a failed delivered requirement.

## Validation

- **13 hidden collections / 364 UI checks** on one held source fingerprint.
- **4702 complete default tests in 249 modules**, plus **49 GitHub tests**; zero failures, cancellations, skipped or TODO tests. All 246 preceding default modules retain their original order, followed by three new meaningful modules.
- TypeScript, UI build, native build, web publish and published-web verification pass.
- Fourteen actual saved-value/Undo receipts require the same note/view/session/editor/CodeMirror owner, exact unrelated header/body bytes, physical BOM/CRLF, the body-relative source caret and one shared Undo. Cancel/passive checks additionally require the same source document and history.
- Editor and Properties smoke runs use a fresh test profile each time. The Properties flow waits for the workspace-import notice to expire naturally before interacting with the lower sidebar. Earlier profiles and draft diagnostics are retained.
- Actual native renderer keyboard/pointer events are recorded. Dates use explicitly declared native-input value boundaries followed by trusted Enter/blur; plain-text paste and existing Properties clipboard routes use bounded ClipboardEvent/IPC data. No operating-system clipboard or calendar picker is opened.
- Browser runs use actual published WASM and a genuinely read-only cached GitHub vault in dark and light themes. Canonical controls, readonly attributes, the exact focused typing target, unchanged source/history/cache/identities and zero raw/API downloads are checked.
- 9 current screenshots reviewed; 12311 foreground samples, **zero intrusions**. Owned window audits separately require invisible/unfocused windows and no show/focus events.
- 1057 recorded process entries / 288 identifiers audited: no recorded owned hosts or runners remain alive. PID reuse is recorded without touching unrelated processes.
- All 3675 starting files have exact retained copies; HEAD, index, package manifest, lockfile and the complete starting CSS prefix are preserved. All 19 prior receipts / 22292 output hashes remain valid. No stage, commit, push or history edit was made.

| Collection | UI checks |
| --- | ---: |
| Native properties | 13 |
| Native editor-chrome | 87 |
| Native fresh-interface | 3 |
| Native settings-workflow | 33 |
| Native menus | 12 |
| Native outline-panes | 15 |
| Native modal-focus | 16 |
| Native reported-plugins | 12 |
| Native appearance-themes | 16 |
| Native navigation-controls | 54 |
| Browser navigation | 60 |
| Browser settings | 23 |
| Browser syntax-light | 20 |

Source fingerprint: `63ff4fc63083ac277f263b65335197785fca132a885b291e6128aebbe15aab89` (1063 inputs). Failed/superseded attempts and incomplete diagnostics are retained and excluded from accepted counts. The existing native pane and menu/search/callout/Settings/navigation collections remain part of the same-source acceptance, rather than inferring them from isolated widget models.

## Reference and evidence

Comparison uses retained Obsidian **1.15.1 / default** JavaScript and CSS, with the preceding same-date official release check copied through the verified receipt chain. The widget ledger contains 23 exact selected owners/methods, four constants, 47 CSS rules and 50 token entries; separate exact parent/navigation ledgers resolve the Daily notes policy. Selected inert syntax parses are clean. Selected semantics and dynamic relationships remain partial. No fresh original-app execution, global pixel match, complete frame/DPI/locale or custom-theme equivalence is claimed.

- [Validated receipt](../../.runtime/evidence/property-value-widgets-validated-2026-11-29/receipt.json)
- [Collected held-source results](../../.runtime/ui-property-value-widgets-2026-11-29/candidate-11-collected.json)
- [Current visual review](../../.runtime/ui-property-value-widgets-2026-11-29/visual-review-candidate-11.json)
- [Exact widget/CSS reference](../../.runtime/ui-property-value-widgets-2026-11-29/reference-widgets-revision-1.json)
- [Actual hidden Chromium newline and draft Undo evidence](../../.runtime/ui-property-value-widgets-2026-11-29/native-newline-lab/final-native-lab-report.json)
- [Exact daily parent reference](../../.runtime/ui-property-value-widgets-2026-11-29/daily-parent-reference.json)
- [Daily navigation policy decision](../../.runtime/ui-property-value-widgets-2026-11-29/daily-navigation-revision-2/parity-decision.json)
- [Native value and CoreNotes model evidence](../../.runtime/ui-property-value-widgets-2026-11-29/native-values-report.json)
- [Standalone Text conflict-recovery regressions](../../.runtime/ui-property-value-widgets-2026-11-29/ordinary-widgets-revision-6/result.json)
- [Unchanged native helper binding](../../.runtime/ui-property-value-widgets-2026-11-29/native-newline-lab/reuse-after-text-conflict-fix.json)
- [Smoke-profile isolation evidence](../../.runtime/ui-property-value-widgets-2026-11-29/smoke-profile-isolation-revision-1/applied.json)
- [Legacy fixture/driver adaptation evidence](../../.runtime/ui-property-value-widgets-2026-11-29/legacy-driver-adaptation-report.json)
- [Preceding inline-authoring and callout pass](METADATA-AUTHORING-AND-CALLOUT-MOTION-2026-11-29.md)

## Still open

- Complete Properties List/tag/alias and structured-extension presentation, conversion/plugin behavior, name-ranking equivalence and metadata collapse animation. Ordinary scalar controls are this iteration's acceptance boundary.
- Native calendar/locale/IME/spellcheck behavior, broader DateTime timezone/fraction conversion and full external-link/context-menu/drag behavior. Source guards and the documented Source route preserve unsupported values.
- Broader YAML/OS clipboard compatibility and cross-platform/native frame/DPI acceptance. Routine hidden checks have no foreground fallback.
- Full default menu/icon/layout/Settings inventory, remaining Live Preview spacing/callout/custom-theme acceptance, signing/distribution and the rest of the roadmap.
