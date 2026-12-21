import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import {
  TEST_JWT_SECRET,
  createInMemoryMatchRepo,
  createInMemoryUserRepo,
  createSeededUsers,
  startTestServer,
} from './helpers.js';

async function login(baseUrl, email, password) {
  return fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}

test('POST /api/auth/signup creates a fan user, forces role="fan", hashes password, and returns token', async (t) => {
  const userRepo = createInMemoryUserRepo();
  const srv = await startTestServer({
    userRepo,
    matchRepo: createInMemoryMatchRepo(),
  });
  t.after(() => srv.close());

  const res = await fetch(`${srv.baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // Attempted privilege escalation must be ignored.
    body: JSON.stringify({
      name: 'Priya',
      email: '  Priya@Example.com ',
      password: 'StrongPassword123',
      role: 'admin',
    }),
  });

  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(typeof body.token, 'string');
  assert.ok(body.token.length > 20);
  assert.equal(body.user.email, 'priya@example.com');
  assert.equal(body.user.name, 'Priya');
  assert.equal(body.user.role, 'fan');
  assert.equal('passwordHash' in body.user, false);
  assert.equal('password' in body.user, false);

  // Verify stored password is a bcrypt hash (never plaintext).
  const stored = await userRepo.findByEmailWithPassword('priya@example.com');
  assert.notEqual(stored.passwordHash, 'StrongPassword123');
  assert.equal(await bcrypt.compare('StrongPassword123', stored.passwordHash), true);

  // Verify JWT payload matches server contract.
  const decoded = jwt.verify(body.token, TEST_JWT_SECRET);
  assert.equal(decoded.role, 'fan');
  assert.equal(decoded.email, 'priya@example.com');
});

test('POST /api/auth/signup rejects duplicate email with 409', async (t) => {
  const seeded = await createSeededUsers();
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(seeded),
    matchRepo: createInMemoryMatchRepo(),
  });
  t.after(() => srv.close());

  const res = await fetch(`${srv.baseUrl}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Duplicate Fan',
      email: 'FAN@krikbuzz.test',
      password: 'AnotherPassword123',
    }),
  });

  assert.equal(res.status, 409);
  const body = await res.json();
  assert.ok(body.error);
});

test('POST /api/auth/login returns token for valid creds and 401 for invalid creds', async (t) => {
  const seeded = await createSeededUsers();
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(seeded),
    matchRepo: createInMemoryMatchRepo(),
  });
  t.after(() => srv.close());

  const okRes = await login(srv.baseUrl, 'fan@krikbuzz.test', 'FanSecret!1');
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.equal(typeof okBody.token, 'string');
  assert.deepEqual(okBody.user, {
    id: 'fan-user-1',
    name: 'Demo Fan',
    email: 'fan@krikbuzz.test',
    role: 'fan',
  });

  const wrongPass = await login(srv.baseUrl, 'fan@krikbuzz.test', 'wrong-password');
  assert.equal(wrongPass.status, 401);

  const unknownEmail = await login(srv.baseUrl, 'nobody@krikbuzz.test', 'FanSecret!1');
  assert.equal(unknownEmail.status, 401);
});

test('POST /api/matches/:id/simulate enforces 401 unauth, 403 fan, 200 admin', async (t) => {
  const seeded = await createSeededUsers();
  const srv = await startTestServer({
    userRepo: createInMemoryUserRepo(seeded),
    matchRepo: createInMemoryMatchRepo(),
  });
  t.after(() => srv.close());

  // 1. Unauthenticated request → 401
  const noAuth = await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
  });
  assert.equal(noAuth.status, 401);

  // 2. Malformed / invalid token → 401
  const badAuth = await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { Authorization: 'Bearer not-a-valid-jwt' },
  });
  assert.equal(badAuth.status, 401);

  // 3. Fan role → 403
  const fanLogin = await (await login(srv.baseUrl, 'fan@krikbuzz.test', 'FanSecret!1')).json();
  const fanSim = await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanLogin.token}` },
  });
  assert.equal(fanSim.status, 403);

  // 4. Admin role → 200 allowed
  const adminLogin = await (
    await login(srv.baseUrl, 'admin@krikbuzz.test', 'AdminSecret!1')
  ).json();
  const adminSim = await fetch(`${srv.baseUrl}/api/matches/demo/simulate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminLogin.token}` },
  });
  assert.equal(adminSim.status, 200);
  const simBody = await adminSim.json();
  assert.equal(simBody.matchId, 'demo');
  assert.equal(simBody.requestedBy.role, 'admin');
});
