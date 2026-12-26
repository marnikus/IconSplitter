@echo off
rem ============================================================
rem  Icon Splitter - Sign in to the stock sites (normal Chrome)
rem  Opens the profile the app uses (Adobe Stock, Getty Images,
rem  Shutterstock, 123RF, Creative Market) in an ordinary Chrome window.
rem  Sign in there, close it, then go on in the app. The helper may keep running.
rem ============================================================
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found on this machine.
    echo         Install the LTS version from https://nodejs.org/
    echo         then re-run this file.
    pause
    exit /b 1
)

node tools\bridge\stocklogin.mjs %*
pause
