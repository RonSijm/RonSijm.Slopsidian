$ErrorActionPreference = 'Stop'
$outputPath = 'D:/Source/RonSijm/RonSijm.Slopsidian/Code/.runtime/continuation-context-menus-2026-12-30d/.runtime/context-formatting/ordinary-menus-f-final-4/owner-exit-1.json'
if (Test-Path -LiteralPath $outputPath) { throw 'Immutable owner-exit output already exists.' }
$ownedIds = @(29628, 57780, 55712)
$present = @(Get-CimInstance Win32_Process -Filter 'ProcessId=29628 OR ProcessId=57780 OR ProcessId=55712' | Select-Object ProcessId, Name, CreationDate, ExecutablePath, CommandLine)
$collectorMatches = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match '[\\/]continuation-context-menus-2026-12-30d[\\/]\.runtime[\\/]context-formatting[\\/]validation-full-f-4\.mjs' } | Select-Object ProcessId, Name, CreationDate, ExecutablePath, CommandLine)
$record = [ordered]@{
  checkedAtUtc = [DateTime]::UtcNow.ToString('o')
  report = 'ordinary-menus-f-final-4/report.json'
  ownedIds = $ownedIds
  identityEvidence = @('native/session/session.json pid29628 + native/session/host.log DOTNET_HOST_PID57780', 'opfs/session/session.json pid55712')
  present = $present
  exactCollectorCommandMatches = $collectorMatches
  allAbsent = ($present.Count -eq 0 -and $collectorMatches.Count -eq 0)
  actions = 'Read-only exact owned process and pinned collector-command absence; no process termination'
}
$json = $record | ConvertTo-Json -Depth 8
[System.IO.File]::WriteAllText($outputPath, $json + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))
if (-not $record.allAbsent) { throw 'An owned identity remains present; no absence claim.' }
$json
