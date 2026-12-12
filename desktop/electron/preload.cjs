const { contextBridge, ipcRenderer } = require("electron");

function readArg(prefix, fallback) {
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const port = readArg("--flyking-port=", "8765");
const token = readArg("--flyking-token=", "");

contextBridge.exposeInMainWorld("flykingElectron", {
  isElectron: true,
  backendUrl: `http://127.0.0.1:${port}`,
  wsUrl: `ws://127.0.0.1:${port}/ws${token ? `?token=${encodeURIComponent(token)}` : ""}`,
  apiToken: token,
  toggleOverlay: (show) => ipcRenderer.invoke("overlay:toggle", show),
  snapOverlayToBounds: (bounds) => ipcRenderer.invoke("overlay:snap-to-game", bounds),
  setOverlayIgnoreMouse: (ignore) => ipcRenderer.send("overlay:set-ignore-mouse", ignore),
  getHotkeyWarnings: () => ipcRenderer.invoke("app:hotkey-warnings"),
  onOverlayVisibility: (cb) => {
    const listener = (_e, visible) => cb(Boolean(visible));
    ipcRenderer.on("overlay:visibility-changed", listener);
    return () => ipcRenderer.removeListener("overlay:visibility-changed", listener);
  },
  onOverlayCursor: (cb) => {
    const listener = (_e, pt) => cb(pt);
    ipcRenderer.on("overlay:cursor", listener);
    return () => ipcRenderer.removeListener("overlay:cursor", listener);
  },
});
