# Krikbuzz Live — Architecture

**Krikbuzz Live** is a real-time cricket match centre with grounded AI built for the **India AI Open 2026 Full Stack Build** track.

- **Frontend (Production):** https://krik-buzz-sigma.vercel.app/
- **Backend API (Production):** https://krikbuzz-ynxv.onrender.com
- **WebSocket Endpoint:** `wss://krikbuzz-ynxv.onrender.com/ws?matchId=demo&since=0`

---

## 1. Final Architecture Overview & Tech Stack

Krikbuzz Live uses an **event-driven monorepo** (`client/` + `server/`) with a decoupled **REST + native WebSocket API**, **MongoDB Atlas** as the single source of truth, a **non-blocking grounded AI pipeline**, an **optional Redis Pub/Sub horizontal fan-out adapter**, and a **pure JavaScript (`.jsx`-only, zero TypeScript) mobile-first React + PWA client**.

Key architectural principles:
- **Sub-second live delivery:** Persisted ball writes emit immediately over `/ws` without waiting on AI commentary, prediction scoring, or innings summary generation.
- **Ordered replay-before-live:** Reconnecting clients never miss or duplicate deliveries because `wsHub.js` buffers live frames while replaying `seq > since` from MongoDB.
- **Grounded AI with deterministic fallbacks:** All AI outputs (`commentary`, `ask`, `summary`, `live_update`) compute authoritative stats in JavaScript first and degrade cleanly on missing keys, `429` rate limits, or timeouts.
- **Graceful production resilience:** Optional `REDIS_URL` falls back seamlessly to local in-memory room fan-out on single-instance hosts (e.g., Render Free); `MONGO_URI` (or `MONGODB_URI` alias) retries `3x` in production with `10s` selection timeout.

| Layer | Technology & Key Packages | Deployment Host | Role |
| --- | --- | --- | --- |
| **Frontend (Client)** | Vite `^6.1.0`, React `^18.3.1` (`.jsx`/`.js` only, **0 TypeScript**), Tailwind CSS `^4.0.9`, `lucide-react`, Web Speech API, Service Worker + Web App Manifest | **Vercel** (`krik-buzz-sigma.vercel.app`) | Dual-viewport (`390px` mobile / `1280px+` broadcast desk) SPA, offline scorecard cache (`localStorage` + `sw.js`), persistent WS reconnect loop, voice "Ask the Match", replay-safe wicket alerts |
| **Backend & WS Hub** | Node.js (`>=22.0.0`, ESM), Express `^4.21.2`, native `ws` `^8.18.0`, `helmet`, `cors`, `jsonwebtoken` (HS256), `bcryptjs`, `zod` `^4.6.7` | **Render** (`krikbuzz-ynxv.onrender.com`) + UptimeRobot (`GET /api/health` keep-alive) | REST API, JWT auth & RBAC (`fan`/`admin`), continuous `demo` ball simulator, `/ws` replay-before-live room hub, rate-limited & moderated fan chat |
| **Database** | MongoDB Atlas (M0 cluster) via Mongoose `^9.13.6` (`strictQuery: true`, `bufferCommands: false`) | **MongoDB Atlas** | Single source of truth for `users`, `matches`, `balls`, `predictions`, `chatmessages`, `inningssummaries`, and `askqueries` (with unique/compound integrity indexes; non-prod `inMemoryStore.js` fallback when offline) |
| **AI Engine** | Google Gemini API via `@google/genai` `^3.12.0` (Interactions API, `store: false`, default model `gemini-helium`, configurable via `GEMINI_MODEL`) | Server-side external API | Non-blocking one-line ball commentary, chat abuse moderation, grounded Q&A (`Ask`), live match briefings, and G2 innings summary + 3 highlights — each with deterministic JS fallbacks |
| **Realtime Scaling (G1)** | Redis Pub/Sub via `ioredis` `^6.2.0` (optional `REDIS_URL`, `INSTANCE_ID`) | External Redis / Upstash (**in-memory fallback on Render Free**) | Cross-instance fan-out over match-scoped channels (`krikbuzz:ws:<matchId>`) with `originInstanceId` deduplication and graceful single-instance degradation |

---

## 2. System Design Diagrams

