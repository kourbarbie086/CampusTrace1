import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import User from '../src/models/User.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { hashPassword, verifyPassword } from '../src/utils/password.js';
import { seedAdmin } from '../scripts/seedAdmin.js';

const ORIGIN = 'http://localhost:5173';

function getNestedValue(obj, path) {
  return path.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function matchesFilter(doc, filter = {}) {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$or') {
      const anyMatch = cond.some((subFilter) => matchesFilter(doc, subFilter));
      if (!anyMatch) return false;
      continue;
    }

    const val = getNestedValue(doc, key);
    if (cond instanceof RegExp) {
      if (typeof val !== 'string' || !cond.test(val)) return false;
    } else if (val !== cond) {
      return false;
    }
  }
  return true;
}

function createPhase3MemoryStores() {
  const records = new Map();
  const auditLogs = [];

  class MemoryUserDoc {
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
      if (this.email === '' || this.email === null) {
        this.email = undefined;
      }
      const validated = new User(this);
      const err = validated.validateSync({
        pathsToSkip: this.passwordHash === undefined ? ['passwordHash'] : [],
      });
      if (err) throw err;

      for (const [id, existing] of records.entries()) {
        if (id === this._id) continue;
        if (existing.rollNumber === this.rollNumber) {
          const dupErr = new Error('E11000 duplicate key error rollNumber');
          dupErr.code = 11000;
          throw dupErr;
        }
        if (this.email && existing.email && existing.email === this.email) {
          const dupErr = new Error('E11000 duplicate key error email');
          dupErr.code = 11000;
          throw dupErr;
        }
      }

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
    const buildDoc = (includeHash) => {
      const copy = new MemoryUserDoc({ ...rec });
      if (!includeHash) delete copy.passwordHash;
      return copy;
    };
    const promise = Promise.resolve(buildDoc(false));
    promise.select = (fields) => Promise.resolve(buildDoc(String(fields).includes('+passwordHash')));
    return promise;
  };

  const UserModel = {
    _records: records,
    clear() {
      records.clear();
      auditLogs.length = 0;
    },
    async create(data) {
      for (const existing of records.values()) {
        if (existing.rollNumber === data.rollNumber) {
          const dupErr = new Error('E11000 duplicate key error rollNumber');
          dupErr.code = 11000;
          throw dupErr;
        }
        if (data.email && existing.email === String(data.email).toLowerCase()) {
          const dupErr = new Error('E11000 duplicate key error email');
          dupErr.code = 11000;
          throw dupErr;
        }
      }
      const doc = new MemoryUserDoc(data);
      records.set(doc._id, { ...doc });
      return wrapSingle(doc);
    },
    findOne(filter) {
      for (const rec of records.values()) {
        if (matchesFilter(rec, filter)) {
          return wrapSingle(rec);
        }
      }
      return wrapSingle(null);
    },
    findById(id) {
      const rec = records.get(String(id)) || null;
      return wrapSingle(rec);
    },
    find(filter = {}) {
      let results = [...records.values()].filter((rec) => matchesFilter(rec, filter));
      let sortSpec = null;
      let skipCount = 0;
      let limitCount = null;

      const exec = async () => {
        let out = [...results];
        if (sortSpec && sortSpec.createdAt) {
          out.sort((a, b) => (a.createdAt - b.createdAt) * sortSpec.createdAt);
        }
        if (skipCount > 0) out = out.slice(skipCount);
        if (limitCount !== null) out = out.slice(0, limitCount);
        return out.map((rec) => {
          const d = new MemoryUserDoc({ ...rec });
          delete d.passwordHash;
          return d;
        });
      };

      const queryObj = {
        sort(spec) {
          sortSpec = spec;
          return queryObj;
        },
        skip(n) {
          skipCount = n;
          return queryObj;
        },
        limit(n) {
          limitCount = n;
          return queryObj;
        },
        then(resolve, reject) {
          return exec().then(resolve, reject);
        },
      };
      return queryObj;
    },
    async countDocuments(filter = {}) {
      return [...records.values()].filter((rec) => matchesFilter(rec, filter)).length;
    },
    async deleteOne(filter = {}) {
      for (const [id, rec] of records.entries()) {
        if (matchesFilter(rec, filter)) {
          records.delete(id);
          return { deletedCount: 1 };
        }
      }
      return { deletedCount: 0 };
    },
  };

  const AuditLogModel = {
    logs: auditLogs,
    async create(entry) {
      const saved = { ...entry, createdAt: new Date() };
      auditLogs.push(saved);
      return saved;
    },
  };

  return { UserModel, AuditLogModel };
}

