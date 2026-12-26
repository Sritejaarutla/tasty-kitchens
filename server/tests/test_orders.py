import asyncio
import json
import socket
import time
from datetime import timedelta
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
import socketio
import stripe
import uvicorn
from sqlalchemy import func, select, update

from app import checkout, orders, simulator
from app.auth import COOKIE
from app.config import config
from app.db import now
from app.main import app
from app.models import STEPS, Order, Restaurant, User

ADDRESS = {"name": "Asha", "phone": "9876543210", "line": "12, Lake Road", "area": "Madhapur"}


@pytest.fixture(autouse=True)
def demo_mode():
    config.demo, config.stripe_key, config.stripe_webhook_secret = True, "", ""


@pytest.fixture
async def place(db):
    return await db.scalar(select(Restaurant).where(Restaurant.slug == "dosa-district"))


@pytest.fixture
def body(place):
    def make(**changes):
        items = [{"dish": str(place.menu[0].id), "qty": 2}]
        return {"requestId": str(uuid4()), "restaurant": place.slug, "method": "cash", "address": ADDRESS, "items": items, **changes}

    return make


@pytest.fixture
def order(body):
    async def make(who, **changes):
        reply = await who.post("/api/orders", json=body(**changes))
        assert reply.status_code == 201, reply.text
        return reply.json()

    return make


@pytest.fixture
async def staff(sign_up, db):
    person = await sign_up()
    await db.execute(update(User).where(User.email == person.user["email"]).values(role="kitchen"))
    await db.commit()
    return person


@pytest.fixture
def stored(db):
    async def read(order_id):
        await db.rollback()  # see what other sessions saved
        return await orders.find_order(db, Order.id == UUID(order_id))

    return read


async def test_search_finds_places_by_dish_and_says_which_dish_matched(guest):
    found = (await guest.get("/api/restaurants?q=masala dosa")).json()["restaurants"]
    assert (found[0]["slug"], found[0]["matches"]) == ("dosa-district", ["Masala Dosa"])
    veg = (await guest.get("/api/restaurants?veg=1")).json()["restaurants"]
    assert veg and all(r["pureVeg"] for r in veg)
    assert (await guest.get("/api/restaurants?q=(")).json()["restaurants"] == []


async def test_cuisine_filter_and_sorting(guest):
    assert "Seafood" in (await guest.get("/api/restaurants/cuisines")).json()["cuisines"]
    seafood = (await guest.get("/api/restaurants?cuisine=Seafood")).json()["restaurants"]
    assert [r["slug"] for r in seafood] == ["coastal-tally"]
    minutes = [r["minutes"] for r in (await guest.get("/api/restaurants?sort=fast")).json()["restaurants"]]
    assert len(minutes) == 10 and minutes == sorted(minutes)


async def test_totals_come_from_the_menu_not_from_the_browser(me, order, place):
    dish = place.menu[0]
    placed = (await order(me, items=[{"dish": str(dish.id), "qty": 2, "price": 1}], total=1))["order"]
    assert placed["subtotal"] == dish.price * 2
    assert placed["tax"] == round(placed["subtotal"] * 0.05)
    assert placed["total"] == placed["subtotal"] + placed["tax"] + placed["deliveryFee"]


async def test_the_same_checkout_sent_twice_at_once_makes_one_order(me, body, db):
    same = body()
    replies = await asyncio.gather(*(me.post("/api/orders", json=same) for _ in range(3)))
    assert {r.status_code for r in replies} == {201}
    assert len({r.json()["order"]["id"] for r in replies}) == 1
    mine = select(func.count()).select_from(Order).where(Order.user_id == UUID(me.user["id"]))
    assert await db.scalar(mine) == 1


async def test_refuses_bad_carts_sold_out_dishes_and_other_peoples_orders(guest, sign_up, body, order, place, db):
    me, other = await sign_up(), await sign_up()
    dish = str(place.menu[0].id)

    async def status(who, **changes):
        return (await who.post("/api/orders", json=body(**changes))).status_code

    assert await status(guest) == 401
    assert await status(me, items=[]) == 400
    assert await status(me, items=[{"dish": dish, "qty": -1}]) == 400
    assert await status(me, items=[{"dish": dish, "qty": 15}, {"dish": dish, "qty": 15}]) == 400
    wrong = await me.post("/api/orders", json=body(address={**ADDRESS, "phone": "12345"}))
    assert wrong.json()["error"] == "Enter a 10-digit Indian mobile number"
    place.menu[1].available = False
    await db.commit()
    assert await status(me, items=[{"dish": str(place.menu[1].id), "qty": 1}]) == 409
    mine = (await order(me))["order"]["id"]
    assert (await other.get(f"/api/orders/{mine}")).status_code == 404
    assert (await other.post(f"/api/orders/{mine}/cancel")).status_code == 404


