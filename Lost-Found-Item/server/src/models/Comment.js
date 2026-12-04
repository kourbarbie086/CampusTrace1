import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: ['post', 'item'],
      required: true,
      default: 'post',
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    authorRollNumber: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    authorName: {
      type: String,
      trim: true,
      default: '',
    },
    authorRole: {
      type: String,
      enum: ['admin', 'hostel_admin', 'student'],
      default: 'student',
    },
    authorDepartment: {
      type: String,
      trim: true,
      default: '',
    },
    content: {
      type: String,
      required: [true, 'Comment cannot be empty'],
      trim: true,
      minlength: [1, 'Comment cannot be empty'],
      maxlength: [1000, 'Comment must be at most 1000 characters'],
    },
  },
  { timestamps: true }
);

export const serializeComment = (doc) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    id: String(plain._id || plain.id),
    targetType: plain.targetType,
    targetId: String(plain.targetId),
    authorId: plain.authorId ? String(plain.authorId) : null,
    authorRollNumber: plain.authorRollNumber,
    authorName: plain.authorName || plain.authorRollNumber,
    authorRole: plain.authorRole || 'student',
    authorDepartment: plain.authorDepartment || '',
    content: plain.content,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
};

const Comment = mongoose.models.Comment || mongoose.model('Comment', commentSchema);

export default Comment;
