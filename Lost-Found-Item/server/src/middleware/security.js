import rateLimit from 'express-rate-limit';
import { isOriginAllowed, normalizeOrigin } from '../config/env.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const extractOriginFromReferer = (referer) => {
  if (!referer) return null;
  return normalizeOrigin(referer) || null;
};

/**
 * Strict Origin/Referer validation for state-changing requests to mitigate CSRF
 * when using HTTP-only cookie authentication.
 */
export const verifyOrigin = (req, res, next) => {
  if (!MUTATING_METHODS.has(req.method)) {
    return next();
  }

  const origin = req.get('origin');
  const refererOrigin = extractOriginFromReferer(req.get('referer'));
  const requestOrigin = origin || refererOrigin;

  if (!requestOrigin || !isOriginAllowed(requestOrigin, req)) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: invalid or missing request origin.',
    });
  }

  return next();
};

const stripUnsafeKeys = (value) => {
  if (Array.isArray(value)) {
    return value.map(stripUnsafeKeys);
  }
  if (value && typeof value === 'object') {
    const cleaned = {};
    for (const [key, val] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      cleaned[key] = stripUnsafeKeys(val);
    }
    return cleaned;
  }
  return value;
};

/**
 * Prevents NoSQL operator injection ($gt, $ne, dotted paths) in incoming payloads.
 */
export const sanitizeRequest = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = stripUnsafeKeys(req.body);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = stripUnsafeKeys(req.params);
  }
  if (req.query && typeof req.query === 'object') {
    const cleanedQuery = stripUnsafeKeys(req.query);
    for (const key of Object.keys(req.query)) {
      if (!(key in cleanedQuery)) {
        delete req.query[key];
      } else {
        req.query[key] = cleanedQuery[key];
      }
    }
  }
  next();
};

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests. Please try again later.',
  },
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many login attempts. Please wait 15 minutes and try again.',
  },
});
