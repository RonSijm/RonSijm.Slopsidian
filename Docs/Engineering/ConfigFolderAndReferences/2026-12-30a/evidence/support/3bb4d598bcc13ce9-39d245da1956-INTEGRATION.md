# Bases aggregate writer integration

The existing native and browser aggregate writers now accept `.base` alongside `.md` and `.canvas`. This repairs the actual hidden C7 Bases property-rename failure, which rejected the reviewed Base reference edit before any mutation. It adds no second writer.

## Exact delta

The adjacent frozen `delta-manifest.json` and CRC-verified four-member `delta.zip` bind both production files and both new tests against C7 (`985a1b0b5d1e06dd4e22a6e706d99528eac81056365eead6fe75166bd4159ad3`, 1,381 inputs). Every other baseline raw source is unchanged. Final private model is `c540b9434396a8b1c79d791025c41f9f6f75fed7a53830e19510ba5dee39c254`, 1,383 inputs. Root owns registering the two new test files.

- `VaultService.Files.cs`: widen the shared case-insensitive text predicate and update truthful error messages. Existing shared UTF-8/BOM handling, whole-batch preflight, raw version checks, locking, path/config protection and rollback remain in the same writer. The predicate also supplies an ordinary text receipt for an unedited moved Base.
- `browser-vault.ts`: widen the existing `planEdits` regex and the moved-text receipt regex, plus truthful error messages. No owner, path, byte, version, create, rollback or transaction logic changes.
- New native aggregate tests exercise the real private Debug HTTP backend, without app windows.
- New browser aggregate tests execute actual BrowserVault with declared in-memory FileSystem handles. They are not genuine OPFS/browser UI evidence.

The folder API intentionally returns edited documents at their original paths plus the separate `files` old/new mapping. The existing `Vault.moveFolder` remaps those documents against the acknowledged new inventory. Tests verify this existing contract and exact bytes at the destination.

## Validation

All commands ran from the private copy, using the existing SDK through the read-only junction, with no restore or install.

```powershell
$env:PATH = (Join-Path (Get-Location) '.runtime/dotnet') + [IO.Path]::PathSeparator + $env:PATH
$env:DOTNET_ROOT = Join-Path (Get-Location) '.runtime/dotnet'
& 'C:/Users/Ron/AppData/Local/Programs/GitNexus/node.exe' --test tests/bases-reference-aggregate.test.mjs tests/browser-bases-reference-aggregate.test.mjs
& 'C:/Users/Ron/AppData/Local/Programs/GitNexus/node.exe' node_modules/typescript/bin/tsc --noEmit
& .runtime/dotnet/dotnet.exe build src/RonSijm.Slopsidian/RonSijm.Slopsidian.csproj --configuration Debug --no-restore --nologo
```

- `.runtime/aggregate-before-2.log`: unchanged before implementation, 13 tests, 4 controls passed and 9 failed. Unsupported/protected paths already refused; missing Base support blocked intended success/rollback paths.
- `.runtime/aggregate-after-2.log`: 15/15 passed, including two added unedited `.BASE` move-receipt cases.
- `.runtime/focused-regressions.log`: serial all Bases plus existing native/browser folder, BrowserVault, client-folder, file-move, scaling and new aggregate tests; 12,764/12,764 passed, zero fail/cancel/skip/todo. This includes the focused tests and is not an additive distinct count.
- `.runtime/typecheck-after-2.log`: empty, exit 0.
- `.runtime/build-after.log`: exit 0, zero errors, the same two existing CA1416 warnings present before the patch.
- Fourteen after/focused native backend receipts enforce the existing `startHost.stop` normal close/exit-0/no-force contract. Scoped PID audit at `.runtime/writer-host-pid-audit.json` found 13 absent numeric PIDs and one later unrelated reuse; that process was not touched.

Initial attempts remain retained: `.runtime/aggregate-before.log` had a native fixture setup failure (the explicitly supplied profile directory had not yet been created); corrected before-source run is `aggregate-before-2.log`. The first after run was 11/13 because the new tests assumed moved folder receipt paths; source/consumer review established the existing separate mapping contract, and only those test expectations were corrected. The initial freeze guard also rejected numeric PID reuse; its log is retained, and the scoped creation-time audit proves the reused process began after our completed shutdown receipt.

## Pending acceptance

The code and tests are frozen. Root still owns integrated MAIN registration/build/full-suite gates and final hidden native then genuine OPFS replay. No final Bases UI success, parent closure, deployment or platform-wide parity is claimed by this private transport proof. Earlier C7 failed UI evidence and its no-partial-byte proof remain unchanged.
