"""
Access log (pure ASGI middleware, no BaseHTTPMiddleware: responses are passed
through untouched, so streaming and background tasks keep working).

One line per request: method, path, status, duration and the real client IP.
uvicorn's own access log is silenced because it would print the proxy address.
The query string is never logged (it can carry tokens or personal data).
"""

import logging
import time

from starlette.requests import HTTPConnection

from client_ip import client_ip

logger = logging.getLogger("access")

# Liveness probes / uptime pings would drown the log.
HEALTH_PATHS = frozenset({"/", "/health", "/healthz"})


def silence_uvicorn_access_log() -> None:
    """Keep uvicorn.access quiet even if the start command omits --no-access-log."""
    uv = logging.getLogger("uvicorn.access")
    uv.handlers.clear()
    uv.propagate = False
    uv.disabled = True


class AccessLogMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] in HEALTH_PATHS:
            await self.app(scope, receive, send)
            return

        status = None
        start = time.perf_counter()

        async def send_wrapper(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception:
            self._log(scope, status or 500, start)
            raise
        self._log(scope, status or 500, start)

    @staticmethod
    def _log(scope, status: int, start: float) -> None:
        # unicode_escape: a %0a in the path must not forge extra log lines.
        path = scope["path"].encode("unicode_escape").decode("ascii")
        logger.info(
            "%s %s %d %.1fms ip=%s",
            scope["method"], path, status,
            (time.perf_counter() - start) * 1000,
            client_ip(HTTPConnection(scope)),
        )
