import re
from typing import Annotated, Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel

from .db import db
from .errors import ApiError

router = APIRouter(prefix="/restaurants", tags=["restaurants"])
CARD = ("slug", "name", "area", "cuisines", "tagline", "color", "minutes", "costForTwo", "deliveryFee", "ratingCount")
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


def card(place: dict) -> dict:
    count = place["ratingCount"]
    return {
        "id": str(place["_id"]),
        **{key: place[key] for key in CARD},
        "rating": round(place["ratingSum"] / count, 1) if count else None,
        "art": list(dict.fromkeys(dish["art"] for dish in place["menu"]))[:3],
        "pureVeg": all(dish["veg"] for dish in place["menu"]),
    }


@router.get("")
async def search(filters: Annotated[Filters, Query()]):
    q = filters.q.strip()
    match: dict = {"cuisines": filters.cuisine} if filters.cuisine else {}
    if q:
        text = {"$regex": re.escape(q), "$options": "i"}
        match["$or"] = [{field: text} for field in ("name", "cuisines", "area", "menu.name")]
    found = []
    async for place in db.restaurants.find(match):
        # Tells people why a place matched when its name does not say so.
        matches = [d["name"] for d in place["menu"] if q.lower() in d["name"].lower()][:3] if q else []
        found.append({**card(place), "matches": matches})
    if filters.veg:
        found = [r for r in found if r["pureVeg"]]
    return {"restaurants": sorted(found, key=SORTS[filters.sort])}


@router.get("/cuisines")
async def cuisines():
    return {"cuisines": sorted(await db.restaurants.distinct("cuisines"))}


@router.get("/{slug}")
async def details(slug: str):
    place = await db.restaurants.find_one({"slug": slug})
    if not place:
        raise ApiError(404, "We could not find that restaurant")
    menu = [{**dish, "_id": str(dish["_id"])} for dish in place["menu"]]
    return {"restaurant": {**card(place), "menu": menu}}
