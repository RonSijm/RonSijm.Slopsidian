# candidate-5 snapshot evidence

Local synthetic, wholly hidden OPFS run. Full tested source: `a30d390eaed979d75d9599660e994cc8cee4634777cc9a158e7ae3461f3d852a`, 1335 inputs. Before source: `c478732b34dd9999c263936a027524f171ae6ca473fbe823f18b2682ab6b7512`.

All eight current requirements pass; six fail on the original reader using identical executed probes and assertions. Both hosts have normal acknowledged unforced shutdown, zero show/focus events and complete empty final error audits. Each retains all 31 unrelated seed-file hashes.

Run `node Docs/Engineering/BrowserConfigurationSnapshots/2026-12-30/evidence/candidate-5/verify-evidence.mjs --check-source --check-build` from Code. The verifier rehashes durable evidence and checks retained outcomes; it does not rerun an application or prove deployment. The optional switches also compare current relevant source files and retained build artifacts. Parent integrated full-suite/build gates and Beads closure are separate.

[Current complete report](report.json), [current command output](run.log), [before complete report](../before/report.json), [manifest](manifest.json).
