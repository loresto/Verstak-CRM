$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$supervisor = Join-Path $PSScriptRoot "max-bot-supervisor.js"
$botEntry = Join-Path $projectRoot "bot\index.ts"
$tsxCli = Join-Path $projectRoot "node_modules\tsx\dist\cli.mjs"
$startup = [Environment]::GetFolderPath("Startup")
$startupScript = Join-Path $startup "CRM3-MAX-Bot.cmd"
$pidPath = Join-Path $projectRoot "tmp\max-bot-supervisor.pid"

foreach ($required in @($supervisor, $botEntry, $tsxCli)) {
  if (-not (Test-Path -LiteralPath $required)) {
    throw "Required bot file not found: $required"
  }
}

$command = '@echo off' + "`r`n" + 'start "CRM3 MAX Bot" /min "' + (Get-Command node.exe).Source + '" "' + $supervisor + '"' + "`r`n"
[System.IO.File]::WriteAllText($startupScript, $command, (New-Object System.Text.UTF8Encoding($false)))

$supervisorRunning = $false
if (Test-Path -LiteralPath $pidPath) {
  $supervisorPid = 0
  if ([int]::TryParse((Get-Content -LiteralPath $pidPath -Raw).Trim(), [ref]$supervisorPid)) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $supervisorPid" -ErrorAction SilentlyContinue
    if ($process -and $process.Name -eq "node.exe" -and $process.CommandLine -match "scripts.*max-bot-supervisor\.js") {
      $supervisorRunning = $true
    }
  }
}

if (-not $supervisorRunning) {
  Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
  $nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
  $null = Start-Process -FilePath $nodeExe -ArgumentList @("`"$supervisor`"") -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru
  $deadline = (Get-Date).AddSeconds(10)
  while (-not (Test-Path -LiteralPath $pidPath) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 250 }
  if (-not (Test-Path -LiteralPath $pidPath)) { throw "Node supervisor failed to start. Inspect tmp/max-bot-service.log." }
}

[pscustomobject]@{
  StartupCommand = $startupScript
  Supervisor = $supervisor
  SupervisorAlreadyRunning = $supervisorRunning
} | Format-List
