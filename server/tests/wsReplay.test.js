import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createWsHub } from '../src/services/wsHub.js';

function makeBall(seq, matchId = 'demo', runs = 1) {
  return {
    matchId,
    seq,
    innings: 1,
    over: Math.floor((seq - 1) / 6),
    ballInOver: ((seq - 1) % 6) + 1,
    isLegal: true,
    runs,
    extras: 0,
    totalRuns: runs,
    isWicket: false,
    wicketType: null,
    batsman: 'R. Sharma',
    bowler: 'M. Starc',
    commentary: `Ball ${seq}`,
    timestamp: new Date().toISOString(),
  };
}

async function startWsTestServer(hubOptions = {}) {
  const server = http.createServer((_req, res) => {
    res.writeHead(404);
    res.end();
  });
  const hub = createWsHub(server, {
    heartbeatMs: 60000,
    logger: { error() {}, log() {} },
    ...hubOptions,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}`;

  return {
    wsUrl,
    hub,
    async close() {
      await hub.close();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function connectCollector(url) {
  const ws = new WebSocket(url);
  const messages = [];
  const openPromise = new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const closePromise = new Promise((resolve) => {
    ws.once('close', (code, reason) => resolve({ code, reason: reason.toString() }));
  });

  ws.on('message', (data) => {
    messages.push(JSON.parse(data.toString()));
  });

  async function waitForCount(count, timeoutMs = 1500) {
    const deadline = Date.now() + timeoutMs;
    while (messages.length < count && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
    }
    return messages.slice(0, count);
  }

  return { ws, messages, openPromise, closePromise, waitForCount };
}

async function waitForZeroClients(hub, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (hub.getStats().totalClients > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 10));
  }
  return hub.getStats().totalClients;
}

test('WS /ws replays missed balls (seq > since) in ascending order before live frames with zero duplicates', async (t) => {
  // Intentionally unsorted to test defensive ascending replay sort.
  const stored = [makeBall(4), makeBall(1), makeBall(3), makeBall(2)];
  const srv = await startWsTestServer({
    findBallsSince: async (matchId, since) =>
      stored.filter((b) => b.matchId === matchId && b.seq > since),
  });
  t.after(() => srv.close());

  const client = connectCollector(`${srv.wsUrl}/ws?matchId=demo&since=2`);
  await client.openPromise;

  const replayed = await client.waitForCount(2);
  assert.deepEqual(
    replayed.map((m) => m.seq),
    [3, 4]
  );
  assert.ok(replayed.every((m) => m.type === 'ball' && m.isReplay === true));

  // Broadcast live frames including a duplicate seq=4 that MUST be suppressed.
  srv.hub.publishBall('demo', makeBall(4));
  srv.hub.publishBall('demo', makeBall(5));
  srv.hub.publishBall('demo', makeBall(6));

  const all = await client.waitForCount(4);
  assert.deepEqual(
    all.map((m) => m.seq),
    [3, 4, 5, 6]
  );
  assert.equal(all[2].isReplay, false);
  assert.equal(all[3].isReplay, false);

  client.ws.close();
  await client.closePromise;
  // Server-side close listener runs asynchronously after client receives close frame.
  assert.equal(await waitForZeroClients(srv.hub), 0);
});

test('WS replay-before-live buffers live balls arriving during DB read without gaps or duplicates', async (t) => {
  let resolveReplay;
  let replayStarted;
  const replayStartedPromise = new Promise((resolve) => {
    replayStarted = resolve;
  });

  const srv = await startWsTestServer({
    findBallsSince: async (_matchId, since) => {
      replayStarted();
      return new Promise((resolve) => {
        resolveReplay = () =>
          resolve([makeBall(2), makeBall(3), makeBall(4)].filter((b) => b.seq > since));
      });
    },
  });
  t.after(() => srv.close());

  const client = connectCollector(`${srv.wsUrl}/ws?matchId=demo&since=1`);
  await client.openPromise;
  await replayStartedPromise;

  // Fire live frames WHILE the DB replay query is still pending!
  srv.hub.publishBall('demo', makeBall(4)); // overlaps replay
  srv.hub.publishBall('demo', makeBall(5)); // brand new live ball
  srv.hub.publishBall('demo', makeBall(6)); // brand new live ball

  // Now complete the replay DB read.
  resolveReplay();

  const received = await client.waitForCount(5);
  assert.deepEqual(
    received.map((m) => m.seq),
    [2, 3, 4, 5, 6]
  );
  // First 3 came from replay, next 2 from pending live buffer.
  assert.deepEqual(
    received.map((m) => m.isReplay),
    [true, true, true, false, false]
  );

  client.ws.close();
  await client.closePromise;
});

test('WS fans out to 50 concurrent clients under 1s and isolates match rooms', async (t) => {
  const srv = await startWsTestServer({
    findBallsSince: async () => [],
  });
  t.after(() => srv.close());

  const clients = Array.from({ length: 50 }, () =>
    connectCollector(`${srv.wsUrl}/ws?matchId=demo&since=0`)
  );
  const otherRoom = connectCollector(`${srv.wsUrl}/ws?matchId=other&since=0`);

  await Promise.all([...clients.map((c) => c.openPromise), otherRoom.openPromise]);
  // Give replay tasks a tick to flip to live.
  await new Promise((r) => setTimeout(r, 40));

  const startedAt = Date.now();
  srv.hub.publishBall('demo', makeBall(1, 'demo', 6));

  const results = await Promise.all(clients.map((c) => c.waitForCount(1, 1000)));
  const elapsedMs = Date.now() - startedAt;

  assert.ok(elapsedMs < 1000, `Expected fan-out < 1000ms, got ${elapsedMs}ms`);
  assert.ok(results.every((msgs) => msgs.length === 1 && msgs[0].type === 'ball' && msgs[0].seq === 1));
  assert.equal(otherRoom.messages.length, 0);

  await Promise.all([...clients, otherRoom].map((c) => {
    c.ws.close();
    return c.closePromise;
  }));
  assert.equal(await waitForZeroClients(srv.hub), 0);
});

test('WS defaults missing/invalid query params safely and closes with 1011 on replay DB failure', async (t) => {
  const srvOk = await startWsTestServer({
    findBallsSince: async (matchId, since) =>
      matchId === 'demo' && since === 0 ? [makeBall(1)] : [],
  });
  t.after(() => srvOk.close());

  const defaultClient = connectCollector(`${srvOk.wsUrl}/ws?since=not-a-number`);
  await defaultClient.openPromise;
  const msgs = await defaultClient.waitForCount(1);
  assert.equal(msgs[0].matchId, 'demo');
  assert.equal(msgs[0].seq, 1);
  defaultClient.ws.close();
  await defaultClient.closePromise;

  const srvErr = await startWsTestServer({
    findBallsSince: async () => {
      throw new Error('Transient Mongo error');
    },
  });
  t.after(() => srvErr.close());

  const errClient = connectCollector(`${srvErr.wsUrl}/ws?matchId=demo&since=0`);
  const closed = await errClient.closePromise;
  assert.equal(closed.code, 1011);
});
