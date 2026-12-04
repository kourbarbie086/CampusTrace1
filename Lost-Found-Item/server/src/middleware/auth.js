import User from '../models/User.js';
import { env } from '../config/env.js';
import { clearAuthCookie, verifyAuthToken } from '../utils/jwt.js';

export const createRequireAuth = (UserModel = User) => async (req, res, next) => {
  try {
    const authHeader = req.get('authorization') || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = req.cookies?.[env.cookieName] || bearerToken;
    if (!token || typeof token !== 'string') {
      return res.status(401).json({
        success: false,
        error: 'Authentication required.',
      });
    }

    let decoded;
    try {
      decoded = verifyAuthToken(token);
    } catch {
      clearAuthCookie(res);
      return res.status(401).json({
        success: false,
        error: 'Session expired or invalid. Please sign in again.',
      });
    }

    const user = await UserModel.findById(decoded.sub);
    if (!user) {
      clearAuthCookie(res);
      return res.status(401).json({
        success: false,
        error: 'Account not found. Please sign in again.',
      });
    }

    if (user.status === 'suspended') {
      clearAuthCookie(res);
      return res.status(403).json({
        success: false,
        error: 'Your account has been suspended by an administrator.',
      });
    }

    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      clearAuthCookie(res);
      return res.status(401).json({
        success: false,
        error: 'Session has been revoked. Please sign in again.',
      });
    }

    req.user = user;
    req.auth = decoded;
    return next();
  } catch (error) {
    return next(error);
  }
};

export const requireAuth = createRequireAuth(User);

export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required.',
    });
  }

  if (!allowedRoles.includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: insufficient permissions.',
    });
  }

  return next();
};

export const requirePasswordChanged = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required.',
    });
  }

  if (req.user.mustChangePassword) {
    return res.status(403).json({
      success: false,
      code: 'PASSWORD_CHANGE_REQUIRED',
      error: 'You must change your temporary password before accessing this resource.',
    });
  }

  return next();
};
