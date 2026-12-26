import time
from collections import defaultdict, deque

from fastapi import Request

from .config import config
from .errors import ApiError


def client_ip(request: Request) -> str:
    """The visitor's address. Behind N trusted proxies it is the Nth from the
    right in X-Forwarded-For: anything further left can be made up by the visitor."""
    if config.trust_proxy:
        hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
        if len(hops) >= config.trust_proxy:
            return hops[-config.trust_proxy]
    return request.client.host if request.client else "unknown"


class Limiter:
    """Allows `limit` hits per address in a sliding window. Kept in memory, so it is per server process."""

    def __init__(self, limit: int, seconds: int, message: str):
        self.limit, self.seconds, self.message = limit, seconds, message
        self.hits: dict[str, deque] = defaultdict(deque)

    def check(self, request: Request):
        now = time.monotonic()
        if len(self.hits) > 10_000:
            self.hits = defaultdict(deque, {k: v for k, v in self.hits.items() if v and v[-1] > now - self.seconds})
        hits = self.hits[client_ip(request)]
        while hits and hits[0] <= now - self.seconds:
            hits.popleft()
        if len(hits) >= self.limit:
            raise ApiError(429, self.message)

    def hit(self, request: Request):
        self.hits[client_ip(request)].append(time.monotonic())
