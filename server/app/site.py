from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import ROOT
from .errors import ApiError

CLIENT = ROOT / "client" / "dist"


class CachedFiles(StaticFiles):
    """Built files have a hash in their name, so browsers may keep them forever."""

    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


def serve_site(app: FastAPI):
    """Serves the built React app. Every page address gets index.html, and React Router takes over."""

    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
    async def unknown_api(path: str):
        raise ApiError(404, "Not found")

    if not CLIENT.exists():
        return
    app.mount("/assets", CachedFiles(directory=CLIENT / "assets"))
    top_level = {f.name for f in CLIENT.iterdir() if f.is_file()}

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def page(path: str):
        return FileResponse(CLIENT / (path if path in top_level else "index.html"))
