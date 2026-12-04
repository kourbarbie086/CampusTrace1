import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const normalizeOrigin = (raw) => {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed;
  }
};

const parseOrigins = (raw) => {
  const source = raw || 'http://localhost:5173';
  const items = source
    .split(/[\s,]+/)
    .map(normalizeOrigin)
    .filter(Boolean);
  return [...new Set(items)];
};

const DEV_LOCAL_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

const parseSameSite = (raw) => {
  const val = String(raw || 'lax').trim().toLowerCase();
  return ['lax', 'strict', 'none'].includes(val) ? val : 'lax';
};

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';
const cookieSameSite = parseSameSite(process.env.COOKIE_SAME_SITE);
const cookieSecure =
  process.env.COOKIE_SECURE !== undefined
    ? process.env.COOKIE_SECURE === 'true'
    : isProd || cookieSameSite === 'none';

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  isProd,
  mongoUri: process.env.MONGO_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cookieName: process.env.COOKIE_NAME || 'campustrace_token',
  cookieSameSite,
  cookieSecure,
  clientOrigins: parseOrigins(
    process.env.CLIENT_ORIGIN || process.env.FRONTEND_URL || process.env.CORS_ORIGIN
  ),
  maxJsonSize: process.env.MAX_JSON_SIZE || '8mb',
  enableLegacyMigration:
    process.env.ENABLE_LEGACY_MIGRATION !== undefined
      ? process.env.ENABLE_LEGACY_MIGRATION === 'true'
      : !isProd,
  serveFrontend: process.env.SERVE_FRONTEND === 'true',
  initialAdminRoll: process.env.INITIAL_ADMIN_ROLL || 'admin',
  initialAdminPassword: process.env.INITIAL_ADMIN_PASSWORD || '',
};

export const isOriginAllowed = (origin, req = null) => {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  const allowedSet = new Set(env.clientOrigins.map(normalizeOrigin).filter(Boolean));
  if (allowedSet.has(normalized)) {
    return true;
  }

  if (!env.isProd && DEV_LOCAL_ORIGINS.has(normalized)) {
    return true;
  }

  // Allow exact same-host requests (e.g., SERVE_FRONTEND=true or reverse proxy)
  const reqHost = req?.get?.('host');
  if (reqHost) {
    try {
      const originUrl = new URL(normalized);
      if (originUrl.host === reqHost && (!env.isProd || originUrl.protocol === 'https:')) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
};

export const validateEnv = ({ requireMongo = true, requireJwt = false } = {}) => {
  const missing = [];

  if (requireMongo && (!env.mongoUri || env.mongoUri.includes('<username>') || env.mongoUri.includes('<password>'))) {
    missing.push('MONGO_URI (must be set to a valid MongoDB Atlas connection string)');
  }

  if (requireJwt && (!env.jwtSecret || env.jwtSecret.length < 32 || env.jwtSecret.includes('replace_with'))) {
    missing.push('JWT_SECRET (must be at least 32 characters)');
  }

  if (env.isProd && env.clientOrigins.some((o) => o.includes('localhost'))) {
    missing.push('CLIENT_ORIGIN (production origin must not point to localhost)');
  }

  if (missing.length > 0) {
    throw new Error(`Invalid environment configuration:\n - ${missing.join('\n - ')}`);
  }
};
