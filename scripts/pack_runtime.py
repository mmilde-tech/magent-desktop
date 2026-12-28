# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — shrink the bundled runtime's file count (faster install, fewer Defender scans)
"""Pack pure-Python packages of runtime\\Lib\\site-packages into runtime\\Lib\\site-packages.zip.

Run with the runtime's own python.exe (so the .pyc match its version), after pip install:

    runtime\\python.exe -s scripts\\pack_runtime.py runtime

* Drops install-only tooling (pip, setuptools, wheel): the runtime lives in read-only Program Files.
* Moves every top-level package/module that has no binary files and never uses __file__ into a zip,
  stored as source + unchecked hash-based .pyc (no recompiling on start, tracebacks keep their source).
* Imports each packed name from the zip in a fresh process; anything that fails goes back to the folder.

The zip is added to python*._pth ahead of Lib\\site-packages.
"""

from __future__ import annotations

import importlib._bootstrap_external as bext
import importlib.util
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

INSTALL_ONLY = ("pip", "setuptools", "wheel", "pkg_resources", "_distutils_hack")
BINARY_SUFFIXES = {".pyd", ".dll", ".so", ".exe", ".lib", ".a", ".dylib"}
# Never pack: entry points the app runs with -m / reads data from, or packages known to need real files.
KEEP_UNPACKED = {"magent", "magent_desktop_bridge", "certifi", "playwright", "pip"}


def _modname(p: Path) -> str:
    return p.name[:-3] if p.name.endswith(".py") else p.name


def _is_dist_meta(p: Path) -> bool:
    return p.name.endswith((".dist-info", ".egg-info", ".data"))


def drop_install_tooling(site: Path) -> int:
    removed = 0
    for entry in list(site.iterdir()):
        name = entry.name.lower()
        stem = name.split("-")[0]
        if stem in INSTALL_ONLY or name == "distutils-precedence.pth":
            removed += sum(1 for _ in entry.rglob("*")) + 1 if entry.is_dir() else 1
            shutil.rmtree(entry) if entry.is_dir() else entry.unlink()
    cache = site / "__pycache__"
    if cache.is_dir():
        for pyc in cache.glob("*.pyc"):
            if pyc.name.split(".")[0] in INSTALL_ONLY:
                pyc.unlink()
                removed += 1
    return removed


def _sources(entry: Path) -> list[Path]:
    if entry.is_file():
        return [entry]
    return [p for p in entry.rglob("*") if p.is_file() and "__pycache__" not in p.parts]


def packable(entry: Path) -> bool:
    if entry.name in KEEP_UNPACKED or entry.name.startswith(("_", ".")):
        # private top-level modules are usually tied to a binary or a .pth hook
        return False
    if entry.is_file():
        if entry.suffix != ".py":
            return False
    elif not (entry / "__init__.py").is_file():
        return False  # namespace packages may be shared with unpacked dists
    if _is_dist_meta(entry) or entry.name == "__pycache__" or entry.name == "bin":
        return False
    for f in _sources(entry):
        if f.suffix.lower() in BINARY_SUFFIXES:
            return False
        if f.suffix == ".py":
            text = f.read_text(encoding="utf-8", errors="replace")
            if "__file__" in text:
                return False
    return True


def _pyc(source: bytes, display: str) -> bytes:
    code = compile(source, display, "exec", dont_inherit=True, optimize=0)
    return bytes(bext._code_to_hash_pyc(code, importlib.util.source_hash(source), checked=False))


def write_zip(site: Path, zip_path: Path, entries: list[Path]) -> None:
    tmp = zip_path.with_suffix(".zip.tmp")
    with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for entry in entries:
            if entry.is_dir():
                # zipimport only finds a (namespace) sub-package when its directory has an entry
                for d in sorted([entry, *(p for p in entry.rglob("*") if p.is_dir() and p.name != "__pycache__")]):
                    if "__pycache__" not in d.parts:
                        zf.writestr(d.relative_to(site).as_posix() + "/", b"")
            for f in sorted(_sources(entry)):
                arc = f.relative_to(site).as_posix()
                data = f.read_bytes()
                zf.writestr(arc, data)
                if f.suffix == ".py":
                    zf.writestr(arc + "c", _pyc(data, f"site-packages.zip/{arc}"))
    tmp.replace(zip_path)


