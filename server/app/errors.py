import logging
import re

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException

log = logging.getLogger("uvicorn.error")


class ApiError(Exception):
    """Shown to the person as it is written, with this HTTP status."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def reply(status: int, message: str) -> JSONResponse:
    return JSONResponse({"error": message}, status)


def validation_message(error: dict) -> str:
    # Messages written for people stand alone. Pydantic's own need the field name.
    if error["type"] == "value_error" and "ctx" in error and isinstance(error["ctx"].get("error"), ValueError):
        return str(error["ctx"]["error"])
    field = ".".join(str(part) for part in error["loc"][1:])
    message = re.sub(r"^Value error, ", "", error["msg"])
    return f"{field}: {message}" if field else message


def add_error_handlers(app: FastAPI):
    @app.exception_handler(ApiError)
    async def api_error(_: Request, err: ApiError):
        return reply(err.status, err.message)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, err: RequestValidationError):
        return reply(400, validation_message(err.errors()[0]))

    @app.exception_handler(IntegrityError)
    async def conflict(_: Request, err: IntegrityError):
        log.warning("Refused by the database: %s", err.orig)
        return reply(409, "That already exists, or was changed a moment ago. Reload and try again.")

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, err: HTTPException):
        return reply(err.status_code, "Not found" if err.status_code == 404 else str(err.detail))

    @app.exception_handler(Exception)
    async def unexpected(_: Request, err: Exception):
        # Starlette logs the traceback itself. The person never sees details.
        return reply(500, "Something went wrong on our side. Please try again.")
