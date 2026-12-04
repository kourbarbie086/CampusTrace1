import mongoose from 'mongoose';
import Post, { serializePost } from '../models/Post.js';
import Like from '../models/Like.js';
import Comment, { serializeComment } from '../models/Comment.js';
import AuditLog from '../models/AuditLog.js';
import { escapeRegex, isValidImageDataUrl, sanitizeStr } from '../utils/validation.js';
import { canAccessHostelFeed, canModerateHostel, getManagedHostels, getUserHostel, isDayScholarUser } from '../utils/permissions.js';
import { emitRealtimeEvent } from '../utils/eventBus.js';

const VALID_MODULES = ['campus', 'hostel'];
const VALID_POST_TYPES = ['post', 'announcement'];

const recordAudit = async (AuditLogModel, payload) => {
  if (!AuditLogModel) return;
  try {
    await AuditLogModel.create(payload);
  } catch {
    // Non-blocking audit log
  }
};

const ensurePostAccess = (user, post) => {
  if (post.module !== 'hostel') {
    return { allowed: true };
  }
  return canAccessHostelFeed(user, post.hostel || '');
};

export const createPostController = ({
  postModel = Post,
  likeModel = Like,
  commentModel = Comment,
  auditLogModel = AuditLog,
} = {}) => ({
  listPosts: async (req, res, next) => {
    try {
      const moduleParam = sanitizeStr(req.query.module, 20);
      const postTypeParam = sanitizeStr(req.query.postType, 20);
      const hostelParam = sanitizeStr(req.query.hostel, 100);
      const searchParam = sanitizeStr(req.query.search, 120);

      const filter = {};

      if (moduleParam) {
        if (!VALID_MODULES.includes(moduleParam)) {
          return res.status(400).json({ success: false, error: 'Invalid module filter.' });
        }
        filter.module = moduleParam;
      }

      if (postTypeParam) {
        if (!VALID_POST_TYPES.includes(postTypeParam)) {
          return res.status(400).json({ success: false, error: 'Invalid postType filter.' });
        }
        filter.postType = postTypeParam;
      }

      if (moduleParam === 'hostel') {
        const access = canAccessHostelFeed(req.user, hostelParam);
        if (!access.allowed) {
          return res.status(403).json({
            success: false,
            code: 'HOSTEL_ACCESS_RESTRICTED',
            error: access.error,
          });
        }
        if (access.hostels && access.hostels.length > 0) {
          filter.hostel = access.hostels.length === 1 ? access.hostels[0] : { $in: access.hostels };
        }
      } else if (!moduleParam && req.user.role !== 'admin') {
        const access = canAccessHostelFeed(req.user, '');
        if (!access.allowed) {
          filter.module = 'campus';
        } else if (access.hostels && access.hostels.length > 0) {
          filter.$or = [
            { module: 'campus' },
            { module: 'hostel', hostel: { $in: access.hostels } },
          ];
        }
      } else if (hostelParam) {
        filter.hostel = hostelParam;
      }

      if (searchParam) {
        const regex = new RegExp(escapeRegex(searchParam), 'i');
        const searchCond = [
          { title: regex },
          { content: regex },
          { authorName: regex },
          { authorDepartment: regex },
        ];
        if (filter.$or) {
          filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
          delete filter.$or;
        } else {
          filter.$or = searchCond;
        }
      }

      const rawPage = Number.parseInt(req.query.page, 10);
      const rawLimit = Number.parseInt(req.query.limit, 10);
      const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 20;
      const skip = (page - 1) * limit;

      const [posts, total] = await Promise.all([
        postModel.find(filter).sort({ pinned: -1, createdAt: -1 }).skip(skip).limit(limit),
        postModel.countDocuments(filter),
      ]);

      const postIds = posts.map((p) => p._id || p.id);
      let likedSet = new Set();
      if (likeModel && postIds.length > 0) {
        const myLikes = await likeModel.find({
          targetType: 'post',
          targetId: { $in: postIds },
          rollNumber: req.user.rollNumber,
        });
        likedSet = new Set(myLikes.map((l) => String(l.targetId)));
      }

      const totalPages = Math.max(1, Math.ceil(total / limit));

      return res.status(200).json({
        success: true,
        posts: posts.map((p) => serializePost(p, likedSet.has(String(p._id || p.id)))),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
      });
    } catch (error) {
      return next(error);
    }
  },

  getPost: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid post identifier.' });
      }

      const post = await postModel.findById(id);
      if (!post) {
        return res.status(404).json({ success: false, error: 'Post not found.' });
      }

      const access = ensurePostAccess(req.user, post);
      if (!access.allowed) {
        return res.status(403).json({ success: false, error: access.error });
      }

      const [likedDoc, comments] = await Promise.all([
        likeModel
          ? likeModel.findOne({
              targetType: 'post',
              targetId: post._id,
              rollNumber: req.user.rollNumber,
            })
          : null,
        commentModel
          ? commentModel.find({ targetType: 'post', targetId: post._id }).sort({ createdAt: 1 })
          : [],
      ]);

      return res.status(200).json({
        success: true,
        post: serializePost(post, Boolean(likedDoc)),
        comments: comments.map(serializeComment),
      });
    } catch (error) {
      return next(error);
    }
  },

  createPost: async (req, res, next) => {
    try {
      const body = req.body || {};
      const moduleName = sanitizeStr(body.module, 20) || 'campus';
      const postType = sanitizeStr(body.postType, 20) || 'post';
      const title = sanitizeStr(body.title, 140);
      const content = sanitizeStr(body.content, 3000);
      const requestedHostel = sanitizeStr(body.hostel, 100);
      const image = body.image === undefined || body.image === '' ? null : body.image;
      const requestedPinned = Boolean(body.pinned);

      if (!VALID_MODULES.includes(moduleName)) {
        return res.status(400).json({ success: false, error: 'Module must be "campus" or "hostel".' });
      }
      if (!VALID_POST_TYPES.includes(postType)) {
        return res.status(400).json({ success: false, error: 'Post type must be "post" or "announcement".' });
      }
      if (!title || title.length < 2) {
        return res.status(400).json({ success: false, error: 'Title must be at least 2 characters.' });
      }
      if (!content || content.length < 3) {
        return res.status(400).json({ success: false, error: 'Content must be at least 3 characters.' });
      }
      if (!isValidImageDataUrl(image)) {
        return res.status(400).json({
          success: false,
          error: 'Image must be a valid JPEG, PNG, WEBP, or GIF data URL under 5MB.',
        });
      }

      // Role permissions for announcements & pinning
      if (postType === 'announcement' || requestedPinned) {
        if (req.user.role === 'student') {
          return res.status(403).json({
            success: false,
            error: 'Only administrators or hostel administrators can publish announcements or pin posts.',
          });
        }
        if (req.user.role === 'hostel_admin' && moduleName === 'campus') {
          return res.status(403).json({
            success: false,
            error: 'Hostel administrators can only publish announcements in their assigned hostel feed.',
          });
        }
      }

      let resolvedHostel = null;
      if (moduleName === 'hostel') {
        if (req.user.role === 'student') {
          if (isDayScholarUser(req.user)) {
            return res.status(403).json({
              success: false,
              error: 'Day Scholars cannot post in the Hostel Feed.',
            });
          }
          const studentHostel = getUserHostel(req.user);
          if (requestedHostel && requestedHostel !== studentHostel) {
            return res.status(403).json({
              success: false,
              error: 'Forbidden: you can only post in your assigned hostel.',
            });
          }
          resolvedHostel = studentHostel;
        } else if (req.user.role === 'hostel_admin') {
          const managed = getManagedHostels(req.user);
          if (managed.length === 0) {
            return res.status(403).json({
              success: false,
              error: 'No hostel is assigned to your account.',
            });
          }
          resolvedHostel = requestedHostel || managed[0];
          if (!managed.includes(resolvedHostel)) {
            return res.status(403).json({
              success: false,
              error: 'Forbidden: you can only post in hostels assigned to you.',
            });
          }
        } else {
          if (!requestedHostel) {
            return res.status(400).json({ success: false, error: 'Please select a hostel.' });
          }
          resolvedHostel = requestedHostel;
        }
      }

      const created = await postModel.create({
        module: moduleName,
        postType,
        hostel: resolvedHostel,
        title,
        content,
        image,
        pinned: req.user.role !== 'student' ? requestedPinned : false,
        authorId: req.user._id,
        authorRollNumber: req.user.rollNumber,
        authorName: req.user.profile?.name || req.user.rollNumber,
        authorRole: req.user.role,
        authorDepartment: req.user.profile?.department || '',
        authorYear: req.user.profile?.year || '',
        likesCount: 0,
        commentsCount: 0,
      });

      const serialized = serializePost(created, false);
      emitRealtimeEvent('post:created', serialized);

      if (req.user.role !== 'student') {
        await recordAudit(auditLogModel, {
          action: 'CREATE_POST',
          actorId: req.user._id,
          actorRollNumber: req.user.rollNumber,
          targetId: serialized.id,
          targetRollNumber: req.user.rollNumber,
          details: { module: moduleName, postType, hostel: resolvedHostel, title },
        });
      }

      return res.status(201).json({
        success: true,
        message: postType === 'announcement' ? 'Announcement published.' : 'Post published.',
        post: serialized,
      });
    } catch (error) {
      return next(error);
    }
  },

  updatePost: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid post identifier.' });
      }

      const post = await postModel.findById(id);
      if (!post) {
        return res.status(404).json({ success: false, error: 'Post not found.' });
      }

      const isOwner = post.authorRollNumber === req.user.rollNumber;
      const isModerator =
        req.user.role === 'admin' ||
        (post.module === 'hostel' && canModerateHostel(req.user, post.hostel));

      if (!isOwner && !isModerator) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: you can only edit your own posts.',
        });
      }

      const body = req.body || {};

      if (body.title !== undefined) {
        const title = sanitizeStr(body.title, 140);
        if (title.length < 2) {
          return res.status(400).json({ success: false, error: 'Title must be at least 2 characters.' });
        }
        post.title = title;
      }

      if (body.content !== undefined) {
        const content = sanitizeStr(body.content, 3000);
        if (content.length < 3) {
          return res.status(400).json({ success: false, error: 'Content must be at least 3 characters.' });
        }
        post.content = content;
      }

      if (body.image !== undefined) {
        const nextImg = body.image === '' ? null : body.image;
        if (!isValidImageDataUrl(nextImg)) {
          return res.status(400).json({
            success: false,
            error: 'Image must be a valid JPEG, PNG, WEBP, or GIF data URL under 5MB.',
          });
        }
        post.image = nextImg;
      }

      if (body.pinned !== undefined || body.postType !== undefined) {
        if (!isModerator) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: only moderators can change announcement or pin status.',
          });
        }
        if (body.pinned !== undefined) {
          post.pinned = Boolean(body.pinned);
        }
        if (body.postType !== undefined) {
          if (!VALID_POST_TYPES.includes(body.postType)) {
            return res.status(400).json({ success: false, error: 'Invalid post type.' });
          }
          post.postType = body.postType;
        }
      }

      await post.save();

      const likedDoc = likeModel
        ? await likeModel.findOne({
            targetType: 'post',
            targetId: post._id,
            rollNumber: req.user.rollNumber,
          })
        : null;

      const serialized = serializePost(post, Boolean(likedDoc));
      emitRealtimeEvent('post:updated', serialized);

      if (isModerator && !isOwner) {
        await recordAudit(auditLogModel, {
          action: 'UPDATE_POST',
          actorId: req.user._id,
          actorRollNumber: req.user.rollNumber,
          targetId: serialized.id,
          targetRollNumber: post.authorRollNumber,
          details: { title: post.title, pinned: post.pinned },
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Post updated successfully.',
        post: serialized,
      });
    } catch (error) {
      return next(error);
    }
  },

  deletePost: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid post identifier.' });
      }

      const post = await postModel.findById(id);
      if (!post) {
        return res.status(404).json({ success: false, error: 'Post not found.' });
      }

      const isOwner = post.authorRollNumber === req.user.rollNumber;
      const isModerator =
        req.user.role === 'admin' ||
        (post.module === 'hostel' && canModerateHostel(req.user, post.hostel));

      if (!isOwner && !isModerator) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: you can only delete your own posts.',
        });
      }

      if (commentModel) {
        await commentModel.deleteMany({ targetType: 'post', targetId: post._id });
      }
      if (likeModel) {
        await likeModel.deleteMany({ targetType: 'post', targetId: post._id });
      }
      await postModel.deleteOne({ _id: post._id });

      emitRealtimeEvent('post:deleted', {
        id: String(post._id),
        module: post.module,
        hostel: post.hostel || null,
      });

      if (isModerator && !isOwner) {
        await recordAudit(auditLogModel, {
          action: 'DELETE_POST',
          actorId: req.user._id,
          actorRollNumber: req.user.rollNumber,
          targetId: String(post._id),
          targetRollNumber: post.authorRollNumber,
          details: { title: post.title, module: post.module, hostel: post.hostel },
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Post deleted successfully.',
        deletedId: String(post._id),
      });
    } catch (error) {
      return next(error);
    }
  },

  toggleLike: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid post identifier.' });
      }

      const post = await postModel.findById(id);
      if (!post) {
        return res.status(404).json({ success: false, error: 'Post not found.' });
      }

      const access = ensurePostAccess(req.user, post);
      if (!access.allowed) {
        return res.status(403).json({ success: false, error: access.error });
      }

      const existing = await likeModel.findOne({
        targetType: 'post',
        targetId: post._id,
        rollNumber: req.user.rollNumber,
      });

      let likedByMe;
      if (existing) {
        await likeModel.deleteOne({ _id: existing._id });
        likedByMe = false;
      } else {
        await likeModel.create({
          targetType: 'post',
          targetId: post._id,
          userId: req.user._id,
          rollNumber: req.user.rollNumber,
        });
        likedByMe = true;
      }

      post.likesCount = await likeModel.countDocuments({
        targetType: 'post',
        targetId: post._id,
      });
      await post.save();

      emitRealtimeEvent('post:liked', {
        id: String(post._id),
        module: post.module,
        hostel: post.hostel || null,
        likesCount: post.likesCount,
      });

      return res.status(200).json({
        success: true,
        likedByMe,
        likesCount: post.likesCount,
      });
    } catch (error) {
      return next(error);
    }
  },

  listComments: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid post identifier.' });
      }

      const post = await postModel.findById(id);
      if (!post) {
        return res.status(404).json({ success: false, error: 'Post not found.' });
      }

      const access = ensurePostAccess(req.user, post);
      if (!access.allowed) {
        return res.status(403).json({ success: false, error: access.error });
      }

      const comments = await commentModel
        .find({ targetType: 'post', targetId: post._id })
        .sort({ createdAt: 1 });

      return res.status(200).json({
        success: true,
        comments: comments.map(serializeComment),
      });
    } catch (error) {
      return next(error);
    }
  },

  addComment: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ success: false, error: 'Invalid post identifier.' });
      }

      const content = sanitizeStr(req.body?.content, 1000);
      if (!content) {
        return res.status(400).json({ success: false, error: 'Comment cannot be empty.' });
      }

      const post = await postModel.findById(id);
      if (!post) {
        return res.status(404).json({ success: false, error: 'Post not found.' });
      }

      const access = ensurePostAccess(req.user, post);
      if (!access.allowed) {
        return res.status(403).json({ success: false, error: access.error });
      }

      const created = await commentModel.create({
        targetType: 'post',
        targetId: post._id,
        authorId: req.user._id,
        authorRollNumber: req.user.rollNumber,
        authorName: req.user.profile?.name || req.user.rollNumber,
        authorRole: req.user.role,
        authorDepartment: req.user.profile?.department || '',
        content,
      });

      post.commentsCount = await commentModel.countDocuments({
        targetType: 'post',
        targetId: post._id,
      });
      await post.save();

      const serialized = serializeComment(created);
      emitRealtimeEvent('post:commented', {
        postId: String(post._id),
        module: post.module,
        hostel: post.hostel || null,
        commentsCount: post.commentsCount,
        comment: serialized,
      });

      return res.status(201).json({
        success: true,
        comment: serialized,
        commentsCount: post.commentsCount,
      });
    } catch (error) {
      return next(error);
    }
  },

  deleteComment: async (req, res, next) => {
    try {
      const { id, commentId } = req.params;
      if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(commentId)) {
        return res.status(400).json({ success: false, error: 'Invalid identifier.' });
      }

      const [post, comment] = await Promise.all([
        postModel.findById(id),
        commentModel.findById(commentId),
      ]);

      if (!post || !comment || String(comment.targetId) !== String(post._id)) {
        return res.status(404).json({ success: false, error: 'Comment not found.' });
      }

      const isOwner = comment.authorRollNumber === req.user.rollNumber;
      const isModerator =
        req.user.role === 'admin' ||
        (post.module === 'hostel' && canModerateHostel(req.user, post.hostel));

      if (!isOwner && !isModerator) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: you can only delete your own comments.',
        });
      }

      await commentModel.deleteOne({ _id: comment._id });
      post.commentsCount = await commentModel.countDocuments({
        targetType: 'post',
        targetId: post._id,
      });
      await post.save();

      if (isModerator && !isOwner) {
        await recordAudit(auditLogModel, {
          action: 'DELETE_COMMENT',
          actorId: req.user._id,
          actorRollNumber: req.user.rollNumber,
          targetId: String(comment._id),
          targetRollNumber: comment.authorRollNumber,
          details: { postId: String(post._id) },
        });
      }

      emitRealtimeEvent('post:commented', {
        postId: String(post._id),
        module: post.module,
        hostel: post.hostel || null,
        commentsCount: post.commentsCount,
      });

      return res.status(200).json({
        success: true,
        message: 'Comment deleted.',
        commentsCount: post.commentsCount,
      });
    } catch (error) {
      return next(error);
    }
  },
});
