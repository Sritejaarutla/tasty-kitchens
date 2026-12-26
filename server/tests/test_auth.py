from sqlalchemy import update

from app.auth import attempts
from app.config import config
from app.db import database
from app.models import User

ACCOUNT = {"name": "Asha", "email": "Asha@Example.com", "password": "password123"}


async def test_register_read_session_log_out_and_back_in(guest):
    created = await guest.post("/api/auth/register", json=ACCOUNT)
    assert created.status_code == 201
    assert created.json()["user"]["email"] == "asha@example.com"
    assert "hash" not in created.text.lower()
    assert "HttpOnly" in created.headers["set-cookie"]
    assert (await guest.post("/api/auth/logout")).status_code == 204
    assert (await guest.get("/api/auth/me")).json()["user"] is None
    assert (await guest.post("/api/auth/login", json=ACCOUNT)).status_code == 200
    assert (await guest.get("/api/auth/me")).json()["user"]["name"] == "Asha"


async def test_refuses_duplicates_weak_and_wrong_passwords_and_wrong_types(guest):
    async def post(path, **changes):
        return await guest.post(f"/api/auth/{path}", json={**ACCOUNT, **changes})

    assert (await post("register")).status_code == 409
    weak = await post("register", email="b@example.com", password="short")
    assert (weak.status_code, weak.json()["error"]) == (400, "Use at least 8 characters")
    assert (await post("register", email="b@example.com", name="  ")).json()["error"] == "Enter your name"
    assert (await post("login", password="wrong-password")).status_code == 401
    assert (await post("login", email={"$gt": ""})).status_code == 400
    # Other sites can only send plain text without permission, so it must not work as JSON.
    plain = await guest.post("/api/auth/login", content='{"email":"a@b.com","password":"x"}', headers={"content-type": "text/plain"})
    assert plain.status_code == 400


async def test_a_revoked_or_forged_session_stops_working(me, guest):
    guest.cookies.set("tasty_kitchens_session", "eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0.")
    assert (await guest.get("/api/auth/me")).json()["user"] is None
    async with database.session() as db:
        await db.execute(update(User).where(User.email == me.user["email"]).values(token_version=1))
        await db.commit()
    assert (await me.get("/api/auth/me")).json()["user"] is None


async def test_guessing_passwords_is_slowed_down_per_address(guest):
    attempts.hits.clear()
    config.trust_proxy = 1

    async def guess(address):
        body = {"email": "nobody@example.com", "password": "guess"}
        return (await guest.post("/api/auth/login", json=body, headers={"x-forwarded-for": address})).status_code

    codes = [await guess(f"made-up-{i}, 9.9.9.9") for i in range(21)]
    assert codes == [401] * 20 + [429]
    assert await guess("8.8.8.8") == 401
    attempts.hits.clear()


async def test_unknown_addresses_and_security_headers(guest):
    missing = await guest.get("/api/nope")
    assert (missing.status_code, missing.json()) == (404, {"error": "Not found"})
    assert "default-src 'self'" in missing.headers["content-security-policy"]
