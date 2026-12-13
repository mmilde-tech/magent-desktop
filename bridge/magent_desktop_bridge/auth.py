# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
# mAgent Desktop — bridge auth

from __future__ import annotations

import os
import secrets
from typing import Callable

from fastapi import HTTPException, Request, WebSocket
from starlette.middleware.base import BaseHTTPMiddleware

BRIDGE_TOKEN_ENV = "MAGENT_DESKTOP_BRIDGE_TOKEN"
ALLOWED_HOSTS = frozenset({"127.0.0.1:18742", "localhost:18742", "127.0.0.1", "localhost"})
ELECTRON_ORIGINS = frozenset({"null", "file://"})


def bridge_token() -> str:
    tok = (os.environ.get(BRIDGE_TOKEN_ENV) or "").strip()
    if not tok:
        raise RuntimeError(
            f"{BRIDGE_TOKEN_ENV} is not set — start the bridge from mAgent Desktop."
        )
    return tok


def generate_bridge_token() -> str:
    return secrets.token_urlsafe(32)


def _extract_token(request: Request) -> str | None:
    auth = request.headers.get("authorization") or ""
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    header = request.headers.get("x-magent-bridge-token")
    if header:
        return header.strip()
    return request.query_params.get("token")


def _host_ok(request: Request) -> bool:
    host = (request.headers.get("host") or "").split(",")[0].strip().lower()
    if not host:
        return True
    if host in ALLOWED_HOSTS:
        return True
    if host.startswith("127.0.0.1:") or host.startswith("localhost:"):
        return True
    return False


def _origin_ok(request: Request) -> bool:
    origin = (request.headers.get("origin") or "").strip()
    if not origin:
        return True
    if origin in ELECTRON_ORIGINS:
        return True
    if origin.startswith("http://127.0.0.1:") or origin.startswith("http://localhost:"):
        return True
    return False


def require_http_auth(request: Request) -> None:
    if not _host_ok(request):
        raise HTTPException(status_code=403, detail="Invalid Host")
    if not _origin_ok(request):
        raise HTTPException(status_code=403, detail="Origin not allowed")
    try:
        expected = bridge_token()
    except RuntimeError:
        raise HTTPException(status_code=503, detail="Bridge token not configured") from None
    presented = _extract_token(request)
    if not presented or not secrets.compare_digest(presented, expected):
        raise HTTPException(status_code=401, detail="Bridge token required")


async def require_ws_auth(websocket: WebSocket) -> None:
    if not _host_ok(websocket):
        await websocket.close(code=4403)
        raise HTTPException(status_code=403, detail="Invalid Host")
    presented = websocket.query_params.get("token") or websocket.headers.get(
        "x-magent-bridge-token"
    )
    try:
        expected = bridge_token()
    except RuntimeError:
        await websocket.close(code=1011)
        raise HTTPException(status_code=503, detail="Bridge token not configured") from None
    if not presented or not secrets.compare_digest(presented, expected):
        await websocket.close(code=4401)
        raise HTTPException(status_code=401, detail="Bridge token required")
    await websocket.accept()


class BridgeAuthMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, *, skip_paths: frozenset[str]) -> None:
        super().__init__(app)
        self._skip = skip_paths

    async def dispatch(self, request: Request, call_next: Callable):
        path = request.url.path
        if path in self._skip:
            return await call_next(request)
        require_http_auth(request)
        return await call_next(request)