"""Adds the restaurants: python -m app.seed"""
import asyncio

from bson import ObjectId
from pymongo import UpdateOne

from .auth import hash_password
from .catalogue import CATALOGUE
from .config import config
from .db import db
from .users import new_user


async def seed():
    """Adds missing restaurants. Existing ones keep their ratings and stock."""
    places = [{**place, "menu": [{"_id": ObjectId(), **dish} for dish in place["menu"]]} for place in CATALOGUE]
    await db.restaurants.bulk_write([UpdateOne({"slug": p["slug"]}, {"$setOnInsert": p}, upsert=True) for p in places])
    if config.demo:
        password = hash_password("demo-password")
        for email, name, role in [("demo@example.com", "Demo", "customer"), ("kitchen@example.com", "Kitchen", "kitchen")]:
            user = new_user(name, email, passwordHash=password, role=role)
            await db.users.update_one({"email": email}, {"$setOnInsert": user}, upsert=True)


async def main():
    db.connect(config.mongo_uri)
    await seed()
    print(f"Ready: {await db.restaurants.count_documents({})} restaurants")
    await db.close()


if __name__ == "__main__":
    asyncio.run(main())
