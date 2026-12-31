# Browser configuration snapshots

Slopsidian now retries a configuration read once when an external replacement invalidates a previously observed File or handle. It recovers complete JSON and its exact version while preserving opaque fields. Missing-on-first-read keeps empty/null semantics; post-presence disappearance, persistent failure, malformed JSON and permission errors remain explicit. Retired configuration owners cannot accept the recovered old request.

This backend change adds no new visual control. The durable API/runtime records and command output below are its meaningful runtime evidence. Captures are local synthetic OPFS runs, not deployment, authenticated remote-provider or latest-Obsidian proof. The source fingerprint identifies an uncommitted workspace snapshot; Git HEAD alone does not.

Current recorded candidate: **candidate-5**, source **`a30d390eaed979d75d9599660e994cc8cee4634777cc9a158e7ae3461f3d852a`**. [Candidate evidence and reproduction](evidence/candidate-5/README.md), [complete current outcomes](evidence/candidate-5/report.json), [original-reader counterexample](evidence/before/report.json).

The [excluded restricted-context startup](evidence/candidate-5/startup-diagnosis.md) and its full failed records are retained. The accepted run uses narrowly approved normal host execution with unchanged probes and hidden UI; the precise operating-system crash cause remains unproven.

```text
Before: 8 requirements exercised, 6 fail on the original reader.
Current: 8 requirements pass.
Each host: 1 wholly hidden window; show=0, focus=0; normal acknowledged unforced shutdown.
Each host: 31 untouched OPFS seed hashes; no unexpected final diagnostics.
Final integrated default suite: 7,293 pass; separate GitHub suite: 50 pass (7,343 distinct).
Final integrated focused suite: 1,469 pass (overlaps); new snapshot regressions: 28.
```

Run the candidate's standalone verifier from Code:

```text
node Docs/Engineering/BrowserConfigurationSnapshots/2026-12-30/evidence/candidate-5/verify-evidence.mjs --check-source --check-build
```

Without switches it checks only this durable bundle: all recorded file hashes, full source-input model fingerprints, selected source snapshots, before/current case/error/owner/cache/version/byte outcomes, copied empty journals, hidden normal shutdown and test logs. It does not execute a new host, test run or deployment. `--check-source` compares the relevant reader/configuration/test files in the current checkout; `--check-build` also rehashes the retained bundles/archive recorded in the manifest. Later unrelated source changes are not silently treated as the historical full source identity.

To rerun the actual application probes, restore or rebuild the exact identified source snapshot with its installed dependencies/SDK, then copy the files from [evidence/reproduction](evidence/reproduction) into a new sibling under Code/.runtime. Its frozen seed helper supplies the exact 32 synthetic files; it is an equivalent standalone reproducer, while the actual executed helpers remain preserved with the reports. Keep `candidate-N/source.json`, its completed `published-web` output and relative repository tool imports. Use unused output paths:

```text
node .runtime/<new-directory>/preferences-configuration-runtime.mjs candidate-N preferences-configuration-runtime-current-1
node --test tests/browser-configuration-snapshot.test.mjs
```

The producer binds published assets and current core inputs. The explicit `--before` mode is reserved for the recorded C2 original source and still applies the same final requirements. Full app archives/packages are identified by hash rather than embedded in this scoped bundle. All earlier failed attempts and original failure journals remain intact; selected diagnostic failures and their dispositions are copied into the manifest.

The read-only checker verifies retained evidence, not the exact physical mechanism of the old intermittent 404 during a writable commit. Actual controlled File/getFile errors establish the repaired boundary; the parent iteration's ordinary controls runs supply complementary coverage. FSA locator handles do not prove physical identity/atomicity. This scope does not complete generic adapter, platform, native signing, original/latest app or broader Settings contracts. [Retained final integrated gate outputs](evidence/candidate-5/combined-gates/manifest.json) record 7,343 distinct default/GitHub tests and 1,469 overlapping focused tests, TypeScript, Debug build, unsigned desktop packaging and standalone WASM publish/verification. Run `node Docs/Engineering/BrowserConfigurationSnapshots/2026-12-30/evidence/candidate-5/combined-gates/verify-gates.mjs` to verify that supplement. Build warnings remain visible in the original logs. Parent performs final receipt verification and Beads closure.
