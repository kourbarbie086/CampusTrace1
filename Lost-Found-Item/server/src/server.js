import { createApp } from './app.js';
import { env, validateEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';

const startServer = async () => {
  try {
    validateEnv({ requireMongo: true, requireJwt: true });
    const conn = await connectDB();
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);

    const app = createApp();
    const server = app.listen(env.port, () => {
      console.log(`CampusTrace API listening on port ${env.port} (${env.nodeEnv})`);
    });

    server.on('error', async (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(
          `Port ${env.port} is already in use (on macOS, port 5000 is often used by AirPlay Receiver). Try setting PORT=5001 in server/.env.`
        );
      } else {
        console.error('Server error:', err.message);
      }
      await disconnectDB();
      process.exit(1);
    });

    const shutdown = async (signal) => {
      console.log(`${signal} received. Closing server...`);
      server.close(async () => {
        await disconnectDB();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('unhandledRejection', (reason) => {
      console.error('Unhandled promise rejection:', reason instanceof Error ? reason.message : reason);
    });
  } catch (error) {
    console.error('Failed to start CampusTrace server:', error.message);
    process.exit(1);
  }
};

startServer();
