import mongoose from 'mongoose';

export const DEFAULT_HOSTELS = [
  {
    name: 'Hostel A — Boys',
    code: 'HOSTEL-A',
    type: 'boys',
    capacity: 240,
    wardenName: 'Dr. Rajesh Verma',
    wardenPhone: '+91-9810000101',
    description: 'Undergraduate Boys Hostel Block A with mess, gym, and study hall.',
  },
  {
    name: 'Hostel B — Boys',
    code: 'HOSTEL-B',
    type: 'boys',
    capacity: 220,
    wardenName: 'Prof. Amit Sharma',
    wardenPhone: '+91-9810000102',
    description: 'Senior Boys Hostel Block B near the sports complex.',
  },
  {
    name: 'Hostel C — Girls',
    code: 'HOSTEL-C',
    type: 'girls',
    capacity: 240,
    wardenName: 'Dr. Meera Nair',
    wardenPhone: '+91-9810000103',
    description: 'Girls Hostel Block C with common room, laundry, and reading lounge.',
  },
  {
    name: 'Hostel D — Girls',
    code: 'HOSTEL-D',
    type: 'girls',
    capacity: 200,
    wardenName: 'Prof. Sunita Kulkarni',
    wardenPhone: '+91-9810000104',
    description: 'Girls Hostel Block D adjacent to the academic quadrangle.',
  },
  {
    name: 'Hostel E — Co-ed',
    code: 'HOSTEL-E',
    type: 'co-ed',
    capacity: 180,
    wardenName: 'Dr. Vikram Patel',
    wardenPhone: '+91-9810000105',
    description: 'Postgraduate & International Residential Wing.',
  },
];

const hostelSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Hostel name is required'],
      unique: true,
      trim: true,
      maxlength: [100, 'Hostel name must be at most 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Hostel code is required'],
      unique: true,
      trim: true,
      uppercase: true,
      maxlength: [32, 'Hostel code must be at most 32 characters'],
    },
    type: {
      type: String,
      enum: ['boys', 'girls', 'co-ed'],
      default: 'co-ed',
    },
    capacity: {
      type: Number,
      default: 200,
      min: [1, 'Capacity must be positive'],
    },
    wardenName: {
      type: String,
      trim: true,
      maxlength: [100, 'Warden name must be at most 100 characters'],
      default: '',
    },
    wardenPhone: {
      type: String,
      trim: true,
      maxlength: [24, 'Warden phone must be at most 24 characters'],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description must be at most 500 characters'],
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

export const serializeHostel = (doc) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    id: String(plain._id || plain.id),
    name: plain.name,
    code: plain.code,
    type: plain.type,
    capacity: plain.capacity,
    wardenName: plain.wardenName || '',
    wardenPhone: plain.wardenPhone || '',
    description: plain.description || '',
    isActive: plain.isActive !== false,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
};

export const ensureDefaultHostels = async (HostelModel = Hostel) => {
  const count = await HostelModel.countDocuments({});
  if (count > 0) return;
  for (const item of DEFAULT_HOSTELS) {
    const existing = await HostelModel.findOne({ name: item.name });
    if (!existing) {
      await HostelModel.create(item);
    }
  }
};

const Hostel = mongoose.models.Hostel || mongoose.model('Hostel', hostelSchema);

export default Hostel;
