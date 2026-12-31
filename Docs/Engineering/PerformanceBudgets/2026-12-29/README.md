# Performance budgets — engineering decision and local evidence

Roadmap item: **Slopsidian-5ke.11**. Verified local engineering acceptance, 2026-12-29T01:08:42.072Z. The supported bounds below are regression limits for this reproducible workload.

## Supported contract

Windows x64, at least four logical CPUs and 8 GiB of physical RAM; current pinned
Electron/Chromium runtime. Actual unsigned self-contained portable Release app
and actual standalone Release WASM site served from loopback. Default appearance,
13 core plugins, 5,000 deterministic Markdown notes (8,720,300 UTF-8 bytes), one
2,000-card Canvas and a complete 5,000-row Bases result. No third-party plugins.
The fixture includes nested paths, frontmatter, tags, links and Unicode. Queries
have independent expected complete-inventory counts, including unique/Boolean/
path/tag results. UI result pagination and Canvas virtualization are retained.

At least three cold and three warm runs on each host. Cold means a new process
and fresh app profile; it does not mean flushed OS disk caches. Warm means a new
process using the last cold run's profile. Browser warm runs reconnect using the
actual saved IndexedDB directory handle; the picker boundary must not be called.
Browser fixtures are actual OPFS files, not substituted file API results.

All windows must report zero show and focus events. Every host must exit normally
within the existing ten-second exit gate, without forced termination or unexpected
runtime/diagnostic records. Every original fixture file must remain byte exact.
Neither the native host's original 90-second deadline nor any security policy is
changed. Failed attempts stay failures and retain their logs and source identity.

## Chosen limits and their meaning

| Metric | Limit | Rationale / scope |
| --- | ---: | --- |
| Portable ZIP / uncompressed portable tree | 300 / 600 MiB | Installed runtime plus .NET and packaged assets; actual archive bytes, checked CRCs and uncompressed ZIP entries. |
| Web runtime / full published tree | 64 / 192 MiB | Runtime is one uncompressed copy of every non-map asset, including optional APIs, PDF support and licenses. Published storage includes maps and every gzip/Brotli representation. |
| Native cold / warm full indexed startup | 30 / 20 seconds | Fresh or reused profile through complete metadata index and a real first Markdown editor, including process/backend startup. |
| WASM cold / warm shell | 15 / 10 seconds | Actual WASM host runtime and application shell; vault choice is a separate user action. |
| Browser mount and complete metadata index | 30 seconds | Actual Open/Recent Reconnect click through the full index. Fixture seeding is setup and excluded. |
| Browser cold / warm startup transfer | 30 / 10 MiB | Actual Resource Timing transfer sizes from a frozen loopback static site; warm reuses genuine browser HTTP cache. Not a WAN bandwidth promise. |
| Complete native / browser metadata refresh | 3 / 8 seconds | Full forced index refresh, guarded reads, index application and real UI callback. |
| Query plus bounded UI results | 3 seconds | Each ordinary search query through its completion status and rendered file count. |
| Actual search worker query | 2 seconds | Keeps the production worker timeout meaningful; independent complete-result check. |
| Observed worker / renderer JS heap | 192 / 512 MiB | CDP Runtime.getHeapUsage; completed worker is held alive, not an absolute peak measurement. |
| Owned process working set | 2 GiB | Actual Chromium PIDs plus the native backend; worker threads are included. Sum of per-process peak values is reported separately and is not simultaneous peak memory. |
| Trusted input paint latency p95 / max | 100 / 250 ms | Five real protocol input events, observed through two animation frames; each edit is undone in the actual editor. |
| Markdown / Canvas / Bases render | 1 / 1.5 / 3 seconds | Ordinary view API, complete model and actual DOM readiness; production virtualization/pagination remains enabled. |
| Maximum observed frame gap | 3 seconds | Every observed gap in the measured workload, not a median. |

These are engineering regression limits for this specified supported workload.
They are not a physical-device, OS-cold, third-party-plugin, WAN, mobile-browser,
code-signing or release-distribution SLA. CI records actual runner hardware and
refuses absent/nonfinite/incomplete data. It evaluates every sample; spare fast
runs or a good median cannot excuse a slow one.

The initial unpublished 30 MiB "web code" proposal counted compressed map
representations as code, mixed all storage encodings and reused a publish tree
containing obsolete hashed assemblies. Calibration exposed these scope problems.
The final definition separates runtime assets, source maps, compression storage
and actual startup transfer. The 64/192 MiB limits include the existing optional
Mermaid/PDF runtimes and diagnostic maps; they are not claims about initial-page
download size. Each run now publishes to a fresh owned output and refuses reuse;
earlier shared publications and package outputs remain intact.

