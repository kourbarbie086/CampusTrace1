import { env } from '../config/env.js';

export const notFoundHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
};

export const errorHandler = (err, _req, res, _next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: `Request payload exceeds the maximum allowed size (${env.maxJsonSize}).`,
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: 'Invalid JSON request body.',
    });
  }

  if (err?.message?.startsWith('CORS blocked')) {
    return res.status(403).json({
      success: false,
      error: 'Origin not allowed by CORS policy.',
    });
  }

  if (err?.name === 'ValidationError') {
    const firstError = Object.values(err.errors || {})[0]?.message || 'Validation error.';
    return res.status(400).json({
      success: false,
      error: firstError,
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      success: false,
      error: 'Invalid identifier format.',
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      success: false,
      error: 'A record with this unique value already exists.',
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  const message =
    statusCode >= 500 && env.isProd
      ? 'Internal server error.'
      : err.message || 'Internal server error.';

  return res.status(statusCode).json({
    success: false,
    error: message,
  });
};
