"""In-memory brute-force protection for /auth/login.

Counters live in process memory: they reset on restart and are not shared
between server instances. Fine for one instance; use Redis to scale out.
"""
import math
import time
from threading import Lock

MAX_FAILURES = 5
WINDOW_SECONDS = 15 * 60
LOCK_SECONDS = 15 * 60

_state: dict[str, dict] = {}
_mutex = Lock()


def _now() -> float:
    return time.monotonic()


def make_key(email: str, ip: str) -> str:
    return f"{email}|{ip}"


def retry_after(key: str) -> int:
    """Seconds left on the lock, or 0 if the key is not locked."""
    with _mutex:
        s = _state.get(key)
        if not s:
            return 0
        remaining = s["locked_until"] - _now()
        return math.ceil(remaining) if remaining > 0 else 0


def record_failure(key: str) -> None:
    with _mutex:
        now = _now()
        if len(_state) > 10000:
            for k in [k for k, v in _state.items() if now - v["first"] > WINDOW_SECONDS]:
                del _state[k]
        s = _state.get(key)
        if s is None or now - s["first"] > WINDOW_SECONDS:
            s = {"count": 0, "first": now, "locked_until": 0.0}
            _state[key] = s
        s["count"] += 1
        if s["count"] >= MAX_FAILURES:
            s["locked_until"] = now + LOCK_SECONDS


def reset(key: str) -> None:
    with _mutex:
        _state.pop(key, None)


def clear_all() -> None:
    with _mutex:
        _state.clear()
