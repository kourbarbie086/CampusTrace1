import mongoose from 'mongoose';

export const ITEM_CATEGORIES = [
  'electronics',
  'documents',
  'accessories',
  'books',
  'clothing',
  'keys',
  'wallet',
  'sports',
  'others',
];

const SAFE_IMAGE_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_IMAGE_LENGTH = 7_500_000; // ~5MB raw image encoded as base64

const itemSchema = new mongoose.Schema(
  {
    legacyId: {
      type: String,
      trim: true,
      index: true,
      sparse: true,
    },
    type: {
      type: String,
      enum: ['lost', 'found'],
      required: [true, 'Item type is required'],
      index: true,
    },
    module: {
      type: String,
      enum: ['campus', 'hostel'],
      required: [true, 'Module is required'],
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      minlength: [2, 'Title must be at least 2 characters'],
      maxlength: [100, 'Title must be at most 100 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [5, 'Description must be at least 5 characters'],
      maxlength: [1000, 'Description must be at most 1000 characters'],
    },
    category: {
      type: String,
      enum: ITEM_CATEGORIES,
      required: [true, 'Category is required'],
      index: true,
    },
    location: {
      type: String,
      required: [true, 'Location is required'],
      trim: true,
      maxlength: [120, 'Location must be at most 120 characters'],
    },
    hostel: {
      type: String,
      trim: true,
      maxlength: [100, 'Hostel name must be at most 100 characters'],
      default: null,
    },
    date: {
      type: String,
      required: [true, 'Date is required'],
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'],
    },
    status: {
      type: String,
      enum: ['open', 'claimed', 'returned', 'expired'],
      default: 'open',
      index: true,
    },
    reportedBy: {
      type: String,
      required: [true, 'Reporter roll number is required'],
      trim: true,
      index: true,
    },
    reporterName: {
      type: String,
      trim: true,
      default: '',
    },
    reporterDepartment: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    reporterYear: {
      type: String,
      trim: true,
      default: '',
    },
    claimedBy: {
      type: String,
      trim: true,
      default: null,
    },
    image: {
      type: String,
      default: null,
      validate: {
        validator: (val) => {
          if (val === null || val === undefined || val === '') return true;
          if (typeof val !== 'string') return false;
          if (val.length > MAX_IMAGE_LENGTH) return false;
          return SAFE_IMAGE_DATA_URL_REGEX.test(val);
        },
        message: 'Image must be a valid JPEG, PNG, WEBP, or GIF data URL under 5MB.',
      },
    },
    reportedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    likesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    commentsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

export const serializeItem = (doc, likedByMe = false) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    id: String(plain._id || plain.id),
    legacyId: plain.legacyId || null,
    type: plain.type,
    module: plain.module,
    title: plain.title,
    description: plain.description,
    category: plain.category,
    location: plain.location,
    hostel: plain.hostel || null,
    date: plain.date,
    status: plain.status,
    reportedBy: plain.reportedBy,
    reporterName: plain.reporterName || plain.reportedBy,
    reporterDepartment: plain.reporterDepartment || '',
    reporterYear: plain.reporterYear || '',
    claimedBy: plain.claimedBy || null,
    image: plain.image || null,
    likesCount: Number(plain.likesCount || 0),
    commentsCount: Number(plain.commentsCount || 0),
    likedByMe: Boolean(likedByMe),
    reportedAt: plain.reportedAt || plain.createdAt,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
};

const Item = mongoose.models.Item || mongoose.model('Item', itemSchema);

export default Item;
