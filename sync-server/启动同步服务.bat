@echo off
chcp 65001 >nul
title 海洋学习屋 · 错题本同步服务
cd /d "%~dp0"

echo.
echo   ============================================
echo     海洋学习屋 - 错题本同步服务
echo   ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   [错误] 没找到 Node.js
  echo   请先安装: https://nodejs.org  ^(选 LTS 版^)
  echo.
  pause
  exit /b 1
)

if exist "gh_token.txt" (
  echo   [1/2] 找到 gh_token.txt
) else (
  echo   [1/2] 没找到 gh_token.txt
  echo.
  echo   首次使用需要 GitHub 凭据。两种方式二选一:
  echo.
  echo   A^) 在本目录新建 gh_token.txt 文件，把 GitHub Token 粘进去保存
  echo      ^(打开 https://github.com/settings/tokens/new 生成^)
  echo.
  echo   B^) 设置环境变量 GITHUB_TOKEN 后再启动
  echo.
  echo   Token 需要 repo 权限。生成时勾上 "Contents: Read and write" 即可。
  echo.
  pause
)

echo.
echo   [2/2] 启动中...
echo.
echo   手机上打开错题本，点"同步"，填这个地址:
echo.

node sync-server.js

echo.
echo   服务已退出。
pause
