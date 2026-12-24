import crypto from 'node:crypto';
import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { createWsHub } from '../src/services/wsHub.js';
import { createSimulator } from '../src/services/simulator.js';
import { createInMemoryStore } from '../src/services/inMemoryStore.js';
import { createScoringService } from '../src/services/scoring.js';

const CLIENT_COUNT = Number.parseInt(process.env.LOAD_TEST_CLIENTS ?? '50', 10);
const MATCH_ID = process.env.LOAD_TEST_MATCH_ID?.trim() || 'demo';
const MAX_SPREAD_MS = 1000;
const RECEIVE_TIMEOUT_MS = 5000;

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1)
  );
  return sortedValues[idx];
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const min = sorted[0] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;
  const avg = sorted.length > 0 ? sum / sorted.length : 0;
  const p95 = percentile(sorted, 95);
  return {
    min: Number(min.toFixed(2)),
    avg: Number(avg.toFixed(2)),
    p95: Number(p95.toFixed(2)),
    max: Number(max.toFixed(2)),
    spread: Number((max - min).toFixed(2)),
  };
}

function openClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const seen = new Map();
    const duplicates = [];

    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`Timed out connecting WebSocket client to ${wsUrl}`));
    }, RECEIVE_TIMEOUT_MS);

    ws.on('open', () => {
      clearTimeout(timer);
      resolve({ ws, seen, duplicates });
    });

    ws.on('message', (raw) => {
      let frame;
      try {
        frame = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (frame?.type === 'ball' && Number.isInteger(Number(frame.seq))) {
        const seq = Number(frame.seq);
        if (seen.has(seq)) {
          duplicates.push(seq);
        } else {
          seen.set(seq, {
            seq,
            receivedAt: performance.now(),
            isReplay: Boolean(frame.isReplay),
          });
        }
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function waitForSeq(clients, targetSeq, timeoutMs = RECEIVE_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const interval = setInterval(() => {
      const received = clients.filter((c) => c.seen.has(targetSeq)).length;
      if (received === clients.length) {
        clearInterval(interval);
        resolve();
        return;
      }
      if (performance.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(
          new Error(
            `Only ${received}/${clients.length} clients received seq=${targetSeq} within ${timeoutMs}ms`
          )
        );
      }
    }, 5);
  });
}

async function closeClients(clients) {
  await Promise.all(
    clients.map(
      (c) =>
        new Promise((resolve) => {
          if (c.ws.readyState === WebSocket.CLOSED) return resolve();
          c.ws.once('close', () => resolve());
          c.ws.close();
          setTimeout(() => {
            c.ws.terminate();
            resolve();
          }, 500).unref();
        })
    )
  );
}

async function startEmbeddedServer() {
  const memoryStore = await createInMemoryStore({ isProduction: true });
  const scoringService = createScoringService(memoryStore.scoringDeps);
  let appRef;
  const server = http.createServer((req, res) => appRef(req, res));

  const wsHub = createWsHub(server, {
    heartbeatMs: 30000,
    findBallsSince: memoryStore.findBallsSince,
    logger: { log() {}, error: console.error },
  });

  const simulator = createSimulator({
    store: memoryStore.simulatorStore,
    onBall: (matchId, payload) => wsHub.publishBall(matchId, payload),
    logger: { log() {}, error: console.error },
  });

  appRef = createApp({
    jwtSecret: crypto.randomBytes(32).toString('hex'),
    corsOrigins: ['http://localhost:5173', 'http://localhost:3000'],
    userRepo: memoryStore.userRepo,
    matchRepo: memoryStore.matchRepo,
    predictionRepo: memoryStore.predictionRepo,
    chatRepo: memoryStore.chatRepo,
    scoringService,
    simulator,
    logger: { log() {}, error: console.error },
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    wsBaseUrl: `ws://127.0.0.1:${port}`,
    async getCurrentSeq() {
      const match = await memoryStore.matchRepo.findMatchById(MATCH_ID);
      return Number(match?.lastSeq ?? 0);
    },
    async triggerBall() {
      const result = await simulator.step(MATCH_ID);
      return result.seq;
    },
    async close() {
      simulator.stopAll();
      await wsHub.close();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

async function connectExternalServer(baseUrl) {
  const parsed = new URL(baseUrl);
  const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsBaseUrl = `${wsProto}//${parsed.host}`;

  const adminEmail = process.env.ADMIN_EMAIL || process.env.ADMIN_SEED_EMAIL || '';
  const adminPassword = process.env.ADMIN_PASSWORD || process.env.ADMIN_SEED_PASSWORD || '';
  if (!adminEmail || !adminPassword) {
    throw new Error(
      'External load test requires ADMIN_EMAIL and ADMIN_PASSWORD (or omit TARGET_URL to run self-contained).'
    );
  }

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  if (!loginRes.ok) {
    throw new Error(`Admin login failed with HTTP ${loginRes.status}`);
  }
  const { token } = await loginRes.json();

  return {
    baseUrl,
    wsBaseUrl,
    async getCurrentSeq() {
      const res = await fetch(`${baseUrl}/api/matches`);
      if (!res.ok) throw new Error(`GET /api/matches failed with HTTP ${res.status}`);
      const data = await res.json();
      const match = (data.matches || []).find((m) => (m.matchId ?? m.id) === MATCH_ID);
      return Number(match?.lastSeq ?? 0);
    },
    async triggerBall() {
      const res = await fetch(`${baseUrl}/api/matches/${encodeURIComponent(MATCH_ID)}/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'step' }),
      });
      if (!res.ok) {
        throw new Error(`POST /simulate failed with HTTP ${res.status}`);
      }
      const data = await res.json();
      return Number(data.seq);
    },
    async close() {},
  };
}

async function main() {
  const externalUrl = process.env.TARGET_URL?.trim().replace(/\/+$/, '');
  const mode = externalUrl ? 'external' : 'self-contained';
  console.log(`[load-test] Mode: ${mode} | Match: "${MATCH_ID}" | Clients: ${CLIENT_COUNT}`);

  const target = externalUrl
    ? await connectExternalServer(externalUrl)
    : await startEmbeddedServer();

  let clients = [];
  let replayClients = [];

  try {
    const startSeq = await target.getCurrentSeq();
    const wsUrl = `${target.wsBaseUrl}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${startSeq}`;

    console.log(`[load-test] Connecting ${CLIENT_COUNT} concurrent WS clients at since=${startSeq}...`);
    clients = await Promise.all(Array.from({ length: CLIENT_COUNT }, () => openClient(wsUrl)));
    console.log(`[load-test] All ${clients.length} WebSocket clients connected.`);

    const emitAt = performance.now();
    const emittedSeq = await target.triggerBall();
    await waitForSeq(clients, emittedSeq);

    const latencies = clients.map((c) => c.seen.get(emittedSeq).receivedAt - emitAt);
    const stats = summarize(latencies);
    const duplicateCount = clients.reduce((sum, c) => sum + c.duplicates.length, 0);
    const mismatchedSeq = clients.filter((c) => !c.seen.has(emittedSeq)).length;

    console.log(
      `[load-test] Broadcast seq=${emittedSeq} -> ${clients.length}/${clients.length} received | ` +
        `min=${stats.min}ms avg=${stats.avg}ms p95=${stats.p95}ms max=${stats.max}ms spread=${stats.spread}ms | ` +
        `dropped=${mismatchedSeq} duplicates=${duplicateCount}`
    );

    if (mismatchedSeq > 0) {
      throw new Error(`Dropped messages detected: ${mismatchedSeq}`);
    }
    if (duplicateCount > 0) {
      throw new Error(`Duplicate messages detected: ${duplicateCount}`);
    }
    if (stats.spread >= MAX_SPREAD_MS || stats.max >= MAX_SPREAD_MS) {
      throw new Error(
        `Latency exceeded 1000ms budget (max=${stats.max}ms, spread=${stats.spread}ms)`
      );
    }

    // Reconnect-replay integrity check: disconnect 5 clients, emit 2 balls, reconnect at old seq.
    const sampleSize = Math.min(5, clients.length);
    const droppedSample = clients.slice(0, sampleSize);
    await closeClients(droppedSample);

    const missedSeq1 = await target.triggerBall();
    const missedSeq2 = await target.triggerBall();

    const replayUrl = `${target.wsBaseUrl}/ws?matchId=${encodeURIComponent(
      MATCH_ID
    )}&since=${emittedSeq}`;
    replayClients = await Promise.all(
      Array.from({ length: sampleSize }, () => openClient(replayUrl))
    );
    await waitForSeq(replayClients, missedSeq1);
    await waitForSeq(replayClients, missedSeq2);

    const replayDupes = replayClients.reduce((sum, c) => sum + c.duplicates.length, 0);
    const orderValid = replayClients.every((c) => {
      const seqs = [...c.seen.keys()];
      return (
        seqs.includes(missedSeq1) &&
        seqs.includes(missedSeq2) &&
        seqs.every((val, i) => i === 0 || val > seqs[i - 1])
      );
    });

    console.log(
      `[load-test] Reconnect replay (${sampleSize} clients, since=${emittedSeq}) -> ` +
        `seqs=[${missedSeq1}, ${missedSeq2}] ordered=${orderValid} duplicates=${replayDupes}`
    );

    if (!orderValid || replayDupes > 0) {
      throw new Error(
        `Reconnect replay failed (ordered=${orderValid}, duplicates=${replayDupes})`
      );
    }

    console.log('[load-test] PASS: All Day 4 WebSocket broadcast & replay invariants satisfied.');
  } finally {
    await closeClients(clients);
    await closeClients(replayClients);
    await target.close();
  }
}

main().catch((err) => {
  console.error(`[load-test] FAIL: ${err.message}`);
  process.exit(1);
});
