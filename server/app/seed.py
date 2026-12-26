"""Adds the restaurants: python -m app.seed"""
import asyncio

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import hash_password
from .catalogue import CATALOGUE
from .config import config
from .db import database
from .models import Dish, Restaurant, User


async def seed(db: AsyncSession):
    """Adds missing restaurants. Existing ones keep their ratings and stock."""
    for place in CATALOGUE:
        details = {key: value for key, value in place.items() if key != "menu"}
        added = await db.scalar(insert(Restaurant).values(**details).on_conflict_do_nothing().returning(Restaurant.id))
        if added:
            db.add_all(Dish(restaurant_id=added, position=i, **dish) for i, dish in enumerate(place["menu"]))
    if config.demo:
        password = hash_password("demo-password")
        for email, name, role in [("demo@example.com", "Demo", "customer"), ("kitchen@example.com", "Kitchen", "kitchen")]:
            row = insert(User).values(email=email, name=name, role=role, password_hash=password)
            await db.execute(row.on_conflict_do_nothing())
    await db.commit()


async def seed_if_empty():
    async with database.session() as db:
        if not await db.scalar(select(func.count()).select_from(Restaurant)):
            await seed(db)


async def main():
    database.connect(config.database_url)
    await database.migrate()
    async with database.session() as db:
        await seed(db)
        print(f"Ready: {await db.scalar(select(func.count()).select_from(Restaurant))} restaurants")
    await database.close()


if __name__ == "__main__":
    asyncio.run(main())
