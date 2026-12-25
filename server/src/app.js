import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { errorHandler, HttpError } from './lib/http.js';
import { loadUser } from './middleware/auth.js';
import { authRoutes } from './routes/auth.js';
import { kitchenRoutes } from './routes/kitchen.js';
import { cardPayments, orderRoutes } from './routes/orders.js';
import { paymentRoutes } from './routes/payments.js';
import { restaurantRoutes } from './routes/restaurants.js';

const client = fileURLToPath(new URL('../../client/dist', import.meta.url));

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.use(
    helmet({
      strictTransportSecurity: config.cookieSecure,
      contentSecurityPolicy: { directives: config.cookieSecure ? {} : { upgradeInsecureRequests: null } },
    }),
  );

  const api = express.Router();
  api.use('/payments', paymentRoutes()); // before the JSON parser: needs the raw body
  api.use(express.json({ limit: '50kb' }), loadUser);
  api.get('/health', (_req, res) => res.json({ ok: true }));
  api.get('/config', (_req, res) => res.json({ demo: config.demo, card: cardPayments() }));
  api.use('/auth', authRoutes());
  api.use('/restaurants', restaurantRoutes());
  api.use('/orders', orderRoutes());
  api.use('/kitchen', kitchenRoutes());
  api.use(() => {
    throw new HttpError(404, 'Not found');
  });
  app.use('/api', api);

  if (existsSync(client)) {
    app.use('/assets', express.static(`${client}/assets`, { immutable: true, maxAge: '1y', fallthrough: false }));
    app.use(express.static(client));
    app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: client }));
  }
  app.use(errorHandler);
  return app;
}
