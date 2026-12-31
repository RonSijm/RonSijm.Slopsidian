# Notice expiry stability

Slopsidian-v16.14.25 is verified on 13 synthetic local application cases. Primary actions stay in place through natural Notice expiry, long messages remain readable, and each recorded Cancel or Settings Close gesture reaches the original control. The source fingerprint is `f4325ad867d48527d74060a62d633751d2764a041ace914f173d7a30af7e379a` over 1,419 core inputs; the build used Git HEAD `18bd076ba5cb39a49cebc6e6350c417c1cb02061` plus the current working source.

## Behavior

The [Notice layout](../../../../client/notice-layout.ts) retains the measured high-water shelf size for the exact visited surface until that surface closes. Expiry still removes the actual message node on its original window's clock. Nested surfaces keep separate reservations, and ownership checks protect replacement documents and newer owners during cleanup. Blank reservations are hidden from accessibility announcements. Live and reserved shelves retain the existing `min(25vh, 220px)` cap and scrolling.

The nested Settings case exposed a CSS cascade defect: its later block-layout rule overrode the generic shelf flex rule, pushing the live message below the clipped dialog. The [stylesheet correction](../../../../src/RonSijm.Slopsidian/wwwroot/app.css) adds only `dialog.settings-dialog[open].mod-has-notice-shelf` to the existing shelf selector list. This enables the existing flex-column and host-shrink rules. Ordinary Settings dimensions and rules, all shelf declarations, timers and ownership code are unchanged by this correction.

## Verified local scope

| Provider | Cases | Surfaces | Normal unforced exit |
| --- | ---: | --- | ---: |
| Native package | 6 | Four main Base draft/review states, nested Settings, owned dark popout | 335.79 ms |
| Browser with genuine OPFS | 6 | The same main, nested and owned-popout states | 257.65 ms |
| Browser with genuine cached read-only vault | 1 | Narrow light Editor Settings with coexisting Notices | 517.32 ms |

Main Base cases cover light/dark themes and 1,440/760-pixel widths. Popouts use the recorded dark 1,000-pixel surface. All five accepted windows stayed hidden and unfocused, with zero diagnostic records. The unchanged normal-shutdown deadline was 10,000 ms; no accepted session required forced termination.

Every measured primary action rectangle and recorded frame delta was zero, and the original hover point still hit the action. Actual default five-second Notices disappeared after 5,001.6–5,013.3 ms without hiding, clock replacement, timer extension or click replay. The tall nested message remains within its 220-pixel scrolling shelf; the final synthetic line 99 is reachable. The read-only case retains the separate workspace-import Notice, including its identity and text, after the test Notice expires.

Delivery evidence is one trusted Cancel or Settings Close gesture at its saved coordinates per case: ten Cancel and three Close actions. Review/Create geometry is measured; this evidence does not claim delivery of a Create gesture or creation of notes. Setup interactions are separate. Native and OPFS popouts retain clean Source document, selection and history identities; this is not a dirty-edit or Undo exercise. Native fixture bytes, OPFS original bytes, and the collected read-only cache blob/record inventories are preserved. No external delivery, clipboard or physical operating-system input was used.

The [acceptance verification](evidence/a0141.json) binds the selected raw sessions and gestures. [All eight quality gates](evidence/a0142.json) passed, including 20,328 default tests and 56 GitHub-vault tests: 20,384 total, with no failures, cancellations, skips or TODOs. The [pre-run](evidence/a0154.json) and [post-run](evidence/a0156.json) package checks verified all 1,419 archived core inputs and every CRC/member byte in the 1,134-file portable package against its exact staged set.

## Actual application captures

These are synthetic local captures from hidden windows, not deployment or remote-integration evidence. All 31 stored images are in the [captioned gallery](images/README.md): 28 accepted captures and three explicitly excluded diagnostic comparisons. Full-resolution PNGs retain their original bytes.

Historical D4 before the Settings correction: the live message is clipped below the dialog. This failed comparison is excluded from current acceptance.

![Historical failed nested Settings readability](images/031.png)

Current native nested Settings: the live message has its own contained shelf and Close remains usable.

![Current nested Settings with readable Notice](images/009.png)

The end of the same long message is reachable without covering the controls.

![Current nested Notice scrolled to its final lines](images/010.png)

Current cached read-only Settings after the test Notice expires: the separate workspace-import notification remains intact.

![Read-only Settings retains its coexisting notification](images/028.png)

## Evidence and retained failures

The [collection manifest](evidence/manifest.json) records 195 source-bound artifacts, their original paths, raw hashes, stored hashes and image captions. Large JSON/log records are stored losslessly as gzip; decompression must reproduce the manifest's raw byte count and SHA256. The core source archive, compiler supplements, executed collectors, fixtures, raw observations, host logs, final error journals, process-absence records and independent reviews are collected alongside the screenshots. The existing 33 acceptance receipts were independently rehashed and preserved.

The first current invocation remains globally failed. Its native and OPFS sessions passed normally and provide the twelve accepted writable cases. Its read-only case stopped before delivery because the collector incorrectly required the entire shelf to become empty while a legitimate ten-second workspace-import Notice remained. Those two images and the failed session stay excluded. A narrowly corrected read-only-only invocation proves removal of the exact owned Notice, preservation of the other message, safe Close delivery and normal shutdown. No native or OPFS case was repeated for that correction.

The historical D4 nested Settings attempt failed readability and later encountered a deleted-property collector error; it did not reach normal shutdown. The earlier D3 geometry probe failed its normal ten-second exit requirement. The original Native4 Base gesture timeout remains unclassified. None is attributed to the shelf correction without contemporaneous causal evidence. Raw captions retaining the older “D4 stability validation” template are preserved; the independent current-source caption metadata explains the correction.

## Reproduction

Use the matching checkout, archived core source and compiler supplements with the recorded vendor/dependency pins and existing SDK. The native package was built from an exact isolated source copy so its package-retention cleanup could not reach the user's Main package directory. The broader package fingerprint describes that selected build-source subset; complete core equality with Main is verified separately. Existing package-retention changes were preserved.

Restore collected helpers to their manifest-recorded original paths. The retained readiness records and executed collectors contain exact arguments, provider fixtures and source/runtime bindings. Build fresh matching native and published browser outputs, then use new owned fixture/profile/output directories. The original successful writable sessions and corrected read-only-only session have separate invocation records; do not overwrite or relabel an earlier attempt.

Keep windows hidden and unfocused, use the helpers' local debugging connection, observe actual expiry without changing its clock, and preserve complete final diagnostics. Confirm readable controls and messages, exact target delivery, original-owner restoration, cache/fixture bytes and normal unforced shutdown. This is bounded standalone Notice acceptance; broader Bases, menu, Settings, platform parity and the separate shutdown investigations remain tracked in Beads.
