from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from .auth import Member
from .db import db, object_id
from .errors import ApiError
from .orders import STEPS, advance, public_order


async def staff_only(user: Member):
    if user["role"] != "kitchen":
        raise ApiError(403, "This page is for kitchen staff")


router = APIRouter(prefix="/kitchen", tags=["kitchen"], dependencies=[Depends(staff_only)])


class AdvanceBody(BaseModel):
    # The board says which step it saw, so two people tapping at once move it once.
    step: Annotated[Literal["placed", "accepted", "preparing", "on_the_way", "delivered"], Field(alias="from")]


class StockBody(BaseModel):
    available: Annotated[bool, Field(strict=True)]


@router.get("/orders")
async def board():
    orders = db.orders.find({"status": {"$in": STEPS[:-1]}}).sort("createdAt", 1).limit(200)
    return {"orders": [public_order(o) async for o in orders]}


@router.post("/orders/{order_id}/advance")
async def move(order_id: str, body: AdvanceBody):
    return {"order": public_order(await advance(object_id(order_id), body.step))}


@router.put("/restaurants/{slug}/dishes/{dish_id}", status_code=204)
async def set_stock(slug: str, dish_id: str, body: StockBody):
    result = await db.restaurants.update_one(
        {"slug": slug, "menu._id": object_id(dish_id)}, {"$set": {"menu.$.available": body.available}},
    )
    if not result.matched_count:
        raise ApiError(404, "We could not find that dish")
