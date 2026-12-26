from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select, update

from .auth import Member
from .db import Db, parse_id
from .errors import ApiError
from .models import STEPS, Dish, Order, Restaurant
from .orders import advance, public_order


async def staff_only(user: Member):
    if user.role != "kitchen":
        raise ApiError(403, "This page is for kitchen staff")


router = APIRouter(prefix="/kitchen", tags=["kitchen"], dependencies=[Depends(staff_only)])


class AdvanceBody(BaseModel):
    # The board says which step it saw, so two people tapping at once move it once.
    step: Annotated[Literal["placed", "accepted", "preparing", "on_the_way", "delivered"], Field(alias="from")]


class StockBody(BaseModel):
    available: Annotated[bool, Field(strict=True)]


@router.get("/orders")
async def board(db: Db):
    orders = await db.scalars(select(Order).where(Order.status.in_(STEPS[:-1])).order_by(Order.created_at).limit(200))
    return {"orders": [public_order(o) for o in orders]}


@router.post("/orders/{order_id}/advance")
async def move(order_id: str, body: AdvanceBody, db: Db):
    return {"order": public_order(await advance(db, parse_id(order_id), body.step))}


@router.put("/restaurants/{slug}/dishes/{dish_id}", status_code=204)
async def set_stock(slug: str, dish_id: str, body: StockBody, db: Db):
    here = select(Restaurant.id).where(Restaurant.slug == slug).scalar_subquery()
    dish = update(Dish).where(Dish.id == parse_id(dish_id), Dish.restaurant_id == here)
    if not await db.scalar(dish.values(available=body.available).returning(Dish.id)):
        raise ApiError(404, "We could not find that dish")
    await db.commit()
