# Krikbuzz Live

Real-time cricket match centre backend (MERN stack, plain JavaScript ES modules in `server/`). The React + Vite (`.jsx`-only) frontend will live separately in `client/`.

## Project Status

### Day 1 — Foundation, Auth & Data Model (Complete)
- Express app factory with `helmet`, configurable `cors` (`CORS_ORIGIN` / `CLIENT_ORIGIN`), JSON parsing, and production-safe error handling.
- Validated environment loader (`server/src/config/env.js`) and MongoDB connection helper (`server/src/config/db.js`).
- Mongoose models with integrity indexes (all 5 verified live in Atlas): `User`, `Match`, `Ball`, `Prediction`, and `ChatMessage`.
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
- Contract routes:
  - `GET /api/matches` → `200 { "matches": [...] }` with live computed `scoreboard` snapshot
  - `GET /api/matches/:id/balls?since=<seq>` → `200 { "balls": [...] }` strictly ascending (`seq > since`)
  - `POST /api/matches/:id/simulate` → admin-only (`401` unauth, `403` fan, `200` admin) supporting `{ action: "step" | "start" | "stop" | "status", intervalMs }`

### Day 3 — Predictions, Moderated Chat & Grounded AI (Complete)
- Predictions & Leaderboard (`server/src/services/scoring.js`, `server/src/routes/predictions.js`): bucket validation (`"0-5"`, `"6-10"`, `"11+"`), over-start locking (`409`), duplicate guard (`409`), idempotent over-completion scoring (`10` exact / `3` adjacent / `0` miss), and ranked `GET /api/matches/:id/leaderboard`.
- Fan Chat (`server/src/middleware/chatRateLimit.js`, `server/src/routes/chat.js`): 4-stage gate — `Auth (401) → Validate 1–280 chars (400) → Sliding-window rate limit 5/10s (429 + Retry-After) → Blocklist + Gemini moderation (422, no DB/WS) → Persist & WS broadcast`.
- Grounded AI (`server/src/services/matchStats.js`, `server/src/services/aiService.js`, `server/src/routes/ask.js`): default model `gemini-3.5-flash-lite` (with strict timeouts & deterministic fallbacks), non-blocking async ball commentary (`type: "commentary"`), and hallucination-proof `POST /api/matches/:id/ask` with exact refusal on unstored/future queries.

### Deferred to Day 4+
- React + Vite (`.jsx`-only) mobile-first frontend in `client/`.
- Live 50-client WS load script against Render/local deployment.
- Optional Redis Pub/Sub adapter plugged into `wsHub.publishBall` (G1) & Redis-backed rate limiter.
- `ARCHITECTURE.md` & deployment hardening.

## Setup & Commands

```bash
# 1. Configure environment variables
cp .env.example .env
# Fill in MONGO_URI, JWT_SECRET (and optionally GEMINI_API_KEY, GEMINI_MODEL=gemini-3.5-flash-lite)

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
| Day 2 | Realtime engine & WS hub | `scoreboard.js`, `wsHub.js`, `simulator.js`, upgraded `matches.js` & `server.js`, and unit/integration tests (`scoreboard`, `wsReplay`, `simulator`) | Verified legal-ball-only overs & run rate, atomic `seq` allocation, replay-before-live dedup across 50 concurrent sockets, and live Atlas REST↔WS parity across 234 balls |
| Day 3 | Predictions, chat & grounded AI | `scoring.js`, `matchStats.js`, `aiService.js`, `chatRateLimit.js`, `predictions.js`, `chat.js`, `ask.js`, extended `wsHub.js` & `simulator.js`, and 3 new test suites | Tested live with Gemini API key & Atlas; caught deprecated `gemini-2.0-flash-lite` (`404`) and upgraded default to `gemini-3.5-flash-lite` + tuned timeouts; verified `422` subtle abuse block, `429` rate limit, async commentary, and exact AI refusals |
