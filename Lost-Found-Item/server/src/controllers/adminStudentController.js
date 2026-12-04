import mongoose from 'mongoose';
import User, { serializeSafeUser } from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import Hostel, { ensureDefaultHostels, serializeHostel } from '../models/Hostel.js';
import Post from '../models/Post.js';
import Comment from '../models/Comment.js';
import Like from '../models/Like.js';
import Item from '../models/Item.js';
import Claim from '../models/Claim.js';
import Complaint from '../models/Complaint.js';
import { hashPassword, validatePasswordStrength } from '../utils/password.js';

const ROLL_REGEX = /^[a-zA-Z0-9_-]{3,32}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const sanitizeString = (val, maxLen = 100) => {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
};

const findTargetAccount = async (UserModel, identifier) => {
  const raw = String(identifier || '').trim();
  if (!raw) return null;

  if (mongoose.isValidObjectId(raw)) {
    const byId = await UserModel.findById(raw);
    if (byId) return byId;
  }

  return UserModel.findOne({ rollNumber: raw });
};

const recordAudit = async (AuditLogModel, payload) => {
  if (!AuditLogModel) return;
  try {
    await AuditLogModel.create(payload);
  } catch {
    // Audit logging should never leak secrets or crash primary responses if log store is unavailable
  }
};

