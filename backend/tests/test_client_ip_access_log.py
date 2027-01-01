"""client_ip + AccessLogMiddleware, on a small app (main.py needs a real DB)."""

import logging

import pytest
from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from access_log import AccessLogMiddleware
from client_ip import client_ip


@pytest.fixture
def client():
    limiter = Limiter(key_func=client_ip)
    app = FastAPI()
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    app.add_middleware(AccessLogMiddleware)

    @app.get("/limited")
    @limiter.limit("2/minute")
    def limited(request: Request):
        return {"ip": client_ip(request)}

    @app.get("/stream")
    def stream():
        return StreamingResponse((f"chunk{i}\n" for i in range(3)), media_type="text/plain")

    @app.get("/boom")
    def boom():
        raise RuntimeError("secret internals")

    @app.get("/")
    def root():
        return {"ok": True}

    @app.get("/healthz")
    def healthz():
        return {"ok": True}

    # testclient peer is "testclient" (not an IP), which is fine for the fallback.
    return TestClient(app, raise_server_exceptions=False)


def access_lines(caplog):
    return [r.getMessage() for r in caplog.records if r.name == "access"]


def test_cf_header_in_log_and_rate_limit_key(client, caplog):
    caplog.set_level(logging.INFO, logger="access")
    h = {"CF-Connecting-IP": " 203.0.113.7 "}
    assert client.get("/limited", headers=h).json() == {"ip": "203.0.113.7"}
    assert "GET /limited 200" in access_lines(caplog)[0]
    assert "ip=203.0.113.7" in access_lines(caplog)[0]
    client.get("/limited", headers=h)
    assert client.get("/limited", headers=h).status_code == 429
    # another real client is in its own bucket
    assert client.get("/limited", headers={"CF-Connecting-IP": "203.0.113.8"}).status_code == 200


def test_falls_back_to_peer_without_or_with_invalid_header(client, caplog):
    caplog.set_level(logging.INFO, logger="access")
    assert client.get("/limited").json() == {"ip": "testclient"}
    assert client.get("/limited", headers={"CF-Connecting-IP": "not-an-ip\nx"}).json() == {"ip": "testclient"}
    assert "ip=testclient" in access_lines(caplog)[0]


def test_x_forwarded_for_does_not_change_bucket(client):
    h = {"CF-Connecting-IP": "198.51.100.1"}
    for i in range(2):
        assert client.get("/limited", headers={**h, "X-Forwarded-For": f"10.0.0.{i}"}).status_code == 200
    assert client.get("/limited", headers={**h, "X-Forwarded-For": "10.9.9.9"}).status_code == 429
    # without CF header, XFF alone cannot dodge the peer bucket either
    for i in range(2):
        client.get("/limited", headers={"X-Forwarded-For": f"10.1.0.{i}"})
    assert client.get("/limited", headers={"X-Forwarded-For": "10.1.0.99"}).status_code == 429


def test_query_string_not_logged(client, caplog):
    caplog.set_level(logging.INFO, logger="access")
    client.get("/limited?token=supersecret", headers={"CF-Connecting-IP": "192.0.2.5"})
    line = access_lines(caplog)[0]
    assert "supersecret" not in line and "token" not in line and "?" not in line


def test_streaming_response_intact(client, caplog):
    caplog.set_level(logging.INFO, logger="access")
    r = client.get("/stream")
    assert r.status_code == 200 and r.text == "chunk0\nchunk1\nchunk2\n"
    assert "GET /stream 200" in access_lines(caplog)[0]


def test_unhandled_error_logged_as_500(client, caplog):
    caplog.set_level(logging.INFO, logger="access")
    r = client.get("/boom")
    assert r.status_code == 500
    assert "GET /boom 500" in access_lines(caplog)[0]


def test_health_checks_not_logged(client, caplog):
    caplog.set_level(logging.INFO, logger="access")
    assert client.get("/").status_code == 200
    assert client.head("/healthz").status_code in (200, 405)
    assert access_lines(caplog) == []


def test_newline_in_path_cannot_forge_log_lines(client, caplog):
    caplog.set_level(logging.INFO, logger="access")
    client.get("/x%0aGET%20/fake%20200")
    assert all("\n" not in l for l in access_lines(caplog))
