import { Router } from 'express';
import User from '../models/User.js';
import Item from '../models/Item.js';
import Claim from '../models/Claim.js';
import Chat from '../models/Chat.js';
import Message from '../models/Message.js';
import Like from '../models/Like.js';
import Comment from '../models/Comment.js';
import AuditLog from '../models/AuditLog.js';
import { createRequireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { createItemController } from '../controllers/itemController.js';
import { createClaimController } from '../controllers/claimController.js';

export const createItemRoutes = ({
  userModel = User,
  itemModel = Item,
  claimModel = Claim,
  chatModel = Chat,
  messageModel = Message,
  likeModel = Like,
  commentModel = Comment,
  auditLogModel = AuditLog,
} = {}) => {
  const router = Router();
  const requireAuth = createRequireAuth(userModel);
  const itemCtrl = createItemController({
    itemModel,
    claimModel,
    chatModel,
    messageModel,
    likeModel,
    commentModel,
    auditLogModel,
  });
  const claimCtrl = createClaimController({
    itemModel,
    claimModel,
    chatModel,
    messageModel,
    auditLogModel,
  });

  router.use(requireAuth, requirePasswordChanged);

  router.get('/', itemCtrl.listItems);
  router.post('/migrate', itemCtrl.migrateLegacyItems);
  router.post('/', requireRole('student', 'hostel_admin'), itemCtrl.createItem);
  router.get('/:id', itemCtrl.getItem);
  router.patch('/:id', itemCtrl.updateItem);
  router.delete('/:id', itemCtrl.deleteItem);

  router.post('/:id/like', itemCtrl.toggleLike);
  router.get('/:id/comments', itemCtrl.listComments);
  router.post('/:id/comments', itemCtrl.addComment);
  router.delete('/:id/comments/:commentId', itemCtrl.deleteComment);

  router.post('/:id/claims', requireRole('student', 'hostel_admin'), claimCtrl.submitClaim);

  return router;
};

export default createItemRoutes;