export const createAdminStudentController = ({
  userModel = User,
  auditLogModel = AuditLog,
  hostelModel = Hostel,
  postModel = Post,
  commentModel = Comment,
  likeModel = Like,
  itemModel = Item,
  claimModel = Claim,
  complaintModel = Complaint,
} = {}) => ({
  getOverview: async (_req, res, next) => {
    try {
      await ensureDefaultHostels(hostelModel);

      const [
        totalRegisteredStudents,
        activeStudents,
        suspendedStudents,
        totalHostelAdmins,
        totalAdmins,
        totalActiveUsers,
        hostels,
        totalCampusPosts,
        totalCampusAnnouncements,
        totalHostelPosts,
        totalHostelAnnouncements,
        totalComments,
        totalLikes,
        totalItems,
        totalLost,
        totalFound,
        claimedOrReturned,
        pendingClaims,
        openComplaints,
        inReviewComplaints,
        resolvedComplaints,
      ] = await Promise.all([
        userModel.countDocuments({ role: 'student' }),
        userModel.countDocuments({ role: 'student', status: 'active' }),
        userModel.countDocuments({ role: 'student', status: 'suspended' }),
        userModel.countDocuments({ role: 'hostel_admin' }),
        userModel.countDocuments({ role: 'admin' }),
        userModel.countDocuments({ status: 'active' }),
        hostelModel.find({}).sort({ name: 1 }),
        postModel.countDocuments({ module: 'campus', postType: 'post' }),
        postModel.countDocuments({ module: 'campus', postType: 'announcement' }),
        postModel.countDocuments({ module: 'hostel', postType: 'post' }),
        postModel.countDocuments({ module: 'hostel', postType: 'announcement' }),
        commentModel.countDocuments({}),
        likeModel.countDocuments({}),
        itemModel.countDocuments({}),
        itemModel.countDocuments({ type: 'lost' }),
        itemModel.countDocuments({ type: 'found' }),
        itemModel.countDocuments({ status: { $in: ['claimed', 'returned'] } }),
        claimModel.countDocuments({ status: 'pending' }),
        complaintModel.countDocuments({ status: 'open' }),
        complaintModel.countDocuments({ status: 'in_review' }),
        complaintModel.countDocuments({ status: 'resolved' }),
      ]);

      const hostelStats = await Promise.all(
        hostels.map(async (h) => {
          const base = serializeHostel(h);
          const [residentCount, activeResidents, postsCount, announcementsCount, itemsCount] =
            await Promise.all([
              userModel.countDocuments({ role: 'student', 'profile.hostel': h.name }),
              userModel.countDocuments({ role: 'student', status: 'active', 'profile.hostel': h.name }),
              postModel.countDocuments({ module: 'hostel', hostel: h.name }),
              postModel.countDocuments({ module: 'hostel', hostel: h.name, postType: 'announcement' }),
              itemModel.countDocuments({ module: 'hostel', hostel: h.name }),
            ]);
          return {
            ...base,
            residentCount,
            activeResidents,
            postsCount,
            announcementsCount,
            itemsCount,
          };
        })
      );

      const dayScholarCount = await userModel.countDocuments({
        role: 'student',
        'profile.hostel': { $regex: /Day Scholar/i },
      });

      return res.status(200).json({
        success: true,
        overview: {
          users: {
            totalRegisteredStudents,
            activeStudents,
            suspendedStudents,
            totalHostelAdmins,
            totalAdmins,
            totalActiveUsers,
            dayScholarCount,
          },
          hostels: hostelStats,
          content: {
            totalCampusPosts,
            totalCampusAnnouncements,
            totalHostelPosts,
            totalHostelAnnouncements,
            totalComments,
            totalLikes,
          },
          lostAndFound: {
            totalItems,
            totalLost,
            totalFound,
            claimedOrReturned,
            pendingClaims,
          },
          complaints: {
            open: openComplaints,
            inReview: inReviewComplaints,
            resolved: resolvedComplaints,
            total: openComplaints + inReviewComplaints + resolvedComplaints,
          },
        },
      });
    } catch (error) {
      return next(error);
    }
  },

  listActivityLogs: async (req, res, next) => {
    try {
      const actionFilter = sanitizeString(req.query.action, 50);
      const rawPage = Number.parseInt(req.query.page, 10);
      const rawLimit = Number.parseInt(req.query.limit, 10);
      const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 20;
      const skip = (page - 1) * limit;

      const filter = actionFilter ? { action: actionFilter } : {};

      const [logs, total] = await Promise.all([
        auditLogModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        auditLogModel.countDocuments(filter),
      ]);

      const totalPages = Math.max(1, Math.ceil(total / limit));

      return res.status(200).json({
        success: true,
        logs: logs.map((l) => {
          const plain = typeof l.toObject === 'function' ? l.toObject() : l;
          return {
            id: String(plain._id || plain.id),
            action: plain.action,
            actorRollNumber: plain.actorRollNumber,
            targetId: plain.targetId,
            targetRollNumber: plain.targetRollNumber,
            details: plain.details || {},
            createdAt: plain.createdAt,
          };
        }),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
      });
    } catch (error) {
      return next(error);
    }
  },

  listStudents: async (req, res, next) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const department = typeof req.query.department === 'string' ? req.query.department.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

      if (status && !['active', 'suspended'].includes(status)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid status filter. Allowed values: active, suspended.',
        });
      }

      const rawPage = Number.parseInt(req.query.page, 10);
      const rawLimit = Number.parseInt(req.query.limit, 10);
      const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 10;
      const skip = (page - 1) * limit;

      const roleFilter = typeof req.query.role === 'string' ? req.query.role.trim() : '';
      const filter =
        roleFilter === 'all'
          ? { role: { $in: ['student', 'hostel_admin'] } }
          : roleFilter === 'hostel_admin'
            ? { role: 'hostel_admin' }
            : { role: 'student' };

      if (status) {
        filter.status = status;
      }
      if (department) {
        filter['profile.department'] = department;
      }
      if (search) {
        const regex = new RegExp(escapeRegex(search), 'i');
        filter.$or = [
          { rollNumber: regex },
          { email: regex },
          { 'profile.name': regex },
        ];
      }

      const [students, total, totalStudents, activeCount, suspendedCount] = await Promise.all([
        userModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        userModel.countDocuments(filter),
        userModel.countDocuments({ role: 'student' }),
        userModel.countDocuments({ role: 'student', status: 'active' }),
        userModel.countDocuments({ role: 'student', status: 'suspended' }),
      ]);

      const totalPages = Math.max(1, Math.ceil(total / limit));

      return res.status(200).json({
        success: true,
        students: students.map(serializeSafeUser),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
        summary: {
          totalStudents,
          activeCount,
          suspendedCount,
        },
      });
    } catch (error) {
      return next(error);
    }
  },

  getStudentById: async (req, res, next) => {
    try {
      const target = await findTargetAccount(userModel, req.params.id);
      if (!target) {
        return res.status(404).json({
          success: false,
          error: 'Student account not found.',
        });
      }

      if (target.role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Admin accounts cannot be accessed via student management.',
        });
      }

      return res.status(200).json({
        success: true,
        student: serializeSafeUser(target),
      });
    } catch (error) {
      return next(error);
    }
  },

  createStudent: async (req, res, next) => {
    try {
      const body = req.body || {};
      const rollNumber = typeof body.rollNumber === 'string' ? body.rollNumber.trim() : '';
      const password = body.password;
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

      if (!rollNumber || !ROLL_REGEX.test(rollNumber)) {
        return res.status(400).json({
          success: false,
          error: 'Roll number must be 3-32 characters (letters, numbers, hyphens, underscores).',
        });
      }

      if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
        return res.status(400).json({
          success: false,
          error: 'Please provide a valid email address.',
        });
      }

      const strength = validatePasswordStrength(password);
      if (!strength.valid) {
        return res.status(400).json({
          success: false,
          error: strength.error,
        });
      }

      const name = sanitizeString(body.name, 100);
      const department = sanitizeString(body.department, 100);
      const year = sanitizeString(body.year, 50);
      const hostel = sanitizeString(body.hostel, 100);
      const isDayScholar = hostel.includes('Day Scholar');
      const roomNumber = isDayScholar ? '' : sanitizeString(body.roomNumber, 50);
      const phone = sanitizeString(body.phone, 20);

      if (phone && !PHONE_REGEX.test(phone)) {
        return res.status(400).json({
          success: false,
          error: 'Please provide a valid phone number.',
        });
      }

      const existingRoll = await userModel.findOne({ rollNumber });
      if (existingRoll) {
        return res.status(409).json({
          success: false,
          error: `Roll number "${rollNumber}" is already registered.`,
        });
      }

      if (rawEmail) {
        const existingEmail = await userModel.findOne({ email: rawEmail });
        if (existingEmail) {
          return res.status(409).json({
            success: false,
            error: `Email "${rawEmail}" is already associated with another account.`,
          });
        }
      }

      const requestedRole = typeof body.role === 'string' ? body.role.trim() : 'student';
      if (requestedRole === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Cannot assign system administrator privileges through user provisioning.',
        });
      }
      if (!['student', 'hostel_admin'].includes(requestedRole)) {
        return res.status(400).json({
          success: false,
          error: 'Role must be "student" or "hostel_admin".',
        });
      }

      const assignedHostels = Array.isArray(body.assignedHostels)
        ? body.assignedHostels.map((h) => sanitizeString(String(h), 100)).filter(Boolean)
        : requestedRole === 'hostel_admin' && hostel && !isDayScholar
          ? [hostel]
          : [];

      const passwordHash = await hashPassword(password);
      const setupComplete =
        requestedRole === 'hostel_admin' || Boolean(name && department && year && hostel);

      const userPayload = {
        rollNumber,
        passwordHash,
        role: requestedRole,
        assignedHostels,
        status: 'active',
        mustChangePassword: true,
        tokenVersion: 0,
        createdBy: req.user._id,
        profile: {
          name,
          department,
          year: year || (requestedRole === 'hostel_admin' ? 'Staff' : ''),
          hostel: hostel || (assignedHostels[0] || ''),
          roomNumber,
          phone,
          designation: requestedRole === 'hostel_admin' ? 'Hostel Administrator' : '',
          setupComplete,
        },
      };

      if (rawEmail) {
        userPayload.email = rawEmail;
      }

      const created = await userModel.create(userPayload);

      await recordAudit(auditLogModel, {
        action: 'CREATE_STUDENT',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(created._id || created.id),
        targetRollNumber: created.rollNumber,
        details: { department, year, hasEmail: Boolean(rawEmail) },
      });

      return res.status(201).json({
        success: true,
        message: `Student account "${created.rollNumber}" created successfully.`,
        student: serializeSafeUser(created),
      });
    } catch (error) {
      if (error?.code === 11000) {
        return res.status(409).json({
          success: false,
          error: 'A student with that roll number or email already exists.',
        });
      }
      return next(error);
    }
  },

  updateStudent: async (req, res, next) => {
    try {
      const target = await findTargetAccount(userModel, req.params.id);
      if (!target) {
        return res.status(404).json({
          success: false,
          error: 'Student account not found.',
        });
      }

      if (target.role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Admin accounts cannot be modified through student management.',
        });
      }

      const body = req.body || {};

      // Never allow password or role changes through profile/info update
      if ('password' in body || 'passwordHash' in body || 'role' in body || 'tokenVersion' in body) {
        return res.status(400).json({
          success: false,
          error: 'Protected fields (password, role, tokenVersion) cannot be modified here.',
        });
      }

      if (body.rollNumber !== undefined) {
        const nextRoll = typeof body.rollNumber === 'string' ? body.rollNumber.trim() : '';
        if (!ROLL_REGEX.test(nextRoll)) {
          return res.status(400).json({
            success: false,
            error: 'Roll number must be 3-32 characters (letters, numbers, hyphens, underscores).',
          });
        }
        if (nextRoll !== target.rollNumber) {
          const dupRoll = await userModel.findOne({ rollNumber: nextRoll });
          if (dupRoll && String(dupRoll._id) !== String(target._id)) {
            return res.status(409).json({
              success: false,
              error: `Roll number "${nextRoll}" is already in use.`,
            });
          }
          target.rollNumber = nextRoll;
        }
      }

      if (body.email !== undefined) {
        const nextEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        if (nextEmail === '') {
          target.email = undefined;
        } else {
          if (!EMAIL_REGEX.test(nextEmail)) {
            return res.status(400).json({
              success: false,
              error: 'Please provide a valid email address.',
            });
          }
          if (nextEmail !== target.email) {
            const dupEmail = await userModel.findOne({ email: nextEmail });
            if (dupEmail && String(dupEmail._id) !== String(target._id)) {
              return res.status(409).json({
                success: false,
                error: `Email "${nextEmail}" is already associated with another account.`,
              });
            }
            target.email = nextEmail;
          }
        }
      }

      const currentProfile = target.profile || {};
      const nextName = body.name !== undefined ? sanitizeString(body.name, 100) : currentProfile.name || '';
      const nextDept = body.department !== undefined ? sanitizeString(body.department, 100) : currentProfile.department || '';
      const nextYear = body.year !== undefined ? sanitizeString(body.year, 50) : currentProfile.year || '';
      const nextHostel = body.hostel !== undefined ? sanitizeString(body.hostel, 100) : currentProfile.hostel || '';
      const isDayScholar = nextHostel.includes('Day Scholar');
      const nextRoom = isDayScholar
        ? ''
        : body.roomNumber !== undefined
          ? sanitizeString(body.roomNumber, 50)
          : currentProfile.roomNumber || '';
      const nextPhone = body.phone !== undefined ? sanitizeString(body.phone, 20) : currentProfile.phone || '';

      if (nextPhone && !PHONE_REGEX.test(nextPhone)) {
        return res.status(400).json({
          success: false,
          error: 'Please provide a valid phone number.',
        });
      }

      target.profile = {
        ...currentProfile,
        name: nextName,
        department: nextDept,
        year: nextYear,
        hostel: nextHostel,
        roomNumber: nextRoom,
        phone: nextPhone,
        setupComplete: Boolean(
          currentProfile.setupComplete || (nextName && nextDept && nextYear && nextHostel)
        ),
      };

      await target.save();

      await recordAudit(auditLogModel, {
        action: 'UPDATE_STUDENT',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(target._id),
        targetRollNumber: target.rollNumber,
        details: { updatedFields: Object.keys(body) },
      });

      return res.status(200).json({
        success: true,
        message: 'Student information updated successfully.',
        student: serializeSafeUser(target),
      });
    } catch (error) {
      if (error?.code === 11000) {
        return res.status(409).json({
          success: false,
          error: 'A student with that roll number or email already exists.',
        });
      }
      return next(error);
    }
  },

  updateStudentStatus: async (req, res, next) => {
    try {
      const { status } = req.body || {};
      if (!['active', 'suspended'].includes(status)) {
        return res.status(400).json({
          success: false,
          error: 'Status must be either "active" or "suspended".',
        });
      }

      const target = await findTargetAccount(userModel, req.params.id);
      if (!target) {
        return res.status(404).json({
          success: false,
          error: 'Student account not found.',
        });
      }

      if (target.role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Admin accounts cannot be suspended or modified here.',
        });
      }

      if (String(target._id) === String(req.user._id)) {
        return res.status(400).json({
          success: false,
          error: 'You cannot change the status of your own account.',
        });
      }

      target.status = status;
      if (status === 'suspended') {
        target.tokenVersion = (target.tokenVersion ?? 0) + 1;
      }

      await target.save();

      await recordAudit(auditLogModel, {
        action: status === 'suspended' ? 'SUSPEND_STUDENT' : 'ACTIVATE_STUDENT',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(target._id),
        targetRollNumber: target.rollNumber,
      });

      return res.status(200).json({
        success: true,
        message:
          status === 'suspended'
            ? `Student "${target.rollNumber}" has been deactivated.`
            : `Student "${target.rollNumber}" has been activated.`,
        student: serializeSafeUser(target),
      });
    } catch (error) {
      return next(error);
    }
  },

  resetStudentPassword: async (req, res, next) => {
    try {
      const { newPassword } = req.body || {};
      const strength = validatePasswordStrength(newPassword);
      if (!strength.valid) {
        return res.status(400).json({
          success: false,
          error: strength.error,
        });
      }

      const target = await findTargetAccount(userModel, req.params.id);
      if (!target) {
        return res.status(404).json({
          success: false,
          error: 'Student account not found.',
        });
      }

      if (target.role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Admin passwords cannot be reset through student management.',
        });
      }

      target.passwordHash = await hashPassword(newPassword);
      target.mustChangePassword = true;
      target.tokenVersion = (target.tokenVersion ?? 0) + 1;
      target.passwordChangedAt = new Date();
      await target.save();

      await recordAudit(auditLogModel, {
        action: 'RESET_STUDENT_PASSWORD',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(target._id),
        targetRollNumber: target.rollNumber,
      });

      return res.status(200).json({
        success: true,
        message: `Password reset for "${target.rollNumber}". Student must change it on next login.`,
        student: serializeSafeUser(target),
      });
    } catch (error) {
      return next(error);
    }
  },

  deleteStudent: async (req, res, next) => {
    try {
      const target = await findTargetAccount(userModel, req.params.id);
      if (!target) {
        return res.status(404).json({
          success: false,
          error: 'Student account not found.',
        });
      }

      if (target.role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Admin accounts cannot be deleted.',
        });
      }

      if (String(target._id) === String(req.user._id)) {
        return res.status(400).json({
          success: false,
          error: 'You cannot delete your own account.',
        });
      }

      const targetId = String(target._id);
      const targetRollNumber = target.rollNumber;

      await userModel.deleteOne({ _id: target._id });

      await recordAudit(auditLogModel, {
        action: 'DELETE_STUDENT',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId,
        targetRollNumber,
      });

      return res.status(200).json({
        success: true,
        message: `Student account "${targetRollNumber}" deleted successfully.`,
        deletedId: targetId,
        deletedRollNumber: targetRollNumber,
      });
    } catch (error) {
      return next(error);
    }
  },

  updateUserRole: async (req, res, next) => {
    try {
      const target = await findTargetAccount(userModel, req.params.id);
      if (!target) {
        return res.status(404).json({
          success: false,
          error: 'Account not found.',
        });
      }

      if (target.role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'System Administrator accounts cannot be modified here.',
        });
      }

      const { role, assignedHostels } = req.body || {};
      if (role === 'admin') {
        return res.status(403).json({
          success: false,
          error: 'Cannot escalate accounts to system administrator role via this endpoint.',
        });
      }

      if (!['student', 'hostel_admin'].includes(role)) {
        return res.status(400).json({
          success: false,
          error: 'Role must be "student" or "hostel_admin".',
        });
      }

      const nextHostels = Array.isArray(assignedHostels)
        ? assignedHostels.map((h) => sanitizeString(String(h), 100)).filter(Boolean)
        : [];

      if (role === 'hostel_admin' && nextHostels.length === 0) {
        const fallback = target.profile?.hostel;
        if (fallback && !fallback.includes('Day Scholar')) {
          nextHostels.push(fallback);
        } else {
          return res.status(400).json({
            success: false,
            error: 'Please assign at least one hostel for a Hostel Administrator.',
          });
        }
      }

      target.role = role;
      target.assignedHostels = role === 'hostel_admin' ? nextHostels : [];
      target.profile = {
        ...(target.profile || {}),
        hostel: role === 'hostel_admin' ? nextHostels[0] : target.profile?.hostel || '',
        designation: role === 'hostel_admin' ? 'Hostel Administrator' : '',
        setupComplete:
          role === 'hostel_admin' ? true : Boolean(target.profile?.setupComplete),
      };

      await target.save();

      await recordAudit(auditLogModel, {
        action: 'UPDATE_USER_ROLE',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(target._id),
        targetRollNumber: target.rollNumber,
        details: { role, assignedHostels: target.assignedHostels },
      });

      return res.status(200).json({
        success: true,
        message: `Updated role for "${target.rollNumber}" to ${role}.`,
        student: serializeSafeUser(target),
      });
    } catch (error) {
      return next(error);
    }
  },
});
