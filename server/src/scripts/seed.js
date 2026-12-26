import bcrypt from 'bcryptjs';
import { loadEnv } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import {
  AskQuery,
  Ball,
  ChatMessage,
  InningsSummary,
  Match,
  Prediction,
  User,
} from '../models/index.js';

const BCRYPT_SALT_ROUNDS = 10;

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

function resolveSeedAccounts(isProduction) {
  const adminEmail = process.env.ADMIN_SEED_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_SEED_PASSWORD;
  const adminName = process.env.ADMIN_SEED_NAME?.trim() || 'Match Admin';

  const fanEmail = process.env.FAN_SEED_EMAIL?.trim().toLowerCase();
  const fanPassword = process.env.FAN_SEED_PASSWORD;
  const fanName = process.env.FAN_SEED_NAME?.trim() || 'Demo Fan';

  if (isProduction && (!adminEmail || !adminPassword)) {
    throw new Error(
      'In production, ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD must be explicitly set before running the seed script.'
    );
  }

  return [
    {
      name: adminName,
      email: adminEmail || 'admin@krikbuzz.local',
      password: adminPassword || 'Admin@12345',
      role: 'admin',
    },
    {
      name: fanName,
      email: fanEmail || 'fan@krikbuzz.local',
      password: fanPassword || 'Fan@12345',
      role: 'fan',
    },
  ];
}

async function ensureDemoMatch() {
  const result = await Match.updateOne(
    { matchId: DEMO_MATCH.matchId },
    // Pass a shallow copy because Mongoose mutates $setOnInsert to attach __v on upsert.
    { $setOnInsert: { ...DEMO_MATCH } },
    { upsert: true }
  );

  if (result.upsertedCount > 0) {
    console.log(`[seed] Created match "${DEMO_MATCH.matchId}"`);
  } else {
    console.log(`[seed] Match "${DEMO_MATCH.matchId}" already exists (skipped)`);
  }
}

async function ensureUser({ name, email, password, role }) {
  const existing = await User.findOne({ email }).exec();
  if (existing) {
    console.log(`[seed] User "${email}" (${existing.role}) already exists (skipped)`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  await User.create({ name, email, passwordHash, role });
  console.log(`[seed] Created user "${email}" with role "${role}"`);
}

async function runSeed() {
  const env = loadEnv({ requireDb: true });
  const accounts = resolveSeedAccounts(env.isProduction);

  await connectDB(env.mongoUri);

  try {
    // Ensure all Day 1 integrity indexes exist immediately in MongoDB before upserting records.
    await Promise.all([
      User.syncIndexes(),
      Match.syncIndexes(),
      Ball.syncIndexes(),
      Prediction.syncIndexes(),
      ChatMessage.syncIndexes(),
      InningsSummary.syncIndexes(),
      AskQuery.syncIndexes(),
    ]);

    await ensureDemoMatch();
    for (const account of accounts) {
      await ensureUser(account);
    }

    console.log('[seed] Idempotent seed completed successfully.');
  } finally {
    await disconnectDB();
  }
}

runSeed().catch((error) => {
  console.error('[seed] Seed failed:', error.message);
  process.exit(1);
});
