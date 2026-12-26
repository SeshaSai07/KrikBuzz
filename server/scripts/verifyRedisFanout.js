import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createRedisAdapter } from '../src/config/redis.js';
import { createWsHub } from '../src/services/wsHub.js';
import { startMiniRedisServer } from './miniRedisServer.js';

/**
 * G1 2-instance verification script.
 * Usage:
 *   - Against external Redis: REDIS_URL=redis://127.0.0.1:6379 node scripts/verifyRedisFanout.js
 *   - Self-contained (starts ephemeral RESP2 broker): node scripts/verifyRedisFanout.js
 */
async function main() {
  const portA = Number.parseInt(process.env.PORT_A || '5001', 10);
  const portB = Number.parseInt(process.env.PORT_B || '5002', 10);

  let miniRedis = null;
  let redisUrl = process.env.REDIS_URL?.trim() || '';
  const mode = redisUrl ? 'external-redis' : 'self-contained-resp2';

  if (!redisUrl) {
    miniRedis = await startMiniRedisServer();
    redisUrl = miniRedis.url;
  }

  const adapterA = await createRedisAdapter({ redisUrl, instanceId: 'hub-5001' });
  const adapterB = await createRedisAdapter({ redisUrl, instanceId: 'hub-5002' });
  assert.equal(adapterA.enabled, true, 'Instance A Redis adapter failed to connect');
  assert.equal(adapterB.enabled, true, 'Instance B Redis adapter failed to connect');

  const serverA = http.createServer();
  const serverB = http.createServer();
  const hubA = createWsHub(serverA, {
    redisAdapter: adapterA,
    instanceId: 'hub-5001',
    findBallsSince: async () => [],
  });
  const hubB = createWsHub(serverB, {
    redisAdapter: adapterB,
    instanceId: 'hub-5002',
    findBallsSince: async () => [],
  });

  await Promise.all([
    new Promise((r) => serverA.listen(portA, '127.0.0.1', r)),
    new Promise((r) => serverB.listen(portB, '127.0.0.1', r)),
  ]);

  const wsA = new WebSocket(`ws://127.0.0.1:${portA}/ws?matchId=demo&since=0`);
  const wsB = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=demo&since=0`);
  const receivedA = [];
  const receivedB = [];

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
    await new Promise((r) => setTimeout(r, 100));

    const start = performance.now();
    hubB.publishBall('demo', {
      seq: 101,
      matchId: 'demo',
      ball: { seq: 101, innings: 1, over: 16, ballInOver: 5, isLegal: true, runs: 4, extras: 0, totalRuns: 4 },
    });

    await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('Timed out waiting for cross-instance ball')), 2000);
      const poll = setInterval(() => {
        if (receivedA.some((m) => m.type === 'ball' && m.seq === 101)) {
          clearInterval(poll);
          clearTimeout(deadline);
          resolve();
        }
      }, 10);
    });

    const elapsedMs = (performance.now() - start).toFixed(2);
    await new Promise((r) => setTimeout(r, 80));

    const aCount = receivedA.filter((m) => m.type === 'ball' && m.seq === 101).length;
    const bCount = receivedB.filter((m) => m.type === 'ball' && m.seq === 101).length;
    assert.equal(aCount, 1, `Expected 1 ball on Instance A, got ${aCount}`);
    assert.equal(bCount, 1, `Expected 1 ball on origin Instance B, got ${bCount}`);

    console.log(
      `[G1] PASS (${mode}) | Instance B (:${portB}) -> Instance A (:${portA}) | seq=101 | latency=${elapsedMs}ms | A=${aCount} B=${bCount} (0 duplicates)`
    );
  } finally {
    wsA.close();
    wsB.close();
    await hubA.close();
    await hubB.close();
    await Promise.all([
      new Promise((r) => serverA.close(r)),
      new Promise((r) => serverB.close(r)),
    ]);
    if (miniRedis) await miniRedis.close();
  }
}

main().catch((err) => {
  console.error('[G1] FAIL:', err.message);
  process.exit(1);
});
