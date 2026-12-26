"""Everything that talks to Stripe."""
import asyncio
import json

import stripe
from fastapi import APIRouter, Request

from .config import config
from .errors import ApiError

router = APIRouter(prefix="/payments", tags=["payments"])


def client() -> stripe.StripeClient:
    return stripe.StripeClient(config.stripe_key)


async def create_checkout(order: dict, email: str):
    """Opens a Stripe payment page. The key makes a repeated call return the same page."""
    order_id = str(order["_id"])

    def line(name: str, amount: int, quantity: int = 1) -> dict:
        price = {"currency": "inr", "unit_amount": amount, "product_data": {"name": name}}
        return {"quantity": quantity, "price_data": price}

    params = {
        "mode": "payment",
        "customer_email": email,
        "client_reference_id": order_id,
        "metadata": {"orderId": order_id},
        "line_items": [
            *(line(i["name"], i["price"], i["qty"]) for i in order["items"]),
            *([line("Delivery", order["deliveryFee"])] if order["deliveryFee"] else []),
            line("Taxes", order["tax"]),
        ],
        "success_url": f"{config.app_url}/orders/{order_id}?paid=1",
        "cancel_url": f"{config.app_url}/orders/{order_id}",
    }
    options = {"idempotency_key": f"checkout-{order_id}"}
    return await asyncio.to_thread(client().v1.checkout.sessions.create, params, options)


async def get_checkout(session_id: str):
    return await asyncio.to_thread(client().v1.checkout.sessions.retrieve, session_id)


async def close_checkout(session_id: str):
    await asyncio.to_thread(client().v1.checkout.sessions.expire, session_id)


async def send_refund(order: dict):
    params = {"payment_intent": order["payment"]["intentId"]}
    await asyncio.to_thread(client().v1.refunds.create, params, {"idempotency_key": f"refund-{order['_id']}"})


@router.post("/webhook")
async def webhook(request: Request):
    from . import orders  # orders uses this module too

    if not config.stripe_key or not config.stripe_webhook_secret:
        raise ApiError(404, "Not found")
    # Stripe signs the exact bytes it sends, so the raw body is what gets checked.
    body = await request.body()
    try:
        stripe.Webhook.construct_event(body, request.headers.get("stripe-signature", ""), config.stripe_webhook_secret)
    except (ValueError, stripe.SignatureVerificationError):
        raise ApiError(400, "Invalid signature") from None
    event = json.loads(body)
    session = event["data"]["object"]
    order_id = (session.get("metadata") or {}).get("orderId")
    if order_id and event["type"] in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
        if session["payment_status"] == "paid":
            await orders.mark_paid(order_id, session["payment_intent"])
    if order_id and event["type"] == "checkout.session.expired":
        try:
            await orders.cancel(order_id)
        except ApiError:
            pass  # already cancelled
    return {"received": True}
