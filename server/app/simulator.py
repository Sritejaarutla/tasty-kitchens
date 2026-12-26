"""Plays the kitchen and the rider in demo mode. State lives in the database, so restarts lose nothing."""
import asyncio
import logging
from datetime import datetime

from sqlalchemy import select

from .db import database, now
from .errors import ApiError
from .models import Order
from .orders import advance, move_rider

log = logging.getLogger("uvicorn.error")
SECONDS = {"placed": 5, "accepted": 6, "preparing": 10}
RIDE_SECONDS = 40
TICK = 2


async def tick(at: datetime | None = None):
    """One pass over the open orders."""
    at = at or now()
    async with database.session() as db:
        orders = list(await db.scalars(select(Order).where(Order.status.in_([*SECONDS, "on_the_way"])).limit(200)))
        for order in orders:
            step = order.status
            try:
                if step == "on_the_way":
                    share = (order.rider or 0) + TICK / RIDE_SECONDS
                    await (advance(db, order.id, step) if share >= 1 else move_rider(db, order.id, share))
                elif (at - order.events[-1].created_at).total_seconds() >= SECONDS[step]:
                    await advance(db, order.id, step)
            except ApiError:
                pass  # someone else moved it first


async def run():
    while True:
        try:
            await tick()
        except Exception:
            log.exception("Delivery simulation")
        await asyncio.sleep(TICK)
