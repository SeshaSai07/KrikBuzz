# Krikbuzz Live — Architecture

## 1. System Overview

```text
+-------------------------------------------------------------------+
|  Browser Client (client/ — React + Vite + Tailwind, .jsx ONLY)    |
|  - Responsive 390px mobile bottom tabs / 1280px+ broadcast desk   |
|  - Single persistent useMatchSocket() lifted in App.jsx           |
|  - Env-driven REST & WS URLs (VITE_API_BASE_URL / VITE_WS_BASE_URL)|
+------------------------+-----------------------+------------------+
                         | HTTPS / REST (Bearer) | WS (/ws?matchId&since)
                         v                       v
+-------------------------------------------------------------------+
|  Node.js Express + native ws Server (server/src/server.js)        |
|  - helmet, multi-origin CORS, JSON limit (1mb), safe error handler|
|  - Routes: health, auth, matches, predictions, chat, ask,         |
|            live-updates                                           |
|  - Static SPA hosting of client/dist when built (PORT=3000)       |
|                                                                   |
|  Core Services:                                                   |
|   - scoreboard.js   : pure legal-ball overs, RR, cycle reset      |
|   - simulator.js    : looping demo match ball generator (2.5s)    |
|   - wsHub.js        : replay-before-live rooms + publishBall hook |
|   - scoring.js      : idempotent over-completion prediction rank  |
|   - matchStats.js   : deterministic JS grounding for AI & refusals|
|   - aiService.js    : @google/genai Interactions API + fallbacks  |
+------------------------+-----------------------+------------------+
                         |                       |
                         v                       v
            MongoDB / Atlas (Mongoose)     Google Gemini API
            (Users, Matches, Balls,        (Optional: commentary,
             Predictions, ChatMessages)     moderation, Ask AI,
            * Non-prod fallback:            live briefings;
              inMemoryStore.js              store: false)
```

- **Single-server deployment / AI Studio mode:** Express serves `client/dist` alongside `/api/*` and `/ws` on `PORT` (`3000`). If `MONGO_URI` is unset or unreachable outside production, `server/src/services/inMemoryStore.js` transparently backs repositories so the live `demo` match still runs end-to-end.
- **Split dev / cloud deployment mode:** `client/` deploys to Vercel (or runs on Vite `5173`) targeting `server/` on Render (or port `5000`) via `VITE_API_BASE_URL` and `VITE_WS_BASE_URL`, protected by `CORS_ORIGIN` / `CLIENT_ORIGIN` allowlisting.

## 2. REST API Surface

| Method & Path | Auth | Request Body / Query | Response / Status Codes |
| --- | --- | --- | --- |
| `GET /api/health` | Public | — | `200 { status: "ok" }` |
| `POST /api/auth/signup` | Public | `{ name, email, password }` (client `role` stripped) | `201 { token, user: { id, name, email, role: "fan" } }`, `400`, `409` |
| `POST /api/auth/login` | Public | `{ email, password }` | `200 { token, user: { id, name, email, role } }`, `400`, `401` |
| `GET /api/matches` | Public | — | `200 { matches: [...] }` with live computed `scoreboard` |
| `GET /api/matches/:id/balls` | Public | `?since=<non-negative int>` (default `0`) | `200 { balls: [...] }` strictly ascending `seq > since`, `400` |
| `POST /api/matches/:id/simulate` | Admin Bearer | `{ action?: "step"\|"start"\|"stop"\|"status", intervalMs? }` | `200` stepped/started/stopped/status, `400`, `401`, `403` |
| `POST /api/matches/:id/predictions` | Fan/Admin Bearer | `{ innings: 1\|2, over: int>=0, bucket: "0-5"\|"6-10"\|"11+" }` | `201` saved, `400`, `401`, `409` (over started or duplicate) |
| `GET /api/matches/:id/leaderboard` | Public | — | `200 { leaderboard: [{ userId, name, points, correctCount }] }` |
| `POST /api/matches/:id/chat` | Fan/Admin Bearer | `{ text }` (`1–280` chars) | `201` saved & WS broadcast, `400`, `401`, `422` (moderation), `429` (+ `Retry-After`) |
| `POST /api/matches/:id/ask` | Public / Bearer | `{ question }` (`1–400` chars) | `200 { answer }` (grounded or explicit refusal), `400` |
| `GET /api/matches/:id/live-updates` | Public | — | `200 { matchId, model, geminiConfigured, updates }` |
| `POST /api/matches/:id/live-updates` | Public | `{ recentChat?: string[], force?: boolean }` | `200 { matchId, model, geminiConfigured, update, updates }`, `429` (cooldown/in-flight), `503` (`GEMINI_KEY_MISSING`) |

## 3. WebSocket Replay & Fan-Out Protocol

Endpoint: **`/ws?matchId=<id>&since=<seq>`** (implemented in `server/src/services/wsHub.js`).

