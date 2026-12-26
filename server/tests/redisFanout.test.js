import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createRedisAdapter } from '../src/config/redis.js';
import { createWsHub } from '../src/services/wsHub.js';
import { startMiniRedisServer } from '../scripts/miniRedisServer.js';

test('G1: missing or unreachable REDIS_URL gracefully falls back to in-memory hub', async () => {
  const warnings = [];
  const quietLogger = {
    warn: (m) => warnings.push(m),
    log: () => {},
    error: () => {},
  };

  const missing = await createRedisAdapter({ redisUrl: '', instanceId: 'i1', logger: quietLogger });
  assert.equal(missing.enabled, false);
  await missing.close();

  const unreachable = await createRedisAdapter({
    redisUrl: 'redis://127.0.0.1:1',
    instanceId: 'i2',
    connectTimeoutMs: 400,
    logger: quietLogger,
  });
  assert.equal(unreachable.enabled, false);
  await unreachable.close();
  assert.ok(warnings.length >= 2);
});

test('G1: 2-instance wsHub fan-out via Redis Pub/Sub delivers ball, chat, and summary without duplicates', async () => {
  const miniRedis = await startMiniRedisServer();
  const quietLogger = { warn: () => {}, log: () => {}, error: () => {} };

  const adapterA = await createRedisAdapter({
    redisUrl: miniRedis.url,
    instanceId: 'instance-a',
    logger: quietLogger,
  });
  const adapterB = await createRedisAdapter({
    redisUrl: miniRedis.url,
    instanceId: 'instance-b',
    logger: quietLogger,
  });
  assert.equal(adapterA.enabled, true);
  assert.equal(adapterB.enabled, true);

  const serverA = http.createServer();
  const serverB = http.createServer();
  const hubA = createWsHub(serverA, {
    redisAdapter: adapterA,
    instanceId: 'instance-a',
    findBallsSince: async () => [],
    logger: quietLogger,
  });
  const hubB = createWsHub(serverB, {
    redisAdapter: adapterB,
    instanceId: 'instance-b',
    findBallsSince: async () => [],
    logger: quietLogger,
  });

  await Promise.all([
    new Promise((r) => serverA.listen(0, '127.0.0.1', r)),
    new Promise((r) => serverB.listen(0, '127.0.0.1', r)),
  ]);

  const portA = serverA.address().port;
  const portB = serverB.address().port;

  const receivedA = [];
  const receivedB = [];

  const wsA = new WebSocket(`ws://127.0.0.1:${portA}/ws?matchId=demo&since=0`);
  const wsB = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=demo&since=0`);

  try {
    await Promise.all([
      new Promise((resolve, reject) => {
        wsA.on('open', resolve);
        wsA.on('error', reject);
      }),
      new Promise((resolve, reject) => {
        wsB.on('open', resolve);
        wsB.on('error', reject);
      }),
    ]);

    wsA.on('message', (d) => receivedA.push(JSON.parse(d.toString())));
    wsB.on('message', (d) => receivedB.push(JSON.parse(d.toString())));

    // Wait briefly so SUBSCRIBE commands complete on mini-Redis.
    await new Promise((r) => setTimeout(r, 80));

    // Publish committed ball, chat, and summary on Instance B.
    hubB.publishBall('demo', {
      seq: 42,
      matchId: 'demo',
      ball: { seq: 42, innings: 1, over: 6, ballInOver: 6, isLegal: true, runs: 6, extras: 0, totalRuns: 6 },
      scoreboard: { innings: 1, runs: 60, wickets: 1, overs: '7.0', runRate: 8.57 },
    });
    hubB.broadcastChat('demo', { id: 'c-1', userId: 'u1', userName: 'Fan', text: 'Massive six!', createdAt: new Date().toISOString() });
    hubB.broadcastSummary('demo', {
      innings: 1,
      summary: 'IND ended on 60/1.',
      highlights: ['H1', 'H2', 'H3'],
      createdAt: new Date().toISOString(),
    });

    await new Promise((r) => setTimeout(r, 150));

    const ballsA = receivedA.filter((m) => m.type === 'ball');
    const ballsB = receivedB.filter((m) => m.type === 'ball');
    assert.equal(ballsA.length, 1, 'Instance A should receive ball once via Redis');
    assert.equal(ballsA[0].seq, 42);
    assert.equal(ballsB.length, 1, 'Origin Instance B must NOT duplicate its own ball');

    const chatsA = receivedA.filter((m) => m.type === 'chat');
    const chatsB = receivedB.filter((m) => m.type === 'chat');
    assert.equal(chatsA.length, 1);
    assert.equal(chatsA[0].message.text, 'Massive six!');
    assert.equal(chatsB.length, 1);

    const summariesA = receivedA.filter((m) => m.type === 'summary');
    const summariesB = receivedB.filter((m) => m.type === 'summary');
    assert.equal(summariesA.length, 1);
    assert.equal(summariesA[0].highlights.length, 3);
    assert.equal(summariesB.length, 1);
  } finally {
    wsA.close();
    wsB.close();
    await hubA.close();
    await hubB.close();
    await Promise.all([
      new Promise((r) => serverA.close(r)),
      new Promise((r) => serverB.close(r)),
    ]);
    await miniRedis.close();
  }
});
