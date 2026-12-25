import mongoose from 'mongoose';

export const STEPS = ['placed', 'accepted', 'preparing', 'on_the_way', 'delivered'];

const schema = new mongoose.Schema(
  {
    // Chosen by the browser once per checkout, so a double click or a retry
    // on a bad connection can never create a second order.
    requestId: { type: String, required: true },
    user: { type: mongoose.Types.ObjectId, ref: 'User', required: true },
    restaurant: { type: mongoose.Types.ObjectId, ref: 'Restaurant', required: true },
    restaurantName: String,
    restaurantSlug: String,
    items: [{ _id: false, dish: mongoose.Types.ObjectId, name: String, price: Number, qty: Number, veg: Boolean }],
    subtotal: Number,
    deliveryFee: Number,
    tax: Number,
    total: Number,
    address: { name: String, phone: String, line: String, area: String, note: String },
    status: { type: String, enum: ['awaiting_payment', ...STEPS, 'cancelled'], required: true, index: true },
    timeline: [{ _id: false, status: String, at: { type: Date, default: Date.now } }],
    payment: {
      method: { type: String, enum: ['cash', 'card'], required: true },
      status: { type: String, enum: ['pending', 'paid', 'refunding', 'refunded'], default: 'pending' },
      sessionId: String,
      intentId: String,
    },
    rider: Number, // share of the route covered, 0 to 1
    rating: Number,
  },
  { timestamps: true },
);
schema.index({ user: 1, requestId: 1 }, { unique: true });
schema.index({ user: 1, createdAt: -1 });

schema.methods.toPublic = function () {
  const { id, restaurantName, restaurantSlug, items, subtotal, deliveryFee, tax, total, address, status, timeline, rider, rating, createdAt } = this;
  return {
    id, restaurantName, restaurantSlug, items, subtotal, deliveryFee, tax, total, address, status, timeline, rider, rating, createdAt,
    payment: { method: this.payment.method, status: this.payment.status },
  };
};
export const Order = mongoose.model('Order', schema);
