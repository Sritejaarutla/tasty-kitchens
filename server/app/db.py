from collections.abc import AsyncIterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Annotated
from uuid import UUID, uuid4

from alembic import command
from alembic.config import Config as AlembicConfig
from fastapi import Depends
from sqlalchemy import DateTime, ForeignKey, Integer, MetaData, Text, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, mapped_column

from .errors import ApiError

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"


class Base(DeclarativeBase):
    # Named constraints, so later migrations can find and change them.
    metadata = MetaData(naming_convention={
        "ix": "ix_%(table_name)s_%(column_0_N_name)s",
        "uq": "uq_%(table_name)s_%(column_0_N_name)s",
        "ck": "ck_%(table_name)s_%(constraint_name)s",
        "fk": "fk_%(table_name)s_%(column_0_name)s",
        "pk": "pk_%(table_name)s",
    })
    type_annotation_map = {
        str: Text,
        datetime: DateTime(timezone=True),
        list[str]: ARRAY(Text),
        list[int]: ARRAY(Integer),
    }


def now() -> datetime:
    return datetime.now(UTC)


Id = Annotated[UUID, mapped_column(primary_key=True, default=uuid4)]
Created = Annotated[datetime, mapped_column(default=now)]


def belongs_to(table: str, **options):
    """A foreign key whose rows disappear together with the row they belong to."""
    return mapped_column(ForeignKey(f"{table}.id", ondelete="CASCADE"), **options)


def make_engine(url: str) -> AsyncEngine:
    """Accepts the address as hosting providers give it, such as postgres://...?sslmode=require."""
    address = make_url(url).set(drivername="postgresql+asyncpg")
    ssl = address.query.get("sslmode")
    address = address.difference_update_query(["sslmode", "channel_binding"])
    return create_async_engine(address, pool_pre_ping=True, connect_args={"ssl": ssl} if ssl else {})


class Database:
    engine: AsyncEngine
    session: async_sessionmaker[AsyncSession]

    def connect(self, url: str):
        self.engine = make_engine(url)
        self.session = async_sessionmaker(self.engine, expire_on_commit=False)

    async def close(self):
        await self.engine.dispose()

    async def migrate(self):
        """Brings the tables up to date. The lock makes servers that start together take turns."""

        def upgrade(connection):
            settings = AlembicConfig()
            settings.set_main_option("script_location", str(MIGRATIONS).replace("%", "%%"))
            settings.attributes["connection"] = connection
            command.upgrade(settings, "head")

        async with self.engine.begin() as connection:
            await connection.execute(text("SELECT pg_advisory_xact_lock(20261226)"))
            await connection.run_sync(upgrade)


database = Database()


async def get_session() -> AsyncIterator[AsyncSession]:
    """One session per request. Anything not committed is rolled back."""
    async with database.session() as session:
        yield session


Db = Annotated[AsyncSession, Depends(get_session)]


def parse_id(value: str) -> UUID:
    try:
        return UUID(value)
    except ValueError:
        raise ApiError(404, "Not found") from None
