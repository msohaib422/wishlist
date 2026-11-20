# Wishlist — Group-buying automotive marketplace

A full-stack MERN application where buyers pool demand, verified dealerships submit versioned quotations, groups vote on a winner, and each buyer completes an individual purchase. Dealerships are charged a configurable success fee **only** after a sale is verified. Buyers never pay a platform fee.

## Architecture

```
wishlist/
├── api/
│   └── index.js                 # Vercel serverless entry (exports Express app, no listen)
├── backend/
│   └── src/
│       ├── app.js               # Express app factory (CORS, Helmet, rate limits, DB middleware)
│       ├── server.js            # Local / traditional Node entry (listen)
│       ├── config/              # env, MongoDB cache, Cloudinary, email
│       ├── controllers/         # Request handling (thin)
│       ├── middleware/          # auth, zod validation, uploads, errors, rate limits
│       ├── models/              # Mongoose schemas + indexes
│       ├── routes/              # API routers
│       ├── services/            # Business logic (group, offer, vote, purchase, billing, etc.)
│       ├── seed/                # Idempotent demo data
│       └── tests/               # Vitest + Supertest + mongodb-memory-server
├── frontend/
│   └── src/
│       ├── components/          # UI system, layouts, domain components
│       ├── lib/                 # Axios client, schemas, helpers
│       ├── pages/               # public / auth / buyer / group / dealer / admin
│       └── store/               # Zustand auth store
├── vercel.json
└── package.json                 # npm workspaces root
```

**Local** runs Express on port 5000 with Vite proxying `/api`. **Production** serves the built Vite SPA and a single Vercel function at `/api/*`; the MongoDB connection is cached on `global` for warm-function reuse.

## Tech stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router, TanStack Query, Zustand, Axios, React Hook Form, Zod, Lucide, Recharts, Radix UI, Sonner, date-fns helpers
- **Backend:** Node.js, Express, MongoDB Atlas / Mongoose, JWT + httpOnly cookies, bcryptjs, Zod, Cloudinary, Nodemailer, Helmet, express-rate-limit, express-mongo-sanitize
- **Tests:** Vitest, Supertest, mongodb-memory-server
- **Deployment:** Vercel (serverless Express), MongoDB Atlas, Cloudinary

## Local setup

Prerequisites: Node.js ≥ 18.17 (Node 20+ recommended) and either a local MongoDB or a MongoDB Atlas URI.

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

2. Create the environment file:

   ```bash
   cp .env.example .env
   ```

   Set at minimum `MONGODB_URI` and a strong `JWT_SECRET`. Other integrations degrade gracefully when unset (email is skipped; uploads return a clear 503 until Cloudinary is configured).

3. Start both apps:

   ```bash
   npm run dev
   ```

   Frontend: `http://localhost:5173` · API: `http://localhost:5000/api`

4. Seed demo data (optional but recommended):

   ```bash
   npm run seed
   ```

   Demo credentials:

   | Role | Email | Password |
   |------|-------|----------|
   | Buyer | aarav@example.com | Buyer@1234 |
   | Dealer | dealer@example.com | Dealer@1234 |
   | Admin | admin@wishlist.in | Admin@1234 |

   Admin credentials can be overridden with `ADMIN_EMAIL` / `ADMIN_PASSWORD` before seeding.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Run backend + frontend concurrently |
| `npm run build` | Production frontend build → `frontend/dist` |
| `npm start` | Run the Express API locally |
| `npm run seed` | Seed idempotent demo data |
| `npm test` | Run the backend integration test suite |

## MongoDB setup

- **Local:** install MongoDB Community and use `mongodb://127.0.0.1:27017/wishlist`.
- **Atlas:** create a free cluster, add your IP (or `0.0.0.0/0` for Vercel), create a database user, and paste the SRV connection string into `MONGODB_URI`.

Indexes are declared on every schema (compound unique indexes for membership, votes, offers, purchases and billing; status/deadline indexes for lifecycle queries). Mongoose creates them automatically on first connection in development. For production, run `db.collection.createIndex(...)` via a migration or let Mongoose build them on first deploy.

