import mongoose from 'mongoose';
import Item from '../models/Item.js';
import Claim, { serializeClaim } from '../models/Claim.js';
import Chat from '../models/Chat.js';
import Message from '../models/Message.js';
import AuditLog from '../models/AuditLog.js';

const sanitizeStr = (val, maxLen = 1000) => (typeof val === 'string' ? val.trim().slice(0, maxLen) : '');

const recordAudit = async (AuditLogModel, payload) => {
  if (!AuditLogModel) return;
  try {
    await AuditLogModel.create(payload);
  } catch {
    // Non-blocking audit log
  }
};

export const createClaimController = ({
  itemModel = Item,
  claimModel = Claim,
  chatModel = Chat,
  messageModel = Message,
  auditLogModel = AuditLog,
} = {}) => ({
  submitClaim: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid item identifier.' });
      }

      const verificationDetails = sanitizeStr(req.body?.verificationDetails, 1000);
      if (verificationDetails.length < 10) {
        return res.status(400).json({
          success: false,
          error: 'Please provide at least 10 characters of ownership verification details.',
        });
      }

      const item = await itemModel.findById(id);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Item not found.' });
      }

      if (item.reportedBy === req.user.rollNumber) {
        return res.status(400).json({
          success: false,
          error: 'You cannot submit a claim for your own listing.',
        });
      }

      if (item.module === 'hostel' && req.user.profile?.hostel?.includes('Day Scholar')) {
        return res.status(403).json({
          success: false,
          error: 'Day Scholars are restricted from claiming hostel items directly.',
        });
      }

      if (item.status === 'returned' || item.status === 'expired') {
        return res.status(409).json({
          success: false,
          error: 'This item is already closed and cannot be claimed.',
        });
      }

      const approvedExists = await claimModel.findOne({ itemId: item._id, status: 'approved' });
      if (approvedExists) {
        return res.status(409).json({
          success: false,
          error: 'An approved claim already exists for this item.',
        });
      }

      const existingPending = await claimModel.findOne({
        itemId: item._id,
        claimantRollNumber: req.user.rollNumber,
        status: 'pending',
      });
      if (existingPending) {
        return res.status(409).json({
          success: false,
          error: 'You already have a pending claim for this item.',
        });
      }

      const created = await claimModel.create({
        itemId: item._id,
        claimantRollNumber: req.user.rollNumber,
        claimantName: req.user.profile?.name || req.user.rollNumber,
        claimantDepartment: req.user.profile?.department || '',
        verificationDetails,
        status: 'pending',
      });

      return res.status(201).json({
        success: true,
        message: 'Claim submitted for verification.',
        claim: serializeClaim(created, {
          id: String(item._id),
          title: item.title,
          type: item.type,
          module: item.module,
          status: item.status,
          location: item.location,
          date: item.date,
          reportedBy: item.reportedBy,
        }),
      });
    } catch (error) {
      return next(error);
    }
  },

  listMyClaims: async (req, res, next) => {
    try {
      const claims = await claimModel
        .find({ claimantRollNumber: req.user.rollNumber })
        .sort({ createdAt: -1 });

      const itemIds = [...new Set(claims.map((c) => String(c.itemId)))];
      const items = itemIds.length > 0 ? await itemModel.find({ _id: { $in: itemIds } }) : [];
      const itemMap = new Map(items.map((it) => [String(it._id), it]));

      return res.status(200).json({
        success: true,
        claims: claims.map((c) => {
          const it = itemMap.get(String(c.itemId));
          return serializeClaim(
            c,
            it
              ? {
                  id: String(it._id),
                  title: it.title,
                  type: it.type,
                  module: it.module,
                  status: it.status,
                  location: it.location,
                  date: it.date,
                  reportedBy: it.reportedBy,
                }
              : null
          );
        }),
      });
    } catch (error) {
      return next(error);
    }
  },

  listAllClaims: async (req, res, next) => {
    try {
      const statusFilter = sanitizeStr(req.query.status, 20);
      if (statusFilter && !['pending', 'approved', 'rejected'].includes(statusFilter)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid claim status filter.',
        });
      }

      const rawPage = Number.parseInt(req.query.page, 10);
      const rawLimit = Number.parseInt(req.query.limit, 10);
      const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 20;
      const skip = (page - 1) * limit;

      const filter = statusFilter ? { status: statusFilter } : {};

      const [claims, total, pendingCount, approvedCount, rejectedCount] = await Promise.all([
        claimModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        claimModel.countDocuments(filter),
        claimModel.countDocuments({ status: 'pending' }),
        claimModel.countDocuments({ status: 'approved' }),
        claimModel.countDocuments({ status: 'rejected' }),
      ]);

      const itemIds = [...new Set(claims.map((c) => String(c.itemId)))];
      const items = itemIds.length > 0 ? await itemModel.find({ _id: { $in: itemIds } }) : [];
      const itemMap = new Map(items.map((it) => [String(it._id), it]));

      const totalPages = Math.max(1, Math.ceil(total / limit));

      return res.status(200).json({
        success: true,
        claims: claims.map((c) => {
          const it = itemMap.get(String(c.itemId));
          return serializeClaim(
            c,
            it
              ? {
                  id: String(it._id),
                  title: it.title,
                  type: it.type,
                  module: it.module,
                  status: it.status,
                  location: it.location,
                  date: it.date,
                  reportedBy: it.reportedBy,
                }
              : null
          );
        }),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
        summary: {
          pendingCount,
          approvedCount,
          rejectedCount,
        },
      });
    } catch (error) {
      return next(error);
    }
  },

  approveClaim: async (req, res, next) => {
    try {
      const { claimId } = req.params;
      if (!mongoose.isValidObjectId(claimId)) {
        return res.status(400).json({ success: false, error: 'Invalid claim identifier.' });
      }

      const claim = await claimModel.findById(claimId);
      if (!claim) {
        return res.status(404).json({ success: false, error: 'Claim not found.' });
      }

      if (claim.status !== 'pending') {
        return res.status(400).json({
          success: false,
          error: `Cannot approve a claim that is already ${claim.status}.`,
        });
      }

      const item = await itemModel.findById(claim.itemId);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Associated item not found.' });
      }

      if (item.status === 'returned' || item.status === 'expired') {
        return res.status(409).json({
          success: false,
          error: 'Associated item is already closed.',
        });
      }

      const conflictingApproved = await claimModel.findOne({
        itemId: item._id,
        status: 'approved',
      });
      if (conflictingApproved) {
        return res.status(409).json({
          success: false,
          error: 'Another claim has already been approved for this item.',
        });
      }

      const reviewNote = sanitizeStr(req.body?.reviewNote, 500);

      claim.status = 'approved';
      claim.reviewedBy = req.user.rollNumber;
      claim.reviewedAt = new Date();
      claim.reviewNote = reviewNote;
      await claim.save();

      // Reject all other pending claims on this item to prevent conflicts
      await claimModel.updateMany(
        { itemId: item._id, _id: { $ne: claim._id }, status: 'pending' },
        {
          $set: {
            status: 'rejected',
            reviewedBy: req.user.rollNumber,
            reviewedAt: new Date(),
            reviewNote: 'Automatically closed because another claim was approved.',
          },
        }
      );

      item.status = 'claimed';
      item.claimedBy = claim.claimantRollNumber;
      await item.save();

      // Ensure a Chat thread exists between reporter and approved claimant
      let chat = await chatModel.findOne({
        itemId: item._id,
        claimerId: claim.claimantRollNumber,
      });

      if (!chat) {
        const initialText =
          item.type === 'found'
            ? `Claim approved! Verification details: ${claim.verificationDetails}`
            : `Response approved! Details: ${claim.verificationDetails}`;

        chat = await chatModel.create({
          itemId: item._id,
          itemTitle: item.title,
          itemType: item.type,
          reporterId: item.reportedBy,
          reporterName: item.reporterName || item.reportedBy,
          claimerId: claim.claimantRollNumber,
          claimerName: claim.claimantName || claim.claimantRollNumber,
          status: 'active',
          lastMessage: initialText,
          lastMessageAt: new Date(),
          unreadBy: [item.reportedBy, claim.claimantRollNumber],
        });

        if (messageModel) {
          await messageModel.create({
            chatId: chat._id,
            senderId: claim.claimantRollNumber,
            text: initialText,
            timestamp: new Date(),
          });
        }
      }

      await recordAudit(auditLogModel, {
        action: 'APPROVE_CLAIM',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(claim._id),
        targetRollNumber: claim.claimantRollNumber,
        details: { itemId: String(item._id), itemTitle: item.title },
      });

      return res.status(200).json({
        success: true,
        message: 'Claim approved and chat thread opened for handover.',
        claim: serializeClaim(claim, {
          id: String(item._id),
          title: item.title,
          type: item.type,
          module: item.module,
          status: item.status,
          location: item.location,
          date: item.date,
          reportedBy: item.reportedBy,
        }),
      });
    } catch (error) {
      return next(error);
    }
  },

  rejectClaim: async (req, res, next) => {
    try {
      const { claimId } = req.params;
      if (!mongoose.isValidObjectId(claimId)) {
        return res.status(400).json({ success: false, error: 'Invalid claim identifier.' });
      }

      const claim = await claimModel.findById(claimId);
      if (!claim) {
        return res.status(404).json({ success: false, error: 'Claim not found.' });
      }

      if (claim.status !== 'pending') {
        return res.status(400).json({
          success: false,
          error: `Cannot reject a claim that is already ${claim.status}.`,
        });
      }

      const reviewNote = sanitizeStr(req.body?.reviewNote, 500);

      claim.status = 'rejected';
      claim.reviewedBy = req.user.rollNumber;
      claim.reviewedAt = new Date();
      claim.reviewNote = reviewNote;
      await claim.save();

      await recordAudit(auditLogModel, {
        action: 'REJECT_CLAIM',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(claim._id),
        targetRollNumber: claim.claimantRollNumber,
        details: { itemId: String(claim.itemId), reviewNote },
      });

      return res.status(200).json({
        success: true,
        message: 'Claim rejected.',
        claim: serializeClaim(claim),
      });
    } catch (error) {
      return next(error);
    }
  },
});
