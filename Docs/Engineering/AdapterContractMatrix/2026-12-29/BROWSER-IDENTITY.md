# Browser locator and metadata boundary

This qualification accompanies Slopsidian-6rz.5.2.3 and governs interpretation of browser identity assertions in earlier adapter checkpoints. Earlier sealed receipts and outputs are preserved unchanged.

## Observed counterexample

The actual standalone WASM application used genuine Chromium OPFS. The harness read a text receipt for an owned file, deleted that entry, recreated its path with identical bytes, and then attempted a write using the old receipt. The old and new handles compared equal through `isSameEntry`. On pre-witness source `0247695f0c78d5168bd515a06e54cc3ef626585c6c5aadb1e4423a9a08ef41f3`, the host returned 200 and wrote the attempted replacement. This disproved the assumption that a handle check plus equal byte hash establishes physical entry continuity in this engine.

[Raw failed diagnostic report](diagnostics/opfs-locator-counterexample.json), [log](diagnostics/opfs-locator-counterexample.log), [source manifest](diagnostics/source-before-witness.json). The failure is retained, not counted as successful acceptance. Its source archive is in the local capsule; the accepted source is different.

The final actual report also records `isSameEntry: true` for a deleted/recreated empty directory. A JavaScript object-identity fixture models a stronger distinction than this actual namespace API and cannot establish the real engine behavior by itself.

## Current guards

Text/binary read tickets capture the actual File size and lastModified value with handle/ancestor observations and byte version. Writes check those values before replacing bytes and before closing their staged stream. Adapter tree plans, output verification and removal/cleanup also retain observed file metadata. If output metadata was never acknowledged, cleanup retains that output and reports the partial outcome.

In the final source, the actual replacement had equal bytes and equal FSA handles but different observed modification time. Old text and binary writes and the reviewed removal all returned 409, and independent subsequent reads retained the replacement bytes. [Current report](actual-apps.json). Native refusal uses physical Windows file/ancestor identities; its `sameEntry: false` report field is a non-FSA branch marker, not a call to a browser handle API.

## Remaining limit

A same-locator replacement that reproduces both bytes and exposed metadata remains indistinguishable to these checks. Directories lack the corresponding file metadata witness. There is also no atomic browser namespace compare-and-unlink operation across applications/processes. The implementation therefore does not promise native file-ID equivalence, complete ancestor/empty-directory replacement detection or crash-durable/cross-process atomic transactions.

The [File System Standard](https://fs.spec.whatwg.org/#api-filesystemhandle-issameentry) specifies handles through locators and their backing entries. [File.lastModified](https://developer.mozilla.org/en-US/docs/Web/API/File/lastModified) exposes modification time with filesystem-dependent precision; it is not a physical identity capability. These limits are documented rather than replaced with synthetic overlay IDs/times or an unavailable Node filesystem in WASM.

This observation is specific runtime evidence from the tested Chromium OPFS host. It is not a claim that every browser or user-selected external filesystem behaves identically. Actual external directory pickers were not opened on the user's desktop. Earlier metadata/version/handle checks remain useful within the documented observable state; they must not be presented as stronger physical identity proof.
