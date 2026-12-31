# Prepare and collect the H runtime checkpoint

`collect-batch-checkpoint.mjs` is an evidence-only collector. It has not been executed by its author. It starts no application, test, build, package, Git, tracker or receipt operation. Root owns its review and invocation after the selected actual UI cohort has passed and its images have been inspected.

The collector writes a **new** directory:

`Code/Docs/Engineering/DiscoveryNoteWorkflowsAndCommands/2027-01-01h`

It refuses an existing destination, so it cannot overwrite prior evidence or user documents. It prepares and validates every input before creating this directory. The output is `README.md`, a relative-link `gallery.md`, `manifest.json`, and flat raw-byte copies in `artifacts/`. Every artifact has a safe case-insensitive unique ID, original absolute path, byte count and SHA-256; every durable copy is rehashed before completion. Source inputs are read before and after collection and must remain identical. No Bead completion or acceptance receipt is emitted.

## Invocation after actual review

From `Code`, Root may first syntax-check the prepared script without collecting:

```powershell
& 'C:/Users/Ron/AppData/Local/Programs/GitNexus/node.exe' --check '.runtime/roadmap-continuation-2027-01-01h/collect-batch-checkpoint.mjs'
```

After the final run and assigned image review are complete:

```powershell
& 'C:/Users/Ron/AppData/Local/Programs/GitNexus/node.exe' '.runtime/roadmap-continuation-2027-01-01h/collect-batch-checkpoint.mjs' --run=ui-batch-h-2 --review='D:/absolute/path/to/completed-h-image-review.json'
```

The run name is an argument; `ui-batch-h-2` is an example, not a passing-run claim. Use the actual final passed output. All prior `ui-batch-h-N` directories must already be terminal. A failed or partial selected run is refused. No rerun, rebuild, new actor or relaxed gate is needed for evidence-only corrections.

The inspection input is an existing Root/assigned-review artifact with this compact shape:

```json
{
  "status": "reviewed",
  "reviewer": "Root or assigned reviewer name",
  "sourceFingerprint": "962c94d32c05f259ea352d18d8b21b6c6bac38a7070726350080107ba4334367",
  "report": {
    "path": "D:/absolute/path/to/ui-batch-h-2/report.json",
    "sha256": "exact raw report SHA-256",
    "bytes": 123
  },
  "screenshots": [
    {
      "path": "D:/absolute/path/to/actual-capture.png",
      "sha256": "exact raw PNG SHA-256",
      "bytes": 123,
      "inspected": true,
      "caption": "Actual synthetic local provider/state; include readability or clipping limits honestly.",
      "limitations": []
    }
  ],
  "files": []
}
```

Replace the illustrative hashes, sizes and paths with observed values. `images` is also accepted as the screenshot-array name. There must be exactly one reviewed record for every actual accepted PNG, no extras, and no uncatalogued PNG in the selected runtime tree. The collector does not inspect pixels and will not mark images inspected on its own. Original raw captions remain in the copied reports; the gallery uses the review captions with any transparent correction/limitation. Optional `files` are additional in-checkout support descriptors `{path, sha256, bytes, kind}` such as assigned inspection details or owned-process-absence evidence. They are checked and copied as raw support; they cannot override runtime/source/error gates.

## Hard acceptance boundary

The selected report must be terminal `passed` on current source **962c94d32c05f259ea352d18d8b21b6c6bac38a7070726350080107ba4334367/1443**. The complete current normalized catalog, all raw archived inputs, original source ZIP bytes and every ZIP CRC/member must match. Current packageproof2 must anchor the exact catalog, archive record and source ZIP. The executed runtime/proof copies must equal `runtime-hosts-2.json` and `runtime-package-verification-2.json`; no previous e497 package is accepted.

All native, genuine OPFS and cached-readonly providers must pass. Each must have two normal sessions and its one actual shared restart. Positive lanes require their terminal current-source raw feature report; explicit zero-case provider exclusions remain zero cases. Every standalone session, host log, popup audit and complete diagnostic journal is copied. The collector checks original 10,000ms deadlines, measured normal exit below the deadline, no force/deadline hit, browser acknowledgement when recorded, empty exception/console/dialog/controller error arrays, no unexpected or unaccounted diagnostic records, final-teardown audit completion, and zero show/focus with hidden/unfocused raw window states. Physical native journals must occur in that exact owned host log; only those explicit external journal paths are eligible outside the checkout. Seed/profile/data trees and cache databases are not recursively copied.

The collector retains every actual PNG and all non-cache report/session/executed-module/monitor/diagnostic/collector files in the selected run. Hook bytes and dependency bytes must match its actual recorded module specification. It also retains all versioned UI module catalogs, Notes v2/static/interface guidance and assigned reviews. A new helper revision does not relabel an earlier executed collector.

## Honest source bridge and excluded history

Candidate1's full **20,511 default +56 GitHub** tests remain bound to source **e4976e18196190ac386590227caba81bdfcfe2179e9375134e8722baa41ba234**. There is no full2 claim. The current two-path cancellation bridge, **25 current affected tests**, all six current preflight/build commands, `amendment-validation.json`, candidate2 package proof and both source archives/catalogs/full logs are retained. The collector recomputes the exact two raw changes and 1,441 identical inputs. It does not merely trust the bridge's count.

The four frozen feature/amendment packets, raw delivery payloads, focused/native-reference/check descriptors, Root integration preimages and scope/review records are retained. A historical packet pointer into a now-changed Main file is never treated as old bytes: the collector must find its exact raw SHA/size in the retained integration preimages and records that binding. Full native app/vendor trees and giant portable distributions are not copied. Portable source/stage/member descriptors stay in the raw package proof; source ZIPs and small frozen source archives are retained.

Every other terminal `ui-batch-h-N` cohort is copied as excluded history with its real report/session/Notes/finding artifacts and actual PNG count. In particular **h1 failed with zero completed groups and zero PNGs** after the premature Daily navigation settlement observation; it is not called a product outcome, a passed session or a screenshot. H2's new Notes hook adds the reviewed actual Core/Workspace settlement waits under the unchanged budget; it changes no application source and is not grounds for a new build or full suite. If further actual failed cohorts exist, their raw observations remain separate and uncounted. No image is invented for a zero-image failure.

The generated guide preserves the wider limits: selected retained native1.15.1 pure methods/ports do not prove exhaustive current/private command inventory, tag grammar/tree ABI, Outline/search/worker or platform behavior. A retained native converter implementation was unavailable; sequential/count/cancel/inverse policies remain independently documented. Native timestamps are explicit and browser physical timestamps unsupported; inverse receipts are memory-only. Root owns original-contract disposition and any tracker closure after the raw evidence and scope audit are reviewed.
