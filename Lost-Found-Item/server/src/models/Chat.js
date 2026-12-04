import mongoose from 'mongoose';

const chatSchema = new mongoose.Schema(
  {
    chatType: {
      type: String,
      enum: ['item', 'direct'],
      default: 'item',
      index: true,
    },
    directKey: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    itemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: function () {
        return this.chatType !== 'direct';
      },
      default: null,
      index: true,
    },
    itemTitle: {
      type: String,
      default: 'Direct Message',
      trim: true,
    },
    itemType: {
      type: String,
      enum: ['lost', 'found', 'direct'],
      default: 'direct',
    },
    reporterId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    reporterName: {
      type: String,
      trim: true,
      default: '',
    },
    claimerId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    claimerName: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'resolved'],
      default: 'active',
    },
    lastMessage: {
      type: String,
      default: '',
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    unreadBy: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

export const serializeChat = (doc, currentRollNumber = null) => {
  if (!doc) return null;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const unreadBy = Array.isArray(plain.unreadBy) ? plain.unreadBy : [];
  return {
    id: String(plain._id || plain.id),
    chatType: plain.chatType || 'item',
    itemId: plain.itemId ? String(plain.itemId) : null,
    itemTitle: plain.itemTitle || 'Direct Message',
    itemType: plain.itemType || 'direct',
    reporterId: plain.reporterId,
    reporterName: plain.reporterName || plain.reporterId,
    claimerId: plain.claimerId,
    claimerName: plain.claimerName || plain.claimerId,
    status: plain.status,
    lastMessage: plain.lastMessage,
    lastMessageAt: plain.lastMessageAt || plain.createdAt,
    unread: currentRollNumber ? unreadBy.includes(currentRollNumber) : unreadBy.length > 0,
    createdAt: plain.createdAt || null,
  };
};

const Chat = mongoose.models.Chat || mongoose.model('Chat', chatSchema);

export default Chat;
