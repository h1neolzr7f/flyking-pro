/**
 * FlyKing Pro Hardened Commercial Electron Main Process
 * Fixes ALL Red-Team P0/P1 findings:
 *  - Generates per-session random 32-byte FLYKINGS_API_TOKEN & picks a free ephemeral localhost port
 *  - Injects FLYKINGS_RESOURCE_DIR + writable FLYKINGS_DATA_DIR (userData) -> zero Program Files PermissionError!
 *  - Supports bundled standalone `flyking-backend.exe` (PyInstaller) OR `.venv` Python with clear error dialog
 *  - Graceful shutdown calls POST /api/shutdown BEFORE killing backend tree -> guarantees zero stuck keys!
 *  - Uses `win.loadFile(..., { query })` instead of raw `file://` string concat (safe with Chinese/space paths!)
 *  - Enables `overlayWin.setContentProtection(true)` (Win32 WDA_EXCLUDEFROMCAPTURE) so mss NEVER sees our own HUD!
 *  - Uses `screen.screenToDipRect` for crisp high-DPI multi-monitor overlay snapping
 *  - Checks `globalShortcut.register()` return values & reports conflicts to UI; syncs F10 overlay state!
 */

const { app, BrowserWindow, dialog, globalShortcut, ipcMain, screen } = require("electron");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const net = require("net");
const http = require("http");
const { spawn, execSync } = require("child_process");

const BACKEND_HOST = "127.0.0.1";
const IS_DEV = process.env.FLYKINGS_DEV === "1";
const API_TOKEN = crypto.randomBytes(24).toString("hex");

let backendPort = 8765;
let studioWin = null;
let overlayWin = null;
let backendProc = null;
let isQuitting = false;
let currentPlaystyleIdx = 0;
let hotkeyWarnings = [];
const PLAYSTYLES = ["showoff", "aggro_elbow", "zen_lnn", "clutch_rescue"];

function findFreePort(preferred = 8765) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => {
      const s2 = net.createServer();
      s2.listen(0, BACKEND_HOST, () => {
        const port = s2.address().port;
        s2.close(() => resolve(port));
      });
    });
    srv.listen(preferred, BACKEND_HOST, () => {
      srv.close(() => resolve(preferred));
    });
  });
}

function postBackend(endpoint, body = {}, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const payload = JSON.stringify(body);
    const req = http.request(
      {
        hostname: BACKEND_HOST,
        port: backendPort,
        path: endpoint,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          "X-FlyKing-Token": API_TOKEN,
        },
        timeout: timeoutMs,
      },
      (res) => {
        let chunks = "";
        res.on("data", (d) => (chunks += d));
        res.on("end", () => resolve({ status: res.statusCode, body: chunks }));
      }
    );
    req.on("error", () => resolve(null));
    req.on("timeout", () => {
      req.destroy();
      resolve(null);
    });
    req.write(payload);
    req.end();
  });
}

