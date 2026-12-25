import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { io as connect } from 'socket.io-client';
import Stripe from 'stripe';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { tick } from '../src/lib/simulator.js';
import { useStripeClient } from '../src/lib/stripe.js';
import { attachLive } from '../src/live.js';
import { Order } from '../src/models/Order.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { User } from '../src/models/User.js';
import { seed } from '../src/seed.js';
import { signedIn, startDb, stopDb } from './setup.js';

const app = createApp();
const address = { name: 'Asha', phone: '9876543210', line: '12, Lake Road', area: 'Madhapur' };
let place;
beforeAll(async () => {
  await startDb();
  await seed();
  place = await Restaurant.findOne({ slug: 'dosa-district' });
});
afterAll(stopDb);
beforeEach(() => Object.assign(config, { demo: true, stripeKey: '', stripeWebhookSecret: '' }));

const body = (extra = {}) => ({
  requestId: randomUUID(), restaurant: place.slug, method: 'cash', address,
  items: [{ dish: place.menu[0].id, qty: 2 }], ...extra,
});
const orderAs = async (me, extra) => (await me.post('/api/orders').send(body(extra)).expect(201)).body;
async function kitchen() {
  const staff = await signedIn(app);
  await User.updateOne({ email: staff.user.email }, { role: 'kitchen' });
  return staff;
}

test('search finds places by dish and says which dish matched', async () => {
  const { restaurants } = (await request(app).get('/api/restaurants?q=masala dosa')).body;
  expect(restaurants[0]).toMatchObject({ slug: 'dosa-district', matches: ['Masala Dosa'] });
  const veg = (await request(app).get('/api/restaurants?veg=1')).body.restaurants;
  expect(veg.length).toBeGreaterThan(0);
  expect(veg.every((r) => r.pureVeg)).toBe(true);
});

test('totals come from the menu, not from the browser', async () => {
  const me = await signedIn(app);
  const { order } = await orderAs(me, { items: [{ dish: place.menu[0].id, qty: 2, price: 1 }], total: 1 });
  const subtotal = place.menu[0].price * 2;
  expect(order).toMatchObject({ subtotal, tax: Math.round(subtotal * 0.05), status: 'placed' });
  expect(order.total).toBe(order.subtotal + order.tax + order.deliveryFee);
});

test('the same checkout sent twice at once makes one order', async () => {
  const me = await signedIn(app);
  const same = body();
  const replies = await Promise.all([1, 2, 3].map(() => me.post('/api/orders').send(same)));
  expect(new Set(replies.map((r) => r.body.order.id)).size).toBe(1);
  expect(await Order.countDocuments({ user: me.user.id })).toBe(1);
});

test('refuses bad carts, sold out dishes and other people’s orders', async () => {
  const me = await signedIn(app);
  await request(app).post('/api/orders').send(body()).expect(401);
  await me.post('/api/orders').send(body({ items: [] })).expect(400);
  await me.post('/api/orders').send(body({ items: [{ dish: place.menu[0].id, qty: -1 }] })).expect(400);
  await me.post('/api/orders').send(body({ address: { ...address, phone: '12345' } })).expect(400);
  await Restaurant.updateOne({ _id: place._id, 'menu._id': place.menu[1]._id }, { 'menu.$.available': false });
  await me.post('/api/orders').send(body({ items: [{ dish: place.menu[1].id, qty: 1 }] })).expect(409);
  const { order } = await orderAs(me);
  const other = await signedIn(app);
  await other.get(`/api/orders/${order.id}`).expect(404);
  await other.post(`/api/orders/${order.id}/cancel`).expect(404);
});

test('only kitchen staff move orders, one step at a time, and cancelling closes once cooking starts', async () => {
  const me = await signedIn(app);
  const { order } = await orderAs(me);
  const step = (who, from) => who.post(`/api/kitchen/orders/${order.id}/advance`).send({ from });
  await step(me, 'placed').expect(403);
  const staff = await kitchen();
  const both = await Promise.all([step(staff, 'placed'), step(staff, 'placed')]);
  expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  await me.post(`/api/orders/${order.id}/cancel`).expect(409);
  await me.put(`/api/orders/${order.id}/rating`).send({ value: 5 }).expect(409);
  for (const from of ['accepted', 'preparing', 'on_the_way']) await step(staff, from).expect(200);
  const done = (await me.get(`/api/orders/${order.id}`)).body.order;
  expect(done).toMatchObject({ status: 'delivered', payment: { status: 'paid' } });
  await me.put(`/api/orders/${order.id}/rating`).send({ value: 5 }).expect(204);
});

test('demo card payment, then a refund on cancel', async () => {
  const me = await signedIn(app);
  const { order, payUrl } = await orderAs(me, { method: 'card' });
  expect(order.status).toBe('awaiting_payment');
  expect(payUrl).toBe(`/pay/${order.id}`);
  const paid = await me.post(`/api/orders/${order.id}/demo-payment`).expect(200);
  expect(paid.body.order).toMatchObject({ status: 'placed', payment: { status: 'paid' } });
  const cancelled = await me.post(`/api/orders/${order.id}/cancel`).expect(200);
  expect(cancelled.body.order).toMatchObject({ status: 'cancelled', payment: { status: 'refunded' } });
});

