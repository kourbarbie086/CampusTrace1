import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import User from '../src/models/User.js';
import Item from '../src/models/Item.js';
import Claim from '../src/models/Claim.js';
import Chat from '../src/models/Chat.js';
import Message from '../src/models/Message.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';
import { seedAdmin } from '../scripts/seedAdmin.js';

const ORIGIN = 'http://localhost:5173';

function getNested(obj, path) {
  return path.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), obj);
}

function matchesQuery(doc, filter = {}) {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$or') {
      if (!cond.some((sub) => matchesQuery(doc, sub))) return false;
      continue;
    }
    const val = getNested(doc, key);
    if (cond instanceof RegExp) {
      if (typeof val !== 'string' || !cond.test(val)) return false;
    } else if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      if ('$in' in cond && !cond.$in.includes(val)) return false;
      if ('$ne' in cond && String(val) === String(cond.$ne)) return false;
      if ('$gte' in cond && (val == null || val < cond.$gte)) return false;
      if ('$lte' in cond && (val == null || val > cond.$lte)) return false;
    } else if (String(val) !== String(cond)) {
      if (val !== cond) return false;
    }
  }
  return true;
}

function createCollectionStore(MongooseModel, { isUser = false } = {}) {
  const records = new Map();

  class MemDoc {
    constructor(data) {
      const validated = new MongooseModel(data);
      const err = validated.validateSync({
        pathsToSkip: isUser && data.passwordHash === undefined ? ['passwordHash'] : [],
      });
      if (err) throw err;

      Object.assign(this, validated.toObject(), {
        _id: validated._id.toString(),
        createdAt: data.createdAt || new Date(),
        updatedAt: data.updatedAt || new Date(),
      });
      if (isUser && data.passwordHash !== undefined) {
        this.passwordHash = data.passwordHash;
      }
    }

    async save() {
      const validated = new MongooseModel(this);
      const err = validated.validateSync({
        pathsToSkip: isUser && this.passwordHash === undefined ? ['passwordHash'] : [],
      });
      if (err) throw err;
      this.updatedAt = new Date();
      const existing = records.get(this._id);
      const toStore = { ...this };
      if (isUser && toStore.passwordHash === undefined && existing?.passwordHash !== undefined) {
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
      if (isUser) delete clone.passwordHash;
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
      const copy = new MemDoc({ ...rec });
      if (isUser && !includeHash) delete copy.passwordHash;
      return copy;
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
      const doc = new MemDoc(data);
      records.set(doc._id, { ...doc });
      return wrapSingle(doc);
    },
    findOne(filter = {}) {
      for (const rec of records.values()) {
        if (matchesQuery(rec, filter)) return wrapSingle(rec);
      }
      return wrapSingle(null);
    },
    findById(id) {
      return wrapSingle(records.get(String(id)) || null);
    },
    find(filter = {}) {
      const matched = [...records.values()].filter((rec) => matchesQuery(rec, filter));
      let sortSpec = null;
      let skipCount = 0;
      let limitCount = null;

      const exec = async () => {
        let out = [...matched];
        if (sortSpec) {
          const [[sortKey, sortDir]] = Object.entries(sortSpec);
          out.sort((a, b) => {
            const av = a[sortKey] ? new Date(a[sortKey]).getTime() : 0;
            const bv = b[sortKey] ? new Date(b[sortKey]).getTime() : 0;
            return (av - bv) * sortDir;
          });
        }
        if (skipCount > 0) out = out.slice(skipCount);
        if (limitCount !== null) out = out.slice(0, limitCount);
        return out.map((rec) => {
          const d = new MemDoc({ ...rec });
          if (isUser) delete d.passwordHash;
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
      return [...records.values()].filter((rec) => matchesQuery(rec, filter)).length;
    },
    async updateMany(filter = {}, update = {}) {
      const setObj = update.$set || {};
      let modifiedCount = 0;
      for (const [id, rec] of records.entries()) {
        if (matchesQuery(rec, filter)) {
          records.set(id, { ...rec, ...setObj, updatedAt: new Date() });
          modifiedCount++;
        }
      }
      return { modifiedCount };
    },
    async deleteOne(filter = {}) {
      for (const [id, rec] of records.entries()) {
        if (matchesQuery(rec, filter)) {
          records.delete(id);
          return { deletedCount: 1 };
        }
      }
      return { deletedCount: 0 };
    },
    async deleteMany(filter = {}) {
      let deletedCount = 0;
      for (const [id, rec] of records.entries()) {
        if (matchesQuery(rec, filter)) {
          records.delete(id);
          deletedCount++;
        }
      }
      return { deletedCount };
    },
  };
}

const cookieFromRes = (res) => {
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const match = setCookies.find((h) => h.startsWith(`${env.cookieName}=`));
  return match ? match.split(';')[0] : null;
};

describe('Phase 5: Lost & Found Items, Claims, Chats & Migration APIs', () => {
  const UserModel = createCollectionStore(User, { isUser: true });
  const ItemModel = createCollectionStore(Item);
  const ClaimModel = createCollectionStore(Claim);
  const ChatModel = createCollectionStore(Chat);
  const MessageModel = createCollectionStore(Message);
  const auditLogs = [];
  const AuditLogModel = {
    async create(entry) {
      auditLogs.push(entry);
      return entry;
    },
  };

  let server;
  let baseUrl;

  before(async () => {
    if (!env.jwtSecret || env.jwtSecret.length < 32 || env.jwtSecret.includes('replace_with')) {
      env.jwtSecret = 'test_jwt_secret_minimum_32_characters_long_12345';
    }
    const app = createApp({
      userModel: UserModel,
      itemModel: ItemModel,
      claimModel: ClaimModel,
      chatModel: ChatModel,
      messageModel: MessageModel,
      auditLogModel: AuditLogModel,
      useRateLimiter: false,
    });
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
    ItemModel.clear();
    ClaimModel.clear();
    ChatModel.clear();
    MessageModel.clear();
    auditLogs.length = 0;

    await seedAdmin({ userModel: UserModel, rollNumber: 'admin', password: 'AdminPassword123' });
    await UserModel.create({
      rollNumber: '2024001',
      passwordHash: await hashPassword('StudentPass1'),
      role: 'student',
      mustChangePassword: false,
      profile: {
        name: 'Hosteler One',
        department: 'Computer Science & Engineering',
        year: 'Second Year (SY)',
        hostel: 'Hostel A — Boys',
        roomNumber: '204',
        setupComplete: true,
      },
    });
    await UserModel.create({
      rollNumber: '2024002',
      passwordHash: await hashPassword('StudentPass2'),
      role: 'student',
      mustChangePassword: false,
      profile: {
        name: 'Day Scholar Two',
        department: 'Mechanical Engineering',
        year: 'Third Year (TY)',
        hostel: 'Not a Hosteler (Day Scholar)',
        setupComplete: true,
      },
    });
    await UserModel.create({
      rollNumber: '2024003',
      passwordHash: await hashPassword('StudentPass3'),
      role: 'student',
      mustChangePassword: false,
      profile: {
        name: 'Hosteler Three',
        department: 'Information Technology',
        year: 'Final Year',
        hostel: 'Hostel C — Girls',
        roomNumber: '110',
        setupComplete: true,
      },
    });
  });

  async function loginAs(rollNumber, password) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber, password }),
    });
    return cookieFromRes(res);
  }

  it('rejects unauthenticated access to items, claims, and chats endpoints', async () => {
    const endpoints = [
      ['GET', '/api/items'],
      ['POST', '/api/items'],
      ['GET', '/api/claims/my'],
      ['GET', '/api/claims'],
      ['GET', '/api/chats'],
    ];

    for (const [method, path] of endpoints) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify({}),
      });
      assert.equal(res.status, 401, `Expected 401 for unauth ${method} ${path}`);
    }
  });

  it('creates lost and found items, validates image data URLs, and enforces admin/day-scholar rules', async () => {
    const adminCookie = await loginAs('admin', 'AdminPassword123');
    const hostelerCookie = await loginAs('2024001', 'StudentPass1');
    const dayScholarCookie = await loginAs('2024002', 'StudentPass2');

    // Admin cannot post items (monitoring only)
    const adminCreate = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({
        type: 'lost',
        module: 'campus',
        title: 'Admin Test Item',
        description: 'Should be blocked for admin',
        category: 'others',
        location: 'Library',
        date: '2026-12-01',
      }),
    });
    assert.equal(adminCreate.status, 403);

    // Day Scholar cannot post in hostel module
    const dayScholarHostel = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: dayScholarCookie },
      body: JSON.stringify({
        type: 'lost',
        module: 'hostel',
        hostel: 'Hostel A — Boys',
        title: 'Hostel Key',
        description: 'Lost near hostel gate',
        category: 'keys',
        location: 'Corridor',
        date: '2026-12-01',
      }),
    });
    assert.equal(dayScholarHostel.status, 403);

    // Reject unsafe SVG/script image payload
    const badImage = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: hostelerCookie },
      body: JSON.stringify({
        type: 'lost',
        module: 'campus',
        title: 'Bad Image Item',
        description: 'Testing image validation',
        category: 'electronics',
        location: 'Library',
        date: '2026-12-01',
        image: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      }),
    });
    assert.equal(badImage.status, 400);

    // Valid lost item with PNG data URL
    const lostRes = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: hostelerCookie },
      body: JSON.stringify({
        type: 'lost',
        module: 'campus',
        title: 'Black HP Laptop Charger',
        description: 'Lost near reading room table 4 with blue tape.',
        category: 'electronics',
        location: 'Library',
        date: '2026-12-01',
        image: 'data:image/png;base64,iVBORw0KGgo=',
      }),
    });
    const lostBody = await lostRes.json();
    assert.equal(lostRes.status, 201);
    assert.equal(lostBody.item.type, 'lost');
    assert.equal(lostBody.item.reportedBy, '2024001');
    assert.equal(lostBody.item.reporterDepartment, 'Computer Science & Engineering');

    // Valid found hostel item
    const foundRes = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: hostelerCookie },
      body: JSON.stringify({
        type: 'found',
        module: 'hostel',
        hostel: 'Hostel A — Boys',
        title: 'Silver Casio Watch',
        description: 'Found on gym bench after evening session.',
        category: 'accessories',
        location: 'Gym',
        date: '2026-12-02',
      }),
    });
    assert.equal(foundRes.status, 201);
  });

  it('supports search, filtering, pagination, 30-day student visibility, ownership checks on update/delete', async () => {
    const adminCookie = await loginAs('admin', 'AdminPassword123');
    const student1Cookie = await loginAs('2024001', 'StudentPass1');
    const student2Cookie = await loginAs('2024002', 'StudentPass2');

    // Create 1 recent item by student1, 1 recent item by student2, and 1 45-day-old item
    const item1 = await ItemModel.create({
      type: 'found',
      module: 'campus',
      title: 'Blue Water Bottle',
      description: 'Found near canteen counter.',
      category: 'others',
      location: 'Canteen / Food Court',
      date: '2026-12-01',
      reportedBy: '2024001',
      reporterName: 'Hosteler One',
      reporterDepartment: 'Computer Science & Engineering',
      reportedAt: new Date(),
    });
    await ItemModel.create({
      type: 'lost',
      module: 'campus',
      title: 'Mechanical Calculator',
      description: 'Casio fx-991EX lost in block A.',
      category: 'electronics',
      location: 'Classroom Block A',
      date: '2026-11-28',
      reportedBy: '2024002',
      reporterName: 'Day Scholar Two',
      reporterDepartment: 'Mechanical Engineering',
      reportedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    });
    await ItemModel.create({
      type: 'lost',
      module: 'campus',
      title: 'Old Expired Item',
      description: 'Reported 45 days ago.',
      category: 'books',
      location: 'Library',
      date: '2026-10-15',
      reportedBy: '2024002',
      reporterName: 'Day Scholar Two',
      reporterDepartment: 'Mechanical Engineering',
      reportedAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000),
    });

    // Student sees only 2 items (<30 days), paginated
    const studentList = await fetch(`${baseUrl}/api/items?page=1&limit=1`, {
      headers: { Cookie: student1Cookie },
    });
    const studentBody = await studentList.json();
    assert.equal(studentList.status, 200);
    assert.equal(studentBody.items.length, 1);
    assert.equal(studentBody.pagination.total, 2);
    assert.equal(studentBody.pagination.totalPages, 2);

    // Admin sees all 3 items (including >30 days)
    const adminList = await fetch(`${baseUrl}/api/items`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal((await adminList.json()).pagination.total, 3);

    // Filter by department + search
    const filtered = await fetch(
      `${baseUrl}/api/items?department=${encodeURIComponent('Mechanical Engineering')}&search=calculator`,
      { headers: { Cookie: student1Cookie } }
    );
    const filteredBody = await filtered.json();
    assert.equal(filteredBody.items.length, 1);
    assert.equal(filteredBody.items[0].title, 'Mechanical Calculator');

    // Student2 cannot edit or delete Student1's item
    const id1 = item1.id || item1._id;
    const forbiddenEdit = await fetch(`${baseUrl}/api/items/${id1}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: student2Cookie },
      body: JSON.stringify({ title: 'Hijacked Title' }),
    });
    assert.equal(forbiddenEdit.status, 403);

    const forbiddenDelete = await fetch(`${baseUrl}/api/items/${id1}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: student2Cookie },
    });
    assert.equal(forbiddenDelete.status, 403);

    // Student1 can edit their own item
    const ownerEdit = await fetch(`${baseUrl}/api/items/${id1}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: student1Cookie },
      body: JSON.stringify({ title: 'Blue Milton Water Bottle' }),
    });
    assert.equal(ownerEdit.status, 200);
    assert.equal((await ownerEdit.json()).item.title, 'Blue Milton Water Bottle');

    // Admin can delete any item and logs audit
    const adminDelete = await fetch(`${baseUrl}/api/items/${id1}`, {
      method: 'DELETE',
      headers: { Origin: ORIGIN, Cookie: adminCookie },
    });
    assert.equal(adminDelete.status, 200);
    assert.ok(auditLogs.some((l) => l.action === 'DELETE_ITEM'));
  });

  it('executes full claim workflow, blocks conflicting approved claims, and connects approved chat resolution', async () => {
    const adminCookie = await loginAs('admin', 'AdminPassword123');
    const finderCookie = await loginAs('2024001', 'StudentPass1');
    const dayScholarCookie = await loginAs('2024002', 'StudentPass2');
    const claimantCookie = await loginAs('2024003', 'StudentPass3');

    // Hosteler 1 finds earbuds in Hostel A
    const createRes = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: finderCookie },
      body: JSON.stringify({
        type: 'found',
        module: 'hostel',
        hostel: 'Hostel A — Boys',
        title: 'White Wireless Earbuds',
        description: 'Found near Hostel A reception desk.',
        category: 'electronics',
        location: 'Reception / Entrance',
        date: '2026-12-02',
      }),
    });
    const item = (await createRes.json()).item;

    // Owner cannot claim own item
    const selfClaim = await fetch(`${baseUrl}/api/items/${item.id}/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: finderCookie },
      body: JSON.stringify({ verificationDetails: 'My own item verification details here.' }),
    });
    assert.equal(selfClaim.status, 400);

    // Day scholar cannot claim hostel item
    const dayScholarClaim = await fetch(`${baseUrl}/api/items/${item.id}/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: dayScholarCookie },
      body: JSON.stringify({ verificationDetails: 'It has a blue scratch inside the lid.' }),
    });
    assert.equal(dayScholarClaim.status, 403);

    // Hosteler 3 submits valid claim
    const claimRes = await fetch(`${baseUrl}/api/items/${item.id}/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: claimantCookie },
      body: JSON.stringify({
        verificationDetails: 'boAt Airdopes 141 with small sticker on back and serial #8821.',
      }),
    });
    const claimBody = await claimRes.json();
    assert.equal(claimRes.status, 201);
    assert.equal(claimBody.claim.status, 'pending');

    // Duplicate pending claim by same student rejected
    const dupClaim = await fetch(`${baseUrl}/api/items/${item.id}/claims`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: claimantCookie },
      body: JSON.stringify({ verificationDetails: 'Trying to submit duplicate pending claim.' }),
    });
    assert.equal(dupClaim.status, 409);

    // Student cannot view all admin claims or approve claims
    const studentAdminClaims = await fetch(`${baseUrl}/api/claims`, {
      headers: { Cookie: claimantCookie },
    });
    assert.equal(studentAdminClaims.status, 403);

    const studentApprove = await fetch(`${baseUrl}/api/claims/${claimBody.claim.id}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: claimantCookie },
      body: JSON.stringify({}),
    });
    assert.equal(studentApprove.status, 403);

    // Admin views claims and approves
    const adminClaimsRes = await fetch(`${baseUrl}/api/claims?status=pending`, {
      headers: { Cookie: adminCookie },
    });
    const adminClaimsBody = await adminClaimsRes.json();
    assert.equal(adminClaimsBody.claims.length, 1);

    const approveRes = await fetch(`${baseUrl}/api/claims/${claimBody.claim.id}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ reviewNote: 'Serial number verified' }),
    });
    const approveBody = await approveRes.json();
    assert.equal(approveRes.status, 200);
    assert.equal(approveBody.claim.status, 'approved');
    assert.equal(approveBody.claim.item.status, 'claimed');

    // Conflicting claim submission after approval is rejected (409)
    const itemCampus = await ItemModel.create({
      type: 'found',
      module: 'campus',
      title: 'Campus Wallet',
      description: 'Found near gate.',
      category: 'wallet',
      location: 'Main Gate',
      date: '2026-12-02',
      reportedBy: '2024001',
    });
    const c1 = await ClaimModel.create({
      itemId: itemCampus._id,
      claimantRollNumber: '2024002',
      verificationDetails: 'Black leather wallet with metro card inside.',
    });
    const c2 = await ClaimModel.create({
      itemId: itemCampus._id,
      claimantRollNumber: '2024003',
      verificationDetails: 'Brown wallet with student ID card inside.',
    });
    const approveC1 = await fetch(`${baseUrl}/api/claims/${c1.id || c1._id}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({}),
    });
    assert.equal(approveC1.status, 200);
    // Approving c2 fails because it was auto-rejected / conflicting
    const approveC2 = await fetch(`${baseUrl}/api/claims/${c2.id || c2._id}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({}),
    });
    assert.equal(approveC2.status, 400);

    // Claimant tracks approved status via /api/claims/my
    const myClaimsRes = await fetch(`${baseUrl}/api/claims/my`, {
      headers: { Cookie: claimantCookie },
    });
    const myClaimsBody = await myClaimsRes.json();
    assert.equal(myClaimsBody.claims.some((c) => c.id === claimBody.claim.id && c.status === 'approved'), true);

    // Chat opened automatically for approved claim; participants exchange message and mark returned
    const chatsRes = await fetch(`${baseUrl}/api/chats`, {
      headers: { Cookie: claimantCookie },
    });
    const chatsBody = await chatsRes.json();
    assert.equal(chatsBody.chats.length, 1);
    const chatId = chatsBody.chats[0].id;

    // Non-participant student2 cannot read or post in this chat
    const outsiderRead = await fetch(`${baseUrl}/api/chats/${chatId}/messages`, {
      headers: { Cookie: dayScholarCookie },
    });
    assert.equal(outsiderRead.status, 403);

    // Participant sends message
    const sendRes = await fetch(`${baseUrl}/api/chats/${chatId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: claimantCookie },
      body: JSON.stringify({ text: 'Can we meet at the library entrance at 4 PM?' }),
    });
    assert.equal(sendRes.status, 201);

    // Admin can monitor chat read-only, cannot send messages
    const adminMonitor = await fetch(`${baseUrl}/api/chats/${chatId}/messages`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminMonitor.status, 200);

    const adminSend = await fetch(`${baseUrl}/api/chats/${chatId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ text: 'Admin trying to chat' }),
    });
    assert.equal(adminSend.status, 403);

    // Finder marks item returned via chat resolve
    const resolveRes = await fetch(`${baseUrl}/api/chats/${chatId}/resolve`, {
      method: 'PATCH',
      headers: { Origin: ORIGIN, Cookie: finderCookie },
    });
    assert.equal(resolveRes.status, 200);
    assert.equal((await resolveRes.json()).chat.status, 'resolved');

    const itemAfter = await fetch(`${baseUrl}/api/items/${item.id}`, {
      headers: { Cookie: finderCookie },
    });
    assert.equal((await itemAfter.json()).item.status, 'returned');
  });

  it('migrates legacy localStorage items safely with deduplication and ownership protection', async () => {
    const student1Cookie = await loginAs('2024001', 'StudentPass1');

    const payload = {
      items: [
        {
          id: 'item-001',
          type: 'lost',
          module: 'campus',
          title: 'Demo Laptop Charger',
          description: 'Demo item preserved on empty DB.',
          category: 'electronics',
          location: 'Library',
          date: '2026-11-25',
          reportedBy: '2024003',
        },
        {
          id: 'item-custom-1',
          type: 'found',
          module: 'campus',
          title: 'My Custom Legacy Listing',
          description: 'User created listing in localStorage.',
          category: 'keys',
          location: 'Main Gate',
          date: '2026-12-01',
          reportedBy: '2024001',
        },
        {
          id: 'item-spoofed',
          type: 'lost',
          module: 'campus',
          title: 'Other User Non-Demo Item',
          description: 'Should not be imported by another student.',
          category: 'books',
          location: 'Library',
          date: '2026-12-01',
          reportedBy: '2024002',
        },
      ],
    };

    const firstMig = await fetch(`${baseUrl}/api/items/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: student1Cookie },
      body: JSON.stringify(payload),
    });
    const firstBody = await firstMig.json();
    assert.equal(firstMig.status, 200);
    assert.equal(firstBody.imported, 2);
    assert.equal(firstBody.skipped, 1);

    // Re-running migration deduplicates via legacyId
    const secondMig = await fetch(`${baseUrl}/api/items/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: student1Cookie },
      body: JSON.stringify(payload),
    });
    const secondBody = await secondMig.json();
    assert.equal(secondBody.imported, 0);
    assert.equal(secondBody.skipped, 3);
  });
});
