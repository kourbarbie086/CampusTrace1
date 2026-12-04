import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { env, validateEnv } from '../src/config/env.js';
import { getDatabaseStatus } from '../src/config/db.js';
import { getAuthCookieOptions } from '../src/utils/jwt.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createApp } from '../src/app.js';
import User from '../src/models/User.js';
import { hashPassword } from '../src/utils/password.js';

describe('Phase 7: Production Readiness Guards', () => {
  it('enforces Secure cookie when cookieSameSite is none or isProd is true', () => {
    const origProd = env.isProd;
    const origSameSite = env.cookieSameSite;
    const origSecure = env.cookieSecure;

    try {
      env.isProd = true;
      env.cookieSameSite = 'lax';
      env.cookieSecure = true;
      assert.equal(getAuthCookieOptions().secure, true);
      assert.equal(getAuthCookieOptions().httpOnly, true);

      env.isProd = false;
      env.cookieSameSite = 'none';
      env.cookieSecure = false;
      assert.equal(getAuthCookieOptions().sameSite, 'none');
      assert.equal(getAuthCookieOptions().secure, true);
    } finally {
      env.isProd = origProd;
      env.cookieSameSite = origSameSite;
      env.cookieSecure = origSecure;
    }
  });

  it('rejects localhost CLIENT_ORIGIN when isProd is true', () => {
    const origProd = env.isProd;
    const origOrigins = env.clientOrigins;

    try {
      env.isProd = true;
      env.clientOrigins = ['http://localhost:5173'];
      assert.throws(
        () => validateEnv({ requireMongo: false, requireJwt: false }),
        /CLIENT_ORIGIN/
      );
    } finally {
      env.isProd = origProd;
      env.clientOrigins = origOrigins;
    }
  });

  it('redacts database host/name in getDatabaseStatus and hides 500 error details in production', () => {
    const origProd = env.isProd;
    try {
      env.isProd = true;
      const dbStatus = getDatabaseStatus();
      assert.equal('host' in dbStatus, false);
      assert.equal('name' in dbStatus, false);

      let statusOut = null;
      let jsonOut = null;
      const res = {
        status(code) {
          statusOut = code;
          return res;
        },
        json(body) {
          jsonOut = body;
          return res;
        },
      };
      errorHandler(new Error('sensitive internal stack detail'), {}, res, () => {});
      assert.equal(statusOut, 500);
      assert.equal(jsonOut.error, 'Internal server error.');
    } finally {
      env.isProd = origProd;
    }
  });

  it('blocks legacy migration endpoint when enableLegacyMigration is false', async () => {
    const origMig = env.enableLegacyMigration;
    const records = new Map();

    const StubUser = {
      findOne({ rollNumber }) {
        const rec = [...records.values()].find((r) => r.rollNumber === rollNumber) || null;
        const wrap = (r) => {
          if (!r) {
            const p = Promise.resolve(null);
            p.select = () => Promise.resolve(null);
            return p;
          }
          const doc = {
            ...r,
            toObject: () => ({ ...r }),
            save: async () => doc,
          };
          const p = Promise.resolve(doc);
          p.select = () => Promise.resolve(doc);
          return p;
        };
        return wrap(rec);
      },
      findById(id) {
        const rec = records.get(String(id)) || null;
        if (!rec) return Promise.resolve(null);
        return Promise.resolve({ ...rec, toObject: () => ({ ...rec }) });
      },
    };

    const validated = new User({
      rollNumber: '2024999',
      passwordHash: await hashPassword('ProdTest123'),
      role: 'student',
      status: 'active',
      mustChangePassword: false,
      tokenVersion: 0,
    });
    records.set(validated._id.toString(), {
      ...validated.toObject(),
      _id: validated._id.toString(),
      passwordHash: validated.passwordHash,
    });

    const app = createApp({ userModel: StubUser, useRateLimiter: false });
    let server;
    let baseUrl;
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    try {
      env.enableLegacyMigration = false;
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
        body: JSON.stringify({ rollNumber: '2024999', password: 'ProdTest123' }),
      });
      const cookie = loginRes.headers.getSetCookie()[0].split(';')[0];

      const migRes = await fetch(`${baseUrl}/api/items/migrate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          Cookie: cookie,
        },
        body: JSON.stringify({ items: [] }),
      });
      assert.equal(migRes.status, 403);
    } finally {
      env.enableLegacyMigration = origMig;
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
