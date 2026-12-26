import os

os.environ["APP_ENV"] = "test"

import itertools

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from app.config import config
from app.db import database
from app.main import app
from app.seed import seed

numbers = itertools.count(1)


@pytest.fixture(scope="session", autouse=True)
async def tables():
    # Everything in this database is erased, so it is never the one in DATABASE_URL.
    database.connect(os.environ["TEST_DATABASE_URL"])
    async with database.engine.begin() as connection:
        await connection.execute(text("DROP SCHEMA public CASCADE"))
        await connection.execute(text("CREATE SCHEMA public"))
    await database.migrate()
    async with database.session() as session:
        await seed(session)
    yield
    await database.close()


@pytest.fixture
async def db():
    async with database.session() as session:
        yield session


def browser() -> AsyncClient:
    """A visitor with their own cookies."""
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.fixture
async def guest():
    async with browser() as client:
        yield client


@pytest.fixture
async def sign_up():
    """Call it to get a client signed in as a brand new user."""
    clients = []

    async def make() -> AsyncClient:
        client = browser()
        clients.append(client)
        body = {"name": "Test", "email": f"user{next(numbers)}@example.com", "password": "password123"}
        reply = await client.post("/api/auth/register", json=body)
        assert reply.status_code == 201, reply.text
        client.user = reply.json()["user"]
        return client

    yield make
    for client in clients:
        await client.aclose()


@pytest.fixture
async def me(sign_up):
    return await sign_up()


@pytest.fixture(autouse=True)
def keep_config():
    before = dict(vars(config))
    yield
    vars(config).update(before)
