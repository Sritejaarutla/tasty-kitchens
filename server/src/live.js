import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { bus } from './lib/bus.js';
import { userFromCookies } from './middleware/auth.js';
import { Order } from './models/Order.js';

/** WebSocket updates: customers follow their own orders, kitchens see all of them. */
export function attachLive(server) {
  const io = new Server(server);
  io.use(async (socket, next) => {
    // Browsers send cookies to any address, so other sites are turned away here.
    const { origin, host } = socket.handshake.headers;
    if (origin && URL.canParse(origin) && new URL(origin).host !== host && process.env.NODE_ENV === 'production') {
      return next(new Error('Wrong origin'));
    }
    const user = await userFromCookies(socket.handshake.headers.cookie).catch(() => null);
    if (!user) return next(new Error('Please sign in first'));
    socket.data.user = user;
    return next();
  });

  io.on('connection', (socket) => {
    const { user } = socket.data;
    if (user.role === 'kitchen') socket.join('kitchen');
    socket.on('follow', async (id, reply) => {
      if (typeof reply !== 'function') return;
      const order = mongoose.isObjectIdOrHexString(id)
        ? await Order.findOne({ _id: id, user: user._id }).catch(() => null)
        : null;
      if (order) socket.join(`order:${order.id}`);
      reply(order ? order.toPublic() : null);
    });
    socket.on('unfollow', (id) => socket.leave(`order:${id}`));
  });

  const send = (order) => io.to(`order:${order.id}`).to('kitchen').emit('order', order.toPublic());
  bus.on('order', send);
  io.engine.on('close', () => bus.off('order', send));
  return io;
}