### Diagram 1 — High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["Client Tier (Vercel — Pure JS / .jsx + PWA)"]
        UI["React SPA\nMatchCentre · Scorecard · Rankings · Stories"]
        Socket["useMatchSocket.jsx\nlastSeq + seenSeqs + Backoff"]
        Cache["Offline PWA\nsw.js + localStorage snapshot"]
        UI --- Socket
        UI --- Cache
    end

    subgraph Server["Backend & WS Hub (Render — Node.js + Express + native ws)"]
        API["Express REST API\nhelmet · cors · zod · errorHandler"]
        Auth["Auth & RBAC\nHS256 JWT · requireAuth · requireRole"]
        Sim["simulator.js\nAtomic lastSeq $inc · 2.5s loop"]
        Hub["wsHub.js\n/ws rooms · replay-before-live · 30s ping"]
        Core["Core Services\nscoreboard.js · scoring.js · summaryService.js"]
        ChatGate["Chat Guardrails\nchatRateLimit.js (5/10s) + Moderation"]
        AI["AI Pipeline\nmatchStats.js + aiService.js"]

        API --> Auth
        API --> Core
        API --> ChatGate
        API --> AI
        API --> Sim
        Sim -->|"1. Persist & emit ball"| Hub
        Sim -.->|"2. Async over score"| Core
        Sim -.->|"3. Async summary"| Core
        Sim -.->|"4. Async commentary"| AI
        Core --> Hub
        ChatGate --> Hub
        AI --> Hub
    end

    subgraph Data["Data & External Services"]
        Mongo[("MongoDB Atlas (M0)\n7 Mongoose Collections")]
        Gemini["Gemini API\n@google/genai (store: false)"]
        Redis[("Redis Pub/Sub (Optional G1)\nkrikbuzz:ws:<matchId>")]
    end

    UI <-->|"HTTPS REST + Bearer JWT"| API
    Socket <-->|"WSS /ws?matchId=demo&since=seq"| Hub
    API --> Mongo
    Sim --> Mongo
    Core --> Mongo
    Hub -->|"Replay query (seq > since)"| Mongo
    AI -.->|"Optional w/ timeout & fallback"| Gemini
    ChatGate -.->|"Abuse check"| Gemini
    Hub <-->|"If REDIS_URL set\n(else local in-memory)"| Redis
```

**How it works & why:**
The React SPA lives on Vercel's edge CDN while the stateful Express + native `ws` server runs persistently on Render. REST mutations persist directly to MongoDB Atlas (the single source of truth), while `wsHub.js` pushes ordered live updates to connected fans over a single lifted `useMatchSocket.jsx` connection per tab. Separating the simulator, scoreboard math, AI pipeline, and optional Redis adapter into dedicated modules under `server/src/services/` keeps `< 1s` ball delivery completely decoupled from slow LLM calls and allows single-instance Render Free deployment with zero configuration changes.

---

### Diagram 2 — WebSocket Reconnect & Replay-Before-Live

```mermaid
sequenceDiagram
    autonumber
    actor Fan as Browser Client (useMatchSocket.jsx)
    participant Hub as wsHub.js (/ws)
    participant DB as MongoDB Atlas (balls)
    participant Sim as simulator.js

    Note over Fan,Hub: Fan already received seq 40, then loses network
    Fan--xHub: Disconnect (lastSeq = 40 persisted in localStorage)
    Note over Fan: Exponential backoff (1s → 2s → 4s → max 10s)<br/>Shows "OFFLINE — Showing saved scorecard"

    Sim->>DB: Insert seq 41, 42
    Fan->>Hub: Reconnect WSS /ws?matchId=demo&since=40
    activate Hub
    Hub->>Hub: Join room in state = "replaying"<br/>lastSentSeq = 40, pending = []

    par Replay Query & Concurrent Live Ball
        Hub->>DB: Ball.find({ matchId: "demo", seq: { $gt: 40 } }).sort({ seq: 1 })
    and Live ball arrives mid-replay
        Sim->>Hub: publishBall(seq: 43)
        Hub->>Hub: Client is "replaying" → buffer seq 43 in pending[]
    end

    DB-->>Hub: Returns [seq 41, seq 42] (ascending)
    Hub->>Fan: { type: "ball", seq: 41, isReplay: true }
    Hub->>Fan: { type: "ball", seq: 42, isReplay: true }
    Note over Hub: lastSentSeq = 42

    Hub->>Hub: Flush pending[] via safeSendBall()<br/>(skips any seq <= lastSentSeq)
    Hub->>Fan: { type: "ball", seq: 43, isReplay: false }
    Hub->>Hub: Transition client to state = "live" (lastSentSeq = 43)
    deactivate Hub

    Note over Fan: seenSeqsRef Set deduplicates on client.<br/>Zero gaps, zero duplicates, strict ascending order.
