@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 组织架构编辑器

set "PY="
if exist "%USERPROFILE%\.workbuddy\binaries\python\envs\default\Scripts\python.exe" set "PY=%USERPROFILE%\.workbuddy\binaries\python\envs\default\Scripts\python.exe"
if not defined PY if exist "%USERPROFILE%\.workbuddy\binaries\python\versions\3.13.12\python.exe" set "PY=%USERPROFILE%\.workbuddy\binaries\python\versions\3.13.12\python.exe"
if not defined PY (
  where python >nul 2>nul
  if %errorlevel%==0 set "PY=python"
)
if not defined PY (
  echo.
  echo   没有找到 Python。请先安装 Python 3.8 以上版本，并把它加入系统 PATH。
  echo.
  pause
  exit /b 1
)

echo.
echo   正在启动组织架构编辑器，浏览器会自动打开……
echo   关闭本窗口即停止服务。
echo.
"%PY%" backend\server.py --open
pause
