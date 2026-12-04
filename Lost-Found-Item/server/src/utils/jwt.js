import jwt from 'jsonwebtoken';
import { env, validateEnv } from '../config/env.js';

const parseDurationMs = (expiresIn) => {
  if (typeof expiresIn === 'number' && Number.isFinite(expiresIn)) {
    return expiresIn * 1000;
  }
  const match = String(expiresIn || '7d').trim().match(/^(\d+)([smhd])$/i);
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
};

export const signAuthToken = (user) => {
  validateEnv({ requireMongo: false, requireJwt: true });

  return jwt.sign(
    {
      sub: String(user._id || user.id),
      rollNumber: user.rollNumber,
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
};

export const verifyAuthToken = (token) => {
  validateEnv({ requireMongo: false, requireJwt: true });
  return jwt.verify(token, env.jwtSecret);
};

export const getAuthCookieOptions = () => {
  const sameSite = env.cookieSameSite || 'lax';
  const secure = sameSite === 'none' ? true : Boolean(env.cookieSecure);
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
    maxAge: parseDurationMs(env.jwtExpiresIn),
  };
};

export const setAuthCookie = (res, token) => {
  res.cookie(env.cookieName, token, getAuthCookieOptions());
};

export const clearAuthCookie = (res) => {
  const { maxAge: _maxAge, ...clearOptions } = getAuthCookieOptions();
  res.clearCookie(env.cookieName, clearOptions);
};
