import { authApi } from './api';

export const validatePasswordPolicy = (password) => {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 72) {
    return 'Password must not exceed 72 characters.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
};

export const authenticate = async (rollNumber, password) => {
  try {
    const res = await authApi.login(rollNumber, password);
    return { success: true, user: res.user };
  } catch (err) {
    return { success: false, error: err.message || 'Authentication failed.' };
  }
};

export const logout = async () => {
  try {
    await authApi.logout();
  } catch {
    // Session state is cleared client-side even if cookie already expired
  }
};

export const getCurrentUser = async () => {
  try {
    const res = await authApi.me();
    return res.user || null;
  } catch {
    return null;
  }
};
