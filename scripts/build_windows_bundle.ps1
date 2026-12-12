# FlyKing Pro - One-Command Commercial Windows Standalone Installer Builder
# Produces a zero-dependency FlyKingPro_Setup.exe bundling:
#   1. Frozen standalone Python connectome backend (--onedir: 3x faster startup & minimal AV false positives!)
#   2. Electron Studio + Transparent Click-Through HUD Overlay + 23k MaleCNS 3D Brain + 3D Desktop Fly
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

Write-Host "[1/3] Freezing Python 60Hz Connectome Backend via PyInstaller (--onedir)..." -ForegroundColor Cyan
Set-Location "$Root\backend"
if (-not (Test-Path ".venv\Scripts\python.exe")) {
    uv sync
}
.venv\Scripts\pip.exe install pyinstaller --quiet
.venv\Scripts\pyinstaller.exe `
    --onedir --noconsole --noconfirm --name flyking-backend `
    --paths src `
    --hidden-import uvicorn.logging `
    --hidden-import uvicorn.loops.auto `
    --hidden-import uvicorn.protocols.http.auto `
    --hidden-import uvicorn.protocols.websockets.auto `
    --hidden-import uvicorn.lifespan.on `
    --hidden-import edge_tts `
    --hidden-import mss `
    --hidden-import imageio_ffmpeg `
    src\flyking\server.py

Write-Host "[2/3] Building React + Three.js + TypeScript Commercial UI..." -ForegroundColor Cyan
Set-Location "$Root\desktop"
pnpm install
pnpm run build

Write-Host "[3/3] Packaging Standalone Windows NSIS Installer (.exe)..." -ForegroundColor Cyan
pnpm run electron:pack:win
Write-Host "DONE! Commercial installer ready in desktop\release\" -ForegroundColor Green
