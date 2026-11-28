@echo off
rem Автозапуск CRM 3.0 после входа в Windows: dev-сервер на :3100.
rem MAX-бот запускается отдельным ярлыком CRM3-MAX-Bot.cmd (супервизор с перезапуском).
cd /d "C:\CRM 3.0"
start "" /min cmd /c "npm run dev >> dev.log 2>&1"
