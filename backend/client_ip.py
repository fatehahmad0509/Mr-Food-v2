"""
Single source of truth for the caller's IP (rate limit key, session row, logs,
login e-mail).

The app runs on Render behind Cloudflare, so the socket peer is a Cloudflare/
Render proxy address that changes all the time. Cloudflare puts the real client
address in `CF-Connecting-IP`, which it overwrites on every request it proxies.

X-Forwarded-For is deliberately NOT read: its leading entries are written by
the client itself (spoofable, a free way around rate limits) and its trailing
entries are the ever-changing proxy hops.

`CF-Connecting-IP` is only trustworthy if requests really come through
Cloudflare; see the deployment note in the final report / README.
"""

import ipaddress

from starlette.requests import HTTPConnection


def client_ip(request: HTTPConnection) -> str:
    """Real client IP; works with a Request or any HTTPConnection (ASGI scope)."""
    raw = request.headers.get("cf-connecting-ip", "").strip()
    if raw:
        try:
            # Validated so junk can't reach logs, the String(45) DB column or the mail.
            return str(ipaddress.ip_address(raw))
        except ValueError:
            pass
    return request.client.host if request.client else "unknown"
