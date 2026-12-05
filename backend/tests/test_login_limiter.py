import pytest

from services import login_limiter as ll


@pytest.fixture
def clock(monkeypatch):
    t = [1000.0]
    monkeypatch.setattr(ll, "_now", lambda: t[0])
    return t


def test_locks_after_max_failures(clock):
    k = ll.make_key("a@b.com", "1.1.1.1")
    for _ in range(ll.MAX_FAILURES - 1):
        ll.record_failure(k)
    assert ll.retry_after(k) == 0
    ll.record_failure(k)
    assert ll.retry_after(k) > 0


def test_lock_expires(clock):
    k = ll.make_key("a@b.com", "1.1.1.1")
    for _ in range(ll.MAX_FAILURES):
        ll.record_failure(k)
    clock[0] += ll.LOCK_SECONDS + 1
    assert ll.retry_after(k) == 0


def test_success_resets_counter(clock):
    k = ll.make_key("a@b.com", "1.1.1.1")
    for _ in range(ll.MAX_FAILURES - 1):
        ll.record_failure(k)
    ll.reset(k)
    ll.record_failure(k)
    assert ll.retry_after(k) == 0


def test_keys_are_independent(clock):
    a = ll.make_key("a@b.com", "1.1.1.1")
    b = ll.make_key("c@d.com", "1.1.1.1")
    for _ in range(ll.MAX_FAILURES):
        ll.record_failure(a)
    assert ll.retry_after(a) > 0
    assert ll.retry_after(b) == 0


def test_old_failures_expire(clock):
    k = ll.make_key("a@b.com", "1.1.1.1")
    for _ in range(ll.MAX_FAILURES - 1):
        ll.record_failure(k)
    clock[0] += ll.WINDOW_SECONDS + 1
    ll.record_failure(k)
    assert ll.retry_after(k) == 0


def test_login_returns_429_after_repeated_failures(api_client):
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}
    for _ in range(ll.MAX_FAILURES):
        assert api_client.post("/auth/login", json=body).status_code == 401
    r = api_client.post("/auth/login", json=body)
    assert r.status_code == 429
    assert "Retry-After" in r.headers


def test_other_email_is_not_locked(api_client):
    body = {"email": "nobody@example.com", "password": "wrong-password-123"}
    for _ in range(ll.MAX_FAILURES + 1):
        api_client.post("/auth/login", json=body)
    other = {"email": "someone.else@example.com", "password": "wrong-password-123"}
    assert api_client.post("/auth/login", json=other).status_code == 401
