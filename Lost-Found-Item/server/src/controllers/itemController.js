import mongoose from 'mongoose';
import Item, { ITEM_CATEGORIES, serializeItem } from '../models/Item.js';
import Claim, { serializeClaim } from '../models/Claim.js';
import Chat from '../models/Chat.js';
import Message from '../models/Message.js';
import Like from '../models/Like.js';
import Comment, { serializeComment } from '../models/Comment.js';
import AuditLog from '../models/AuditLog.js';
import { env } from '../config/env.js';
import { canModerateHostel } from '../utils/permissions.js';
import { emitRealtimeEvent } from '../utils/eventBus.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sanitizeStr = (val, maxLen = 200) => (typeof val === 'string' ? val.trim().slice(0, maxLen) : '');

const VALID_TYPES = ['lost', 'found'];
const VALID_MODULES = ['campus', 'hostel'];
const VALID_STATUSES = ['open', 'claimed', 'returned', 'expired'];
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const recordAudit = async (AuditLogModel, payload) => {
  if (!AuditLogModel) return;
  try {
    await AuditLogModel.create(payload);
  } catch {
    // Do not fail primary operations on audit log errors
  }
};

export const createItemController = ({
  itemModel = Item,
  claimModel = Claim,
  chatModel = Chat,
  messageModel = Message,
  likeModel = Like,
  commentModel = Comment,
  auditLogModel = AuditLog,
} = {}) => ({
  listItems: async (req, res, next) => {
    try {
      const isAdmin = req.user.role === 'admin';
      const baseFilter = {};

      if (!isAdmin) {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        baseFilter.reportedAt = { $gte: thirtyDaysAgo };
      }

      const filter = { ...baseFilter };

      const moduleParam = sanitizeStr(req.query.module, 20);
      const typeParam = sanitizeStr(req.query.type, 20);
      const categoryParam = sanitizeStr(req.query.category, 40);
      const hostelParam = sanitizeStr(req.query.hostel, 100);
      const departmentParam = sanitizeStr(req.query.department, 100);
      const locationParam = sanitizeStr(req.query.location, 120);
      const statusParam = sanitizeStr(req.query.status, 20);
      const reportedByParam = sanitizeStr(req.query.reportedBy, 32);
      const dateFromParam = sanitizeStr(req.query.dateFrom, 20);
      const dateToParam = sanitizeStr(req.query.dateTo, 20);
      const searchParam = sanitizeStr(req.query.search, 120);

      if (moduleParam) {
        if (!VALID_MODULES.includes(moduleParam)) {
          return res.status(400).json({ success: false, error: 'Invalid module filter.' });
        }
        filter.module = moduleParam;
      }

      if (typeParam) {
        if (!VALID_TYPES.includes(typeParam)) {
          return res.status(400).json({ success: false, error: 'Invalid type filter.' });
        }
        filter.type = typeParam;
      }

      if (categoryParam) {
        if (!ITEM_CATEGORIES.includes(categoryParam)) {
          return res.status(400).json({ success: false, error: 'Invalid category filter.' });
        }
        filter.category = categoryParam;
      }

      if (statusParam) {
        if (!VALID_STATUSES.includes(statusParam)) {
          return res.status(400).json({ success: false, error: 'Invalid status filter.' });
        }
        filter.status = statusParam;
      }

      if (hostelParam) filter.hostel = hostelParam;
      if (departmentParam) filter.reporterDepartment = departmentParam;
      if (locationParam) filter.location = locationParam;
      if (reportedByParam) filter.reportedBy = reportedByParam;

      if (dateFromParam || dateToParam) {
        filter.date = {};
        if (dateFromParam) filter.date.$gte = dateFromParam;
        if (dateToParam) filter.date.$lte = dateToParam;
      }

      if (searchParam) {
        const regex = new RegExp(escapeRegex(searchParam), 'i');
        filter.$or = [
          { title: regex },
          { description: regex },
          { location: regex },
          { reporterName: regex },
        ];
      }

      const rawPage = Number.parseInt(req.query.page, 10);
      const rawLimit = Number.parseInt(req.query.limit, 10);
      const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 20;
      const skip = (page - 1) * limit;

      const [items, total, totalLost, totalFound, totalItems, claimedOrReturned, myReports] =
        await Promise.all([
          itemModel.find(filter).sort({ reportedAt: -1 }).skip(skip).limit(limit),
          itemModel.countDocuments(filter),
          itemModel.countDocuments({ ...baseFilter, type: 'lost' }),
          itemModel.countDocuments({ ...baseFilter, type: 'found' }),
          itemModel.countDocuments(baseFilter),
          itemModel.countDocuments({ ...baseFilter, status: { $in: ['claimed', 'returned'] } }),
          itemModel.countDocuments({ ...baseFilter, reportedBy: req.user.rollNumber }),
        ]);

      const totalPages = Math.max(1, Math.ceil(total / limit));
      const canQueryLikes =
        likeModel && (likeModel !== Like || mongoose.connection.readyState === 1);

      let likedSet = new Set();
      if (canQueryLikes && items.length > 0) {
        const ids = items.map((it) => it._id || it.id);
        const likes = await likeModel.find({
          targetType: 'item',
          targetId: { $in: ids },
          rollNumber: req.user.rollNumber,
        });
        likedSet = new Set(likes.map((l) => String(l.targetId)));
      }

      return res.status(200).json({
        success: true,
        items: items.map((it) => serializeItem(it, likedSet.has(String(it._id || it.id)))),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
        stats: {
          totalLost,
          totalFound,
          totalItems,
          claimedOrReturned,
          myReports,
        },
      });
    } catch (error) {
      return next(error);
    }
  },

  getItem: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid item identifier.' });
      }

      const item = await itemModel.findById(id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Item not found.' });
      }

      const isAdmin = req.user.role === 'admin';
      const isOwner = item.reportedBy === req.user.rollNumber;

      if (!isAdmin && !isOwner) {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        const reportedAt = new Date(item.reportedAt || item.createdAt);
        if (reportedAt < thirtyDaysAgo) {
          return res.status(404).json({ success: false, error: 'Item not found.' });
        }
      }

      let myClaim = null;
      let claims = [];
      if (isAdmin) {
        const allClaims = await claimModel.find({ itemId: item._id }).sort({ createdAt: -1 });
        claims = allClaims.map((c) => serializeClaim(c));
      } else {
        const foundClaim = await claimModel.findOne({
          itemId: item._id,
          claimantRollNumber: req.user.rollNumber,
        });
        if (foundClaim) {
          myClaim = serializeClaim(foundClaim);
        }
      }

      const canQueryInteractions =
        likeModel && (likeModel !== Like || mongoose.connection.readyState === 1);
      const likedDoc = canQueryInteractions
        ? await likeModel.findOne({
            targetType: 'item',
            targetId: item._id,
            rollNumber: req.user.rollNumber,
          })
        : null;

      return res.status(200).json({
        success: true,
        item: serializeItem(item, Boolean(likedDoc)),
        myClaim,
        claims: isAdmin ? claims : undefined,
      });
    } catch (error) {
      return next(error);
    }
  },

  createItem: async (req, res, next) => {
    try {
      const body = req.body || {};
      const type = sanitizeStr(body.type, 20);
      const moduleName = sanitizeStr(body.module, 20);
      const title = sanitizeStr(body.title, 100);
      const description = sanitizeStr(body.description, 1000);
      const category = sanitizeStr(body.category, 40);
      const location = sanitizeStr(body.location, 120);
      const hostel = sanitizeStr(body.hostel, 100);
      const date = sanitizeStr(body.date, 20);
      const image = body.image === undefined || body.image === '' ? null : body.image;

      if (!VALID_TYPES.includes(type)) {
        return res.status(400).json({ success: false, error: 'Type must be "lost" or "found".' });
      }
      if (!VALID_MODULES.includes(moduleName)) {
        return res.status(400).json({ success: false, error: 'Module must be "campus" or "hostel".' });
      }
      if (!title || title.length < 2) {
        return res.status(400).json({ success: false, error: 'Title must be at least 2 characters.' });
      }
      if (!description || description.length < 5) {
        return res.status(400).json({ success: false, error: 'Description must be at least 5 characters.' });
      }
      if (!ITEM_CATEGORIES.includes(category)) {
        return res.status(400).json({ success: false, error: 'Please select a valid category.' });
      }
      if (!location) {
        return res.status(400).json({ success: false, error: 'Location is required.' });
      }
      if (!DATE_REGEX.test(date)) {
        return res.status(400).json({ success: false, error: 'Date must be in YYYY-MM-DD format.' });
      }

      if (moduleName === 'hostel') {
        if (req.user.profile?.hostel?.includes('Day Scholar')) {
          return res.status(403).json({
            success: false,
            error: 'Day Scholars can view hostel items but cannot post in the Hostel Hub.',
          });
        }
        if (!hostel) {
          return res.status(400).json({ success: false, error: 'Please select a hostel.' });
        }
      }

      const created = await itemModel.create({
        type,
        module: moduleName,
        title,
        description,
        category,
        location,
        hostel: moduleName === 'hostel' ? hostel : null,
        date,
        status: 'open',
        reportedBy: req.user.rollNumber,
        reporterName: req.user.profile?.name || req.user.rollNumber,
        reporterDepartment: req.user.profile?.department || '',
        reporterYear: req.user.profile?.year || '',
        image,
        reportedAt: new Date(),
      });

      const serialized = serializeItem(created);
      emitRealtimeEvent('item:created', serialized);

      return res.status(201).json({
        success: true,
        message: 'Item reported successfully.',
        item: serialized,
      });
    } catch (error) {
      return next(error);
    }
  },

  updateItem: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid item identifier.' });
      }

      const item = await itemModel.findById(id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Item not found.' });
      }

      const isAdmin = req.user.role === 'admin';
      const isHostelModerator =
        item.module === 'hostel' && canModerateHostel(req.user, item.hostel);
      const isOwner = item.reportedBy === req.user.rollNumber;
      if (!isAdmin && !isHostelModerator && !isOwner) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: you can only edit your own listings.',
        });
      }

      const body = req.body || {};
      if ('reportedBy' in body || 'legacyId' in body) {
        return res.status(400).json({
          success: false,
          error: 'Item ownership cannot be modified.',
        });
      }

      if (body.type !== undefined) {
        if (!VALID_TYPES.includes(body.type)) {
          return res.status(400).json({ success: false, error: 'Type must be "lost" or "found".' });
        }
        item.type = body.type;
      }

      if (body.title !== undefined) {
        const title = sanitizeStr(body.title, 100);
        if (title.length < 2) {
          return res.status(400).json({ success: false, error: 'Title must be at least 2 characters.' });
        }
        item.title = title;
      }

      if (body.description !== undefined) {
        const desc = sanitizeStr(body.description, 1000);
        if (desc.length < 5) {
          return res.status(400).json({ success: false, error: 'Description must be at least 5 characters.' });
        }
        item.description = desc;
      }

      if (body.category !== undefined) {
        if (!ITEM_CATEGORIES.includes(body.category)) {
          return res.status(400).json({ success: false, error: 'Invalid category.' });
        }
        item.category = body.category;
      }

      if (body.location !== undefined) {
        const location = sanitizeStr(body.location, 120);
        if (!location) {
          return res.status(400).json({ success: false, error: 'Location cannot be empty.' });
        }
        item.location = location;
      }

      if (body.hostel !== undefined && item.module === 'hostel') {
        const hostel = sanitizeStr(body.hostel, 100);
        if (!hostel) {
          return res.status(400).json({ success: false, error: 'Hostel cannot be empty.' });
        }
        item.hostel = hostel;
      }

      if (body.date !== undefined) {
        if (!DATE_REGEX.test(String(body.date))) {
          return res.status(400).json({ success: false, error: 'Date must be in YYYY-MM-DD format.' });
        }
        item.date = body.date;
      }

      if (body.image !== undefined) {
        item.image = body.image === '' ? null : body.image;
      }

      if (body.status !== undefined) {
        if (!VALID_STATUSES.includes(body.status)) {
          return res.status(400).json({ success: false, error: 'Invalid item status.' });
        }
        item.status = body.status;
      }

      await item.save();

      return res.status(200).json({
        success: true,
        message: 'Item updated successfully.',
        item: serializeItem(item),
      });
    } catch (error) {
      return next(error);
    }
  },

  deleteItem: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid item identifier.' });
      }

      const item = await itemModel.findById(id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Item not found.' });
      }

      const isAdmin = req.user.role === 'admin';
      const isHostelModerator =
        item.module === 'hostel' && canModerateHostel(req.user, item.hostel);
      const isOwner = item.reportedBy === req.user.rollNumber;
      if (!isAdmin && !isHostelModerator && !isOwner) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: you can only delete your own listings.',
        });
      }

      const relatedChats = await chatModel.find({ itemId: item._id });
      const chatIds = relatedChats.map((c) => c._id);
      if (chatIds.length > 0 && messageModel) {
        await messageModel.deleteMany({ chatId: { $in: chatIds } });
      }
      if (chatModel) {
        await chatModel.deleteMany({ itemId: item._id });
      }
      if (claimModel) {
        await claimModel.deleteMany({ itemId: item._id });
      }
      const canDeleteInteractions =
        likeModel && (likeModel !== Like || mongoose.connection.readyState === 1);
      if (canDeleteInteractions) {
        await likeModel.deleteMany({ targetType: 'item', targetId: item._id });
        if (commentModel) {
          await commentModel.deleteMany({ targetType: 'item', targetId: item._id });
        }
      }
      await itemModel.deleteOne({ _id: item._id });

      emitRealtimeEvent('item:deleted', { id: String(item._id), module: item.module });

      if (isAdmin || (isHostelModerator && !isOwner)) {
        await recordAudit(auditLogModel, {
          action: 'DELETE_ITEM',
          actorId: req.user._id,
          actorRollNumber: req.user.rollNumber,
          targetId: String(item._id),
          targetRollNumber: item.reportedBy,
          details: { title: item.title, module: item.module },
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Item deleted successfully.',
        deletedId: String(item._id),
      });
    } catch (error) {
      return next(error);
    }
  },

  migrateLegacyItems: async (req, res, next) => {
    try {
      if (!env.enableLegacyMigration) {
        return res.status(403).json({
          success: false,
          error: 'Legacy localStorage migration is disabled in this environment.',
        });
      }

      const rawItems = req.body?.items;
      if (!Array.isArray(rawItems)) {
        return res.status(400).json({
          success: false,
          error: 'Migration payload must include an items array.',
        });
      }

      if (rawItems.length > 100) {
        return res.status(400).json({
          success: false,
          error: 'Cannot migrate more than 100 items in a single request.',
        });
      }

      const isAdmin = req.user.role === 'admin';
      const existingCount = await itemModel.countDocuments({});
      let imported = 0;
      let skipped = 0;

      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object') {
          skipped++;
          continue;
        }

        const legacyId = sanitizeStr(String(raw.id || ''), 64);
        const reportedBy = sanitizeStr(String(raw.reportedBy || ''), 32);

        // Students can import their own legacy items, or seed built-in demo items only when DB is empty
        const isDemoSeedItem = /^item-00[1-6]$/.test(legacyId);
        const canImport =
          isAdmin ||
          reportedBy === req.user.rollNumber ||
          (isDemoSeedItem && existingCount === 0);

        if (!canImport) {
          skipped++;
          continue;
        }

        if (legacyId) {
          const duplicate = await itemModel.findOne({ legacyId });
          if (duplicate) {
            skipped++;
            continue;
          }
        }

        const type = VALID_TYPES.includes(raw.type) ? raw.type : null;
        const moduleName = VALID_MODULES.includes(raw.module) ? raw.module : null;
        const title = sanitizeStr(raw.title, 100);
        const description = sanitizeStr(raw.description, 1000);
        const category = ITEM_CATEGORIES.includes(raw.category) ? raw.category : 'others';
        const location = sanitizeStr(raw.location, 120) || 'Other';
        const date = DATE_REGEX.test(String(raw.date || ''))
          ? String(raw.date)
          : new Date().toISOString().split('T')[0];
        const status = VALID_STATUSES.includes(raw.status) ? raw.status : 'open';

        if (!type || !moduleName || title.length < 2 || description.length < 5) {
          skipped++;
          continue;
        }

        await itemModel.create({
          legacyId: legacyId || undefined,
          type,
          module: moduleName,
          title,
          description,
          category,
          location,
          hostel: moduleName === 'hostel' ? sanitizeStr(raw.hostel, 100) || 'Hostel A — Boys' : null,
          date,
          status,
          reportedBy: reportedBy || req.user.rollNumber,
          reporterName: sanitizeStr(raw.reporterName, 100) || reportedBy || req.user.rollNumber,
          reporterDepartment: sanitizeStr(raw.reporterDepartment, 100),
          claimedBy: raw.claimedBy ? sanitizeStr(String(raw.claimedBy), 32) : null,
          image: typeof raw.image === 'string' && raw.image.startsWith('data:image/') ? raw.image : null,
          reportedAt: raw.reportedAt ? new Date(raw.reportedAt) : new Date(),
        });
        imported++;
      }

      return res.status(200).json({
        success: true,
        imported,
        skipped,
      });
    } catch (error) {
      return next(error);
    }
  },

  toggleLike: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid item identifier.' });
      }

      const item = await itemModel.findById(id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Item not found.' });
      }

      const existing = await likeModel.findOne({
        targetType: 'item',
        targetId: item._id,
        rollNumber: req.user.rollNumber,
      });

      let likedByMe;
      if (existing) {
        await likeModel.deleteOne({ _id: existing._id });
        likedByMe = false;
      } else {
        await likeModel.create({
          targetType: 'item',
          targetId: item._id,
          userId: req.user._id,
          rollNumber: req.user.rollNumber,
        });
        likedByMe = true;
      }

      item.likesCount = await likeModel.countDocuments({
        targetType: 'item',
        targetId: item._id,
      });
      await item.save();

      return res.status(200).json({
        success: true,
        likedByMe,
        likesCount: item.likesCount,
      });
    } catch (error) {
      return next(error);
    }
  },

  listComments: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid item identifier.' });
      }

      const item = await itemModel.findById(id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Item not found.' });
      }

      const comments = await commentModel
        .find({ targetType: 'item', targetId: item._id })
        .sort({ createdAt: 1 });

      return res.status(200).json({
        success: true,
        comments: comments.map(serializeComment),
      });
    } catch (error) {
      return next(error);
    }
  },

  addComment: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid item identifier.' });
      }

      const content = sanitizeStr(req.body?.content, 1000);
      if (!content) {
        return res.status(400).json({ success: false, error: 'Comment cannot be empty.' });
      }

      const item = await itemModel.findById(id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Item not found.' });
      }

      const created = await commentModel.create({
        targetType: 'item',
        targetId: item._id,
        authorId: req.user._id,
        authorRollNumber: req.user.rollNumber,
        authorName: req.user.profile?.name || req.user.rollNumber,
        authorRole: req.user.role,
        authorDepartment: req.user.profile?.department || '',
        content,
      });

      item.commentsCount = await commentModel.countDocuments({
        targetType: 'item',
        targetId: item._id,
      });
      await item.save();

      return res.status(201).json({
        success: true,
        comment: serializeComment(created),
        commentsCount: item.commentsCount,
      });
    } catch (error) {
      return next(error);
    }
  },

  deleteComment: async (req, res, next) => {
    try {
      const { id, commentId } = req.params;
      if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(commentId)) {
        return res.status(400).json({ success: false, error: 'Invalid identifier.' });
      }

      const [item, comment] = await Promise.all([
        itemModel.findById(id),
        commentModel.findById(commentId),
      ]);

      if (!item || !comment || String(comment.targetId) !== String(item._id)) {
        return res.status(404).json({ success: false, error: 'Comment not found.' });
      }

      const isOwner = comment.authorRollNumber === req.user.rollNumber;
      const isModerator =
        req.user.role === 'admin' ||
        (item.module === 'hostel' && canModerateHostel(req.user, item.hostel));

      if (!isOwner && !isModerator) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: you can only delete your own comments.',
        });
      }

      await commentModel.deleteOne({ _id: comment._id });
      item.commentsCount = await commentModel.countDocuments({
        targetType: 'item',
        targetId: item._id,
      });
      await item.save();

      return res.status(200).json({
        success: true,
        message: 'Comment deleted.',
        commentsCount: item.commentsCount,
      });
    } catch (error) {
      return next(error);
    }
  },
});
