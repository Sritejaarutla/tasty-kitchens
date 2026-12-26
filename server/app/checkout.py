import re
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import AfterValidator, BaseModel, Field
from pymongo.errors import DuplicateKeyError

from .auth import Member, text
from .config import config
from .db import db, object_id
from .errors import ApiError
from .orders import announce, cancel, mark_paid, price_order, public_order
from .payments import create_checkout, get_checkout

router = APIRouter(prefix="/orders", tags=["orders"])


def mobile(value: str) -> str:
    value = value.strip()
    if not re.fullmatch(r"(\+91[ -]?)?[6-9]\d{4}[ -]?\d{5}", value, re.ASCII):
        raise ValueError("Enter a 10-digit Indian mobile number")
    return value


class Line(BaseModel):
    dish: Annotated[str, Field(pattern=r"^[a-f\d]{24}$")]
    qty: Annotated[int, Field(ge=1, le=20, strict=True)]


class Cart(BaseModel):
    restaurant: Annotated[str, Field(max_length=80)]
    items: Annotated[list[Line], Field(min_length=1, max_length=50)]

    @property
    def lines(self) -> list[tuple[str, int]]:
        return [(line.dish, line.qty) for line in self.items]


class Address(BaseModel):
    name: text(1, 60, "Enter a name")
    phone: Annotated[str, AfterValidator(mobile)]
    line: text(1, 200, "Enter the house and street")
    area: text(1, 80, "Enter the area")
    note: text(0, 200, "") = ""


class OrderBody(Cart):
    # Chosen by the browser once per checkout, so a double click or a retry on a
    # bad connection can never create a second order.
    requestId: Annotated[str, Field(min_length=10, max_length=64)]
    method: Literal["cash", "card"]
    address: Address


class RatingBody(BaseModel):
    value: Annotated[int, Field(ge=1, le=5, strict=True)]


async def own_order(order_id: str, user: Member) -> dict:
    order = await db.orders.find_one({"_id": object_id(order_id), "user": user["_id"]})
    if not order:
        raise ApiError(404, "We could not find that order")
    return order


OwnOrder = Annotated[dict, Depends(own_order)]


async def pay_url(order: dict, user: dict) -> str | None:
    """Where to send someone to pay. Reuses the open Stripe page when there is one."""
    if order["status"] != "awaiting_payment":
        return None
    if config.card_payments == "demo":
        return f"/pay/{order['_id']}"
    if session_id := order["payment"].get("sessionId"):
        return (await get_checkout(session_id)).url
    session = await create_checkout(order, user["email"])
    await db.orders.update_one({"_id": order["_id"]}, {"$set": {"payment.sessionId": session.id}})
    return session.url


@router.post("/quote")
async def quote(body: Cart, _: Member):
    _, price = await price_order(body.restaurant, body.lines)
    return {key: price[key] for key in ("subtotal", "deliveryFee", "tax", "total")}


@router.post("", status_code=201)
async def place(body: OrderBody, user: Member):
    if body.method == "card" and not config.card_payments:
        raise ApiError(400, "Card payments are not available right now")
    key = {"user": user["_id"], "requestId": body.requestId}
    order = await db.orders.find_one(key)
    if not order:
        restaurant, price = await price_order(body.restaurant, body.lines)
        status, now = "awaiting_payment" if body.method == "card" else "placed", datetime.now(UTC)
        order = {
            **key, **price,
            "restaurant": restaurant["_id"], "restaurantName": restaurant["name"], "restaurantSlug": restaurant["slug"],
            "address": body.address.model_dump(), "status": status, "timeline": [{"status": status, "at": now}],
            "payment": {"method": body.method, "status": "pending"}, "createdAt": now,
        }
        try:
            await db.orders.insert_one(order)
            await announce(order)
        except DuplicateKeyError:
            order = await db.orders.find_one(key)  # the same click, sent twice
    return {"order": public_order(order), "payUrl": await pay_url(order, user)}


@router.get("")
async def history(user: Member):
    orders = db.orders.find({"user": user["_id"]}).sort("createdAt", -1).limit(50)
    return {"orders": [public_order(o) async for o in orders]}


@router.get("/{order_id}")
async def details(order: OwnOrder):
    session_id = order["payment"].get("sessionId")
    # Covers a slow or missing webhook: ask Stripe directly while payment is open.
    if order["status"] == "awaiting_payment" and session_id and config.stripe_key:
        session = await get_checkout(session_id)
        if session.payment_status == "paid":
            order = await mark_paid(order["_id"], session.payment_intent)
        elif session.status == "expired":
            order = await cancel(order["_id"])
    if order["payment"]["status"] == "refunding":
        order = await mark_paid(order["_id"])  # tries the refund again
    return {"order": public_order(order)}


@router.post("/{order_id}/pay")
async def pay(order: OwnOrder, user: Member):
    url = await pay_url(order, user)
    if not url:
        raise ApiError(409, "This order does not need a payment")
    return {"payUrl": url}


@router.post("/{order_id}/demo-payment")
async def demo_payment(order: OwnOrder):
    if config.card_payments != "demo":
        raise ApiError(404, "Not found")
    return {"order": public_order(await mark_paid(order["_id"]))}


@router.post("/{order_id}/cancel")
async def cancel_order(order: OwnOrder):
    return {"order": public_order(await cancel(order["_id"]))}


@router.put("/{order_id}/rating", status_code=204)
async def rate(body: RatingBody, order: OwnOrder):
    old = await db.orders.find_one_and_update({"_id": order["_id"], "status": "delivered"}, {"$set": {"rating": body.value}})
    if not old:
        raise ApiError(409, "You can rate an order once it has arrived")
    before = old.get("rating")
    change = {"ratingSum": body.value - (before or 0), "ratingCount": 0 if before else 1}
    await db.restaurants.update_one({"_id": order["restaurant"]}, {"$inc": change})