The initial unpublished shared three-second metadata-refresh proposal was also
rejected during calibration. Native filesystem reads and guarded File System
Access operations have materially different costs. Instrumented browser probes
on the same 5,000-note fixture observed about 20,014 getFile calls and a 1,175 ms
UI callback before inventory reuse; the later probe observed about 10,005 calls
and a 204 ms callback. The full callback-inclusive refresh was about 6.0 seconds
before reuse and 4.1 seconds afterward. These are diagnostics from different
recorded source epochs, not the final uninstrumented acceptance matrix or a
statistical speedup claim. The selected eight-second browser budget allows
guarded read/IPC cost and host variation; native keeps its separate three-second
limit. Startup, input, query, render and memory limits remain independent.

Browser read-only inventory/document I/O is bounded at 32 in-flight reads. A fatal
read stops new work and drains started readers before the next queued write.
Results and invalid-UTF8 errors retain their sorted order and exact byte hashes.
Parent directory handles are reused only within one metadata pass and their
current path identities are checked before accepting its result. The capable
local browser returns its complete inventory with metadata, and the real WASM
UI consumes that inventory without rescanning. Native, read-only and older-host
fallbacks keep their ordinary paths. Foreign-root metadata is rejected; late
browser UI callbacks cannot replace another selected or read-only vault.

A background revision poll yields when foreground work queues. It stops starting
new reads, drains its current bounded batch, and leaves its prior revision intact
unless the complete scan succeeds. API operations retain their original serial
order; file reads, mutations and vault changes cannot race a partly drained scan
or leapfrog an earlier request. Real read failures still propagate. Explicit
metadata refreshes complete normally. This addresses foreground stalls behind a
multi-second speculative poll without changing the 1.5-second Canvas budget.
During continuous foreground filesystem activity, the automatic index can lag
until a polling pass gets an idle interval. An explicit refresh remains a full
uncancelled scan; a cancelled poll never publishes a partial inventory/revision.

Indexed startup and browser mount include completion of the initial metadata
pass and its callbacks. Refresh timing begins after that readiness boundary,
so it does not accidentally join the tail of startup and request a second pass.

Original native fixture files are checked after all runs. Each fresh browser
profile receives its own exhaustive post-workload byte/physical-identity check;
the last profile is checked again after all warm runs. Every case also checks a
complete exact-version inventory before workload, and each trusted editor edit
is undone without autosaving. The gate requires every one of these byte proofs.

Earlier runs served a mutable development site with Cache-Control: no-store,
so both fresh and reused profiles downloaded about 16.8 MB. Those results do not
measure HTTP cache reuse and are retained as a rejected calibration. The final
measurement explicitly opts into one-hour immutable HTTP caching only for its
fresh marked publication, whose exact byte tree is checked before and after the
matrix. Fresh profiles provide cold transfers; the reused profile provides real
disk-cache transfers. The ordinary development server still defaults to no-store.
This is a declared local cache configuration, not proof of deployed-site headers.

Frame observation now establishes its baseline from the first animation-frame
timestamp, then records consecutive timestamps. Mixing installation-time
performance.now() with a possibly earlier first-frame timestamp produced invalid
negative first samples in a rejected run. No later negative value or large frame
gap is clamped, filtered or excused by the gate.

## Evidence and reproduction

Current code fingerprint: `7490700124c0823eacf00b6459f7a84bb76c3c823cbc6df8822cf294fea40598`. Actual portable ZIP: `fc3fcc828e36dd4841f7a578838d3f2c5638076991585cb45aa53234def044b2`. All 566 gate checks pass across three fresh and three reused profiles on each host (12 app processes). Every app window reports zero show/focus events, every app exits normally, and error audits include teardown. Native originals and every fresh browser profile plus the final reused profile are byte exact.

| Actual local measurement | Observed | Limit |
| --- | ---: | ---: |
| Native complete indexed startup, cold / warm | 5.2–7.8 / 4.4–4.7 s | 30 / 20 s |
| Browser shell, cold / warm | 1.2–1.9 / 1.1–1.3 s | 15 / 10 s |
| Browser full mount and index, worst | 7.94 s | 30 s |
| Complete metadata refresh, native / browser | 0.91 / 4.10 s | 3 / 8 s |
| Canvas render, native / browser | 382 / 557 ms | 1,500 ms |
| Worst trusted input paint latency, both hosts | 57.3 ms | p95 100 / max 250 ms |
| Worst owned working set, including complete rendered views | 1814.7 MiB | 2,048 MiB |
| Browser startup transfer, cold / warm | 15.71 / 6.67 MiB | 30 / 10 MiB |

