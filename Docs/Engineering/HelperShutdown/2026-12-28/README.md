# Background helper shutdown diagnostics

Beads **Slopsidian-b98.9.1 remains in progress**. The original acknowledged-quit hang has not been reproduced or explained. This delivery adds source-bound diagnostics and verifies their strict failure handling; it does not claim to fix the original bug or the separate CLR/renderer failures in Slopsidian-b98.9.

## What changed

The fixture host records accepted nonce requests, ACK flushing, exit requests/returns, window and webContents destruction, and JavaScript process/app quit events. Records retain ordered timestamps and native IDs/counts/visibility, without document text, URLs or renderer evaluation. The two browser runners save those records. The shared parent adds an independent timeline for actual acknowledgement, deadline, process-exit event and owned forced cleanup. JavaScript exit events remain distinct from OS process termination. The ordinary 10-second ACK/exit deadline, drain checks, frame/origin/nonce checks and forced-exit rejection remain in force. No product UI or machine policy changed.

## Verified evidence

Frozen source: `55d009f901ccba5c36b06c53f898dec72e54865a435688f28493af0405b4879a`, 1247 inputs. Five build/check steps; **6223 default tests in 306 modules +49 GitHub-vault tests**; **780 overlapping focused tests**, including 14 new regressions; **103 retained actual hidden UI checks across 6 windows**, zero show/focus. The native/OPFS/cached-read-only hosts exit normally. Eleven original native fixture files remain byte-exact after shutdown; OPFS cleanup and unchanged cached blobs/zero remote downloads pass. Exact recorded process IDs are absent or reused after completion.

The [actual recorded timelines](shutdown-timelines.log) and [machine-readable validation](validation.json) use synthetic, non-sensitive local application fixtures. They are CLI/runtime evidence for test-host infrastructure; there is no new product screen to capture and no deployment/live integration claim. Native desktop validation does not use this browser fixture host, and remains a separate normal-exit regression.

The intentional negative control completed its 13 real application workflows and drain/ACK. Its private wrapper then retained the OS process despite destroyed windows and synthetic code-zero JavaScript exit events. The unchanged parent hit its 10-second deadline and stopped only that owned process. Its actual report remains **failed**, with `forced:true`, `exited:false` and `signal:SIGTERM`. These 13 checks/two windows are separate from the 103 successful normal checks/six windows. This tests the guard, not the cause of the historical incident.

## Original incident and limits

The retained aeb7 source epoch acknowledged quit and recorded both windows closed, then required forced shutdown. Its original log does not show the newly added JS/OS stages, so its native/protocol cause remains unproven. Unchanged current b13 runs, including the original five concurrent workload types, all passed. Six relevant host/protocol/CDP/error/popup modules match the failed epoch byte-for-byte; the complete current application epoch is newer. A passing repeat is not a fix. The original failed report, complete source and prior immutable receipt remain retained (SHA-256 `3836b3cc1d05649e822ba4df3ea383615ae81f6c5868341add03ee24ae4073e7`).

The private tracing wrapper, a corrected Windows file-URL launcher failure, existing-fixture EventEmitter boundary correction, superseded build and actual injected failure are retained separately. No dependency, timeout, signing, security-policy, driver or credential change, commit, push or tracker remote sync was performed. Broader roadmap work and real physical/platform/upstream acceptance remain open.

## Reproduce

From the source checkout with its installed Node/.NET/Electron dependencies, build the matching source before running the browser workflows:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node tools/build.mjs
dotnet build src/RonSijm.Slopsidian/RonSijm.Slopsidian.csproj --configuration Debug --nologo --no-restore
node tools/publish-web.mjs --no-restore
node tools/verify-web.mjs
node --test tests/web-smoke-quit-trace.test.mjs tests/web-smoke-popup-policy.test.mjs tests/offline-shell.test.mjs tests/prepared-shutdown.test.mjs tests/settings-target.test.mjs
node tools/settings-web-smoke.mjs --files-root-menus --output=.runtime/review-quit-readonly
node tools/document-actions-web-smoke.mjs --files-root-menus --output=.runtime/review-quit-opfs
```

Both application runners default to hidden offscreen windows and renderer focus emulation. They do not open a system picker or establish physical OS input/clipboard/screen-reader acceptance. Use fresh output directories. Run the normal checks together with the existing default/focused/native workload when investigating concurrency. The fault injection is deliberately private diagnostic code and is not part of the production host or normal test command. On any recurrence retain both `browserShutdown.quit.timeline` and `quitLifecycle`, the raw host/error logs, source and artifact identities before changing code.
