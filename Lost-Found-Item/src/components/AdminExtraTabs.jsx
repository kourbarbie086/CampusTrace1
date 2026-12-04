import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import {
  postsApi,
  hostelsApi,
  complaintsApi,
  adminDashboardApi,
} from '../utils/api';
import { formatDate, formatTime } from '../utils/helpers';

export const AdminFeedsTab = () => {
  const [posts, setPosts] = useState([]);
  const [hostels, setHostels] = useState([]);
  const [moduleFilter, setModuleFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [module, setModule] = useState('campus');
  const [hostel, setHostel] = useState('');
  const [postType, setPostType] = useState('announcement');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [pinned, setPinned] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [postsRes, hostelsRes] = await Promise.all([
        postsApi.list({ module: moduleFilter, postType: typeFilter, limit: 50 }),
        hostelsApi.list(),
      ]);
      setPosts(postsRes.posts || []);
      setHostels(hostelsRes.hostels || []);
    } catch (err) {
      setError(err.message || 'Failed to load posts.');
    } finally {
      setLoading(false);
    }
  }, [moduleFilter, typeFilter]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const handlePublish = async (e) => {
    e.preventDefault();
    if (module === 'hostel' && !hostel) {
      toast.error('Please select a target hostel.');
      return;
    }
    setSaving(true);
    try {
      await postsApi.create({
        module,
        postType,
        hostel: module === 'hostel' ? hostel : undefined,
        title: title.trim(),
        content: content.trim(),
        pinned,
      });
      toast.success('Published successfully.');
      setShowCreateModal(false);
      setTitle('');
      setContent('');
      await loadPosts();
    } catch (err) {
      toast.error(err.message || 'Failed to publish.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (post) => {
    try {
      await postsApi.update(post.id, { pinned: !post.pinned });
      toast.success(post.pinned ? 'Unpinned post.' : 'Pinned post.');
      await loadPosts();
    } catch (err) {
      toast.error(err.message || 'Could not update pin status.');
    }
  };

  const handleDelete = async (post) => {
    try {
      await postsApi.remove(post.id);
      toast.success('Post deleted.');
      await loadPosts();
    } catch (err) {
      toast.error(err.message || 'Could not delete post.');
    }
  };

  return (
    <div className="admin-card glass-card">
      <div className="student-mgmt-header">
        <div>
          <h2>Announcements & Feed Moderation</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: 0 }}>
            Publish official Campus/Hostel announcements, pin notices, or moderate community posts.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setShowCreateModal(true)}>
          <span>+ Publish Announcement</span>
        </button>
      </div>

      <div className="student-filters-bar">
        <select
          className="input-field student-filter-select"
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
        >
          <option value="">All Feeds (Campus + Hostel)</option>
          <option value="campus">Campus Feed Only</option>
          <option value="hostel">Hostel Feed Only</option>
        </select>

        <select
          className="input-field student-filter-select"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="">All Post Types</option>
          <option value="announcement">Announcements</option>
          <option value="post">Community Posts</option>
        </select>
      </div>

      {error && (
        <div className="admin-error-banner">
          <span>⚠️ {error}</span>
          <button type="button" className="btn-secondary admin-retry-btn" onClick={loadPosts}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="admin-loading-state">
          <div className="admin-spinner" />
          <p>Loading campus and hostel posts...</p>
        </div>
      ) : posts.length === 0 ? (
        <div className="admin-empty-state">
          <div className="empty-state-icon">📢</div>
          <h3>No posts found</h3>
          <p>Publish an official announcement or adjust filters.</p>
        </div>
      ) : (
        <div className="table-responsive">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Feed</th>
                <th>Type</th>
                <th>Title</th>
                <th>Author</th>
                <th>Engagement</th>
                <th>Date</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((post) => (
                <tr key={post.id}>
                  <td>{post.module === 'hostel' ? `🏢 ${post.hostel}` : '🏫 Campus'}</td>
                  <td>
                    <span className={`admin-badge ${post.postType === 'announcement' ? 'admin-badge-pending' : 'admin-badge-active'}`}>
                      {post.pinned ? '📌 ' : ''}{post.postType}
                    </span>
                  </td>
                  <td>
                    <strong>{post.title}</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {post.content}
                    </div>
                  </td>
                  <td>{post.authorName} ({post.authorRollNumber})</td>
                  <td>❤️ {post.likesCount} · 💬 {post.commentsCount}</td>
                  <td>{formatDate(post.createdAt)}</td>
                  <td>
                    <div className="admin-actions-row">
                      <button
                        type="button"
                        className="admin-btn admin-btn-info"
                        onClick={() => handleTogglePin(post)}
                      >
                        {post.pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        className="admin-btn admin-btn-danger"
                        onClick={() => handleDelete(post)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreateModal && createPortal(
        <div className="admin-modal-overlay" onClick={() => !saving && setShowCreateModal(false)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>📢 Publish Announcement / Post</h3>
              <button type="button" className="modal-close-btn" onClick={() => setShowCreateModal(false)}>✕</button>
            </div>
            <form onSubmit={handlePublish} className="admin-modal-form">
              <div className="admin-form-grid">
                <div className="form-group">
                  <label className="input-label">Target Feed *</label>
                  <select className="input-field" value={module} onChange={(e) => setModule(e.target.value)}>
                    <option value="campus">Campus Feed</option>
                    <option value="hostel">Hostel Feed</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="input-label">Post Type *</label>
                  <select className="input-field" value={postType} onChange={(e) => setPostType(e.target.value)}>
                    <option value="announcement">Official Announcement</option>
                    <option value="post">General Post</option>
                  </select>
                </div>
                {module === 'hostel' && (
                  <div className="form-group full-span">
                    <label className="input-label">Target Hostel *</label>
                    <select className="input-field" value={hostel} onChange={(e) => setHostel(e.target.value)} required>
                      <option value="">Select Hostel</option>
                      {hostels.map((h) => (
                        <option key={h.id} value={h.name}>{h.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="form-group full-span">
                  <label className="input-label">Headline *</label>
                  <input
                    type="text"
                    className="input-field"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Campus Library Extended Hours"
                    required
                  />
                </div>
                <div className="form-group full-span">
                  <label className="input-label">Details *</label>
                  <textarea
                    className="input-field"
                    rows={4}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Write the full announcement..."
                    required
                  />
                </div>
                <div className="form-group full-span">
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
                    <span>Pin this post to top of feed</span>
                  </label>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowCreateModal(false)} disabled={saving}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  <span>{saving ? 'Publishing...' : 'Publish'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export const AdminHostelsTab = () => {
  const [hostels, setHostels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    type: 'co-ed',
    capacity: 200,
    wardenName: '',
    wardenPhone: '',
    description: '',
  });
  const [saving, setSaving] = useState(false);

  const loadHostels = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await hostelsApi.list();
      setHostels(res.hostels || []);
    } catch (err) {
      setError(err.message || 'Failed to load hostels.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHostels();
  }, [loadHostels]);

  const openEdit = (h) => {
    setEditing(h);
    setCreating(false);
    setForm({
      name: h.name,
      code: h.code,
      type: h.type,
      capacity: h.capacity,
      wardenName: h.wardenName || '',
      wardenPhone: h.wardenPhone || '',
      description: h.description || '',
    });
  };

  const openCreate = () => {
    setEditing(null);
    setCreating(true);
    setForm({
      name: '',
      code: '',
      type: 'co-ed',
      capacity: 200,
      wardenName: '',
      wardenPhone: '',
      description: '',
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await hostelsApi.update(editing.id, {
          type: form.type,
          capacity: Number(form.capacity),
          wardenName: form.wardenName,
          wardenPhone: form.wardenPhone,
          description: form.description,
        });
        toast.success('Hostel updated.');
      } else {
        await hostelsApi.create({
          ...form,
          capacity: Number(form.capacity),
        });
        toast.success('Hostel created.');
      }
      setEditing(null);
      setCreating(false);
      await loadHostels();
    } catch (err) {
      toast.error(err.message || 'Could not save hostel.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-card glass-card">
      <div className="student-mgmt-header">
        <div>
          <h2>Hostel Directory & Statistics</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: 0 }}>
            Real-time resident counts, capacities, wardens, and hostel activity.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openCreate}>
          <span>+ Add Hostel</span>
        </button>
      </div>

      {error && (
        <div className="admin-error-banner">
          <span>⚠️ {error}</span>
          <button type="button" className="btn-secondary admin-retry-btn" onClick={loadHostels}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="admin-loading-state">
          <div className="admin-spinner" />
          <p>Loading hostels...</p>
        </div>
      ) : (
        <div className="table-responsive">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Hostel</th>
                <th>Type</th>
                <th>Residents / Cap</th>
                <th>Warden</th>
                <th>Posts / Notices</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {hostels.map((h) => (
                <tr key={h.id}>
                  <td><strong>{h.name}</strong> ({h.code})</td>
                  <td style={{ textTransform: 'capitalize' }}>{h.type}</td>
                  <td><strong>{h.activeResidents}</strong> / {h.capacity}</td>
                  <td>
                    {h.wardenName || '—'}
                    {h.wardenPhone ? <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{h.wardenPhone}</div> : null}
                  </td>
                  <td>{h.postsCount} posts · {h.announcementsCount} notices</td>
                  <td>
                    <button type="button" className="admin-btn admin-btn-info" onClick={() => openEdit(h)}>
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(editing || creating) && createPortal(
        <div className="admin-modal-overlay" onClick={() => !saving && (setEditing(null), setCreating(false))}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>{editing ? `Edit ${editing.name}` : 'Create Hostel'}</h3>
              <button type="button" className="modal-close-btn" onClick={() => { setEditing(null); setCreating(false); }}>✕</button>
            </div>
            <form onSubmit={handleSave} className="admin-modal-form">
              <div className="admin-form-grid">
                {!editing && (
                  <>
                    <div className="form-group">
                      <label className="input-label">Hostel Name *</label>
                      <input type="text" className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                    </div>
                    <div className="form-group">
                      <label className="input-label">Code *</label>
                      <input type="text" className="input-field" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
                    </div>
                  </>
                )}
                <div className="form-group">
                  <label className="input-label">Type</label>
                  <select className="input-field" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                    <option value="boys">Boys</option>
                    <option value="girls">Girls</option>
                    <option value="co-ed">Co-ed</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="input-label">Capacity</label>
                  <input type="number" min={1} className="input-field" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="input-label">Warden Name</label>
                  <input type="text" className="input-field" value={form.wardenName} onChange={(e) => setForm({ ...form, wardenName: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="input-label">Warden Phone</label>
                  <input type="text" className="input-field" value={form.wardenPhone} onChange={(e) => setForm({ ...form, wardenPhone: e.target.value })} />
                </div>
                <div className="form-group full-span">
                  <label className="input-label">Description</label>
                  <textarea className="input-field" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => { setEditing(null); setCreating(false); }} disabled={saving}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={saving}><span>{saving ? 'Saving...' : 'Save'}</span></button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export const AdminComplaintsTab = () => {
  const [complaints, setComplaints] = useState([]);
  const [summary, setSummary] = useState({ openCount: 0, inReviewCount: 0, resolvedCount: 0 });
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState(null);
  const [nextStatus, setNextStatus] = useState('in_review');
  const [adminNote, setAdminNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await complaintsApi.listAll({ status: statusFilter });
      setComplaints(res.complaints || []);
      setSummary(res.summary || { openCount: 0, inReviewCount: 0, resolvedCount: 0 });
    } catch (err) {
      setError(err.message || 'Failed to load complaints.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!reviewing) return;
    setSaving(true);
    try {
      await complaintsApi.update(reviewing.id, { status: nextStatus, adminNote });
      toast.success('Complaint status updated.');
      setReviewing(null);
      await loadComplaints();
    } catch (err) {
      toast.error(err.message || 'Failed to update complaint.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-card glass-card">
      <div className="student-mgmt-header">
        <div>
          <h2>Complaints & Support Reports</h2>
          <div className="student-summary-pills">
            <span className="summary-pill">Open: <strong>{summary.openCount}</strong></span>
            <span className="summary-pill">In Review: <strong>{summary.inReviewCount}</strong></span>
            <span className="summary-pill pill-active">Resolved: <strong>{summary.resolvedCount}</strong></span>
          </div>
        </div>
        <select
          className="input-field student-filter-select"
          style={{ maxWidth: '200px' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="open">Open</option>
          <option value="in_review">In Review</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </select>
      </div>

      {error && (
        <div className="admin-error-banner">
          <span>⚠️ {error}</span>
          <button type="button" className="btn-secondary admin-retry-btn" onClick={loadComplaints}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="admin-loading-state">
          <div className="admin-spinner" />
          <p>Loading complaints...</p>
        </div>
      ) : complaints.length === 0 ? (
        <div className="admin-empty-state">
          <div className="empty-state-icon">📩</div>
          <h3>No complaints found</h3>
          <p>All clear — no matching complaints or support tickets.</p>
        </div>
      ) : (
        <div className="table-responsive">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Submitted By</th>
                <th>Category</th>
                <th>Subject & Details</th>
                <th>Status</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {complaints.map((c) => (
                <tr key={c.id}>
                  <td>{c.submitterName} ({c.submitterRollNumber})</td>
                  <td>{c.category.replace('_', ' ')}</td>
                  <td style={{ maxWidth: '300px' }}>
                    <strong>{c.subject}</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{c.message}</div>
                    {c.adminNote && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--primary-dark)', marginTop: '0.2rem' }}>
                        Note: {c.adminNote}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`admin-badge ${c.status === 'resolved' ? 'admin-badge-active' : c.status === 'dismissed' ? 'admin-badge-suspended' : 'admin-badge-pending'}`}>
                      {c.status.replace('_', ' ')}
                    </span>
                  </td>
                  <td>{formatDate(c.createdAt)}</td>
                  <td>
                    <button
                      type="button"
                      className="admin-btn admin-btn-info"
                      onClick={() => {
                        setReviewing(c);
                        setNextStatus(c.status);
                        setAdminNote(c.adminNote || '');
                      }}
                    >
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reviewing && createPortal(
        <div className="admin-modal-overlay" onClick={() => !saving && setReviewing(null)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Review Report: {reviewing.subject}</h3>
              <button type="button" className="modal-close-btn" onClick={() => setReviewing(null)}>✕</button>
            </div>
            <p className="modal-helper-text">
              From: <strong>{reviewing.submitterName} ({reviewing.submitterRollNumber})</strong>
              <br />
              {reviewing.message}
            </p>
            <form onSubmit={handleUpdate} className="admin-modal-form">
              <div className="form-group">
                <label className="input-label">Status</label>
                <select className="input-field" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                  <option value="open">Open</option>
                  <option value="in_review">In Review</option>
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </select>
              </div>
              <div className="form-group">
                <label className="input-label">Administrator Response Note</label>
                <textarea className="input-field" rows={3} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setReviewing(null)} disabled={saving}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={saving}><span>{saving ? 'Saving...' : 'Save Update'}</span></button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export const AdminActivityTab = () => {
  const [logs, setLogs] = useState([]);
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0, hasNextPage: false, hasPrevPage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminDashboardApi.activity({ action: actionFilter, page, limit: 20 });
      setLogs(res.logs || []);
      setPagination(res.pagination || { page: 1, totalPages: 1, total: 0, hasNextPage: false, hasPrevPage: false });
    } catch (err) {
      setError(err.message || 'Failed to load activity logs.');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="admin-card glass-card">
      <div className="student-mgmt-header">
        <div>
          <h2>System Activity & Audit Logs</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: 0 }}>
            Permanent database audit trail of administrative & moderation actions ({pagination.total} entries).
          </p>
        </div>
        <select
          className="input-field student-filter-select"
          style={{ maxWidth: '220px' }}
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Actions</option>
          <option value="CREATE_STUDENT">Create Student</option>
          <option value="UPDATE_STUDENT">Update Student</option>
          <option value="UPDATE_USER_ROLE">Update User Role</option>
          <option value="SUSPEND_STUDENT">Suspend Student</option>
          <option value="ACTIVATE_STUDENT">Activate Student</option>
          <option value="RESET_STUDENT_PASSWORD">Reset Password</option>
          <option value="CREATE_POST">Publish Post / Notice</option>
          <option value="DELETE_POST">Delete Post</option>
          <option value="APPROVE_CLAIM">Approve Claim</option>
          <option value="REJECT_CLAIM">Reject Claim</option>
          <option value="UPDATE_COMPLAINT">Update Complaint</option>
        </select>
      </div>

      {error && (
        <div className="admin-error-banner">
          <span>⚠️ {error}</span>
          <button type="button" className="btn-secondary admin-retry-btn" onClick={loadLogs}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="admin-loading-state">
          <div className="admin-spinner" />
          <p>Loading audit logs...</p>
        </div>
      ) : logs.length === 0 ? (
        <div className="admin-empty-state">
          <div className="empty-state-icon">📜</div>
          <h3>No activity recorded</h3>
          <p>Administrative actions will appear here automatically.</p>
        </div>
      ) : (
        <>
          <div className="table-responsive">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Target</th>
                  <th>Details</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td><span className="admin-badge admin-badge-pending">{log.action}</span></td>
                    <td>{log.actorRollNumber}</td>
                    <td>{log.targetRollNumber}</td>
                    <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {Object.keys(log.details || {}).length > 0 ? JSON.stringify(log.details) : '—'}
                    </td>
                    <td>{formatDate(log.createdAt)} {formatTime(log.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pagination.totalPages > 1 && (
            <div className="admin-pagination">
              <span className="pagination-info">
                Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong>
              </span>
              <div className="pagination-buttons">
                <button type="button" className="btn-secondary pagination-btn" disabled={!pagination.hasPrevPage} onClick={() => setPage((p) => Math.max(1, p - 1))}>← Previous</button>
                <button type="button" className="btn-secondary pagination-btn" disabled={!pagination.hasNextPage} onClick={() => setPage((p) => p + 1)}>Next →</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
