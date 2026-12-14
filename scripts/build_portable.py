"""Build the portable archive for the host OS, using the built desktop frontend."""
from importlib.metadata import distributions
import os
from pathlib import Path
import shutil
import subprocess
import sys
import sysconfig
import tempfile

ROOT = Path(__file__).resolve().parents[1]
WINDOWS = os.name == "nt"
NAME = "FlyKingPro-Win64-Portable" if WINDOWS else "FlyKingPro-Linux-x64"
ARCHIVE = "zip" if WINDOWS else "gztar"


def copy_dependency_notices(bundle):
    notices = bundle / "licenses"
    notices.mkdir()
    for candidate in (Path(sys.base_prefix) / "LICENSE.txt", Path(sysconfig.get_path("stdlib")) / "LICENSE.txt"):
        if candidate.is_file():
            shutil.copy2(candidate, notices / "Python.txt")
            break
    for package in distributions():
        for entry in package.files or ():
            if len(entry.parts) > 1 and entry.parts[0].endswith(".dist-info") and (
                "licenses" in entry.parts[1:] or entry.name.lower().startswith(("license", "copying", "notice"))
            ):
                source = Path(package.locate_file(entry))
                if source.is_file():
                    target = notices.joinpath(*entry.parts)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(source, target)


def main():
    dist = ROOT / "desktop" / "dist"
    if not (dist / "index.html").is_file():
        raise SystemExit("Build desktop/dist first (pnpm build).")
    with tempfile.TemporaryDirectory(prefix="flyking-package-") as temp:
        workspace = Path(temp)
        bundle = workspace / "stage" / "flyking-pro"
        input_backend = "_win32" if WINDOWS else "_xorg"
        subprocess.run(
            [sys.executable, "-m", "PyInstaller", "--onedir", "--noconfirm", "--noupx",
             "--name", "flyking-backend", "--paths", str(ROOT / "backend" / "src"),
             "--distpath", str(bundle / "runtime"), "--workpath", str(workspace / "build"),
             "--specpath", str(workspace),
             "--hidden-import=uvicorn.protocols.http.h11_impl",
             "--hidden-import=uvicorn.protocols.websockets.websockets_impl",
             "--hidden-import=uvicorn.lifespan.on",
             f"--hidden-import=pynput.keyboard.{input_backend}",
             f"--hidden-import=pynput.mouse.{input_backend}",
             str(ROOT / "scripts" / "portable" / "entry.py")],
            check=True,
        )
        # FFmpeg is optional for video export; do not redistribute the separate
        # encoder executable that the imageio-ffmpeg PyInstaller hook collects.
        binaries = bundle / "runtime" / "flyking-backend" / "_internal" / "imageio_ffmpeg" / "binaries"
        if binaries.is_dir():
            for encoder in binaries.glob("ffmpeg-*"):
                if encoder.is_file():
                    encoder.unlink()
        copy_dependency_notices(bundle)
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
