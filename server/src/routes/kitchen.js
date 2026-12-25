import { Router } from 'express';
import { z } from 'zod';
import { HttpError, objectId, parse } from '../lib/http.js';
import { advance } from '../lib/orders.js';
import { requireAuth } from '../middleware/auth.js';
import { Order, STEPS } from '../models/Order.js';
import { Restaurant } from '../models/Restaurant.js';

export function kitchenRoutes() {
  const router = Router();
  router.use(requireAuth, (req, _res, next) => {
    if (req.user.role !== 'kitchen') throw new HttpError(403, 'This page is for kitchen staff');
    next();
  });

  router.get('/orders', async (_req, res) => {
    const orders = await Order.find({ status: { $in: STEPS.slice(0, -1) } }).sort({ createdAt: 1 }).limit(200);
    res.json({ orders: orders.map((o) => o.toPublic()) });
  });

  // The board says which step it saw, so two people tapping at once move it once.
  router.post('/orders/:id/advance', async (req, res) => {
    const { from } = parse(z.object({ from: z.enum(STEPS) }), req.body);
    res.json({ order: (await advance(objectId(req.params.id), from)).toPublic() });
  });

  router.put('/restaurants/:slug/dishes/:dish', async (req, res) => {
    const { available } = parse(z.object({ available: z.boolean() }), req.body);
    const result = await Restaurant.updateOne(
      { slug: String(req.params.slug), 'menu._id': objectId(req.params.dish) },
      { $set: { 'menu.$.available': available } },
    );
    if (!result.matchedCount) throw new HttpError(404, 'We could not find that dish');
    res.status(204).end();
  });
  return router;
}