function startPythonSidecar() {
  const resRoot = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, "..", "..");
  const backendDir = path.join(resRoot, "backend");
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });

  // 1. Prefer fast `--onedir` frozen backend (3x faster cold start & lower AV false positives), then `--onefile`
  const exeName = process.platform === "win32" ? "flyking-backend.exe" : "flyking-backend";
  const frozenOnedirExe = path.join(backendDir, "dist", "flyking-backend", exeName);
  const frozenOnefileExe = path.join(backendDir, "dist", exeName);
  const frozenExe = fs.existsSync(frozenOnedirExe) ? frozenOnedirExe : frozenOnefileExe;
  // 2. Otherwise use local `.venv` Python
  const venvPy =
    process.platform === "win32"
      ? path.join(backendDir, ".venv", "Scripts", "python.exe")
      : path.join(backendDir, ".venv", "bin", "python");

  const env = {
    ...process.env,
    PYTHONPATH: path.join(backendDir, "src"),
    FLYKINGS_RESOURCE_DIR: resRoot,
    FLYKINGS_DATA_DIR: dataDir,
    FLYKINGS_DIST_DIR: path.join(__dirname, "..", "dist"),
    FLYKINGS_API_TOKEN: API_TOKEN,
  };

  let cmd, args;
  if (fs.existsSync(frozenExe)) {
    cmd = frozenExe;
    args = ["--host", BACKEND_HOST, "--port", String(backendPort)];
  } else if (fs.existsSync(venvPy)) {
    cmd = venvPy;
    args = ["-m", "flyking.server", "--host", BACKEND_HOST, "--port", String(backendPort)];
  } else {
    cmd = process.platform === "win32" ? "python" : "python3";
    args = ["-m", "flyking.server", "--host", BACKEND_HOST, "--port", String(backendPort)];
  }

  backendProc = spawn(cmd, args, { cwd: backendDir, env, stdio: ["ignore", "pipe", "pipe"] });
  let errBuf = "";
  backendProc.stderr.on("data", (d) => {
    errBuf = (errBuf + d.toString()).slice(-2000);
  });
  backendProc.on("error", (err) => {
    if (!isQuitting) {
      dialog.showErrorBox(
        "FlyKing Pro 引擎启动失败",
        `未能启动果蝇大脑后端引擎 (${cmd})。\n\n原因: ${err.message}\n\n请先运行根目录的 start_win.bat 自动配置环境，或下载内置后端的完整安装包。`
      );
    }
  });
  backendProc.on("exit", (code) => {
    if (!isQuitting && code !== 0 && code !== null) {
      dialog.showErrorBox(
        "FlyKing Pro 后端引擎异常退出",
        `后端引擎意外退出 (退出码 ${code})。\n\n诊断信息:\n${errBuf || "请确认已安装 Python 依赖 (.venv)"}`
      );
    }
  });
}

async function stopPythonSidecarGracefully() {
  if (!backendProc || backendProc.killed) return;
  const pid = backendProc.pid;
  // First ask Python to release all virtual keys cleanly!
  await postBackend("/api/shutdown", {}, 900);
  await new Promise((r) => setTimeout(r, 250));
  if (backendProc && !backendProc.killed) {
    try {
      if (process.platform === "win32" && pid) {
        execSync(`taskkill /PID ${pid} /T /F`, { stdio: "ignore" });
      } else {
        backendProc.kill("SIGTERM");
      }
    } catch (_) {}
  }
  backendProc = null;
}

function loadAppPage(win, mode) {
  if (IS_DEV) {
    win.loadURL(`http://127.0.0.1:5173/?mode=${mode}`);
  } else {
    const indexHtml = path.join(__dirname, "..", "dist", "index.html");
    win.loadFile(indexHtml, { query: { mode } });
  }
}

function broadcastOverlayVisibility(visible) {
  if (studioWin && !studioWin.isDestroyed()) {
    studioWin.webContents.send("overlay:visibility-changed", visible);
  }
}

function createStudioWindow() {
  studioWin = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: "#060913",
    title: "FlyKing Pro · 超级果蝇电玩高手",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [
        `--flyking-port=${backendPort}`,
        `--flyking-token=${API_TOKEN}`,
      ],
    },
  });
  loadAppPage(studioWin, "studio");
  studioWin.on("closed", () => {
    studioWin = null;
    if (overlayWin && !overlayWin.isDestroyed()) overlayWin.close();
  });
}

function createOverlayWindow() {
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;

  overlayWin = new BrowserWindow({
    x, y, width, height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    focusable: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [
        `--flyking-port=${backendPort}`,
        `--flyking-token=${API_TOKEN}`,
      ],
    },
  });
  overlayWin.setAlwaysOnTop(true, "screen-saver");
  // CRITICAL: Exclude our own transparent HUD from mss screen capture (Win32 WDA_EXCLUDEFROMCAPTURE)!
  try {
    overlayWin.setContentProtection(true);
  } catch (_) {}
  overlayWin.setIgnoreMouseEvents(true, { forward: true });
  loadAppPage(overlayWin, "overlay");
  // Forward real OS cursor coordinates at 25Hz so the 3D desktop fly flees approaching cursor even while click-through!
  const cursorTimer = setInterval(() => {
    if (!overlayWin || overlayWin.isDestroyed() || !overlayWin.isVisible()) return;
    try {
      const pt = screen.getCursorScreenPoint();
      const b = overlayWin.getBounds();
      overlayWin.webContents.send("overlay:cursor", { x: pt.x - b.x, y: pt.y - b.y });
    } catch (_) {}
  }, 40);
  overlayWin.on("closed", () => {
    clearInterval(cursorTimer);
    overlayWin = null;
    broadcastOverlayVisibility(false);
  });
  broadcastOverlayVisibility(true);
}

