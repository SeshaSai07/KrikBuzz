# Krikbuzz Live

Real-time cricket match centre (MERN stack, plain JavaScript ES modules in `server/`, React + Vite `.jsx`-only frontend in `client/`).

## Live Deployments

| Tier | URL | Platform & Status |
| --- | --- | --- |
| **Frontend (Client)** | https://krik-buzz-sigma.vercel.app/ | Vercel (`.jsx`-only React + Vite + PWA) — **Live (`HTTP 200`)** |
| **Backend (API & WS)** | https://krikbuzz-ynxv.onrender.com | Render (Express + native `ws` + MongoDB Atlas) — **Live (`GET /api/health → 200`)** |
| **WebSocket Endpoint** | `wss://krikbuzz-ynxv.onrender.com/ws?matchId=demo&since=0` | Ordered replay-before-live fan-out |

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

### Day 4 — React Frontend (`.jsx`-Only), Broadcast UI, Load Testing & QA Audit (Complete — Local/Sandbox Verified)
- Strict JavaScript + `.jsx`-only frontend (`client/`, `28` `.jsx` and `2` `.js` files, zero TypeScript / `tsconfig*.json`), configured via `VITE_API_BASE_URL` and `VITE_WS_BASE_URL` (`client/.env.example`) with safe same-origin fallback when served from Express on `PORT=3000`.
- Auth & session layer (`useAuth.jsx`, `LoginPage.jsx`, `AuthModal.jsx`): Bearer JWT storage, signup/login validation, guest live viewing, and role-aware state (`fan` / `admin`).
- Reconnect-safe live socket hook (`useMatchSocket.jsx`) lifted into `App.jsx`: persists `lastSeq` per match in state + `localStorage`, opens `/ws?matchId=<id>&since=<lastSeq>`, reconciles via `GET /api/matches/:id/balls?since=<lastSeq>`, deduplicates strictly by `seq`, handles `ball`, `commentary`, `chat`, `leaderboard`, and `live_update` events, and exposes `connecting` / `live` / `reconnecting` / `offline` with exponential backoff (`1s → 10s`).
- Dual-viewport responsive broadcast UI (`390px` mobile sticky scoreboard + fixed bottom tabs + fit-to-screen scorecard without horizontal scroll; `1280px+` multi-column desk): `Scoreboard`, `BallFeed`, `PredictionsPanel`, `Leaderboard`, `ChatPanel` (`429` cooldown timer + `422` moderation banner), `AskMatch`, plus multi-page views (`MatchesPage`, `ScorecardPage`, `RankingsPage`, `StoriesPage`), 5 locally bundled match photos (`LiveMomentsGallery` with lightbox), `LiveActivityFeed`, and compositor-only animations (`prefers-reduced-motion` safe). Removed `AdminControls.jsx` UI panel at user request while keeping `POST /api/matches/:id/simulate` admin-protected (`401`/`403`) on the backend.
- Upgraded `aiService.js` to `@google/genai` Interactions API (`ai.interactions.create`, `store: false`, default `gemini-helium`), added `GET/POST /api/matches/:id/live-updates` (`503 GEMINI_KEY_MISSING` when unset, `3.5s` manual cooldown / `12s` auto-throttle) + `GeminiLivePulse.jsx`, and added `server/src/services/inMemoryStore.js` non-production fallback when `MONGO_URI` is unset.
- Accessibility & QA hardening: `aria-live="polite"` score updates, `focus-visible` outlines, keyboard tab navigation (`17` markers verified), 50-client WS load & reconnect replay script (`server/scripts/loadTestWs.js`), live E2E verification, and `ARCHITECTURE.md` documentation.
- Verified Day 4 test results:
  - `npm test`: `41/41` pass (`0` fail, `0` skipped, `6.67s`)
  - `npm run test:load`: `50/50` received (`min=8.33ms`, `avg=10.17ms`, `p95=11.13ms`, `max=11.22ms`, `spread=2.89ms`, `dropped=0`, `duplicates=0`), reconnect replay `[2, 3] ordered=true duplicates=0`
  - Live server E2E (`http://127.0.0.1:3000` & `ws://127.0.0.1:3000`): health, signup role lock (`fan`), duplicate `409`, login valid/invalid, legal-ball overs, auto-simulator progression, WS replay ordering, 50-client live fan-out (`spread=8.57ms`), predictions (`401`/`400`/`409`/`201`/`200`), chat (`401`/`400`/`422` blocklist & spam with `0` WS leaks/`201` WS broadcast/`429` with `Retry-After=10s`), Ask AI grounding & exact refusal, `live-updates` `503 GEMINI_KEY_MISSING`, CORS allow/deny, `404` JSON, and 6 SPA routes (`200` HTML)
  - `compile_applet` & `lint_applet`: passed (`0` TS files, `0` hardcoded secrets, `5` bundled JPGs)

