import { Router } from 'express';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import Hostel from '../models/Hostel.js';
import Post from '../models/Post.js';
import Comment from '../models/Comment.js';
import Like from '../models/Like.js';
import Item from '../models/Item.js';
import Claim from '../models/Claim.js';
import Complaint from '../models/Complaint.js';
import { createRequireAuth, requireRole } from '../middleware/auth.js';
import { createAdminStudentController } from '../controllers/adminStudentController.js';

export const createAdminRoutes = ({
  userModel = User,
  auditLogModel = AuditLog,
  hostelModel = Hostel,
  postModel = Post,
  commentModel = Comment,
  likeModel = Like,
  itemModel = Item,
  claimModel = Claim,
  complaintModel = Complaint,
} = {}) => {
  const router = Router();
  const requireAuth = createRequireAuth(userModel);
  const controller = createAdminStudentController({
    userModel,
    auditLogModel,
    hostelModel,
    postModel,
    commentModel,
    likeModel,
    itemModel,
    claimModel,
    complaintModel,
  });

  router.use(requireAuth, requireRole('admin'));

  router.get('/overview', controller.getOverview);
  router.get('/activity', controller.listActivityLogs);
  router.get('/students', controller.listStudents);
  router.post('/students', controller.createStudent);
  router.get('/students/:id', controller.getStudentById);
  router.patch('/students/:id', controller.updateStudent);
  router.patch('/students/:id/role', controller.updateUserRole);
  router.patch('/students/:id/status', controller.updateStudentStatus);
  router.post('/students/:id/reset-password', controller.resetStudentPassword);
  router.delete('/students/:id', controller.deleteStudent);

  return router;
};

export default createAdminRoutes;
