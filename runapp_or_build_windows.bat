@echo off
setlocal
cd /d "%~dp0"
node "%~dp0src\scripts\windows-menu.mjs" %*
set "TASK_EXIT=%ERRORLEVEL%"
if "%~1"=="" pause
exit /b %TASK_EXIT%
