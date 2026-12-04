import { Router } from 'express';
import User from '../models/User.js';
import { createRequireAuth, requirePasswordChanged } from '../middleware/auth.js';
import { createProfileController } from '../controllers/profileController.js';

export const createProfileRoutes = ({ userModel = User } = {}) => {
  const router = Router();
  const requireAuth = createRequireAuth(userModel);
  const controller = createProfileController(userModel);

  router.patch('/', requireAuth, requirePasswordChanged, controller.updateProfile);

  return router;
};

export default createProfileRoutes;
