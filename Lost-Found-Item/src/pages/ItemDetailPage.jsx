import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { itemsApi, claimsApi, chatsApi } from '../utils/api';
import { formatDate, formatTime, getCategoryIcon, getCategoryLabel } from '../utils/helpers';
import ItemModal from '../components/ItemModal';
import './ItemDetailPage.css';

const ItemDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin, profile } = useAuth();
  const [item, setItem] = useState(null);
  const [myClaim, setMyClaim] = useState(null);
  const [itemClaims, setItemClaims] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showClaimForm, setShowClaimForm] = useState(false);
  const [verificationDetails, setVerificationDetails] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);

  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [togglingLike, setTogglingLike] = useState(false);

  const loadItem = useCallback(async () => {
    setLoading(true);
    try {
      const [res, commentsRes] = await Promise.all([
        itemsApi.getById(id),
        itemsApi.listComments(id).catch(() => ({ comments: [] })),
      ]);
      setItem(res.item || null);
      setMyClaim(res.myClaim || null);
      setItemClaims(res.claims || []);
      setComments(commentsRes.comments || []);
    } catch {
      setItem(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadItem();
  }, [loadItem]);

  if (loading) {
    return (
      <div className="item-detail-page">
        <div className="empty-state">
          <h3 className="empty-state-title">Loading item details...</h3>
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="item-detail-page">
        <div className="empty-state">
          <div className="empty-state-icon">❌</div>
          <h3 className="empty-state-title">Item not found</h3>
          <button className="btn-primary" onClick={() => navigate(-1)} style={{ marginTop: '1rem' }}>
            <span>Go Back</span>
          </button>
        </div>
      </div>
    );
  }

  const isOwner = item.reportedBy === user?.rollNumber;
  const isDayScholar = profile?.hostel?.includes('Day Scholar');
  const isHostelItem = item.module === 'hostel';

  const handleOpenChat = async () => {
    try {
      const res = await chatsApi.startOrGet(item.id);
      navigate(`/chat?chatId=${res.chat.id}`);
    } catch (err) {
      toast.error(err.message || 'Could not open chat.');
    }
  };

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    if (verificationDetails.trim().length < 10) {
      toast.error('Please enter at least 10 characters of verification details.');
      return;
    }

    setSubmittingClaim(true);
    try {
      const res = await claimsApi.submit(item.id, verificationDetails.trim());
      setMyClaim(res.claim);
      setShowClaimForm(false);
      setVerificationDetails('');
      toast.success('Claim submitted! Track its status on your Dashboard.');
    } catch (err) {
      toast.error(err.message || 'Failed to submit claim.');
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handleDeleteListing = async () => {
    setDeleting(true);
    try {
      await itemsApi.remove(item.id);
      toast.success('Listing deleted successfully.');
      navigate(isAdmin ? '/admin/actions' : '/dashboard', { replace: true });
    } catch (err) {
      toast.error(err.message || 'Failed to delete listing.');
      setDeleting(false);
    }
  };

  const handleToggleLike = async () => {
    if (togglingLike) return;
    setTogglingLike(true);
    try {
      const res = await itemsApi.toggleLike(item.id);
      setItem((prev) => ({
        ...prev,
        likedByMe: res.likedByMe,
        likesCount: res.likesCount,
      }));
    } catch (err) {
      toast.error(err.message || 'Failed to update like.');
    } finally {
      setTogglingLike(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      const res = await itemsApi.addComment(item.id, commentText.trim());
      setComments((prev) => [...prev, res.comment]);
      setItem((prev) => ({ ...prev, commentsCount: res.commentsCount }));
      setCommentText('');
    } catch (err) {
      toast.error(err.message || 'Could not post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      const res = await itemsApi.deleteComment(item.id, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setItem((prev) => ({ ...prev, commentsCount: res.commentsCount }));
      toast.success('Comment deleted.');
    } catch (err) {
      toast.error(err.message || 'Failed to delete comment.');
    }
  };

  const reporterDisplay = item.reporterName || item.reportedBy;

  return (
    <div className="item-detail-page animate-fade-in">
      <div className="detail-top-bar">
        <button className="back-btn" onClick={() => navigate(-1)}>
          ← Back
        </button>

        {(isOwner || isAdmin) && (
          <div className="detail-owner-controls">
            {isOwner && (
              <button type="button" className="btn-secondary" onClick={() => setShowEditModal(true)}>
                ✏️ Edit Listing
              </button>
            )}
            <button type="button" className="btn-danger" onClick={() => setShowDeleteConfirm(true)}>
              🗑️ Delete Listing
            </button>
          </div>
        )}
      </div>

      <div className="item-detail-card glass-card">
        <div className="item-detail-header">
          <div className="detail-badges">
            <span className={`badge badge-${item.type}`}>
              {item.type === 'lost' ? '🔴 Lost Item' : '🟢 Found Item'}
            </span>
            <span className={`badge badge-${item.status}`}>
              {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
            </span>
          </div>
        </div>

        {item.image && (
          <div className="item-detail-image">
            <img src={item.image} alt={item.title} />
          </div>
        )}

        <h1 className="item-detail-title">{item.title}</h1>

        <div className="item-detail-meta">
          <div className="meta-item">
            <span className="meta-icon">{getCategoryIcon(item.category)}</span>
            <span>{getCategoryLabel(item.category)}</span>
          </div>
          <div className="meta-item">
            <span className="meta-icon">📍</span>
            <span>{item.location}</span>
          </div>
          <div className="meta-item">
            <span className="meta-icon">📅</span>
            <span>{item.date}</span>
          </div>
          {item.hostel && (
            <div className="meta-item">
              <span className="meta-icon">🏠</span>
              <span>{item.hostel}</span>
            </div>
          )}
          <div className="meta-item">
            <span className="meta-icon">🕐</span>
            <span>Reported {formatDate(item.reportedAt)}</span>
          </div>
        </div>

        <div className="item-detail-description">
          <h3>Description</h3>
          <p>{item.description}</p>
        </div>

        <div className="item-detail-reporter glass-card">
          <div className="reporter-avatar">
            {reporterDisplay ? reporterDisplay.charAt(0).toUpperCase() : '?'}
          </div>
          <div className="reporter-info">
            <span className="reporter-name">{reporterDisplay}</span>
            <span className="reporter-dept">
              {item.reporterDepartment || 'Unknown'} {item.reporterYear ? `· ${item.reporterYear}` : ''}
            </span>
          </div>
          <span className="reporter-label">Reported by</span>
        </div>

        {/* Student Claim / Response Section */}
        {!isOwner && !isAdmin && (
          <>
            {myClaim ? (
              <div className={`claim-status-box claim-box-${myClaim.status}`}>
                <div className="claim-status-header">
                  <strong>
                    {myClaim.status === 'pending' && '⏳ Your Claim is Pending Review'}
                    {myClaim.status === 'approved' && '✅ Your Claim Was Approved!'}
                    {myClaim.status === 'rejected' && '❌ Your Claim Was Rejected'}
                  </strong>
                  <span className={`claim-pill claim-${myClaim.status}`}>{myClaim.status}</span>
                </div>
                <p className="claim-submitted-text">Submitted details: {myClaim.verificationDetails}</p>
                {myClaim.reviewNote && (
                  <p className="claim-review-note">Admin Note: {myClaim.reviewNote}</p>
                )}
                {myClaim.status === 'approved' && (
                  <button type="button" className="btn-primary" onClick={handleOpenChat} style={{ marginTop: '0.75rem' }}>
                    <span>💬 Open Handover Chat</span>
                  </button>
                )}
              </div>
            ) : item.status === 'open' ? (
              <div className="item-detail-actions" style={{ flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                {isDayScholar && isHostelItem ? (
                  <div className="day-scholar-notice-inline">
                    <p>ℹ️ As a Day Scholar, you can view this hostel item's details but are restricted from claiming it directly.</p>
                  </div>
                ) : item.type === 'found' ? (
                  !showClaimForm ? (
                    <button className="btn-primary claim-btn" onClick={() => setShowClaimForm(true)}>
                      <span>🙋 This is mine — Claim Item</span>
                    </button>
                  ) : (
                    <form className="claim-verification-form glass-card" onSubmit={handleSubmitClaim}>
                      <h3>Submit Ownership Verification</h3>
                      <p className="claim-form-hint">
                        Provide specific details only the true owner would know (e.g., serial number, lock screen, scratches, inner contents).
                      </p>
                      <textarea
                        className="input-field textarea"
                        rows={3}
                        placeholder="Describe unique identifying features..."
                        value={verificationDetails}
                        onChange={(e) => setVerificationDetails(e.target.value)}
                        maxLength={1000}
                        required
                      />
                      <div className="claim-form-actions">
                        <button type="button" className="btn-secondary" onClick={() => setShowClaimForm(false)} disabled={submittingClaim}>
                          Cancel
                        </button>
                        <button type="submit" className="btn-primary" disabled={submittingClaim}>
                          <span>{submittingClaim ? 'Submitting...' : 'Submit Claim'}</span>
                        </button>
                      </div>
                    </form>
                  )
                ) : (
                  <button className="btn-success claim-btn" onClick={handleOpenChat}>
                    <span>🔍 I found this — Respond</span>
                  </button>
                )}
              </div>
            ) : null}
          </>
        )}

        {item.status === 'claimed' && (
          <div className="claimed-notice">
            <span>💬</span>
            <p>This item has been claimed. Handover coordination is in progress via chat.</p>
          </div>
        )}

        {item.status === 'returned' && (
          <div className="returned-notice">
            <span>✅</span>
            <p>This item has been verified and returned to its owner.</p>
          </div>
        )}

        {isOwner && (
          <div className="owner-notice">
            <span>📝</span>
            <p>This is your report. You'll see approved claims and messages in the Messages hub.</p>
          </div>
        )}

        {isAdmin && itemClaims.length > 0 && (
          <div className="admin-item-claims-summary">
            <h3>Submitted Claims ({itemClaims.length})</h3>
            <div className="admin-claims-mini-list">
              {itemClaims.map((c) => (
                <div key={c.id} className="admin-claim-mini-row">
                  <div>
                    <strong>{c.claimantName} ({c.claimantRollNumber})</strong>
                    <p>{c.verificationDetails}</p>
                  </div>
                  <span className={`claim-pill claim-${c.status}`}>{c.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
            <button
              type="button"
              className={`feed-interact-btn ${item.likedByMe ? 'liked' : ''}`}
              onClick={handleToggleLike}
              disabled={togglingLike}
            >
              <span>{item.likedByMe ? '❤️' : '🤍'}</span>
              <span>{item.likesCount || 0} {item.likesCount === 1 ? 'Like' : 'Likes'}</span>
            </button>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              💬 {comments.length} {comments.length === 1 ? 'Comment' : 'Comments'}
            </span>
          </div>

          <div className="feed-comments-list" style={{ marginBottom: '0.85rem' }}>
            {comments.length === 0 ? (
              <p className="feed-comments-status">No comments yet. Ask a clarifying question or leave a note.</p>
            ) : (
              comments.map((c) => {
                const canDel = c.authorRollNumber === user?.rollNumber || isAdmin;
                return (
                  <div key={c.id} className="feed-comment-row">
                    <div className="feed-comment-top">
                      <div>
                        <strong>{c.authorName}</strong>
                        <span className="feed-comment-meta">
                          {' '}({c.authorDepartment || c.authorRole}) · {formatDate(c.createdAt)} {formatTime(c.createdAt)}
                        </span>
                      </div>
                      {canDel && (
                        <button type="button" className="feed-comment-del" onClick={() => handleDeleteComment(c.id)}>
                          ✕
                        </button>
                      )}
                    </div>
                    <p className="feed-comment-body">{c.content}</p>
                  </div>
                );
              })
            )}
          </div>

          <form className="feed-comment-form" onSubmit={handleAddComment}>
            <input
              type="text"
              className="input-field"
              placeholder="Write a comment..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              maxLength={1000}
            />
            <button type="submit" className="btn-primary" disabled={!commentText.trim() || submittingComment}>
              <span>{submittingComment ? '...' : 'Comment'}</span>
            </button>
          </form>
        </div>
      </div>

      {showEditModal && (
        <ItemModal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          module={item.module}
          editItem={item}
          onItemAdded={loadItem}
        />
      )}

      {showDeleteConfirm && createPortal(
        <div className="admin-delete-modal-overlay" onClick={() => !deleting && setShowDeleteConfirm(false)}>
          <div className="admin-delete-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">⚠️</div>
            <h3>Delete this listing?</h3>
            <p>This permanently deletes "{item.title}" and cannot be undone.</p>
            <div className="modal-actions">
              <button className="btn-secondary" onClick={() => setShowDeleteConfirm(false)} disabled={deleting}>Cancel</button>
              <button className="btn-danger" onClick={handleDeleteListing} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ItemDetailPage;
