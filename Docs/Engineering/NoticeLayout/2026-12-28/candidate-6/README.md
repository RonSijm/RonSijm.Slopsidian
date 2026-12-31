# Notices alongside active dialogs

Beads `Slopsidian-v16.14.20`, under the still-open contextual-menu parent. All captures use actual local application windows, hidden/offscreen/unfocused throughout, representative synthetic notes, and clearly labelled public Notice/Modal fixtures. No recovery event is fabricated. This is local runtime evidence, not deployment or third-party integration evidence.

A document owns one live notice region. When an app Modal or native dialog opens, that same region moves into a separate scrollable shelf in the active dialog. It returns to the underlying dialog or ordinary window location when the dialog closes. Messages, literal text, fragment handlers, timers and roots are retained; notices are not cloned, suppressed or expired early to clear the controls. With no notices, dialogs retain their ordinary layout.

The actual main/popup tests cover default dark/light, 420px and short windows, nested app/native dialogs, native opening order differing from DOM order, real pointer/keyboard notice actions, focused input value/selection, setMessage/hide/expiry, a persistent burst, iframe realm identity and actual popup retirement with a pending timer. Source sessions, saved documents, CodeMirror documents/selections/Undo/history, pins/groups/recents, independent drafts and a retained pane/frame stay exact until deliberately restored and closed for cleanup. Read-only storage uses labelled synthetic public inspector dialogs; its disabled file-write contract is not bypassed. All original file/configuration bytes and owned fixtures are checked separately.

Source fingerprint: `437df47eab3538a97af53e25654f6d1fc3dea9fd7883bc8c0667029b502bda3c` (1206 inputs). All five existing typecheck/UI/native/WASM/published-web build checks pass. Runtime: 78 UI checks, including 24 notice-specific checks, across 6 actual hidden windows with zero show/focus events. Final full/focused test totals, file checks, recorded-process audit and independently rehashed source/products are in the immutable validation receipt.

## Reproduction

From the Code checkout, put the bundled `.runtime/dotnet` SDK on PATH, build the existing UI/native/published-WASM targets, then run `node tools/smoke.mjs --notice-layout`, `node tools/document-actions-web-smoke.mjs --notice-layout --output=<fresh directory>` and `node tools/settings-web-smoke.mjs --notice-layout --output=<fresh directory>`. Set `SLOPSIDIAN_SMOKE_FOREGROUND=0`. Each workflow uses a fresh synthetic vault/profile or genuine OPFS mount and restores original owners, bytes, preferences and configuration before acknowledged shutdown.

Run the 298 modules in `tools/default-test-files.mjs` with `node --test --test-concurrency=1`, plus `tests/github-vault.test.mjs`. Focused regressions: notice-layout, picker-modal-polish, modal-focus and settings-controller tests. The source-bound runner and preserved unsuccessful attempts live in `.runtime/ui-notice-layout-2026-12-28`; Beads remains the work queue.

## Scope and limits

This closes the measured notification overlap in the local app. The retained default 1.15.1 bundle is not a fresh latest-upstream runtime comparison. Broader menu/private/platform/reference parity and Files/workspace work remain open. No OS picker, physical clipboard or external application is used. Current tested Chromium runtimes support connected `moveBefore` and preserve notice iframe realms; the fallback in older engines retains the original nodes/text/handlers, while iframe navigation behavior there is not claimed verified.

## Actual application states

**Before: actual main-window notifications cover the Move chooser actions.**

![Before: actual main-window notifications cover the Move chooser actions.](images/before-before-main.png)

**Before: the actual popup has the same overlap.**

![Before: the actual popup has the same overlap.](images/before-before-popup.png)

**Native default dark: actual Move chooser actions remain above a separate scrollable notice shelf.**

![Native default dark: actual Move chooser actions remain above a separate scrollable notice shelf.](images/native-main-dark.png)

**Nested public Modal: the original interactive fragment/frame notification moves into the top dialog without recreation.**

![Nested public Modal: the original interactive fragment/frame notification moves into the top dialog without recreation.](images/native-nested.png)

**The actual command palette uses a native top-layer dialog, with notices inside that layer.**

![The actual command palette uses a native top-layer dialog, with notices inside that layer.](images/native-native-dialog.png)

**Synthetic native inspector above the actual command palette: opening order, rather than DOM order, owns the shelf.**

![Synthetic native inspector above the actual command palette: opening order, rather than DOM order, owns the shelf.](images/native-native-top-order.png)

**Native default light: updated literal notice text remains readable below dialog actions.**

![Native default light: updated literal notice text remains readable below dialog actions.](images/native-light.png)

**Native at 420px: actual Move chooser controls and notice shelf remain inside the viewport.**

![Native at 420px: actual Move chooser controls and notice shelf remain inside the viewport.](images/native-narrow.png)

**Synthetic public inspector in a 720×420 window: the shelf scrolls independently of the dialog controls.**

![Synthetic public inspector in a 720×420 window: the shelf scrolls independently of the dialog controls.](images/native-short.png)

**Twelve persistent synthetic notices retain their nodes and full text; this capture scrolls to the last queued messages.**

![Twelve persistent synthetic notices retain their nodes and full text; this capture scrolls to the last queued messages.](images/native-burst.png)

**Actual popup in default dark: its own Move chooser and notice shelf use the popup document.**

![Actual popup in default dark: its own Move chooser and notice shelf use the popup document.](images/native-popup-dark.png)

**Actual popup in default light: the same fragment/frame notice survives dialog open/close.**

![Actual popup in default light: the same fragment/frame notice survives dialog open/close.](images/native-popup-light.png)

**Actual popup at 420px: actions remain reachable alongside its own scrollable notices.**

![Actual popup at 420px: actions remain reachable alongside its own scrollable notices.](images/native-popup-narrow.png)

**Synthetic inspector after all notices are explicitly hidden: ordinary notice-free dialog layout returns.**

![Synthetic inspector after all notices are explicitly hidden: ordinary notice-free dialog layout returns.](images/native-empty.png)

**Genuine writable OPFS mount: actual Move chooser and notice shelf in default dark.**

![Genuine writable OPFS mount: actual Move chooser and notice shelf in default dark.](images/opfs-main-dark.png)

**Genuine writable OPFS mount at 420px: principal controls stay clear of notices.**

![Genuine writable OPFS mount at 420px: principal controls stay clear of notices.](images/opfs-narrow.png)

**Genuine writable OPFS popup at 420px: document-owned shelf and controls remain separate.**

![Genuine writable OPFS popup at 420px: document-owned shelf and controls remain separate.](images/opfs-popup-narrow.png)

**Cached read-only mount: a labelled synthetic public inspector exercises the shared Notice/Modal API; no file-write action is enabled or forced.**

![Cached read-only mount: a labelled synthetic public inspector exercises the shared Notice/Modal API; no file-write action is enabled or forced.](images/readonly-main-dark.png)

**Cached read-only mount at 420px: the same synthetic inspector preserves its editable UI draft without writing a note.**

![Cached read-only mount at 420px: the same synthetic inspector preserves its editable UI draft without writing a note.](images/readonly-narrow.png)

**Actual cached read-only popup at 420px: public inspector and notifications stay in their own document.**

![Actual cached read-only popup at 420px: public inspector and notifications stay in their own document.](images/readonly-popup-narrow.png)


Final same-source tests: 5883 default +49 GitHub tests, 77 focused tests, 78 hidden UI checks (24 notice-specific), 6 windows with zero show/focus. All default/GitHub/focused tests pass without skips or cancellations. Eleven post-shutdown native seed-byte checks and genuine OPFS original inventory/owner/configuration checks pass.