const cookieFromLogin = (res) => {
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const match = setCookies.find((h) => h.startsWith(`${env.cookieName}=`));
  return match ? match.split(';')[0] : null;
};

describe('Phase 3: Admin Student Management APIs', () => {
  const { UserModel, AuditLogModel } = createPhase3MemoryStores();
  let server;
  let baseUrl;

  before(async () => {
    if (!env.jwtSecret || env.jwtSecret.length < 32 || env.jwtSecret.includes('replace_with')) {
      env.jwtSecret = 'test_jwt_secret_minimum_32_characters_long_12345';
    }

    const app = createApp({ userModel: UserModel, auditLogModel: AuditLogModel, useRateLimiter: false });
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

  async function loginAs(rollNumber, password) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber, password }),
    });
    return { res, cookie: cookieFromLogin(res) };
  }

  it('rejects unauthenticated and non-admin requests across student management endpoints', async () => {
    await UserModel.create({
      rollNumber: '2024001',
      passwordHash: await hashPassword('StudentPass123'),
      role: 'student',
      mustChangePassword: false,
    });
    const { cookie: studentCookie } = await loginAs('2024001', 'StudentPass123');

    const endpoints = [
      ['GET', '/api/admin/students'],
      ['POST', '/api/admin/students'],
      ['GET', '/api/admin/students/2024001'],
      ['PATCH', '/api/admin/students/2024001'],
      ['PATCH', '/api/admin/students/2024001/status'],
      ['POST', '/api/admin/students/2024001/reset-password'],
      ['DELETE', '/api/admin/students/2024001'],
    ];

    for (const [method, path] of endpoints) {
      const unauth = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({}),
      });
      assert.equal(unauth.status, 401, `Expected 401 for unauth ${method} ${path}`);

      const nonAdmin = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { Origin: ORIGIN, Cookie: studentCookie, 'Content-Type': 'application/json' },
        body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify({}),
      });
      assert.equal(nonAdmin.status, 403, `Expected 403 for student ${method} ${path}`);
    }
  });

  it('creates students with bcrypt hashing, enforces duplicate rollNumber and email checks, and never leaks passwordHash', async () => {
    const { cookie: adminCookie } = await loginAs('admin', 'AdminPassword123');

    const createRes = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({
        rollNumber: '2024010',
        email: 'Alice.Smith@Campus.Edu',
        password: 'TempPassword123',
        name: 'Alice Smith',
        department: 'Computer Science & Engineering',
        year: 'Second Year (SY)',
        hostel: 'Hostel C — Girls',
        roomNumber: 'C-204',
        phone: '9876543210',
      }),
    });
    const createBody = await createRes.json();

    assert.equal(createRes.status, 201);
    assert.equal(createBody.success, true);
    assert.equal(createBody.student.rollNumber, '2024010');
    assert.equal(createBody.student.email, 'alice.smith@campus.edu');
    assert.equal(createBody.student.mustChangePassword, true);
    assert.equal(createBody.student.status, 'active');
    assert.equal('passwordHash' in createBody.student, false);
    assert.equal('password' in createBody.student, false);

    // Verify bcrypt hash stored in DB
    const stored = await UserModel.findOne({ rollNumber: '2024010' }).select('+passwordHash');
    assert.ok(stored.passwordHash.startsWith('$2'));
    assert.equal(await verifyPassword('TempPassword123', stored.passwordHash), true);

    // Duplicate rollNumber
    const dupRoll = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({
        rollNumber: '2024010',
        email: 'other@campus.edu',
        password: 'TempPassword123',
      }),
    });
    assert.equal(dupRoll.status, 409);

    // Duplicate email (case-insensitive)
    const dupEmail = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({
        rollNumber: '2024011',
        email: 'ALICE.SMITH@campus.edu',
        password: 'TempPassword123',
      }),
    });
    assert.equal(dupEmail.status, 409);

    // Two students without email both succeed (sparse email)
    const noEmail1 = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ rollNumber: '2024012', password: 'TempPassword123' }),
    });
    const noEmail2 = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ rollNumber: '2024013', password: 'TempPassword123' }),
    });
    assert.equal(noEmail1.status, 201);
    assert.equal(noEmail2.status, 201);
  });

  it('rejects invalid input when creating or updating students', async () => {
    const { cookie: adminCookie } = await loginAs('admin', 'AdminPassword123');

    const badRoll = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ rollNumber: 'ab', password: 'TempPassword123' }),
    });
    assert.equal(badRoll.status, 400);

    const badEmail = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ rollNumber: '2024020', email: 'not-an-email', password: 'TempPassword123' }),
    });
    assert.equal(badEmail.status, 400);

    const weakPassword = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ rollNumber: '2024020', password: 'weak' }),
    });
    assert.equal(weakPassword.status, 400);
  });

  it('supports search, filtering by department and status, pagination, and individual student retrieval', async () => {
    const { cookie: adminCookie } = await loginAs('admin', 'AdminPassword123');
    const now = Date.now();
    const sampleStudents = [
      {
        rollNumber: '2024101',
        email: 'aarav@campus.edu',
        name: 'Aarav Patel',
        department: 'Computer Science & Engineering',
        status: 'active',
        createdAt: new Date(now + 1000),
      },
      {
        rollNumber: '2024102',
        email: 'bhavna@campus.edu',
        name: 'Bhavna Nair',
        department: 'Mechanical Engineering',
        status: 'suspended',
        createdAt: new Date(now + 2000),
      },
      {
        rollNumber: '2024103',
        email: 'chirag@campus.edu',
        name: 'Chirag Verma',
        department: 'Computer Science & Engineering',
        status: 'active',
        createdAt: new Date(now + 3000),
      },
      {
        rollNumber: '2024104',
        email: 'diya@campus.edu',
        name: 'Diya Kapoor',
        department: 'Information Technology',
        status: 'active',
        createdAt: new Date(now + 4000),
      },
    ];

    for (const s of sampleStudents) {
      await UserModel.create({
        rollNumber: s.rollNumber,
        email: s.email,
        passwordHash: await hashPassword('TempPass123'),
        role: 'student',
        status: s.status,
        createdAt: s.createdAt,
        profile: { name: s.name, department: s.department, year: 'Second Year (SY)', setupComplete: true },
      });
    }

    // List excludes admin account
    const allRes = await fetch(`${baseUrl}/api/admin/students?page=1&limit=2`, {
      headers: { Cookie: adminCookie },
    });
    const allBody = await allRes.json();
    assert.equal(allRes.status, 200);
    assert.equal(allBody.students.length, 2);
    assert.equal(allBody.pagination.total, 4);
    assert.equal(allBody.pagination.totalPages, 2);
    assert.equal(allBody.pagination.hasNextPage, true);
    assert.equal(allBody.summary.totalStudents, 4);
    assert.equal(allBody.summary.activeCount, 3);
    assert.equal(allBody.summary.suspendedCount, 1);

    // Search by name
    const searchName = await fetch(`${baseUrl}/api/admin/students?search=bhavna`, {
      headers: { Cookie: adminCookie },
    });
    const searchNameBody = await searchName.json();
    assert.equal(searchNameBody.students.length, 1);
    assert.equal(searchNameBody.students[0].rollNumber, '2024102');

    // Search by email
    const searchEmail = await fetch(`${baseUrl}/api/admin/students?search=chirag@campus`, {
      headers: { Cookie: adminCookie },
    });
    const searchEmailBody = await searchEmail.json();
    assert.equal(searchEmailBody.students.length, 1);
    assert.equal(searchEmailBody.students[0].rollNumber, '2024103');

    // Filter by department + status
    const filterRes = await fetch(
      `${baseUrl}/api/admin/students?department=${encodeURIComponent('Computer Science & Engineering')}&status=active`,
      { headers: { Cookie: adminCookie } }
    );
    const filterBody = await filterRes.json();
    assert.equal(filterBody.students.length, 2);

    // Get individual student by rollNumber and by id
    const detailRes = await fetch(`${baseUrl}/api/admin/students/2024101`, {
      headers: { Cookie: adminCookie },
    });
    const detailBody = await detailRes.json();
    assert.equal(detailRes.status, 200);
    assert.equal(detailBody.student.profile.name, 'Aarav Patel');

    // Cannot access admin account via student endpoint
    const adminAccess = await fetch(`${baseUrl}/api/admin/students/admin`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminAccess.status, 403);
  });

  it('updates student information safely without overwriting passwordHash', async () => {
    const { cookie: adminCookie } = await loginAs('admin', 'AdminPassword123');
    const originalHash = await hashPassword('StudentSecret1');
    const created = await UserModel.create({
      rollNumber: '2024201',
      email: 'old@campus.edu',
      passwordHash: originalHash,
      role: 'student',
      profile: {
        name: 'Old Name',
        department: 'Physics',
        year: 'First Year (FY)',
        hostel: 'Hostel A — Boys',
        roomNumber: '101',
      },
    });

    // Reject protected field mutation
    const badPatch = await fetch(`${baseUrl}/api/admin/students/${created.id || created._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(badPatch.status, 400);

    // Valid update (switches to Day Scholar, clears roomNumber)
    const updateRes = await fetch(`${baseUrl}/api/admin/students/${created.id || created._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({
        name: 'New Name',
        email: 'new@campus.edu',
        department: 'Mathematics',
        hostel: 'Not a Hosteler (Day Scholar)',
        roomNumber: '999',
      }),
    });
    const updateBody = await updateRes.json();
    assert.equal(updateRes.status, 200);
    assert.equal(updateBody.student.profile.name, 'New Name');
    assert.equal(updateBody.student.email, 'new@campus.edu');
    assert.equal(updateBody.student.profile.roomNumber, '');

    // Password remains untouched
    const reloaded = await UserModel.findById(created.id || created._id).select('+passwordHash');
    assert.equal(reloaded.passwordHash, originalHash);
  });

  it('activates, deactivates (with immediate session revocation), resets password, and safely deletes students', async () => {
    const { cookie: adminCookie } = await loginAs('admin', 'AdminPassword123');
    await UserModel.create({
      rollNumber: '2024301',
      passwordHash: await hashPassword('InitialPass1'),
      role: 'student',
      status: 'active',
      mustChangePassword: false,
    });

    const { cookie: studentCookie } = await loginAs('2024301', 'InitialPass1');
    assert.ok(studentCookie);

    // Deactivate student
    const suspendRes = await fetch(`${baseUrl}/api/admin/students/2024301/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ status: 'suspended' }),
    });
    assert.equal(suspendRes.status, 200);
    assert.equal((await suspendRes.json()).student.status, 'suspended');

    // Active student session is immediately invalidated
    const meAfterSuspend = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: studentCookie },
    });
    assert.equal(meAfterSuspend.status, 403);

    // Deactivated student cannot log in
    const blockedLogin = await loginAs('2024301', 'InitialPass1');
    assert.equal(blockedLogin.res.status, 403);

    // Activate student again
    const activateRes = await fetch(`${baseUrl}/api/admin/students/2024301/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ status: 'active' }),
    });
    assert.equal(activateRes.status, 200);
    assert.equal((await activateRes.json()).student.status, 'active');

    // Reset student password forces password change
    const resetRes = await fetch(`${baseUrl}/api/admin/students/2024301/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ newPassword: 'ResetTemp99' }),
    });
    const resetBody = await resetRes.json();
    assert.equal(resetRes.status, 200);
    assert.equal(resetBody.student.mustChangePassword, true);

    const loginAfterReset = await loginAs('2024301', 'ResetTemp99');
    assert.equal(loginAfterReset.res.status, 200);

    // Admin cannot delete admin account
    const deleteAdmin = await fetch(`${baseUrl}/api/admin/students/admin`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(deleteAdmin.status, 403);

    // Delete student account
    const deleteRes = await fetch(`${baseUrl}/api/admin/students/2024301`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(deleteRes.status, 200);

    // Verify deleted
    const afterDelete = await fetch(`${baseUrl}/api/admin/students/2024301`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(afterDelete.status, 404);
    assert.ok(AuditLogModel.logs.some((l) => l.action === 'DELETE_STUDENT' && l.targetRollNumber === '2024301'));
  });
});
