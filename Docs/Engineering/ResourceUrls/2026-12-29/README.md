# Vault resource URLs: local acceptance checkpoint, 2026-12-29

This checkpoint implements DataAdapter.getResourcePath(path) and Vault.getResourcePath(file) for the actual native and standalone browser hosts. This bounded capability is tracked by Slopsidian-6rz.5.2.1 under Slopsidian-6rz.5.2; hidden-path mutations and the original broader adapter acceptance remain open. No full SDK parity or roadmap completion is claimed.

## Delivered behavior

- The synchronous getters return directly usable, same-origin browser-engine URLs for unread files, including hidden files. There is no prefetch requirement or asynchronously populated blob placeholder.
- URLs preserve directories, Unicode, spaces, literal # and % filename characters. Relative stylesheet image and font references retain the same owner and mounted source. Cache-busting queries are supported.
- Each URL captures its owning application page, vault root identity, selection generation and first-party storage-provider epoch. Root switches, same-root remounts, cancelled selection preflights and provider changes retire old capabilities. Reads verify the selection before and after the checked host read; teardown cannot issue replacement capabilities for the old vault.
- The shared service worker brokers current file bytes from the owning live page without storing them in Cache Storage. Worker restart rediscovers the owner; another same-origin consuming window can use its URLs while the owner remains open. Reads and pending requests are bounded (2 active reads, 16 admitted worker requests).
- GET, HEAD, ETags and single byte ranges support normal image and media loading/seeking. Native and browser path/binary transports retain their 16 MiB limit, physical identity/handle checks and permission errors. File changes are read afresh rather than pinned to the original bytes.
- Image, media, font, stylesheet, PDF and plain-text MIME types are bounded explicitly. Unknown/active HTML/JavaScript files use application/octet-stream, with no sniffing. SVG/document responses carry a sandbox and script-src 'none'; responses restrict cross-origin embedding and use no-store. This does not add a general HTML/JavaScript document viewer.
- Read-only repository resources use the selected provider's existing binary transport and cache-only/network policy. Regression tests cover provider selection and the GitHub implementation; no new authenticated remote deployment/integration is claimed.
- A fresh online app may explicitly install the resource broker without adopting offline files. Ordinary offline worker installation still requires an adoption record naming its exact build; malformed or mismatched records still refuse. Verified shell cache integrity, update/rollback and no mixed-version fallback remain covered. Native hosts serve the exact copied shared worker through the normal authenticated middleware in both development and publication.

## Verified evidence

- 6354 default regressions and 49 GitHub tests passed, zero failures or skips. [Default log](logs/default-tests.log), [GitHub log](logs/github-tests.log).
- All 9 build/check stages passed, including the native worker HTTP byte/MIME/authentication check, fresh unsigned portable Release packaging, standalone Release WASM publication and output verification. [Build results](results.json). Existing build/package warnings are retained in the logs.
- 23 named checks passed against the actual hidden native/WASM apps, using genuine OPFS and synthetic local files. They include actual image decoding, relative CSS images, silent audio metadata and seeking, worker stop/restart, unchanged dirty-editor state, same-root App.setVault retirement and exact original fixture bytes. The browser also prepared the verified offline shell and read both it and the OPFS resource with the network disabled. [Actual application report](actual-apps.json).
- Both application processes exited normally, with zero show/focus events and no unexpected runtime diagnostics, including final teardown. No desktop browser, visible window, native picker, audio playback or system-volume change was used.
- The established full performance workload ran on the same artifacts: 5000 notes, 13 core plugins, 2000 Canvas cards, 5000-row Bases and 3 cold + 3 warm runs per host. All 566 checks passed against the unchanged policy. [Measurement](performance/measurement.json), [verdict](performance/budget-verdict.json).

The earlier attempts are retained locally and excluded from acceptance: the first exposed an extracted-initializer fixture missing its new dependency; the next reproduced the native development static-asset failure. The third attempt caught the actual claimed-but-still-activating controller race; it was corrected and given a focused regression. The accepted candidate-4 includes these fixes. No earlier-source or partial test run substitutes for the final evidence.

## Actual consuming-plugin captures

These are synthetic local plugin-fixture modals in the actual applications, using public Modal and resource APIs. They demonstrate the feature; they are not product screens, upstream-comparison captures or proof of deployment. The audio fixture is generated silence; nothing is played. All four images were inspected for readability and clipping.

![Native resource overview](images/native-resource-overview.png)
Native Release: an unread hidden SVG, relative stylesheet image and silent media metadata load through the public URI.

![Native current bytes](images/native-resource-updated.png)
Native Release: the same URL reads the actual adapter's updated bytes; the unrelated editor draft remains intact.

![Browser resource overview](images/browser-resource-overview.png)
Standalone WASM/genuine OPFS: corresponding hidden-resource consumer and relative asset resolution.

![Browser current bytes](images/browser-resource-updated.png)
Standalone WASM: current on-disk bytes, before the verified offline-shell/network-off exercise.

## Boundaries and reproduction

Resource URLs require a secure context, service worker support and this application's exact base scope. An existing broad parent worker is never replaced. Editing remains available if broker setup fails; the getters report the unavailable capability. An older prepared offline worker may require preparing/updating the offline app before these methods become available. Folder listings, root mutation, arbitrary hidden remove/rmdir/rename/copy/trash, generalized encodings and full cross-process/crash durability are not completed by this feature.

Copy the four files in [reproduction](reproduction/) into a fresh single-level directory below Code/.runtime, such as .runtime/resource-reproduction-UNIQUE. Set DOTNET_ROOT to Code/.runtime/dotnet and prepend it to PATH; use the installed Node runtime and normal project dependencies. Run node .runtime/resource-reproduction-UNIQUE/build-and-test.mjs candidate-1, then check-performance.mjs candidate-1 from that same directory. The build harness includes the actual-app checks; an optional separate rerun can use check-apps.mjs candidate-1 actual-apps-2. Outputs must be fresh. No production credentials are needed. The hosts stay hidden and assert normal shutdown and zero window-show/focus events.

Original campaign: Code/.runtime/resource-urls-2026-12-29, accepted candidate-4. The immutable local capsule is Code/.runtime/evidence/resource-urls-2026-12-29/receipt.json, with baseline/final source archives, actual published WASM, portable ZIP identity, byte/CRC checks, all output hashes and the four previous receipts. [Scope and preservation audit](scope.json). The ignored capsule is supplemented by these durable logs, images and reproduction harnesses. No commit, staging, push, PR, deployment or tracker remote sync was performed.