```

**How it works & why:**
A naive reconnect handler that queries MongoDB *before* subscribing to live broadcasts creates a race window where balls emitted during the DB read are lost forever. `wsHub.js` eliminates that race by registering the socket in `state: 'replaying'` **before** awaiting `findBallsSince(matchId, since)`, buffering any concurrent live frames in `pending[]`, emitting the sorted DB replay, flushing `pending[]` through `safeSendBall` (which rejects any `seq <= lastSentSeq`), and only then switching to `state: 'live'`. If the replay DB query throws, the server closes with WebSocket code **`1011`** so the client retries cleanly with its latest `lastSeq`.

---

### Diagram 3 — Live Ball Broadcast + Non-Blocking AI Commentary

```mermaid
sequenceDiagram
    autonumber
    participant Sim as simulator.js
    participant DB as MongoDB Atlas
    participant Hub as wsHub.js
    participant AI as aiService.js (Gemini)
    actor Fans as Connected WS Clients

    Sim->>DB: Match.findOneAndUpdate({ matchId }, { $inc: { lastSeq: 1 } })
    DB-->>Sim: Updated match (seq = N)
    Sim->>DB: Ball.create({ matchId, seq: N, ... })
    DB-->>Sim: Saved ball (unique { matchId, seq })
    Sim->>Sim: computeScoreboard() (pure legal-ball math)
    Sim->>DB: Match.updateOne({ status, currentInnings, currentOver })

    Sim->>Hub: publishBall(matchId, { type: "ball", seq: N, ball, scoreboard })
    Hub->>Fans: Immediate broadcast (< 1s) — NO LLM await!

    par Fire-and-forget post-ball hooks
        Sim-)AI: generateBallCommentary(savedBall)
        Note over AI: Timeout 4.5s · store: false<br/>Fallback formatter if no key / 429
        AI-->>Sim: One-line commentary
        Sim->>DB: Ball.updateOne({ matchId, seq: N }, { $set: { commentary } })
        Sim->>Hub: broadcastCommentary(matchId, N, commentary)
        Hub->>Fans: { type: "commentary", matchId, seq: N, commentary }
    and If 6th legal ball of over
        Sim-)DB: scoreCompletedOver() (idempotent)
        Sim->>Hub: broadcastLeaderboard(matchId, leaderboard)
    and If innings ended (10 wkts or oversLimit)
        Sim-)DB: summaryService.ensureInningsSummary() (idempotent)
        Sim->>Hub: broadcastSummary(matchId, summaryDoc)
    end
```

**How it works & why:**
External LLM calls can take `1–4+` seconds or return `429` rate limits, which would stall live cricket scoring if awaited inline. `simulator.js` allocates a monotonic `seq` atomically in MongoDB, persists the ball, computes the deterministic scoreboard snapshot, and broadcasts `{ type: "ball", seq }` **immediately**. Commentary (`type: "commentary"`), over prediction scoring (`type: "leaderboard"`), innings summaries (`type: "summary"`), and throttled live briefings (`type: "live_update"`) all execute asynchronously afterward, patching the UI in place when ready and falling back to deterministic formatters if Gemini is unavailable.

---

### Diagram 4 — Grounded "Ask the Match" Pipeline

```mermaid
flowchart LR
    Req["POST /api/matches/:id/ask\n{ question } (1-400 chars)"]
    Val["Zod validation\n+ optional Bearer userId"]
    Load["Fetch Match & Balls\nfrom MongoDB Atlas"]
    Stats["matchStats.js\nbuildMatchStats() snapshot\n(score, RR, top bat/bowl, 4s/6s)"]
    Guard{"isUnanswerableQuestion()?\n(future/weather/toss/trivia)"}
    Refuse["Exact Refusal String:\n'I cannot answer that from\nthe available match data.'"]
    LLM["aiService.askMatch()\nGemini (7s timeout, store: false)\nStrict MATCH_DATA system prompt"]
    Det["Deterministic Fallback\nanswerQuestionDeterministically()"]
    Save[("AskQuery Collection\n(non-blocking audit log,\nreadyState === 1 guard)")]
    Res["HTTP 200\n{ answer }"]

    Req --> Val --> Load --> Stats --> Guard
    Guard -- "Yes" --> Refuse --> Save
    Guard -- "No" --> LLM
    LLM -- "Grounded text" --> Save
    LLM -. "No key / 429 / timeout" .-> Det --> Save
    Save --> Res
