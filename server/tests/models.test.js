import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Ball,
  ChatMessage,
  Match,
  PREDICTION_BUCKETS,
  Prediction,
  User,
} from '../src/models/index.js';

function hasIndex(model, expectedSpec, expectedOptions = {}) {
  const indexes = model.schema.indexes();
  return indexes.some(([spec, opts = {}]) => {
    const specMatch = JSON.stringify(spec) === JSON.stringify(expectedSpec);
    const optionsMatch = Object.entries(expectedOptions).every(
      ([key, value]) => opts[key] === value
    );
    return specMatch && optionsMatch;
  });
}

test('User schema enforces unique normalized email, default fan role, and hides passwordHash', () => {
  assert.equal(hasIndex(User, { email: 1 }, { unique: true }), true);
  assert.equal(User.schema.path('role').options.default, 'fan');
  assert.equal(User.schema.path('passwordHash').options.select, false);

  const doc = new User({
    name: 'Test Fan',
    email: '  TEST@Example.com ',
    passwordHash: 'hashed-secret',
  });
  assert.equal(doc.email, 'test@example.com');
  assert.equal(doc.role, 'fan');

  const json = doc.toJSON();
  assert.equal('passwordHash' in json, false);
  assert.equal(typeof json.id, 'string');
});

test('Match schema enforces unique matchId and expected defaults', () => {
  assert.equal(hasIndex(Match, { matchId: 1 }, { unique: true }), true);

  const doc = new Match({
    matchId: 'demo',
    title: 'IND vs AUS',
    teamA: 'IND',
    teamB: 'AUS',
  });
  assert.equal(doc.status, 'live');
  assert.equal(doc.currentInnings, 1);
  assert.equal(doc.currentOver, 0);
  assert.equal(doc.lastSeq, 0);
  assert.equal(doc.oversLimit, 20);
});

test('Ball schema enforces compound unique index { matchId: 1, seq: 1 }', () => {
  assert.equal(hasIndex(Ball, { matchId: 1, seq: 1 }, { unique: true }), true);
  assert.equal(Ball.schema.path('commentary').options.default, '');
});

test('Prediction schema enforces compound unique index { matchId: 1, userId: 1, innings: 1, over: 1 }', () => {
  assert.equal(
    hasIndex(Prediction, { matchId: 1, userId: 1, innings: 1, over: 1 }, { unique: true }),
    true
  );
  assert.deepEqual(PREDICTION_BUCKETS, ['0-5', '6-10', '11+']);
  assert.equal(Prediction.schema.path('pointsAwarded').options.default, null);
});

test('ChatMessage schema enforces { matchId: 1, createdAt: -1 } index', () => {
  assert.equal(hasIndex(ChatMessage, { matchId: 1, createdAt: -1 }), true);
});