Default regressions: **6316 passed**, plus **49 GitHub regressions passed**. The actual browser UI integration passes 6 checks, including independent C# tree updates before JavaScript index changes, actual physical file addition/removal, ignored foreign/read-only/lazy snapshots and complete restoration of 105 original files. The negative control changes one copied startup sample to 30,001 ms: the actual CLI exits 1 with exactly that regression; the original report remains byte exact.

This is a local unsigned Release / loopback WASM capture using synthetic data, not a hosted capture, deployment, code-signing, installed/uninstall, third-party-plugin or upstream Obsidian equivalence result. Recorded hardware/software: 13th Gen Intel(R) Core(TM) i9-13980HX, 32 logical CPUs, 127.7 GiB RAM, win32 10.0.26300, Node v24.22.2.

Actual command output ([raw transcript](evidence/cli.txt)):

```text
BUILD typecheck
BUILD build-ui
BUILD publish-web
BUILD verify-web
BUILD package-release
MEASURE native-cold-0 notes=5000
MEASURE native-cold-1 notes=5000
MEASURE native-cold-2 notes=5000
MEASURE native-warm-3 notes=5000
MEASURE native-warm-4 notes=5000
MEASURE native-warm-5 notes=5000
MEASURE browser-cold-0 notes=5000
MEASURE browser-cold-1 notes=5000
MEASURE browser-cold-2 notes=5000
MEASURE browser-warm-3 notes=5000
MEASURE browser-warm-4 notes=5000
MEASURE browser-warm-5 notes=5000
{"status":"passed","source":"7490700124c0823eacf00b6459f7a84bb76c3c823cbc6df8822cf294fea40598","output":"D:\\Source\\RonSijm\\RonSijm.Slopsidian\\Code\\.runtime\\ui-performance-budgets-2026-12-28\\candidate-11\\runtime","checks":566}
```

[Complete report](evidence/report.json), [all gate checks](evidence/budget-verdict.json), [actual artifact inventory](evidence/artifacts.json), [raw default tests](evidence/default-tests.txt), [GitHub tests](evidence/github-tests.txt), [actual UI integration](evidence/browser-snapshot-ui.json), [negative control](evidence/negative-control.json), [retained attempt identities](evidence/attempts.json). Fabricated unit fixtures are explicitly separate from these physical runtime measurements. Rejected attempts were not relabelled or averaged into success.

The full packaging-time source tree (including the earlier documentation) is archived with digest `ac4b85d1d2fdcb7a41f9fc1019a64102ce77bc28e5bb3b7f9b503475028449ca` in the local immutable evidence capsule. The new documentation postdates packaging. The standard LF-normalized executable/core input fingerprint and actual package/published bytes remain exact; do not describe the new whole documentation tree as the original packaging tree.

The existing `.github/workflows/build_main.yml` now builds, measures, enforces and retains the complete evidence matrix. No workflow was dispatched remotely, and no CI/deployment/distribution acceptance is inferred from this local run. The older `tools/release/budgets.json` measurements and manual release gate retain their historical scope; the enforced supported-workload policy is `tools/performance/budgets.json`.

Reproduce from the Code root on Windows with Node 24, .NET 10 and the pinned Electron runtime installed:

```powershell
node tools/run-performance-budgets.mjs --out=.runtime/performance-new-run
node tools/check-performance-budgets.mjs --report=.runtime/performance-new-run/measurement/report.json --out=.runtime/performance-new-run/rechecked.json
node tools/test.mjs
node --test tests/github-vault.test.mjs
```

Choose a fresh output directory each time. Builds, processes and windows stay hidden/offscreen. The browser uses genuine OPFS handles with only a declared picker-return boundary; warm reconnect never invokes it. Explicit `--calibrate --notes=100 --cold-runs=1 --warm-runs=1` runs are labelled calibration and cannot pass this full-workload gate. No security policy, foreground permission, native smoke deadline or normal-exit limit was relaxed.

The harness uses the [DevTools Runtime protocol](https://chromedevtools.github.io/devtools-protocol/tot/Runtime/) through owned local sessions. Temporary command promises are retained until their result is decoded, then removed; actual inspector forced-GC and real-browser lifecycle probes verify this independently.


No product screen is added by this engineering/CLI feature. Actual measured CLI
output and full JSON runtime evidence are the meaningful feature evidence.
Synthetic fixture, loopback/local runtime, unsigned portable payload, no remote
deployment or upstream Obsidian comparison. Existing broader deployment,
performance optimization, cross-platform and quit-hang issues retain their scope.
