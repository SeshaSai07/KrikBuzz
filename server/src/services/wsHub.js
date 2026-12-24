import { WebSocket, WebSocketServer } from 'ws';
import { Ball } from '../models/Ball.js';

const DEFAULT_HEARTBEAT_MS = 30000;
const DEFAULT_WS_PATH = '/ws';

function parseSince(rawSince) {
  if (rawSince === null || rawSince === undefined || rawSince === '') {
    return 0;
  }
  const str = String(rawSince).trim();
  if (!/^\d+$/.test(str)) {
    return 0;
  }
  const parsed = Number.parseInt(str, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function parseConnectionParams(requestUrl) {
  const url = new URL(requestUrl || '/', 'http://localhost');
  const matchId = url.searchParams.get('matchId')?.trim() || 'demo';
  const since = parseSince(url.searchParams.get('since'));
  return { pathname: url.pathname, matchId, since };
}

function sanitizeBall(ball) {
  if (!ball || typeof ball !== 'object') {
    return {};
  }
  const plain = typeof ball.toJSON === 'function' ? ball.toJSON() : { ...ball };
  delete plain._id;
  delete plain.__v;
  return plain;
}

function buildBallWireFrame({ matchId, payload, isReplay }) {
  const rawBall = payload?.ball ? sanitizeBall(payload.ball) : sanitizeBall(payload);
  const seq = Number(payload?.seq ?? rawBall.seq);
  const scoreboard = payload?.scoreboard ?? null;

  return {
    ...rawBall,
    type: 'ball',
    seq,
    matchId: payload?.matchId ?? rawBall.matchId ?? matchId,
    ball: rawBall,
    ...(scoreboard !== null ? { scoreboard } : {}),
    isReplay: Boolean(isReplay),
  };
}

async function defaultFindBallsSince(matchId, since) {
  return Ball.find({ matchId, seq: { $gt: since } })
    .sort({ seq: 1 })
    .lean();
}

/**
 * Native WebSocket hub mounted on an existing HTTP server at `/ws?matchId=<id>&since=<seq>`.
 *
 * Replay-Before-Live Protocol (zero missed balls, zero duplicates, strict ascending seq):
 * 1. Register client immediately in `replaying` state with a temporary `pending` queue.
 * 2. Read all stored deliveries with `seq > since` sorted ascending.
 * 3. Flush replayed balls with `seq > lastSentSeq`, advancing `lastSentSeq`.
 * 4. Drain `pending` live frames captured during the DB read (skipping `seq <= lastSentSeq`).
 * 5. Switch client to `live` state for direct sub-second fan-out.
 */
export function createWsHub(httpServer, options = {}) {
  const {
    path = DEFAULT_WS_PATH,
    heartbeatMs = DEFAULT_HEARTBEAT_MS,
    findBallsSince = defaultFindBallsSince,
    publisher = null,
    logger = console,
  } = options;

  const wss = new WebSocketServer({ noServer: true });
  /** @type {Map<string, Set<object>>} */
  const rooms = new Map();

  function addClientToRoom(clientState) {
    let room = rooms.get(clientState.matchId);
    if (!room) {
      room = new Set();
      rooms.set(clientState.matchId, room);
    }
    room.add(clientState);
  }

  function removeClient(clientState) {
    clientState.closed = true;
    const room = rooms.get(clientState.matchId);
    if (!room) return;
    room.delete(clientState);
    if (room.size === 0) {
      rooms.delete(clientState.matchId);
    }
  }

  function safeSendBall(clientState, frame) {
    if (clientState.closed || clientState.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    const seq = Number(frame.seq);
    if (!Number.isInteger(seq) || seq <= clientState.lastSentSeq) {
      return false;
    }

    // Advance lastSentSeq synchronously before ws.send so concurrent flushes cannot duplicate.
    clientState.lastSentSeq = seq;
    try {
      clientState.ws.send(JSON.stringify(frame), (err) => {
        if (err) {
          removeClient(clientState);
        }
      });
      return true;
    } catch {
      removeClient(clientState);
      return false;
    }
  }

  async function runReplayThenGoLive(clientState, since) {
    try {
      const replayed = await findBallsSince(clientState.matchId, since);
      if (clientState.closed || clientState.ws.readyState !== WebSocket.OPEN) {
        return;
      }

      // Defensive ascending sort in case a custom store returns unordered docs.
      const ordered = [...replayed].sort((a, b) => Number(a.seq) - Number(b.seq));
      for (const ball of ordered) {
        const frame = buildBallWireFrame({
          matchId: clientState.matchId,
          payload: ball,
          isReplay: true,
        });
        safeSendBall(clientState, frame);
      }

      // Drain live frames buffered while replay DB query was in flight.
      while (clientState.pending.length > 0 && !clientState.closed) {
        const queuedFrame = clientState.pending.shift();
        safeSendBall(clientState, queuedFrame);
      }

      clientState.state = 'live';
    } catch (error) {
      logger.error(`[wsHub] Replay failed for match "${clientState.matchId}": ${error.message}`);
      removeClient(clientState);
      if (clientState.ws.readyState === WebSocket.OPEN) {
        // Close with 1011 so clients reconnect cleanly with since=<lastSeq> (zero gap invariant).
        clientState.ws.close(1011, 'Replay query failed');
      }
    }
  }

  function handleUpgrade(request, socket, head) {
    let params;
    try {
      params = parseConnectionParams(request.url);
    } catch {
      socket.destroy();
      return;
    }

    if (params.pathname !== path) {
      if (httpServer.listenerCount('upgrade') <= 1) {
        socket.destroy();
      }
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request, params);
    });
  }

  wss.on('connection', (ws, _request, params) => {
    const { matchId, since } = params ?? parseConnectionParams('/');
    const clientState = {
      ws,
      matchId,
      state: 'replaying',
      pending: [],
      lastSentSeq: since,
      isAlive: true,
      closed: false,
    };

    // Register BEFORE awaiting DB replay so no live frame is lost in the race window.
    addClientToRoom(clientState);

    ws.on('pong', () => {
      clientState.isAlive = true;
    });
    ws.on('close', () => removeClient(clientState));
    ws.on('error', () => removeClient(clientState));

    void runReplayThenGoLive(clientState, since);
  });

  httpServer.on('upgrade', handleUpgrade);

  // Heartbeat loop detects half-open / dead mobile connections and frees memory.
  const heartbeatInterval = setInterval(() => {
    for (const room of rooms.values()) {
      for (const clientState of [...room]) {
        if (!clientState.isAlive) {
          removeClient(clientState);
          clientState.ws.terminate();
          continue;
        }
        clientState.isAlive = false;
        if (clientState.ws.readyState === WebSocket.OPEN) {
          try {
            clientState.ws.ping();
          } catch {
            removeClient(clientState);
            clientState.ws.terminate();
          }
        }
      }
    }
  }, heartbeatMs);
  if (typeof heartbeatInterval.unref === 'function') {
    heartbeatInterval.unref();
  }

  function broadcastBall(matchId, payload) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) {
      return 0;
    }

    const frame = buildBallWireFrame({ matchId, payload, isReplay: false });
    if (!Number.isInteger(frame.seq)) {
      logger.error(`[wsHub] Dropping broadcast without integer seq for match "${matchId}"`);
      return 0;
    }

    let delivered = 0;
    for (const clientState of [...room]) {
      if (clientState.closed) continue;
      if (clientState.state === 'replaying') {
        clientState.pending.push(frame);
      } else if (safeSendBall(clientState, frame)) {
        delivered += 1;
      }
    }
    return delivered;
  }

  function broadcastEvent(matchId, eventFrame) {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) {
      return 0;
    }

    const serialized = JSON.stringify(eventFrame);
    let delivered = 0;
    for (const clientState of [...room]) {
      if (clientState.closed || clientState.ws.readyState !== WebSocket.OPEN) {
        continue;
      }
      try {
        clientState.ws.send(serialized, (err) => {
          if (err) {
            removeClient(clientState);
          }
        });
        delivered += 1;
      } catch {
        removeClient(clientState);
      }
    }
    return delivered;
  }

  function broadcastChat(matchId, message) {
    return broadcastEvent(matchId, {
      type: 'chat',
      matchId,
      message,
    });
  }

  function broadcastLeaderboard(matchId, leaderboard) {
    return broadcastEvent(matchId, {
      type: 'leaderboard',
      matchId,
      leaderboard,
    });
  }

  function broadcastCommentary(matchId, seq, commentary) {
    return broadcastEvent(matchId, {
      type: 'commentary',
      matchId,
      seq,
      commentary,
    });
  }

  function broadcastLiveUpdate(matchId, update) {
    return broadcastEvent(matchId, {
      type: 'live_update',
      matchId,
      update,
    });
  }

  /**
   * G1 scaling hook: defaults to local in-memory room fan-out.
   * On Day 5, a Redis Pub/Sub publisher can be injected here without altering rooms logic.
   */
  function publishBall(matchId, payload) {
    if (typeof publisher === 'function') {
      return publisher(matchId, payload);
    }
    return broadcastBall(matchId, payload);
  }

  function getStats() {
    let totalClients = 0;
    const perMatch = {};
    for (const [matchId, room] of rooms.entries()) {
      perMatch[matchId] = room.size;
      totalClients += room.size;
    }
    return { rooms: rooms.size, totalClients, perMatch };
  }

  async function close() {
    clearInterval(heartbeatInterval);
    httpServer.off('upgrade', handleUpgrade);

    for (const room of rooms.values()) {
      for (const clientState of [...room]) {
        removeClient(clientState);
        clientState.ws.terminate();
      }
    }
    rooms.clear();

    await new Promise((resolve) => {
      wss.close(() => resolve());
    });
  }

  return {
    broadcastBall,
    broadcastChat,
    broadcastLeaderboard,
    broadcastCommentary,
    broadcastLiveUpdate,
    publishBall,
    getStats,
    close,
  };
}