### Day 5 — Innings Summary UI (G2), Offline Scorecard PWA, Voice Q&A, Wicket Alerts & Connection Audit (Complete — Frontend Verified)
- Strict JavaScript + `.jsx`-only frontend preserved (`client/`, `31` `.jsx` and `2` `.js` files, `0` TypeScript / `tsconfig*.json` files). No backend Redis/G1 code added inside `client/`.
- **G2 Innings Summary UI (`SummaryCard.jsx` + `api.getMatchSummary` + `useMatchSocket.jsx`):** Consumes `GET /api/matches/:id/summary` and WS `{ type: "summary", innings, summary, highlights }`, displays a **Grounded data** badge, innings switcher (when multiple innings summaries exist), crisp 1–2 sentence recap + up to **3** bulleted highlights, and a clean in-progress empty state (`"Innings summary appears when the innings ends"`). Handles backend `404` gracefully without noisy errors until the G2 server route is deployed.
- **Bonus — Offline Scorecard PWA:** Added `client/public/manifest.webmanifest` (`id: "/"`, `short_name: "Krikbuzz"`, `display: "standalone"`, `#065f46` theme, separate `any` and `maskable` icons), crisp local SVG/PNG assets (`icon.svg`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`), `client/public/sw.js` (caches app shell and static assets while bypassing `/api/*` and `/ws`), safe `try/catch` SW registration in `src/main.jsx`, `PWAInstallButton.jsx` in `AppHeader.jsx` (`beforeinstallprompt` + iOS Safari Share guide, hidden in `standalone` mode), and updated `index.html` PWA meta tags.
- **Offline Cached Scorecard Snapshot (`useMatchSocket.jsx` + `MatchCentre.jsx`):** Persists `{ scoreboard, balls (last 30), summaries, matchId, lastSeq, updatedAt }` in `localStorage` (`krikbuzz_snapshot_<matchId>`), restores immediately when offline or REST sync fails, and renders the **`OFFLINE — Showing saved scorecard`** banner with cached timestamp and **Retry** until live WS resumes.
- **Bonus — Voice "Ask the Match" (`AskMatch.jsx`):** Added Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) microphone input with `aria-live="polite"` listening status, live transcript capture, auto-submit to `POST /api/matches/:id/ask`, and graceful disabled fallback with tooltip when unsupported.
- **Polish — Replay-Safe Wicket Alerts (`useWicketAlerts.jsx` + `MatchCentre.jsx`):** Toggleable live wicket alert control (`localStorage`-persisted) firing non-blocking in-app toasts (and optional browser `Notification` when hidden/permitted). Tracks seen `seq` values and skips `isReplay` / bootstrap deliveries so alerts never duplicate on reconnect.
- **End-to-End Connection Audit:** Hardened `getWsBaseUrl()` in `client/src/services/api.js` to normalize `http→ws` / `https→wss` even if passed directly in `VITE_WS_BASE_URL` and block insecure `ws://` downgrades on non-localhost HTTPS origins; verified Bearer JWT headers, `lastSeq`/`seenSeqs` dedup, timer/socket cleanup on unmount, and `422`/`429` chat error surfaces.
- Verified Day 5 results:
  - `compile_applet` & `lint_applet`: passed (`0` TS files, `31` `.jsx`, `2` `.js`)
  - `npm test`: `41/41` pass (`0` fail, `0` skipped, `5.84s`)
  - Live HTTP check (`127.0.0.1:3000`): `/` (`200`), `/manifest.webmanifest` (`200`, `application/manifest+json`), `/sw.js` (`200`, `application/javascript`), all `5` PWA icons (`200`), `/api/health` (`200`), `/api/matches/demo/summary` (`404` — cleanly absorbed by `SummaryCard` empty state)

### Day 5 (Backend G1 & G2) — Redis Pub/Sub Fan-Out & Grounded AI Innings Summary (Complete — Local/Multi-Node Verified)
- **G1 — 2-Instance WebSocket Fan-Out via Redis Pub/Sub (`server/src/config/redis.js`, `server/src/services/wsHub.js`):**
  - Optional `REDIS_URL` (`ioredis`) pub/sub adapter publishing committed real-time events (`ball`, `chat`, `commentary`, `leaderboard`, `live_update`, `summary`) to match-scoped channel `krikbuzz:ws:<matchId>`.
  - Assigns each process a unique `instanceId` (`INSTANCE_ID || crypto.randomUUID()`), includes `originInstanceId` in the envelope to prevent duplicate local re-emission, preserves local `seq > since` replay on connect, and cleanly unsubscribes/closes clients on `SIGTERM` shutdown.
  - When `REDIS_URL` is absent or unreachable, logs a warning and falls back seamlessly to the local in-memory hub with zero crashes.
  - **Production caveat (Render Free):** Render Free runs a single Web Service instance without free managed Redis, so production on Render Free operates in single-instance fallback mode (`REDIS_URL` unset). Multi-instance fan-out activates automatically when deployed on ≥2 instances with a shared `REDIS_URL`.
- **G2 — Grounded AI Innings Summary + 3 Highlights (`server/src/models/InningsSummary.js`, `server/src/services/summaryService.js`, `server/src/services/aiService.js`):**
  - Mongoose `InningsSummary` model with compound unique index `{ matchId: 1, innings: 1 }` and schema validation enforcing **exactly 3 highlights** (also mirrored in `inMemoryStore.js` and synced by `seed.js`).
  - Non-blocking trigger on innings end in `simulator.js` (`wickets >= 10` or `legalBalls >= oversLimit * 6`), coalescing concurrent callers onto a single `inFlightPromises` `Map` so each innings is persisted and broadcast (`{ type: "summary", matchId, innings, summary, highlights, scoreSnapshot, source, createdAt }`) once without delaying live `< 1s` ball fan-out.
  - Computes deterministic aggregates from stored `Ball` records first (`runs`, `wickets`, `overs`, `runRate`, `boundaries`, `extras`, `topScorer`, `topBowler`) and calls Gemini (`GEMINI_API_KEY`, timeout + JSON normalization to 3 highlights) with guaranteed deterministic fallback on missing key, `429`, timeout, or parse failure.
  - Contract routes:
    - `GET /api/matches/:id/summary` → `200 { "summaries": [...] }` (`[]` before innings ends; `404` only if match missing)
    - `POST /api/matches/:id/simulate` (admin-only `401`/`403`) adds `{ "action": "complete_innings" }` to complete the current innings and return the persisted summary.
- Verified G1 & G2 test results:
  - `npm test`: `47/47` pass (`0` fail, `0` skipped, `6.83s`) — includes `4` new G2 tests (`summary.test.js`) and `2` new G1 tests (`redisFanout.test.js`)
  - `node server/scripts/verifyRedisFanout.js`: `[G1] PASS (self-contained-resp2) | Instance B (:5002) -> Instance A (:5001) | seq=101 | latency=12.50ms | A=1 B=1 (0 duplicates)`
  - `npm run test:load`: `50/50` received (`min=9.48ms`, `avg=10.81ms`, `p95=11.5ms`, `max=11.55ms`, `spread=2.07ms`, `dropped=0`, `duplicates=0`), reconnect replay `[2, 3] ordered=true duplicates=0`

### Day 6 — Production Deployment, Security Hardening, Persistence & Final Verification (Complete)
- **Live Vercel + Render Deployment:**
  - Deployed `.jsx`-only frontend to Vercel (`https://krik-buzz-sigma.vercel.app/`) and Express + native `ws` backend to Render (`https://krikbuzz-ynxv.onrender.com`) connected to MongoDB Atlas.
  - Resolved standalone Render `server/` deployment dependency gaps by adding `ioredis` (`^6.2.0`) and `@google/genai` (`^3.12.0`) to `server/package.json` and updating `engines.node` to `>=22.0.0`.
- **Security & Dependency Audit (`0` vulnerabilities):**
  - Cleared all 3 `npm audit` vulnerabilities in `server/package.json` (**2 critical** in `mongoose` / transitive `mongodb` driver and **1 high** in `zod`) by upgrading to `mongoose ^9.13.6` and `zod ^4.6.7`, and updated `findOneAndUpdate` in `simulator.js` to `{ returnDocument: 'after' }` for Mongoose 9 compatibility.
  - Verified **`found 0 vulnerabilities`** in both `server/` and `client/`.
- **CORS, Preview PWA & Ask Persistence Fixes:**
  - Updated `server/src/config/env.js` to merge both `CORS_ORIGIN` and `CLIENT_ORIGIN` (fixing empty-string `??` masking), lowercase/trim trailing slashes, and include `https://krik-buzz-sigma.vercel.app` in default allowed origins.
  - Updated `server/src/app.js` to set Helmet `crossOriginResourcePolicy: { policy: 'cross-origin' }` for clean cross-origin API reads from Vercel.
  - Added `crossorigin="use-credentials"` to `<link rel="manifest" href="/manifest.webmanifest" />` in `client/index.html` to support SSO-protected Vercel preview URLs.
  - Removed the `"How many boundaries so far?"` quick-prompt button from `client/src/components/AskMatch.jsx`.
  - Added `AskQuery` Mongoose model (`server/src/models/AskQuery.js`, collection `askqueries`) and wired non-blocking persistence (with optional logged-in `userId` and disconnected `readyState !== 1` test guard) into `POST /api/matches/:id/ask`, `app.js`, `server.js`, `inMemoryStore.js`, and `seed.js`.
  - Hardened MongoDB Atlas connection reliability (`serverSelectionTimeoutMS: 10000`, `maxRetries: 3` in production, `MONGODB_URI` alias, active DB name startup log, and explicit `CRITICAL` in-memory fallback warning in production).
- **Verified Live Production & Regression Results:**
  - `https://krik-buzz-sigma.vercel.app/` → `HTTP 200`; `/manifest.webmanifest` → `HTTP 200`
  - `https://krikbuzz-ynxv.onrender.com/api/health` → `HTTP 200 {"status":"ok"}`
  - `GET /api/matches/demo/leaderboard` with `Origin: https://krik-buzz-sigma.vercel.app` → `HTTP 200`, `access-control-allow-origin: https://krik-buzz-sigma.vercel.app`, `cross-origin-resource-policy: cross-origin`
  - `GET /api/matches/demo/summary` → `HTTP 200` with live persisted innings 1 & 2 summaries (`3` grounded highlights each)
  - `GET /api/matches` → live Atlas-backed progression (`lastSeq: 3042`, `20/1` in `2.5` overs)
  - `npm test` → **`47/47` pass** (`0` fail, `0` skipped); `compile_applet` & `lint_applet` pass; `0` TypeScript files; `0` leaked credentials in repo.

## Conclusion

**Krikbuzz Live** is complete, deployed, and verified end-to-end across Days 1–6:
- **Core Stack & Constraints:** Plain JavaScript ES modules on the backend (`server/`) and strict `.jsx`-only React + Vite on the frontend (`client/`), zero TypeScript, zero hardcoded secrets, and **`0` npm audit vulnerabilities**.
- **Delivered Capabilities:** JWT auth & RBAC (`fan`/`admin`), legal-ball-only scoreboard engine, continuous `demo` simulator, ordered `/ws` replay-before-live hub, over predictions & ranked leaderboard, rate-limited & moderated fan chat (`429`/`422`), grounded Ask the Match Q&A with MongoDB persistence & voice input, G1 Redis Pub/Sub multi-instance adapter (with graceful single-instance Render Free fallback), G2 grounded AI innings summaries with exactly 3 highlights, Offline Scorecard PWA, and replay-safe wicket alerts.
- **Known Scope Notes / Production Caveats:** Render Free runs a single Web Service instance without free managed Redis (so G1 runs in local fallback mode on Render Free until scaled to 2+ instances with `REDIS_URL`), the chat rate limiter is in-memory per process, and `GEMINI_API_KEY`-backed features gracefully fall back to deterministic templates whenever the API key is unset or rate-limited.
- **Security Reminder:** Rotate any credentials ever shared outside deployment dashboards and keep `MONGO_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, and `REDIS_URL` strictly in Render/host environment variables.

## Setup & Commands

```bash
# 1. Configure environment variables
cp .env.example .env
# Fill in MONGO_URI, JWT_SECRET (and optionally GEMINI_API_KEY, GEMINI_MODEL=gemini-helium, REDIS_URL, INSTANCE_ID)
# Optional for split local dev (server on 5000 + Vite on 5173):
cp client/.env.example client/.env

# 2. Install workspace dependencies
npm install

# 3. Seed demo match, admin/fan accounts, and sync all MongoDB indexes (idempotent, when MONGO_URI is set)
npm run seed

# 4. Build client and start full-stack server on PORT=3000
npm run build
npm start

# 5. Run automated tests, 50-client WebSocket load test & G1 2-instance Redis fan-out check
npm test
npm run test:load
node server/scripts/verifyRedisFanout.js
# Or against an external Redis broker:
# REDIS_URL=redis://127.0.0.1:6379 node server/scripts/verifyRedisFanout.js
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
| Day 4 | React `.jsx` frontend, live Gemini updates & QA audit | Built with Google AI Studio & Antigravity: `.jsx`-only `client/` broadcast UI (`useAuth`, `useMatchSocket`, `Scoreboard`, `BallFeed`, `PredictionsPanel`, `Leaderboard`, `ChatPanel`, `AskMatch`, `Matches`/`Scorecard`/`Rankings`/`Stories` pages, bundled match photos, animations), `inMemoryStore.js` fallback, `@google/genai` Interactions API `live-updates` route + `GeminiLivePulse.jsx`, `liveUpdates.test.js`, `loadTestWs.js`, and `ARCHITECTURE.md` | Ran `npm test` (`41/41` pass), `npm run test:load` (`50/50`, `max=11.22ms`, replay `[2, 3]` ordered), live E2E against `127.0.0.1:3000` (50-client live spread `8.57ms`, `401`/`400`/`403`/`409`/`422`/`429`/`503` gates, CORS, SPA routes), `compile_applet` & `lint_applet`; removed `AdminControls.jsx` UI & mobile scorecard horizontal scroll; verified `0` TS files & `0` secrets; flagged offline subtle-insult moderation limitation when `GEMINI_API_KEY` is unset |
| Day 5 | G2 innings summary UI, Offline PWA, Voice Ask AI & wicket alerts | Built with Google AI Studio: `SummaryCard.jsx`, `PWAInstallButton.jsx`, `useWicketAlerts.jsx`, `manifest.webmanifest`, `sw.js`, generated SVG/PNG PWA icons (`180`/`192`/`512` + maskable), updated `index.html`, `main.jsx`, `api.js` (`getMatchSummary` + `wss://` upgrade hardening), `useMatchSocket.jsx` (`summary` REST/WS + `localStorage` offline snapshot cache), `AskMatch.jsx` (Web Speech API mic + fallback), `AppHeader.jsx`, and `MatchCentre.jsx` | Verified `compile_applet`, `lint_applet`, `npm test` (`41/41` pass), `0` TS files (`31` `.jsx`, `2` `.js`), live HTTP `200` on `/manifest.webmanifest` (`application/manifest+json`), `/sw.js` (`application/javascript`), all 5 PWA icons, and `/api/health`; verified `/api/matches/demo/summary` degraded cleanly before G2 backend landed |
| Day 5 (G1 & G2) | Backend Redis Pub/Sub fan-out (G1) & grounded innings summary (G2) | `server/src/config/redis.js`, `server/src/models/InningsSummary.js`, `server/src/services/summaryService.js`, updated `wsHub.js`, `aiService.js`, `simulator.js`, `routes/matches.js`, `app.js`, `server.js`, `inMemoryStore.js`, `env.js`, `seed.js`, `summary.test.js`, `redisFanout.test.js`, `miniRedisServer.js`, and `verifyRedisFanout.js` | Caught & fixed `ioredis` v6 `HELLO 3` RESP2 negotiation in `miniRedisServer.js` and concurrent `inFlightKeys` race in `summaryService.js` (upgraded to `inFlightPromises` `Map`); verified `npm test` (`47/47` pass), 2-instance `verifyRedisFanout.js` (`Instance B :5002 -> Instance A :5001`, `12.50ms`, `0` duplicates), `npm run test:load` (`50/50`, `max=11.55ms`); documented Render Free single-instance production caveat honestly |
| Day 6 | Production deploy fixes, security audit, CORS, Ask persistence & final sign-off | Fixed standalone Render deps (`ioredis`, `@google/genai`, `engines.node >=22.0.0`), upgraded `mongoose ^9.13.6` & `zod ^4.6.7` (`returnDocument: 'after'` in `simulator.js`), fixed CORS merging & Helmet `crossOriginResourcePolicy` (`env.js`, `app.js`), added `crossorigin="use-credentials"` to manifest link (`client/index.html`), removed `"How many boundaries so far?"` quick prompt (`AskMatch.jsx`), added `AskQuery` model & safe persistence (`routes/ask.js`, `inMemoryStore.js`, `seed.js`), hardened Atlas connect retries/logging (`db.js`, `server.js`), and finalized `README.md` | Verified `found 0 vulnerabilities` in both `server/` and `client/` audits, `npm test` (`47/47` pass), `compile_applet` & `lint_applet`, live Vercel (`200` on `/` & `/manifest.webmanifest`), live Render (`200` `/api/health`, CORS allow header & `cross-origin` CORP, `GET /api/matches/demo/summary` returning both innings with 3 highlights, `lastSeq: 3042`), and `0` leaked credentials |
