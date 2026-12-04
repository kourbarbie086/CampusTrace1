import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { env, isOriginAllowed } from './config/env.js';
import { getDatabaseStatus } from './config/db.js';
import { apiLimiter, loginLimiter, sanitizeRequest, verifyOrigin } from './middleware/security.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createRequireAuth, requirePasswordChanged } from './middleware/auth.js';
import { createSseHandler } from './utils/eventBus.js';
import { createAuthController } from './controllers/authController.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createAdminRoutes } from './routes/adminRoutes.js';
import { createProfileRoutes } from './routes/profileRoutes.js';
import { createItemRoutes } from './routes/itemRoutes.js';
import { createClaimRoutes } from './routes/claimRoutes.js';
import { createChatRoutes } from './routes/chatRoutes.js';
import { createPostRoutes } from './routes/postRoutes.js';
import { createHostelRoutes } from './routes/hostelRoutes.js';
import { createComplaintRoutes } from './routes/complaintRoutes.js';
import User from './models/User.js';
import AuditLog from './models/AuditLog.js';
import Item from './models/Item.js';
import Claim from './models/Claim.js';
import Chat from './models/Chat.js';
import Message from './models/Message.js';
import Post from './models/Post.js';
import Like from './models/Like.js';
import Comment from './models/Comment.js';
import Hostel from './models/Hostel.js';
import Complaint from './models/Complaint.js';

export const createApp = ({
  userModel = User,
  auditLogModel = AuditLog,
  itemModel = Item,
  claimModel = Claim,
  chatModel = Chat,
  messageModel = Message,
  postModel = Post,
  likeModel = Like,
  commentModel = Comment,
  hostelModel = Hostel,
  complaintModel = Complaint,
  useRateLimiter = true,
} = {}) => {
  const app = express();
  const requireAuth = createRequireAuth(userModel);

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const corsOptionsDelegate = (req, callback) => {
    const origin = req.get('origin');
    if (!origin || isOriginAllowed(origin, req)) {
      return callback(null, {
        origin: Boolean(origin),
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
        optionsSuccessStatus: 204,
      });
    }
    return callback(new Error(`CORS blocked for origin: ${origin}`));
  };

  app.options('*', cors(corsOptionsDelegate));
  app.use(cors(corsOptionsDelegate));

  app.use(cookieParser());
  app.use(express.json({ limit: env.maxJsonSize }));
  app.use(express.urlencoded({ extended: true, limit: env.maxJsonSize }));
  app.use(sanitizeRequest);

  if (useRateLimiter) {
    app.use('/api', apiLimiter, verifyOrigin);
  } else {
    app.use('/api', verifyOrigin);
  }

  app.get('/api/health', (_req, res) => {
    const database = getDatabaseStatus();
    const payload = {
      success: true,
      status: 'ok',
      service: 'campustrace-api',
      database,
      timestamp: new Date().toISOString(),
    };
    if (!env.isProd) {
      payload.environment = env.nodeEnv;
    }
    res.status(200).json(payload);
  });

  const authCtrl = createAuthController(userModel);
  if (useRateLimiter) {
    app.post('/api/register', loginLimiter, authCtrl.register);
    app.post('/api/signup', loginLimiter, authCtrl.register);
  } else {
    app.post('/api/register', authCtrl.register);
    app.post('/api/signup', authCtrl.register);
  }

  app.get('/api/events', requireAuth, requirePasswordChanged, createSseHandler());

  app.use('/api/auth', createAuthRoutes({ userModel, useRateLimiter }));
  app.use('/api/profile', createProfileRoutes({ userModel }));
  app.use(
    '/api/admin',
    createAdminRoutes({
      userModel,
      auditLogModel,
      hostelModel,
      postModel,
      commentModel,
      likeModel,
      itemModel,
      claimModel,
      complaintModel,
    })
  );
  app.use(
    '/api/items',
    createItemRoutes({
      userModel,
      itemModel,
      claimModel,
      chatModel,
      messageModel,
      likeModel,
      commentModel,
      auditLogModel,
    })
  );
  app.use(
    '/api/claims',
    createClaimRoutes({ userModel, itemModel, claimModel, chatModel, messageModel, auditLogModel })
  );
  app.use(
    '/api/chats',
    createChatRoutes({ userModel, itemModel, chatModel, messageModel, claimModel })
  );
  app.use(
    '/api/posts',
    createPostRoutes({ userModel, postModel, likeModel, commentModel, auditLogModel })
  );
  app.use(
    '/api/hostels',
    createHostelRoutes({ userModel, hostelModel, postModel, itemModel, auditLogModel })
  );
  app.use(
    '/api/complaints',
    createComplaintRoutes({ userModel, complaintModel, auditLogModel })
  );

  if (env.serveFrontend) {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const distDir = path.resolve(__dirname, '../../../dist');
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) {
          return next();
        }
        return res.sendFile(indexHtml);
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

export default createApp;
