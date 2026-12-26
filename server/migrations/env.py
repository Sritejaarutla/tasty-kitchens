import asyncio

from alembic import context

from app import models  # noqa: F401  registers the tables
from app.config import config
from app.db import Base, make_engine


def run(connection):
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_from_command_line():
    engine = make_engine(config.database_url)
    async with engine.begin() as connection:
        await connection.run_sync(run)
    await engine.dispose()


# The app passes its own connection when it starts (see app/db.py).
if connection := context.config.attributes.get("connection"):
    run(connection)
else:
    asyncio.run(run_from_command_line())
