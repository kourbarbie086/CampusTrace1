import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { itemsApi, claimsApi, postsApi } from '../utils/api';
import { formatDate } from '../utils/helpers';
import StatsCard from '../components/StatsCard';
import ItemCard from '../components/ItemCard';
import './DashboardPage.css';

const DashboardPage = () => {
  const { profile, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [recentItems, setRecentItems] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [stats, setStats] = useState({
    totalLost: 0,
    totalFound: 0,
    myReports: 0,
    claimedOrReturned: 0,
  });
  const [myClaims, setMyClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [itemsRes, postsRes] = await Promise.all([
        itemsApi.list({ limit: 6 }),
        postsApi.list({ module: 'campus', postType: 'announcement', limit: 3 }).catch(() => ({ posts: [] })),
      ]);
      setRecentItems(itemsRes.items || []);
      setAnnouncements(postsRes.posts || []);
      setStats(
        itemsRes.stats || {
          totalLost: 0,
          totalFound: 0,
          myReports: 0,
          claimedOrReturned: 0,
        }
      );

      if (!isAdmin) {
        const claimsRes = await claimsApi.listMine();
        setMyClaims(claimsRes.claims || []);
      }
    } catch (err) {
      setRecentItems([]);
      setError(err.message || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  return (
    <div className="dashboard-page">
      <div className="dashboard-welcome animate-fade-in">
        <div className="welcome-text">
          <h1 className="page-title">
            {getGreeting()}, {profile?.name?.split(' ')[0] || 'Student'}! 👋
          </h1>
          <p className="page-subtitle">
            Welcome to your college's official Lost & Found portal.
          </p>
        </div>
        <div className="welcome-actions">
          <button className="btn-primary report-main-btn" onClick={() => navigate('/campus', { state: { openModal: true } })}>
            <span className="btn-icon">⚡</span>
            <span>Report Item</span>
          </button>
        </div>
      </div>

      <div className="module-explorer-grid animate-fade-in" style={{ animationDelay: '0.1s' }}>
        <div className="explorer-card campus-module" onClick={() => navigate('/campus')}>
          <div className="module-icon-bg">🏫</div>
          <div className="module-content">
            <h3>Campus Hub</h3>
            <p>Classrooms, Library, Labs, Canteen</p>
          </div>
          <span className="explore-arrow">→</span>
        </div>
        <div className="explorer-card hostel-module" onClick={() => navigate('/hostel')}>
          <div className="module-icon-bg">🏢</div>
          <div className="module-content">
            <h3>Hostel Block</h3>
            <p>Rooms, Mess, Common Areas</p>
          </div>
          <span className="explore-arrow">→</span>
        </div>
      </div>

      <div className="stats-grid">
        <StatsCard icon="🔴" label="Items Lost" value={stats.totalLost} color="var(--accent-rose)" delay={0.05} />
        <StatsCard icon="🟢" label="Items Found" value={stats.totalFound} color="var(--accent-emerald)" delay={0.1} />
        <StatsCard icon="📋" label="My Reports" value={stats.myReports} color="var(--primary)" delay={0.15} />
        <StatsCard icon="✅" label="Claimed / Returned" value={stats.claimedOrReturned} color="var(--accent-cyan)" delay={0.2} />
      </div>

      {error && (
        <div className="feed-error-banner glass-card" style={{ marginTop: '1rem' }}>
          <span>⚠️ {error}</span>
          <button type="button" className="btn-secondary" onClick={loadDashboard}>Retry</button>
        </div>
      )}

      {announcements.length > 0 && (
        <div className="recent-activity-section animate-fade-in" style={{ animationDelay: '0.2s' }}>
          <div className="section-header">
            <h2 className="section-title">📢 Latest Campus Announcements</h2>
            <button className="btn-secondary view-all-btn" onClick={() => navigate('/campus')}>
              Open Campus Feed →
            </button>
          </div>
          <div className="my-claims-grid">
            {announcements.map((ann) => (
              <div
                key={ann.id}
                className="glass-card my-claim-card"
                onClick={() => navigate('/campus')}
              >
                <div className="my-claim-top">
                  <strong>{ann.pinned ? '📌 ' : ''}{ann.title}</strong>
                  <span className="claim-pill claim-approved">Notice</span>
                </div>
                <p className="my-claim-detail">{ann.content}</p>
                <span className="my-claim-time">
                  By {ann.authorName} · {formatDate(ann.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isAdmin && myClaims.length > 0 && (
        <div className="recent-activity-section animate-fade-in" style={{ animationDelay: '0.22s' }}>
          <div className="section-header">
            <h2 className="section-title">🙋 My Claim Requests ({myClaims.length})</h2>
          </div>
          <div className="my-claims-grid">
            {myClaims.map((claim) => (
              <div
                key={claim.id}
                className="glass-card my-claim-card"
                onClick={() => claim.item?.id && navigate(`/item/${claim.item.id}`)}
              >
                <div className="my-claim-top">
                  <strong>{claim.item?.title || 'Item'}</strong>
                  <span className={`claim-pill claim-${claim.status}`}>{claim.status}</span>
                </div>
                <p className="my-claim-detail">{claim.verificationDetails}</p>
                {claim.reviewNote && (
                  <p className="my-claim-note">Admin Note: {claim.reviewNote}</p>
                )}
                <span className="my-claim-time">Submitted {formatDate(claim.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="recent-activity-section animate-fade-in" style={{ animationDelay: '0.25s' }}>
        <div className="section-header">
          <h2 className="section-title">📋 Recent Activity</h2>
          <div className="header-actions">
            <button className="btn-secondary view-all-btn" onClick={() => navigate('/campus')}>
              View All Activity →
            </button>
          </div>
        </div>

        <div className="dashboard-recent-grid">
          {loading ? (
            <div className="empty-state glass-card">
              <p className="empty-state-title">Loading recent activity...</p>
            </div>
          ) : recentItems.length === 0 ? (
            <div className="empty-state glass-card">
              <div className="empty-state-icon">🔍</div>
              <p className="empty-state-title">No recent activities</p>
              <p className="empty-state-text">Be the first to report a lost or found item!</p>
            </div>
          ) : (
            recentItems.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                onClick={() => navigate(`/item/${item.id}`)}
                onDeleted={loadDashboard}
              />
            ))
          )}
        </div>
      </div>

      <div className="quick-actions-banner glass-card animate-fade-in" style={{ animationDelay: '0.3s' }}>
        <div className="banner-content">
          <h3>Need help reporting or claiming?</h3>
          <p>Read our guidelines on privacy and smooth item verification.</p>
        </div>
        <button className="btn-primary" onClick={() => navigate('/help')}>
          Read Guidelines
        </button>
      </div>
    </div>
  );
};

export default DashboardPage;
