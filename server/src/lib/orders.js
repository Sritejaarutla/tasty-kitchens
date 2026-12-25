import { config } from '../config.js';
import { Order, STEPS } from '../models/Order.js';
import { Restaurant } from '../models/Restaurant.js';
import { bus } from './bus.js';
import { HttpError } from './http.js';
import { stripe } from './stripe.js';

const TAX_RATE = 0.05;

/**
 * Prices an order from the menu in the database. Prices sent by a browser are
 * never used, so a tampered cart cannot change what is charged.
 */
export async function priceOrder(slug, lines) {
  const restaurant = await Restaurant.findOne({ slug });
  if (!restaurant) throw new HttpError(404, 'We could not find that restaurant');
  const wanted = new Map();
  for (const { dish, qty } of lines) wanted.set(dish, (wanted.get(dish) ?? 0) + qty);
  const items = [...wanted].map(([id, qty]) => {
    const dish = restaurant.menu.id(id);
    if (!dish) throw new HttpError(409, 'Something in your cart is no longer on the menu');
    if (!dish.available) throw new HttpError(409, `${dish.name} just sold out. Remove it to continue.`);
    if (qty > 20) throw new HttpError(400, `You can order up to 20 of ${dish.name}`);
    return { dish: dish._id, name: dish.name, price: dish.price, qty, veg: dish.veg };
  });
  const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const tax = Math.round(subtotal * TAX_RATE);
  const { deliveryFee } = restaurant;
  return { restaurant, items, subtotal, deliveryFee, tax, total: subtotal + deliveryFee + tax };
}

/** Moves an order only if it is still in the state we expect, so two updates at once cannot both win. */
async function change(filter, update, status) {
  const order = await Order.findOneAndUpdate(
    filter,
    { $set: { ...update, ...(status && { status }) }, ...(status && { $push: { timeline: { status } } }) },
    { returnDocument: 'after' },
  );
  if (order) bus.emit('order', order);
  return order;
}

export async function advance(id, from) {
  const next = STEPS[STEPS.indexOf(from) + 1];
  if (!STEPS.includes(from) || !next) throw new HttpError(409, 'This order cannot move any further');
  const update = next === 'on_the_way' ? { rider: 0 } : next === 'delivered' ? { rider: 1 } : {};
  const order = await change({ _id: id, status: from }, update, next);
  if (!order) throw new HttpError(409, 'This order has already been updated');
  // Cash is collected at the door.
  if (next !== 'delivered' || order.payment.method !== 'cash') return order;
  return change({ _id: id }, { 'payment.status': 'paid' });
}

export const moveRider = (id, rider) => change({ _id: id, status: 'on_the_way' }, { rider });

/**
 * If Stripe cannot be reached the order stays 'refunding', and the refund is
 * tried again whenever the order is opened. The key makes repeats harmless.
 */
async function refund(order) {
  if (order.payment.intentId) {
    try {
      await stripe().refunds.create(
        { payment_intent: order.payment.intentId },
        { idempotencyKey: `refund-${order.id}` },
      );
    } catch (err) {
      console.error(`Refund for order ${order.id} will be retried:`, err.message);
      return order;
    }
  }
  return change({ _id: order._id, 'payment.status': 'refunding' }, { 'payment.status': 'refunded' });
}

/** Safe to call more than once: Stripe repeats webhooks, and the return page confirms too. */
export async function markPaid(id, intentId) {
  const paid = { 'payment.status': 'paid', ...(intentId && { 'payment.intentId': intentId }) };
  const order = await change({ _id: id, status: 'awaiting_payment', 'payment.status': 'pending' }, paid, 'placed');
  if (order) return order;
  // The money arrived after the order was cancelled, so it goes straight back.
  const late = await change(
    { _id: id, status: 'cancelled', 'payment.method': 'card', 'payment.status': 'pending' },
    { ...paid, 'payment.status': 'refunding' },
  );
  if (late) return refund(late);
  const current = await Order.findById(id);
  return current?.payment.status === 'refunding' ? refund(current) : current;
}

export async function cancel(id) {
  const unpaid = await change({ _id: id, status: 'awaiting_payment' }, {}, 'cancelled');
  if (unpaid) {
    // Closes the Stripe page. If payment just went through, markPaid refunds it.
    if (unpaid.payment.sessionId && config.stripeKey) {
      await stripe().checkout.sessions.expire(unpaid.payment.sessionId).catch(() => {});
    }
    return unpaid;
  }
  const paid = await change({ _id: id, status: 'placed', 'payment.status': 'paid' }, { 'payment.status': 'refunding' }, 'cancelled');
  if (paid) return refund(paid);
  const cash = await change({ _id: id, status: 'placed', 'payment.status': 'pending' }, {}, 'cancelled');
  if (!cash) throw new HttpError(409, 'The kitchen has already started, so this order can no longer be cancelled');
  return cash;
}
