import User, { serializeSafeUser } from '../models/User.js';

const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const cleanStr = (val, maxLen = 100) => {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
};

export const createProfileController = (UserModel = User) => ({
  updateProfile: async (req, res, next) => {
    try {
      const body = req.body || {};

      if ('role' in body || 'status' in body || 'rollNumber' in body || 'password' in body || 'passwordHash' in body) {
        return res.status(400).json({
          success: false,
          error: 'Protected account fields cannot be modified through profile settings.',
        });
      }

      const user = await UserModel.findById(req.user._id);
      if (!user) {
        return res.status(404).json({
          success: false,
          error: 'Account not found.',
        });
      }

      const current = user.profile || {};

      if (user.role === 'admin' || user.role === 'hostel_admin') {
        const isSysAdmin = user.role === 'admin';
        user.profile = {
          ...current,
          name:
            body.name !== undefined
              ? cleanStr(body.name, 100)
              : current.name || (isSysAdmin ? 'System Admin' : 'Hostel Admin'),
          designation:
            body.designation !== undefined
              ? cleanStr(body.designation, 100)
              : current.designation || (isSysAdmin ? 'System Administrator' : 'Hostel Administrator'),
          department:
            body.department !== undefined
              ? cleanStr(body.department, 100)
              : current.department || (isSysAdmin ? 'Administration' : 'Hostel Administration'),
          phone: body.phone !== undefined ? cleanStr(body.phone, 20) : current.phone || '',
          year: current.year || 'Staff',
          setupComplete: true,
        };
      } else {
        const nextName = body.name !== undefined ? cleanStr(body.name, 100) : current.name || '';
        const nextDept = body.department !== undefined ? cleanStr(body.department, 100) : current.department || '';
        const nextYear = body.year !== undefined ? cleanStr(body.year, 50) : current.year || '';
        const nextHostel = body.hostel !== undefined ? cleanStr(body.hostel, 100) : current.hostel || '';
        const isDayScholar = nextHostel.includes('Day Scholar');
        const nextRoom = isDayScholar
          ? ''
          : body.roomNumber !== undefined
            ? cleanStr(body.roomNumber, 50)
            : current.roomNumber || '';
        const nextPhone = body.phone !== undefined ? cleanStr(body.phone, 20) : current.phone || '';

        if (nextPhone && !PHONE_REGEX.test(nextPhone)) {
          return res.status(400).json({
            success: false,
            error: 'Please enter a valid phone number.',
          });
        }

        if (!nextName || !nextDept || !nextYear) {
          return res.status(400).json({
            success: false,
            error: 'Name, department, and year are required.',
          });
        }

        user.profile = {
          ...current,
          name: nextName,
          department: nextDept,
          year: nextYear,
          hostel: nextHostel,
          roomNumber: nextRoom,
          phone: nextPhone,
          setupComplete: Boolean(
            current.setupComplete || body.setupComplete || (nextName && nextDept && nextYear && nextHostel)
          ),
        };
      }

      await user.save();

      return res.status(200).json({
        success: true,
        message: 'Profile updated successfully.',
        user: serializeSafeUser(user),
      });
    } catch (error) {
      return next(error);
    }
  },
});
