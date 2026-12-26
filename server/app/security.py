from starlette.datastructures import MutableHeaders

from .config import config

POLICY = {
    "default-src": "'self'",
    "base-uri": "'self'",
    "font-src": "'self' data:",
    "form-action": "'self'",
    "frame-ancestors": "'self'",
    "img-src": "'self' data:",
    "object-src": "'none'",
    "script-src": "'self'",
    "script-src-attr": "'none'",
    "style-src": "'self' 'unsafe-inline'",
}
# FastAPI's interactive API page loads Swagger UI from a CDN.
DOCS_POLICY = {
    **POLICY,
    "script-src": "'self' 'unsafe-inline' https://cdn.jsdelivr.net",
    "style-src": "'self' 'unsafe-inline' https://cdn.jsdelivr.net",
    "img-src": "'self' data: https://fastapi.tiangolo.com",
}


class SecurityHeaders:
    def __init__(self, app, policy: dict | None = None, headers: dict | None = None):
        self.app = app
        self.headers = {
            "Cross-Origin-Opener-Policy": "same-origin",
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "SAMEORIGIN",
            **(headers or {}),
        }
        if config.cookie_secure:
            self.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        self.policy = self.join({**POLICY, **(policy or {})})
        self.docs_policy = self.join(DOCS_POLICY)

    @staticmethod
    def join(policy: dict) -> str:
        rules = [f"{name} {value}" for name, value in policy.items()]
        return "; ".join(rules + (["upgrade-insecure-requests"] if config.cookie_secure else []))

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in self.headers.items():
                    headers[name] = value
                headers["Content-Security-Policy"] = self.docs_policy if scope["path"] == "/api/docs" else self.policy
            await send(message)

        return await self.app(scope, receive, send_with_headers)
