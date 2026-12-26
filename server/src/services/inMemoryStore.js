import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { BUCKETS, calculatePoints } from './scoring.js';

const DEMO_MATCH = Object.freeze({
  matchId: 'demo',
  title: 'India vs Australia — Demo T20',
  teamA: 'IND',
  teamB: 'AUS',
  status: 'live',
  currentInnings: 1,
  currentOver: 0,
  lastSeq: 0,
  oversLimit: 20,
});

function duplicateKeyError(message = 'Duplicate key') {
  const err = new Error(message);
  err.code = 11000;
  return err;
}

/**
 * Ephemeral in-memory fallback store used only when MongoDB is unavailable.
 * Preserves the exact repository/store contracts for auth, matches, balls,
 * predictions, leaderboard, chat, simulator, and WebSocket replay hub.
 */
export async function createInMemoryStore({ isProduction = false } = {}) {
  const usersByEmail = new Map();
  const usersById = new Map();
  const matchesById = new Map();
  const ballsByMatch = new Map();
  const predictions = [];
  const predictionKeys = new Set();
  const chatMessages = [];
  const askQueries = [];
  const summariesByKey = new Map();

  matchesById.set(DEMO_MATCH.matchId, { ...DEMO_MATCH, createdAt: new Date() });
  ballsByMatch.set(DEMO_MATCH.matchId, []);

  async function seedUser({ name, email, password, role }) {
    const normalized = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 10);
    const record = {
      id: crypto.randomUUID(),
      name: name.trim(),
      email: normalized,
      passwordHash,
      role,
      createdAt: new Date(),
    };
    usersByEmail.set(normalized, record);
    usersById.set(record.id, record);
  }

  if (!isProduction) {
    await seedUser({
      name: process.env.ADMIN_SEED_NAME?.trim() || 'Match Admin',
      email: process.env.ADMIN_SEED_EMAIL?.trim() || 'admin@krikbuzz.local',
      password: process.env.ADMIN_SEED_PASSWORD || 'Admin@12345',
      role: 'admin',
    });
    await seedUser({
      name: process.env.FAN_SEED_NAME?.trim() || 'Demo Fan',
      email: process.env.FAN_SEED_EMAIL?.trim() || 'fan@krikbuzz.local',
      password: process.env.FAN_SEED_PASSWORD || 'Fan@12345',
      role: 'fan',
    });
  }

  function getMatchBalls(matchId) {
    let list = ballsByMatch.get(matchId);
    if (!list) {
      list = [];
      ballsByMatch.set(matchId, list);
    }
    return list;
  }

  const userRepo = {
    async findByEmail(email) {
      const user = usersByEmail.get(String(email).toLowerCase());
      if (!user) return null;
      const { passwordHash: _omit, ...publicUser } = user;
      return { ...publicUser };
    },
    async findByEmailWithPassword(email) {
      const user = usersByEmail.get(String(email).toLowerCase());
      return user ? { ...user } : null;
    },
    async createUser({ name, email, passwordHash, role }) {
      const normalized = String(email).toLowerCase();
      if (usersByEmail.has(normalized)) {
        throw duplicateKeyError('An account with this email already exists');
      }
      const record = {
        id: crypto.randomUUID(),
        name,
        email: normalized,
        passwordHash,
        role,
        createdAt: new Date(),
      };
      usersByEmail.set(normalized, record);
      usersById.set(record.id, record);
      const { passwordHash: _omit, ...publicUser } = record;
      return { ...publicUser };
    },
  };

  const matchRepo = {
    async listMatches() {
      return [...matchesById.values()]
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((m) => ({ ...m }));
    },
    async findMatchById(matchId) {
      const match = matchesById.get(matchId);
      return match ? { ...match } : null;
    },
    async findBallsSince(matchId, since = 0) {
      return getMatchBalls(matchId)
        .filter((b) => b.seq > since)
        .sort((a, b) => a.seq - b.seq)
        .map((b) => ({ ...b }));
    },
  };

  const simulatorStore = {
    async allocateNextSeq(matchId) {
      const match = matchesById.get(matchId);
      if (!match) return null;
      match.lastSeq += 1;
      return { ...match };
    },
    async findBallsByMatch(matchId) {
      return getMatchBalls(matchId)
        .sort((a, b) => a.seq - b.seq)
        .map((b) => ({ ...b }));
    },
    async insertBall(ballDoc) {
      const list = getMatchBalls(ballDoc.matchId);
      if (list.some((b) => b.seq === ballDoc.seq)) {
        throw duplicateKeyError(`Duplicate ball seq ${ballDoc.seq}`);
      }
      const saved = { ...ballDoc };
      list.push(saved);
      return { ...saved };
    },
    async updateMatchProgress(matchId, { status, currentInnings, currentOver }) {
      const match = matchesById.get(matchId);
      if (!match) return;
      match.status = status;
      match.currentInnings = currentInnings;
      match.currentOver = currentOver;
    },
    async updateBallCommentary(matchId, seq, commentary) {
      const ball = getMatchBalls(matchId).find((b) => b.seq === seq);
      if (ball) {
        ball.commentary = commentary;
      }
    },
  };

  const predictionRepo = {
    async createPrediction({ matchId, userId, innings, over, bucket }) {
      const key = `${matchId}:${userId}:${innings}:${over}`;
      if (predictionKeys.has(key)) {
        throw duplicateKeyError('Already predicted for this over');
      }
      predictionKeys.add(key);
      const record = {
        id: crypto.randomUUID(),
        matchId,
        userId: String(userId),
        innings,
        over,
        bucket,
        pointsAwarded: null,
        scoredAt: null,
        createdAt: new Date(),
      };
      predictions.push(record);
      return { ...record };
    },
  };

  const scoringDeps = {
    async findBallsByMatch(matchId) {
      return simulatorStore.findBallsByMatch(matchId);
    },
    async scoreUnscoredPredictions({ matchId, innings, over, actualBucket, scoredAt }) {
      let updatedCount = 0;
      for (const pred of predictions) {
        if (
          pred.matchId === matchId &&
          pred.innings === innings &&
          pred.over === over &&
          pred.pointsAwarded === null &&
          BUCKETS.includes(pred.bucket)
        ) {
          pred.pointsAwarded = calculatePoints(pred.bucket, actualBucket);
          pred.scoredAt = scoredAt;
          updatedCount += 1;
        }
      }
      return updatedCount;
    },
    async aggregateLeaderboard(matchId) {
      const statsByUser = new Map();
      for (const pred of predictions) {
        if (pred.matchId !== matchId || pred.pointsAwarded === null) continue;
        const entry = statsByUser.get(pred.userId) ?? {
          userId: pred.userId,
          name: usersById.get(pred.userId)?.name || 'Fan',
          points: 0,
          correctCount: 0,
        };
        entry.points += pred.pointsAwarded;
        if (pred.pointsAwarded === 10) {
          entry.correctCount += 1;
        }
        statsByUser.set(pred.userId, entry);
      }
      return [...statsByUser.values()].sort(
        (a, b) =>
          b.points - a.points ||
          b.correctCount - a.correctCount ||
          a.name.localeCompare(b.name)
      );
    },
  };

  const chatRepo = {
    async createMessage({ matchId, userId, userName, text }) {
      const record = {
        id: crypto.randomUUID(),
        matchId,
        userId: String(userId),
        userName,
        text,
        createdAt: new Date().toISOString(),
      };
      chatMessages.push(record);
      return { ...record };
    },
  };

  const summaryRepo = {
    async findByMatch(matchId) {
      return [...summariesByKey.values()]
        .filter((s) => s.matchId === matchId)
        .sort((a, b) => a.innings - b.innings)
        .map((s) => ({ ...s, highlights: [...s.highlights] }));
    },
    async findByMatchAndInnings(matchId, innings) {
      const item = summariesByKey.get(`${matchId}:${innings}`);
      return item ? { ...item, highlights: [...item.highlights] } : null;
    },
    async saveSummary(doc) {
      const key = `${doc.matchId}:${doc.innings}`;
      if (summariesByKey.has(key)) {
        throw duplicateKeyError(`Summary already exists for ${key}`);
      }
      const saved = {
        ...doc,
        highlights: [...doc.highlights],
        createdAt: doc.createdAt instanceof Date ? doc.createdAt : new Date(),
      };
      summariesByKey.set(key, saved);
      return { ...saved, highlights: [...saved.highlights] };
    },
  };

  return {
    userRepo,
    matchRepo,
    simulatorStore,
    predictionRepo,
    scoringDeps,
    chatRepo,
    askRepo: {
      async createAskQuery({ matchId, userId = null, question, answer, isRefusal = false }) {
        const record = {
          id: crypto.randomUUID(),
          matchId,
          userId: userId ? String(userId) : null,
          question,
          answer,
          isRefusal: Boolean(isRefusal),
          createdAt: new Date().toISOString(),
        };
        askQueries.push(record);
        return { ...record };
      },
      async listByMatch(matchId) {
        return askQueries
          .filter((q) => q.matchId === matchId)
          .slice()
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
    },
    summaryRepo,
    findBallsSince: (matchId, since) => matchRepo.findBallsSince(matchId, since),
    updateBallCommentary: (matchId, seq, commentary) =>
      simulatorStore.updateBallCommentary(matchId, seq, commentary),
  };
}
