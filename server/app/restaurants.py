from typing import Annotated, Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select

from .db import Db
from .errors import ApiError
from .models import Dish, Restaurant

router = APIRouter(prefix="/restaurants", tags=["restaurants"])
SORTS = {
    "rating": lambda r: (-(r["rating"] or 0), r["name"]),
    "fast": lambda r: (r["minutes"], r["name"]),
    "cheap": lambda r: (r["costForTwo"], r["name"]),
}


class Filters(BaseModel):
    q: Annotated[str, Query(max_length=60)] = ""
    cuisine: Annotated[str, Query(max_length=40)] = ""
    veg: Literal["", "1"] = ""
    sort: Literal["rating", "fast", "cheap"] = "rating"


def card(place: Restaurant) -> dict:
    return {
        "id": str(place.id), "slug": place.slug, "name": place.name, "area": place.area, "cuisines": place.cuisines,
        "tagline": place.tagline, "color": place.color, "minutes": place.minutes,
        "costForTwo": place.cost_for_two, "deliveryFee": place.delivery_fee,
        "rating": round(place.rating_sum / place.rating_count, 1) if place.rating_count else None,
        "ratingCount": place.rating_count,
        "art": list(dict.fromkeys(dish.art for dish in place.menu))[:3],
        "pureVeg": all(dish.veg for dish in place.menu),
    }


@router.get("")
async def search(filters: Annotated[Filters, Query()], db: Db):
    q = filters.q.strip()
    found = select(Restaurant)
    if filters.cuisine:
        found = found.where(Restaurant.cuisines.contains([filters.cuisine]))
    if filters.veg:
        found = found.where(~Restaurant.menu.any(Dish.veg.is_(False)))
    if q:
        columns = (Restaurant.name, Restaurant.area, func.array_to_string(Restaurant.cuisines, ","))
        found = found.where(or_(
            *(column.icontains(q, autoescape=True) for column in columns),
            Restaurant.menu.any(Dish.name.icontains(q, autoescape=True)),
        ))
    places = [
        # The matches tell people why a place was found when its name does not say so.
        {**card(place), "matches": [d.name for d in place.menu if q.lower() in d.name.lower()][:3] if q else []}
        for place in await db.scalars(found)
    ]
    return {"restaurants": sorted(places, key=SORTS[filters.sort])}


@router.get("/cuisines")
async def cuisines(db: Db):
    names = select(func.unnest(Restaurant.cuisines).label("name")).distinct().subquery()
    return {"cuisines": list(await db.scalars(select(names.c.name).order_by(names.c.name)))}


@router.get("/{slug}")
async def details(slug: str, db: Db):
    place = await db.scalar(select(Restaurant).where(Restaurant.slug == slug))
    if not place:
        raise ApiError(404, "We could not find that restaurant")
    menu = [
        {
            "id": str(d.id), "section": d.section, "name": d.name, "description": d.description,
            "price": d.price, "veg": d.veg, "art": d.art, "available": d.available,
        }
        for d in place.menu
    ]
    return {"restaurant": {**card(place), "menu": menu}}
