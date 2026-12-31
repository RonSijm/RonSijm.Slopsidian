# Root evidence configuration builder

This utility prepares configuration only. It never starts hosts, gates, collection, receipt publication or Beads mutations. All writes stay in its assigned ignored runtime names.

```powershell
node .runtime/roadmap-next-2026-12-30/root-evidence-build-config.mjs --draft
```

The draft always has `readyForCollection:false`. Its summary reports actual parsed terminal counts, input hashes and missing requirements. It does not substitute expected counts for a pending full suite.

After all app actors are terminal, the existing runtime inventory binds the normal portable `Data/` additions separately from ZIP payload. For this C2 run it is `root-evidence-builder-package-runtime.json`:280files/42,864,712bytes. It does not delete or bulk-copy those files. The helper requires explicit terminal acknowledgement and refuses missing/relabelled payload or undeclared/non-Data additions. The normal verifier must still compare every ZIP payload member byte-for-byte.

Supply a fresh full contract snapshot as an issue array, a single issue, `{issues:[...]}` or an issue-keyed object. Nested dependency summaries are not used as dispositions. Root can generate a preflight configuration with the actual current in-progress statuses before any closure:

```powershell
node .runtime/roadmap-next-2026-12-30/root-evidence-build-config.mjs --contracts=.runtime/roadmap-next-2026-12-30/contracts-before-dispositions.json --out=.runtime/roadmap-next-2026-12-30/root-evidence-builder-preflight-config.json
```

Once Root has independently accepted the complete inputs and recorded any authorized tracker changes, use a fresh final snapshot and a new output name:

```powershell
node .runtime/roadmap-next-2026-12-30/root-evidence-build-config.mjs --contracts=.runtime/roadmap-next-2026-12-30/contracts-final.json --out=.runtime/roadmap-next-2026-12-30/root-evidence-builder-final-config.json
```

Only initial snapshots are used when drafting without `--contracts`; final mode refuses that fallback. Settings `Slopsidian-v16.15.6` and Bases `Slopsidian-dej.19` must remain in progress. The observed publish warning's full open `Slopsidian-rwb` record is preserved separately if absent from the aggregate. Other statuses are copied verbatim, never inferred from tests.

The four peer-owned arrays are `root-evidence-cohorts.json`, `root-evidence-excluded.json`, `root-evidence-external-logs.json` and `root-evidence-root-images.json`. Repeatable `--extra=<path>` accepts an explicit object of additional `cohorts`, `excluded`, `externalLogs`, `images` or `attachments` arrays. Nine current Files cohorts are required, whether merged into the main array or supplied through an extra object. Five actually inspected C2 Bases captures are automatically included from `root-evidence-builder-bases-images-extra.json`, each with an exact pointer into the accepted report. `--runtime-additions=<path>` can select a separately pinned terminal inventory; the C2 default uses the retained280-file inventory.

Final mode writes nothing and returns exit2 while a required input is missing, a gate is nonterminal/failed, a complete all-passed test summary is absent, host coverage is incomplete, a full fresh contract is missing, or reviewed captures/excluded attempts are missing. Final outputs use no-overwrite creation. The builder does not replace Root's expensive source/ZIP/stage/session/private-payload/Git validation or Root's independent receipt verification.

Tooling regressions are in `root-evidence-builder-selftest.mjs` and its log. They test pending/failed summaries, absent fresh contracts/no output, exact runtime partitioning, payload retention, path/alias guards and external hash refusal. Their11checks are tooling checks, not product tests or additional accepted runtime groups.
