param([Parameter(Mandatory = $true)][string]$Report)
$ErrorActionPreference = 'Stop'

function Write-NewRecord([string]$Target, [object]$Record) {
    $stream = [System.IO.File]::Open($Target, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Read)
    try {
        $writer = [System.IO.StreamWriter]::new($stream, [System.Text.UTF8Encoding]::new($false))
        try { $writer.Write(($Record | ConvertTo-Json -Depth 40) + "`n") } finally { $writer.Dispose() }
    } finally { $stream.Dispose() }
}

$reportFile = (Get-Item -LiteralPath $Report).FullName
$collection = Split-Path -LiteralPath $reportFile
$relative = [System.IO.Path]::GetRelativePath($PSScriptRoot, $collection)
if ($relative -eq '.' -or $relative.StartsWith('..') -or [System.IO.Path]::IsPathRooted($relative)) { throw 'The actor collection must be a child of this helper directory.' }
$runtimeReport = Get-Content -LiteralPath $reportFile -Raw | ConvertFrom-Json
if ($runtimeReport.status -ne 'passed' -or $runtimeReport.role -ne 'settings' -or $runtimeReport.child -ne 'Slopsidian-v16.15.9') { throw 'Expected a passed actual Settings report.' }

$bindings = @()
foreach ($provider in @('native', 'opfs', 'readonly')) {
    $state = $runtimeReport.hosts.$provider
    $sessionFile = Join-Path $collection "$provider/session/session.json"
    $hostLog = Join-Path $collection "$provider/session/host.log"
    $standalone = Get-Content -LiteralPath $sessionFile -Raw | ConvertFrom-Json
    if ($state.session.pid -ne $standalone.pid) { throw "Session PID mismatch for $provider" }
    $log = Get-Content -LiteralPath $hostLog -Raw
    $mainLabel = if ($provider -eq 'native') { 'ELECTRON_HOST_PID' } else { 'WEB_HOST_PID' }
    $mainMatches = [regex]::Matches($log, '(?m)^' + $mainLabel + ' ([0-9]+)\r?$')
    if ($mainMatches.Count -ne 1 -or [int]$mainMatches[0].Groups[1].Value -ne [int]$standalone.pid) { throw "Host log PID mismatch for $provider" }
    $bindings += [pscustomobject]@{ id = [int]$standalone.pid; provider = $provider; kind = 'electron-main'; sessionStartedAt = $standalone.startedAt; session = $sessionFile; hostLog = $hostLog }
    if ($provider -eq 'native') {
        $backendMatches = [regex]::Matches($log, '(?m)^DOTNET_HOST_PID ([0-9]+)\r?$')
        if ($backendMatches.Count -ne 1) { throw 'Expected one exact native backend PID.' }
        $bindings += [pscustomobject]@{ id = [int]$backendMatches[0].Groups[1].Value; provider = $provider; kind = 'dotnet-backend'; sessionStartedAt = $standalone.startedAt; session = $sessionFile; hostLog = $hostLog }
    }
}
if ($bindings.Count -ne 4 -or @($bindings.id | Select-Object -Unique).Count -ne 4) { throw 'Expected four distinct report-owned PID bindings.' }

$observations = @()
foreach ($binding in $bindings) {
    $process = $null
    $queryError = $null
    $actualStartTime = $null
    try { $process = Get-Process -Id $binding.id -ErrorAction Stop } catch {
        if ($_.FullyQualifiedErrorId -notlike 'NoProcessFoundForGivenId*') { $queryError = $_.Exception.Message }
    }
    if ($process) { try { $actualStartTime = $process.StartTime.ToUniversalTime().ToString('o') } catch { $queryError = $_.Exception.Message } }
    $observations += [pscustomobject]@{
        id = $binding.id; provider = $binding.provider; kind = $binding.kind; sessionStartedAt = $binding.sessionStartedAt
        present = [bool]$process; name = if ($process) { $process.ProcessName } else { $null }; actualStartTime = $actualStartTime
        queryError = $queryError; session = $binding.session; hostLog = $binding.hostLog
    }
}

# Persist every observation before any assertion about process absence.
$checkedAt = [DateTime]::UtcNow.ToString('o')
$queryFile = Join-Path $collection 'actor-query-1.json'
$reportBinding = [pscustomobject]@{ path = $reportFile; sha256 = (Get-FileHash -LiteralPath $reportFile -Algorithm SHA256).Hash.ToLowerInvariant() }
$helperBinding = [pscustomobject]@{ path = $PSCommandPath; sha256 = (Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLowerInvariant() }
$query = [pscustomobject]@{ schemaVersion = 1; status = 'observed-all-owned-pids'; sourceFingerprint = $runtimeReport.sourceFingerprint; sourceInputs = $runtimeReport.sourceInputs; checkedAt = $checkedAt; report = $reportBinding; helper = $helperBinding; processes = $observations }
Write-NewRecord $queryFile $query
if (@($observations | Where-Object { $_.present -or $_.queryError }).Count -ne 0) { throw "Actor absence was not established. All observations are retained in $queryFile" }

$exitFile = Join-Path $collection 'actor-exit.json'
$exit = [pscustomobject]@{
    schemaVersion = 1; status = 'absent'; sourceFingerprint = $runtimeReport.sourceFingerprint; sourceInputs = $runtimeReport.sourceInputs
    checkedAt = $checkedAt; report = $reportBinding; helper = $helperBinding; processes = $observations
    query = [pscustomobject]@{ path = $queryFile; sha256 = (Get-FileHash -LiteralPath $queryFile -Algorithm SHA256).Hash.ToLowerInvariant() }
    limits = 'Exact standalone session and host-log PID bindings were queried read-only. All observations were persisted before asserting absence. Absent process IDs have no current creation identity to compare. Session startedAt is a session timestamp, not an asserted OS creation timestamp. No process was killed.'
}
Write-NewRecord $exitFile $exit
[pscustomobject]@{ status = 'absent'; sourceFingerprint = $runtimeReport.sourceFingerprint; processes = $observations.Count; query = $queryFile; output = $exitFile } | ConvertTo-Json -Compress
