@echo off
chcp 65001 >nul
title CRM: печатный агент
cd /d "%~dp0.."
echo Запускаю печатный агент CRM. Лог: print-agent.log
echo.
npm run print-agent >> print-agent.log 2>&1
echo.
echo Агент остановлен. Последние строки лога:
powershell -NoProfile -Command "Get-Content print-agent.log -Tail 15"
pause
