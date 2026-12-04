import mongoose from 'mongoose';

const likeSchema = new mongoose.Schema(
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
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    rollNumber: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

likeSchema.index({ targetType: 1, targetId: 1, rollNumber: 1 }, { unique: true });

const Like = mongoose.models.Like || mongoose.model('Like', likeSchema);

export default Like;
