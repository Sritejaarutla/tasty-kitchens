from datetime import UTC, datetime


def new_user(name: str, email: str, **extra) -> dict:
    # "kitchen" accounts run the order board. Set it in the database, never by sign-up.
    return {"name": name, "email": email, "tokenVersion": 0, "role": "customer", "createdAt": datetime.now(UTC), **extra}


def public_user(user: dict) -> dict:
    return {"id": str(user["_id"]), "name": user["name"], "email": user["email"], "role": user["role"]}
