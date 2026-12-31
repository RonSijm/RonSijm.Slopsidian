# Final H checkpoint collector v3

This is the separate, unexecuted v3 evidence collector. The original `collect-batch-checkpoint.mjs` and `COLLECT-BATCH-CHECKPOINT.md` remain unchanged. Root owns review and invocation. The collector launches no app, test, build, package, Git, Beads or receipt operation and writes only a new durable documentation folder after validating all evidence.

Destination remains:

`Code/Docs/Engineering/DiscoveryNoteWorkflowsAndCommands/2027-01-01h`

An existing destination is refused. No failed attempt, raw report, helper or image is overwritten. Metadata changes do not require new assets, a full test repeat, or another UI run. The user’s boundary is to finish the current batch, then pause; collection does not authorize new work or tracker closures.

## Final-source invocation

Run only after Root’s final candidate3/runtime3/packageproof3, terminal actual UI and assigned image inspections are complete. From `Code`, Root may first run the non-collecting syntax check:

```powershell
& 'C:/Users/Ron/AppData/Local/Programs/GitNexus/node.exe' --check '.runtime/roadmap-continuation-2027-01-01h/collect-batch-checkpoint-v3.mjs'
```

Example invocation using the authoritative final source (replace the illustrative run/review paths with the actual passed cohort and completed review):

```powershell
& 'C:/Users/Ron/AppData/Local/Programs/GitNexus/node.exe' '.runtime/roadmap-continuation-2027-01-01h/collect-batch-checkpoint-v3.mjs' `
  --run=ui-batch-h-5 `
  --review='D:/absolute/path/to/completed-final-h-image-review.json' `
  --expected-source=2abde61dd4df3eec50dd3df770831f5d5fdda80dfe1083d70656f1347f26e8e8 `
  --runtime='.runtime/roadmap-continuation-2027-01-01h/runtime-hosts-3.json' `
  --proof='.runtime/roadmap-continuation-2027-01-01h/runtime-package-verification-3.json' `
  --bridge='.runtime/roadmap-continuation-2027-01-01h/activation-source-bridge.json' `
  --validation='.runtime/roadmap-continuation-2027-01-01h/activation-validation.json' `
  --affected-command='.runtime/roadmap-continuation-2027-01-01h/activation-main-1-command.json' `
  --affected-log='.runtime/roadmap-continuation-2027-01-01h/activation-main-1.log'
