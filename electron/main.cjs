const { app, BrowserWindow, dialog, ipcMain, shell, Menu, nativeImage } = require("electron");
const { spawn } = require("child_process");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const pkg = require("../package.json");

const BRIDGE_HOST = "127.0.0.1";
const BRIDGE_PORT = 18742;
const isDev = !app.isPackaged;

if (process.platform === "win32") {
  app.setAppUserModelId("com.mmilde.magent.desktop");
}

let mainWindow = null;
let bridgeProc = null;
const bridgeToken = crypto.randomBytes(32).toString("base64url");
const EXPECTED_BRIDGE_PROTOCOL = "1";

function zoomStorePath() {
  return path.join(app.getPath("userData"), "zoom-level.json");
}

function readStoredZoomLevel() {
  try {
    const raw = fs.readFileSync(zoomStorePath(), "utf8");
    const n = Number(JSON.parse(raw));
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function writeStoredZoomLevel(level) {
  try {
    fs.mkdirSync(path.dirname(zoomStorePath()), { recursive: true });
    fs.writeFileSync(zoomStorePath(), JSON.stringify(level), "utf8");
  } catch {
    /* ignore */
  }
}

function focusedWindow() {
  return BrowserWindow.getFocusedWindow() ?? mainWindow;
}

function applyApplicationMenu() {
  const template = [
    ...(process.platform === "darwin"
      ? [{ role: "appMenu" }]
      : [
          {
            label: "File",
            submenu: [{ role: "quit" }],
          },
        ]),
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        ...(isDev
          ? [{ role: "reload" }, { role: "forceReload" }, { role: "toggleDevTools" }, { type: "separator" }]
          : []),
        { role: "zoomIn", accelerator: "CmdOrCtrl+=" },
        { role: "zoomOut", accelerator: "CmdOrCtrl+-" },
        { role: "resetZoom", accelerator: "CmdOrCtrl+0" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function projectRoot() {
  if (app.isPackaged) {
    return path.dirname(app.getPath("exe"));
  }
  return path.join(__dirname, "..");
}

function userEnvFile() {
  return path.join(app.getPath("userData"), "magent-desktop.env");
}

function parseEnvFile(envPath) {
  const out = {};
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/);
    if (m) out[m[1].trim()] = m[2].trim();
  }
  return out;
}

function writeUserEnv(vars) {
  const dest = userEnvFile();
  const lines = Object.entries(vars).map(([k, v]) => `${k}=${v}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, lines.join("\n") + "\n", "utf8");
}

function loadDesktopEnv() {
  const candidates = [
    path.join(projectRoot(), ".env.desktop.local"),
    path.join(process.resourcesPath || "", "magent-desktop.env"),
    userEnvFile(),
  ];
  for (const envPath of candidates) {
    if (!envPath || !fs.existsSync(envPath)) continue;
    const vars = parseEnvFile(envPath);
    if (vars.MAGENT_DESKTOP_PYTHON && !fs.existsSync(vars.MAGENT_DESKTOP_PYTHON)) {
      delete vars.MAGENT_DESKTOP_PYTHON;
    }
    if (vars.MAGENT_CORE_PATH && !fs.existsSync(vars.MAGENT_CORE_PATH)) {
      delete vars.MAGENT_CORE_PATH;
    }
    for (const [k, v] of Object.entries(vars)) {
      process.env[k] = v;
    }
    return;
  }
  seedUserEnvIfMissing();
}

function seedUserEnvIfMissing() {
  const dest = userEnvFile();
  if (fs.existsSync(dest)) return;
  const devEnv = path.join(projectRoot(), ".env.desktop.local");
  if (fs.existsSync(devEnv)) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(devEnv, dest);
    loadDesktopEnv();
    return;
  }
  if (!app.isPackaged) return;
  const magentGuess = path.resolve(projectRoot(), "..", "magent");
  const vars = { MAGENT_CORE_PATH: magentGuess };
  const py = firstExistingPython();
  if (py && py !== "python") vars.MAGENT_DESKTOP_PYTHON = py;
  writeUserEnv(vars);
  loadDesktopEnv();
}

/** Source checkout of mAgent core to put on PYTHONPATH; "" when the core is pip-installed in the bundled runtime. */
function magentCorePath() {
  const fromEnv = process.env.MAGENT_CORE_PATH;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  if (app.isPackaged) {
    if (packagedRuntimePython()) return "";
    return path.resolve(projectRoot(), "..", "magent");
  }
  return path.resolve(__dirname, "..", "..", "magent");
}

function bridgeRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "bridge");
  }
  return path.join(__dirname, "..", "bridge");
}

function packagedRuntimePython() {
  if (!app.isPackaged) return null;
  const rt = path.join(process.resourcesPath, "runtime", "python.exe");
  return fs.existsSync(rt) ? rt : null;
}

function firstExistingPython() {
  const candidates = [];
  const fromEnv = process.env.MAGENT_DESKTOP_PYTHON;
  if (fromEnv) candidates.push(fromEnv);
  const packaged = packagedRuntimePython();
  if (packaged) candidates.push(packaged);
  const core = magentCorePath();
  if (core) candidates.push(path.join(core, ".venv", "Scripts", "python.exe"));
  candidates.push(path.join(bridgeRoot(), ".venv", "Scripts", "python.exe"));
  candidates.push(path.join(projectRoot(), "bridge", ".venv", "Scripts", "python.exe"));
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return "python";
}

function bridgePython() {
  loadDesktopEnv();
  return firstExistingPython();
}

/** -s for the bundled runtime: embeddable Python would otherwise load the user's %APPDATA%\Python site-packages. */
function pythonIsolationArgs(py) {
  const bundled = packagedRuntimePython();
  return bundled && py === bundled ? ["-s"] : [];
}

function bridgeLogPath() {
  return path.join(app.getPath("userData"), "logs", "bridge.log");
}

function appendBridgeLog(chunk) {
  try {
    const dest = bridgeLogPath();
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.appendFileSync(dest, chunk);
  } catch {
    /* ignore */
  }
}

function readBridgeLogTail(maxLines = 36) {
  try {
    const lines = fs.readFileSync(bridgeLogPath(), "utf8").split(/\r?\n/);
    return lines.slice(-maxLines).join("\n");
  } catch {
    return "";
  }
}

function showBridgeSetupError(err) {
  const py = bridgePython();
  const tail = readBridgeLogTail();
  const msg =
    `Cannot start the mAgent Python bridge.\n\n` +
    `${err && err.message ? err.message : err}\n\n` +
    `Python tried: ${py}\n` +
    `Core path: ${magentCorePath() || "bundled runtime (pip package magent-agent)"}\n` +
    `Log: ${bridgeLogPath()}\n\n` +
    (tail ? `--- bridge log (tail) ---\n${tail}\n\n` : "") +
    (app.isPackaged
      ? `Fix: reinstall mAgent Desktop (the installer ships its own Python runtime).\n\n`
      : `Fix: open PowerShell and run:\n` +
        `  cd ${projectRoot()}\n` +
        `  powershell -ExecutionPolicy Bypass -File scripts\\setup.ps1\n\n`) +
    `Terminal mAgent is unchanged.`;
  dialog.showErrorBox("mAgent Desktop", msg);
}

async function bridgeHealthDetailed() {
  try {
    const res = await fetch(`http://${BRIDGE_HOST}:${BRIDGE_PORT}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { ok: false, mismatch: false };
    const body = await res.json();
    const proto = String(body.protocol_version || "");
    const bridgeVer = String(body.bridge_version || "");
    if (!proto) return { ok: false, mismatch: true, body };
    const mismatch =
      proto !== EXPECTED_BRIDGE_PROTOCOL || (bridgeVer && bridgeVer !== String(pkg.version));
    return { ok: !mismatch, mismatch, body };
  } catch {
    return { ok: false, mismatch: false };
  }
}

async function bridgeHealthOk() {
  const h = await bridgeHealthDetailed();
  return h.ok;
}

function killProcessListeningOnPort(port) {
  return new Promise((resolve) => {
    if (process.platform !== "win32") {
      resolve();
      return;
    }
    const script = [
      "$c = Get-NetTCPConnection -LocalPort",
      String(port),
      "-State Listen -ErrorAction SilentlyContinue | Select-Object -First 1;",
      "if ($c) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }",
    ].join(" ");
    const child = spawn(
      "powershell",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script],
      { windowsHide: true },
    );
    child.on("exit", () => resolve());
    child.on("error", () => resolve());
    setTimeout(resolve, 4000);
  });
}

async function replaceStaleBridgeListener() {
  if (bridgeProc) return;
  const health = await bridgeHealthDetailed();
  if (!health.body) return;
  await killProcessListeningOnPort(BRIDGE_PORT);
}

function startBridge() {
  if (bridgeProc) return;
  loadDesktopEnv();
  const py = bridgePython();
  const core = magentCorePath();
  const bridge = bridgeRoot();

  if (py !== "python" && !fs.existsSync(py)) {
    showBridgeSetupError(new Error(`ENOENT: Python not found at ${py}`));
    return;
  }

  const env = {
    ...process.env,
    PYTHONUTF8: "1",
    MAGENT_DESKTOP_BRIDGE: "1",
    MAGENT_DESKTOP_BRIDGE_TOKEN: bridgeToken,
    PYTHONPATH: [core, bridge, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter),
  };

  try {
    bridgeProc = spawn(py, [...pythonIsolationArgs(py), "-m", "magent_desktop_bridge", "--port", String(BRIDGE_PORT)], {
      cwd: bridge,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
  } catch (err) {
    showBridgeSetupError(err);
    return;
  }

  bridgeProc.on("error", (err) => {
    bridgeProc = null;
    showBridgeSetupError(err);
  });

  bridgeProc.stdout.on("data", (d) => {
    appendBridgeLog(`[stdout] ${d}`);
    if (isDev) process.stdout.write(`[bridge] ${d}`);
  });
  bridgeProc.stderr.on("data", (d) => {
    appendBridgeLog(`[stderr] ${d}`);
    if (isDev) process.stderr.write(`[bridge] ${d}`);
  });
  bridgeProc.on("exit", (code) => {
    bridgeProc = null;
    if (isDev) console.log("[bridge] exited", code);
  });
}

function stopBridge() {
  if (bridgeProc) {
    bridgeProc.kill();
    bridgeProc = null;
  }
}

function magentPythonEnv() {
  loadDesktopEnv();
  const py = bridgePython();
  const core = magentCorePath();
  const bridge = bridgeRoot();
  return {
    py,
    env: {
      ...process.env,
      PYTHONUTF8: "1",
      MAGENT_DESKTOP_BRIDGE: "1",
      MAGENT_DESKTOP_BRIDGE_TOKEN: bridgeToken,
      PYTHONPATH: [core, bridge, process.env.PYTHONPATH].filter(Boolean).join(path.delimiter),
    },
    cwd: bridge,
  };
}

function runMagentPythonOneLiner(expr) {
  const { py, env, cwd } = magentPythonEnv();
  return new Promise((resolve) => {
    if (py !== "python" && !fs.existsSync(py)) {
      resolve();
      return;
    }
    const child = spawn(py, [...pythonIsolationArgs(py), "-c", expr], {
      env,
      cwd,
      windowsHide: true,
      stdio: "ignore",
    });
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    child.on("exit", finish);
    child.on("error", finish);
    setTimeout(finish, 15000);
  });
}

async function stopModelServers() {
  // Importing the bridge first maps the legacy core/config names onto magent.* (core 0.3+).
  const expr =
    "import magent_desktop_bridge; " +
    "from core.user_settings import load_and_apply; load_and_apply(); " +
    "import config; config.refresh_vision_settings(); " +
    "from core import llama_server; llama_server.shutdown_on_agent_exit()";
  await runMagentPythonOneLiner(expr);
}

let shuttingDown = false;

function installEditableContextMenu(wc, win) {
  wc.on("context-menu", (event, params) => {
    if (!params.isEditable) return;

    event.preventDefault();

    const template = [];

    if (params.misspelledWord) {
      const suggestions = params.dictionarySuggestions || [];
      for (const label of suggestions.slice(0, 8)) {
        template.push({
          label,
          click: () => wc.replaceMisspelling(label),
        });
      }
      if (suggestions.length > 0) {
        template.push({ type: "separator" });
      }
      template.push({
        label: `Add "${params.misspelledWord}" to dictionary`,
        click: () => {
          wc.session.addWordToSpellCheckerDictionary(params.misspelledWord);
        },
      });
      template.push({ type: "separator" });
    }

    if (params.selectionText) {
      template.push({ role: "copy" });
    }
    template.push({ role: "paste" });
    if (params.selectionText) {
      template.push({ role: "cut" });
    }
    template.push({ type: "separator" }, { role: "selectAll" });

    Menu.buildFromTemplate(template).popup({ window: win });
  });
}

function resolveAppIcon() {
  const candidates = [];
  if (app.isPackaged) {
    // Square PNG only — wide wordmarks / PNG-in-ICO confuse the Windows taskbar.
    candidates.push(path.join(process.resourcesPath || "", "magent.png"));
    candidates.push(path.join(path.dirname(process.execPath), "resources", "magent.png"));
  } else {
    candidates.push(path.join(projectRoot(), "public", "icon.png"));
    candidates.push(path.join(projectRoot(), "build", "icon-256.png"));
  }
  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function createWindow() {
  const winIcon = resolveAppIcon();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#0c0c0e",
    titleBarStyle: "hiddenInset",
    icon: winIcon,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  const wc = mainWindow.webContents;
  try {
    wc.session.setSpellCheckerLanguages(["en-US", "en-GB"]);
  } catch {
    /* older Electron builds */
  }
  wc.setZoomLevel(readStoredZoomLevel());
  wc.on("zoom-changed", () => {
    writeStoredZoomLevel(wc.getZoomLevel());
  });
  installEditableContextMenu(wc, mainWindow);

  wc.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        void shell.openExternal(url);
      }
    } catch {
      /* ignore */
    }
    return { action: "deny" };
  });
  wc.on("will-navigate", (event, url) => {
    if (isDev && url.startsWith("http://127.0.0.1:5173")) return;
    if (url.startsWith("file://")) return;
    event.preventDefault();
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        void shell.openExternal(url);
      }
    } catch {
      /* ignore */
    }
  });

  if (isDev) {
    mainWindow.loadURL("http://127.0.0.1:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

async function waitForBridge(maxMs = 45000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    if (await bridgeHealthOk()) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.on("before-quit", (event) => {
  if (shuttingDown) return;
  event.preventDefault();
  shuttingDown = true;
  void (async () => {
    await stopModelServers();
    stopBridge();
    app.exit(0);
  })();
});

app.whenReady().then(async () => {
  applyApplicationMenu();
  await replaceStaleBridgeListener();
  const health = await bridgeHealthDetailed();
  if (!health.ok) {
    if (health.mismatch && bridgeProc) stopBridge();
    if (!bridgeProc) startBridge();
  }
  const ok = await waitForBridge();
  if (!ok) {
    showBridgeSetupError(
      new Error(
        "Bridge did not start on port 18742. Check that Python and magent-desktop-bridge are installed (run: powershell -ExecutionPolicy Bypass -File scripts\\setup.ps1).",
      ),
    );
  }
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (shuttingDown) return;
  shuttingDown = true;
  void (async () => {
    await stopModelServers();
    stopBridge();
    if (process.platform !== "darwin") app.quit();
  })();
});

ipcMain.handle("pick-workspace", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
    title: "Choose project folder",
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle("ensure-bridge", async () => {
  if (bridgeProc) {
    if (await bridgeHealthOk()) return waitForBridge(5000);
    stopBridge();
  }
  await replaceStaleBridgeListener();
  if (!(await bridgeHealthOk())) {
    await killProcessListeningOnPort(BRIDGE_PORT);
    startBridge();
  }
  return waitForBridge(20000);
});

ipcMain.handle("get-bridge-url", () => {
  const q = encodeURIComponent(bridgeToken);
  return `ws://${BRIDGE_HOST}:${BRIDGE_PORT}/ws?token=${q}`;
});

ipcMain.handle("get-bridge-token", () => bridgeToken);

ipcMain.handle("get-bridge-http", () => `http://${BRIDGE_HOST}:${BRIDGE_PORT}`);

ipcMain.handle("pick-image", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openFile"],
    title: "Attach image",
    filters: [
      { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] },
    ],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return result.filePaths[0];
});

ipcMain.handle("open-external", async (_e, url) => {
  await shell.openExternal(url);
});

ipcMain.handle("open-folder", async (_e, folder) => {
  if (typeof folder !== "string" || !folder.trim()) return "No folder";
  try {
    if (!fs.statSync(folder).isDirectory()) return "Not a folder";
  } catch {
    return "Folder not found";
  }
  return shell.openPath(folder);
});

ipcMain.handle("default-workspace", () => {
  loadDesktopEnv();
  const core = magentCorePath();
  if (fs.existsSync(core) && fs.statSync(core).isDirectory()) {
    return core;
  }
  return process.env.USERPROFILE || process.env.HOME || "";
});

ipcMain.handle("get-setup-status", async () => {
  const py = bridgePython();
  let bridgeOk = false;
  try {
    const res = await fetch(`http://${BRIDGE_HOST}:${BRIDGE_PORT}/health`);
    bridgeOk = res.ok;
  } catch {
    bridgeOk = false;
  }
  return {
    bridgeOk,
    pythonPath: py,
    packaged: app.isPackaged,
    runtimeReady: fs.existsSync(py) || py === "python",
  };
});