param(
    [Parameter(Mandatory = $true)][string]$Config,
    [Parameter(Mandatory = $true)][string]$Native,
    [Parameter(Mandatory = $true)][string]$Opfs
)
$ErrorActionPreference = 'Stop'
$base = [IO.Path]::GetFullPath($PSScriptRoot)
$configObject = Get-Content -LiteralPath $Config -Raw | ConvertFrom-Json
$rawPath = Join-Path $base 'bases-owned-actors-observations-d2.json'
$verifiedPath = Join-Path $base 'bases-owned-actors-exit-d2.json'
foreach ($target in @($rawPath, $verifiedPath)) { if (Test-Path -LiteralPath $target) { throw "Evidence target already exists: $target" } }
$ids = [Collections.Generic.HashSet[int]]::new()
$terms = [Collections.Generic.List[string]]::new()
$inputs = [Collections.Generic.List[object]]::new()
foreach ($runPath in @($Native, $Opfs)) {
    $resolved = [IO.Path]::GetFullPath($runPath)
    if (-not $resolved.StartsWith($base + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw "Outside owned evidence root: $resolved" }
    $reportPath = Join-Path $resolved 'report.json'
    $report = Get-Content -LiteralPath $reportPath -Raw | ConvertFrom-Json
    $launchPath = $resolved + '-launch.json'
    $launch = Get-Content -LiteralPath $launchPath -Raw | ConvertFrom-Json
    $null = $ids.Add([int]$report.session.pid)
    $null = $ids.Add([int]$launch.pid)
    $null = $ids.Add([int]$launch.launcherPid)
    $hostLog = Get-Content -LiteralPath (Join-Path $resolved 'session\host.log') -Raw
    foreach ($match in [regex]::Matches($hostLog, 'DOTNET_HOST_PID (\d+)')) { $null = $ids.Add([int]$match.Groups[1].Value) }
    $terms.Add([string]$report.fixture)
    $terms.Add([string]$report.profile)
    $terms.Add('--out=' + [IO.Path]::GetFileName($resolved))
    $inputs.Add([pscustomobject]@{ Report = $reportPath; Launch = $launchPath; SourceFingerprint = $report.sourceFingerprint; HostPid = $report.session.pid; CollectorPid = $launch.pid; LauncherPid = $launch.launcherPid })
}
$observedAt = [DateTime]::UtcNow.ToString('o')
$queryError = $null
$ownedObservations = @()
try {
    $ownedObservations = @(Get-CimInstance Win32_Process | Where-Object {
        $process = $_
        $ids.Contains([int]$process.ProcessId) -or ($process.CommandLine -and @($terms | Where-Object { $process.CommandLine.IndexOf($_, [StringComparison]::OrdinalIgnoreCase) -ge 0 }).Count -gt 0)
    } | Select-Object ProcessId, ParentProcessId, Name, ExecutablePath, CommandLine, CreationDate)
} catch { $queryError = $_.Exception.ToString() }
$observation = [ordered]@{
    Status = 'raw-owned-process-observations'
    ObservedAt = $observedAt
    SourceFingerprint = $configObject.fingerprint
    OwnedIds = @($ids | Sort-Object)
    ExactOwnedCommandTerms = $terms.ToArray()
    Inputs = $inputs.ToArray()
    Processes = @($ownedObservations)
    QueryError = $queryError
    Scope = 'Read-only exact owned collector/host/backend PIDs and exact own fixture/profile/output command terms. All query observations are persisted before verification assertions. No process terminated.'
}
[IO.File]::WriteAllText($rawPath, ($observation | ConvertTo-Json -Depth 12) + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
$byId = @($ownedObservations | Where-Object { $ids.Contains([int]$_.ProcessId) })
$sourceMismatch = @($inputs | Where-Object { $_.SourceFingerprint -ne $configObject.fingerprint })
$result = [ordered]@{
    status = $(if ($queryError -or $ownedObservations.Count -gt 0 -or $sourceMismatch.Count -gt 0) { 'rejected-owned-actors-check' } else { 'verified-owned-actors-absent' })
    sourceFingerprint = $configObject.fingerprint
    ownedIds = @($ids | Sort-Object)
    live = @($ownedObservations)
    byId = @($byId)
    observations = $rawPath
    accepted = @([IO.Path]::GetFileName($Native), [IO.Path]::GetFileName($Opfs))
    queryError = $queryError
    sourceMismatch = @($sourceMismatch)
    scope = $observation.Scope
}
[IO.File]::WriteAllText($verifiedPath, ($result | ConvertTo-Json -Depth 12) + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
if ($queryError) { throw "Owned process query failed; raw observations retained at $rawPath. $queryError" }
if ($ownedObservations.Count -gt 0) { throw "Owned process observations are nonempty; raw observations retained at $rawPath." }
if ($sourceMismatch.Count -gt 0) { throw "Runtime input source mismatch; observations retained at $rawPath." }
[pscustomobject]@{ status = $result.status; sourceFingerprint = $configObject.fingerprint; ownedIds = $result.ownedIds; raw = $rawPath; verified = $verifiedPath } | ConvertTo-Json -Compress