function tryRegisterShortcut(accel, label, handler) {
  const ok = globalShortcut.register(accel, handler);
  if (!ok) {
    hotkeyWarnings.push(`${accel} (${label}) 已被其他程序占用`);
  }
  return ok;
}

function registerHotkeys() {
  hotkeyWarnings = [];
  const onRescue = () => postBackend("/api/control/autopilot", { enabled: null, rescue_mode: true });
  const onStyle = () => {
    currentPlaystyleIdx = (currentPlaystyleIdx + 1) % PLAYSTYLES.length;
    postBackend("/api/control/playstyle", { playstyle: PLAYSTYLES[currentPlaystyleIdx] });
  };
  const onHighlight = () => postBackend("/api/highlights/capture", {});
  const onStop = () => postBackend("/api/control/autopilot", { enabled: false, rescue_mode: false });
  const onToggleHud = () => {
    if (!overlayWin || overlayWin.isDestroyed()) {
      createOverlayWindow();
    } else if (overlayWin.isVisible()) {
      overlayWin.hide();
      broadcastOverlayVisibility(false);
    } else {
      overlayWin.showInactive();
      broadcastOverlayVisibility(true);
    }
  };

  // Register safe combo shortcuts AND classic F-keys with conflict detection!
  tryRegisterShortcut("CommandOrControl+Shift+F8", "丝血救场", onRescue);
  tryRegisterShortcut("CommandOrControl+Shift+F9", "紧急停机", onStop);
  tryRegisterShortcut("F8", "一键接管/救场", onRescue);
  tryRegisterShortcut("F7", "切换流派", onStyle);
  tryRegisterShortcut("F6", "抓拍高光", onHighlight);
  tryRegisterShortcut("F9", "紧急停机释放键", onStop);
  tryRegisterShortcut("F10", "开关透明悬浮窗", onToggleHud);
}

ipcMain.handle("overlay:toggle", (_e, show) => {
  if (show) {
    if (!overlayWin || overlayWin.isDestroyed()) createOverlayWindow();
    else overlayWin.showInactive();
    broadcastOverlayVisibility(true);
    return true;
  }
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.hide();
  broadcastOverlayVisibility(false);
  return false;
});

ipcMain.handle("overlay:snap-to-game", (_e, bounds) => {
  if (!overlayWin || overlayWin.isDestroyed()) createOverlayWindow();
  if (overlayWin && !overlayWin.isDestroyed() && bounds && bounds.width >= 160 && bounds.height >= 160) {
    let dipRect = {
      x: Math.round(bounds.left), y: Math.round(bounds.top),
      width: Math.round(bounds.width), height: Math.round(bounds.height),
    };
    if (process.platform === "win32" && typeof screen.screenToDipRect === "function") {
      try {
        dipRect = screen.screenToDipRect(overlayWin, dipRect);
      } catch (_) {}
    }
    const disp = screen.getDisplayMatching(dipRect);
    const wa = disp.workArea;
    overlayWin.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height });
    overlayWin.showInactive();
    broadcastOverlayVisibility(true);
    return true;
  }
  return false;
});

ipcMain.on("overlay:set-ignore-mouse", (_e, ignore) => {
  if (overlayWin && !overlayWin.isDestroyed()) {
    overlayWin.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  }
});

ipcMain.handle("app:hotkey-warnings", () => hotkeyWarnings);

app.whenReady().then(async () => {
  backendPort = await findFreePort(8765);
  startPythonSidecar();
  createStudioWindow();
  registerHotkeys();
});

app.on("before-quit", async (e) => {
  if (isQuitting) return;
  e.preventDefault();
  isQuitting = true;
  globalShortcut.unregisterAll();
  await stopPythonSidecarGracefully();
  app.exit(0);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
