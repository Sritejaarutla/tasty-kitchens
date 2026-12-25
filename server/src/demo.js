// Runs the whole app with a throwaway in-memory MongoDB: nothing to install.
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri('tasty_kitchens');
process.env.DEMO_MODE = 'true';
await import('./server.js');
