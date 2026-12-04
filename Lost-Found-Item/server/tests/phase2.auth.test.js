import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import User, { serializeSafeUser } from '../src/models/User.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createRequireAuth, requirePasswordChanged, requireRole } from '../src/middleware/auth.js';
import { hashPassword, verifyPassword } from '../src/utils/password.js';
import { seedAdmin } from '../scripts/seedAdmin.js';

const ORIGIN = 'http://localhost:5173';

/**
 * In-memory Mongoose-compatible User store backed by real User schema validation
 * so Phase 2 auth logic can be tested thoroughly without requiring an external Atlas network call.
 */
function createMemoryUserModel() {
  const records = new Map();

  class MemoryUserDoc {
    constructor(data) {
      const validated = new User(data);
      const err = validated.validateSync();
      if (err) throw err;

      Object.assign(this, {
        _id: validated._id.toString(),
        rollNumber: validated.rollNumber,
        passwordHash: data.passwordHash,
        role: validated.role,
        status: validated.status,
        mustChangePassword: validated.mustChangePassword,
        tokenVersion: validated.tokenVersion,
        profile: validated.profile ? validated.profile.toObject() : {},
        createdBy: validated.createdBy || null,
        lastLoginAt: validated.lastLoginAt || null,
        passwordChangedAt: validated.passwordChangedAt || null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    async save() {
      const validated = new User(this);
      const err = validated.validateSync();
      if (err) throw err;
      this.updatedAt = new Date();
      records.set(this._id, { ...this });
      return this;
    }

    toObject() {
      const clone = { ...this };
      return clone;
    }

    toJSON() {
      const clone = { ...this };
      delete clone.passwordHash;
      return clone;
    }
  }

  const wrapResult = (doc) => {
    if (!doc) return null;
    const makeProxy = (includeHash) => {
      const copy = new MemoryUserDoc({ ...doc });
      if (!includeHash) {
        delete copy.passwordHash;
      }
      return copy;
    };

    const promise = Promise.resolve(makeProxy(false));
    promise.select = (fields) => Promise.resolve(makeProxy(String(fields).includes('+passwordHash')));
    return promise;
  };

  return {
    _records: records,
    clear() {
      records.clear();
    },
    async create(data) {
      for (const existing of records.values()) {
        if (existing.rollNumber === data.rollNumber) {
          const dupErr = new Error('E11000 duplicate key error');
          dupErr.code = 11000;
          throw dupErr;
        }
      }
      const doc = new MemoryUserDoc(data);
      records.set(doc._id, { ...doc });
      return wrapResult(doc);
    },
    findOne(query) {
      for (const rec of records.values()) {
        const matchesRoll = query.rollNumber === undefined || rec.rollNumber === query.rollNumber;
        const matchesRole = query.role === undefined || rec.role === query.role;
        if (matchesRoll && matchesRole) {
          return wrapResult(rec);
        }
      }
      const empty = Promise.resolve(null);
      empty.select = () => Promise.resolve(null);
      return empty;
    },
    findById(id) {
      const rec = records.get(String(id)) || null;
      return wrapResult(rec);
    },
  };
}

const extractCookie = (res, cookieName = env.cookieName) => {
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const header of setCookies) {
    if (header.startsWith(`${cookieName}=`)) {
      return header;
    }
  }
  return null;
};

const cookiePairFromSetCookie = (setCookieHeader) => setCookieHeader.split(';')[0];

describe('Phase 2: Authentication, RBAC, Session Revocation & Seeding', () => {
  const MemoryUser = createMemoryUserModel();
  let server;
  let baseUrl;
  let rbacServer;
  let rbacBaseUrl;

  before(async () => {
    // Ensure JWT_SECRET exists for test runs even if .env is minimal
    if (!env.jwtSecret || env.jwtSecret.length < 32 || env.jwtSecret.includes('replace_with')) {
      env.jwtSecret = 'test_jwt_secret_minimum_32_characters_long_12345';
    }

    const app = createApp({ userModel: MemoryUser, useRateLimiter: false });
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    // Dedicated mini Express app to test requireAuth + requireRole + requirePasswordChanged
    const rbacApp = express();
    rbacApp.use(cookieParser());
    const requireAuth = createRequireAuth(MemoryUser);

    rbacApp.get('/rbac/admin-only', requireAuth, requireRole('admin'), (req, res) => {
      res.json({ success: true, rollNumber: req.user.rollNumber });
    });
    rbacApp.get(
      '/rbac/student-only',
      requireAuth,
      requirePasswordChanged,
      requireRole('student'),
      (req, res) => {
        res.json({ success: true, rollNumber: req.user.rollNumber });
      }
    );

    await new Promise((resolve) => {
      rbacServer = http.createServer(rbacApp);
      rbacServer.listen(0, '127.0.0.1', () => {
        rbacBaseUrl = `http://127.0.0.1:${rbacServer.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (rbacServer) await new Promise((resolve) => rbacServer.close(resolve));
  });

  beforeEach(() => {
    MemoryUser.clear();
  });

  it('seeds initial admin idempotently and never overwrites an existing admin password', async () => {
    const first = await seedAdmin({
      userModel: MemoryUser,
      rollNumber: 'admin',
      password: 'AdminPassword123',
    });
    assert.equal(first.created, true);
    assert.equal(first.rollNumber, 'admin');

    const adminRecord = await MemoryUser.findOne({ rollNumber: 'admin' }).select('+passwordHash');
    assert.ok(adminRecord);
    assert.equal(adminRecord.role, 'admin');
    assert.equal(adminRecord.mustChangePassword, false);
    assert.notEqual(adminRecord.passwordHash, 'AdminPassword123');
    assert.equal(await verifyPassword('AdminPassword123', adminRecord.passwordHash), true);

    // Re-run with a different password — must skip and keep original password
    const second = await seedAdmin({
      userModel: MemoryUser,
      rollNumber: 'admin',
      password: 'DifferentPassword999',
    });
    assert.equal(second.created, false);
    assert.equal(second.reason, 'already_exists_by_roll');

    const afterSecond = await MemoryUser.findOne({ rollNumber: 'admin' }).select('+passwordHash');
    assert.equal(await verifyPassword('AdminPassword123', afterSecond.passwordHash), true);
    assert.equal(await verifyPassword('DifferentPassword999', afterSecond.passwordHash), false);
  });

  it('rejects weak or placeholder password during admin seeding', async () => {
    await assert.rejects(
      () =>
        seedAdmin({
          userModel: MemoryUser,
          rollNumber: 'admin',
          password: 'replace_with_strong_admin_password',
        }),
      /INITIAL_ADMIN_PASSWORD/
    );
  });

  it('enforces unique rollNumber and never leaks passwordHash in serialized output', async () => {
    const hash = await hashPassword('StudentPass123');
    const created = await MemoryUser.create({
      rollNumber: '2024001',
      passwordHash: hash,
      role: 'student',
    });

    const safe = serializeSafeUser(created);
    assert.equal(safe.rollNumber, '2024001');
    assert.equal('passwordHash' in safe, false);

    await assert.rejects(
      () =>
        MemoryUser.create({
          rollNumber: '2024001',
          passwordHash: hash,
          role: 'student',
        }),
      /duplicate/i
    );
  });

  it('logs in admin and student with HTTP-only JWT cookie and rejects invalid credentials', async () => {
    await seedAdmin({
      userModel: MemoryUser,
      rollNumber: 'admin',
      password: 'AdminPassword123',
    });
    await MemoryUser.create({
      rollNumber: '2024001',
      passwordHash: await hashPassword('StudentPass123'),
      role: 'student',
      mustChangePassword: true,
    });

    // Wrong password
    const badRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: '2024001', password: 'WrongPassword1' }),
    });
    assert.equal(badRes.status, 401);
    assert.equal(extractCookie(badRes), null);

    // Non-existent user
    const missingRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: '9999999', password: 'StudentPass123' }),
    });
    assert.equal(missingRes.status, 401);

    // Admin login
    const adminRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: 'admin', password: 'AdminPassword123' }),
    });
    const adminBody = await adminRes.json();
    const adminSetCookie = extractCookie(adminRes);

    assert.equal(adminRes.status, 200);
    assert.equal(adminBody.success, true);
    assert.equal(adminBody.user.isAdmin, true);
    assert.equal(adminBody.user.role, 'admin');
    assert.equal('passwordHash' in adminBody.user, false);
    assert.ok(adminSetCookie);
    assert.match(adminSetCookie, /HttpOnly/i);
    assert.match(adminSetCookie, /SameSite=Lax/i);

    // Student login
    const studentRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: '2024001', password: 'StudentPass123' }),
    });
    const studentBody = await studentRes.json();
    const studentSetCookie = extractCookie(studentRes);

    assert.equal(studentRes.status, 200);
    assert.equal(studentBody.user.role, 'student');
    assert.equal(studentBody.user.isAdmin, false);
    assert.equal(studentBody.user.mustChangePassword, true);
    assert.ok(studentSetCookie);
  });

  it('rejects suspended student login and invalidates already-issued session immediately', async () => {
    const student = await MemoryUser.create({
      rollNumber: '2024002',
      passwordHash: await hashPassword('StudentPass123'),
      role: 'student',
      status: 'active',
    });

    // Log in while active
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: '2024002', password: 'StudentPass123' }),
    });
    const cookie = cookiePairFromSetCookie(extractCookie(loginRes));

    // Verify /me works while active
    const meActive = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meActive.status, 200);

    // Suspend user directly in DB
    const stored = MemoryUser._records.get(student.id || student._id);
    stored.status = 'suspended';

    // Existing cookie is immediately rejected
    const meSuspended = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meSuspended.status, 403);

    // New login attempt is rejected
    const loginSuspended = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: '2024002', password: 'StudentPass123' }),
    });
    const suspendedBody = await loginSuspended.json();
    assert.equal(loginSuspended.status, 403);
    assert.match(suspendedBody.error, /suspended/i);
  });

  it('rejects missing, tampered, or expired JWT cookies on /api/auth/me', async () => {
    const noCookie = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(noCookie.status, 401);

    const tampered = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: `${env.cookieName}=tampered.jwt.token` },
    });
    assert.equal(tampered.status, 401);

    const expiredToken = jwt.sign(
      { sub: 'fakeid', rollNumber: '2024001', role: 'student', tokenVersion: 0 },
      env.jwtSecret,
      { expiresIn: -10 }
    );
    const expiredRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: `${env.cookieName}=${expiredToken}` },
    });
    assert.equal(expiredRes.status, 401);
  });

  it('enforces forced password change, revokes old tokens on password change, and clears cookie on logout', async () => {
    await MemoryUser.create({
      rollNumber: '2024003',
      passwordHash: await hashPassword('TempPass123'),
      role: 'student',
      mustChangePassword: true,
      tokenVersion: 0,
    });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: '2024003', password: 'TempPass123' }),
    });
    const oldCookie = cookiePairFromSetCookie(extractCookie(loginRes));

    // Blocked from regular student route while mustChangePassword === true
    const blockedRes = await fetch(`${rbacBaseUrl}/rbac/student-only`, {
      headers: { Cookie: oldCookie },
    });
    const blockedBody = await blockedRes.json();
    assert.equal(blockedRes.status, 403);
    assert.equal(blockedBody.code, 'PASSWORD_CHANGE_REQUIRED');

    // Reject wrong current password
    const wrongCurrent = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: oldCookie },
      body: JSON.stringify({ currentPassword: 'WrongTemp1', newPassword: 'NewSecurePass1' }),
    });
    assert.equal(wrongCurrent.status, 401);

    // Reject weak new password
    const weakNew = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: oldCookie },
      body: JSON.stringify({ currentPassword: 'TempPass123', newPassword: 'short' }),
    });
    assert.equal(weakNew.status, 400);

    // Valid password change
    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: oldCookie },
      body: JSON.stringify({ currentPassword: 'TempPass123', newPassword: 'NewSecurePass1' }),
    });
    const changeBody = await changeRes.json();
    const newSetCookie = extractCookie(changeRes);
    assert.equal(changeRes.status, 200);
    assert.equal(changeBody.user.mustChangePassword, false);
    assert.ok(newSetCookie);
    const newCookie = cookiePairFromSetCookie(newSetCookie);

    // Old cookie is revoked immediately due to tokenVersion increment
    const oldCookieCheck = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: oldCookie },
    });
    assert.equal(oldCookieCheck.status, 401);

    // New cookie accesses student route successfully
    const allowedRes = await fetch(`${rbacBaseUrl}/rbac/student-only`, {
      headers: { Cookie: newCookie },
    });
    assert.equal(allowedRes.status, 200);

    // Logout clears cookie
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: newCookie },
    });
    assert.equal(logoutRes.status, 200);
    const clearedHeader = extractCookie(logoutRes);
    assert.ok(clearedHeader);
    assert.match(clearedHeader, /Expires=Thu, 01 Jan 1970/i);
  });

  it('enforces RBAC between Admin and Student roles', async () => {
    await seedAdmin({
      userModel: MemoryUser,
      rollNumber: 'admin',
      password: 'AdminPassword123',
    });
    await MemoryUser.create({
      rollNumber: '2024004',
      passwordHash: await hashPassword('StudentPass123'),
      role: 'student',
      mustChangePassword: false,
    });

    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: 'admin', password: 'AdminPassword123' }),
    });
    const adminCookie = cookiePairFromSetCookie(extractCookie(adminLogin));

    const studentLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: '2024004', password: 'StudentPass123' }),
    });
    const studentCookie = cookiePairFromSetCookie(extractCookie(studentLogin));

    // Student cannot access admin route
    const studentOnAdmin = await fetch(`${rbacBaseUrl}/rbac/admin-only`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(studentOnAdmin.status, 403);

    // Admin can access admin route
    const adminOnAdmin = await fetch(`${rbacBaseUrl}/rbac/admin-only`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminOnAdmin.status, 200);

    // Admin cannot access student-only route
    const adminOnStudent = await fetch(`${rbacBaseUrl}/rbac/student-only`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminOnStudent.status, 403);
  });

  it('enforces login rate limiting and Origin CSRF protection when rate limiter is active', async () => {
    const rateLimitedApp = createApp({ userModel: MemoryUser, useRateLimiter: true });
    let rlServer;
    let rlUrl;
    await new Promise((resolve) => {
      rlServer = http.createServer(rateLimitedApp);
      rlServer.listen(0, '127.0.0.1', () => {
        rlUrl = `http://127.0.0.1:${rlServer.address().port}`;
        resolve();
      });
    });

    try {
      // Missing Origin rejected even with rate limiter enabled
      const noOrigin = await fetch(`${rlUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rollNumber: '2024001', password: 'bad' }),
      });
      assert.equal(noOrigin.status, 403);

      // Exceed loginLimiter (10 attempts per 15 min)
      let hit429 = false;
      for (let i = 0; i < 12; i++) {
        const res = await fetch(`${rlUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
          body: JSON.stringify({ rollNumber: '2024001', password: 'WrongPassword1' }),
        });
        if (res.status === 429) {
          hit429 = true;
          break;
        }
      }
      assert.equal(hit429, true);
    } finally {
      await new Promise((resolve) => rlServer.close(resolve));
    }
  });
});
