from bson import ObjectId
from pymongo import AsyncMongoClient

from .errors import ApiError


class Database:
    """The app's MongoDB. Collections are attributes: `db.users`."""

    def connect(self, uri: str):
        self.client = AsyncMongoClient(uri, tz_aware=True, serverSelectionTimeoutMS=10_000)
        self.database = self.client.get_default_database()

    async def close(self):
        await self.client.close()

    def __getitem__(self, name: str):
        return self.database[name]

    def __getattr__(self, name: str):
        if name in ("client", "database"):
            raise RuntimeError("The database is not connected yet")
        return self.database[name]


db = Database()


def object_id(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise ApiError(404, "Not found")
    return ObjectId(value)
