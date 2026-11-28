# Автозапуск CRM 3.0 при входе в Windows без прав администратора:
# кладём ярлык на scripts\start-services.cmd в папку «Автозагрузка» пользователя.
$ErrorActionPreference = "Stop"
$startup = [Environment]::GetFolderPath("Startup")
$target = "C:\CRM 3.0\scripts\start-services.cmd"
$link = Join-Path $startup "CRM 3.0 services.lnk"
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($link)
$sc.TargetPath = $target
$sc.WorkingDirectory = "C:\CRM 3.0"
$sc.WindowStyle = 7
$sc.Description = "CRM 3.0: dev-сервер на :3100 и MAX-бот"
$sc.Save()
"Ярлык: $link"
"Существует: " + (Test-Path $link)
