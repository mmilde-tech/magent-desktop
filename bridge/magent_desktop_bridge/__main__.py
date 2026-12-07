# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — bridge to mAgent core

from __future__ import annotations

import argparse

from magent_desktop_bridge.server import DEFAULT_HOST, DEFAULT_PORT, run_server


def main() -> None:
    parser = argparse.ArgumentParser(description="mAgent Desktop bridge (WebSocket API)")
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = parser.parse_args()
    run_server(host=args.host, port=args.port)


if __name__ == "__main__":
    main()