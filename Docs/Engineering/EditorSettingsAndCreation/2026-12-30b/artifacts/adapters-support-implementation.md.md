# Public adapter raw UTF-8/BOM and native URL correction

Bounded issue: `Slopsidian-6rz.5.2.5`, under unchanged parent `Slopsidian-6rz.5.2`.

`delta-2.json` is the frozen promotion manifest. Its twelve paths contain seven production changes and five existing test-file changes, with exact baseline/final raw and CRLF-normalized SHA-256 values and lengths. It supersedes the retained immutable `delta.json`; only `client/github-vault.ts` and `tests/github-vault.test.mjs` changed in revision two. Baseline is accepted C8 `cc8359ea6af12d070b7d9aa9d402ca1bd95fcec8fb5d82950c739b684716f426` / 1383 inputs. Private revision-two model is `454e2675e8a3588ee2b2acc7f7b7dbd2cc4a633049a5b592e752157b429c2f7d` / 1383. The parent integrates these paths into its independently frozen combined source; the private fingerprint does not identify that combined build.

Public `adapter.read` and `process` now expose every leading UTF-8 BOM character; `write` encodes exactly the supplied string, including explicit marker removal. `append` preserves every marker at concatenation boundaries. Native and browser adapter transport acknowledgements retain their logical document representation, raw byte versions, size/identity/root/configuration/ancestor guards and strict UTF-8 policy. Ordinary Vault/document/configuration text conventions remain covered separately.

Readonly GitHub adapter file acknowledgements use existing bound inventory and verified Git blobs. They include raw SHA-256 and commit/blob identity, never permit repository writes, and check persisted selection ownership before blob I/O and after acknowledgement hashing. Existing outer request fencing already rejected local-owner/provider retirement; those were not newly discovered defects. A second cached provider advancing the saved configuration owner during hashing was a real gap: `github-sha-owner-before.log` records two correct refusals and one erroneous 200; `github-sha-owner-after.log` records all three correct refusals. The already-retired tab also performs no additional blob read.

Native file URLs normalize Windows extended drive/UNC prefixes without changing the mounted OS path or its strict lexical path validation. The independent local Node primitive audit improved from five to seven exact matches across nine cases. Two punctuation-only URL string differences remain explicitly outside this child: encoded reserved punctuation and `~`/`+` spellings. Native helpers still do not promise the original `getRealPath` reparse semantics or physical identity.

## Verification

- `raw-adapter-red-2.log`: six semantic failures on unchanged production; `raw-adapter-green.log`: six passes.
- `github-raw-adapter-red.log`: three unavailable-route failures; `github-raw-adapter-green.log`: three passes.
- `native-path-red-2.log`: extended-prefix failure and an already-passing selected-root case. `native-path-and-config-green.log`: all 23 helper/config tests pass after correction.
- `adapter-related-tests-final.log`: 234/234 five-file tests passed before revision two. Native local HTTP cases exercise physical bytes, strict UTF-8, BOM-only/multiple-BOM boundaries, hidden byte limits, visible 17 MiB text, identity/ancestor/root replacement, FIFO, configuration cache coherence and stale/queued writes. Browser tests use declared FSA handle/metadata ports and are not genuine OPFS or universal identity evidence.
- `github-owner-related-final.log`: all 75 affected GitHub/config tests pass on revision two. This replaces the earlier same-file 72 tests; the two runs cover 237 distinct tests. No simultaneous final-source 237-test/default-suite claim is made.
- `adapter-typecheck-revision-2.log`: TypeScript exits zero with empty output. `native-raw-build.log`: native Debug exits zero with two unchanged CA1416 warnings in `VaultService.TrashItems.cs`.
- No foreground application, OS picker/clipboard, external data fetch, dependency installation, Git operation or tracker mutation was performed for this private implementation.

The first red log retained one fixture-directory error; the corrected semantic red log is `raw-adapter-red-2.log`. The first path red log retained a mismatched error-message assertion; `native-path-red-2.log` is the corrected baseline. `adapter-related-tests-1.log` retained 210 passes and one old logical-BOM expectation, subsequently corrected to exact public-write bytes. All failed logs remain separate from accepted evidence.

## Reference and inspection limits

`reference-identity.json` and `reference-methods-2.json` bind small exact static method spans from the supplied local Obsidian 1.12.7 ASAR. ASAR SHA-256 is `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`; `app.js` SHA-256 is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. The native adapter calls Node UTF-8 read/write/append/process and `pathToFileURL`; its constructor and full application were not executed. `reference-methods.json` is the retained failed local delimiter-parser attempt and is excluded from accepted method evidence.

An initial REA analysis request was rejected by automatic approval review because its destination was not established as trusted for local proprietary source. `rea-rejection.json` retains the exact rejection. The approved alternative read the authorized local ASAR using local Node only; nothing was exported or sent to REA/cloud analysis, and trust/configuration was unchanged. The sandboxed native build's NuGet socket failure remains in `native-baseline-build.log`; the normal approved-host build retained signature/package verification and succeeded in `native-baseline-build-host.log`.

Graph coverage is unknown for this exact private checkout: no exact usable registered index and indexing outside allowed roots was refused. Material findings were checked against current targeted source and literal searches. No foreign index, allow-root change or exhaustive absent-caller claim was used.

## Final application replay

`adapter-runtime-validation.mjs` is prepared and syntax-checked, pending the parent's final runtime-ready authorization. It accepts `--runtime=<runtime-hosts.json> --output=<fresh directory below this private .runtime> --host=native|opfs|readonly|all --root-authorized`. It verifies combined source/catalogs and all twelve integrated raw hashes before launching. Each chosen host runs sequential current/restart processes using synthetic fixtures, actual selected `.alternate` config, public adapter/Vault/config consumers and independent physical/OPFS/cache blob hashes. It reuses the established hidden-session helper read-only, enforces zero show/focus/error records and strict normal teardown, and records actual Source editor captures with review initially false. No runtime success is implied by preparation. Final full suite, package verification, actual captures/durable Docs and Beads disposition belong to the parent.