async def test_only_kitchen_staff_move_orders_and_cancelling_closes_once_cooking_starts(me, staff, order, db):
    placed = (await order(me))["order"]["id"]

    async def step(who, at):
        return (await who.post(f"/api/kitchen/orders/{placed}/advance", json={"from": at})).status_code

    assert await step(me, "placed") == 403
    assert sorted(await asyncio.gather(step(staff, "placed"), step(staff, "placed"))) == [200, 409]
    assert (await me.post(f"/api/orders/{placed}/cancel")).status_code == 409
    assert (await me.put(f"/api/orders/{placed}/rating", json={"value": 5})).status_code == 409
    for at in ("accepted", "preparing", "on_the_way"):
        assert await step(staff, at) == 200
    done = (await me.get(f"/api/orders/{placed}")).json()["order"]
    assert (done["status"], done["payment"]["status"]) == ("delivered", "paid")

    async def ratings():
        await db.rollback()
        return (await db.execute(select(Restaurant.rating_count, Restaurant.rating_sum).where(Restaurant.slug == "dosa-district"))).one()

    count, stars = await ratings()
    for value in (2, 5):
        assert (await me.put(f"/api/orders/{placed}/rating", json={"value": value})).status_code == 204
    assert await ratings() == (count + 1, stars + 5)


async def test_kitchen_marks_dishes_sold_out(guest, me, staff, place):
    url = f"/api/kitchen/restaurants/dosa-district/dishes/{place.menu[2].id}"
    assert (await me.put(url, json={"available": False})).status_code == 403
    assert (await staff.put(url, json={"available": False})).status_code == 204
    menu = (await guest.get("/api/restaurants/dosa-district")).json()["restaurant"]["menu"]
    assert menu[2]["available"] is False


async def test_demo_card_payment_then_a_refund_on_cancel(me, order):
    placed = await order(me, method="card")
    url = f"/api/orders/{placed['order']['id']}"
    assert (placed["order"]["status"], placed["payUrl"]) == ("awaiting_payment", f"/pay/{placed['order']['id']}")
    paid = (await me.post(f"{url}/demo-payment")).json()["order"]
    assert (paid["status"], paid["payment"]["status"]) == ("placed", "paid")
    cancelled = (await me.post(f"{url}/cancel")).json()["order"]
    assert (cancelled["status"], cancelled["payment"]["status"]) == ("cancelled", "refunded")


async def test_pretend_payments_do_not_exist_outside_demo_mode(me, order, body):
    placed = await order(me, method="card")
    config.demo = False
    assert (await me.post(f"/api/orders/{placed['order']['id']}/demo-payment")).status_code == 404
    assert (await me.post("/api/orders", json=body(method="card"))).status_code == 400


async def test_stripe_webhooks_pay_once_forged_ones_fail_and_late_payments_are_refunded(guest, me, order, stored, monkeypatch):
    config.stripe_key, config.stripe_webhook_secret = "sk_test_x", "whsec_test"
    refunds, params = [], []

    class Sessions:
        def create(self, body, options):
            params.append(body)
            return SimpleNamespace(id="cs_1", url="https://checkout.stripe.com/c/1")

        def expire(self, _):
            raise stripe.InvalidRequestError("Already paid", None)

    fake = SimpleNamespace(v1=SimpleNamespace(
        checkout=SimpleNamespace(sessions=Sessions()),
        refunds=SimpleNamespace(create=lambda body, options: refunds.append((body, options))),
    ))
    monkeypatch.setattr("app.payments.client", lambda: fake)

    async def send(order_id, secret="whsec_test"):
        session = {"object": "checkout.session", "payment_status": "paid", "payment_intent": "pi_1", "metadata": {"orderId": order_id}}
        event = json.dumps({"id": "evt_1", "object": "event", "type": "checkout.session.completed", "data": {"object": session}})
        now = int(time.time())
        signature = stripe.WebhookSignature._compute_signature(f"{now}.{event}", secret)
        headers = {"stripe-signature": f"t={now},v1={signature}", "content-type": "application/json"}
        return (await guest.post("/api/payments/webhook", content=event, headers=headers)).status_code

    first = await order(me, method="card")
    assert first["payUrl"] == "https://checkout.stripe.com/c/1"
    assert sum(i["quantity"] * i["price_data"]["unit_amount"] for i in params[0]["line_items"]) == first["order"]["total"]
    assert await send(first["order"]["id"], "whsec_wrong") == 400
    assert (await stored(first["order"]["id"])).status == "awaiting_payment"
    assert [await send(first["order"]["id"]) for _ in range(2)] == [200, 200]
    paid = await stored(first["order"]["id"])
    assert (paid.status, [e.status for e in paid.events]) == ("placed", ["awaiting_payment", "placed"])

    second = (await order(me, method="card"))["order"]["id"]
    assert (await me.post(f"/api/orders/{second}/cancel")).status_code == 200
    assert [await send(second) for _ in range(2)] == [200, 200]
    assert len(refunds) == 1
    assert (await stored(second)).payment_status == "refunded"


