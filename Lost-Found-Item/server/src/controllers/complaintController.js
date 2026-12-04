import mongoose from 'mongoose';
import Complaint, { serializeComplaint } from '../models/Complaint.js';
import AuditLog from '../models/AuditLog.js';
import { sanitizeStr } from '../utils/validation.js';
import { getManagedHostels } from '../utils/permissions.js';

const VALID_CATEGORIES = ['complaint', 'bug', 'moderation', 'hostel_issue', 'general'];
const VALID_STATUSES = ['open', 'in_review', 'resolved', 'dismissed'];

const recordAudit = async (AuditLogModel, payload) => {
  if (!AuditLogModel) return;
  try {
    await AuditLogModel.create(payload);
  } catch {
    // Non-blocking audit log
  }
};

export const createComplaintController = ({
  complaintModel = Complaint,
  auditLogModel = AuditLog,
} = {}) => ({
  submitComplaint: async (req, res, next) => {
    try {
      const body = req.body || {};
      const category = sanitizeStr(body.category, 30) || 'general';
      const subject = sanitizeStr(body.subject, 150);
      const message = sanitizeStr(body.message, 2000);

      if (!VALID_CATEGORIES.includes(category)) {
        return res.status(400).json({ success: false, error: 'Invalid complaint category.' });
      }
      if (!subject || subject.length < 3) {
        return res.status(400).json({ success: false, error: 'Subject must be at least 3 characters.' });
      }
      if (!message || message.length < 5) {
        return res.status(400).json({ success: false, error: 'Message must be at least 5 characters.' });
      }

      const created = await complaintModel.create({
        submittedBy: req.user._id,
        submitterRollNumber: req.user.rollNumber,
        submitterName: req.user.profile?.name || req.user.rollNumber,
        submitterDepartment: req.user.profile?.department || '',
        submitterHostel: req.user.profile?.hostel || '',
        category,
        subject,
        message,
        status: 'open',
      });

      return res.status(201).json({
        success: true,
        message: 'Report submitted successfully. An administrator will review it shortly.',
        complaint: serializeComplaint(created),
      });
    } catch (error) {
      return next(error);
    }
  },

  listMyComplaints: async (req, res, next) => {
    try {
      const list = await complaintModel
        .find({ submitterRollNumber: req.user.rollNumber })
        .sort({ createdAt: -1 });
      return res.status(200).json({
        success: true,
        complaints: list.map(serializeComplaint),
      });
    } catch (error) {
      return next(error);
    }
  },

  listAllComplaints: async (req, res, next) => {
    try {
      const statusParam = sanitizeStr(req.query.status, 20);
      const categoryParam = sanitizeStr(req.query.category, 30);

      if (statusParam && !VALID_STATUSES.includes(statusParam)) {
        return res.status(400).json({ success: false, error: 'Invalid status filter.' });
      }
      if (categoryParam && !VALID_CATEGORIES.includes(categoryParam)) {
        return res.status(400).json({ success: false, error: 'Invalid category filter.' });
      }

      const baseFilter = {};
      if (req.user.role === 'hostel_admin') {
        const managed = getManagedHostels(req.user);
        baseFilter.category = 'hostel_issue';
        baseFilter.submitterHostel = { $in: managed };
      }

      const filter = { ...baseFilter };
      if (statusParam) filter.status = statusParam;
      if (categoryParam && req.user.role === 'admin') filter.category = categoryParam;

      const [complaints, openCount, inReviewCount, resolvedCount] = await Promise.all([
        complaintModel.find(filter).sort({ createdAt: -1 }),
        complaintModel.countDocuments({ ...baseFilter, status: 'open' }),
        complaintModel.countDocuments({ ...baseFilter, status: 'in_review' }),
        complaintModel.countDocuments({ ...baseFilter, status: 'resolved' }),
      ]);

      return res.status(200).json({
        success: true,
        complaints: complaints.map(serializeComplaint),
        summary: { openCount, inReviewCount, resolvedCount },
      });
    } catch (error) {
      return next(error);
    }
  },

  updateComplaint: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid complaint identifier.' });
      }

      const complaint = await complaintModel.findById(id);
      if (!complaint) {
        return res.status(404).json({ success: false, error: 'Complaint not found.' });
      }

      if (req.user.role === 'hostel_admin') {
        const managed = getManagedHostels(req.user);
        if (complaint.category !== 'hostel_issue' || !managed.includes(complaint.submitterHostel)) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: you can only review hostel issues for your assigned hostel.',
          });
        }
      }

      const { status, adminNote } = req.body || {};
      if (status !== undefined) {
        if (!VALID_STATUSES.includes(status)) {
          return res.status(400).json({ success: false, error: 'Invalid complaint status.' });
        }
        complaint.status = status;
      }
      if (adminNote !== undefined) {
        complaint.adminNote = sanitizeStr(adminNote, 1000);
      }

      complaint.reviewedBy = req.user.rollNumber;
      complaint.reviewedAt = new Date();
      await complaint.save();

      await recordAudit(auditLogModel, {
        action: 'UPDATE_COMPLAINT',
        actorId: req.user._id,
        actorRollNumber: req.user.rollNumber,
        targetId: String(complaint._id),
        targetRollNumber: complaint.submitterRollNumber,
        details: { status: complaint.status, subject: complaint.subject },
      });

      return res.status(200).json({
        success: true,
        message: 'Complaint updated successfully.',
        complaint: serializeComplaint(complaint),
      });
    } catch (error) {
      return next(error);
    }
  },
});
