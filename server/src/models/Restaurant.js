import mongoose from 'mongoose';

const dish = new mongoose.Schema({
  name: { type: String, required: true },
  description: String,
  section: String,
  price: { type: Number, required: true }, // paise, so totals are always exact
  veg: Boolean,
  art: String,
  available: { type: Boolean, default: true },
});

const schema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  area: String,
  cuisines: { type: [String], index: true },
  tagline: String,
  color: String,
  minutes: Number,
  costForTwo: Number,
  deliveryFee: Number,
  ratingSum: { type: Number, default: 0 },
  ratingCount: { type: Number, default: 0 },
  menu: [dish],
});
schema.methods.toCard = function () {
  const { slug, name, area, cuisines, tagline, color, minutes, costForTwo, deliveryFee, ratingCount } = this;
  const rating = ratingCount ? Math.round((this.ratingSum / ratingCount) * 10) / 10 : null;
  return {
    id: this.id, slug, name, area, cuisines, tagline, color, minutes, costForTwo, deliveryFee, rating, ratingCount,
    art: [...new Set(this.menu.map((d) => d.art))].slice(0, 3),
    pureVeg: this.menu.every((d) => d.veg),
  };
};
export const Restaurant = mongoose.model('Restaurant', schema);
