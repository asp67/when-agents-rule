@echo off
rem Double-click this file to play WAR. Nothing to install: Windows brings everything it needs.
title When Agents Rule
if not exist "%~dp0tools\start\serve.ps1" (
    echo.
    echo   Please unpack the whole ZIP file first: right-click it, then "Extract All".
    echo   After that, double-click start-windows.cmd in the new folder.
    echo.
    pause
    exit /b 1
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\start\serve.ps1" %*
if errorlevel 1 pause
