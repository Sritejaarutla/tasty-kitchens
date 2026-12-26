"""The tables. Money is always whole paise, so totals are exact."""
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base, Created, Id, belongs_to

STEPS = ["placed", "accepted", "preparing", "on_the_way", "delivered"]


def one_of(column: str, *values: str, name: str) -> CheckConstraint:
    return CheckConstraint(f"{column} IN ({', '.join(repr(v) for v in values)})", name=name)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (one_of("role", "customer", "kitchen", name="role"),)
    id: Mapped[Id]
    name: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str | None]
    token_version: Mapped[int] = mapped_column(default=0)  # raising it signs out every device
    # "kitchen" accounts run the order board. Set it in the database, never by sign-up.
    role: Mapped[str] = mapped_column(default="customer")
    created_at: Mapped[Created]


class Restaurant(Base):
    __tablename__ = "restaurants"
    __table_args__ = (Index("ix_restaurants_cuisines", "cuisines", postgresql_using="gin"),)
    id: Mapped[Id]
    slug: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    area: Mapped[str]
    cuisines: Mapped[list[str]]
    tagline: Mapped[str]
    color: Mapped[str]
    minutes: Mapped[int]
    cost_for_two: Mapped[int]
    delivery_fee: Mapped[int]
    # Kept up to date with every rating, so lists never have to add up all orders.
    rating_sum: Mapped[int] = mapped_column(default=0)
    rating_count: Mapped[int] = mapped_column(default=0)
    menu: Mapped[list["Dish"]] = relationship(order_by="Dish.position", lazy="selectin")


class Dish(Base):
    __tablename__ = "dishes"
    __table_args__ = (UniqueConstraint("restaurant_id", "name"), CheckConstraint("price > 0", name="price"))
    id: Mapped[Id]
    restaurant_id: Mapped[UUID] = belongs_to("restaurants")
    position: Mapped[int]  # place on the menu
    section: Mapped[str]
    name: Mapped[str]
    description: Mapped[str]
    price: Mapped[int]
    veg: Mapped[bool]
    art: Mapped[str]
    available: Mapped[bool] = mapped_column(default=True)


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        # One checkout can only ever become one order. See checkout.py.
        UniqueConstraint("user_id", "request_id"),
        one_of("status", "awaiting_payment", *STEPS, "cancelled", name="status"),
        one_of("payment_method", "cash", "card", name="payment_method"),
        one_of("payment_status", "pending", "paid", "refunding", "refunded", name="payment_status"),
        CheckConstraint("total = subtotal + delivery_fee + tax", name="total"),
        CheckConstraint("rating BETWEEN 1 AND 5", name="rating"),
        Index("ix_orders_user_id_created_at", "user_id", "created_at"),
    )
    id: Mapped[Id]
    request_id: Mapped[str]
    user_id: Mapped[UUID] = belongs_to("users")
    # A restaurant with orders cannot be deleted by accident.
    restaurant_id: Mapped[UUID] = mapped_column(ForeignKey("restaurants.id"))
    status: Mapped[str] = mapped_column(index=True)
    subtotal: Mapped[int]
    delivery_fee: Mapped[int]
    tax: Mapped[int]
    total: Mapped[int]
    contact_name: Mapped[str]
    phone: Mapped[str]
    address_line: Mapped[str]
    address_area: Mapped[str]
    note: Mapped[str]
    payment_method: Mapped[str]
    payment_status: Mapped[str] = mapped_column(default="pending")
    stripe_session_id: Mapped[str | None]
    stripe_intent_id: Mapped[str | None]
    rider: Mapped[float | None]  # share of the route covered, 0 to 1
    rating: Mapped[int | None]
    created_at: Mapped[Created]

    restaurant: Mapped[Restaurant] = relationship(lazy="joined")
    items: Mapped[list["OrderItem"]] = relationship(order_by="OrderItem.position", lazy="selectin")
    events: Mapped[list["OrderEvent"]] = relationship(order_by="OrderEvent.id", lazy="selectin")


class OrderItem(Base):
    """What was bought. The name and price are copied, so a later menu change never rewrites an old bill."""

    __tablename__ = "order_items"
    __table_args__ = (CheckConstraint("qty BETWEEN 1 AND 20", name="qty"),)
    order_id: Mapped[UUID] = belongs_to("orders", primary_key=True)
    position: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    dish_id: Mapped[UUID | None] = mapped_column(ForeignKey("dishes.id", ondelete="SET NULL"))
    name: Mapped[str]
    price: Mapped[int]
    qty: Mapped[int]
    veg: Mapped[bool]


class OrderEvent(Base):
    """Every step an order has been through, and when."""

    __tablename__ = "order_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[UUID] = belongs_to("orders", index=True)
    status: Mapped[str]
    created_at: Mapped[Created]