test('pretend payments do not exist outside demo mode', async () => {
  const me = await signedIn(app);
  const { order } = await orderAs(me, { method: 'card' });
  config.demo = false;
  await me.post(`/api/orders/${order.id}/demo-payment`).expect(404);
  await me.post('/api/orders').send(body({ method: 'card' })).expect(400);
});

test('Stripe: signed webhooks pay once, forged ones fail, late payments are refunded', async () => {
  const real = new Stripe('sk_test_x');
  const refunds = vi.fn(async () => ({}));
  const create = vi.fn(async () => ({ id: 'cs_1', url: 'https://checkout.stripe.com/c/1' }));
  useStripeClient({
    webhooks: real.webhooks,
    refunds: { create: refunds },
    checkout: { sessions: { create, expire: async () => ({}), retrieve: async () => ({ payment_status: 'unpaid', status: 'open' }) } },
  });
  Object.assign(config, { stripeKey: 'sk_test_x', stripeWebhookSecret: 'whsec_test' });
  const send = (orderId, secret = 'whsec_test') => {
    const payload = JSON.stringify({
      id: 'evt', object: 'event', type: 'checkout.session.completed',
      data: { object: { payment_status: 'paid', payment_intent: 'pi_1', metadata: { orderId } } },
    });
    return request(app).post('/api/payments/webhook').set('Content-Type', 'application/json')
      .set('stripe-signature', real.webhooks.generateTestHeaderString({ payload, secret })).send(payload);
  };
  const me = await signedIn(app);
  const first = await orderAs(me, { method: 'card' });
  expect(first.payUrl).toBe('https://checkout.stripe.com/c/1');
  const charged = create.mock.calls[0][0].line_items.reduce((s, l) => s + l.quantity * l.price_data.unit_amount, 0);
  expect(charged).toBe(first.order.total);
  await send(first.order.id, 'whsec_wrong').expect(400);
  expect((await Order.findById(first.order.id)).status).toBe('awaiting_payment');
  await send(first.order.id).expect(200);
  await send(first.order.id).expect(200);
  const paid = await Order.findById(first.order.id);
  expect(paid.status).toBe('placed');
  expect(paid.timeline).toHaveLength(2);

  const second = await orderAs(me, { method: 'card' });
  await me.post(`/api/orders/${second.order.id}/cancel`).expect(200);
  await send(second.order.id).expect(200);
  await send(second.order.id).expect(200);
  expect(refunds).toHaveBeenCalledTimes(1);
  expect((await Order.findById(second.order.id)).payment.status).toBe('refunded');
});

test('a refund that fails is retried when the order is opened', async () => {
  let down = true;
  const refunds = vi.fn(async () => {
    if (down) throw new Error('Stripe is down');
  });
  useStripeClient({ refunds: { create: refunds } });
  const me = await signedIn(app);
  const { order } = await orderAs(me, { method: 'card' });
  await Order.updateOne({ _id: order.id }, { status: 'placed', 'payment.status': 'paid', 'payment.intentId': 'pi_2' });
  const cancelled = await me.post(`/api/orders/${order.id}/cancel`).expect(200);
  expect(cancelled.body.order).toMatchObject({ status: 'cancelled', payment: { status: 'refunding' } });
  down = false;
  const opened = await me.get(`/api/orders/${order.id}`).expect(200);
  expect(opened.body.order.payment.status).toBe('refunded');
  expect(refunds.mock.calls[0][1]).toEqual(refunds.mock.calls[1][1]);
});

test('customers get live updates for their own order only', async () => {
  const server = createServer(app);
  const io = attachLive(server);
  await new Promise((done) => server.listen(0, done));
  const url = `http://localhost:${server.address().port}`;
  const [me, other] = [await signedIn(app), await signedIn(app)];
  const { order } = await orderAs(me);
  const join = async (cookie) => {
    const socket = connect(url, { extraHeaders: { cookie }, forceNew: true });
    const seen = [];
    socket.on('order', (o) => seen.push(o.status));
    const reply = await socket.emitWithAck('follow', order.id);
    return { socket, seen, reply };
  };
  const mine = await join(me.cookie);
  const theirs = await join(other.cookie);
  expect(mine.reply.id).toBe(order.id);
  expect(theirs.reply).toBeNull();
  const refused = connect(url, { forceNew: true });
  expect((await new Promise((r) => refused.on('connect_error', r))).message).toBe('Please sign in first');

  await tick(Date.now() + 60_000);
  await vi.waitFor(() => expect(mine.seen).toEqual(['accepted']));
  expect(theirs.seen).toEqual([]);
  for (const s of [mine.socket, theirs.socket, refused]) s.close();
  await io.close();
});

test('the simulator takes an order all the way to the door', async () => {
  const me = await signedIn(app);
  const { order } = await orderAs(me);
  for (let i = 1; i < 30; i++) await tick(Date.now() + i * 60_000);
  const done = await Order.findById(order.id);
  expect(done.status).toBe('delivered');
  expect(done.timeline.map((t) => t.status)).toEqual(['placed', 'accepted', 'preparing', 'on_the_way', 'delivered']);
});
