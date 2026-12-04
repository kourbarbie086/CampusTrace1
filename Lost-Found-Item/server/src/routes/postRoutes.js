import { Router } from 'express';
import User from '../models/User.js';
import Post from '../models/Post.js';
import Like from '../models/Like.js';
import Comment from '../models/Comment.js';
import AuditLog from '../models/AuditLog.js';
import { createRequireAuth, requirePasswordChanged } from '../middleware/auth.js';
import { createPostController } from '../controllers/postController.js';

export const createPostRoutes = ({
  userModel = User,
  postModel = Post,
  likeModel = Like,
  commentModel = Comment,
  auditLogModel = AuditLog,
} = {}) => {
  const router = Router();
  const requireAuth = createRequireAuth(userModel);
  const controller = createPostController({
    postModel,
    likeModel,
    commentModel,
    auditLogModel,
  });

  router.use(requireAuth, requirePasswordChanged);

  router.get('/', controller.listPosts);
  router.post('/', controller.createPost);
  router.get('/:id', controller.getPost);
  router.patch('/:id', controller.updatePost);
  router.delete('/:id', controller.deletePost);
  router.post('/:id/like', controller.toggleLike);
  router.get('/:id/comments', controller.listComments);
  router.post('/:id/comments', controller.addComment);
  router.delete('/:id/comments/:commentId', controller.deleteComment);

  return router;
};

export default createPostRoutes;
