import mongoose from 'mongoose';
import { env, validateEnv } from './env.js';

const READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersAttached = false;

export const getDatabaseStatus = () => {
  const state = READY_STATES[mongoose.connection.readyState] || 'unknown';
  const base = {
    state,
    connected: mongoose.connection.readyState === 1,
  };
  if (!env.isProd) {
    base.host = mongoose.connection.host || null;
    base.name = mongoose.connection.name || null;
  }
  return base;
};

export const connectDB = async () => {
  validateEnv({ requireMongo: true, requireJwt: false });

  mongoose.set('strictQuery', true);

  if (!listenersAttached) {
    mongoose.connection.on('error', (err) => {
      console.error('MongoDB connection error:', err.message);
    });
    mongoose.connection.on('disconnected', () => {
      console.warn('MongoDB disconnected.');
    });
    listenersAttached = true;
  }

  const connection = await mongoose.connect(env.mongoUri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 10,
  });

  return connection;
};

export const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};
