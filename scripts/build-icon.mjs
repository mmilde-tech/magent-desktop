import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pngPathsToIco } from "./ico-from-pngs.mjs";

const require = createRequire(import.meta.url);
const ResEdit = require("resedit");
const pngToIcoImport = require("png-to-ico");
const pngToBmpIco =
  typeof pngToIcoImport === "function" ? pngToIcoImport : pngToIcoImport.default;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const build = path.join(root, "build");
const icoExe = path.join(build, "icon.ico");
const icoInstaller = path.join(build, "icon-installer.ico");
const sizes = [16, 24, 32, 48, 64, 128, 256];

function generatePngs() {
  const pyCandidates = [
    process.env.MAGENT_DESKTOP_PYTHON,
    path.join(root, "..", "magent", ".venv", "Scripts", "python.exe"),
    "python",
  ].filter(Boolean);
  const script = path.join(root, "scripts", "generate-magent-icon.py");
  for (const py of pyCandidates) {
    const r = spawnSync(py, [script], { cwd: root, stdio: "inherit" });
    if (r.status === 0) return true;
  }
  return false;
}

const png256 = path.join(build, "icon-256.png");
if (!fs.existsSync(png256) || !fs.existsSync(path.join(build, "icon-16.png"))) {
  if (!generatePngs()) {
    const publicPng = path.join(root, "public", "icon.png");
    if (fs.existsSync(publicPng) && !fs.existsSync(png256)) {
      fs.mkdirSync(build, { recursive: true });
      fs.copyFileSync(publicPng, png256);
    }
  }
}
if (!fs.existsSync(png256)) {
  console.error("Missing build/icon-256.png — run scripts/generate-magent-icon.py");
  process.exit(1);
}

const pngPaths = sizes
  .map((n) => path.join(build, `icon-${n}.png`))
  .filter((p) => fs.existsSync(p));

if (pngPaths.length < 2) {
  console.error("Need multiple build/icon-*.png files — run scripts/generate-magent-icon.py");
  process.exit(1);
}

// NSIS installer UI: small PNG-in-ICO (works in Setup.exe title bar).
fs.writeFileSync(icoInstaller, pngPathsToIco(pngPaths));

// mAgent.exe + shortcuts: classic BMP-in-ICO (required for Windows RT_ICON / shell).
const bmpBuf = await pngToBmpIco(pngPaths);
fs.writeFileSync(icoExe, bmpBuf);

for (const [label, file] of [
  ["icon-installer.ico", icoInstaller],
  ["icon.ico (exe)", icoExe],
]) {
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(file));
  const maxBmp = 400_000;
  const len = fs.statSync(file).size;
  if (iconFile.icons.length < sizes.length) {
    console.error(`${label}: expected ${sizes.length} sizes, got`, iconFile.icons.length);
    process.exit(1);
  }
  if (label.startsWith("icon.ico") && len < 50_000) {
    console.error(`${label}: ${len} bytes — BMP ICO should be much larger`);
    process.exit(1);
  }
  if (label.startsWith("icon.ico") && len > maxBmp) {
    console.error(`${label}: ${len} bytes exceeds ${maxBmp}`);
    process.exit(1);
  }
  console.log(`Wrote ${file} (${len} bytes, ${iconFile.icons.length} sizes)`);
}