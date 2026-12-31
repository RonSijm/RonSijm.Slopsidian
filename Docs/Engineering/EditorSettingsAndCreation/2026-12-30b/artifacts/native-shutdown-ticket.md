Observed real failure in the source-bound hidden native adapter restart validation, C3 91560f21fd8605fed5c50deee8870e7d4b8089d087dc9f21ccd5c08a04b5c583/1389. The fresh restarted app passed independent raw UTF-8/BOM, Vault/configuration and owner checks, then its launcher did not exit within the unchanged strict10000ms normal shutdown gate. The main window closed and the backend logged its shutdown request; no actor or root cause is established. The helper forced owned cleanup, so this cohort is failed and excluded from acceptance.

The same unmodified artifact subsequently passed an isolated managed-observer diagnostic (current/restart shutdown394.3/238.8ms), but attaching the observer introduced delay and may perturb a race. This passing repeat does not resolve or replace the failure. Kernel-observer exit intervals with a1601 ExitTime sentinel are not exact exit timestamps. Exact actor identity/absence, raw stdout/stderr/error journals, request/nonce events and source hashes are retained. The earlier PowerShell observer was blocked by the ordinary script policy and was not bypassed; the replacement uses the existing SDK without machine/security changes.

Bounded structural hypothesis only: independent outer normal-close and stopBackend10000ms budgets span serial renderer-close/backend-drain/app.quit stages while the managed HostOptions shutdown budget is5000ms. Capture stage/exit-event identity and elapsed times without an observer-attach delay to distinguish launcher, backend and descendant exit; do not infer cause from this structural reading.

Failed report: D:\Source\RonSijm\RonSijm.Slopsidian\Code\.runtime\continuation-adapters-2026-12-30b\.runtime\apps-3\report.json
SHA256 c81c507f3703041ab9319bcc0c5942f80e04704a04227449c3a6766277577483
Noncausal diagnostic: D:\Source\RonSijm\RonSijm.Slopsidian\Code\.runtime\continuation-adapters-2026-12-30b\.runtime\native-exit-diagnostic-2\report.json
SHA256 8d14623fe387bedca519bd734399350ee70c922096c565b85ba1ab721c798494
Source/timeline finding: D:\Source\RonSijm\RonSijm.Slopsidian\Code\.runtime\continuation-adapters-2026-12-30b\.runtime\native-shutdown-finding-c3.json
SHA256 327bed3f42c4f0d51af36b85fffe058386ca7960442cb9f1ddb7ccb2ebe02179

Durable batch guide is planned at Code/Docs/Engineering/EditorSettingsAndCreation/2026-12-30b/README.md. Slopsidian-6rz.5.2.5 remains in progress until its actual normal-shutdown acceptance is satisfied. Existing browser-only shutdown issue Slopsidian-b98.9.1 retains its separate host/epoch and is not presumed to have the same cause.
