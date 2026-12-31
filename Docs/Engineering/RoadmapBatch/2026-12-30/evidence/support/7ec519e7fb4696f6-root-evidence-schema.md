Prepared tooling only. No collection, final Docs, receipt, issue closure or current-runtime acceptance has been performed by this preparation task.

Run only after Root supplies terminal gates/results, accepts each runtime cohort and inspects the selected images. Both commands may be run from `Code`; `--root` is explicit in the examples. Collection performs all checks before the first final-Docs write, creates the exact fresh directory with no overwrite, verifies copied logical inputs again, and writes its receipt last. An interrupted or failed collection can leave an incomplete directory without a receipt; the tools do not delete, reset, repair or overwrite it.

```powershell
node .runtime/roadmap-next-2026-12-30/collect-root-evidence.mjs --root=. --config=.runtime/roadmap-next-2026-12-30/root-evidence-config.json --collect
node .runtime/roadmap-next-2026-12-30/verify-root-evidence.mjs --root=. --docs=Docs/Engineering/RoadmapBatch/2026-12-30 --receipt-sha256=<hash-recorded-from-collector-stdout>
```

The verifier prints one JSON summary and does not write anything. Its only subprocesses are fixed read-only Git commands. It does not execute CLI arguments, scripts, regexes or source snippets supplied by configuration. Copied `tools/verify-root-evidence.mjs` and `root-evidence-lib.mjs` also run with `--root=<Code>`. The external receipt hash is required; a receipt cannot authenticate its own mutable hash.

Supply one UTF-8 JSON object with the fields below. All ordinary input paths are relative to Code or absolute paths within Code. Root must supply exact expected values read from the actual retained results; nulls/placeholders are invalid. The template is intentionally marked unready.

