/**
 * Replace all Windows icon groups in mAgent.exe (Electron ships its own atom icon).
 */
const path = require("node:path");
const fs = require("node:fs");
const ResEdit = require("resedit");

function resolveExe(appOutDir, winConfig) {
  const configured = winConfig?.executableName;
  if (configured) {
    const p = path.join(appOutDir, `${configured}.exe`);
    if (fs.existsSync(p)) return p;
  }
  const matches = fs
    .readdirSync(appOutDir)
    .filter((f) => f.endsWith(".exe") && !f.toLowerCase().includes("uninstall"));
  if (matches.length !== 1) {
    throw new Error(`Expected one .exe in ${appOutDir}, found: ${matches.join(", ")}`);
  }
  return path.join(appOutDir, matches[0]);
}

function embedIconWithResedit(exePath, icoPath) {
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const icons = iconFile.icons.map((item) => item.data);
  const data = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(data);
  const res = ResEdit.NtExecutableResource.from(exe);
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  if (groups.length === 0) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, icons);
  } else {
    for (const group of groups) {
      ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
        res.entries,
        group.id,
        group.lang,
        icons,
      );
    }
  }
  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
}

/** @param {import("app-builder-lib").AfterPackContext} context */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== "win32") return;

  const root = context.packager.projectDir;
  const icon = path.join(root, "build", "icon.ico");
  if (!fs.existsSync(icon)) {
    throw new Error(`Missing ${icon} — run npm run generate:icon`);
  }
  const iconBytes = fs.statSync(icon).size;
  if (iconBytes < 50_000) {
    throw new Error(
      `${icon} is ${iconBytes} bytes — expected BMP-style ICO for Windows exe icons (run npm run build:icon).`,
    );
  }

  const exe = resolveExe(context.appOutDir, context.packager.config?.win);
  embedIconWithResedit(exe, icon);
  const res = ResEdit.NtExecutableResource.from(ResEdit.NtExecutable.from(fs.readFileSync(exe)));
  const group = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)[0];
  const sample = group?.icons?.[0]?.dataSize ?? 0;
  if (sample > 0 && sample < 500) {
    throw new Error(
      `Icon embed looks like PNG-in-RT_ICON (id1 dataSize=${sample}); rebuild icon.ico with BMP ICO.`,
    );
  }
  console.log(`Replaced icon resources in ${exe}`);
};