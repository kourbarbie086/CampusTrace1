import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminDashboardApi, itemsApi } from '../utils/api';
import { formatDate, formatTime } from '../utils/helpers';
import StatsCard from '../components/StatsCard';
import ItemCard from '../components/ItemCard';
import './DashboardPage.css';
import './AdminPage.css';

const AdminPage = () => {
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [activityLogs, setActivityLogs] = useState([]);
  const [recentItems, setRecentItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ovRes, actRes, itemsRes] = await Promise.all([
        adminDashboardApi.overview(),
        adminDashboardApi.activity({ limit: 8 }),
        itemsApi.list({ limit: 6 }),
      ]);
      setOverview(ovRes.overview || null);
      setActivityLogs(actRes.logs || []);
      setRecentItems(itemsRes.items || []);
    } catch (err) {
      setError(err.message || 'Failed to load administrator overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const users = overview?.users || {
    totalRegisteredStudents: 0,
    activeStudents: 0,
    suspendedStudents: 0,
    totalHostelAdmins: 0,
    totalActiveUsers: 0,
    dayScholarCount: 0,
  };
  const content = overview?.content || {
    totalCampusPosts: 0,
    totalCampusAnnouncements: 0,
    totalHostelPosts: 0,
    totalHostelAnnouncements: 0,
    totalComments: 0,
    totalLikes: 0,
  };
  const lostAndFound = overview?.lostAndFound || {
    totalItems: 0,
    totalLost: 0,
    totalFound: 0,
    claimedOrReturned: 0,
    pendingClaims: 0,
  };
  const complaints = overview?.complaints || { open: 0, inReview: 0, resolved: 0, total: 0 };
  const hostels = overview?.hostels || [];

  return (
    <div className="dashboard-page">
      <div className="dashboard-welcome animate-fade-in">
        <div className="welcome-text">
          <h1
            className="page-title"
            style={{
              background: 'linear-gradient(135deg, var(--accent-rose), var(--accent-amber))',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              width: 'fit-content',
            }}
          >
            System Administrator Dashboard ⚡
          </h1>
          <p className="page-subtitle">
            Live database overview of students, hostels, campus & hostel feeds, complaints, and system activity.
          </p>
        </div>
        <div className="welcome-actions">
          <button
            className="btn-secondary"
            onClick={() => navigate('/admin/actions')}
            style={{ border: '1px solid var(--accent-rose)', color: 'var(--accent-rose)' }}
          >
            Open Admin Actions ⚖️
          </button>
        </div>
      </div>

      {error && (
        <div className="admin-error-banner" style={{ marginBottom: '1.25rem' }}>
          <span>⚠️ {error}</span>
          <button type="button" className="btn-secondary admin-retry-btn" onClick={loadDashboard}>
            Retry
          </button>
        </div>
      )}

      <div className="stats-grid animate-fade-in" style={{ animationDelay: '0.1s' }}>
        <StatsCard
          icon="🎓"
          label="Registered Students"
          value={users.totalRegisteredStudents}
          color="var(--primary)"
          delay={0.05}
        />
        <StatsCard
          icon="✅"
          label="Active Users"
          value={users.totalActiveUsers}
          color="var(--accent-emerald)"
          delay={0.1}
        />
        <StatsCard
          icon="📰"
          label="Feed Posts & Notices"
          value={
            content.totalCampusPosts +
            content.totalCampusAnnouncements +
            content.totalHostelPosts +
            content.totalHostelAnnouncements
          }
          color="var(--accent-cyan)"
          delay={0.15}
        />
        <StatsCard
          icon="📩"
          label="Open Complaints / Claims"
          value={complaints.open + lostAndFound.pendingClaims}
          color="var(--accent-rose)"
          delay={0.2}
        />
      </div>

      <div className="stats-grid animate-fade-in" style={{ animationDelay: '0.15s', marginTop: '1rem' }}>
        <StatsCard icon="🏢" label="Hostel Blocks" value={hostels.length} color="var(--primary-dark)" delay={0.05} />
        <StatsCard icon="🛡️" label="Hostel Admins" value={users.totalHostelAdmins} color="var(--accent-amber)" delay={0.1} />
        <StatsCard icon="🔴" label="Lost & Found Reports" value={lostAndFound.totalItems} color="var(--accent-rose)" delay={0.15} />
        <StatsCard icon="💬" label="Comments & Likes" value={content.totalComments + content.totalLikes} color="var(--accent-emerald)" delay={0.2} />
      </div>

      {/* Hostel Statistics */}
      <div className="recent-activity-section animate-fade-in" style={{ marginTop: '2rem' }}>
        <div className="section-header">
          <h2 className="section-title">🏢 Hostel Statistics</h2>
          <button type="button" className="btn-secondary" onClick={() => navigate('/admin/actions')}>
            Manage Hostels →
          </button>
        </div>

        <div className="admin-card glass-card">
          {loading ? (
            <p className="empty-state-title">Loading hostel statistics...</p>
          ) : hostels.length === 0 ? (
            <p className="empty-state-text">No hostels configured.</p>
          ) : (
            <div className="table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Hostel</th>
                    <th>Type</th>
                    <th>Residents / Capacity</th>
                    <th>Warden</th>
                    <th>Announcements</th>
                    <th>Posts</th>
                    <th>Lost & Found</th>
                  </tr>
                </thead>
                <tbody>
                  {hostels.map((h) => (
                    <tr key={h.id}>
                      <td><strong>{h.name}</strong> <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>({h.code})</span></td>
                      <td style={{ textTransform: 'capitalize' }}>{h.type}</td>
                      <td><strong>{h.activeResidents}</strong> / {h.capacity}</td>
                      <td>{h.wardenName || '—'}</td>
                      <td>{h.announcementsCount}</td>
                      <td>{h.postsCount}</td>
                      <td>{h.itemsCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Recent System Activity */}
      <div className="recent-activity-section animate-fade-in" style={{ marginTop: '2rem' }}>
        <div className="section-header">
          <h2 className="section-title">📜 Recent System Activity</h2>
          <button type="button" className="btn-secondary" onClick={() => navigate('/admin/actions')}>
            View Full Logs →
          </button>
        </div>

        <div className="admin-card glass-card">
          {loading ? (
            <p className="empty-state-title">Loading system activity...</p>
          ) : activityLogs.length === 0 ? (
            <p className="empty-state-text">No audit activity recorded yet.</p>
          ) : (
            <div className="table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Actor</th>
                    <th>Target</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {activityLogs.map((log) => (
                    <tr key={log.id}>
                      <td><span className="admin-badge admin-badge-pending">{log.action}</span></td>
                      <td>{log.actorRollNumber}</td>
                      <td>{log.targetRollNumber}</td>
                      <td>{formatDate(log.createdAt)} {formatTime(log.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Global Lost & Found Feed */}
      <div className="recent-activity-section animate-fade-in" style={{ animationDelay: '0.2s', marginTop: '2rem' }}>
        <div className="section-header">
          <h2 className="section-title">📋 Recent Lost & Found Feed</h2>
        </div>

        <div className="dashboard-recent-grid">
          {loading ? (
            <div className="empty-state glass-card">
              <p className="empty-state-title">Loading global feed...</p>
            </div>
          ) : recentItems.length === 0 ? (
            <div className="empty-state glass-card">
              <div className="empty-state-icon">🔍</div>
              <p className="empty-state-title">No system activity</p>
              <p className="empty-state-text">There are no items recorded in the database.</p>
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
    </div>
  );
};

export default AdminPage;
