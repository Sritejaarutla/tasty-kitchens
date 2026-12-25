import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { config } from './config.js';
import { seedIfEmpty } from './seed.js';
import { startSimulator } from './lib/simulator.js';
import { attachLive } from './live.js';

await mongoose.connect(config.mongoUri);
await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
if (config.demo) await seedIfEmpty();

const server = createServer(createApp());
attachLive(server);
if (config.simulateDelivery) startSimulator();
server.listen(config.port, () => console.log(`Tasty Kitchens is running at http://localhost:${config.port}`));

function shutdown() {
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
