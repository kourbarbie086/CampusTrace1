import { Router } from 'express';
import User from '../models/User.js';
import Complaint from '../models/Complaint.js';
import AuditLog from '../models/AuditLog.js';
import { createRequireAuth, requirePasswordChanged, requireRole } from '../middleware/auth.js';
import { createComplaintController } from '../controllers/complaintController.js';

export const createComplaintRoutes = ({
  userModel = User,
  complaintModel = Complaint,
  auditLogModel = AuditLog,
} = {}) => {
  const router = Router();
  const requireAuth = createRequireAuth(userModel);
  const controller = createComplaintController({ complaintModel, auditLogModel });

  router.use(requireAuth, requirePasswordChanged);

  router.post('/', controller.submitComplaint);
  router.get('/my', controller.listMyComplaints);
  router.get('/', requireRole('admin', 'hostel_admin'), controller.listAllComplaints);
  router.patch('/:id', requireRole('admin', 'hostel_admin'), controller.updateComplaint);

  return router;
};

export default createComplaintRoutes;
