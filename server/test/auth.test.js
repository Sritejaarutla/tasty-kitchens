import request from 'supertest';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { signedIn, startDb, stopDb } from './setup.js';

beforeAll(startDb);
afterAll(stopDb);
const account = { name: 'Asha', email: 'Asha@Example.com', password: 'password123' };

test('register, read session, log out, log back in', async () => {
  const agent = request.agent(createApp());
  const created = await agent.post('/api/auth/register').send(account).expect(201);
  expect(created.body.user.email).toBe('asha@example.com');
  expect(JSON.stringify(created.body)).not.toContain('passwordHash');
  expect(created.headers['set-cookie'][0]).toMatch(/HttpOnly/);
  await agent.post('/api/auth/logout').expect(204);
  expect((await agent.get('/api/auth/me')).body.user).toBeNull();
  await agent.post('/api/auth/login').send(account).expect(200);
  expect((await agent.get('/api/auth/me')).body.user.name).toBe('Asha');
});

test('rejects duplicates, weak passwords, wrong passwords and operator injection', async () => {
  const app = createApp();
  await request(app).post('/api/auth/register').send(account).expect(409);
  await request(app).post('/api/auth/register').send({ ...account, email: 'b@x.com', password: 'short' }).expect(400);
  await request(app).post('/api/auth/login').send({ ...account, password: 'wrong-password' }).expect(401);
  await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: 'x' }).expect(400);
});

test('a revoked session stops working', async () => {
  const agent = await signedIn();
  await User.updateOne({ email: agent.user.email }, { $inc: { tokenVersion: 1 } });
  expect((await agent.get('/api/auth/me')).body.user).toBeNull();
});
