# Tasty Kitchens

A food delivery app: browse kitchens, order, pay, and watch the rider come to you live.

![Tasty Kitchens home page](docs/home.png)

## What it does

- **Kitchens and menus** with search by dish, cuisine or area, and veg filters
- **Cart and checkout** with cash on delivery or Stripe
- **Live tracking** over WebSockets, from the kitchen accepting to the rider at your door
- **Kitchen board** where staff move orders along and mark dishes sold out (press **Demo kitchen** on the sign-in page)
- **Cancelling** until cooking starts, with automatic card refunds

## Built with

- **Frontend:** React 19, Redux Toolkit, Vite, Socket.IO.
- **Backend:** Python, FastAPI, Pydantic, python-socketio, PostgreSQL with SQLAlchemy 2 and Alembic migrations. Stripe Checkout. JWT sessions.
- **Tests:** pytest and Vitest.

## How the interesting parts work

**The database** (`server/app/models.py`) guards the rules too. It refuses a second order for the same checkout and a bill whose parts do not add up to its total. Order items copy the dish name and price, so changing the menu never rewrites an old bill. Table changes are Alembic migrations that run when the server starts.

**Prices** are whole paise and always recalculated from the menu in the database. Whatever total a browser sends is ignored.

**One click, one order.** Each checkout carries an id made in the browser, unique per user in the database. A double click or a retry on bad Wi-Fi returns the first order instead of making a second.

**Order steps** change with a single conditional update ("move to cooking *if* it is still accepted"). Two staff tapping at once, or a cancel racing the kitchen, can only have one winner.

**Payments** (`server/app/orders.py`). Stripe's webhook is checked against its signature and may safely arrive twice. If money lands after an order was cancelled, it is refunded. If a refund fails because Stripe is down, it is retried with the same key, so nobody is refunded twice.

**Live updates** go only to the customer who placed the order, and to kitchen staff.

## Run it

You need [Node 22+](https://nodejs.org) and [Python 3.11+](https://www.python.org/downloads/). The demo sets up its own Python environment and temporary database.

On Windows, double-click `start-windows.bat`. Or, on any system:

```bash
npm install
npm run demo
```

Open http://localhost:4100 and press **Demo customer**. The first run takes a few minutes: it installs the Python packages. Data is gone when you stop it.

FastAPI's interactive API page is at http://localhost:4100/api/docs.

To keep data, use Docker (`docker compose up --build`), or your own PostgreSQL (create an empty database called `tasty_kitchens` first):

```bash
cp .env.example .env     # set DATABASE_URL
npm run seed
npm run dev              # http://localhost:5174, reloads as you edit
```

## Taking card payments (optional)

Without a key, the demo shows a clearly marked pretend payment page. For Stripe, put a test key in `.env` as `STRIPE_SECRET_KEY`, then forward webhooks:

```bash
stripe listen --forward-to localhost:4100/api/payments/webhook
```

Copy the `whsec_...` value it prints into `STRIPE_WEBHOOK_SECRET`. Card `4242 4242 4242 4242` pays in test mode.

## Tests

```bash
npm test
```

The API tests run against a real PostgreSQL started just for them. GitHub Actions runs them on Windows and Linux on every push.

After changing `server/app/models.py`, write a migration with `npm run migration -- "what changed"` (needs `DATABASE_URL`).

## Put it online

The `Dockerfile` builds one container that serves both the API and the site, so it runs on Render, Railway, Fly.io, Azure App Service or AWS. Set these there:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | A PostgreSQL address, from Neon, Supabase, Amazon RDS or your host |
| `JWT_SECRET` | `python -c "import secrets; print(secrets.token_hex(32))"`. The server will not start without it |
| `TRUST_PROXY` | `1` behind the host's load balancer |
| `APP_URL` | The site's public address, for Stripe's return links |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional. Without them, only cash on delivery is offered |

Leave `DEMO_MODE` unset: it creates accounts with public passwords. Run `python -m app.seed` in the container once to add the catalogue.

To give someone the kitchen board, run `UPDATE users SET role = 'kitchen' WHERE email = '...'`.

## Good to know

The restaurants are invented and the food is drawn in code. In demo mode a small simulator (`server/app/simulator.py`) plays the kitchen and the rider, and the tracking map is an illustration. A real rider app would send its GPS position to the same update path.

![Tasty Kitchens tracking page](docs/tracking.png)
