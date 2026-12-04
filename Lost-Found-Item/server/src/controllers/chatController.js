import mongoose from 'mongoose';
import User from '../models/User.js';
import Item from '../models/Item.js';
import Chat, { serializeChat } from '../models/Chat.js';
import Message, { serializeMessage } from '../models/Message.js';
import Claim from '../models/Claim.js';
import { escapeRegex, sanitizeStr } from '../utils/validation.js';
import { emitRealtimeEvent } from '../utils/eventBus.js';

export const createChatController = ({
  userModel = User,
  itemModel = Item,
  chatModel = Chat,
  messageModel = Message,
  claimModel = Claim,
} = {}) => ({
  listDirectory: async (req, res, next) => {
    try {
      const search = sanitizeStr(req.query.search, 80);
      const filter = {
        status: 'active',
        role: { $in: ['student', 'hostel_admin'] },
        rollNumber: { $ne: req.user.rollNumber },
      };

      if (search) {
        const regex = new RegExp(escapeRegex(search), 'i');
        filter.$or = [
          { rollNumber: regex },
          { 'profile.name': regex },
          { 'profile.department': regex },
          { 'profile.hostel': regex },
        ];
      }

      const users = await userModel.find(filter).sort({ 'profile.name': 1, rollNumber: 1 }).limit(50);

      return res.status(200).json({
        success: true,
        users: users.map((u) => {
          const plain = typeof u.toObject === 'function' ? u.toObject() : u;
          return {
            id: String(plain._id || plain.id),
            rollNumber: plain.rollNumber,
            name: plain.profile?.name || plain.rollNumber,
            role: plain.role,
            department: plain.profile?.department || '',
            year: plain.profile?.year || '',
            hostel: plain.profile?.hostel || '',
          };
        }),
      });
    } catch (error) {
      return next(error);
    }
  },

  listChats: async (req, res, next) => {
    try {
      const isAdmin = req.user.role === 'admin';
      const filter = isAdmin
        ? { chatType: { $ne: 'direct' } }
        : {
            $or: [
              { reporterId: req.user.rollNumber },
              { claimerId: req.user.rollNumber },
            ],
          };

      const chats = await chatModel.find(filter).sort({ lastMessageAt: -1 });
      return res.status(200).json({
        success: true,
        chats: chats.map((c) => serializeChat(c, isAdmin ? null : req.user.rollNumber)),
      });
    } catch (error) {
      return next(error);
    }
  },

  startOrGetDirectChat: async (req, res, next) => {
    try {
      const recipientRoll = sanitizeStr(req.body?.recipientRollNumber, 32);
      const initialMessage = sanitizeStr(req.body?.initialMessage, 2000);

      if (!recipientRoll) {
        return res.status(400).json({
          success: false,
          error: 'Recipient roll number is required.',
        });
      }

      if (recipientRoll === req.user.rollNumber) {
        return res.status(400).json({
          success: false,
          error: 'You cannot start a direct conversation with yourself.',
        });
      }

      const recipient = await userModel.findOne({ rollNumber: recipientRoll });
      if (!recipient || recipient.status !== 'active') {
        return res.status(404).json({
          success: false,
          error: 'Authorized recipient account not found or is suspended.',
        });
      }

      const directKey = [req.user.rollNumber, recipient.rollNumber].sort().join('::');
      const existing = await chatModel.findOne({ directKey });
      if (existing) {
        return res.status(200).json({
          success: true,
          chat: serializeChat(existing, req.user.rollNumber),
        });
      }

      const now = new Date();
      const senderName = req.user.profile?.name || req.user.rollNumber;
      const recipientName = recipient.profile?.name || recipient.rollNumber;
      const previewText = initialMessage || `Started a conversation with ${recipientName}`;

      const created = await chatModel.create({
        chatType: 'direct',
        directKey,
        itemId: null,
        itemTitle: 'Direct Message',
        itemType: 'direct',
        reporterId: req.user.rollNumber,
        reporterName: senderName,
        claimerId: recipient.rollNumber,
        claimerName: recipientName,
        status: 'active',
        lastMessage: initialMessage || '',
        lastMessageAt: now,
        unreadBy: initialMessage ? [recipient.rollNumber] : [],
      });

      let firstMessage = null;
      if (initialMessage) {
        const msg = await messageModel.create({
          chatId: created._id,
          senderId: req.user.rollNumber,
          senderName,
          text: initialMessage,
          timestamp: now,
        });
        firstMessage = serializeMessage(msg);
      }

      const serializedChat = serializeChat(created, req.user.rollNumber);
      emitRealtimeEvent('chat:updated', {
        chatId: serializedChat.id,
        chatType: 'direct',
        participants: [req.user.rollNumber, recipient.rollNumber],
        chat: serializedChat,
      });

      return res.status(201).json({
        success: true,
        message: previewText,
        chat: serializedChat,
        firstMessage,
      });
    } catch (error) {
      return next(error);
    }
  },

  startOrGetChat: async (req, res, next) => {
    try {
      const { itemId, initialMessage } = req.body || {};
      if (!mongoose.isValidObjectId(itemId)) {
        return res.status(400).json({ success: false, error: 'Invalid item identifier.' });
      }

      const item = await itemModel.findById(itemId);
      if (!item) {
        return res.status(404).json({ success: false, error: 'Item not found.' });
      }

      if (item.reportedBy === req.user.rollNumber) {
        return res.status(400).json({
          success: false,
          error: 'You cannot start a claim chat on your own listing.',
        });
      }

      if (item.module === 'hostel' && req.user.profile?.hostel?.includes('Day Scholar')) {
        return res.status(403).json({
          success: false,
          error: 'Day Scholars are restricted from responding to hostel items.',
        });
      }

      const existing = await chatModel.findOne({
        itemId: item._id,
        claimerId: req.user.rollNumber,
      });

      if (existing) {
        return res.status(200).json({
          success: true,
          chat: serializeChat(existing, req.user.rollNumber),
        });
      }

      if (item.type === 'found' && claimModel) {
        const approved = await claimModel.findOne({
          itemId: item._id,
          claimantRollNumber: req.user.rollNumber,
          status: 'approved',
        });
        if (!approved) {
          return res.status(403).json({
            success: false,
            error: 'Submit a claim for this found item and wait for admin approval to chat.',
          });
        }
      }

      if (item.status === 'returned' || item.status === 'expired') {
        return res.status(409).json({
          success: false,
          error: 'This item is already closed.',
        });
      }

      const senderName = req.user.profile?.name || req.user.rollNumber;
      const text =
        sanitizeStr(initialMessage, 1000) ||
        (item.type === 'found'
          ? 'Hi! I believe this is my item.'
          : 'Hi! I think I found your item.');

      const created = await chatModel.create({
        chatType: 'item',
        itemId: item._id,
        itemTitle: item.title,
        itemType: item.type,
        reporterId: item.reportedBy,
        reporterName: item.reporterName || item.reportedBy,
        claimerId: req.user.rollNumber,
        claimerName: senderName,
        status: 'active',
        lastMessage: text,
        lastMessageAt: new Date(),
        unreadBy: [item.reportedBy],
      });

      await messageModel.create({
        chatId: created._id,
        senderId: req.user.rollNumber,
        senderName,
        text,
        timestamp: new Date(),
      });

      if (item.status === 'open') {
        item.status = 'claimed';
        item.claimedBy = req.user.rollNumber;
        await item.save();
      }

      const serialized = serializeChat(created, req.user.rollNumber);
      emitRealtimeEvent('chat:updated', {
        chatId: serialized.id,
        chatType: 'item',
        participants: [item.reportedBy, req.user.rollNumber],
        chat: serialized,
      });

      return res.status(201).json({
        success: true,
        chat: serialized,
      });
    } catch (error) {
      return next(error);
    }
  },

  getChatMessages: async (req, res, next) => {
    try {
      const { chatId } = req.params;
      if (!mongoose.isValidObjectId(chatId)) {
        return res.status(400).json({ success: false, error: 'Invalid chat identifier.' });
      }

      const chat = await chatModel.findById(chatId);
      if (!chat) {
        return res.status(404).json({ success: false, error: 'Chat conversation not found.' });
      }

      const isAdmin = req.user.role === 'admin';
      const isParticipant =
        chat.reporterId === req.user.rollNumber || chat.claimerId === req.user.rollNumber;

      // Private direct student-to-student conversations are strictly participant-only
      if (chat.chatType === 'direct' && !isParticipant) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: private direct conversations can only be accessed by participants.',
        });
      }

      if (!isAdmin && !isParticipant) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: you do not have access to this conversation.',
        });
      }

      if (isParticipant && Array.isArray(chat.unreadBy) && chat.unreadBy.includes(req.user.rollNumber)) {
        chat.unreadBy = chat.unreadBy.filter((r) => r !== req.user.rollNumber);
        await chat.save();
      }

      const messages = await messageModel.find({ chatId: chat._id }).sort({ timestamp: 1 });

      return res.status(200).json({
        success: true,
        chat: serializeChat(chat, isParticipant ? req.user.rollNumber : null),
        messages: messages.map(serializeMessage),
      });
    } catch (error) {
      return next(error);
    }
  },

  sendMessage: async (req, res, next) => {
    try {
      const { chatId } = req.params;
      if (!mongoose.isValidObjectId(chatId)) {
        return res.status(400).json({ success: false, error: 'Invalid chat identifier.' });
      }

      const text = sanitizeStr(req.body?.text, 2000);
      if (!text) {
        return res.status(400).json({ success: false, error: 'Message text cannot be empty.' });
      }

      const chat = await chatModel.findById(chatId);
      if (!chat) {
        return res.status(404).json({ success: false, error: 'Chat conversation not found.' });
      }

      const isParticipant =
        chat.reporterId === req.user.rollNumber || chat.claimerId === req.user.rollNumber;
      if (!isParticipant) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: you cannot message in this conversation.',
        });
      }

      if (chat.status === 'resolved') {
        return res.status(400).json({
          success: false,
          error: 'This conversation is already resolved and closed.',
        });
      }

      const now = new Date();
      const senderName = req.user.profile?.name || req.user.rollNumber;
      const msg = await messageModel.create({
        chatId: chat._id,
        senderId: req.user.rollNumber,
        senderName,
        text,
        timestamp: now,
      });

      const recipient =
        chat.reporterId === req.user.rollNumber ? chat.claimerId : chat.reporterId;
      chat.lastMessage = text;
      chat.lastMessageAt = now;
      chat.unreadBy = [recipient];
      await chat.save();

      const serializedMessage = serializeMessage(msg);
      const serializedChat = serializeChat(chat, req.user.rollNumber);

      emitRealtimeEvent('chat:message', {
        chatId: String(chat._id),
        chatType: chat.chatType || 'item',
        participants: [chat.reporterId, chat.claimerId],
        recipientRollNumber: recipient,
        message: serializedMessage,
      });

      return res.status(201).json({
        success: true,
        message: serializedMessage,
        chat: serializedChat,
      });
    } catch (error) {
      return next(error);
    }
  },

  resolveChat: async (req, res, next) => {
    try {
      const { chatId } = req.params;
      if (!mongoose.isValidObjectId(chatId)) {
        return res.status(400).json({ success: false, error: 'Invalid chat identifier.' });
      }

      const chat = await chatModel.findById(chatId);
      if (!chat) {
        return res.status(404).json({ success: false, error: 'Chat conversation not found.' });
      }

      if (chat.chatType === 'direct') {
        return res.status(400).json({
          success: false,
          error: 'Direct conversations cannot be resolved as item handovers.',
        });
      }

      const isParticipant =
        chat.reporterId === req.user.rollNumber || chat.claimerId === req.user.rollNumber;
      if (!isParticipant) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: only chat participants can mark the item as returned.',
        });
      }

      if (chat.status === 'resolved') {
        return res.status(200).json({
          success: true,
          chat: serializeChat(chat, req.user.rollNumber),
        });
      }

      const now = new Date();
      const systemText = '✅ Item has been marked as returned! This case is now closed.';
      const systemMsg = await messageModel.create({
        chatId: chat._id,
        senderId: 'system',
        senderName: 'System',
        text: systemText,
        timestamp: now,
      });

      chat.status = 'resolved';
      chat.lastMessage = systemText;
      chat.lastMessageAt = now;
      await chat.save();

      const item = await itemModel.findById(chat.itemId);
      if (item) {
        item.status = 'returned';
        await item.save();
      }

      const serializedSystem = serializeMessage(systemMsg);
      emitRealtimeEvent('chat:message', {
        chatId: String(chat._id),
        chatType: chat.chatType || 'item',
        participants: [chat.reporterId, chat.claimerId],
        message: serializedSystem,
        resolved: true,
      });

      return res.status(200).json({
        success: true,
        message: 'Item marked as returned.',
        chat: serializeChat(chat, req.user.rollNumber),
        systemMessage: serializedSystem,
      });
    } catch (error) {
      return next(error);
    }
  },
});
