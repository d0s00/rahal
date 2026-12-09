@echo off
setlocal EnableExtensions
title Rahal - Local Academic Launcher
cd /d "%~dp0"

echo ==================================================================
echo    Starting Rahal Academic Full-Stack Environment...
echo    [PostgreSQL + NestJS API + Flutter]
echo ==================================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [X] Node.js is not installed or not in PATH.
    pause
    exit /b 1
)

node "%~dp0scripts\start-all.mjs" %*

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [!] Launcher exited with an error. Press any key to close...
    pause >nul
)
