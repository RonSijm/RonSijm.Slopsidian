# Graph popout resize failure and investigation

These are actual failed local application runs with disposable synthetic data.
They are retained as failure evidence, not successful validation or deployment
evidence. The source fingerprint for these originals is
`e2664eaf0e8c6979fc8818a9ef0b250c82f62c22c2daed851ffd4bf338baeba2`.
The tracking issue is `Slopsidian-v16.14.3.1`.

The [original failed report](candidate-4-failed.json) and
[persisted error audit](candidate-4-errors.jsonl) record a real
`ResizeObserver loop completed with undelivered notifications.` error.
The banner then covers the source pane's Back button, so the next trusted
hit-target assertion fails. Original editors, notes and layout were preserved.
Native and OPFS passed at that source, but this read-only failure prevented
acceptance. Its error was never ignored or dismissed to obtain a pass.

![Original failure banner covering navigation, synthetic cached read-only fixture](candidate-4-banner.png)

The [reproduced report](reproduced-failed.json),
[error audit](reproduced-errors.jsonl) and
[per-realm recorder snapshot](reproduced-observers.json) retain a second failure
at cycle 3 under two isolated concurrent hidden hosts. Observer 111 was created
by GraphPane in the main realm and observed a connected Graph in a live foreign
`about:blank` popup. It delivered at `1798396396535`; the recorder saw the error
at `1798396396553`. It was the only recorded observer to deliver within 40 ms.
The current CodeMirror scrollers still belonged to their live main document
and had no nearby callbacks. This trace narrows the failing path to Graph's
inline responsive resize during popup initialization; it does not establish a
disposed editor or a sustained CSS oscillation. The error appears in main's
audit before the next navigation check after popup cleanup.

The source fix binds Graph's ResizeObserver to its content document and
coalesces responsive layout writes into that window's animation frame.
Moving the same Graph pane rebinds its observer and cancels its old frame.
Callbacks and frames refuse disposed, adopted, disconnected, closed or discarded
owners. Cleanup disconnects the observer and cancels pending work. Seven
regressions exercise the actual GraphPane lifecycle through DOM boundaries.
The source fix and successful validation, when available, are described in the
[final collection](../candidate-6/README.md); the originals here remain failed.

The diagnostic uses `tools/resize-observer-diagnostic.mjs` in a private copy of
the read-only runner. The hook records callbacks without changing their
arguments or return values; a separate window error listener snapshots the
observer/delivery inventory when the real error occurs. A bounded loop calls
the existing actual history-branch scenario and keeps every error fatal.
The private reproduction command was:

```powershell
node .runtime/ui-history-branches-2026-12-27/resize-direct-readonly.mjs --history-menus --output=.runtime/ui-history-branches-2026-12-27/resize-direct-c4-stress-b
```

Run the same command concurrently with another distinct output directory to
reproduce the retained scheduling conditions. Another pre-fix host completed
40 cycles without an error, and earlier 12-cycle instrumented runs also passed;
those passing retries were not accepted as a fix. The early reload diagnostic
attempts separately aborted in-flight boot resources and are not clean runs.
All hosts stayed hidden and unfocused. Diagnostic captures do not establish
physical window, OS input or latest-upstream equivalence.

Candidate-5's complete regression subsequently failed two native fixture
startups, while its Graph/menu tests and 160 additional resize stress cycles
passed. The [selected original failure excerpts](native-port-failed-excerpts.json)
retain both Kestrel `SocketException (10013)` errors and the complete raw TAP's
hash: 5535 tests, 5533 passed, two failed. This candidate was not accepted.
Beads `Slopsidian-v16.14.3.2` tracks the separate Node-probe/Kestrel-bind gap in
the native test helper. The helper now lets Kestrel allocate its socket and
waits for its actual bound nonzero loopback endpoint. It keeps token protection,
strict native exit/cleanup assertions and the readiness deadline. No Windows
socket policy changed, and failed test operations are not automatically retried.
All 56 focused helper/file/metadata tests passed after that fix. The final
candidate-6 collection binds the subsequent complete validation to both fixes.

Final candidate-6 source
`671a3756df667981ad9f75a6ce5f9670384b92c12ec89a7a992a5453eb778fcc`
passes all five build/check steps, 5536 default tests across 280 modules and
49 GitHub tests, with no failures, cancellations, skips or todos. Its clean
application collections pass 69 native, 15 OPFS and 15 cached read-only checks.
Two further concurrent read-only diagnostic hosts each complete 40 full
history/Graph popout cycles. Every popup has error recording installed before
Graph construction or CDP attachment; all 80 actual Graph observers deliver in
their own document, with zero main or popup errors. Their 82 native windows
remain hidden/unfocused with zero show/focus events. The early-error check
therefore also rules out merely moving an error into an unmonitored popup.

The seven Graph lifecycle regressions fail against the exact candidate-4 Graph
input as an intentional negative control and pass with the fix. Candidate-5 to
candidate-6 changes only `tests/host.mjs` and `tests/host.test.mjs`; product source
is otherwise unchanged. The final source, complete validation, reviewed captures
and retained failed/diagnostic attempts are bound in the independently verified
history-branches receipt. These local runs do not establish exhaustive custom
provider, physical-platform or fresh upstream equivalence.
