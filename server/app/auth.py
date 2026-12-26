import asyncio
from datetime import UTC, datetime, timedelta
from typing import Annotated

import bcrypt
import jwt
from bson import ObjectId
from fastapi import APIRouter, Depends, Request, Response
from pydantic import AfterValidator, BaseModel, BeforeValidator, EmailStr, Field

from .config import config
from .db import db
from .errors import ApiError
from .limits import Limiter
from .users import new_user, public_user

COOKIE = "tasty_kitchens_session"
WEEK = timedelta(days=7)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt(10)).decode()


# Compared against when the email is unknown, so both cases take the same time.
DECOY = hash_password("no-such-account")


async def password_matches(password: str, hashed: str | None) -> bool:
    raw = password.encode()
    # bcrypt is slow on purpose, so it runs outside the event loop.
    ok = await asyncio.to_thread(bcrypt.checkpw, raw[:72], (hashed or DECOY).encode())
    return ok and hashed is not None and len(raw) <= 72


def start_session(response: Response, user: dict):
    expires = datetime.now(UTC) + WEEK
    claims = {"sub": str(user["_id"]), "v": user.get("tokenVersion", 0), "exp": expires}
    response.set_cookie(
        COOKIE, jwt.encode(claims, config.jwt_secret, "HS256"),
        max_age=int(WEEK.total_seconds()), httponly=True, samesite="lax", secure=config.cookie_secure,
    )


async def user_from_token(token: str | None) -> dict | None:
    if not token:
        return None
    try:
        claims = jwt.decode(token, config.jwt_secret, ["HS256"], options={"require": ["exp", "sub"]})
    except jwt.InvalidTokenError:
        return None
    return await db.users.find_one({"_id": ObjectId(claims["sub"]), "tokenVersion": claims["v"]}, {"passwordHash": 0})


async def visitor(request: Request) -> dict | None:
    return await user_from_token(request.cookies.get(COOKIE))


async def member(user: Annotated[dict | None, Depends(visitor)]) -> dict:
    if not user:
        raise ApiError(401, "Please sign in first")
    return user


Visitor = Annotated[dict | None, Depends(visitor)]
Member = Annotated[dict, Depends(member)]


def text(low: int, high: int, missing: str):
    """Trimmed text of `low` to `high` characters."""

    def check(value: str) -> str:
        value = value.strip()
        if len(value) < low:
            raise ValueError(missing)
        if len(value) > high:
            raise ValueError(f"Use at most {high} characters")
        return value

    return Annotated[str, AfterValidator(check)]


def strong_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Use at least 8 characters")
    # bcrypt only reads the first 72 bytes, so longer passwords are refused.
    if len(value.encode()) > 72:
        raise ValueError("Use at most 72 characters")
    return value


Email = Annotated[EmailStr, BeforeValidator(lambda v: v.strip() if isinstance(v, str) else v), AfterValidator(str.lower)]


class LoginBody(BaseModel):
    email: Email
    password: Annotated[str, Field(min_length=1, max_length=200)]


class RegisterBody(BaseModel):
    name: text(1, 60, "Enter your name")
    email: Email
    password: Annotated[str, AfterValidator(strong_password)]


router = APIRouter(prefix="/auth", tags=["accounts"])
attempts = Limiter(20, 15 * 60, "Too many attempts. Try again in 15 minutes.")


@router.post("/register", status_code=201)
async def register(body: RegisterBody, request: Request, response: Response):
    attempts.check(request)
    if await db.users.find_one({"email": body.email}):
        attempts.hit(request)
        raise ApiError(409, "An account with this email already exists")
    user = new_user(body.name, body.email, passwordHash=await asyncio.to_thread(hash_password, body.password))
    await db.users.insert_one(user)
    start_session(response, user)
    return {"user": public_user(user)}


@router.post("/login")
async def login(body: LoginBody, request: Request, response: Response):
    attempts.check(request)
    user = await db.users.find_one({"email": body.email})
    if not await password_matches(body.password, user and user.get("passwordHash")):
        attempts.hit(request)
        raise ApiError(401, "Email or password is incorrect")
    start_session(response, user)
    return {"user": public_user(user)}


@router.post("/logout", status_code=204)
async def logout(response: Response):
    response.delete_cookie(COOKIE, httponly=True, samesite="lax", secure=config.cookie_secure)


@router.get("/me")
async def me(user: Visitor):
    return {"user": public_user(user) if user else None}
