$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$taskName = "CRM3-MAX-Bot"
$startupScript = Join-Path ([Environment]::GetFolderPath("Startup")) "CRM3-MAX-Bot.cmd"
$supervisorPidPath = Join-Path $projectRoot "tmp\max-bot-supervisor.pid"
$botPidPath = Join-Path $projectRoot "tmp\max-bot.pid"
$nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
$info = if ($task) { Get-ScheduledTaskInfo -TaskName $taskName } else { $null }
$runValue = (Get-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name $taskName -ErrorAction SilentlyContinue).$taskName

function Get-RecordedProcess([string]$pidPath) {
  if (-not (Test-Path -LiteralPath $pidPath)) { return $null }
  $parsedPid = 0
  if (-not [int]::TryParse((Get-Content -LiteralPath $pidPath -Raw).Trim(), [ref]$parsedPid)) { return $null }
  Get-CimInstance Win32_Process -Filter "ProcessId = $parsedPid" -ErrorAction SilentlyContinue
}

$supervisor = Get-RecordedProcess $supervisorPidPath
$bot = Get-RecordedProcess $botPidPath
$heartbeatQuery = "const fs=require('node:fs');const path=require('node:path');const {createRequire}=require('node:module');let d=path.dirname(process.argv[1]);while(d!==path.dirname(d)&&!fs.existsSync(path.join(d,'data','crm3.db')))d=path.dirname(d);if(!fs.existsSync(path.join(d,'data','crm3.db')))throw new Error('CRM database not found');process.chdir(d);const localRequire=createRequire(path.join(d,'package.json'));const Database=localRequire('better-sqlite3');const db=new Database('./data/crm3.db',{readonly:true});const row=db.prepare('SELECT value FROM settings WHERE key=?').get('bot_last_poll');console.log(row ? row.value : '');db.close();"
$heartbeat = & $nodeExe --eval $heartbeatQuery $PSScriptRoot
$queryExit = $LASTEXITCODE
$heartbeatAgeSeconds = $null
if ($queryExit -eq 0 -and $heartbeat) {
  $heartbeatDate = [DateTime]::ParseExact(($heartbeat | Out-String).Trim(), "yyyy-MM-dd HH:mm:ss", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal)
  $heartbeatAgeSeconds = [int]((Get-Date).ToUniversalTime() - $heartbeatDate.ToUniversalTime()).TotalSeconds
}

[pscustomobject]@{
  TaskName = $taskName
  TaskExists = [bool]$task
  TaskState = if ($task) { $task.State } else { "Not registered" }
  LastRunTime = if ($info) { $info.LastRunTime } else { $null }
  LastTaskResult = if ($info) { $info.LastTaskResult } else { $null }
  StartupScriptExists = Test-Path -LiteralPath $startupScript
  StartupScript = $startupScript
  RegistryRunValue = $runValue
  SupervisorPid = if ($supervisor) { $supervisor.ProcessId } else { $null }
  SupervisorProcess = if ($supervisor) { $supervisor.Name } else { "not running" }
  BotPid = if ($bot) { $bot.ProcessId } else { $null }
  BotProcess = if ($bot) { $bot.Name } else { "not running" }
  LastPollUtc = if ($queryExit -eq 0) { ($heartbeat | Out-String).Trim() } else { "DB query failed" }
  LastPollAgeSeconds = $heartbeatAgeSeconds
} | Format-List

if ($queryExit -ne 0) { exit $queryExit }
