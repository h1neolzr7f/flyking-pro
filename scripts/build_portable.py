"""Build the portable archive for the host OS, using the built desktop frontend."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
WINDOWS = os.name == "nt"
NAME = "FlyKingPro-Win64-Portable" if WINDOWS else "FlyKingPro-Linux-x64"
ARCHIVE = "zip" if WINDOWS else "gztar"


def main():
    dist = ROOT / "desktop" / "dist"
    if not (dist / "index.html").is_file():
        raise SystemExit("Build desktop/dist first (pnpm build).")
    with tempfile.TemporaryDirectory(prefix="flyking-package-") as temp:
        workspace = Path(temp)
        bundle = workspace / "stage" / "flyking-pro"
        subprocess.run(
            [sys.executable, "-m", "PyInstaller", "--onedir", "--noconfirm", "--noupx",
             "--name", "flyking-backend", "--paths", str(ROOT / "backend" / "src"),
             "--distpath", str(bundle / "runtime"), "--workpath", str(workspace / "build"),
             "--specpath", str(workspace),
             "--hidden-import=uvicorn.protocols.http.h11_impl",
             "--hidden-import=uvicorn.protocols.websockets.websockets_impl",
             "--hidden-import=uvicorn.lifespan.on", "--collect-submodules=pynput",
             "--collect-data=imageio_ffmpeg", str(ROOT / "scripts" / "portable" / "entry.py")],
            check=True,
        )
        for directory in ("assets", "plugins"):
            shutil.copytree(ROOT / directory, bundle / directory, ignore=shutil.ignore_patterns("__pycache__"))
        shutil.copytree(dist, bundle / "desktop" / "dist")
        for doc in ("README.md", "LICENSE", "THIRD_PARTY_LICENSES.md"):
            shutil.copy2(ROOT / doc, bundle)
        launcher = "start_win.bat" if WINDOWS else "start.sh"
        shutil.copy2(ROOT / "scripts" / "portable" / launcher, bundle)
        print(shutil.make_archive(str(ROOT / NAME), ARCHIVE, bundle.parent, bundle.name))


if __name__ == "__main__":
    main()
