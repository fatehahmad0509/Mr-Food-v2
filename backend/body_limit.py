"""
Request body size limit (pure ASGI middleware).

FastAPI reads and parses the whole JSON body BEFORE auth, rate limiting and the
Pydantic size validators run. Without this middleware anyone (even without
logging in) could send a several-hundred-MB body and exhaust the server memory.

- Requests with a Content-Length above the limit are rejected with 413 before
  a single byte of the body is read.
- Requests without Content-Length (chunked) are read up to the limit and then
  handed to the app unchanged; above the limit they get 413 as well.
"""

import json

REQUEST_TOO_LARGE_MSG = "Request body is too large."


class BodySizeLimitMiddleware:
    def __init__(self, app, max_bytes: int):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        content_length = None
        for name, value in scope.get("headers", []):
            if name == b"content-length":
                try:
                    content_length = int(value)
                except ValueError:
                    content_length = -1
                break

        if content_length is not None:
            if content_length < 0 or content_length > self.max_bytes:
                await self._reject(send)
                return
            # The server (uvicorn/h11) never delivers more bytes than Content-Length.
            await self.app(scope, receive, send)
            return

        # No Content-Length: buffer the body up to the limit, then replay it.
        chunks = []
        total = 0
        while True:
            message = await receive()
            if message["type"] != "http.request":
                # Client disconnected; let the app see it.
                replay = [message]
                break
            body = message.get("body", b"")
            total += len(body)
            if total > self.max_bytes:
                await self._reject(send)
                return
            chunks.append(body)
            if not message.get("more_body", False):
                replay = [{"type": "http.request", "body": b"".join(chunks), "more_body": False}]
                break

        async def replay_receive():
            if replay:
                return replay.pop(0)
            return await receive()

        await self.app(scope, replay_receive, send)

    @staticmethod
    async def _reject(send) -> None:
        body = json.dumps({"detail": REQUEST_TOO_LARGE_MSG}).encode("utf-8")
        await send({
            "type": "http.response.start",
            "status": 413,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode("ascii")),
                (b"connection", b"close"),
            ],
        })
        await send({"type": "http.response.body", "body": body})
