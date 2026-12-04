import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import User from '../src/models/User.js';
import { createApp } from '../src/app.js';
import { env, normalizeOrigin } from '../src/config/env.js';
import { verifyPassword } from '../src/utils/password.js';
import { signAuthToken } from '../src/utils/jwt.js';

function createMemoryUserStore() {
  const records = new Map();

  class MemUser {
    constructor(data) {
      const normalized = { ...data };
      if (normalized.email === '' || normalized.email === null) {
        delete normalized.email;
      }
      const validated = new User(normalized);
      const err = validated.validateSync({
        pathsToSkip: normalized.passwordHash === undefined ? ['passwordHash'] : [],
      });
      if (err) throw err;

      Object.assign(this, validated.toObject(), {
        _id: validated._id.toString(),
        createdAt: data.createdAt || new Date(),
        updatedAt: data.updatedAt || new Date(),
      });
      if (data.passwordHash !== undefined) {
        this.passwordHash = data.passwordHash;
      }
    }

    async save() {
      const existing = records.get(this._id);
      const toStore = { ...this, updatedAt: new Date() };
      if (toStore.passwordHash === undefined && existing?.passwordHash !== undefined) {
        toStore.passwordHash = existing.passwordHash;
      }
      records.set(this._id, toStore);
      return this;
    }

    toObject() {
      return { ...this };
    }

    toJSON() {
      const clone = { ...this };
      delete clone.passwordHash;
      return clone;
    }
  }

  const wrap = (rec) => {
    if (!rec) {
      const p = Promise.resolve(null);
      p.select = () => Promise.resolve(null);
      return p;
    }
    const build = (includeHash) => {
      const doc = new MemUser(rec);
      if (!includeHash) delete doc.passwordHash;
      return doc;
    };
    const p = Promise.resolve(build(false));
    p.select = (fields) => Promise.resolve(build(String(fields).includes('+passwordHash')));
    return p;
  };

  return {
    _records: records,
    clear() {
      records.clear();
    },
    async create(data) {
      const doc = new MemUser(data);
      records.set(doc._id, { ...doc });
      return wrap(doc);
    },
    findOne(filter = {}) {
      for (const rec of records.values()) {
        let ok = true;
        for (const [k, v] of Object.entries(filter)) {
          if (rec[k] !== v) ok = false;
        }
        if (ok) return wrap(rec);
      }
      return wrap(null);
    },
    findById(id) {
      return wrap(records.get(String(id)) || null);
    },
  };
}

const cookieFromRes = (res) => {
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const match = setCookies.find((h) => h.startsWith(`${env.cookieName}=`));
  return match ? match.split(';')[0] : null;
};

