# Krikbuzz Live

Real-time cricket match centre backend (MERN stack, plain JavaScript ES modules in `server/`). The React + Vite (`.jsx`-only) frontend will live separately in `client/`.

## Day 1 Status

Implemented:
- Express app factory with `helmet`, configurable `cors` (`CORS_ORIGIN` / `CLIENT_ORIGIN`), JSON parsing, and production-safe error handling.
- Validated environment loader (`server/src/config/env.js`) and MongoDB connection helper (`server/src/config/db.js`).
- Mongoose models with integrity indexes: `User`, `Match`, `Ball`, `Prediction`, and `ChatMessage`.
- Bearer JWT auth middleware (`requireAuth`) and role guard (`requireRole`).
- Idempotent seed script (`server/src/scripts/seed.js`) for the `demo` match plus one `admin` and one `fan` account.
- Contract routes:
  - `GET /api/health` → `200 { "status": "ok" }`
  - `POST /api/auth/signup` → `201 { "token": "...", "user": { id, name, email, role } }` (role always forced to `"fan"`)
  - `POST /api/auth/login` → `200 { "token": "...", "user": { id, name, email, role } }`
  - `GET /api/matches` → `200 { "matches": [...] }`
  - `GET /api/matches/:id/balls?since=<seq>` → `200 { "balls": [...] }`
  - `POST /api/matches/:id/simulate` → admin-only Day 1 stub (`401` unauth, `403` fan, `200` admin)
- Automated test suite via `node:test`.

Deferred to Day 2+:
- Ball simulator loop and atomic `lastSeq` delivery writer.
- Native WebSocket hub (`ws`) at `/ws?matchId=<id>&since=<seq>` with replay-then-live fan-out and optional Redis Pub/Sub adapter.
- Predictions scoring, leaderboard endpoint, rate-limited chat + AI moderation, and grounded "Ask the Match" endpoint.
- React + Vite (`.jsx`-only) frontend in `client/`.

## Setup & Commands

```bash
# 1. Configure environment variables
cp .env.example .env
# Fill in MONGO_URI and JWT_SECRET (and optionally ADMIN_SEED_* / FAN_SEED_*)

# 2. Install backend dependencies
cd server
npm install

# 3. Seed demo match, admin, and fan accounts (idempotent)
npm run seed

# 4. Run development server (watch mode) or production server
npm run dev
npm start

# 5. Run automated tests
npm test
```

## Seed Accounts

Configure credentials via environment variables before running `npm run seed`:
- Admin: `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `ADMIN_SEED_NAME`
- Fan: `FAN_SEED_EMAIL`, `FAN_SEED_PASSWORD`, `FAN_SEED_NAME`

For local development only (`NODE_ENV !== "production"`), if those variables are unset, `seed.js` falls back to:
- Admin: `admin@krikbuzz.local` / `Admin@12345`
- Fan: `fan@krikbuzz.local` / `Fan@12345`

In production (`NODE_ENV === "production"`), `seed.js` refuses to use fallback credentials and requires `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD` to be explicitly set.

## AI Usage Log

| Date | Area | Generated with Antigravity | Manual Review / Verification |
| --- | --- | --- | --- |
| Day 1 | Backend foundation | Monorepo config (`.gitignore`, `.env.example`), `server/` scaffold, Mongoose models & indexes, JWT/role middleware, Day 1 REST routes, idempotent seed script, and `node:test` suite | Review `.env` secrets hygiene, verify MongoDB Atlas URI & indexes after first connect, run `npm test` and `npm run seed` against target DB |
