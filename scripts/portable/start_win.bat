@echo off
setlocal
"%~dp0runtime\flyking-backend\flyking-backend.exe" %*
set "exit_code=%ERRORLEVEL%"
if not "%exit_code%"=="0" if "%~1"=="" pause
exit /b %exit_code%
