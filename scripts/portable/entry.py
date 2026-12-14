"""Entry point for the frozen browser-mode backend."""
import argparse
import multiprocessing
import os
from pathlib import Path
import sys
import threading
import time
from urllib.error import URLError
from urllib.request import urlopen
import webbrowser


def open_when_ready(url):
    for _ in range(100):
        try:
            with urlopen(url + "api/health", timeout=1):
                pass
        except (URLError, TimeoutError):
            time.sleep(0.2)
        else:
            webbrowser.open(url)
            return


def main():
    multiprocessing.freeze_support()
    parser = argparse.ArgumentParser(description="FlyKing Pro portable launcher")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    root = Path(sys.executable).resolve().parents[2]
    os.environ["FLYKINGS_RESOURCE_DIR"] = str(root)
    os.environ["FLYKINGS_DIST_DIR"] = str(root / "desktop" / "dist")

    import uvicorn
    from flyking.server import app

    url = f"http://127.0.0.1:{args.port}/"
    config = uvicorn.Config(app, host="127.0.0.1", port=args.port, log_level="warning",
                            loop="asyncio", http="h11", ws="websockets", lifespan="on")
    print(f"FlyKing Pro: {url}", flush=True)
    if not args.no_browser:
        threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
    uvicorn.Server(config).run()


if __name__ == "__main__":
    main()
