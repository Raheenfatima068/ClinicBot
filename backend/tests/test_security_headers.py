def test_security_headers_present(api_client):
    r = api_client.get("/health")
    assert r.status_code == 200
    assert r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["X-Frame-Options"] == "DENY"
    assert r.headers["Referrer-Policy"] == "no-referrer"
    assert "camera=()" in r.headers["Permissions-Policy"]
    assert "Strict-Transport-Security" not in r.headers


def test_hsts_sent_in_production(api_client, monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    r = api_client.get("/health")
    assert "max-age=31536000" in r.headers["Strict-Transport-Security"]
