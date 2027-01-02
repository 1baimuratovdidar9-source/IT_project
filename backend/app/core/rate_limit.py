"""In-memory rate limits for login, registration and the AI tutor.

The store lives in the process, so it fits one uvicorn worker (the Docker image starts one).
With several workers the limit applies to each worker separately. A shared store in front is
needed only when the product runs several workers.

The client address comes from the TCP peer. The X-Forwarded-For header is ignored by default
because a client can send any value in it. When the app runs behind a fixed number of trusted
proxies, set ASTRA_TRUSTED_PROXY_HOPS to that number (for example 3 on Render). The app then
reads the address that the trusted proxies appended on the right of the header. Client-sent
entries stay on the left and are ignored.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict

from fastapi import HTTPException

from .config import settings

_LOCK = threading.Lock()
_HITS: dict[str, list[float]] = defaultdict(list)
_PRUNE_THRESHOLD = 8192


class RateLimiter:
    """Interface for rate limiters. MemoryRateLimiter is the default implementation."""

    def reset(self) -> None:
        raise NotImplementedError

    def enforce(self, key: str, limit: int, window_seconds: int) -> None:
        raise NotImplementedError


class MemoryRateLimiter(RateLimiter):
    def reset(self) -> None:
        reset_limits()

    def enforce(self, key: str, limit: int, window_seconds: int) -> None:
        enforce_limit(key, limit, window_seconds)


_DEFAULT_LIMITER = MemoryRateLimiter()


def get_rate_limiter() -> RateLimiter:
    """Return the active rate limiter. Override in tests or production to use Redis."""
    return _DEFAULT_LIMITER


def reset_limits() -> None:
    """Clear all counters. Used by tests between cases."""
    with _LOCK:
        _HITS.clear()


def _host(request) -> str:
    host = request.client.host if request.client else "unknown"
    hops = settings.trusted_proxy_hops
    if hops <= 0:
        return host
    forwarded = request.headers.get("x-forwarded-for", "")
    parts = [part.strip() for part in forwarded.split(",") if part.strip()]
    if len(parts) < hops:
        return host
    return parts[-hops]


def client_key(request, scope: str, extra: str = "") -> str:
    host = _host(request)
    return f"{scope}:{host}:{extra}" if extra else f"{scope}:{host}"


def enforce_limit(key: str, limit: int, window_seconds: int) -> None:
    """Allow at most ``limit`` hits for ``key`` in the sliding window.

    Raises HTTP 429 with Retry-After when the limit is reached.
    """
    if limit <= 0:
        return
    now = time.monotonic()
    with _LOCK:
        if len(_HITS) > _PRUNE_THRESHOLD:
            cutoff = now - max(window_seconds, 3600)
            for stale_key in [k for k, v in _HITS.items() if not v or v[-1] < cutoff]:
                del _HITS[stale_key]
        hits = [stamp for stamp in _HITS.get(key, []) if now - stamp < window_seconds]
        if len(hits) >= limit:
            _HITS[key] = hits
            retry = max(1, int(window_seconds - (now - hits[0])) + 1)
            raise HTTPException(
                status_code=429,
                detail="rate_limited",
                headers={"Retry-After": str(retry)},
            )
        hits.append(now)
        _HITS[key] = hits
