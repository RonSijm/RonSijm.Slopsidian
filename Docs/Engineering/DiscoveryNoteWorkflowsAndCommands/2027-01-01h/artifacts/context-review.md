# H combined UI setup: bounded static review

Verdict: no blocking compatibility finding in the exact files below after the listed corrections. This is a source and no-launch review, not runtime acceptance. No application, browser target, host server, build, full suite, tracker or Main source mutation was started by this review.

| Reviewed file | Bytes | SHA-256 |
| --- | ---: | --- |
| `../ui-context.mjs` | 12719 | `f4af33603b073c7705d2520328cf3d7a825ac7441a97e9c2a50009f903fa9df1` |
| `../run-ui-batch.mjs` | 9730 | `9ce0f9aaa9c680872be56ac7ba9948ac136517da1dd340122318a6c8e06a4278` |
| `../offline-status-ui.mjs` | 7401 | `f2362753ede5cc470badf10ffce4db8bd36494d8bd6b6ab4dab0a6f5d02d87fb` |
| `ui-cases.mjs` | 33279 | `ee30f18dde9109e932b89fd634e991f8a3a6a190f0d58115601216653a18f1d8` |
| `UI-INTEGRATION.md` | 5604 | `3b0a1c535e586df54d6b4c1f412c4fd5d82189b782c42d5d4bef72686de3aa12` |

The provider names, real popup return value, current page/session access, scalar result serialization, known `expectedFiles`, configuration field subsets and deferred `afterRestart({page,session,capture,witness})` callback agree with the frozen note hook. The runner merges the one global configuration seed and performs one shared restart per provider. The callback receives the fresh handles, while file verification compares independently known bytes and checks the complete non-configuration inventory. Popup setup accesses the actual opener App and retains target/window-name/opener-token checks; it does not inject a fake global App.

Concrete corrections reviewed in these final bytes:

- Context line 14 normalizes string and Uint8Array inputs to Buffer before byte counts, hashing, fixture writes and base64 transport.
- Context lines 21–27 await autosave suspension and create/persist the new launch epoch before launching. A rejected launch collects its own `session.json`; it cannot replace the previous passed epoch's report. Abort updates the exact current row.
- Runner line 36 compares the required core configuration keys rather than rejecting unrelated real defaults such as Daily `autorun:false`.
- Context lines 30–35 check the exact popup restore result, finish its controller/error audit and disconnect both sockets. Main close retains the original hidden-session shutdown and error gates.
- Context lines 18–20 retain exact approved diagnostic IDs, complete records and receipts. Reconciliation adds only an inherited approved record actually read by the new scope, verifies full record equality, and leaves unexpected records for the existing strict audit. It neither deletes journals nor approves a message pattern. Popup diagnostics explicitly disclose when they use the real shared opener service instead of a separate physical journal.

The actual helper signatures were checked in `tools/settings-target.mjs`, `tools/performance/cdp.mjs`, `tools/performance/browser-fixture.mjs`, `tools/cached-github-fixture.mjs`, `tools/error-log-audit.mjs` and the existing hidden-session helper. Popup `command` is a valid `send` adapter; the page methods keep their original center-checked click and command budgets. Genuine OPFS reconnect preserves the existing fixture rather than reseeding it. Cached-readonly mounting uses the real cache provider; unchanged cached blobs and zero API/raw counters are still required at each normal close. The original strict unforced 10-second shutdown, zero show/focus and final teardown audit remain required.

The offline-status hook is limited to the genuine OPFS provider and says so. Its three current states use the real Notice API with the explicit existing 20-second lifetime, no CSS injection or Notice dismissal. It observes natural removal, compares the editor/source/selection/history/saved-document identities, and checks the main/Notice/offline-row geometry and header hit target. Its light/narrow, expanded row and dark/wide captures still require actual image inspection. A failure is retained and propagated to the owning session abort; it is not replayed.

Checks performed with the existing GitNexus Node executable:

- `node --check`: all four reviewed `.mjs` files passed.
- Safe imports: the context factory and both hooks exported their expected functions; no run function was invoked.
- Runner invoked without `--run` with a temporary two-hook manifest containing the frozen note hook and offline hook: exit 0, `prepared-no-hosts`, native/OPFS/cached-readonly selected, 16 merged seed files / 1165 bytes, the five required core plugin IDs. The temporary manifest was removed. No runtime/proof was supplied and no actor path was entered.

Limits: the other feature hooks and final combined manifest were not substituted into this two-hook dry check. Their requirement conflicts and exact dependency pins must pass the runner's ordinary final preflight. This review does not prove a runtime source epoch, feature behavior, fresh restart, visual readability, actor absence or shutdown outcome; those remain the single authorized combined run and its preserved raw evidence. No additional framework, deadline relaxation, input retry or acceptance waiver is proposed.