- `schemaVersion: 1`, `readyForCollection: true`, `docs: "Docs/Engineering/RoadmapBatch/2026-12-30"`, `title`, `scope`, and `reproduction` are required. The scope must describe the delivered root batch and distinguish bounded evidence from unfinished parent contracts.
- `source`: `{model, fingerprint, inputs, archive, archiveReceipt, archiveSha256}` binds the final candidate. The model's complete ordered input list is hashed, the entire live source is checked before and after validation, and every source ZIP member is independently checked for CRC32, raw SHA256, normalized SHA256, size and membership against both source model and raw receipt. The source ZIP is copied to Docs.
- `before`: `{model, fingerprint, inputs}` binds immutable before evidence. Its fingerprint must match the pinned original Git baseline and the preceding receipt. Before/current collector revisions may differ; do not claim identical probes unless separately proved.
- `gates.commandGroups`: array of `{file, steps:[{label,log,args}]}`. Each file must be a terminal ordered normal-command journal; labels/order, exact argument arrays and every exit code0 are checked. The required labels are `typecheck`, `debug-build`, `focused-tests`, `github-tests`, `default-tests`, `package`, `publish-web`, `verify-web`, each exactly once. Group order is preserved; the tool does not invent a cross-group execution timeline.
- `gates.typecheckLog`, `debugLog`, `verifyWebLog`: must reference those same command records. TypeScript output must be empty; Debug must state success/0errors; Web verification must state standalone WASM verification.
- `gates.tests`: exactly `{id:"default"|"github"|"focusedOverlapping",log,expected:{tests,pass,fail,cancelled,skipped,todo}}` for each suite. Each must have one complete terminal summary, all tests passed and no failure/cancel/skip/todo. GitHub's exact arguments must include `tests/github-vault.test.mjs`, which must be absent from the source-bound default list. Only default+GitHub counts are added; focused counts remain overlapping.
- `package`: `{manifest,portable,stage,stageCore,webCore,members}`. The ordinary release manifest must bind the final core fingerprint with `sourceUnchangedDuringBuild:true`; portable hash/name/member count must agree. CRC and every portable member are compared with every actual staged file, with no extras or missing members. Both served-stage and WASM core catalogs bind the same final source. The large portable ZIP/stage are independently checked in place and recorded as external hashes/member inventory; they are not copied to Docs.
- `cohorts`: array described below. Required coverage is Advanced before+current/native+OPFS+readonly, folding current/native+OPFS, and Bookmarks current apps+restart+epochs/native+OPFS+readonly. Optional current Files proofs use family`files`. Failed reports cannot contribute acceptance. Distinct scopes are kept separate.
- `unitEvidence`: include IDs`folding-readiness` and`cache-rebuild-queue`, each `{id,report,reportSha256,assertions,logs:[{file,expected:<complete test counts>}],sourceFiles:[{file,sha256,normalized?,currentPath?}]}`. Preserve exact baseline copies, report, failed red log and passing green log; both outcomes must be present. `currentPath` requires that the frozen source bytes still equal the retained copy. Add any command/TSC/diagnostic logs to `attachments`; intermediate evidence remains labelled as such if it is not the final candidate.
- `privateDeliveries`: include IDs`bookmarks`, `files`, `bases`, each `{id,scope:"private",description,sourceFingerprint,manifest,sha256,directory,files,entriesPointer,pathKey,hashKey,bytesKey}`. Example manifest fields are`entriesPointer:"/files",pathKey:"path",hashKey:"sha256",bytesKey:"bytes"`. The entire private manifest and every declared durable private file are hash/size checked; they remain original external Docs bindings. These runs/test counts never become combined current acceptance. Mention retained private full-gate failures in the description where applicable.
- `contracts`: array `{issue,file,sha256,pointer,status}`. Each immutable full raw tracker snapshot is copied without truncation; the selected issue's ID/status and nonempty description are checked. `pointer` selects the issue object (for example`/0` for an array).
- `dispositions`: array `{issue,status,verification,scope}`, with each ID/status bound to a full contract snapshot. `Slopsidian-v16.15.6` and`Slopsidian-dej.19` must remain`in_progress`. The tools never close or mutate a ticket.
- `remaining`: array `{issue,description}`. Include the unimplemented config-folder override for Settings and incomplete dynamic-reference source rewrites for Bases. Files/Bookmarks/folding dispositions must be supplied by Root after final acceptance.
- `images`: selected principal captures only, each `{cohort,source,target,sha256,caption,reviewed:true,inspection,capturePointer}`. The cohort must be accepted; its JSON pointer must contain the exact source capture path. PNG bytes/hash/dimensions are checked. Target is a simple unique filename ending`.png`. Root's inspection text must state actual readability/clipping review; the tool does not pretend to inspect images. Captions must identify synthetic local host/state and before/current scope. These are the only image payloads copied into root Docs.
- `excluded`: nonempty array `{id,reason,files:[...]}`. Enumerate all known failed/abandoned attempts, including reports, errors and teardown journals. They are durably copied as diagnostics and never contribute runtime acceptance. A failed/intermediate cohort cannot be relabelled accepted through this list.
- `attachments`: explicit paths for additional source-bound collectors, original component evidence, repro instructions, teardown/command journals and other relevant small files. The tool does not recursively copy arbitrary caches or user data.
- `externalLogs`: exact allowlist`[{path,bytes,sha256}]` for owned host error JSONL files outside Code (for example a browser fixture's existing Temp profile). The path must be absolute and end in`.jsonl`; its hash/size must agree. The accepted session's raw`ERROR_LOG` entries must exactly match its error-audit native paths. These raw logs are copied to Docs and the verifier thereafter reads their copies. No other external data paths are accepted.
- `git`: `{baseline:".runtime/roadmap-next-2026-12-30/baseline.json",status:".runtime/roadmap-next-2026-12-30/before-git-status.z"}`. The verifier checks HEAD`f479a9f71551fdf40c50218e08dd44b943d55e3b`, empty index and all2,803 original dirty-status entries retained. It rechecks the pinned preceding settings-deletion receipt`859831dfe36dc965c5c369a3a6c76b052c9ab51c93d285daa3ce7c2b4b470c6c` plus its28 retained receipt hashes,29 in total.

A cohort has this shape:

```json
{
  "id": "advanced-current",
  "family": "advanced",
  "scope": "current",
  "report": ".runtime/roadmap-next-2026-12-30/ACTUAL-RUN/report.json",
  "sourcePointer": "/sourceFingerprint",
  "reviewed": true,
  "reviewNotes": "Root supplies the actual accepted logical scope and known limitations.",
  "assertions": [{"pointer": "/before", "equals": false}],
  "hosts": [{
    "id": "native",
    "pointer": "/hosts/native",
    "checksPointer": "/hosts/native/checks",
    "checks": 0,
    "assertions": [{"pointer": "/hosts/native/externalFetches", "equals": []}],
    "session": {
      "pointer": "/hosts/native/session",
      "file": ".runtime/roadmap-next-2026-12-30/ACTUAL-RUN/native/session/session.json",
      "log": ".runtime/roadmap-next-2026-12-30/ACTUAL-RUN/native/session/host.log",
      "windows": 0
    }
  }]
}
```

The displayed0counts are intentionally invalid placeholders, not proposed results. Every host needs its real positive check/window counts. JSON assertions use exactly one of`equals`or`length`, with standard JSON pointers. They bind actual semantic outcomes, not only a top-level passed label. Add all other required hosts. A single-host folding report can use`pointer:""`, `checksPointer:"/checks"`, `session.pointer:"/session"`; its three actual cases are the check entries. The standalone session JSON must exactly match the embedded final session, pass its final error audit (with exact individually declared expected diagnostics only), prove normal unforced shutdown/zero exception-console-dialog arrays, and match the raw strictly hidden window log through closure of every window. Browser quit drain/ack/exit timeline must also be terminal and successful.

Root still needs to provide: final candidate/gate counts and command arguments, accepted runtime report/session/log paths with semantic assertions and exact counts, all owned external error-log paths/hash/bytes, three private manifest bindings, immutable contract/disposition snapshots, all excluded-attempt files/reasons, and selected images with actual inspection notes. Preparation never substitutes guessed names/counts or fabricated pass statuses for these inputs.
