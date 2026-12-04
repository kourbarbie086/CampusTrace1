import User, { serializeSafeUser } from '../models/User.js';
import { clearAuthCookie, setAuthCookie, signAuthToken } from '../utils/jwt.js';
import { hashPassword, validatePasswordStrength, verifyPassword } from '../utils/password.js';

const ROLL_REGEX = /^[a-zA-Z0-9_-]{3,32}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const cleanStr = (val, maxLen = 100) =>
  typeof val === 'string' ? val.trim().slice(0, maxLen) : '';

export const createAuthController = (UserModel = User) => ({
  register: async (req, res, next) => {
    try {
      const body = req.body || {};

      if ('role' in body && body.role !== 'student') {
        return res.status(403).json({
          success: false,
          error: 'Cannot self-assign privileged roles.',
        });
      }

      const rollNumber = typeof body.rollNumber === 'string' ? body.rollNumber.trim() : '';
      const password = body.password;
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const name = cleanStr(body.name, 100);
      const department = cleanStr(body.department, 100);
      const year = cleanStr(body.year, 50);
      const hostel = cleanStr(body.hostel, 100);
      const isDayScholar = hostel.includes('Day Scholar');
      const roomNumber = isDayScholar ? '' : cleanStr(body.roomNumber, 50);
      const phone = cleanStr(body.phone, 20);

      if (!rollNumber || !ROLL_REGEX.test(rollNumber)) {
        return res.status(400).json({
          success: false,
          error: 'Roll number must be 3-32 characters (letters, numbers, hyphens, underscores).',
        });
      }

      if (!name || name.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Full name is required (at least 2 characters).',
        });
      }

      if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid email address.',
        });
      }

      if (phone && !PHONE_REGEX.test(phone)) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid phone number.',
        });
      }

      const strength = validatePasswordStrength(password);
      if (!strength.valid) {
        return res.status(400).json({
          success: false,
          error: strength.error,
        });
      }

      const existingRoll = await UserModel.findOne({ rollNumber });
      if (existingRoll) {
        return res.status(409).json({
          success: false,
          error: `Roll number "${rollNumber}" is already registered.`,
        });
      }

      if (rawEmail) {
        const existingEmail = await UserModel.findOne({ email: rawEmail });
        if (existingEmail) {
          return res.status(409).json({
            success: false,
            error: `Email "${rawEmail}" is already registered.`,
          });
        }
      }

      const passwordHash = await hashPassword(password);
      const setupComplete = Boolean(name && department && year && hostel);

      const userPayload = {
        rollNumber,
        passwordHash,
        role: 'student',
        status: 'active',
        mustChangePassword: false,
        tokenVersion: 0,
        lastLoginAt: new Date(),
        profile: {
          name,
          department,
          year,
          hostel,
          roomNumber,
          phone,
          setupComplete,
        },
      };

      if (rawEmail) {
        userPayload.email = rawEmail;
      }

      const created = await UserModel.create(userPayload);
      const token = signAuthToken(created);
      setAuthCookie(res, token);

      return res.status(201).json({
        success: true,
        message: 'Account registered successfully.',
        user: serializeSafeUser(created),
      });
    } catch (error) {
      if (error?.code === 11000) {
        return res.status(409).json({
          success: false,
          error: 'An account with that roll number or email already exists.',
        });
      }
      return next(error);
    }
  },

  login: async (req, res, next) => {
    try {
      const { rollNumber, password } = req.body || {};

      if (typeof rollNumber !== 'string' || !rollNumber.trim() || typeof password !== 'string' || !password) {
        return res.status(400).json({
          success: false,
          error: 'Please enter both roll number and password.',
        });
      }

      const normalizedRoll = rollNumber.trim();
      if (!/^[a-zA-Z0-9_-]{3,32}$/.test(normalizedRoll)) {
        return res.status(401).json({
          success: false,
          error: 'Invalid roll number or password.',
        });
      }

      const user = await UserModel.findOne({ rollNumber: normalizedRoll }).select('+passwordHash');
      if (!user) {
        return res.status(401).json({
          success: false,
          error: 'Invalid roll number or password.',
        });
      }

      const passwordValid = await verifyPassword(password, user.passwordHash);
      if (!passwordValid) {
        return res.status(401).json({
          success: false,
          error: 'Invalid roll number or password.',
        });
      }

      if (user.status === 'suspended') {
        clearAuthCookie(res);
        return res.status(403).json({
          success: false,
          error: 'Your account has been suspended by an administrator.',
        });
      }

      user.lastLoginAt = new Date();
      await user.save();

      const token = signAuthToken(user);
      setAuthCookie(res, token);

      return res.status(200).json({
        success: true,
        user: serializeSafeUser(user),
      });
    } catch (error) {
      return next(error);
    }
  },

  logout: async (_req, res) => {
    clearAuthCookie(res);
    return res.status(200).json({
      success: true,
      message: 'Logged out successfully.',
    });
  },

  me: async (req, res) => {
    return res.status(200).json({
      success: true,
      user: serializeSafeUser(req.user),
    });
  },

  changePassword: async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body || {};

      if (typeof currentPassword !== 'string' || !currentPassword || typeof newPassword !== 'string' || !newPassword) {
        return res.status(400).json({
          success: false,
          error: 'Both current password and new password are required.',
        });
      }

      const strength = validatePasswordStrength(newPassword);
      if (!strength.valid) {
        return res.status(400).json({
          success: false,
          error: strength.error,
        });
      }

      if (currentPassword === newPassword) {
        return res.status(400).json({
          success: false,
          error: 'New password must be different from your current password.',
        });
      }

      const user = await UserModel.findById(req.user._id).select('+passwordHash');
      if (!user) {
        clearAuthCookie(res);
        return res.status(401).json({
          success: false,
          error: 'Account not found.',
        });
      }

      const matchesCurrent = await verifyPassword(currentPassword, user.passwordHash);
      if (!matchesCurrent) {
        return res.status(401).json({
          success: false,
          error: 'Current password is incorrect.',
        });
      }

      user.passwordHash = await hashPassword(newPassword);
      user.mustChangePassword = false;
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;
      user.passwordChangedAt = new Date();
      await user.save();

      const newToken = signAuthToken(user);
      setAuthCookie(res, newToken);

      return res.status(200).json({
        success: true,
        message: 'Password updated successfully.',
        user: serializeSafeUser(user),
      });
    } catch (error) {
      return next(error);
    }
  },
});
