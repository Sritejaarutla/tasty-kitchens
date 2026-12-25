import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';

let mongo;
export async function startDb() {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}
export async function stopDb() {
  await mongoose.disconnect();
  await mongo.stop();
}

let n = 0;
/** A cookie-keeping client signed in as a brand new user. */
export async function signedIn(app = createApp()) {
  const agent = request.agent(app);
  const email = `user${++n}@example.com`;
  const res = await agent.post('/api/auth/register').send({ name: 'Test', email, password: 'password123' });
  agent.user = res.body.user;
  agent.cookie = res.headers['set-cookie'][0].split(';')[0];
  return agent;
}
