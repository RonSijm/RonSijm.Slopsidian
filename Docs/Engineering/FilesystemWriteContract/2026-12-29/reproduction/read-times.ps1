param([Parameter(Mandatory=$true)][string]$LiteralPath)
$created = [System.IO.File]::GetCreationTimeUtc($LiteralPath)
$modified = [System.IO.File]::GetLastWriteTimeUtc($LiteralPath)
[pscustomobject]@{ ctime = ([DateTimeOffset]$created).ToUnixTimeMilliseconds(); mtime = ([DateTimeOffset]$modified).ToUnixTimeMilliseconds() } | ConvertTo-Json -Compress