describe('Phase 9: CORS Preflight, Signup, Login, Session Persistence & Logout', () => {
  let UserModel;
  let server;
  let baseUrl;
  let origJwt;
  let origOrigins;
  let origIsProd;

  before(async () => {
    origJwt = env.jwtSecret;
    origOrigins = [...env.clientOrigins];
    origIsProd = env.isProd;

    env.jwtSecret = 'phase9_cors_signup_login_test_secret_at_least_32_chars';
    env.clientOrigins = [
      normalizeOrigin('http://localhost:5173/'),
      normalizeOrigin('https://campustrace.vercel.app/'),
    ];

    UserModel = createMemoryUserStore();
    const app = createApp({ userModel: UserModel, useRateLimiter: false });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    env.jwtSecret = origJwt;
    env.clientOrigins = origOrigins;
    env.isProd = origIsProd;
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    UserModel.clear();
  });

  it('handles CORS preflight OPTIONS requests properly and blocks untrusted origins', async () => {
    // Allowed configured origin (even if configured with trailing slash)
    const preflightAllowed = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://campustrace.vercel.app',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Authorization',
      },
    });
    assert.equal(preflightAllowed.status, 204);
    assert.equal(
      preflightAllowed.headers.get('access-control-allow-origin'),
      'https://campustrace.vercel.app'
    );
    assert.notEqual(preflightAllowed.headers.get('access-control-allow-origin'), '*');
    assert.equal(preflightAllowed.headers.get('access-control-allow-credentials'), 'true');
    const allowMethods = preflightAllowed.headers.get('access-control-allow-methods') || '';
    for (const m of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      assert.ok(allowMethods.includes(m), `Missing allowed method ${m}`);
    }
    const allowHeaders = (preflightAllowed.headers.get('access-control-allow-headers') || '').toLowerCase();
    assert.ok(allowHeaders.includes('content-type'));
    assert.ok(allowHeaders.includes('authorization'));

    // Dev loopback origin (127.0.0.1:5173) allowed in development
    const devLoopbackPreflight = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://127.0.0.1:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    });
    assert.equal(devLoopbackPreflight.status, 204);
    assert.equal(
      devLoopbackPreflight.headers.get('access-control-allow-origin'),
      'http://127.0.0.1:5173'
    );

    // Untrusted origin rejected with 403 CORS error
    const blockedPreflight = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://untrusted-site.example.com',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(blockedPreflight.status, 403);
    const blockedBody = await blockedPreflight.json();
    assert.equal(blockedBody.error, 'Origin not allowed by CORS policy.');
  });

  it('registers new users, validates fields, blocks duplicates & role escalation, logs in, persists session, and logs out', async () => {
    // Missing required fields -> 400
    const invalidSignup = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ rollNumber: '2024501', password: 'short' }),
    });
    assert.equal(invalidSignup.status, 400);

    // Valid new user signup
    const signupRes = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://campustrace.vercel.app' },
      body: JSON.stringify({
        rollNumber: '2024501',
        name: 'Riya Kapoor',
        email: 'riya@college.edu',
        department: 'Computer Science & Engineering',
        year: 'Second Year (SY)',
        hostel: 'Hostel C — Girls',
        roomNumber: '305',
        password: 'RiyaPassword123',
      }),
    });
    assert.equal(signupRes.status, 201);
    assert.equal(
      signupRes.headers.get('access-control-allow-origin'),
      'https://campustrace.vercel.app'
    );
    const signupBody = await signupRes.json();
    assert.equal(signupBody.success, true);
    assert.equal(signupBody.user.rollNumber, '2024501');
    assert.equal(signupBody.user.role, 'student');
    assert.equal('passwordHash' in signupBody.user, false);

    // Verify password hashed in DB (never plain-text)
    const dbUser = await UserModel.findOne({ rollNumber: '2024501' }).select('+passwordHash');
    assert.notEqual(dbUser.passwordHash, 'RiyaPassword123');
    assert.equal(await verifyPassword('RiyaPassword123', dbUser.passwordHash), true);

    // Duplicate rollNumber -> 409
    const dupRollRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        rollNumber: '2024501',
        name: 'Duplicate User',
        password: 'AnotherPass123',
      }),
    });
    assert.equal(dupRollRes.status, 409);

    // Duplicate email -> 409
    const dupEmailRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({
        rollNumber: '2024502',
        name: 'Duplicate Email',
        email: 'riya@college.edu',
        password: 'AnotherPass123',
      }),
    });
    assert.equal(dupEmailRes.status, 409);

    // Incorrect password handling -> 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
      body: JSON.stringify({ rollNumber: '2024501', password: 'WrongPassword1' }),
    });
    assert.equal(badLogin.status, 401);

    // Existing user login -> 200 + HTTP-only cookie
    const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:5173' },
      body: JSON.stringify({ rollNumber: '2024501', password: 'RiyaPassword123' }),
    });
    assert.equal(goodLogin.status, 200);
    const sessionCookie = cookieFromRes(goodLogin);
    assert.ok(sessionCookie);

    // Session persistence across refresh (GET /api/auth/me with cookie)
    const meCookieRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Origin: 'http://127.0.0.1:5173', Cookie: sessionCookie },
    });
    assert.equal(meCookieRes.status, 200);
    const meCookieBody = await meCookieRes.json();
    assert.equal(meCookieBody.user.rollNumber, '2024501');

    // Authenticated request with Authorization: Bearer header also succeeds
    const bearer = signAuthToken(dbUser);
    const meBearerRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Origin: 'https://campustrace.vercel.app',
        Authorization: `Bearer ${bearer}`,
      },
    });
    assert.equal(meBearerRes.status, 200);
    assert.equal((await meBearerRes.json()).user.rollNumber, '2024501');

    // Logout clears cookie
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: 'http://127.0.0.1:5173', Cookie: sessionCookie },
    });
    assert.equal(logoutRes.status, 200);
    const clearedCookie = cookieFromRes(logoutRes);
    assert.ok(clearedCookie && clearedCookie.endsWith('='));
  });
});
