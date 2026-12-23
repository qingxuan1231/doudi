@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
title Doubao Local Bridge（豆地）

where npx >nul 2>&1
if errorlevel 1 (
  echo [Doubao Local Bridge（豆地）] Node.js/npm not found. Install Node.js 22.19 or later first.
  pause
  exit /b 1
)

set "BOOTSTRAP=npx --yes --package=node@22.19.0 --package=pnpm@10.18.3"

echo [Doubao Local Bridge（豆地）] 正在检查依赖…
set "INSTALL_FLAGS="
if not exist "node_modules\typescript\bin\tsc" set "INSTALL_FLAGS=--force"
call %BOOTSTRAP% pnpm install --frozen-lockfile %INSTALL_FLAGS%
if errorlevel 1 (
  echo.
  echo [Doubao Local Bridge（豆地）] Startup failed during dependency install. Keep this window and check the error above.
  pause
  exit /b 1
)

echo [Doubao Local Bridge（豆地）] 正在构建本地服务…
call %BOOTSTRAP% pnpm build
if errorlevel 1 (
  echo.
  echo [Doubao Local Bridge（豆地）] Startup failed during build. Keep this window and check the error above.
  pause
  exit /b 1
)

echo.
echo 管理页面：http://127.0.0.1:8765/
echo OpenAI Base URL：http://127.0.0.1:8765/v1
echo 按 Ctrl+C 停止服务。

rem Check the port right before launch so a duplicate double-click gets a clear message.
netstat -ano | findstr /r /c:":8765 .*LISTENING" >nul 2>&1
if not errorlevel 1 (
  echo.
  echo [Doubao Local Bridge（豆地）] Port 8765 is already in use - the service is probably running.
  echo Open http://127.0.0.1:8765/ to check it. To restart, close the old launcher window first.
  pause
  exit /b 0
)

call %BOOTSTRAP% pnpm standalone
if errorlevel 1 (
  echo.
  echo [Doubao Local Bridge（豆地）] The service exited. If there is a red error above, keep this window and share a screenshot.
  echo Otherwise you can simply double-click start-local.cmd again.
  pause
)
exit /b 0