```

**How it works & why:**
To prevent LLM hallucinations on live match facts, the server **never** lets Gemini read raw prompts ungrounded. `matchStats.js` computes an authoritative JavaScript snapshot from stored `Ball` records first, rejects unstored/future topics (weather, pitch, toss, predictions, off-topic trivia) via `isUnanswerableQuestion()`, and instructs Gemini to answer *solely* from the `MATCH_DATA` JSON or reply verbatim with `REFUSAL_MESSAGE`. If `GEMINI_API_KEY` is missing, rate-limited, or times out, `answerQuestionDeterministically()` answers supported stat queries directly from the same snapshot and refuses everything else. Every query is safely persisted in `askqueries` (with optional `userId` when authenticated) without blocking or breaking the public `200 { answer }` contract.

---

### Diagram 5 — Predictions Locking, Scoring & Leaderboard Flow

```mermaid
flowchart LR
    Sub["POST /api/matches/:id/predictions\nBearer JWT · { innings, over, bucket }\nBuckets: '0-5' | '6-10' | '11+'"]
    Auth["requireAuth (401)\n+ Zod validation (400)\n(over < oversLimit)"]
    Lock{"Over started?\n(any ball incl. wide/no-ball\nfor innings+over)"}
    LockErr["HTTP 409\nPredictions locked"]
    Insert["Prediction.create()\nUnique index:\n{ matchId, userId, innings, over }"]
    DupErr["HTTP 409\nAlready predicted"]
    Saved["HTTP 201 { prediction }\npointsAwarded: null"]

    OverEnd["6th Legal Ball\n(simulator onOverComplete)"]
    Calc["scoring.js\nActual runs (incl. extras)\n10 pts exact · 3 pts adjacent · 0 miss"]
    Idemp["scoreUnscoredPredictions()\n(where pointsAwarded === null)"]
    Agg["aggregateLeaderboard()\nSort: points DESC, correctCount DESC"]
    Push["wsHub.broadcastLeaderboard()\n{ type: 'leaderboard', leaderboard }"]

    Sub --> Auth --> Lock
    Lock -- "Yes" --> LockErr
    Lock -- "No" --> Insert
    Insert -- "code 11000" --> DupErr
    Insert -- "OK" --> Saved

    OverEnd --> Calc --> Idemp --> Agg --> Push
```

**How it works & why:**
Fairness relies on two hard invariants: **no late submissions** and **no double submissions**. `predictions.js` checks active deliveries for any ball in `(innings, over)` — including wides and no-balls, because the over has already begun — returning `409` if locked. MongoDB's compound unique index `{ matchId: 1, userId: 1, innings: 1, over: 1 }` atomically prevents duplicate votes even under concurrent double-taps (`code 11000` → `409`). When the 6th legal ball completes the over, `scoring.js` awards `10` (exact bucket), `3` (adjacent bucket), or `0` (miss) **only** to rows where `pointsAwarded === null` (making scoring safely idempotent on retries), aggregates standings, and pushes `{ type: "leaderboard", leaderboard }` live to all viewers.

---

### Diagram 6 — Fan Chat Guardrails

```mermaid
flowchart LR
    Post["POST /api/matches/:id/chat\nBearer JWT · { text }"]
    S1["1. Auth Gate\nrequireAuth (HS256 JWT)"]
    E401["HTTP 401\nAuthentication required"]
    S2["2. Validation Gate\nZod trim · 1–280 chars"]
    E400["HTTP 400\nValidation failed"]
    S3["3. Rate Limit Gate\nSliding window: 5 msgs / 10s\nper user (chatRateLimit.js)"]
    E429["HTTP 429\n+ Retry-After header"]
    S4["4. Moderation Gate\nZero-latency blocklist +\nGemini moderation (4s timeout)"]
    E422["HTTP 422\nNothing saved or broadcast!"]
    S5["5. Persist & Fan-Out\nChatMessage.create()\nwsHub.broadcastChat()"]
    OK["HTTP 201 { message }\n+ WS { type: 'chat' }"]

    Post --> S1
    S1 -- "Missing/invalid" --> E401
    S1 -- "Valid" --> S2
    S2 -- "Invalid" --> E400
    S2 -- "Valid" --> S3
    S3 -- "> 5 in 10s" --> E429
    S3 -- "Allowed" --> S4
    S4 -- "Abusive / spam" --> E422
    S4 -- "Safe" --> S5 --> OK
