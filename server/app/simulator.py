"""Plays the kitchen and the rider in demo mode. State lives in the database, so restarts lose nothing."""
import asyncio
import logging
from datetime import UTC, datetime

from .db import db
from .errors import ApiError
from .orders import advance, move_rider

log = logging.getLogger("uvicorn.error")
SECONDS = {"placed": 5, "accepted": 6, "preparing": 10}
RIDE_SECONDS = 40
TICK = 2


async def tick(now: datetime | None = None):
    """One pass over the open orders."""
    now = now or datetime.now(UTC)
    orders = await db.orders.find({"status": {"$in": [*SECONDS, "on_the_way"]}}).limit(200).to_list()
    for order in orders:
        step = order["status"]
        try:
            if step == "on_the_way":
                share = (order.get("rider") or 0) + TICK / RIDE_SECONDS
                await (advance(order["_id"], step) if share >= 1 else move_rider(order["_id"], share))
            elif (now - order["timeline"][-1]["at"]).total_seconds() >= SECONDS[step]:
                await advance(order["_id"], step)
        except ApiError:
            pass  # someone else moved it first


async def run():
    while True:
        try:
            await tick()
        except Exception:
            log.exception("Delivery simulation")
        await asyncio.sleep(TICK)
