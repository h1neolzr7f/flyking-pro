"""Smoke-test a release archive from a fresh extraction, without a browser."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import urlopen
import tarfile
import zipfile


def main():
    archive = Path(sys.argv[1]).resolve()
    windows = archive.suffix == ".zip"
    with tempfile.TemporaryDirectory(prefix="flyking release ") as temp:
        dest = Path(temp)
        if windows:
            with zipfile.ZipFile(archive) as bundle:
                bundle.extractall(dest)
        else:
            with tarfile.open(archive) as bundle:
                bundle.extractall(dest, filter="data")
        root = dest / "flyking-pro"
        exe = "flyking-backend.exe" if windows else "flyking-backend"
        launch = "start_win.bat" if windows else "start.sh"
        for required in [launch, f"runtime/flyking-backend/{exe}", "desktop/dist/index.html",
                         "plugins/models/flyking_danmaku_vision_v2.onnx"]:
            if not (root / required).is_file():
                raise SystemExit(f"Missing from archive: {required}")
        if not (root / "licenses").is_dir():
            raise SystemExit("Missing dependency notices")
        ffmpeg = root / "runtime" / "flyking-backend" / "_internal" / "imageio_ffmpeg" / "binaries"
        if any(ffmpeg.glob("ffmpeg-*")):
            raise SystemExit("Unexpected bundled FFmpeg executable")
        if windows != (os.name == "nt"):
            print("Archive layout OK; runtime launch requires the target OS.")
            return
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        args = [str(root / launch), "--no-browser", "--port", str(port)]
        # cmd.exe needs an unquoted executable token; run a path-free command
        # from the extraction directory using an explicit command interpreter.
        if windows:
            args = ["cmd.exe", "/d", "/c", launch, "--no-browser", "--port", str(port)]
        env = {**os.environ, "FLYKINGS_DATA_DIR": str(dest / "test data")}
        with tempfile.TemporaryFile(mode="w+b") as log:
            proc = subprocess.Popen(args, cwd=root if windows else dest, env=env,
                                    stdout=log, stderr=subprocess.STDOUT)
            try:
                base = f"http://127.0.0.1:{port}"
                for _ in range(120):
                    if proc.poll() is not None:
                        raise RuntimeError(f"Launcher exited: {proc.returncode}")
                    try:
                        with urlopen(base + "/api/health", timeout=1) as response:
                            health = json.load(response)
                        assert health["ok"] is True and health["dales_ok"] is True, health
                        break
                    except (URLError, TimeoutError):
                        time.sleep(0.5)
                else:
                    raise RuntimeError("Backend did not become healthy")
                with urlopen(base + "/", timeout=5) as response:
                    assert b'id="root"' in response.read(), "Frontend HTML missing"
                print(f"Extracted launcher, health API and frontend OK: {health}")
            except BaseException:
                log.seek(0)
                print(log.read().decode(errors="replace"), file=sys.stderr)
                raise
            finally:
                if windows:
                    subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                                   capture_output=True, check=False)
                elif proc.poll() is None:
                    proc.terminate()
                proc.wait(timeout=10)


if __name__ == "__main__":
    main()
