# Автозапуск CRM 3.0 после входа в систему.
# Запускать один раз от имени администратора:
#   powershell -ExecutionPolicy Bypass -File scripts\win\install-autostart.ps1
#
# Скрипт только регистрирует три задачи в Планировщике Windows.
# чтобы убрать автозапуск: Отключить/Удалить задачи «CRM 3.0 …» в Планировщике.

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$cmd = Join-Path $env:SystemRoot "System32\cmd.exe"

function New-CrmTask($name, $arguments, $description) {
  $action = New-ScheduledTaskAction -Execute $cmd -Argument "/c cd /d `"$root`" && $arguments" -WorkingDirectory $root
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1)
  Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Description $description -Force | Out-Null
  Write-Host "Готово: $name"
}

# CRM: прод-сборка (если её нет — выполните npm run build один раз).
New-CrmTask "CRM 3.0 · сервер" "npm start" "CRM 3.0 на порту 3100"
New-CrmTask "CRM 3.0 · MAX-бот" "npm run bot" "MAX-бот (long polling через релей)"
New-CrmTask "CRM 3.0 · печать" "npm run print-agent" "Агент печати документов"

Write-Host ""
Write-Host "Задачи созданы. Проверьте Планировщик задач → «CRM 3.0 …»."
