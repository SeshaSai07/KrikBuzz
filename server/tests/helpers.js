import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';

export const TEST_JWT_SECRET = 'test-only-secret-key-for-krikbuzz-day1-suite-32bytes';

export function createInMemoryUserRepo(initialUsers = []) {
  const users = new Map();

  for (const user of initialUsers) {
    users.set(user.email.toLowerCase(), { ...user });
  }

  return {
    users,
    async findByEmail(email) {
      const user = users.get(email.toLowerCase());
      if (!user) return null;
      const { passwordHash: _omit, ...publicUser } = user;
      return publicUser;
    },
    async findByEmailWithPassword(email) {
      const user = users.get(email.toLowerCase());
      return user ? { ...user } : null;
    },
    async createUser({ name, email, passwordHash, role }) {
      const normalized = email.toLowerCase();
      if (users.has(normalized)) {
        const err = new Error('Duplicate key');
        err.code = 11000;
        throw err;
      }
      const record = {
        id: crypto.randomUUID(),
        name,
        email: normalized,
        passwordHash,
        role,
        createdAt: new Date(),
      };
      users.set(normalized, record);
      const { passwordHash: _omit, ...publicUser } = record;
      return publicUser;
    },
  };
}

export function createInMemoryMatchRepo({ matches = [], balls = [] } = {}) {
  return {
    async listMatches() {
      return matches.map((m) => ({ ...m }));
    },
    async findBallsSince(matchId, since) {
      return balls
        .filter((b) => b.matchId === matchId && b.seq > since)
        .sort((a, b) => a.seq - b.seq)
        .map((b) => ({ ...b }));
    },
  };
}

export async function createSeededUsers() {
  const [adminHash, fanHash] = await Promise.all([
    bcrypt.hash('AdminSecret!1', 4),
    bcrypt.hash('FanSecret!1', 4),
  ]);

  return [
    {
      id: 'admin-user-1',
      name: 'Match Admin',
      email: 'admin@krikbuzz.test',
      passwordHash: adminHash,
      role: 'admin',
    },
    {
      id: 'fan-user-1',
      name: 'Demo Fan',
      email: 'fan@krikbuzz.test',
      passwordHash: fanHash,
      role: 'fan',
    },
  ];
}

export async function startTestServer(appOptions = {}) {
  const app = createApp({
    jwtSecret: TEST_JWT_SECRET,
    corsOrigins: ['http://localhost:5173'],
    logger: { error() {}, log() {} },
    ...appOptions,
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    async close() {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    },
  };
}
