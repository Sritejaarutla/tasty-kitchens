import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { HttpError } from '../lib/http.js';
import { User } from '../models/User.js';

const COOKIE = 'tasty_kitchens_session';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const options = () => ({ httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' });

export function startSession(res, user) {
  const token = jwt.sign({ v: user.tokenVersion }, config.jwtSecret, {
    subject: user.id,
    expiresIn: '7d',
  });
  res.cookie(COOKIE, token, { ...options(), maxAge: WEEK });
}

export const endSession = (res) => res.clearCookie(COOKIE, options());

/** Resolves the signed-in user from a raw Cookie header (HTTP and WebSocket). */
export async function userFromCookies(header = '') {
  const pair = header.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  if (!pair) return null;
  try {
    const { sub, v } = jwt.verify(pair.slice(COOKIE.length + 1), config.jwtSecret, {
      algorithms: ['HS256'],
    });
    return await User.findOne({ _id: sub, tokenVersion: v });
  } catch (err) {
    if (err instanceof jwt.JsonWebTokenError) return null;
    throw err;
  }
}

export async function loadUser(req, _res, next) {
  req.user = await userFromCookies(req.headers.cookie);
  next();
}

export function requireAuth(req, _res, next) {
  if (!req.user) throw new HttpError(401, 'Please sign in first');
  next();
}
