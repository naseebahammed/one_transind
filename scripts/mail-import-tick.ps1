# Asks the running app to load new mail. Windows Task Scheduler runs this every 5 minutes (see the schtasks command in docs/mail-import.md).
$envFile = Join-Path $PSScriptRoot "..\.env.local"
$token = ((Get-Content $envFile | Where-Object { $_ -like "MAIL_IMPORT_TOKEN=*" }) -replace "^MAIL_IMPORT_TOKEN=", "").Trim()
if (-not $token) { throw "MAIL_IMPORT_TOKEN is not set in .env.local" }
$port = if ($env:PORT) { $env:PORT } else { 3000 }
$log = Join-Path $PSScriptRoot "..\mail-import.log"
try {
  $lines = Invoke-RestMethod -Method Post -Uri "http://localhost:$port/api/mail-import" -Headers @{ Authorization = "Bearer $token"; "User-Agent" = "one-transind-mail-tick" } -TimeoutSec 600
  foreach ($line in ($lines | Where-Object { $_.status -in "loaded", "failed", "marked read", "mark failed" })) { "$(Get-Date -Format s) $($line.status): $($line.file) $($line.note)" | Add-Content $log }
} catch {
  "$(Get-Date -Format s) error: $($_.Exception.Message)" | Add-Content $log
}