async def test_a_refund_that_fails_is_retried_when_the_order_is_opened(me, order, db, monkeypatch):
    placed = (await order(me, method="card"))["order"]["id"]
    url = f"/api/orders/{placed}"
    paid = update(Order).where(Order.id == UUID(placed))
    await db.execute(paid.values(status="placed", payment_status="paid", stripe_intent_id="pi_2"))
    await db.commit()
    tries = []

    async def send_refund(order):
        tries.append(order.id)
        if len(tries) == 1:
            raise stripe.APIConnectionError("Stripe is down")

    monkeypatch.setattr(orders, "send_refund", send_refund)
    cancelled = (await me.post(f"{url}/cancel")).json()["order"]
    assert (cancelled["status"], cancelled["payment"]["status"]) == ("cancelled", "refunding")
    assert (await me.get(url)).json()["order"]["payment"]["status"] == "refunded"
    assert len(tries) == 2


async def test_returning_from_stripe_confirms_payment_without_a_webhook(me, order, db, monkeypatch):
    placed = (await order(me, method="card"))["order"]["id"]
    config.stripe_key = "sk_test_x"
    await db.execute(update(Order).where(Order.id == UUID(placed)).values(stripe_session_id="cs_9"))
    await db.commit()

    async def paid(_):
        return SimpleNamespace(payment_status="paid", status="complete", payment_intent="pi_9")

    monkeypatch.setattr(checkout, "get_checkout", paid)
    assert (await me.get(f"/api/orders/{placed}")).json()["order"]["status"] == "placed"


async def test_customers_get_live_updates_for_their_own_order_only(sign_up, order):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(app, port=port, lifespan="off", log_level="error"))
    running = asyncio.create_task(server.serve())
    while not server.started:
        await asyncio.sleep(0.02)
    url = f"http://127.0.0.1:{port}"
    me, other = await sign_up(), await sign_up()
    placed = (await order(me))["order"]["id"]

    async def join(person):
        live, seen = socketio.AsyncClient(), []
        live.on("order", lambda o: seen.append(o["status"]))
        await live.connect(url, headers={"Cookie": f"{COOKIE}={person.cookies[COOKIE]}"})
        return live, seen, await live.call("follow", placed)

    mine, my_updates, reply = await join(me)
    theirs, their_updates, refusal = await join(other)
    assert reply["id"] == placed
    assert refusal is None
    with pytest.raises(socketio.exceptions.ConnectionError):
        await socketio.AsyncClient().connect(url)
    with pytest.raises(socketio.exceptions.ConnectionError):
        cookie = {"Cookie": f"{COOKIE}={me.cookies[COOKIE]}", "Origin": "https://evil.example"}
        await socketio.AsyncClient().connect(url, headers=cookie)

    await simulator.tick(now() + timedelta(minutes=1))
    await asyncio.sleep(0.3)
    assert (my_updates, their_updates) == (["accepted"], [])
    await mine.disconnect()
    await theirs.disconnect()
    server.should_exit = True
    await running


async def test_the_simulator_takes_an_order_all_the_way_to_the_door(me, order, stored):
    placed = (await order(me))["order"]["id"]
    for minutes in range(1, 30):
        await simulator.tick(now() + timedelta(minutes=minutes))
    done = await stored(placed)
    assert [e.status for e in done.events] == STEPS


async def test_old_bills_keep_their_prices_when_the_menu_changes(me, order, place, stored, db):
    placed = (await order(me, items=[{"dish": str(place.menu[3].id), "qty": 1}]))["order"]
    paid, name = placed["items"][0]["price"], placed["items"][0]["name"]
    place.menu[3].price = paid * 2
    await db.commit()
    await db.delete(place.menu[3])
    await db.commit()
    bill = await stored(placed["id"])
    assert (bill.items[0].name, bill.items[0].price, bill.items[0].dish_id) == (name, paid, None)