### Replay-Before-Live Sequence
1. **Register immediately:** On upgrade, the client joins the room map in `state: "replaying"` with `lastSentSeq = since` and an empty `pending` queue **before** awaiting any database query. This eliminates the race window where a live ball arrives mid-replay.
2. **Ascending DB replay:** `findBallsSince(matchId, since)` fetches all deliveries where `seq > since` sorted ascending. Defensive sorting ensures ascending order even with custom stores.
3. **Deduplicated emission:** `safeSendBall` skips any frame whose integer `seq <= clientState.lastSentSeq` and advances `lastSentSeq` synchronously before `ws.send(...)`.
4. **Drain buffered live frames:** Any `type: "ball"` frames emitted during step 2 are flushed from `pending` through the same `safeSendBall` guard, guaranteeing **zero gaps and zero duplicates**.
5. **Transition to live:** Client enters `state: "live"` for direct sub-second fan-out.
6. **Failure safety & liveness:**
   - If the replay query throws, the socket closes with code **`1011`** so clients reconnect with their latest `lastSeq`.
   - Server sends WebSocket `ping` heartbeats every **`30s`** and terminates dead sockets to prevent leaks.

### Wire Event Types
- `{ type: "ball", seq, matchId, ball, scoreboard, isReplay }` — ordered delivery update (`isReplay: true` during recovery).
- `{ type: "commentary", matchId, seq, commentary }` — async one-line commentary patched onto an existing ball in place.
- `{ type: "chat", matchId, message }` — approved fan chat message broadcast.
- `{ type: "leaderboard", matchId, leaderboard }` — live standings update emitted after over completion scoring.
- `{ type: "live_update", matchId, update }` — Gemini-generated live match briefing (`GET/POST /live-updates` and throttled automatic triggers on wicket, six, or over completion).

### Client Reconnect Strategy (`client/src/hooks/useMatchSocket.jsx`)
- Tracks `lastSeq` per match in React state + `localStorage` and deduplicates using a `seenSeqsRef` `Set`.
- Connects to `${WS_BASE}/ws?matchId=<id>&since=<lastSeq>` and reconciles with `GET /api/matches/:id/balls?since=<lastSeq>` when needed.
- On disconnect/error, exposes status (`connecting` → `live` → `reconnecting` → `offline`) and retries with exponential backoff (`1s → 2s → 4s → max 10s`).

### Horizontal Scaling Hook (G1 — Deferred to Day 5)
- `wsHub.publishBall(matchId, payload)` accepts an optional injected `publisher` function, defaulting to local room broadcast. On Day 5, a Redis Pub/Sub adapter can plug in without modifying room or replay state logic.

## 4. Security & AI Guardrail Pipeline

1. **Auth & Role Enforcement:**
   - `requireAuth` validates `Authorization: Bearer <jwt>` with pinned HS256 algorithm.
   - `requireRole('admin')` enforces `401` (unauthenticated) / `403` (wrong role) on `POST /api/matches/:id/simulate`.
   - `POST /api/auth/signup` validates input with Zod and unconditionally writes `role: "fan"`.
2. **4-Stage Chat Gate (`server/src/routes/chat.js`):**
   - `requireAuth` (`401`) → Zod `1–280` char validation (`400`) → sliding-window rate limiter `5 msg / 10s` per user (`429` + `Retry-After`) → local blocklist + Gemini moderation (`422`, **nothing written to DB or broadcast to WS**) → persist & broadcast (`201`).
3. **Grounded AI (`server/src/services/matchStats.js`, `server/src/services/aiService.js`):**
   - Uses `@google/genai` Interactions API (`ai.interactions.create`) with `store: false` and default model `gemini-helium` (overridable via `GEMINI_MODEL`).
   - `POST /api/matches/:id/ask` computes authoritative match aggregates in JavaScript first; unstored/future questions return an explicit refusal string.
   - Ball commentary is non-blocking and falls back to a deterministic formatter when `GEMINI_API_KEY` is absent or requests time out.
   - `POST /api/matches/:id/live-updates` explicitly returns `503 GEMINI_KEY_MISSING` when `GEMINI_API_KEY` is unset (no fake AI output) and enforces a `3.5s` manual cooldown plus `12s` automatic trigger throttle.

## 5. Known Day 4 Gaps & Trade-offs

- **No chat history endpoint:** There is currently no `GET /api/matches/:id/chat`; refreshing the page clears prior chat messages from the UI until new WebSocket messages arrive.
- **Admin simulator UI removed:** `AdminControls.jsx` was intentionally removed from `client/` at user request while keeping `POST /api/matches/:id/simulate` protected on the server and the continuous `demo` auto-simulator active.
- **Redis Pub/Sub & distributed rate limiting (G1):** In-memory rooms and sliding-window chat rate limiter are single-instance only; `REDIS_URL` integration is deferred to Day 5.
- **Gemini live key in preview container:** `GEMINI_API_KEY` is unset in the current sandbox environment, so live briefings return `503 GEMINI_KEY_MISSING` until configured in deployment/runtime secrets.
- **Client bundle size warning:** `vite build` emits a non-blocking warning (`index-*.js` ~633 kB > 500 kB); route-level lazy loading / code-splitting is recommended for Day 5.
- **Day 5 targets:** Production Render/Vercel deployment + live URL 50-client WS test, PWA offline scorecard, and voice "Ask the Match".
