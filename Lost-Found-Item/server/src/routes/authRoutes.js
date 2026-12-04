import { Router } from 'express';
import User from '../models/User.js';
import { createAuthController } from '../controllers/authController.js';
import { createRequireAuth } from '../middleware/auth.js';
import { loginLimiter } from '../middleware/security.js';

export const createAuthRoutes = ({ userModel = User, useRateLimiter = true } = {}) => {
  const router = Router();
  const controller = createAuthController(userModel);
  const requireAuth = createRequireAuth(userModel);

  if (useRateLimiter) {
    router.post('/login', loginLimiter, controller.login);
    router.post('/register', loginLimiter, controller.register);
    router.post('/signup', loginLimiter, controller.register);
  } else {
    router.post('/login', controller.login);
    router.post('/register', controller.register);
    router.post('/signup', controller.register);
  }

  router.post('/logout', controller.logout);
  router.get('/me', requireAuth, controller.me);
  router.post('/change-password', requireAuth, controller.changePassword);

  return router;
};

export default createAuthRoutes;
