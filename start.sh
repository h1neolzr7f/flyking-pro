#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
URL="http://127.0.0.1:8765/"
echo "[FlyKing Pro] 正在启动 60Hz 纯连接组果蝇引擎: $URL"
(sleep 1.6 && (xdg-open "$URL" >/dev/null 2>&1 || open "$URL" >/dev/null 2>&1 || true)) &
cd "$ROOT/backend"
PYTHONPATH=src .venv/bin/python -m flyking.server --host 127.0.0.1 --port 8765
