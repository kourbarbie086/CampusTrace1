import mongoose from 'mongoose';
import { isValidImageDataUrl } from '../utils/validation.js';

const postSchema = new mongoose.Schema(
  {
    module: {
      type: String,
      enum: ['campus', 'hostel'],
      required: [true, 'Module is required'],
      index: true,
    },
    postType: {
      type: String,
      enum: ['post', 'announcement'],
      default: 'post',
      index: true,
    },
    hostel: {
      type: String,
      trim: true,
      maxlength: [100, 'Hostel name must be at most 100 characters'],
      default: null,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Post title is required'],
      trim: true,
      minlength: [2, 'Title must be at least 2 characters'],
      maxlength: [140, 'Title must be at most 140 characters'],
    },
    content: {
      type: String,
      required: [true, 'Post content is required'],
      trim: true,
      minlength: [3, 'Content must be at least 3 characters'],
      maxlength: [3000, 'Content must be at most 3000 characters'],
    },
    image: {
      type: String,
      default: null,
      validate: {
        validator: isValidImageDataUrl,
        message: 'Image must be a valid JPEG, PNG, WEBP, or GIF data URL under 5MB.',
      },
    },
    pinned: {
      type: Boolean,
      default: false,
      index: true,
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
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
    authorYear: {
      type: String,
      trim: true,
      default: '',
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
  { timestamps: true }
);

export const serializePost = (doc, likedByMe = false) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  return {
    id: String(plain._id || plain.id),
    module: plain.module,
    postType: plain.postType || 'post',
    hostel: plain.hostel || null,
    title: plain.title,
    content: plain.content,
    image: plain.image || null,
    pinned: Boolean(plain.pinned),
    authorId: plain.authorId ? String(plain.authorId) : null,
    authorRollNumber: plain.authorRollNumber,
    authorName: plain.authorName || plain.authorRollNumber,
    authorRole: plain.authorRole || 'student',
    authorDepartment: plain.authorDepartment || '',
    authorYear: plain.authorYear || '',
    likesCount: Number(plain.likesCount || 0),
    commentsCount: Number(plain.commentsCount || 0),
    likedByMe: Boolean(likedByMe),
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
};

const Post = mongoose.models.Post || mongoose.model('Post', postSchema);

export default Post;