def import_check(python: str, names: list[str]) -> dict[str, str]:
    """Import each name in a fresh interpreter; return {name: error} for failures."""
    probe = (
        "import importlib, json, sys\n"
        "bad = {}\n"
        "for n in json.loads(sys.argv[1]):\n"
        "    try:\n"
        "        m = importlib.import_module(n)\n"
        "        if '.zip' not in (getattr(m, '__file__', '') or ''):\n"
        "            bad[n] = 'not loaded from zip: ' + str(getattr(m, '__file__', None))\n"
        "    except BaseException as e:\n"
        "        bad[n] = type(e).__name__ + ': ' + str(e)[:200]\n"
        "print(json.dumps(bad))\n"
    )
    out = subprocess.run(
        [python, "-s", "-c", probe, json.dumps(names)],
        capture_output=True, text=True, timeout=600,
    )
    if out.returncode != 0:
        raise RuntimeError(f"import check crashed: {out.stderr[-2000:]}")
    return json.loads(out.stdout.strip().splitlines()[-1])


def import_ok_unpacked(python: str, names: list[str]) -> set[str]:
    probe = (
        "import importlib, json, sys\n"
        "ok = []\n"
        "for n in json.loads(sys.argv[1]):\n"
        "    try:\n"
        "        importlib.import_module(n); ok.append(n)\n"
        "    except BaseException:\n"
        "        pass\n"
        "print(json.dumps(ok))\n"
    )
    out = subprocess.run([python, "-s", "-c", probe, json.dumps(names)], capture_output=True, text=True, timeout=600)
    if out.returncode != 0:
        raise RuntimeError(f"import probe crashed: {out.stderr[-2000:]}")
    return set(json.loads(out.stdout.strip().splitlines()[-1]))


def ensure_pth_entry(runtime: Path) -> None:
    """Put Lib\\site-packages.zip on sys.path, ahead of Lib\\site-packages."""
    pth = next(runtime.glob("python*._pth"))
    lines = pth.read_text(encoding="ascii").splitlines()
    if "Lib\\site-packages.zip" in lines:
        return
    i = lines.index("Lib\\site-packages")
    lines.insert(i, "Lib\\site-packages.zip")
    pth.write_bytes(("\r\n".join(lines) + "\r\n").encode("ascii"))


def count_files(root: Path) -> int:
    return sum(1 for p in root.rglob("*") if p.is_file())


def main() -> int:
    runtime = Path(sys.argv[1] if len(sys.argv) > 1 else "runtime").resolve()
    python = str(runtime / "python.exe")
    site = runtime / "Lib" / "site-packages"
    zip_path = runtime / "Lib" / "site-packages.zip"
    parking = runtime / "Lib" / "_packed"
    before = count_files(runtime)

    dropped = drop_install_tooling(site)
    ensure_pth_entry(runtime)

    candidates = [e for e in sorted(site.iterdir()) if packable(e)]
    names = [_modname(e) for e in candidates]
    # Only pack what imports cleanly today, so a failure after packing really is the zip's fault.
    importable = import_ok_unpacked(python, names)
    candidates = [e for e, n in zip(candidates, names) if n in importable]

    for _ in range(3):
        write_zip(site, zip_path, candidates)
        if parking.exists():
            shutil.rmtree(parking)
        parking.mkdir()
        for e in candidates:
            shutil.move(str(e), str(parking / e.name))
        bad = import_check(python, [_modname(e) for e in candidates])
        if not bad:
            break
        print(f"  back to folder (failed from zip): {bad}")
        for e in candidates:
            shutil.move(str(parking / e.name), str(site / e.name))
        candidates = [e for e in candidates if _modname(e) not in bad]
    else:
        raise SystemExit("pack_runtime: imports still failing after 3 rounds")
    shutil.rmtree(parking)

    # Compiled caches of the moved top-level modules
    cache = site / "__pycache__"
    if cache.is_dir():
        moved = {_modname(e) for e in candidates if e.name.endswith(".py")}
        for pyc in cache.glob("*.pyc"):
            if pyc.name.split(".")[0] in moved:
                pyc.unlink()

    after = count_files(runtime)
    print(json.dumps({
        "files_before": before,
        "files_after": after,
        "install_tooling_files_removed": dropped,
        "packed": len(candidates),
        "zip_mb": round(zip_path.stat().st_size / 1e6, 1),
    }))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
