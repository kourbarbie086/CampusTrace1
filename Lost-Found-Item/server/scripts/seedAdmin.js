import { fileURLToPath } from 'url';
import path from 'path';
import User from '../src/models/User.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { hashPassword, validatePasswordStrength } from '../src/utils/password.js';

export const seedAdmin = async ({
  userModel = User,
  rollNumber = env.initialAdminRoll,
  password = env.initialAdminPassword,
} = {}) => {
  const normalizedRoll = String(rollNumber || '').trim();
  if (!/^[a-zA-Z0-9_-]{3,32}$/.test(normalizedRoll)) {
    throw new Error('INITIAL_ADMIN_ROLL must be 3-32 characters (letters, numbers, hyphens, underscores).');
  }

  const existingByRoll = await userModel.findOne({ rollNumber: normalizedRoll });
  if (existingByRoll) {
    return {
      created: false,
      reason: 'already_exists_by_roll',
      rollNumber: existingByRoll.rollNumber,
    };
  }

  const existingAdmin = await userModel.findOne({ role: 'admin' });
  if (existingAdmin) {
    return {
      created: false,
      reason: 'admin_already_exists',
      rollNumber: existingAdmin.rollNumber,
    };
  }

  if (!password || password.includes('replace_with')) {
    throw new Error('INITIAL_ADMIN_PASSWORD must be configured in server/.env before seeding.');
  }

  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    throw new Error(`INITIAL_ADMIN_PASSWORD is too weak: ${strength.error}`);
  }

  const passwordHash = await hashPassword(password);
  const created = await userModel.create({
    rollNumber: normalizedRoll,
    passwordHash,
    role: 'admin',
    status: 'active',
    mustChangePassword: false,
    tokenVersion: 0,
    profile: {
      name: 'System Admin',
      department: 'Administration',
      year: 'Staff',
      designation: 'System Administrator',
      setupComplete: true,
    },
  });

  return {
    created: true,
    rollNumber: created.rollNumber,
  };
};

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  (async () => {
    try {
      await connectDB();
      const result = await seedAdmin();
      if (result.created) {
        console.log(`Initial admin account created for rollNumber "${result.rollNumber}".`);
      } else {
        console.log(`Admin provisioning skipped (${result.reason}): existing admin "${result.rollNumber}" preserved.`);
      }
      await disconnectDB();
      process.exit(0);
    } catch (error) {
      console.error('Admin seeding failed:', error.message);
      await disconnectDB();
      process.exit(1);
    }
  })();
}
