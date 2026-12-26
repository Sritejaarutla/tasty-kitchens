"""The rules for orders: what they cost, and how they move from the kitchen to the door."""
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from stripe import StripeError

from .config import config
from .errors import ApiError
from .models import STEPS, Dish, Order, OrderEvent, Restaurant
from .payments import close_checkout, send_refund

log = logging.getLogger("uvicorn.error")
TAX_PERCENT = 5
MAX_OF_ONE_DISH = 20

# live.py adds itself here and passes every change on to the browsers watching.
listeners: list[Callable[[Order], Awaitable[None]]] = []


async def announce(order: Order):
    for listener in listeners:
        await listener(order)


def public_order(order: Order) -> dict:
    return {
        "id": str(order.id),
        "restaurantName": order.restaurant.name, "restaurantSlug": order.restaurant.slug,
        "items": [
            {"dish": str(i.dish_id or i.position), "name": i.name, "price": i.price, "qty": i.qty, "veg": i.veg}
            for i in order.items
        ],
        "subtotal": order.subtotal, "deliveryFee": order.delivery_fee, "tax": order.tax, "total": order.total,
        "address": {
            "name": order.contact_name, "phone": order.phone, "line": order.address_line,
            "area": order.address_area, "note": order.note,
        },
        "status": order.status,
        "timeline": [{"status": e.status, "at": e.created_at.isoformat()} for e in order.events],
        "payment": {"method": order.payment_method, "status": order.payment_status},
        "rider": order.rider, "rating": order.rating, "createdAt": order.created_at.isoformat(),
    }


@dataclass
class Price:
    restaurant: Restaurant
    lines: list[tuple[Dish, int]]
    subtotal: int
    delivery_fee: int
    tax: int

    @property
    def total(self) -> int:
        return self.subtotal + self.delivery_fee + self.tax


async def price_order(db: AsyncSession, slug: str, wanted: list[tuple[UUID, int]]) -> Price:
    """Prices an order from the menu in the database. Prices sent by a browser are
    never used, so a tampered cart cannot change what is charged."""
    restaurant = await db.scalar(select(Restaurant).where(Restaurant.slug == slug))
    if not restaurant:
        raise ApiError(404, "We could not find that restaurant")
    menu = {dish.id: dish for dish in restaurant.menu}
    quantities: dict[UUID, int] = {}
    for dish_id, qty in wanted:
        quantities[dish_id] = quantities.get(dish_id, 0) + qty
    lines = []
    for dish_id, qty in quantities.items():
        dish = menu.get(dish_id)
        if not dish:
            raise ApiError(409, "Something in your cart is no longer on the menu")
        if not dish.available:
            raise ApiError(409, f"{dish.name} just sold out. Remove it to continue.")
        if qty > MAX_OF_ONE_DISH:
            raise ApiError(400, f"You can order up to {MAX_OF_ONE_DISH} of {dish.name}")
        lines.append((dish, qty))
    subtotal = sum(dish.price * qty for dish, qty in lines)
    tax = (subtotal * TAX_PERCENT + 50) // 100  # whole paise, half rounds up
    return Price(restaurant, lines, subtotal, restaurant.delivery_fee, tax)


async def find_order(db: AsyncSession, *conditions) -> Order | None:
    """Always reads fresh from the database, with items and steps."""
    return await db.scalar(select(Order).where(*conditions).execution_options(populate_existing=True))


async def change(db: AsyncSession, order_id: UUID, *expected, **values) -> Order | None:
    """Moves an order only if it is still in the state we expect, so two updates at
    once cannot both win. The new step is recorded in the same transaction."""
    changed = await db.scalar(update(Order).where(Order.id == order_id, *expected).values(**values).returning(Order.id))
    if changed and "status" in values:
        db.add(OrderEvent(order_id=order_id, status=values["status"]))
    await db.commit()
    if not changed:
        return None
    order = await find_order(db, Order.id == order_id)
    await announce(order)
    return order


async def advance(db: AsyncSession, order_id: UUID, step: str) -> Order:
    if step not in STEPS[:-1]:
        raise ApiError(409, "This order cannot move any further")
    following = STEPS[STEPS.index(step) + 1]
    rider = {"on_the_way": {"rider": 0}, "delivered": {"rider": 1}}.get(following, {})
    order = await change(db, order_id, Order.status == step, status=following, **rider)
    if not order:
        raise ApiError(409, "This order has already been updated")
    if following == "delivered" and order.payment_method == "cash":
        return await change(db, order_id, payment_status="paid")  # cash is collected at the door
    return order


async def move_rider(db: AsyncSession, order_id: UUID, share: float):
    await change(db, order_id, Order.status == "on_the_way", rider=share)


async def refund(db: AsyncSession, order: Order) -> Order:
    """If Stripe cannot be reached the order stays 'refunding', and the refund is
    tried again whenever the order is opened. Its key makes repeats harmless."""
    if order.stripe_intent_id:
        try:
            await send_refund(order)
        except StripeError as err:
            log.error("Refund for order %s will be retried: %s", order.id, err)
            return order
    done = await change(db, order.id, Order.payment_status == "refunding", payment_status="refunded")
    return done or await find_order(db, Order.id == order.id)


async def mark_paid(db: AsyncSession, order_id: UUID, intent_id: str | None = None) -> Order | None:
    """Safe to call more than once: Stripe repeats webhooks, and the return page confirms too."""
    intent = {"stripe_intent_id": intent_id} if intent_id else {}
    unpaid = Order.payment_status == "pending"
    order = await change(db, order_id, Order.status == "awaiting_payment", unpaid, status="placed", payment_status="paid", **intent)
    if order:
        return order
    # The money arrived after the order was cancelled, so it goes straight back.
    late = await change(
        db, order_id, Order.status == "cancelled", Order.payment_method == "card", unpaid, payment_status="refunding", **intent,
    )
    if late:
        return await refund(db, late)
    current = await find_order(db, Order.id == order_id)
    return await refund(db, current) if current and current.payment_status == "refunding" else current


async def cancel(db: AsyncSession, order_id: UUID) -> Order:
    unpaid = await change(db, order_id, Order.status == "awaiting_payment", status="cancelled")
    if unpaid:
        # Closes the Stripe page. If payment just went through, mark_paid refunds it.
        if unpaid.stripe_session_id and config.stripe_key:
            try:
                await close_checkout(unpaid.stripe_session_id)
            except StripeError as err:
                log.warning("Could not close the payment page of order %s: %s", order_id, err)
        return unpaid
    placed = Order.status == "placed"
    paid = await change(db, order_id, placed, Order.payment_status == "paid", status="cancelled", payment_status="refunding")
    if paid:
        return await refund(db, paid)
    cash = await change(db, order_id, placed, Order.payment_status == "pending", status="cancelled")
    if not cash:
        raise ApiError(409, "The kitchen has already started, so this order can no longer be cancelled")
    return cash
