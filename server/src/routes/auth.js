import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/User.js';

const BCRYPT_SALT_ROUNDS = 10;

// Zod strips unknown fields by default, so any client-sent "role" is discarded.
const signupSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100, 'Name is too long'),
  email: z.string().trim().email('Valid email is required').transform((v) => v.toLowerCase()),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Password is required').max(128),
});

function formatPublicUser(user) {
  return {
    id: String(user.id ?? user._id),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

function signAuthToken(user, jwtSecret, jwtExpiresIn) {
  return jwt.sign(
    {
      sub: String(user.id ?? user._id),
      email: user.email,
      name: user.name,
      role: user.role,
    },
    jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn: jwtExpiresIn,
    }
  );
}

/**
 * Default Mongoose-backed user repository. Tests may inject an in-memory implementation.
 */
export function createMongooseUserRepo(UserModel = User) {
  return {
    async findByEmailWithPassword(email) {
      return UserModel.findOne({ email }).select('+passwordHash').exec();
    },
    async findByEmail(email) {
      return UserModel.findOne({ email }).exec();
    },
    async createUser({ name, email, passwordHash, role }) {
      return UserModel.create({ name, email, passwordHash, role });
    },
  };
}

export function createAuthRouter({
  jwtSecret,
  jwtExpiresIn = '7d',
  userRepo = createMongooseUserRepo(),
}) {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const { name, email, password } = signupSchema.parse(req.body);

      const existing = await userRepo.findByEmail(email);
      if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists' });
      }

      const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
      // Security invariant: public signup ALWAYS assigns role "fan".
      const user = await userRepo.createUser({
        name,
        email,
        passwordHash,
        role: 'fan',
      });

      const publicUser = formatPublicUser(user);
      const token = signAuthToken(publicUser, jwtSecret, jwtExpiresIn);

      return res.status(201).json({ token, user: publicUser });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const { email, password } = loginSchema.parse(req.body);

      const user = await userRepo.findByEmailWithPassword(email);
      if (!user || !user.passwordHash) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const isValid = await bcrypt.compare(password, user.passwordHash);
      if (!isValid) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const publicUser = formatPublicUser(user);
      const token = signAuthToken(publicUser, jwtSecret, jwtExpiresIn);

      return res.status(200).json({ token, user: publicUser });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
