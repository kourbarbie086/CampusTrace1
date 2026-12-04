import mongoose from 'mongoose';

const profileSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 100, default: '' },
    department: { type: String, trim: true, maxlength: 100, default: '' },
    year: { type: String, trim: true, maxlength: 50, default: '' },
    hostel: { type: String, trim: true, maxlength: 100, default: '' },
    roomNumber: { type: String, trim: true, maxlength: 50, default: '' },
    phone: { type: String, trim: true, maxlength: 20, default: '' },
    designation: { type: String, trim: true, maxlength: 100, default: '' },
    setupComplete: { type: Boolean, default: false },
  },
  { _id: false }
);

const stripSensitiveFields = (_doc, ret) => {
  delete ret.passwordHash;
  delete ret.__v;
  return ret;
};

const userSchema = new mongoose.Schema(
  {
    rollNumber: {
      type: String,
      required: [true, 'Roll number is required'],
      unique: true,
      trim: true,
      minlength: [3, 'Roll number must be at least 3 characters'],
      maxlength: [32, 'Roll number must be at most 32 characters'],
      match: [/^[a-zA-Z0-9_-]+$/, 'Roll number may only contain letters, numbers, hyphens, and underscores'],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: [120, 'Email must be at most 120 characters'],
      unique: true,
      sparse: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please enter a valid email address'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['admin', 'hostel_admin', 'student'],
      required: true,
      default: 'student',
      index: true,
    },
    assignedHostels: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
      index: true,
    },
    mustChangePassword: {
      type: Boolean,
      default: true,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    profile: {
      type: profileSchema,
      default: () => ({}),
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripSensitiveFields },
    toObject: { transform: stripSensitiveFields },
  }
);

export const serializeSafeUser = (userDoc) => {
  if (!userDoc) return null;
  const plain = typeof userDoc.toObject === 'function' ? userDoc.toObject() : { ...userDoc };
  delete plain.passwordHash;
  delete plain.__v;

  const isAdmin = plain.role === 'admin';
  const isHostelAdmin = plain.role === 'hostel_admin';
  const assignedHostels = Array.isArray(plain.assignedHostels) ? plain.assignedHostels : [];
  const profile = plain.profile || {};
  const hasCompleteProfile =
    isAdmin || isHostelAdmin || Boolean(profile.setupComplete || (profile.name && profile.department && profile.year));

  return {
    id: String(plain._id || plain.id),
    rollNumber: plain.rollNumber,
    email: plain.email || '',
    role: plain.role,
    isAdmin,
    isHostelAdmin,
    assignedHostels,
    status: plain.status,
    mustChangePassword: Boolean(plain.mustChangePassword),
    hasProfile: hasCompleteProfile,
    profile: {
      name: profile.name || (isAdmin ? 'System Admin' : isHostelAdmin ? 'Hostel Admin' : ''),
      department: profile.department || (isAdmin ? 'Administration' : isHostelAdmin ? 'Hostel Administration' : ''),
      year: profile.year || (isAdmin || isHostelAdmin ? 'Staff' : ''),
      hostel: profile.hostel || (isHostelAdmin && assignedHostels[0] ? assignedHostels[0] : ''),
      roomNumber: profile.roomNumber || '',
      phone: profile.phone || '',
      designation: profile.designation || (isHostelAdmin ? 'Hostel Administrator' : ''),
      setupComplete: Boolean(profile.setupComplete),
    },
    lastLoginAt: plain.lastLoginAt || null,
    passwordChangedAt: plain.passwordChangedAt || null,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
};

const User = mongoose.models.User || mongoose.model('User', userSchema);

export default User;
