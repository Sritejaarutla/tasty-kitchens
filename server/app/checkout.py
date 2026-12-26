import re
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from .auth import Member, text
from .config import config
from .db import Db, now, parse_id
from .errors import ApiError
from .models import Order, OrderEvent, OrderItem, Restaurant, User
from .orders import announce, cancel, find_order, mark_paid, price_order, public_order
from .payments import create_checkout, get_checkout

router = APIRouter(prefix="/orders", tags=["orders"])


def mobile(value: str) -> str:
    value = value.strip()
    if not re.fullmatch(r"(\+91[ -]?)?[6-9]\d{4}[ -]?\d{5}", value, re.ASCII):
        raise ValueError("Enter a 10-digit Indian mobile number")
    return value


class Line(BaseModel):
    dish: UUID
    qty: Annotated[int, Field(ge=1, le=20, strict=True)]


class Cart(BaseModel):
    restaurant: Annotated[str, Field(max_length=80)]
    items: Annotated[list[Line], Field(min_length=1, max_length=50)]

    @property
    def lines(self) -> list[tuple[UUID, int]]:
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


async def own_order(order_id: str, user: Member, db: Db) -> Order:
    order = await find_order(db, Order.id == parse_id(order_id), Order.user_id == user.id)
    if not order:
        raise ApiError(404, "We could not find that order")
    return order


OwnOrder = Annotated[Order, Depends(own_order)]


async def pay_url(db: Db, order: Order, user: User) -> str | None:
    """Where to send someone to pay. Reuses the open Stripe page when there is one."""
    if order.status != "awaiting_payment":
        return None
    if config.card_payments == "demo":
        return f"/pay/{order.id}"
    if order.stripe_session_id:
        return (await get_checkout(order.stripe_session_id)).url
    session = await create_checkout(order, user.email)
    order.stripe_session_id = session.id
    await db.commit()
    return session.url


@router.post("/quote")
async def quote(body: Cart, _: Member, db: Db):
    price = await price_order(db, body.restaurant, body.lines)
    return {"subtotal": price.subtotal, "deliveryFee": price.delivery_fee, "tax": price.tax, "total": price.total}


@router.post("", status_code=201)
async def place(body: OrderBody, user: Member, db: Db):
    if body.method == "card" and not config.card_payments:
        raise ApiError(400, "Card payments are not available right now")
    same_checkout = (Order.user_id == user.id, Order.request_id == body.requestId)
    order = await find_order(db, *same_checkout)
    if not order:
        price = await price_order(db, body.restaurant, body.lines)
        status = "awaiting_payment" if body.method == "card" else "placed"
        # The same click sent twice at once: the second insert waits for the first,
        # then does nothing. Order, items and first step are saved together or not at all.
        added = await db.scalar(insert(Order).values(
            user_id=user.id, request_id=body.requestId, restaurant_id=price.restaurant.id, status=status,
            subtotal=price.subtotal, delivery_fee=price.delivery_fee, tax=price.tax, total=price.total,
            contact_name=body.address.name, phone=body.address.phone, address_line=body.address.line,
            address_area=body.address.area, note=body.address.note, payment_method=body.method, created_at=now(),
        ).on_conflict_do_nothing(index_elements=["user_id", "request_id"]).returning(Order.id))
        if added:
            db.add(OrderEvent(order_id=added, status=status))
            db.add_all(
                OrderItem(order_id=added, position=i, dish_id=dish.id, name=dish.name, price=dish.price, qty=qty, veg=dish.veg)
                for i, (dish, qty) in enumerate(price.lines)
            )
        await db.commit()
        order = await find_order(db, *same_checkout)
        if added:
            await announce(order)
    return {"order": public_order(order), "payUrl": await pay_url(db, order, user)}


@router.get("")
async def history(user: Member, db: Db):
    orders = await db.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc()).limit(50))
    return {"orders": [public_order(o) for o in orders]}


@router.get("/{order_id}")
async def details(order: OwnOrder, db: Db):
    # Covers a slow or missing webhook: ask Stripe directly while payment is open.
    if order.status == "awaiting_payment" and order.stripe_session_id and config.stripe_key:
        session = await get_checkout(order.stripe_session_id)
        if session.payment_status == "paid":
            order = await mark_paid(db, order.id, session.payment_intent)
        elif session.status == "expired":
            order = await cancel(db, order.id)
    if order.payment_status == "refunding":
        order = await mark_paid(db, order.id)  # tries the refund again
    return {"order": public_order(order)}


@router.post("/{order_id}/pay")
async def pay(order: OwnOrder, user: Member, db: Db):
    url = await pay_url(db, order, user)
    if not url:
        raise ApiError(409, "This order does not need a payment")
    return {"payUrl": url}


@router.post("/{order_id}/demo-payment")
async def demo_payment(order: OwnOrder, db: Db):
    if config.card_payments != "demo":
        raise ApiError(404, "Not found")
    return {"order": public_order(await mark_paid(db, order.id))}


@router.post("/{order_id}/cancel")
async def cancel_order(order: OwnOrder, db: Db):
    return {"order": public_order(await cancel(db, order.id))}


@router.put("/{order_id}/rating", status_code=204)
async def rate(body: RatingBody, order: OwnOrder, db: Db):
    if order.status != "delivered":
        raise ApiError(409, "You can rate an order once it has arrived")
    # Locking the restaurant makes ratings that arrive together take turns, so
    # its running total always equals the ratings on its orders.
    query = select(Restaurant).where(Restaurant.id == order.restaurant_id).with_for_update()
    restaurant = await db.scalar(query.execution_options(populate_existing=True))
    before = await db.scalar(select(Order.rating).where(Order.id == order.id))
    restaurant.rating_sum += body.value - (before or 0)
    restaurant.rating_count += 0 if before else 1
    order.rating = body.value
    await db.commit()
