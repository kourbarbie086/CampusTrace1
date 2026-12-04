import mongoose from 'mongoose';

const complaintSchema = new mongoose.Schema(
  {
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    submitterRollNumber: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    submitterName: {
      type: String,
      trim: true,
      default: '',
    },
    submitterDepartment: {
      type: String,
      trim: true,
      default: '',
    },
    submitterHostel: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      enum: ['complaint', 'bug', 'moderation', 'hostel_issue', 'general'],
      default: 'general',
      index: true,
    },
    subject: {
      type: String,
      required: [true, 'Subject is required'],
      trim: true,
      minlength: [3, 'Subject must be at least 3 characters'],
      maxlength: [150, 'Subject must be at most 150 characters'],
    },
    message: {
      type: String,
      required: [true, 'Message is required'],
      trim: true,
      minlength: [5, 'Message must be at least 5 characters'],
      maxlength: [2000, 'Message must be at most 2000 characters'],
    },
    status: {
      type: String,
      enum: ['open', 'in_review', 'resolved', 'dismissed'],
      default: 'open',
      index: true,
    },
    adminNote: {
      type: String,
      trim: true,
      maxlength: [1000, 'Admin note must be at most 1000 characters'],
      default: '',
    },
    reviewedBy: {
      type: String,
      trim: true,
      default: '',
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

export const serializeComplaint = (doc) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    id: String(plain._id || plain.id),
    submittedBy: plain.submittedBy ? String(plain.submittedBy) : null,
    submitterRollNumber: plain.submitterRollNumber,
    submitterName: plain.submitterName || plain.submitterRollNumber,
    submitterDepartment: plain.submitterDepartment || '',
    submitterHostel: plain.submitterHostel || '',
    category: plain.category || 'general',
    subject: plain.subject,
    message: plain.message,
    status: plain.status || 'open',
    adminNote: plain.adminNote || '',
    reviewedBy: plain.reviewedBy || '',
    reviewedAt: plain.reviewedAt || null,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
};

const Complaint = mongoose.models.Complaint || mongoose.model('Complaint', complaintSchema);

export default Complaint;
