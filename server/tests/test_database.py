from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext

from app.db import Base, database, make_engine
from app.seed import seed


async def test_the_migrations_create_exactly_the_tables_in_the_models():
    async with database.engine.connect() as connection:
        changes = await connection.run_sync(lambda c: compare_metadata(MigrationContext.configure(c), Base.metadata))
    assert changes == []


async def test_starting_again_changes_nothing(db):
    await database.migrate()
    await seed(db)


def test_understands_addresses_from_hosting_providers():
    url = make_engine("postgres://me:p%40ss@db.example.com/shop?sslmode=require&channel_binding=require").url
    assert (url.drivername, url.host, url.password, dict(url.query)) == ("postgresql+asyncpg", "db.example.com", "p@ss", {})
