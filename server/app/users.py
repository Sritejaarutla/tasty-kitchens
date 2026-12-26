from sqlalchemy.ext.asyncio import AsyncSession

from .models import User


async def public_user(_: AsyncSession, user: User) -> dict:
    return {"id": str(user.id), "name": user.name, "email": user.email, "role": user.role}
