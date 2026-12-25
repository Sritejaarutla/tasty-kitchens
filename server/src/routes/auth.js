import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { HttpError, parse } from '../lib/http.js';
import { endSession, startSession } from '../middleware/auth.js';
import { User } from '../models/User.js';

const email = z.email('Enter a valid email').max(200).transform((v) => v.toLowerCase());
// bcrypt only reads the first 72 bytes, so longer passwords are refused.
const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Use at most 72 characters');
const registerBody = z.object({ name: z.string().trim().min(1, 'Enter your name').max(60), email, password });
const loginBody = z.object({ email, password: z.string().min(1, 'Enter your password').max(200) });

// Compared against when the email is unknown, so both cases take the same time.
const decoy = bcrypt.hashSync('no-such-account', 10);

export function authRoutes() {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    message: { error: 'Too many attempts. Try again in 15 minutes.' },
  });

  router.post('/register', limiter, async (req, res) => {
    const body = parse(registerBody, req.body);
    if (await User.exists({ email: body.email })) {
      throw new HttpError(409, 'An account with this email already exists');
    }
    const user = await User.create({
      name: body.name,
      email: body.email,
      passwordHash: await bcrypt.hash(body.password, 10),
    });
    startSession(res, user);
    res.status(201).json({ user: user.toPublic() });
  });

  router.post('/login', limiter, async (req, res) => {
    const body = parse(loginBody, req.body);
    const user = await User.findOne({ email: body.email }).select('+passwordHash');
    const ok = await bcrypt.compare(body.password, user?.passwordHash || decoy);
    if (!ok || !user?.passwordHash) throw new HttpError(401, 'Email or password is incorrect');
    startSession(res, user);
    res.json({ user: user.toPublic() });
  });

  router.post('/logout', (_req, res) => {
    endSession(res);
    res.status(204).end();
  });

  router.get('/me', (req, res) => res.json({ user: req.user?.toPublic() ?? null }));
  return router;
}
