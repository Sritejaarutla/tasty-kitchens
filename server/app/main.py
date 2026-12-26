import asyncio
from contextlib import asynccontextmanager

import socketio
from fastapi import FastAPI

from . import auth, checkout, kitchen, payments, restaurants, simulator
from .config import config
from .db import db
from .errors import add_error_handlers
from .live import sio
from .security import SecurityHeaders
from .seed import seed
from .site import serve_site


async def create_indexes():
    await db.users.create_index("email", unique=True)
    await db.restaurants.create_index("slug", unique=True)
    await db.restaurants.create_index("cuisines")
    await db.orders.create_index({"user": 1, "requestId": 1}, unique=True)
    await db.orders.create_index({"user": 1, "createdAt": -1})
    await db.orders.create_index("status")


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.connect(config.mongo_uri)
    await create_indexes()
    if config.demo and not await db.restaurants.estimated_document_count():
        await seed()
    deliveries = asyncio.create_task(simulator.run()) if config.simulate_delivery else None
    print(f"Tasty Kitchens is running at http://localhost:{config.port}", flush=True)
    yield
    if deliveries:
        deliveries.cancel()
    await db.close()


show_docs = config.demo or not config.production
api = FastAPI(
    title="Tasty Kitchens", version="2.0.0", lifespan=lifespan, redoc_url=None,
    docs_url="/api/docs" if show_docs else None, openapi_url="/api/openapi.json" if show_docs else None,
)
add_error_handlers(api)


@api.get("/api/health", tags=["server"])
async def health():
    return {"ok": True}


@api.get("/api/config", tags=["server"])
async def public_config():
    return {"demo": config.demo, "card": config.card_payments}


for module in (auth, restaurants, checkout, payments, kitchen):
    api.include_router(module.router, prefix="/api")
serve_site(api)
api.add_middleware(SecurityHeaders)

live = socketio.ASGIApp(sio)


async def app(scope, receive, send):
    """WebSocket traffic goes to Socket.IO, everything else to FastAPI."""
    is_live = scope["type"] != "lifespan" and scope["path"].startswith("/socket.io")
    await (live if is_live else api)(scope, receive, send)
