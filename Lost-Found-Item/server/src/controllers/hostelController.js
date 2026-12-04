import mongoose from 'mongoose';
import Hostel, { ensureDefaultHostels, serializeHostel } from '../models/Hostel.js';
import User from '../models/User.js';
import Post from '../models/Post.js';
import Item from '../models/Item.js';
import AuditLog from '../models/AuditLog.js';
import { sanitizeStr } from '../utils/validation.js';
import { getManagedHostels, getUserHostel } from '../utils/permissions.js';

const recordAudit = async (AuditLogModel, payload) => {
  if (!AuditLogModel) return;
  try {
    await AuditLogModel.create(payload);
  } catch {
    // Non-blocking audit log
  }
};

export const createHostelController = ({
  hostelModel = Hostel,
  userModel = User,
  postModel = Post,
  itemModel = Item,
  auditLogModel = AuditLog,
} = {}) => ({
  listHostels: async (req, res, next) => {
    try {
      await ensureDefaultHostels(hostelModel);
      const hostels = await hostelModel.find({}).sort({ name: 1 });

      const userHostel = getUserHostel(req.user);
      const managedHostels = getManagedHostels(req.user);

      const enriched = await Promise.all(
        hostels.map(async (h) => {
          const base = serializeHostel(h);
          const [residentCount, activeResidents, postsCount, announcementsCount, itemsCount] =
            await Promise.all([
              userModel.countDocuments({ role: 'student', 'profile.hostel': h.name }),
              userModel.countDocuments({ role: 'student', status: 'active', 'profile.hostel': h.name }),
              postModel ? postModel.countDocuments({ module: 'hostel', hostel: h.name }) : 0,
              postModel
                ? postModel.countDocuments({
                    module: 'hostel',
                    hostel: h.name,
                    postType: 'announcement',
                  })
                : 0,
              itemModel ? itemModel.countDocuments({ module: 'hostel', hostel: h.name }) : 0,
            ]);

          return {
            ...base,
            residentCount,
            activeResidents,
            postsCount,
            announcementsCount,
            itemsCount,
            isMyHostel:
              req.user.role === 'student'
                ? userHostel === h.name
                : req.user.role === 'hostel_admin'
                  ? managedHostels.includes(h.name)
                  : true,
          };
        })
      );

      return res.status(200).json({
        success: true,
        hostels: enriched,
      });
    } catch (error) {
      return next(error);
    }
  },

  createHostel: async (req, res, next) => {
    try {
      const body = req.body || {};
      const name = sanitizeStr(body.name, 100);
      const code = sanitizeStr(body.code, 32).toUpperCase();
      const type = ['boys', 'girls', 'co-ed'].includes(body.type) ? body.type : 'co-ed';
      const capacity = Number(body.capacity) > 0 ? Number(body.capacity) : 200;
      const wardenName = sanitizeStr(body.wardenName, 100);
      const wardenPhone = sanitizeStr(body.wardenPhone, 24);
      const description = sanitizeStr(body.description, 500);

      if (!name || !code) {
        return res.status(400).json({
          success: false,
          error: 'Hostel name and code are required.',
        });
      }

      const existing = await hostelModel.findOne({ $or: [{ name }, { code }] });
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'A hostel with that name or code already exists.',
        });
      }

      const created = await hostelModel.create({
        name,
        code,
        type,
        capacity,
        wardenName,
        wardenPhone,
        description,
        isActive: true,
      });

      await recordAudit(auditLogModel, {
        action: 'CREATE_HOSTEL',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(created._id),
        targetRollNumber: code,
        details: { name, capacity, type },
      });

      return res.status(201).json({
        success: true,
        message: `Hostel "${name}" created.`,
        hostel: serializeHostel(created),
      });
    } catch (error) {
      return next(error);
    }
  },

  updateHostel: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid hostel identifier.' });
      }

      const hostel = await hostelModel.findById(id);
      if (!hostel) {
        return res.status(404).json({ success: false, error: 'Hostel not found.' });
      }

      const body = req.body || {};
      if (body.wardenName !== undefined) hostel.wardenName = sanitizeStr(body.wardenName, 100);
      if (body.wardenPhone !== undefined) hostel.wardenPhone = sanitizeStr(body.wardenPhone, 24);
      if (body.description !== undefined) hostel.description = sanitizeStr(body.description, 500);
      if (body.capacity !== undefined) {
        const cap = Number(body.capacity);
        if (!Number.isFinite(cap) || cap < 1) {
          return res.status(400).json({ success: false, error: 'Capacity must be a positive number.' });
        }
        hostel.capacity = cap;
      }
      if (body.type !== undefined && ['boys', 'girls', 'co-ed'].includes(body.type)) {
        hostel.type = body.type;
      }
      if (body.isActive !== undefined) {
        hostel.isActive = Boolean(body.isActive);
      }

      await hostel.save();

      await recordAudit(auditLogModel, {
        action: 'UPDATE_HOSTEL',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(hostel._id),
        targetRollNumber: hostel.code,
        details: { name: hostel.name, capacity: hostel.capacity, isActive: hostel.isActive },
      });

      return res.status(200).json({
        success: true,
        message: 'Hostel updated successfully.',
        hostel: serializeHostel(hostel),
      });
    } catch (error) {
      return next(error);
    }
  },
});