```

**How it works & why:**
Ordered cheapest-to-most-expensive, this 4-stage pipeline protects both fans and Gemini API quota: unauthenticated and malformed payloads fail immediately (`401`/`400`), spammers are throttled per user in memory at `5 msgs / 10s` (`429` with `Retry-After` driving the UI cooldown timer), and abusive messages are stopped by a zero-latency local regex blocklist followed by Gemini moderation (`422`). Crucially, rejected messages are **never** written to `chatmessages` and **never** emitted over WebSocket, ensuring zero leaked abuse frames.

---

### Diagram 7 — Database Schema / ER Diagram (MongoDB Atlas)

```mermaid
erDiagram
    USERS {
        ObjectId _id PK
        string name "1-100 chars"
        string email UK "lowercase · unique index"
        string passwordHash "select: false"
        string role "'fan' | 'admin'"
        date createdAt
        date updatedAt
    }

    MATCHES {
        ObjectId _id PK
        string matchId UK "unique index (e.g. 'demo')"
        string title
        string teamA
        string teamB
        string status "'live' | 'completed'"
        number currentInnings "1 | 2"
        number currentOver "min 0"
        number lastSeq "atomic $inc counter"
        number oversLimit "default 20"
        date createdAt
        date updatedAt
    }

    BALLS {
        ObjectId _id PK
        string matchId "UK compound idx"
        number seq "UK compound idx · min 1"
        number innings "1 | 2"
        number over "0-based"
        number ballInOver "1-6 or null (illegal)"
        boolean isLegal
        number runs
        number extras
        number totalRuns
        boolean isWicket
        string wicketType "nullable"
        string batsman
        string bowler
        string commentary
        date timestamp
    }

    PREDICTIONS {
        ObjectId _id PK
        string matchId "UK compound idx"
        ObjectId userId FK "UK compound idx -> USERS"
        number innings "UK compound idx · 1 | 2"
        number over "UK compound idx · min 0"
        string bucket "'0-5' | '6-10' | '11+'"
        number pointsAwarded "null | 0 | 3 | 10"
        date scoredAt "nullable"
        date createdAt
        date updatedAt
    }

    CHAT_MESSAGES {
        ObjectId _id PK
        string matchId "IDX { matchId: 1, createdAt: -1 }"
        ObjectId userId FK "-> USERS"
        string userName
        string text "max 500 chars"
        date createdAt "IDX desc"
        date updatedAt
    }

    INNINGS_SUMMARIES {
        ObjectId _id PK
        string matchId "UK compound idx"
        number innings "UK compound idx · 1 | 2"
        string summary
        string_array highlights "exactly 3 items"
        string scoreSnapshot
        string source "'gemini' | 'fallback'"
        mixed stats "nullable"
        date createdAt
        date updatedAt
    }

    ASK_QUERIES {
        ObjectId _id PK
        string matchId "IDX { matchId: 1, createdAt: -1 }"
        string userId "nullable (public or Bearer)"
        string question "max 400 chars"
        string answer "max 2000 chars"
        boolean isRefusal
        date createdAt "IDX desc"
    }

    USERS ||--o{ PREDICTIONS : "submits"
    USERS ||--o{ CHAT_MESSAGES : "posts"
    MATCHES ||--o{ BALLS : "records"
    MATCHES ||--o{ PREDICTIONS : "scopes"
    MATCHES ||--o{ CHAT_MESSAGES : "hosts"
    MATCHES ||--o{ INNINGS_SUMMARIES : "summarizes"
    MATCHES ||--o{ ASK_QUERIES : "logs"
```

**Critical Indexes (synced by `server/src/scripts/seed.js`):**
- `users`: `{ email: 1 }` (**unique**) — race-safe duplicate signup prevention.
- `matches`: `{ matchId: 1 }` (**unique**) — guarantees one `demo` document for atomic `lastSeq` `$inc`.
- `balls`: `{ matchId: 1, seq: 1 }` (**unique**) — prevents duplicate ball writes on restart and backs fast ascending replay queries (`seq > since`).
- `predictions`: `{ matchId: 1, userId: 1, innings: 1, over: 1 }` (**unique**) — enforces 1 prediction per fan per over at the DB level.
- `chatmessages`: `{ matchId: 1, createdAt: -1 }` — fast reverse-chronological chat lookups.
- `inningssummaries`: `{ matchId: 1, innings: 1 }` (**unique**) — enforces idempotent once-per-innings G2 summary persistence.
- `askqueries`: `{ matchId: 1, createdAt: -1 }` — efficient per-match Q&A audit history.

**Why it was designed this way:**
Using MongoDB unique compound indexes turns concurrency bugs (duplicate signups, double predictions, duplicate ball sequences, duplicate innings summaries) into deterministic `11000` errors caught cleanly by the API layer, rather than relying on fragile read-then-write checks in application RAM.

---

### Diagram 8 — Horizontal Scaling with Redis Pub/Sub (G1 — Implemented)

```mermaid
flowchart TB
    subgraph ClientsA["Fans on Instance A"]
        CA1["WS Client 1"]
        CA2["WS Client 2"]
    end

    subgraph ClientsB["Fans on Instance B"]
        CB1["WS Client 3"]
        CB2["WS Client 4"]
    end

    subgraph NodeA["Node.js Instance A\nINSTANCE_ID = hub-5001"]
        HubA["wsHub.js\n(Local rooms + replay)"]
        RadA["redis.js (ioredis pub + sub)"]
        HubA <--> RadA
    end

    subgraph NodeB["Node.js Instance B\nINSTANCE_ID = hub-5002"]
        HubB["wsHub.js\n(Local rooms + replay)"]
        RadB["redis.js (ioredis pub + sub)"]
        HubB <--> RadB
    end

    subgraph Broker["Redis Pub/Sub (when REDIS_URL is set)"]
        Ch["Channel: krikbuzz:ws:demo\nEnvelope: { originInstanceId, matchId, event, publishedAt }"]
    end

    CA1 & CA2 <--> HubA
    CB1 & CB2 <--> HubB

    RadB -->|"PUBLISH ball / chat / summary"| Ch
    Ch -->|"MESSAGE (origin=hub-5002 != hub-5001)\n→ deliver to local room"| RadA
    Ch -.->|"MESSAGE (origin=hub-5002 == hub-5002)\n→ DROP (0 duplicates!)"| RadB

    NoteBox["Fallback Mode (Render Free / no REDIS_URL):\nredis.js returns a no-op adapter with a startup warning;\nwsHub.js operates purely via local in-memory room fan-out."]
    NodeA -.-> NoteBox
```

**How it works & why:**
`server/src/config/redis.js` wraps optional `ioredis` pub/sub clients behind `REDIS_URL`, assigning each Node process a unique `instanceId` (`process.env.INSTANCE_ID || crypto.randomUUID()`). Every real-time frame (`ball`, `commentary`, `chat`, `leaderboard`, `live_update`, `summary`) is broadcast locally **first** and published to `krikbuzz:ws:<matchId>` inside `{ originInstanceId, matchId, event, publishedAt }`. Remote instances deliver the frame to their local rooms while the origin instance ignores its own `originInstanceId`, guaranteeing **zero duplicate local re-emission**. When `REDIS_URL` is absent or unreachable, the adapter degrades cleanly to local in-memory fan-out so Render Free (single-instance) never crashes. Verified with `node server/scripts/verifyRedisFanout.js` (`Instance B :5002 -> Instance A :5001`, `12.50ms`, `0` duplicates).

---

## 3. API & WebSocket Contract Reference

### REST Endpoints

| Method & Path | Auth | Request / Query | Success & Error Status Codes |
| --- | --- | --- | --- |
| `GET /api/health` | Public | — | `200 { status: "ok" }` (UptimeRobot keep-alive target) |
| `POST /api/auth/signup` | Public | `{ name, email, password }` (client `role` stripped) | `201 { token, user }` (always `role: "fan"`), `400`, `409` |
| `POST /api/auth/login` | Public | `{ email, password }` | `200 { token, user }`, `400`, `401` |
| `GET /api/matches` | Public | — | `200 { matches: [...] }` (with computed `scoreboard`) |
| `GET /api/matches/:id/balls` | Public | `?since=<non-negative int>` (default `0`) | `200 { balls: [...] }` (strictly ascending `seq > since`), `400` |
| `GET /api/matches/:id/summary` | Public | — | `200 { summaries: [...] }` (`[]` before innings end), `404` if match missing |
| `POST /api/matches/:id/simulate` | Admin Bearer | `{ action?: "step"\|"start"\|"stop"\|"status"\|"complete_innings", intervalMs? }` | `200` action result, `400`, `401`, `403` |
| `POST /api/matches/:id/predictions` | Fan/Admin Bearer | `{ innings: 1\|2, over: int>=0, bucket: "0-5"\|"6-10"\|"11+" }` | `201 { prediction }`, `400`, `401`, `409` (locked or duplicate) |
| `GET /api/matches/:id/leaderboard` | Public | — | `200 { leaderboard: [{ userId, name, points, correctCount }] }` |
| `POST /api/matches/:id/chat` | Fan/Admin Bearer | `{ text }` (`1–280` chars) | `201 { message }`, `400`, `401`, `422` (moderation), `429` (+ `Retry-After`) |
| `POST /api/matches/:id/ask` | Public / optional Bearer | `{ question }` (`1–400` chars) | `200 { answer }` (grounded or exact refusal), `400` |
| `GET /api/matches/:id/live-updates` | Public | — | `200 { matchId, model, geminiConfigured, updates }` |
| `POST /api/matches/:id/live-updates` | Public | `{ recentChat?: string[], force?: boolean }` | `200 { matchId, model, geminiConfigured, update, updates }`, `429` (`3.5s` cooldown/in-flight), `503` (`GEMINI_KEY_MISSING`) |

### WebSocket Events (`/ws?matchId=<id>&since=<seq>`)

| `type` | Trigger | Key Payload Fields |
| --- | --- | --- |
| `ball` | Replay on connect & every committed delivery | `{ type: "ball", seq, matchId, ball, scoreboard, isReplay, ... }` |
| `commentary` | Async post-ball Gemini / fallback formatter | `{ type: "commentary", matchId, seq, commentary }` |
| `chat` | Approved message after 4-stage chat gate | `{ type: "chat", matchId, message }` |
| `leaderboard` | After idempotent over-completion scoring | `{ type: "leaderboard", matchId, leaderboard }` |
| `summary` | Async G2 trigger when innings ends (once per innings) | `{ type: "summary", matchId, innings, summary, highlights[3], scoreSnapshot, source, createdAt }` |
| `live_update` | Manual `POST /live-updates` or throttled wicket/six/over trigger (`12s`) | `{ type: "live_update", matchId, update }` |

*(Heartbeat: server pings every `30s` and terminates dead sockets. Close code `1011` triggers clean client reconnect on replay DB failure.)*

---

## 4. Repository Structure

```text
.
├── ARCHITECTURE.md               # This document
├── README.md                     # Setup, Day 1–6 status, live URLs & AI Usage Log
├── package.json                  # Workspace scripts (build, start, test, test:load)
├── .env.example                  # Server env template (no secrets)
├── server/                       # Plain JavaScript ES modules (zero TypeScript)
│   ├── package.json              # Standalone Render manifest (incl. ioredis, @google/genai)
│   ├── scripts/
│   │   ├── loadTestWs.js         # 50-client WS fan-out & reconnect replay load test
│   │   ├── miniRedisServer.js    # Self-contained RESP2 Pub/Sub broker for G1 testing
│   │   └── verifyRedisFanout.js  # Standalone 2-instance (:5001 ↔ :5002) G1 check
│   ├── src/
│   │   ├── server.js             # Bootstrap, Mongo retry/fallback, Redis, simulator & SIGTERM shutdown
│   │   ├── app.js                # Express factory (helmet CORP, CORS merge, routes, SPA fallback)
│   │   ├── config/
│   │   │   ├── db.js             # Mongoose connect/disconnect (10s timeout, retries)
│   │   │   ├── env.js            # Validated env loader (MONGO_URI/MONGODB_URI, CORS/CLIENT_ORIGIN)
│   │   │   └── redis.js          # Optional ioredis Pub/Sub adapter (G1, originInstanceId dedup)
│   │   ├── middleware/
│   │   │   ├── auth.js           # HS256 Bearer JWT verifier
│   │   │   ├── roles.js          # Server-enforced role guard (401 / 403)
│   │   │   ├── chatRateLimit.js  # Sliding-window 5 msg / 10s per-user limiter (429)
│   │   │   └── errorHandler.js   # Zod 4, duplicate 11000, prod-safe error responses
│   │   ├── models/               # 7 Mongoose schemas & unique/compound indexes
│   │   │   ├── index.js          # Barrel export
│   │   │   ├── User.js           # unique { email }
│   │   │   ├── Match.js          # unique { matchId }, atomic lastSeq
│   │   │   ├── Ball.js           # unique { matchId, seq }
│   │   │   ├── Prediction.js     # unique { matchId, userId, innings, over }
│   │   │   ├── ChatMessage.js    # idx { matchId, createdAt: -1 }
│   │   │   ├── InningsSummary.js # unique { matchId, innings }, exact 3 highlights
│   │   │   └── AskQuery.js       # idx { matchId, createdAt: -1 }
│   │   ├── routes/
│   │   │   ├── health.js         # GET /api/health
│   │   │   ├── auth.js           # signup (role locked to fan) / login
│   │   │   ├── matches.js        # matches list, balls replay, summary, admin simulate
│   │   │   ├── predictions.js    # prediction submit (locked/dup 409) & leaderboard
│   │   │   ├── chat.js           # 4-stage gated chat POST
│   │   │   ├── ask.js            # Grounded Ask Q&A + safe AskQuery persistence
│   │   │   └── liveUpdates.js    # GET/POST Gemini live briefings
│   │   ├── services/
│   │   │   ├── scoreboard.js     # Pure deterministic legal-ball overs, RR & cycle reset
│   │   │   ├── simulator.js      # Always-live demo ball loop + completeInnings()
│   │   │   ├── wsHub.js          # Replay-before-live WS hub + Redis Pub/Sub wiring
│   │   │   ├── scoring.js        # Idempotent 10/3/0 over scoring & ranking
│   │   │   ├── summaryService.js # G2 aggregation, inFlightPromises Map & fallback
│   │   │   ├── matchStats.js     # JS grounding snapshot & refusal rules
│   │   │   ├── aiService.js      # @google/genai Interactions API + deterministic fallbacks
│   │   │   └── inMemoryStore.js  # Ephemeral fallback store for offline dev/tests
│   │   └── scripts/
│   │       └── seed.js           # Idempotent demo match + account seed & syncIndexes()
│   └── tests/                    # 12 node:test suites (47/47 passing)
└── client/                       # Pure JavaScript + .jsx ONLY (zero TypeScript)
    ├── .env.example              # VITE_API_BASE_URL, VITE_WS_BASE_URL
    ├── index.html                # PWA metadata & manifest link (use-credentials)
    ├── vite.config.js            # Vite + React + Tailwind v4 config
    ├── public/                   # manifest.webmanifest, sw.js & 5 local PWA icons
    └── src/
        ├── main.jsx              # Root mount + safe try/catch SW registration
        ├── App.jsx               # Lifted useMatchSocket + client routing
        ├── index.css             # Tailwind v4 styling & reduced-motion rules
        ├── services/api.js       # REST client + wss:// normalization hardening
        ├── hooks/
        │   ├── useAuth.jsx       # Bearer JWT session state
        │   ├── useMatchSocket.jsx# Persistent WS, seq dedup, backoff & offline snapshot
        │   └── useWicketAlerts.jsx# Replay-safe live wicket toast / notification alerts
        ├── pages/                # MatchCentre, MatchesPage, ScorecardPage, RankingsPage, StoriesPage, LoginPage
        ├── components/           # Scoreboard, BallFeed, SummaryCard, PredictionsPanel, Leaderboard,
        │                         # ChatPanel, AskMatch (voice mic), GeminiLivePulse, LiveMomentsGallery,
        │                         # LiveActivityFeed, PWAInstallButton, AppHeader, AppBottomNav, etc.
        ├── data/cricketContent.js# Editorial metadata for stories & moments
        └── assets/images/        # 5 locally bundled match photos
```

---

## 5. Key Engineering Trade-offs & Scaling ("What Breaks First at 100k Fans?")

### Design Trade-offs
1. **Native `ws` vs. Socket.IO:** Chosen for minimal framing overhead, tiny memory footprint per socket, explicit control over the `replaying` → `live` buffer state machine, and clean compatibility with standard browser `WebSocket` clients without pulling in Socket.IO's proprietary protocol/reconnection abstractions.
2. **Separate Render Web Service vs. Vercel Serverless Functions:** Serverless functions are short-lived and cannot hold persistent WebSocket connections or run an always-live `demo` ball simulator. Hosting the React SPA on Vercel (CDN + PWA caching) and the stateful Express/`ws` backend on Render (with UptimeRobot pinging `GET /api/health` every 10 minutes) fits both workloads cleanly.
3. **Async AI Commentary & Deterministic Grounding:** Live ball delivery (`< 1s`) never awaits Gemini. Computing match aggregates in JavaScript before invoking Gemini prevents numerical hallucinations, eliminates runaway latency, and ensures the app remains 100% usable even when `GEMINI_API_KEY` is absent or rate-limited (`429`).
4. **Render Free Single-Instance Caveat (G1):** Although Redis Pub/Sub (`server/src/config/redis.js`) is implemented and verified across two separate Node processes (`:5002 → :5001`, `12.50ms`, `0` duplicates), **Render Free runs a single instance without free managed Redis**, so production currently operates in graceful single-instance in-memory mode until scaled to 2+ instances sharing a `REDIS_URL`.

### What Breaks First at 100,000 Concurrent Fans?

| Bottleneck | Why It Breaks First | Exact Mitigation Path |
| --- | --- | --- |
| **1. Single Node Process (FDs & RAM)** | Holding 100k open TLS/WS sockets consumes gigabytes of RAM and hits OS file-descriptor limits on one Render Free instance. | Place a Layer-7 load balancer (sticky/upgrade-aware) in front of **10–20 stateless WS gateway instances** (each handling ~5–10k sockets), wired through **Redis Pub/Sub (`REDIS_URL`)** — already implemented in `redis.js` / `wsHub.js`. |
| **2. Event-Loop Stalls During Broadcast** | Calling `JSON.stringify(payload)` and `ws.send()` sequentially across tens of thousands of sockets blocks the single Node.js event loop and spikes tail latency. | **Pre-serialize** each frame once per room before looping, apply `bufferedAmount` backpressure guards (dropping slow consumers so they reconnect via `since`), and consider fanning out `ball`/`commentary` over a dedicated C++/Go/Rust WS edge or managed realtime tier. |
| **3. MongoDB Read Spikes on Mass Reconnect** | If a brief blip disconnects 100k fans simultaneously, all 100k hit `Ball.find({ seq: { $gt: since } })` at the exact same millisecond, saturating Atlas M0 connections and IOPS. | Keep a **Redis ring-buffer / sorted set** caching the last ~200 balls per match (`ZRANGEBYSCORE`), serving 99.9% of reconnect replays from RAM; add client reconnect **random jitter** to spread thundering herds; upgrade MongoDB to a dedicated tier with read replicas for deep history. |
| **4. Per-Process Rate Limiting & AI Bursts** | `chatRateLimit.js` and `liveUpdates` cooldowns live in RAM per instance, so users hitting different nodes could bypass `5 msg / 10s`, and chat bursts could saturate Gemini quota. | Move sliding-window counters to **Redis Lua scripts / `INCR` + `EXPIRE`**, decouple AI commentary/summary/moderation jobs onto a **durable message queue** (e.g., BullMQ / SQS) with bounded worker concurrency, and paginate/rate-limit chat fan-out per match room. |