```

This is not a claim that h5 passed or that validation/build metadata already exists. The script’s final fingerprint is a required argument, not a guessed constant. It derives the candidate directory, source catalog, source archive record and ZIP paths from the supplied runtime. It obtains the final affected-test count and command from Root’s activation-validation; no total is guessed. All artifact arguments must belong to this exact Code checkout.

## Authoritative source and activation schema

The full-suite source is `e4976e18196190ac386590227caba81bdfcfe2179e9375134e8722baa41ba234`. It retains the actual 20,511 default and 56 GitHub passing tests and raw command/log/source archive provenance. These results are never relabelled as a new full suite on final source.

The cancellation intermediate is `962c94d32c05f259ea352d18d8b21b6c6bac38a7070726350080107ba4334367`, with its existing two-path bridge, 25 affected tests and candidate2 archive/runtime proof. The collector independently verifies those two raw changes and preserves the exact prior bridge bytes.

Root’s final `activation-source-bridge.json` is checked using the supplied authoritative schema:

- `beforeFingerprint`: the full-tested e497 source.
- `previousFingerprint`: the cancellation intermediate 962c source.
- `sourceFingerprint` and `sourceInputs`: the actual final catalog.
- `changed`: complete C1-to-final raw entries `{path,before:{sha256,bytes},after:{sha256,bytes}}`.
- `amendmentPaths`: the activation-only path set from 962c to final.
- `unchangedRawInputs`: recomputed from actual archives, not trusted as a boolean.
- `previousBridge`: exact `{path,sha256,bytes}` for the cancellation bridge.
- `fullSuite`: the actual old-source 20,511/56 commands and source.
- `currentSourceFullSuiteClaimed:false`.

The collector recomputes all before/after SHA/byte tuples from all three source archives. It does not hardcode the expected five total paths, three activation paths, 1,438 identical inputs or final input count, though Root’s current authoritative promotion reports those values. Current Main must equal the final archive in every raw input and the complete normalized core model.

The aggregate promotion3 keeps its original baseline `beforeFingerprint`; this is intentionally **not** interpreted as e497. The collector finds its final `activationAmendment` by the actual final source and checks that nested block’s `beforeFingerprint:962c`, final source, exact activation paths and frozen packet descriptor. It retains all previous promotions and cancellation history.

`activation-validation.json` uses the existing Root validation shape: `sourceFingerprint`, `sourceInputs`, `priorFull` with the old full-suite counts/source and `currentSourceFullSuiteClaimed:false`, `currentAffected:{tests,passed,failed,command}`, and `currentPreflightAndBuilds`. The exact affected command JSON must equal `currentAffected.command`; it must report final source, success, a null signal and the exact Code working directory. Every literal referenced test file must exist, so Node’s acceptance of a missing test glob cannot become a passing gate. The raw affected log must have that exact test/pass count and zero failure/skip/cancel/TODO. Final preflight/build command records and logs must match Root’s final candidate and validation. If Root’s finalized metadata uses a different schema, make a metadata-only collector amendment after inspecting it; never guess or weaken the source/gate checks.

## Actual UI, diagnostics and inspection

Only a terminal `passed` actual report on the final source is accepted. All native, genuine OPFS and cached-readonly providers and all four scoped H lanes must be present. Positive lanes require their passed final-source raw feature report; explicit zero-case provider exclusions remain zero cases. Each provider has exactly two normal sessions and the one Root-owned shared restart. Source/session/feature/capture identities stay attached to that exact cohort.

The original strong gates remain: normal measured exit below 10,000ms, no force/deadline hit, browser acknowledgement when recorded, empty exception/console/dialog/controller error arrays, exact expected diagnostic identities/messages/stacks only, final-teardown journal audit, complete native journals from their actual owned host log, and hidden/unfocused raw window states with zero show/focus. The raw session JSON must equal the session in the parent report. All collector/context/module/dependency bytes are retained and checked against the actual executed specification. No handler, gesture, timer, error or history assertion is weakened.

Image review is mandatory before durable finalization. Supply an existing review artifact:

```json
{
  "status": "reviewed",
  "reviewer": "Root or assigned reviewer name",
  "sourceFingerprint": "2abde61dd4df3eec50dd3df770831f5d5fdda80dfe1083d70656f1347f26e8e8",
  "report": {"path":"D:/absolute/path/to/passed/report.json","sha256":"actual raw SHA","bytes":123},
  "screenshots": [
    {"path":"D:/absolute/path/to/actual.png","sha256":"actual raw SHA","bytes":123,"inspected":true,"caption":"Honest current-source synthetic local provider/state caption.","limitations":[]}
  ],
  "files": []
}
```

The values above are placeholders. `images` is also accepted as the array name. Exactly one reviewed record is required for every actual accepted PNG, with matching raw hash/bytes; unreported or extra images are refused. The collector does not inspect pixels or manufacture an inspected flag. Original captions remain in raw evidence; the gallery uses inspected captions and explicit limitations. Optional `files` are raw in-checkout support descriptors such as detailed reviews or owned-absence/collector-exit records; they cannot override any gate.

## Excluded campaigns and retained scope

Every prior terminal `ui-batch-h-N` campaign is copied separately with actual report/session/Notes/Discovery/command/finding/monitor artifacts and actual PNG counts. Its cases, sessions, images and teardown never enter accepted totals. H1’s zero-image navigation-settlement failure remains zero images; sentinel and literal-ignore fixture corrections retain their exact provenance. H4 retains the demonstrated split-created-but-old-leaf-active product gap. A passing final run does not retroactively classify or erase earlier observations.

The actual final module/dependency list controls what ran. The collector does not pin obsolete helper names: new Notes v3, Discovery trace/fixture v2/v3 and their unchanged native ranking reference are copied from the executed module specification, while earlier catalogs/static/interface/review records remain separate provenance. Metadata/test-only corrections do not trigger another full suite or rebuild.

All selected frozen source/amendment packets, raw payloads, focused/native-reference/check descriptors, scope audits, reviews and integration preimages are retained. Historical descriptors into now-changed Main files are rebound only to an exact raw SHA/size-matching preserved preimage and that binding is recorded. Runtime cache trees, executable binaries and giant portable distributions are not copied. Both prior and final source ZIPs and small frozen source archives are retained; complete portable/stage/member descriptors stay in the package proof.

The output is a new README, relative-link inspected gallery, manifest and raw artifacts. Every copy is rehashed, IDs are case-insensitively unique, and source is checked before/after. It remains a bounded runtime checkpoint: selected retained native 1.15.1 methods/ports do not prove exhaustive native/private command inventory, tag grammar/tree ABI, Outline/search/worker or platform behavior. A retained native converter implementation was unavailable; its independent policies, native-only physical timestamps and memory-only inverse receipts remain explicit. Root owns qualified tracker disposition and the requested pause after this batch.
