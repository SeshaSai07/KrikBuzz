# Krikbuzz Live

Real-time cricket match centre backend (MERN stack, plain JavaScript ES modules in `server/`). The React + Vite (`.jsx`-only) frontend will live separately in `client/`.

## Project Status

### Day 1 — Foundation, Auth & Data Model (Complete)
- Express app factory with `helmet`, configurable `cors` (`CORS_ORIGIN` / `CLIENT_ORIGIN`), JSON parsing, and production-safe error handling.
- Validated environment loader (`server/src/config/env.js`) and MongoDB connection helper (`server/src/config/db.js`).
- Mongoose models with integrity indexes: `User`, `Match`, `Ball`, `Prediction`, and `ChatMessage`.
- Bearer JWT auth middleware (`requireAuth`, HS256 pinned) and role guard (`requireRole`).
- Idempotent seed script (`server/src/scripts/seed.js`) syncing all 5 model indexes and ensuring the `demo` match plus one `admin` and one `fan` account exist.
- Contract routes:
  - `GET /api/health` → `200 { "status": "ok" }`
  - `POST /api/auth/signup` → `201 { "token": "...", "user": { id, name, email, role } }` (role always forced to `"fan"`)
  - `POST /api/auth/login` → `200 { "token": "...", "user": { id, name, email, role } }`

### Day 2 — Scoreboard Engine, Simulator & WebSocket Replay Hub (Complete)
- Pure deterministic scoreboard engine (`server/src/services/scoreboard.js`): legal-ball-only overs (`6` legal balls = `"1.0"`), wides/no-balls, wickets capped at `10`, zero-safe `runRate`, and `demo` match cycle reset helper.
- Always-live `demo` ball simulator (`server/src/services/simulator.js`): atomic `Match.lastSeq` `$inc`, restart-safe state derivation from persisted `Ball` docs, duplicate-key broadcast suppression, configurable `SIMULATOR_INTERVAL_MS` (default `2500ms`), and `step`/`start`/`stop`/`getStatus` controls.
- Native `ws` WebSocket replay hub (`server/src/services/wsHub.js`) at `/ws?matchId=<id>&since=<seq>`: replay-before-live buffer (`replaying` → DB replay → deduplicated `pending` flush → `live`), `30s` heartbeat, cleanup on disconnect/error, `1011` close on replay DB failure, and `publishBall` G1 scaling hook.
- Contract routes upgraded:
  - `GET /api/matches` → `200 { "matches": [...] }` with live computed `scoreboard` snapshot
  - `GET /api/matches/:id/balls?since=<seq>` → `200 { "balls": [...] }` strictly ascending (`seq > since`)
  - `POST /api/matches/:id/simulate` → admin-only (`401` unauth, `403` fan, `200` admin) supporting `{ action: "step" | "start" | "stop" | "status", intervalMs }`

### Deferred to Day 3+
- Predictions API, atomic scoring & leaderboard endpoint.
- Rate-limited chat (`5 msg / 10s → 429`) + Gemini AI moderation (`422`).
- Asynchronous Gemini ball commentary with template fallback.
- Grounded "Ask the Match" (`POST /api/matches/:id/ask`).
- Redis Pub/Sub adapter plugged into `wsHub.publishBall` (G1) and React + Vite (`.jsx`-only) frontend in `client/`.

## Setup & Commands

```bash
# 1. Configure environment variables
cp .env.example .env
# Fill in MONGO_URI and JWT_SECRET (optional: SIMULATOR_INTERVAL_MS=2500, DEMO_MATCH_AUTOSTART=true)

# 2. Install backend dependencies
cd server
npm install

# 3. Seed demo match, admin/fan accounts, and sync all MongoDB indexes (idempotent)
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
| Day 1 | Backend foundation | Monorepo config (`.gitignore`, `.env.example`), `server/` scaffold, Mongoose models & indexes, JWT/role middleware, Day 1 REST routes, idempotent seed script, and `node:test` suite | Fixed frozen `$setOnInsert` mutation in `seed.js`; verified MongoDB Atlas connect & synced all 5 model indexes |
| Day 2 | Realtime engine & WS hub | `scoreboard.js`, `wsHub.js`, `simulator.js`, upgraded `matches.js` & `server.js`, and unit/integration tests (`scoreboard`, `wsReplay`, `simulator`) | Verified legal-ball-only overs & run rate, atomic `seq` allocation, replay-before-live dedup across 50 concurrent sockets, and `401`/`403`/`200` guards |
