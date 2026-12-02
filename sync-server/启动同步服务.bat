@echo off
chcp 65001 >nul
cd /d "%~dp0"

rem ---------- locate node ----------
set "NODE_EXE="

if defined SYNC_NODE if exist "%SYNC_NODE%" set "NODE_EXE=%SYNC_NODE%"

if not defined NODE_EXE for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%i"

if not defined NODE_EXE call :scan_wb

if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles(x86)%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"

if not defined NODE_EXE goto :nonode

rem ---------- run ----------
if "%1"=="--silent" (
  "%NODE_EXE%" sync-server.js >> "sync-server.log" 2>&1
  goto :eof
)

echo.
echo   ============================================
echo     Ocean Study Home - Sync Server
echo   ============================================
echo.
echo   Node: %NODE_EXE%
if exist "gh_token.txt" (echo   Credential: gh_token.txt) else (echo   Credential: system git credential manager)
echo.
echo   Starting...
echo.
echo   On phone: open cuoti, tap Sync, enter this address:
echo.
"%NODE_EXE%" sync-server.js
echo.
echo   Server stopped.
pause
goto :eof

:scan_wb
set "WBROOT=%USERPROFILE%\.workbuddy\binaries\node\versions"
if not exist "%WBROOT%" goto :eof
for /f "delims=" %%d in ('dir /b /o-n "%WBROOT%" 2^>nul') do (
  if not defined NODE_EXE if exist "%WBROOT%\%%d\node.exe" set "NODE_EXE=%WBROOT%\%%d\node.exe"
)
goto :eof

:nonode
echo   [ERROR] Node.js not found
echo     A^) Install Node.js from https://nodejs.org
echo     B^) Set env var SYNC_NODE to full path of node.exe
pause
exit /b 1
