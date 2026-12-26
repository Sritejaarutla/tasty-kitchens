"""The rules for orders: what they cost, and how they move from the kitchen to the door."""
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

from bson import ObjectId
from pymongo import ReturnDocument
from stripe import StripeError

from .config import config
from .db import db, object_id
from .errors import ApiError
from .payments import close_checkout, send_refund

log = logging.getLogger("uvicorn.error")
STEPS = ["placed", "accepted", "preparing", "on_the_way", "delivered"]
TAX_PERCENT = 5
MAX_OF_ONE_DISH = 20

# live.py adds itself here and passes every change on to the browsers watching.
listeners: list[Callable[[dict], Awaitable[None]]] = []


async def announce(order: dict):
    for listener in listeners:
        await listener(order)


def public_order(order: dict) -> dict:
    keys = ("restaurantName", "restaurantSlug", "subtotal", "deliveryFee", "tax", "total", "address", "status")
    return {
        "id": str(order["_id"]),
        **{key: order[key] for key in keys},
        "items": [{**item, "dish": str(item["dish"])} for item in order["items"]],
        "timeline": [{"status": t["status"], "at": t["at"].isoformat()} for t in order["timeline"]],
        "rider": order.get("rider"), "rating": order.get("rating"),
        "createdAt": order["createdAt"].isoformat(),
        "payment": {"method": order["payment"]["method"], "status": order["payment"]["status"]},
    }


async def price_order(slug: str, lines: list[tuple[str, int]]) -> tuple[dict, dict]:
    """Prices an order from the menu in the database. Prices sent by a browser are
    never used, so a tampered cart cannot change what is charged."""
    restaurant = await db.restaurants.find_one({"slug": slug})
    if not restaurant:
        raise ApiError(404, "We could not find that restaurant")
    menu = {str(dish["_id"]): dish for dish in restaurant["menu"]}
    wanted: dict[str, int] = {}
    for dish_id, qty in lines:
        wanted[dish_id] = wanted.get(dish_id, 0) + qty
    items = []
    for dish_id, qty in wanted.items():
        dish = menu.get(dish_id)
        if not dish:
            raise ApiError(409, "Something in your cart is no longer on the menu")
        if not dish["available"]:
            raise ApiError(409, f"{dish['name']} just sold out. Remove it to continue.")
        if qty > MAX_OF_ONE_DISH:
            raise ApiError(400, f"You can order up to {MAX_OF_ONE_DISH} of {dish['name']}")
        items.append({"dish": dish["_id"], "name": dish["name"], "price": dish["price"], "qty": qty, "veg": dish["veg"]})
    subtotal = sum(i["price"] * i["qty"] for i in items)
    tax = (subtotal * TAX_PERCENT + 50) // 100  # whole paise, half rounds up
    fee = restaurant["deliveryFee"]
    return restaurant, {"items": items, "subtotal": subtotal, "deliveryFee": fee, "tax": tax, "total": subtotal + fee + tax}


async def change(where: dict, update: dict, status: str | None = None) -> dict | None:
    """Moves an order only if it is still in the state we expect, so two updates at once cannot both win."""
    action: dict = {"$set": {**update, **({"status": status} if status else {})}}
    if status:
        action["$push"] = {"timeline": {"status": status, "at": datetime.now(UTC)}}
    order = await db.orders.find_one_and_update(where, action, return_document=ReturnDocument.AFTER)
    if order:
        await announce(order)
    return order


async def advance(order_id: ObjectId, step: str) -> dict:
    if step not in STEPS[:-1]:
        raise ApiError(409, "This order cannot move any further")
    following = STEPS[STEPS.index(step) + 1]
    rider = {"on_the_way": {"rider": 0}, "delivered": {"rider": 1}}.get(following, {})
    order = await change({"_id": order_id, "status": step}, rider, following)
    if not order:
        raise ApiError(409, "This order has already been updated")
    if following == "delivered" and order["payment"]["method"] == "cash":
        return await change({"_id": order_id}, {"payment.status": "paid"})  # cash is collected at the door
    return order


async def move_rider(order_id: ObjectId, share: float):
    await change({"_id": order_id, "status": "on_the_way"}, {"rider": share})


async def refund(order: dict) -> dict:
    """If Stripe cannot be reached the order stays 'refunding', and the refund is
    tried again whenever the order is opened. Its key makes repeats harmless."""
    if order["payment"].get("intentId"):
        try:
            await send_refund(order)
        except StripeError as err:
            log.error("Refund for order %s will be retried: %s", order["_id"], err)
            return order
    done = await change({"_id": order["_id"], "payment.status": "refunding"}, {"payment.status": "refunded"})
    return done or await db.orders.find_one({"_id": order["_id"]})


async def mark_paid(order_id: str | ObjectId, intent_id: str | None = None) -> dict | None:
    """Safe to call more than once: Stripe repeats webhooks, and the return page confirms too."""
    where = {"_id": object_id(str(order_id))}
    paid = {"payment.status": "paid", **({"payment.intentId": intent_id} if intent_id else {})}
    order = await change({**where, "status": "awaiting_payment", "payment.status": "pending"}, paid, "placed")
    if order:
        return order
    # The money arrived after the order was cancelled, so it goes straight back.
    late = await change(
        {**where, "status": "cancelled", "payment.method": "card", "payment.status": "pending"},
        {**paid, "payment.status": "refunding"},
    )
    if late:
        return await refund(late)
    current = await db.orders.find_one(where)
    return await refund(current) if current and current["payment"]["status"] == "refunding" else current


async def cancel(order_id: str | ObjectId) -> dict:
    where = {"_id": object_id(str(order_id))}
    unpaid = await change({**where, "status": "awaiting_payment"}, {}, "cancelled")
    if unpaid:
        # Closes the Stripe page. If payment just went through, mark_paid refunds it.
        if unpaid["payment"].get("sessionId") and config.stripe_key:
            try:
                await close_checkout(unpaid["payment"]["sessionId"])
            except StripeError as err:
                log.warning("Could not close the payment page of order %s: %s", order_id, err)
        return unpaid
    paid = await change({**where, "status": "placed", "payment.status": "paid"}, {"payment.status": "refunding"}, "cancelled")
    if paid:
        return await refund(paid)
    cash = await change({**where, "status": "placed", "payment.status": "pending"}, {}, "cancelled")
    if not cash:
        raise ApiError(409, "The kitchen has already started, so this order can no longer be cancelled")
    return cash
