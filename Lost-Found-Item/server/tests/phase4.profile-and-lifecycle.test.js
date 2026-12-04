import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import User from '../src/models/User.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { seedAdmin } from '../scripts/seedAdmin.js';

const ORIGIN = 'http://localhost:5173';

function createMemoryUserModel() {
  const records = new Map();

  class MemoryUserDoc {
    constructor(data) {
      const normalized = { ...data };
      if (normalized.email === '' || normalized.email === null) delete normalized.email;
      const validated = new User(normalized);
      const err = validated.validateSync({
        pathsToSkip: normalized.passwordHash === undefined ? ['passwordHash'] : [],
      });
      if (err) throw err;

      Object.assign(this, {
        _id: validated._id.toString(),
        rollNumber: validated.rollNumber,
        email: validated.email,
        passwordHash: data.passwordHash,
        role: validated.role,
        status: validated.status,
        mustChangePassword: validated.mustChangePassword,
        tokenVersion: validated.tokenVersion,
        profile: validated.profile ? validated.profile.toObject() : {},
        createdBy: validated.createdBy || null,
        lastLoginAt: validated.lastLoginAt || null,
        passwordChangedAt: validated.passwordChangedAt || null,
        createdAt: data.createdAt || new Date(),
        updatedAt: data.updatedAt || new Date(),
      });
    }

    async save() {
      const validated = new User(this);
      const err = validated.validateSync({
        pathsToSkip: this.passwordHash === undefined ? ['passwordHash'] : [],
      });
      if (err) throw err;
      this.updatedAt = new Date();
      const existing = records.get(this._id);
      const toStore = { ...this };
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

  const wrapSingle = (rec) => {
    if (!rec) {
      const empty = Promise.resolve(null);
      empty.select = () => Promise.resolve(null);
      return empty;
    }
    const build = (includeHash) => {
      const copy = new MemoryUserDoc({ ...rec });
      if (!includeHash) delete copy.passwordHash;
      return copy;
    };
    const promise = Promise.resolve(build(false));
    promise.select = (fields) => Promise.resolve(build(String(fields).includes('+passwordHash')));
    return promise;
  };

  return {
    clear() {
      records.clear();
    },
    async create(data) {
      const doc = new MemoryUserDoc(data);
      records.set(doc._id, { ...doc });
      return wrapSingle(doc);
    },
    findOne(filter = {}) {
      for (const rec of records.values()) {
        let match = true;
        for (const [k, v] of Object.entries(filter)) {
          if (rec[k] !== v) {
            match = false;
            break;
          }
        }
        if (match) return wrapSingle(rec);
      }
      return wrapSingle(null);
    },
    findById(id) {
      return wrapSingle(records.get(String(id)) || null);
    },
    find() {
      const queryObj = {
        sort() { return queryObj; },
        skip() { return queryObj; },
        limit() { return queryObj; },
        then(resolve) { return Promise.resolve([]).then(resolve); },
      };
      return queryObj;
    },
    async countDocuments() {
      return 0;
    },
  };
}

const cookieFromRes = (res) => {
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const match = setCookies.find((h) => h.startsWith(`${env.cookieName}=`));
  return match ? match.split(';')[0] : null;
};

describe('Phase 4: Profile API & Complete Auth Lifecycle', () => {
  const UserModel = createMemoryUserModel();
  let server;
  let baseUrl;

  before(async () => {
    if (!env.jwtSecret || env.jwtSecret.length < 32 || env.jwtSecret.includes('replace_with')) {
      env.jwtSecret = 'test_jwt_secret_minimum_32_characters_long_12345';
    }
    const app = createApp({ userModel: UserModel, auditLogModel: null, useRateLimiter: false });
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(async () => {
    UserModel.clear();
    await seedAdmin({
      userModel: UserModel,
      rollNumber: 'admin',
      password: 'AdminPassword123',
    });
  });

  it('completes full lifecycle: admin provisions student -> forced password change -> profile setup -> session refresh -> password update', async () => {
    // 1. Admin logs in
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: 'admin', password: 'AdminPassword123' }),
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = cookieFromRes(adminLogin);

    // 2. Admin creates student
    const createRes = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ rollNumber: '2024501', password: 'TempPassword1' }),
    });
    assert.equal(createRes.status, 201);
    const createdBody = await createRes.json();
    assert.equal(createdBody.student.mustChangePassword, true);
    assert.equal(createdBody.student.hasProfile, false);

    // 3. Student logs in with temporary password
    const studentLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber: '2024501', password: 'TempPassword1' }),
    });
    assert.equal(studentLogin.status, 200);
    let studentCookie = cookieFromRes(studentLogin);
    const loginBody = await studentLogin.json();
    assert.equal(loginBody.user.mustChangePassword, true);

    // 4. Student blocked from updating profile before changing temporary password
    const blockedProfile = await fetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: studentCookie },
      body: JSON.stringify({
        name: 'Riya Sharma',
        department: 'Computer Science & Engineering',
        year: 'Second Year (SY)',
        hostel: 'Hostel C — Girls',
        roomNumber: '205',
      }),
    });
    assert.equal(blockedProfile.status, 403);
    assert.equal((await blockedProfile.json()).code, 'PASSWORD_CHANGE_REQUIRED');

    // 5. Student changes temporary password
    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: studentCookie },
      body: JSON.stringify({ currentPassword: 'TempPassword1', newPassword: 'MyNewPassword2' }),
    });
    assert.equal(changeRes.status, 200);
    studentCookie = cookieFromRes(changeRes);
    const changeBody = await changeRes.json();
    assert.equal(changeBody.user.mustChangePassword, false);

    // 6. Student completes profile setup
    const setupRes = await fetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: studentCookie },
      body: JSON.stringify({
        name: 'Riya Sharma',
        department: 'Computer Science & Engineering',
        year: 'Second Year (SY)',
        hostel: 'Hostel C — Girls',
        roomNumber: '205',
        phone: '9876543210',
        setupComplete: true,
      }),
    });
    assert.equal(setupRes.status, 200);
    const setupBody = await setupRes.json();
    assert.equal(setupBody.user.hasProfile, true);
    assert.equal(setupBody.user.profile.name, 'Riya Sharma');

    // 7. Browser refresh restores complete user state via /api/auth/me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.rollNumber, '2024501');
    assert.equal(meBody.user.hasProfile, true);
    assert.equal(meBody.user.mustChangePassword, false);
    assert.equal(meBody.user.profile.roomNumber, '205');

    // 8. Updating profile with protected fields is rejected
    const forbiddenField = await fetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: studentCookie },
      body: JSON.stringify({ role: 'admin', name: 'Hacker' }),
    });
    assert.equal(forbiddenField.status, 400);
  });
});
