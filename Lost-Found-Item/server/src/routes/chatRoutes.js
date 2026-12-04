import { Router } from 'express';
import User from '../models/User.js';
import Item from '../models/Item.js';
import Chat from '../models/Chat.js';
import Message from '../models/Message.js';
import Claim from '../models/Claim.js';
import { createRequireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { createChatController } from '../controllers/chatController.js';

export const createChatRoutes = ({
  userModel = User,
  itemModel = Item,
  chatModel = Chat,
  messageModel = Message,
  claimModel = Claim,
} = {}) => {
  const router = Router();
  const requireAuth = createRequireAuth(userModel);
  const controller = createChatController({
    userModel,
    itemModel,
    chatModel,
    messageModel,
    claimModel,
  });

  router.use(requireAuth, requirePasswordChanged);

  router.get('/directory', controller.listDirectory);
  router.get('/', controller.listChats);
  router.post('/direct', requireRole('student', 'hostel_admin'), controller.startOrGetDirectChat);
  router.post('/', requireRole('student', 'hostel_admin'), controller.startOrGetChat);
  router.get('/:chatId/messages', controller.getChatMessages);
  router.post('/:chatId/messages', requireRole('student', 'hostel_admin'), controller.sendMessage);
  router.patch('/:chatId/resolve', requireRole('student', 'hostel_admin'), controller.resolveChat);

  return router;
};

export default createChatRoutes;
