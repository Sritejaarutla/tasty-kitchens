"""WebSocket updates: customers follow their own orders, kitchens see all of them."""
from http.cookies import CookieError, SimpleCookie

import socketio
from socketio.exceptions import ConnectionRefusedError

from .auth import COOKIE, user_from_token
from .db import database, parse_id
from .errors import ApiError
from .models import Order
from .orders import find_order, listeners, public_order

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
    async with database.session() as db:
        user = await user_from_token(db, session_cookie(environ))
    if not user:
        raise ConnectionRefusedError("Please sign in first")
    await sio.save_session(sid, {"user": user.id})
    if user.role == "kitchen":
        await sio.enter_room(sid, "kitchen")


@sio.event
async def follow(sid, order_id=None):
    session = await sio.get_session(sid)
    try:
        mine = (Order.id == parse_id(str(order_id)), Order.user_id == session["user"])
    except ApiError:
        return None
    async with database.session() as db:
        order = await find_order(db, *mine)
    if not order:
        return None
    await sio.enter_room(sid, f"order:{order.id}")
    return public_order(order)


async def send(order: Order):
    data = public_order(order)
    await sio.emit("order", data, room=[f"order:{data['id']}", "kitchen"])


listeners.append(send)
