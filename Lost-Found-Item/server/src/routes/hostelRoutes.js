import { Router } from 'express';
import User from '../models/User.js';
import Hostel from '../models/Hostel.js';
import Post from '../models/Post.js';
import Item from '../models/Item.js';
import AuditLog from '../models/AuditLog.js';
import { createRequireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { createHostelController } from '../controllers/hostelController.js';

export const createHostelRoutes = ({
  userModel = User,
  hostelModel = Hostel,
  postModel = Post,
  itemModel = Item,
  auditLogModel = AuditLog,
} = {}) => {
  const router = Router();
  const requireAuth = createRequireAuth(userModel);
  const controller = createHostelController({
    hostelModel,
    userModel,
    postModel,
    itemModel,
    auditLogModel,
  });

  router.use(requireAuth, requirePasswordChanged);

  router.get('/', controller.listHostels);
  router.post('/', requireRole('admin'), controller.createHostel);
  router.patch('/:id', requireRole('admin'), controller.updateHostel);

  return router;
};

export default createHostelRoutes;
