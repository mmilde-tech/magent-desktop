# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — bridge protocol versions

from __future__ import annotations

BRIDGE_PROTOCOL_VERSION = "1"
BRIDGE_PACKAGE_VERSION = "0.3.57"


def version_payload() -> dict[str, str]:
    try:
        import config as magent_config

        core_version = getattr(magent_config, "__version__", "0.1.0")
    except Exception:
        core_version = "unknown"
    return {
        "protocol_version": BRIDGE_PROTOCOL_VERSION,
        "bridge_version": BRIDGE_PACKAGE_VERSION,
        "core_version": str(core_version),
    }