@echo off
chcp 65001 >nul
title FlyKing Pro · 超级果蝇电玩高手 (一键启动与环境检查)
setlocal enabledelayedexpansion
set "ROOT=%~dp0"

echo ========================================================
echo   FlyKing Pro · 超级果蝇电玩高手 (纯 MaleCNS 连接组)
echo ========================================================

:: 1. 检查并初始化 Python 后端虚拟环境
if not exist "%ROOT%backend\.venv\Scripts\python.exe" (
  echo [1/3] 首次运行：正在初始化果蝇大脑后端环境...
  where uv >nul 2>nul
  if %errorlevel%==0 (
    pushd "%ROOT%backend"
    call uv sync
    popd
  ) else (
    where python >nul 2>nul
    if not %errorlevel%==0 (
      echo [错误] 未检测到 Python 3.11+！请先安装 Python (勾选 Add to PATH) 或直接下载含内置后端的 FlyKingPro_Setup.exe 安装包。
      pause
      exit /b 1
    )
    pushd "%ROOT%backend"
    python -m venv .venv
    call .venv\Scripts\pip.exe install -e .
    popd
  )
)

:: 2. 检查前端依赖与构建
where pnpm >nul 2>nul
if %errorlevel%==0 (
  set "PKG=pnpm"
) else (
  where npm >nul 2>nul
  if not %errorlevel%==0 (
    echo [提示] 未检测到 Node.js，正在以轻量浏览器模式启动 FlyKing Pro (无需 Electron)...
    start "" "http://127.0.0.1:8765/"
    pushd "%ROOT%backend"
    set "PYTHONPATH=%ROOT%backend\src"
    .venv\Scripts\python.exe -m flyking.server --host 127.0.0.1 --port 8765
    pause
    exit /b 0
  )
  set "PKG=npm"
)

pushd "%ROOT%desktop"
if not exist "node_modules" (
  echo [2/3] 首次运行：正在安装桌面客户端依赖...
  call %PKG% install
  if not %errorlevel%==0 (
    echo [错误] 桌面依赖安装失败，请检查网络连接。
    pause
    exit /b 1
  )
)
if not exist "dist\index.html" (
  echo [3/3] 正在编译赛博电竞指挥台界面...
  call %PKG% run build
  if not %errorlevel%==0 (
    echo [错误] 前端编译失败！
    pause
    exit /b 1
  )
)

echo [启动] 正在打开 FlyKing Pro 商业双窗口桌面客户端 (支持透明悬浮窗与全局热键)...
call %PKG% run electron:start
if not %errorlevel%==0 (
  echo [错误] Electron 启动失败，请截图上述错误信息反馈。
  pause
)
popd
