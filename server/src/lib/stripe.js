import Stripe from 'stripe';
import { config } from '../config.js';

let client;
export function stripe() {
  client ??= new Stripe(config.stripeKey);
  return client;
}
/** Lets tests stand in for Stripe. */
export const useStripeClient = (fake) => {
  client = fake;
};

export function createCheckout(order, email) {
  const line = (name, amount, quantity = 1) => ({
    quantity,
    price_data: { currency: 'inr', unit_amount: amount, product_data: { name } },
  });
  return stripe().checkout.sessions.create(
    {
      mode: 'payment',
      customer_email: email,
      client_reference_id: order.id,
      metadata: { orderId: order.id },
      line_items: [
        ...order.items.map((i) => line(i.name, i.price, i.qty)),
        ...(order.deliveryFee ? [line('Delivery', order.deliveryFee)] : []),
        line('Taxes', order.tax),
      ],
      success_url: `${config.appUrl}/orders/${order.id}?paid=1`,
      cancel_url: `${config.appUrl}/orders/${order.id}`,
    },
    { idempotencyKey: `checkout-${order.id}` },
  );
}
