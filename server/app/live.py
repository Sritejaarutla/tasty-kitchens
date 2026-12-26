"""WebSocket updates: customers follow their own orders, kitchens see all of them."""
from http.cookies import CookieError, SimpleCookie

import socketio
from bson import ObjectId
from socketio.exceptions import ConnectionRefusedError

from .auth import COOKIE, user_from_token
from .db import db
from .orders import listeners, public_order

# Browsers send cookies to any address. By default Socket.IO only accepts pages
# from this same site, which keeps other sites from listening in.
sio = socketio.AsyncServer(async_mode="asgi")


def session_cookie(environ: dict) -> str | None:
    try:
        cookie = SimpleCookie(environ.get("HTTP_COOKIE", "")).get(COOKIE)
    except CookieError:
        return None
    return cookie.value if cookie else None


@sio.event
async def connect(sid, environ, _auth=None):
    user = await user_from_token(session_cookie(environ))
    if not user:
        raise ConnectionRefusedError("Please sign in first")
    await sio.save_session(sid, {"user": user["_id"]})
    if user["role"] == "kitchen":
        await sio.enter_room(sid, "kitchen")


@sio.event
async def follow(sid, order_id=None):
    session = await sio.get_session(sid)
    valid = isinstance(order_id, str) and ObjectId.is_valid(order_id)
    order = await db.orders.find_one({"_id": ObjectId(order_id), "user": session["user"]}) if valid else None
    if not order:
        return None
    await sio.enter_room(sid, f"order:{order_id}")
    return public_order(order)


async def send(order: dict):
    data = public_order(order)
    await sio.emit("order", data, room=[f"order:{data['id']}", "kitchen"])


listeners.append(send)
