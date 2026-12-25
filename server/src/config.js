import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Variables that are already set win over the file. Tests never read it.
const file = fileURLToPath(new URL('../../.env', import.meta.url));
if (!process.env.VITEST && existsSync(file)) process.loadEnvFile(file);

const env = process.env;
const production = env.NODE_ENV === 'production';
const demo = env.DEMO_MODE === 'true';

// A real deployment must bring its own secret. Demo and development get a
// random one per start, so there is never a known default to forge tokens with.
if (production && !demo && (env.JWT_SECRET ?? '').length < 32) {
  throw new Error('Set JWT_SECRET to a random string of at least 32 characters');
}

export const config = {
  production,
  demo,
  port: Number(env.PORT) || 4100,
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tasty_kitchens',
  jwtSecret: env.JWT_SECRET || randomBytes(32).toString('hex'),
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : production,
  trustProxy: Number(env.TRUST_PROXY) || 0,
  appUrl: env.APP_URL || `http://localhost:${Number(env.PORT) || 4100}`,
  stripeKey: env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
  // Moves orders along by itself, so tracking can be seen without a kitchen and a rider.
  simulateDelivery: env.SIMULATE_DELIVERY ? env.SIMULATE_DELIVERY === 'true' : demo,
};
