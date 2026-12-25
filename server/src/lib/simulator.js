import { Order } from '../models/Order.js';
import { advance, moveRider } from './orders.js';

const SECONDS = { placed: 5, accepted: 6, preparing: 10 };
const RIDE_SECONDS = 40;

/** One pass over the open orders. State lives in the database, so restarts lose nothing. */
export async function tick(now = Date.now(), step = 2) {
  const orders = await Order.find({ status: { $in: [...Object.keys(SECONDS), 'on_the_way'] } }).limit(200);
  for (const order of orders) {
    try {
      if (order.status === 'on_the_way') {
        const rider = (order.rider ?? 0) + step / RIDE_SECONDS;
        await (rider >= 1 ? advance(order._id, 'on_the_way') : moveRider(order._id, rider));
      } else if (now - order.timeline.at(-1).at >= SECONDS[order.status] * 1000) {
        await advance(order._id, order.status);
      }
    } catch (err) {
      if (err.status !== 409) throw err; // someone else moved it first
    }
  }
}

export function startSimulator() {
  const loop = async () => {
    await tick().catch((err) => console.error('Delivery simulation:', err.message));
    setTimeout(loop, 2000).unref();
  };
  loop();
}
