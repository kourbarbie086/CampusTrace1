import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { postsApi } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useRealtimeEvents } from '../utils/useRealtimeEvents';
import { fileToBase64, formatDate, formatTime } from '../utils/helpers';
import './FeedSection.css';

const ROLE_LABELS = {
  admin: 'System Admin',
  hostel_admin: 'Hostel Admin',
  student: 'Student',
};

const FeedSection = ({
  module = 'campus',
  hostel = '',
  hostelOptions = [],
  canPost = true,
  canPostAnnouncement = false,
  canModerateHostel = false,
  emptyTitle = 'No posts yet',
  emptySubtitle = 'Start the conversation by sharing an update with your community.',
}) => {
  const { user, isAdmin } = useAuth();
  const [posts, setPosts] = useState([]);
  const [postTypeFilter, setPostTypeFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Composer / Edit modal
  const [showComposer, setShowComposer] = useState(false);
  const [editingPost, setEditingPost] = useState(null);
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formPostType, setFormPostType] = useState('post');
  const [formHostel, setFormHostel] = useState(hostel || '');
  const [formPinned, setFormPinned] = useState(false);
  const [formImage, setFormImage] = useState(null);
  const [savingPost, setSavingPost] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete confirmation
  const [postToDelete, setPostToDelete] = useState(null);
  const [deletingPost, setDeletingPost] = useState(false);

  // Comments per post
  const [expandedComments, setExpandedComments] = useState({});
  const [commentsByPost, setCommentsByPost] = useState({});
  const [loadingComments, setLoadingComments] = useState({});
  const [commentInputs, setCommentInputs] = useState({});
  const [submittingComment, setSubmittingComment] = useState({});

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [hostel, module]);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await postsApi.list({
        module,
        postType: postTypeFilter,
        hostel: module === 'hostel' ? hostel : '',
        search: debouncedSearch,
        page,
        limit: 12,
      });
      setPosts(res.posts || []);
      setPagination(
        res.pagination || {
          page: 1,
          total: 0,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        }
      );
    } catch (err) {
      setPosts([]);
      setError(err.message || 'Failed to load feed posts.');
    } finally {
      setLoading(false);
    }
  }, [module, hostel, postTypeFilter, debouncedSearch, page]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const matchesCurrentFeed = useCallback(
    (payload) => {
      if (!payload || payload.module !== module) return false;
      if (module === 'hostel' && hostel && payload.hostel !== hostel) return false;
      return true;
    },
    [module, hostel]
  );

  useRealtimeEvents({
    'post:created': (post) => {
      if (!matchesCurrentFeed(post)) return;
      if (postTypeFilter && post.postType !== postTypeFilter) return;
      if (page !== 1 || debouncedSearch) return;
      setPosts((prev) => {
        if (prev.some((p) => p.id === post.id)) return prev;
        const next = [post, ...prev];
        return next.sort((a, b) => Number(b.pinned) - Number(a.pinned));
      });
    },
    'post:updated': (post) => {
      if (!matchesCurrentFeed(post)) return;
      setPosts((prev) =>
        prev
          .map((p) => (p.id === post.id ? { ...post, likedByMe: p.likedByMe } : p))
          .sort((a, b) => Number(b.pinned) - Number(a.pinned))
      );
    },
    'post:deleted': (payload) => {
      if (!matchesCurrentFeed(payload)) return;
      setPosts((prev) => prev.filter((p) => p.id !== payload.id));
    },
    'post:liked': (payload) => {
      if (!matchesCurrentFeed(payload)) return;
      setPosts((prev) =>
        prev.map((p) => (p.id === payload.id ? { ...p, likesCount: payload.likesCount } : p))
      );
    },
    'post:commented': (payload) => {
      if (!matchesCurrentFeed(payload)) return;
      setPosts((prev) =>
        prev.map((p) =>
          p.id === payload.postId ? { ...p, commentsCount: payload.commentsCount } : p
        )
      );
      if (payload.comment && expandedComments[payload.postId]) {
        setCommentsByPost((prev) => {
          const existing = prev[payload.postId] || [];
          if (existing.some((c) => c.id === payload.comment.id)) return prev;
          return { ...prev, [payload.postId]: [...existing, payload.comment] };
        });
      }
    },
  });

  const openCreateModal = (defaultType = 'post') => {
    setEditingPost(null);
    setFormTitle('');
    setFormContent('');
    setFormPostType(defaultType);
    setFormHostel(hostel || hostelOptions[0] || '');
    setFormPinned(false);
    setFormImage(null);
    setFormError('');
    setShowComposer(true);
  };

  const openEditModal = (post) => {
    setEditingPost(post);
    setFormTitle(post.title || '');
    setFormContent(post.content || '');
    setFormPostType(post.postType || 'post');
    setFormHostel(post.hostel || hostel || '');
    setFormPinned(Boolean(post.pinned));
    setFormImage(post.image || null);
    setFormError('');
    setShowComposer(true);
  };

  const handleImagePick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Image must be smaller than 5MB.');
      return;
    }
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      setFormError('Only JPEG, PNG, WEBP, or GIF images are allowed.');
      return;
    }
    const base64 = await fileToBase64(file);
    setFormError('');
    setFormImage(base64);
  };

  const handleSavePost = async (e) => {
    e.preventDefault();
    setFormError('');
    if (formTitle.trim().length < 2) {
      setFormError('Title must be at least 2 characters.');
      return;
    }
    if (formContent.trim().length < 3) {
      setFormError('Content must be at least 3 characters.');
      return;
    }
    if (module === 'hostel' && !editingPost && !(formHostel || hostel)) {
      setFormError('Please select a hostel.');
      return;
    }

    setSavingPost(true);
    try {
      if (editingPost) {
        const payload = {
          title: formTitle.trim(),
          content: formContent.trim(),
          image: formImage,
        };
        if (isAdmin || canModerateHostel) {
          payload.postType = formPostType;
          payload.pinned = formPinned;
        }
        const res = await postsApi.update(editingPost.id, payload);
        setPosts((prev) =>
          prev
            .map((p) => (p.id === editingPost.id ? res.post : p))
            .sort((a, b) => Number(b.pinned) - Number(a.pinned))
        );
        toast.success('Post updated successfully.');
      } else {
        const payload = {
          module,
          postType: canPostAnnouncement ? formPostType : 'post',
          hostel: module === 'hostel' ? formHostel || hostel : undefined,
          title: formTitle.trim(),
          content: formContent.trim(),
          image: formImage,
          pinned: canPostAnnouncement ? formPinned : false,
        };
        const res = await postsApi.create(payload);
        setPosts((prev) => {
          if (prev.some((p) => p.id === res.post.id)) return prev;
          return [res.post, ...prev].sort((a, b) => Number(b.pinned) - Number(a.pinned));
        });
        toast.success(res.message || 'Published!');
      }
      setShowComposer(false);
    } catch (err) {
      setFormError(err.message || 'Failed to save post.');
    } finally {
      setSavingPost(false);
    }
  };

  const handleDeletePost = async () => {
    if (!postToDelete) return;
    setDeletingPost(true);
    try {
      await postsApi.remove(postToDelete.id);
      setPosts((prev) => prev.filter((p) => p.id !== postToDelete.id));
      toast.success('Post deleted.');
      setPostToDelete(null);
    } catch (err) {
      toast.error(err.message || 'Failed to delete post.');
    } finally {
      setDeletingPost(false);
    }
  };

  const handleToggleLike = async (post) => {
    try {
      const res = await postsApi.toggleLike(post.id);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, likedByMe: res.likedByMe, likesCount: res.likesCount }
            : p
        )
      );
    } catch (err) {
      toast.error(err.message || 'Could not update like.');
    }
  };

  const toggleComments = async (postId) => {
    const nextOpen = !expandedComments[postId];
    setExpandedComments((prev) => ({ ...prev, [postId]: nextOpen }));
    if (nextOpen && !commentsByPost[postId]) {
      setLoadingComments((prev) => ({ ...prev, [postId]: true }));
      try {
        const res = await postsApi.listComments(postId);
        setCommentsByPost((prev) => ({ ...prev, [postId]: res.comments || [] }));
      } catch (err) {
        toast.error(err.message || 'Failed to load comments.');
      } finally {
        setLoadingComments((prev) => ({ ...prev, [postId]: false }));
      }
    }
  };

  const handleAddComment = async (e, postId) => {
    e.preventDefault();
    const text = (commentInputs[postId] || '').trim();
    if (!text) return;

    setSubmittingComment((prev) => ({ ...prev, [postId]: true }));
    try {
      const res = await postsApi.addComment(postId, text);
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), res.comment],
      }));
      setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentsCount: res.commentsCount } : p))
      );
    } catch (err) {
      toast.error(err.message || 'Failed to add comment.');
    } finally {
      setSubmittingComment((prev) => ({ ...prev, [postId]: false }));
    }
  };

  const handleDeleteComment = async (postId, commentId) => {
    try {
      const res = await postsApi.deleteComment(postId, commentId);
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: (prev[postId] || []).filter((c) => c.id !== commentId),
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentsCount: res.commentsCount } : p))
      );
      toast.success('Comment deleted.');
    } catch (err) {
      toast.error(err.message || 'Could not delete comment.');
    }
  };

  return (
    <div className="feed-section">
      <div className="feed-toolbar glass-card">
        <div className="feed-toolbar-top">
          <div className="tabs">
            <button
              type="button"
              className={`tab ${postTypeFilter === '' ? 'active' : ''}`}
              onClick={() => {
                setPostTypeFilter('');
                setPage(1);
              }}
            >
              📰 All Posts
            </button>
            <button
              type="button"
              className={`tab ${postTypeFilter === 'announcement' ? 'active' : ''}`}
              onClick={() => {
                setPostTypeFilter('announcement');
                setPage(1);
              }}
            >
              📢 Announcements
            </button>
            <button
              type="button"
              className={`tab ${postTypeFilter === 'post' ? 'active' : ''}`}
              onClick={() => {
                setPostTypeFilter('post');
                setPage(1);
              }}
            >
              💬 Discussions
            </button>
          </div>

          <div className="feed-actions">
            {canPostAnnouncement && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => openCreateModal('announcement')}
              >
                📢 New Announcement
              </button>
            )}
            {canPost && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => openCreateModal('post')}
              >
                <span>+ New Post</span>
              </button>
            )}
          </div>
        </div>

        <div className="search-box feed-search-box">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            className="search-input"
            placeholder="Search posts by title, content, or author..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="clear-search"
              onClick={() => setSearchQuery('')}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="feed-error-banner glass-card">
          <span>⚠️ {error}</span>
          <button type="button" className="btn-secondary" onClick={loadPosts}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="empty-state glass-card">
          <h3 className="empty-state-title">Loading {module} feed...</h3>
        </div>
      ) : !error && posts.length === 0 ? (
        <div className="empty-state glass-card">
          <div className="empty-state-icon">{postTypeFilter === 'announcement' ? '📢' : '📰'}</div>
          <h3 className="empty-state-title">{emptyTitle}</h3>
          <p className="empty-state-text">{emptySubtitle}</p>
          {canPost && (
            <button
              type="button"
              className="btn-primary"
              style={{ marginTop: '1rem' }}
              onClick={() => openCreateModal(postTypeFilter === 'announcement' && canPostAnnouncement ? 'announcement' : 'post')}
            >
              <span>Create First Post</span>
            </button>
          )}
        </div>
      ) : (
        <div className="feed-list">
          {posts.map((post) => {
            const isOwner = post.authorRollNumber === user?.rollNumber;
            const canModify = isOwner || isAdmin || (module === 'hostel' && canModerateHostel);
            const commentsOpen = Boolean(expandedComments[post.id]);
            const postComments = commentsByPost[post.id] || [];

            return (
              <article
                key={post.id}
                className={`feed-card glass-card ${post.postType === 'announcement' ? 'is-announcement' : ''}`}
              >
                <div className="feed-card-header">
                  <div className="feed-author">
                    <div className="feed-author-avatar">
                      {(post.authorName || '?').charAt(0).toUpperCase()}
                    </div>
                    <div className="feed-author-meta">
                      <div className="feed-author-line">
                        <strong className="feed-author-name">{post.authorName}</strong>
                        <span className={`feed-role-pill role-${post.authorRole}`}>
                          {ROLE_LABELS[post.authorRole] || 'Student'}
                        </span>
                        {post.pinned && <span className="feed-pinned-pill">📌 Pinned</span>}
                        {post.postType === 'announcement' && (
                          <span className="feed-announcement-pill">📢 Announcement</span>
                        )}
                        {post.hostel && (
                          <span className="feed-hostel-pill">🏢 {post.hostel}</span>
                        )}
                      </div>
                      <span className="feed-sub-meta">
                        {post.authorDepartment || 'Campus Community'}
                        {post.authorYear ? ` · ${post.authorYear}` : ''}
                        {' · '}
                        {formatDate(post.createdAt)} at {formatTime(post.createdAt)}
                      </span>
                    </div>
                  </div>

                  {canModify && (
                    <div className="feed-owner-actions">
                      <button
                        type="button"
                        className="btn-secondary feed-action-sm"
                        onClick={() => openEditModal(post)}
                      >
                        ✏️ Edit
                      </button>
                      <button
                        type="button"
                        className="btn-danger feed-action-sm"
                        onClick={() => setPostToDelete(post)}
                      >
                        🗑️ Delete
                      </button>
                    </div>
                  )}
                </div>

                <h3 className="feed-post-title">{post.title}</h3>
                <p className="feed-post-content">{post.content}</p>

                {post.image && (
                  <div className="feed-post-image">
                    <img src={post.image} alt={post.title} />
                  </div>
                )}

                <div className="feed-card-footer">
                  <button
                    type="button"
                    className={`feed-interact-btn ${post.likedByMe ? 'liked' : ''}`}
                    onClick={() => handleToggleLike(post)}
                  >
                    <span>{post.likedByMe ? '❤️' : '🤍'}</span>
                    <span>{post.likesCount} {post.likesCount === 1 ? 'Like' : 'Likes'}</span>
                  </button>

                  <button
                    type="button"
                    className={`feed-interact-btn ${commentsOpen ? 'active' : ''}`}
                    onClick={() => toggleComments(post.id)}
                  >
                    <span>💬</span>
                    <span>{post.commentsCount} {post.commentsCount === 1 ? 'Comment' : 'Comments'}</span>
                  </button>
                </div>

                {commentsOpen && (
                  <div className="feed-comments-panel">
                    {loadingComments[post.id] ? (
                      <p className="feed-comments-status">Loading comments...</p>
                    ) : postComments.length === 0 ? (
                      <p className="feed-comments-status">No comments yet. Be the first to comment!</p>
                    ) : (
                      <div className="feed-comments-list">
                        {postComments.map((c) => {
                          const canDelComment =
                            c.authorRollNumber === user?.rollNumber ||
                            isAdmin ||
                            (module === 'hostel' && canModerateHostel);
                          return (
                            <div key={c.id} className="feed-comment-row">
                              <div className="feed-comment-top">
                                <div>
                                  <strong>{c.authorName}</strong>
                                  <span className="feed-comment-meta">
                                    {' '}({c.authorDepartment || ROLE_LABELS[c.authorRole]}) · {formatDate(c.createdAt)} {formatTime(c.createdAt)}
                                  </span>
                                </div>
                                {canDelComment && (
                                  <button
                                    type="button"
                                    className="feed-comment-del"
                                    onClick={() => handleDeleteComment(post.id, c.id)}
                                    title="Delete comment"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                              <p className="feed-comment-body">{c.content}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <form className="feed-comment-form" onSubmit={(e) => handleAddComment(e, post.id)}>
                      <input
                        type="text"
                        className="input-field"
                        placeholder="Write a comment..."
                        value={commentInputs[post.id] || ''}
                        onChange={(e) =>
                          setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))
                        }
                        maxLength={1000}
                      />
                      <button
                        type="submit"
                        className="btn-primary"
                        disabled={!(commentInputs[post.id] || '').trim() || submittingComment[post.id]}
                      >
                        <span>{submittingComment[post.id] ? '...' : 'Reply'}</span>
                      </button>
                    </form>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="hub-pagination glass-card">
          <span className="hub-pagination-info">
            Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} posts)
          </span>
          <div className="hub-pagination-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={!pagination.hasPrevPage}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              ← Previous
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
            >
              Next →
            </button>
          </div>
        </div>
      )}

      {showComposer && createPortal(
        <div className="modal-overlay" onClick={() => !savingPost && setShowComposer(false)}>
          <div className="modal-content item-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">
                {editingPost
                  ? '✏️ Edit Post'
                  : formPostType === 'announcement'
                    ? '📢 Publish Announcement'
                    : '📝 Create New Post'}
              </h2>
              <button type="button" className="modal-close" onClick={() => setShowComposer(false)}>
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePost} className="item-form">
              {formError && <div className="form-error">{formError}</div>}

              {canPostAnnouncement && (
                <div className="form-row">
                  <div className="form-group">
                    <label className="input-label">Post Type</label>
                    <select
                      className="input-field"
                      value={formPostType}
                      onChange={(e) => setFormPostType(e.target.value)}
                    >
                      <option value="post">Community Post</option>
                      <option value="announcement">Official Announcement</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ justifyContent: 'flex-end' }}>
                    <label className="feed-checkbox-label">
                      <input
                        type="checkbox"
                        checked={formPinned}
                        onChange={(e) => setFormPinned(e.target.checked)}
                      />
                      <span>Pin to top of feed</span>
                    </label>
                  </div>
                </div>
              )}

              {module === 'hostel' && !editingPost && hostelOptions.length > 0 && !hostel && (
                <div className="form-group">
                  <label className="input-label">Target Hostel *</label>
                  <select
                    className="input-field"
                    value={formHostel}
                    onChange={(e) => setFormHostel(e.target.value)}
                    required
                  >
                    <option value="">Select hostel</option>
                    {hostelOptions.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="form-group">
                <label className="input-label">Title *</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Enter a clear headline..."
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  maxLength={140}
                  required
                />
              </div>

              <div className="form-group">
                <label className="input-label">Content *</label>
                <textarea
                  className="input-field textarea"
                  rows={4}
                  placeholder="Share updates, notices, or campus discussions..."
                  value={formContent}
                  onChange={(e) => setFormContent(e.target.value)}
                  maxLength={3000}
                  required
                />
              </div>

              <div className="form-group">
                <label className="input-label">Image (optional, up to 5MB)</label>
                {formImage ? (
                  <div className="image-preview-wrapper">
                    <img src={formImage} alt="Preview" className="upload-preview-img" />
                    <button
                      type="button"
                      className="remove-upload-btn"
                      onClick={() => setFormImage(null)}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="input-field"
                    onChange={handleImagePick}
                  />
                )}
              </div>

              <button type="submit" className="btn-primary submit-btn" disabled={savingPost}>
                <span>
                  {savingPost ? 'Saving...' : editingPost ? 'Save Changes' : 'Publish'}
                </span>
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}

      {postToDelete && createPortal(
        <div className="admin-delete-modal-overlay" onClick={() => !deletingPost && setPostToDelete(null)}>
          <div className="admin-delete-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">⚠️</div>
            <h3>Delete this post?</h3>
            <p>This permanently deletes "{postToDelete.title}" and all its comments.</p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setPostToDelete(null)}
                disabled={deletingPost}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={handleDeletePost}
                disabled={deletingPost}
              >
                {deletingPost ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default FeedSection;
