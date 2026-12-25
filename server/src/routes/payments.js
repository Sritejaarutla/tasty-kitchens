import express, { Router } from 'express';
import { config } from '../config.js';
import { HttpError } from '../lib/http.js';
import { cancel, markPaid } from '../lib/orders.js';
import { stripe } from '../lib/stripe.js';

/** Stripe signs the exact bytes it sends, so this route reads the raw body. */
export function paymentRoutes() {
  const router = Router();
  router.post('/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    if (!config.stripeKey || !config.stripeWebhookSecret) throw new HttpError(404, 'Not found');
    let event;
    try {
      event = stripe().webhooks.constructEvent(req.body, req.headers['stripe-signature'], config.stripeWebhookSecret);
    } catch {
      throw new HttpError(400, 'Invalid signature');
    }
    const session = event.data.object;
    const orderId = session.metadata?.orderId;
    const paid = ['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type);
    if (orderId && paid && session.payment_status === 'paid') await markPaid(orderId, session.payment_intent);
    if (orderId && event.type === 'checkout.session.expired') {
      await cancel(orderId).catch((err) => {
        if (err.status !== 409) throw err; // already cancelled
      });
    }
    res.json({ received: true });
  });
  return router;
}
