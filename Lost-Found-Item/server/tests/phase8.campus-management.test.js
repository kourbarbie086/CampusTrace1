import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import User from '../src/models/User.js';
import Item from '../src/models/Item.js';
import Claim from '../src/models/Claim.js';
import Chat from '../src/models/Chat.js';
import Message from '../src/models/Message.js';
import Post from '../src/models/Post.js';
import Like from '../src/models/Like.js';
import Comment from '../src/models/Comment.js';
import Hostel from '../src/models/Hostel.js';
import Complaint from '../src/models/Complaint.js';
import AuditLog from '../src/models/AuditLog.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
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
    if (key === '$and') {
      if (!cond.every((sub) => matchesQuery(doc, sub))) return false;
      continue;
    }
    const val = getNested(doc, key);
    if (cond instanceof RegExp) {
      if (typeof val !== 'string' || !cond.test(val)) return false;
    } else if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      if ('$regex' in cond) {
        const rx = cond.$regex instanceof RegExp ? cond.$regex : new RegExp(cond.$regex, cond.$options || '');
        if (typeof val !== 'string' || !rx.test(val)) return false;
      }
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
      const normalized = { ...data };
      if (isUser && (normalized.email === '' || normalized.email === null)) {
        delete normalized.email;
      }
      const validated = new MongooseModel(normalized);
      const err = validated.validateSync({
        pathsToSkip: isUser && normalized.passwordHash === undefined ? ['passwordHash'] : [],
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
      if (isUser && (this.email === '' || this.email === null)) {
        this.email = undefined;
      }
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
          const entries = Object.entries(sortSpec);
          out.sort((a, b) => {
            for (const [sortKey, sortDir] of entries) {
              const avRaw = getNested(a, sortKey);
              const bvRaw = getNested(b, sortKey);
              let cmp = 0;
              if (typeof avRaw === 'boolean' || typeof bvRaw === 'boolean') {
                cmp = Number(Boolean(avRaw)) - Number(Boolean(bvRaw));
              } else if (avRaw instanceof Date || bvRaw instanceof Date || sortKey.endsWith('At')) {
                const av = avRaw ? new Date(avRaw).getTime() : 0;
                const bv = bvRaw ? new Date(bvRaw).getTime() : 0;
                cmp = av - bv;
              } else {
                cmp = String(avRaw || '').localeCompare(String(bvRaw || ''));
              }
              if (cmp !== 0) return cmp * sortDir;
            }
            return 0;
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

describe('Phase 8: Campus Management System — Feeds, Hostels, Direct Messaging, RBAC & Admin', () => {
  let UserModel;
  let ItemModel;
  let ClaimModel;
  let ChatModel;
  let MessageModel;
  let PostModel;
  let LikeModel;
  let CommentModel;
  let HostelModel;
  let ComplaintModel;
  let AuditLogModel;
  let server;
  let baseUrl;
  let originalJwtSecret;

  const buildStores = () => ({
    userModel: UserModel,
    itemModel: ItemModel,
    claimModel: ClaimModel,
    chatModel: ChatModel,
    messageModel: MessageModel,
    postModel: PostModel,
    likeModel: LikeModel,
    commentModel: CommentModel,
    hostelModel: HostelModel,
    complaintModel: ComplaintModel,
    auditLogModel: AuditLogModel,
    useRateLimiter: false,
  });

  const loginAs = async (rollNumber, password) => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({ rollNumber, password }),
    });
    assert.equal(res.status, 200);
    const cookie = cookieFromRes(res);
    assert.ok(cookie);
    return cookie;
  };

  before(async () => {
    originalJwtSecret = env.jwtSecret;
    env.jwtSecret = 'phase8_campus_management_test_secret_at_least_32_chars';

    UserModel = createCollectionStore(User, { isUser: true });
    ItemModel = createCollectionStore(Item);
    ClaimModel = createCollectionStore(Claim);
    ChatModel = createCollectionStore(Chat);
    MessageModel = createCollectionStore(Message);
    PostModel = createCollectionStore(Post);
    LikeModel = createCollectionStore(Like);
    CommentModel = createCollectionStore(Comment);
    HostelModel = createCollectionStore(Hostel);
    ComplaintModel = createCollectionStore(Complaint);
    AuditLogModel = createCollectionStore(AuditLog);

    const app = createApp(buildStores());
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    env.jwtSecret = originalJwtSecret;
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(async () => {
    UserModel.clear();
    ItemModel.clear();
    ClaimModel.clear();
    ChatModel.clear();
    MessageModel.clear();
    PostModel.clear();
    LikeModel.clear();
    CommentModel.clear();
    HostelModel.clear();
    ComplaintModel.clear();
    AuditLogModel.clear();

    await seedAdmin({
      userModel: UserModel,
      rollNumber: 'admin',
      password: 'AdminPassword123',
    });
  });

  it('allows valid student signup while blocking privilege escalation attempts', async () => {
    const signupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        rollNumber: '2024888',
        name: 'New Student',
        password: 'Password123',
        department: 'Computer Science & Engineering',
        year: 'Second Year (SY)',
        hostel: 'Not a Hosteler (Day Scholar)',
      }),
    });
    assert.equal(signupRes.status, 201);
    const signupBody = await signupRes.json();
    assert.equal(signupBody.user.role, 'student');

    for (const path of ['/api/auth/register', '/api/auth/signup', '/api/register', '/api/signup']) {
      const res = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
        body: JSON.stringify({
          rollNumber: 'hacker01',
          name: 'Hacker',
          password: 'Password123',
          role: 'admin',
        }),
      });
      assert.equal(res.status, 403);
    }

    const adminCookie = await loginAs('admin', 'AdminPassword123');
    const createEscalate = await fetch(`${baseUrl}/api/admin/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({
        rollNumber: '2024999',
        password: 'Password123',
        role: 'admin',
      }),
    });
    assert.equal(createEscalate.status, 403);
  });

  it('runs complete Campus Feed, Hostel Feed RBAC, Hostel Admin, Messaging, Admin Dashboard, and persistence lifecycle', async () => {
    // 1. Admin login
    const adminCookie = await loginAs('admin', 'AdminPassword123');

    // 2. Admin creates two hostel students (Hostel A & Hostel C), one Day Scholar, and one Hostel Admin
    const createStudent = async (payload) => {
      const res = await fetch(`${baseUrl}/api/admin/students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 201);
      return (await res.json()).student;
    };

    const sA = await createStudent({
      rollNumber: '2024101',
      password: 'TempPass101',
      name: 'Aarav Sharma',
      department: 'Computer Science & Engineering',
      year: 'Second Year (SY)',
      hostel: 'Hostel A — Boys',
      roomNumber: '101',
    });
    await createStudent({
      rollNumber: '2024102',
      password: 'TempPass102',
      name: 'Priya Verma',
      department: 'Electronics & Communication',
      year: 'Third Year (TY)',
      hostel: 'Hostel C — Girls',
      roomNumber: '204',
    });
    await createStudent({
      rollNumber: '2024103',
      password: 'TempPass103',
      name: 'Kabir Mehta',
      department: 'Mechanical Engineering',
      year: 'First Year (FY)',
      hostel: 'Not a Hosteler (Day Scholar)',
    });
    const hAdmin = await createStudent({
      rollNumber: 'wardenA',
      password: 'WardenPass1',
      role: 'hostel_admin',
      name: 'Warden A',
      department: 'Hostel Administration',
      hostel: 'Hostel A — Boys',
      assignedHostels: ['Hostel A — Boys'],
    });
    assert.equal(hAdmin.role, 'hostel_admin');

    // 3. Students & Hostel Admin log in and change temporary passwords
    const activateUser = async (rollNumber, tempPass, newPass) => {
      const cookie = await loginAs(rollNumber, tempPass);
      const pwRes = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie },
        body: JSON.stringify({ currentPassword: tempPass, newPassword: newPass }),
      });
      assert.equal(pwRes.status, 200);
      return cookieFromRes(pwRes) || cookie;
    };

    const sACookie = await activateUser('2024101', 'TempPass101', 'AaravPass123');
    const sCCookie = await activateUser('2024102', 'TempPass102', 'PriyaPass123');
    const sDayCookie = await activateUser('2024103', 'TempPass103', 'KabirPass123');
    const wardenCookie = await activateUser('wardenA', 'WardenPass1', 'WardenNew123');

    // 4. Campus Feed: admin announcement, student post + image, edit, like, comment, RBAC checks
    const adminAnn = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({
        module: 'campus',
        postType: 'announcement',
        title: 'Mid-Sem Exam Schedule Released',
        content: 'Check the academic notice board for room allocations.',
        pinned: true,
      }),
    });
    assert.equal(adminAnn.status, 201);

    // Student cannot publish official announcements (403)
    const studentAnnAttempt = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: sACookie },
      body: JSON.stringify({
        module: 'campus',
        postType: 'announcement',
        title: 'Fake Notice',
        content: 'Students should not publish announcements.',
      }),
    });
    assert.equal(studentAnnAttempt.status, 403);

    // Student A creates a campus post with PNG image
    const postRes = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: sACookie },
      body: JSON.stringify({
        module: 'campus',
        postType: 'post',
        title: 'Tech Club Workshop Today',
        content: 'Join us at Seminar Hall 2 at 4 PM!',
        image: 'data:image/png;base64,iVBORw0KGgo=',
      }),
    });
    assert.equal(postRes.status, 201);
    const createdPost = (await postRes.json()).post;
    assert.equal(createdPost.authorName, 'Aarav Sharma');

    // Student C cannot edit Student A's post
    const forbiddenEdit = await fetch(`${baseUrl}/api/posts/${createdPost.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: sCCookie },
      body: JSON.stringify({ title: 'Hijacked' }),
    });
    assert.equal(forbiddenEdit.status, 403);

    // Student A edits their own post
    const ownerEdit = await fetch(`${baseUrl}/api/posts/${createdPost.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: sACookie },
      body: JSON.stringify({ title: 'Tech Club React Workshop Today' }),
    });
    assert.equal(ownerEdit.status, 200);

    // Student C likes & comments on Campus post
    const likeRes = await fetch(`${baseUrl}/api/posts/${createdPost.id}/like`, {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: sCCookie },
    });
    assert.equal(likeRes.status, 200);
    assert.equal((await likeRes.json()).likesCount, 1);

    const commentRes = await fetch(`${baseUrl}/api/posts/${createdPost.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: sCCookie },
      body: JSON.stringify({ content: 'Will be there!' }),
    });
    assert.equal(commentRes.status, 201);
    const createdComment = (await commentRes.json()).comment;
    assert.equal(createdComment.authorName, 'Priya Verma');

    // Campus feed lists pinned announcement first, then post with updated like/comment counts
    const campusFeedRes = await fetch(`${baseUrl}/api/posts?module=campus`, {
      headers: { Cookie: sDayCookie },
    });
    const campusFeed = await campusFeedRes.json();
    assert.equal(campusFeed.posts.length, 2);
    assert.equal(campusFeed.posts[0].pinned, true);
    assert.equal(campusFeed.posts[1].likesCount, 1);
    assert.equal(campusFeed.posts[1].commentsCount, 1);

    // 5. Hostel Feed permissions & Hostel Admin
    // Warden A publishes announcement in Hostel A
    const hostelAnn = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: wardenCookie },
      body: JSON.stringify({
        module: 'hostel',
        postType: 'announcement',
        hostel: 'Hostel A — Boys',
        title: 'Hostel A Water Tank Maintenance',
        content: 'Supply paused tomorrow from 10 AM to 12 PM.',
        pinned: true,
      }),
    });
    assert.equal(hostelAnn.status, 201);

    // Warden A cannot publish to Hostel C (not assigned)
    const wrongWarden = await fetch(`${baseUrl}/api/posts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: wardenCookie },
      body: JSON.stringify({
        module: 'hostel',
        postType: 'announcement',
        hostel: 'Hostel C — Girls',
        title: 'Unauthorized Notice',
        content: 'Should fail.',
      }),
    });
    assert.equal(wrongWarden.status, 403);

    // Day Scholar cannot read or post in Hostel Feed
    const dayScholarRead = await fetch(`${baseUrl}/api/posts?module=hostel`, {
      headers: { Cookie: sDayCookie },
    });
    assert.equal(dayScholarRead.status, 403);

    // Student A sees Hostel A announcement, but is blocked from Hostel C
    const sAHostelFeed = await fetch(`${baseUrl}/api/posts?module=hostel`, {
      headers: { Cookie: sACookie },
    });
    assert.equal(sAHostelFeed.status, 200);
    assert.equal((await sAHostelFeed.json()).posts.length, 1);

    const sACrossHostel = await fetch(
      `${baseUrl}/api/posts?module=hostel&hostel=${encodeURIComponent('Hostel C — Girls')}`,
      { headers: { Cookie: sACookie } }
    );
    assert.equal(sACrossHostel.status, 403);

    // Warden A cannot access System Admin routes
    const wardenAdminRoute = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: wardenCookie },
    });
    assert.equal(wardenAdminRoute.status, 403);

    // 6. Direct 1-to-1 Student Messaging & Privacy
    const dirRes = await fetch(`${baseUrl}/api/chats/directory?search=Priya`, {
      headers: { Cookie: sACookie },
    });
    assert.equal(dirRes.status, 200);
    const dirBody = await dirRes.json();
    assert.equal(dirBody.users.length, 1);
    assert.equal(dirBody.users[0].rollNumber, '2024102');

    const startDm = await fetch(`${baseUrl}/api/chats/direct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: sACookie },
      body: JSON.stringify({
        recipientRollNumber: '2024102',
        initialMessage: 'Hi Priya, do you have the DBMS notes?',
      }),
    });
    assert.equal(startDm.status, 201);
    const dmChat = (await startDm.json()).chat;

    // Recipient Priya sees unread indicator, reads history, and replies
    const priyaChatsRes = await fetch(`${baseUrl}/api/chats`, {
      headers: { Cookie: sCCookie },
    });
    const priyaChats = (await priyaChatsRes.json()).chats;
    assert.equal(priyaChats.length, 1);
    assert.equal(priyaChats[0].unread, true);

    const priyaMsgsRes = await fetch(`${baseUrl}/api/chats/${dmChat.id}/messages`, {
      headers: { Cookie: sCCookie },
    });
    assert.equal(priyaMsgsRes.status, 200);
    const priyaMsgs = (await priyaMsgsRes.json()).messages;
    assert.equal(priyaMsgs.length, 1);
    assert.equal(priyaMsgs[0].senderName, 'Aarav Sharma');

    const replyRes = await fetch(`${baseUrl}/api/chats/${dmChat.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: sCCookie },
      body: JSON.stringify({ text: 'Yes! Sharing them in a minute.' }),
    });
    assert.equal(replyRes.status, 201);

    // Third-party student AND System Admin are blocked from reading private direct conversations
    const outsiderDm = await fetch(`${baseUrl}/api/chats/${dmChat.id}/messages`, {
      headers: { Cookie: sDayCookie },
    });
    assert.equal(outsiderDm.status, 403);

    const adminDm = await fetch(`${baseUrl}/api/chats/${dmChat.id}/messages`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminDm.status, 403);

    // 7. Complaints, Admin Overview, Role Management, and Activity Logs
    const compRes = await fetch(`${baseUrl}/api/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: sACookie },
      body: JSON.stringify({
        category: 'hostel_issue',
        subject: 'Corridor Light Flickering',
        message: 'First floor corridor light near room 101 needs replacement.',
      }),
    });
    assert.equal(compRes.status, 201);
    const complaintId = (await compRes.json()).complaint.id;

    const updateComp = await fetch(`${baseUrl}/api/complaints/${complaintId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ status: 'resolved', adminNote: 'Electrician replaced bulb.' }),
    });
    assert.equal(updateComp.status, 200);

    // Admin updates student role to hostel_admin (and blocks admin escalation)
    const roleEscalate = await fetch(`${baseUrl}/api/admin/students/${sA.id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(roleEscalate.status, 403);

    const roleUpdate = await fetch(`${baseUrl}/api/admin/students/${sA.id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: adminCookie },
      body: JSON.stringify({ role: 'hostel_admin', assignedHostels: ['Hostel A — Boys'] }),
    });
    assert.equal(roleUpdate.status, 200);
    assert.equal((await roleUpdate.json()).student.role, 'hostel_admin');

    // Admin overview & activity logs reflect real DB state
    const ovRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(ovRes.status, 200);
    const ov = (await ovRes.json()).overview;
    assert.equal(ov.users.totalRegisteredStudents, 2); // 2024102 and 2024103 (2024101 promoted to hostel_admin)
    assert.equal(ov.users.totalHostelAdmins, 2);
    assert.equal(ov.users.totalActiveUsers, 5);
    assert.equal(ov.content.totalCampusPosts, 1);
    assert.equal(ov.content.totalCampusAnnouncements, 1);
    assert.equal(ov.content.totalHostelAnnouncements, 1);
    assert.equal(ov.complaints.resolved, 1);
    assert.ok(ov.hostels.length >= 5);

    const actRes = await fetch(`${baseUrl}/api/admin/activity`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(actRes.status, 200);
    const actBody = await actRes.json();
    assert.ok(actBody.logs.some((l) => l.action === 'CREATE_STUDENT'));
    assert.ok(actBody.logs.some((l) => l.action === 'UPDATE_USER_ROLE'));
    assert.ok(actBody.logs.some((l) => l.action === 'UPDATE_COMPLAINT'));

    // 8. Persistence across application server restart (new createApp instance sharing DB stores)
    await new Promise((resolve) => server.close(resolve));
    const restartedApp = createApp(buildStores());
    server = http.createServer(restartedApp);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port: newPort } = server.address();
    baseUrl = `http://127.0.0.1:${newPort}`;

    const sCCookieAfterRestart = await loginAs('2024102', 'PriyaPass123');
    const postsAfterRestart = await fetch(`${baseUrl}/api/posts?module=campus`, {
      headers: { Cookie: sCCookieAfterRestart },
    });
    assert.equal((await postsAfterRestart.json()).posts.length, 2);

    const msgsAfterRestart = await fetch(`${baseUrl}/api/chats/${dmChat.id}/messages`, {
      headers: { Cookie: sCCookieAfterRestart },
    });
    assert.equal((await msgsAfterRestart.json()).messages.length, 2);
  });
});
