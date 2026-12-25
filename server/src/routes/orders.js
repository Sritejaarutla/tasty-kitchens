import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { bus } from '../lib/bus.js';
import { HttpError, objectId, parse } from '../lib/http.js';
import { cancel, markPaid, priceOrder } from '../lib/orders.js';
import { createCheckout, stripe } from '../lib/stripe.js';
import { requireAuth } from '../middleware/auth.js';
import { Order } from '../models/Order.js';
import { Restaurant } from '../models/Restaurant.js';

const text = (max, message) => z.string().trim().min(1, message).max(max);
const lines = z
  .array(z.object({ dish: z.string().regex(/^[a-f\d]{24}$/), qty: z.number().int().min(1).max(20) }))
  .min(1, 'Your cart is empty')
  .max(50);
const quoteBody = z.object({ restaurant: z.string().max(80), items: lines });
const orderBody = quoteBody.extend({
  requestId: z.string().min(10).max(64),
  method: z.enum(['cash', 'card']),
  address: z.object({
    name: text(60, 'Enter a name'),
    phone: z.string().trim().regex(/^(\+91[ -]?)?[6-9]\d{4}[ -]?\d{5}$/, 'Enter a 10-digit Indian mobile number'),
    line: text(200, 'Enter the house and street'),
    area: text(80, 'Enter the area'),
    note: z.string().trim().max(200).default(''),
  }),
});

export const cardPayments = () => (config.stripeKey ? 'stripe' : config.demo ? 'demo' : null);

export function orderRoutes() {
  const router = Router();
  router.use(requireAuth);

  const own = async (req) => {
    const order = await Order.findOne({ _id: objectId(req.params.id), user: req.user._id });
    if (!order) throw new HttpError(404, 'We could not find that order');
    return order;
  };
  /** Where to send someone to pay. Reuses the open Stripe page when there is one. */
  async function payUrl(order, user) {
    if (order.status !== 'awaiting_payment') return null;
    if (cardPayments() === 'demo') return `/pay/${order.id}`;
    const session = order.payment.sessionId
      ? await stripe().checkout.sessions.retrieve(order.payment.sessionId)
      : await createCheckout(order, user.email);
    if (!order.payment.sessionId) {
      await Order.updateOne({ _id: order._id }, { 'payment.sessionId': session.id });
    }
    return session.url;
  }

  router.post('/quote', async (req, res) => {
    const body = parse(quoteBody, req.body);
    const { subtotal, deliveryFee, tax, total } = await priceOrder(body.restaurant, body.items);
    res.json({ subtotal, deliveryFee, tax, total });
  });

  router.post('/', async (req, res) => {
    const body = parse(orderBody, req.body);
    if (body.method === 'card' && !cardPayments()) throw new HttpError(400, 'Card payments are not available right now');
    const key = { user: req.user._id, requestId: body.requestId };
    let order = await Order.findOne(key);
    if (!order) {
      const { restaurant, ...priced } = await priceOrder(body.restaurant, body.items);
      const status = body.method === 'card' ? 'awaiting_payment' : 'placed';
      try {
        order = await Order.create({
          ...key, ...priced, status,
          restaurant: restaurant._id, restaurantName: restaurant.name, restaurantSlug: restaurant.slug,
          address: body.address, timeline: [{ status }], payment: { method: body.method },
        });
        bus.emit('order', order);
      } catch (err) {
        if (err.code !== 11000) throw err;
        order = await Order.findOne(key); // the same click, sent twice
      }
    }
    res.status(201).json({ order: order.toPublic(), payUrl: await payUrl(order, req.user) });
  });

  router.get('/', async (req, res) => {
    const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50);
    res.json({ orders: orders.map((o) => o.toPublic()) });
  });

  router.get('/:id', async (req, res) => {
    let order = await own(req);
    // Covers a slow or missing webhook: ask Stripe directly while payment is open.
    if (order.status === 'awaiting_payment' && order.payment.sessionId && config.stripeKey) {
      const session = await stripe().checkout.sessions.retrieve(order.payment.sessionId);
      if (session.payment_status === 'paid') order = await markPaid(order._id, session.payment_intent);
      else if (session.status === 'expired') order = await cancel(order._id);
    }
    if (order.payment.status === 'refunding') order = await markPaid(order._id); // retries the refund
    res.json({ order: order.toPublic() });
  });

  router.post('/:id/pay', async (req, res) => {
    const url = await payUrl(await own(req), req.user);
    if (!url) throw new HttpError(409, 'This order does not need a payment');
    res.json({ payUrl: url });
  });

  router.post('/:id/demo-payment', async (req, res) => {
    if (cardPayments() !== 'demo') throw new HttpError(404, 'Not found');
    const order = await own(req);
    res.json({ order: (await markPaid(order._id)).toPublic() });
  });

  router.post('/:id/cancel', async (req, res) => {
    const order = await own(req);
    res.json({ order: (await cancel(order._id)).toPublic() });
  });

  router.put('/:id/rating', async (req, res) => {
    const { value } = parse(z.object({ value: z.number().int().min(1).max(5) }), req.body);
    const order = await own(req);
    const old = await Order.findOneAndUpdate({ _id: order._id, status: 'delivered' }, { rating: value });
    if (!old) throw new HttpError(409, 'You can rate an order once it has arrived');
    await Restaurant.updateOne(
      { _id: order.restaurant },
      { $inc: { ratingSum: value - (old.rating ?? 0), ratingCount: old.rating ? 0 : 1 } },
    );
    res.status(204).end();
  });
  return router;
}
