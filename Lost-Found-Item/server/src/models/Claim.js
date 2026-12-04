import mongoose from 'mongoose';

const claimSchema = new mongoose.Schema(
  {
    itemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
      index: true,
    },
    claimantRollNumber: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    claimantName: {
      type: String,
      trim: true,
      default: '',
    },
    claimantDepartment: {
      type: String,
      trim: true,
      default: '',
    },
    verificationDetails: {
      type: String,
      required: [true, 'Verification details are required'],
      trim: true,
      minlength: [10, 'Verification details must be at least 10 characters'],
      maxlength: [1000, 'Verification details must be at most 1000 characters'],
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    reviewedBy: {
      type: String,
      trim: true,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewNote: {
      type: String,
      trim: true,
      maxlength: [500, 'Review note must be at most 500 characters'],
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

export const serializeClaim = (doc, itemSummary = null) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    id: String(plain._id || plain.id),
    itemId: String(plain.itemId?._id || plain.itemId),
    item: itemSummary || (plain.itemId && typeof plain.itemId === 'object' && plain.itemId.title
      ? {
          id: String(plain.itemId._id),
          title: plain.itemId.title,
          type: plain.itemId.type,
          module: plain.itemId.module,
          status: plain.itemId.status,
          location: plain.itemId.location,
          date: plain.itemId.date,
          reportedBy: plain.itemId.reportedBy,
        }
      : null),
    claimantRollNumber: plain.claimantRollNumber,
    claimantName: plain.claimantName || plain.claimantRollNumber,
    claimantDepartment: plain.claimantDepartment || '',
    verificationDetails: plain.verificationDetails,
    status: plain.status,
    reviewedBy: plain.reviewedBy || null,
    reviewedAt: plain.reviewedAt || null,
    reviewNote: plain.reviewNote || '',
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
};

const Claim = mongoose.models.Claim || mongoose.model('Claim', claimSchema);

export default Claim;
