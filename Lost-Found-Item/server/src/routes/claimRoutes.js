import { Router } from 'express';
import User from '../models/User.js';
import Item from '../models/Item.js';
import Claim from '../models/Claim.js';
import Chat from '../models/Chat.js';
import Message from '../models/Message.js';
import AuditLog from '../models/AuditLog.js';
import { createRequireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { createClaimController } from '../controllers/claimController.js';

export const createClaimRoutes = ({
  userModel = User,
  itemModel = Item,
  claimModel = Claim,
  chatModel = Chat,
  messageModel = Message,
  auditLogModel = AuditLog,
} = {}) => {
  const router = Router();
  const requireAuth = createRequireAuth(userModel);
  const controller = createClaimController({
    itemModel,
    claimModel,
    chatModel,
    messageModel,
    auditLogModel,
  });

  router.use(requireAuth, requirePasswordChanged);

  router.get('/my', requireRole('student'), controller.listMyClaims);
  router.get('/', requireRole('admin'), controller.listAllClaims);
  router.patch('/:claimId/approve', requireRole('admin'), controller.approveClaim);
  router.patch('/:claimId/reject', requireRole('admin'), controller.rejectClaim);

  return router;
};

export default createClaimRoutes;
