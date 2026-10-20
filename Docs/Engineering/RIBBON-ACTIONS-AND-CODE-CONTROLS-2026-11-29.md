# Ribbon actions and code controls — 2026-11-29

This iteration continues the default Obsidian UI/UX checkup. Ribbon actions now have real visibility/order management, and Reading/Live Preview code controls follow the retained Obsidian 1.15.1 behavior and CSS. The broader UI/UX and roadmap remain in progress.

## Finished in this iteration

- Ribbon context menus contain the registered action icons, checked visibility entries, Manage ribbon and Hide ribbon. Manage ribbon and Appearance → Ribbon offer Visible/Additional items, show/hide controls, move buttons, keyboard reordering and DOM pointer dragging. Core action identities/icons follow the reference, including the legacy unique-note icon. Original Blazor/plugin elements and callbacks remain their existing owners.
- Ribbon ordering and visibility use the real versioned configuration service, survive restore and preserve opaque metadata. Startup-known items use the original missing-before-saved ordering, genuinely new runtime registrations append visible, and unloading/reloading retains known placeholders. Stale menus, changed versions, removed plugins and replaced vaults refuse writes.
- Reading code blocks gain the original hover copy button, copy/check icons and one-second success feedback, with no language badge. Text is captured before processors/highlighting; custom-replaced blocks cannot inherit a stale copy control.
- Live Preview preserves its clicked widget across the complete primary mouse gesture, matching the original decoration lifetime guard; focus/selection updates reconcile after click delivery. Two more regressions cover retained click targets and document mapping during a held gesture.
- Completed inactive Live Preview fences gain a plain language/copy flair and the original success notice. Marker text folds while both marker line boxes remain. Focused overlapping selections expose markers; unfocused stored carets do not. Unclosed fences receive no invented flair. Source mode receives no copy widget.
- Read-only editors retain keyboard/mouse focus for selection and literal marker inspection. Their noneditable DOM and independent mutation filters remain enforced; a trusted typing probe confirms no document/history mutation or cached blob write.
- Language labels match the retained canonical/alias registry. Reading and Live Preview keep their distinct, explicitly verified trailing-LF copy rules, preserving Unicode, literal markup, CRLF source, saved sessions and Undo/Redo.
- Moving a Markdown view to another document recreates Live Preview/Reading bindings and retires old-document gesture listeners/controls. The document/history regression exercises the real view hook and gesture plugin; physical frame/drag acceptance remains separate. The copy gesture guard is scoped to the flair, preserving other widgets’ immediate Edit/resource cleanup.
- Focus-aware Live Preview extension installation, replacement and removal preserve the actual document/history; two compartment regressions reproduce and prevent a state-field crash during mode/note changes. Three native filesystem-lock helpers also explicitly hide their console windows.
- Async clipboard completions, removal, view/mode/file changes and teardown cannot update a retired control. Rejections show bounded generic feedback. Smoke validation uses a four-call writer that accepts only two known synthetic payloads; the physical clipboard is never used.

## Validation

12 hidden/offscreen collections pass 284 UI checks (207 native, 77 published-WASM). The complete default command passes 4389 tests in 241 modules, with 49 GitHub tests and all five typecheck/build/publish/verification steps passing. Foreground monitoring recorded 6859 samples and zero owned foreground intrusions. Six current native/browser manager/Reading/Live Preview images are individually reviewed.

The held source fingerprint is `0239318407518d5ee7aebc9efa51bb406265fa95636f4d83de01542c33add86b` (1039 inputs). Existing tests/lockfile/index/history and every starting source file are retained. Prior accepted receipts remain hash-verified. No commit, stage, push, signing, policy, registry or ACL change is made.

The actual native and cached-GitHub browser checks exercise checked menu activation, late plugin visibility, additional-item restoration, move buttons/keyboard order, restore, original DOM/callback ownership, real versioned storage and cleanup. Code checks exercise trusted renderer clicks, success/rejection/pending teardown, copy payloads, literal source, positive marker-row heights, focus/blur and cleanup. DOM dragging has focused lifecycle coverage; OS drag is excluded.

Superseded attempts are retained, including stale menu expectations, a fixture cleanup dependency, viewport/Help input settling, awaited auxiliary stylesheet/viewport and stable-control layout before trusted input, isolated model-boundary updates, focus-field/click-target lifetime failures and an initial full-suite run without the normal native logging environment. They are not counted as accepted passes. The native logging reproduction returns its expected conflict with the project environment. No failure triggers a foreground fallback.

## Deliberate differences and open work

- Slopsidian stores reviewed ribbon preferences in `vault-dotnet-ribbon`, seeded read-only from original `workspace.json`. It retains dormant unknown/invalid metadata; the original drops unknown ribbon keys. Existing native Bookmarks, Format converter and Web viewer extensions remain available.
- Exact HyperMD list-line classification for every nested quote/list combination is not established. Current AST ancestry implements the proven list-prefix condition; deeper tokenizer equivalence remains open.
- Selected CodeMirror Find results remain literal while the search input owns focus. Complete reconstruction of the original private highlight field/search API is open.
- Full menu inventories, remaining Properties/callout/list/search/Settings presentation, sidebar/tab/split/popout details, accessibility, physical DPI/native frames, packaged release and other roadmap acceptance remain open. This is bounded parity against exact retained 1.15.1 sources/CSS, without a fresh original runtime or global pixel-perfect claim.
- Automated apps stay hidden/offscreen/nonfocusable with `SLOPSIDIAN_SMOKE_FOREGROUND=0`. Real OS pickers, clipboard, drag, IME and confirmation flows remain separate; no foreground fallback is allowed.

## Evidence and implementation

- [Accepted receipt](../../.runtime/evidence/ribbon-code-controls-validated-2026-11-29/receipt.json)
- [Reference findings](../../.runtime/ui-ribbon-code-controls-2026-11-29/reference-findings.json), [source provenance](../../.runtime/ui-ribbon-code-controls-2026-11-29/reference-source-provenance.json), [focused REA limits](../../.runtime/ui-ribbon-code-controls-2026-11-29/reference-rea-summary.json)
- [Ribbon](../../client/ribbon.ts), [code controls](../../client/code-block-controls.ts), [fence planning](../../client/live-code-blocks.ts), [Live Preview](../../client/live-preview.ts)
- [Actual runtime acceptance](../../tools/ribbon-code-scenarios.mjs), [held collection](../../.runtime/ui-ribbon-code-controls-2026-11-29/candidate-13-collected.json), [visual review](../../.runtime/ui-ribbon-code-controls-2026-11-29/visual-review-candidate-13.json)
