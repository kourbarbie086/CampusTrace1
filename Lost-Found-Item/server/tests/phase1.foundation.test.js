import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { env, validateEnv } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { sanitizeRequest } from '../src/middleware/security.js';

describe('Phase 1: Backend Foundation & Security Middleware', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('returns 200 OK on /api/health with security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'campustrace-api');
    assert.equal(body.database.state, 'disconnected');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  it('rejects mutating requests with missing Origin header (CSRF protection)', async () => {
    const res = await fetch(`${baseUrl}/api/nonexistent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ test: true }),
    });
    const body = await res.json();

    assert.equal(res.status, 403);
    assert.equal(body.success, false);
    assert.match(body.error, /origin/i);
  });

  it('rejects mutating requests from untrusted Origin', async () => {
    const res = await fetch(`${baseUrl}/api/nonexistent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ test: true }),
    });

    assert.equal(res.status, 403);
  });

  it('allows mutating requests from configured CLIENT_ORIGIN to pass origin check', async () => {
    const res = await fetch(`${baseUrl}/api/nonexistent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
      },
      body: JSON.stringify({ test: true }),
    });
    const body = await res.json();

    assert.equal(res.status, 404);
    assert.equal(body.success, false);
  });

  it('strips MongoDB operator keys ($ and .) in sanitizeRequest', () => {
    const req = {
      body: {
        rollNumber: '2024001',
        $gt: '',
        nested: { 'a.b': 'bad', safe: 'ok' },
      },
      params: { id: '123', $where: '1' },
      query: { search: 'watch', $ne: 'null' },
    };

    sanitizeRequest(req, {}, () => {});

    assert.deepEqual(req.body, {
      rollNumber: '2024001',
      nested: { safe: 'ok' },
    });
    assert.deepEqual(req.params, { id: '123' });
    assert.deepEqual(req.query, { search: 'watch' });
  });

  it('rejects missing or placeholder MONGO_URI when validating DB connection config', async () => {
    const originalUri = env.mongoUri;
    try {
      env.mongoUri = 'mongodb+srv://<username>:<password>@<cluster>.mongodb.net/campustrace';
      assert.throws(
        () => validateEnv({ requireMongo: true }),
        /MONGO_URI/
      );
      await assert.rejects(() => connectDB(), /MONGO_URI/);
    } finally {
      env.mongoUri = originalUri;
    }
  });
});