## Cloudinary setup

1. Create a free Cloudinary account.
2. Copy the cloud name, API key and API secret into `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
3. Uploads use memory storage (no local filesystem) and are validated by MIME type and size (`MAX_FILE_SIZE_MB`). Dealer documents use `resource_type: raw`; images use `image`; purchase evidence uses `auto`.

Without credentials the integration structure is present but uploads return `503 File uploads are not configured`.

## Email setup

Set `EMAIL_ENABLED=true` and provide `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`. Notifications are always persisted to MongoDB; email is a best-effort side channel. A unique `EmailLog` key guarantees a notification email is sent at most once even under retries or polling.

## Vercel deployment

1. Import the repository into Vercel (framework preset: **Vite**, root directory: repository root).
2. Set environment variables in the Vercel project (all values from `.env.example` with production values):
   - `MONGODB_URI` (Atlas SRV)
   - `JWT_SECRET` (required — the app fails fast in production without it)
   - `CLIENT_URL` (your Vercel domain)
   - `CLOUDINARY_*`
   - `EMAIL_*`, `CRON_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
3. `vercel.json` configures:
   - build command `npm run build` and output `frontend/dist`
   - `/api/*` rewrite to the serverless Express function `api/index.js`
   - SPA fallback to `index.html`
   - a 10-minute Vercel Cron calling `/api/cron/lifecycle` with `CRON_SECRET`
4. Deploy. `api/index.js` only exports the app — no `app.listen()` in serverless.

Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; the endpoint also accepts `x-cron-secret` for manual/scheduler use. Admins can trigger the same transition check from the dashboard.

## Business rules (enforced on the backend)

- Groups move **forming → locked → voting → deal_selected → completed** (or `expired`/`no_deal`/`cancelled`) only through server-side transitions. Reaching the target locks a group; it does **not** create a deal.
- A group completes **only when every participating member's purchase is verified**, never merely because an offer was selected.
- One membership per user per group; capacity, deadlines and city/state compatibility are enforced on join.
- Verified dealerships only; one live offer per dealer per group, with every change appended as an immutable `OfferRevision`.
- One vote per active member per round; quorum and strict-majority checks, tie handling and a maximum number of rounds.
- Individual purchases with evidence upload and admin verification; verified sales generate idempotent success-fee invoices.

## API overview

| Area | Base path | Highlights |
|------|-----------|------------|
| Auth | `/api/auth` | register, login, logout, me, refresh, password reset, profile |
| Catalog | `/api/catalog` | manufacturers, vehicles, filtering/search/sort/pagination |
| Wishlist | `/api/wishlist` | add, remove, check, list |
| Groups | `/api/groups` | discover, create, join, leave, messages, announcements, cancel |
| Offers | `/api/offers` | eligible groups, submit, revise, withdraw, compare, selected deals |
| Votes | `/api/votes` | cast, progress, my vote, eligible voters |
| Purchases | `/api/purchases` | initiate, evidence, confirm, verify, cancel |
| Notifications | `/api/notifications` | list, unread count, read, read-all |
| Reviews/reports | `/api/reviews` | create, moderate, reports |
| Dealers | `/api/dealers` | public list, profile, documents, verification |
| Admin | `/api/admin` | overview, users, dealers, groups, offers, lifecycle, settings, billing |
| Billing | `/api/billing` | dealer invoices |
| Cron | `/api/cron` | lifecycle transitions |

All responses use `{ success, message?, data?, meta? }`. Errors use the same envelope with `success: false`.

## Tests

`npm test` runs 39 integration tests against an in-memory MongoDB — covering authentication, role restrictions, catalog and wishlist, group lifecycle and membership rules, the dealer quotation engine, voting (quorum, ties, rounds, majority), purchases, billing and notifications. No external credentials are required.

## Documentation

- `IMPLEMENTATION_REPORT.md` — final implementation report (completed modules, test/build results, security notes, known limitations).
- `api/index.js` — serverless entry point.
- `vercel.json` — deployment routing and cron.
