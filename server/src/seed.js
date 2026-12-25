import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { catalogue } from './catalogue.js';
import { config } from './config.js';
import { Restaurant } from './models/Restaurant.js';
import { User } from './models/User.js';

/** Adds missing restaurants. Existing ones keep their ratings and stock. */
export async function seed() {
  for (const restaurant of catalogue) {
    if (!(await Restaurant.exists({ slug: restaurant.slug }))) await Restaurant.create(restaurant);
  }
  if (config.demo) {
    const passwordHash = await bcrypt.hash('demo-password', 10);
    for (const [email, name, role] of [
      ['demo@example.com', 'Demo', 'customer'],
      ['kitchen@example.com', 'Kitchen', 'kitchen'],
    ]) {
      await User.updateOne({ email }, { $setOnInsert: { name, role, passwordHash } }, { upsert: true });
    }
  }
}
export const seedIfEmpty = async () => {
  if (!(await Restaurant.estimatedDocumentCount())) await seed();
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await mongoose.connect(config.mongoUri);
  await seed();
  console.log(`Ready: ${await Restaurant.countDocuments()} restaurants`);
  await mongoose.disconnect();
}
