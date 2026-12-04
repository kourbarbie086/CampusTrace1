import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { CATEGORIES } from '../data/mockDatabase';
import { hostelsApi, itemsApi } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useRealtimeEvents } from '../utils/useRealtimeEvents';
import FeedSection from '../components/FeedSection';
import ItemCard from '../components/ItemCard';
import ItemModal from '../components/ItemModal';
import './CampusPage.css';

const HostelPage = () => {
  const { isAdmin, isHostelAdmin, assignedHostels, profile } = useAuth();
  const navigate = useNavigate();
  const [hubSection, setHubSection] = useState('feed');

  const [hostels, setHostels] = useState([]);
  const [loadingHostels, setLoadingHostels] = useState(true);
  const [hostelsError, setHostelsError] = useState('');

  const isDayScholar = !isAdmin && !isHostelAdmin && (!profile?.hostel || profile.hostel.includes('Day Scholar'));

  const availableHostelNames = useMemo(() => {
    if (isAdmin) return hostels.map((h) => h.name);
    if (isHostelAdmin) return assignedHostels.length > 0 ? assignedHostels : profile?.hostel ? [profile.hostel] : [];
    if (!isDayScholar && profile?.hostel) return [profile.hostel];
    return [];
  }, [isAdmin, isHostelAdmin, assignedHostels, isDayScholar, profile?.hostel, hostels]);

  const [selectedHostel, setSelectedHostel] = useState('');

  useEffect(() => {
    if (isAdmin) {
      return;
    }
    if (availableHostelNames.length > 0 && !availableHostelNames.includes(selectedHostel)) {
      setSelectedHostel(availableHostelNames[0]);
    }
  }, [isAdmin, availableHostelNames, selectedHostel]);

  const loadHostels = useCallback(async () => {
    setLoadingHostels(true);
    setHostelsError('');
    try {
      const res = await hostelsApi.list();
      setHostels(res.hostels || []);
    } catch (err) {
      setHostels([]);
      setHostelsError(err.message || 'Failed to load hostel details.');
    } finally {
      setLoadingHostels(false);
    }
  }, []);

  useEffect(() => {
    loadHostels();
  }, [loadHostels]);

  const activeHostelInfo = useMemo(() => {
    const targetName = selectedHostel || (!isAdmin ? availableHostelNames[0] : '');
    return hostels.find((h) => h.name === targetName) || null;
  }, [hostels, selectedHostel, isAdmin, availableHostelNames]);

  // Hostel Lost & Found items state
  const [items, setItemsList] = useState([]);
  const [activeTab, setActiveTab] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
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
  const [loadingItems, setLoadingItems] = useState(true);
  const [itemsError, setItemsError] = useState('');
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const effectiveItemHostelFilter = isAdmin
    ? selectedHostel
    : isHostelAdmin
      ? selectedHostel || availableHostelNames[0] || ''
      : !isDayScholar
        ? profile?.hostel || ''
        : '';

  const loadItems = useCallback(async () => {
    setLoadingItems(true);
    setItemsError('');
    try {
      const res = await itemsApi.list({
        module: 'hostel',
        type: activeTab === 'all' ? '' : activeTab,
        category: categoryFilter,
        hostel: effectiveItemHostelFilter,
        status: statusFilter,
        search: debouncedSearch,
        page,
        limit: 12,
      });
      setItemsList(res.items || []);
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
      setItemsList([]);
      setItemsError(err.message || 'Failed to load hostel items.');
    } finally {
      setLoadingItems(false);
    }
  }, [activeTab, categoryFilter, effectiveItemHostelFilter, statusFilter, debouncedSearch, page]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  useRealtimeEvents({
    'item:created': (item) => {
      if (item?.module === 'hostel') loadItems();
    },
    'item:deleted': (payload) => {
      if (payload?.module === 'hostel') {
        setItemsList((prev) => prev.filter((it) => it.id !== payload.id));
      }
    },
  });

  const canModerateActiveHostel =
    isAdmin || (isHostelAdmin && Boolean(selectedHostel) && availableHostelNames.includes(selectedHostel));

  return (
    <div className="hostel-page">
      <div className="page-header animate-fade-in">
        <div>
          {isAdmin || isHostelAdmin ? (
            <h1 className="page-title" style={{ color: 'var(--accent-rose)', fontWeight: 'bold' }}>
              🏢 {isAdmin ? 'Hostel Feed & Monitoring' : 'Hostel Administrator Hub'}
            </h1>
          ) : (
            <h1 className="page-title">🏢 Hostel Feed & Block</h1>
          )}
          <p className="page-subtitle">
            {isAdmin
              ? 'Publish hostel announcements, view hostel stats, and moderate all residential blocks'
              : isHostelAdmin
                ? `Manage announcements and resident discussions for ${availableHostelNames.join(', ') || 'your assigned hostel'}`
                : isDayScholar
                  ? 'Day Scholar accounts do not have resident access to hostel-specific feeds'
                  : `Announcements, discussions, and lost & found for ${profile?.hostel}`}
          </p>
        </div>

        {!isAdmin && !isDayScholar && hubSection === 'items' && (
          <button className="btn-primary report-btn" onClick={() => setShowModal(true)}>
            <span>+</span>
            <span>Report Item</span>
          </button>
        )}
      </div>

      {hostelsError && (
        <div className="feed-error-banner glass-card" style={{ marginBottom: '1rem' }}>
          <span>⚠️ {hostelsError}</span>
          <button type="button" className="btn-secondary" onClick={loadHostels}>Retry</button>
        </div>
      )}

      {(isAdmin || (isHostelAdmin && availableHostelNames.length > 1)) && (
        <div className="glass-card" style={{ padding: '0.9rem 1.2rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <label className="input-label" style={{ margin: 0 }}>Select Hostel Block:</label>
          <select
            className="input-field"
            style={{ maxWidth: '280px' }}
            value={selectedHostel}
            onChange={(e) => {
              setSelectedHostel(e.target.value);
              setPage(1);
            }}
          >
            {isAdmin && <option value="">All Hostels</option>}
            {availableHostelNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>
      )}

      {!loadingHostels && activeHostelInfo && (
        <div className="hostel-info-banner glass-card animate-fade-in">
          <div>
            <h3 style={{ margin: 0 }}>
              🏠 {activeHostelInfo.name} <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>({activeHostelInfo.code})</span>
            </h3>
            {activeHostelInfo.description && (
              <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
                {activeHostelInfo.description}
              </p>
            )}
            <div className="hostel-info-meta">
              <span>👥 Residents: <strong>{activeHostelInfo.activeResidents}</strong> / {activeHostelInfo.capacity}</span>
              <span>📢 Announcements: <strong>{activeHostelInfo.announcementsCount}</strong></span>
              <span>📰 Posts: <strong>{activeHostelInfo.postsCount}</strong></span>
              {activeHostelInfo.wardenName && (
                <span>🛡️ Warden: <strong>{activeHostelInfo.wardenName}</strong>{activeHostelInfo.wardenPhone ? ` (${activeHostelInfo.wardenPhone})` : ''}</span>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="mode-switch-bar animate-fade-in">
        <button
          type="button"
          className={hubSection === 'feed' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setHubSection('feed')}
        >
          <span>📢 Hostel Announcements & Feed</span>
        </button>
        <button
          type="button"
          className={hubSection === 'items' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setHubSection('items')}
        >
          <span>🔍 Hostel Lost & Found ({pagination.total})</span>
        </button>
      </div>

      {hubSection === 'feed' ? (
        isDayScholar ? (
          <div className="empty-state glass-card">
            <div className="empty-state-icon">🔒</div>
            <h3 className="empty-state-title">Hostel Feed Restricted</h3>
            <p className="empty-state-text">
              Your account is registered as a <strong>Day Scholar</strong>. Only residents assigned to a hostel block (and hostel/system administrators) can access and post in hostel feeds.
            </p>
            <p className="empty-state-text" style={{ marginTop: '0.4rem', fontSize: '0.84rem' }}>
              If you moved into a hostel, contact your System Administrator or update your accommodation details in your Profile.
            </p>
          </div>
        ) : (
          <FeedSection
            module="hostel"
            hostel={selectedHostel}
            hostelOptions={availableHostelNames}
            canPost={!isDayScholar && (isAdmin || availableHostelNames.length > 0)}
            canPostAnnouncement={isAdmin || isHostelAdmin}
            canModerateHostel={canModerateActiveHostel}
            emptyTitle="No hostel posts or announcements yet"
            emptySubtitle={
              selectedHostel
                ? `Updates and announcements for ${selectedHostel} will appear here.`
                : 'Hostel posts and announcements across residential blocks will appear here.'
            }
          />
        )
      ) : (
        <>
          <div className="filter-section animate-fade-in" style={{ animationDelay: '0.1s' }}>
            <div className="tabs">
              <button
                className={`tab ${activeTab === 'all' ? 'active' : ''}`}
                onClick={() => { setActiveTab('all'); setPage(1); }}
              >
                📋 All Items
              </button>
              <button
                className={`tab ${activeTab === 'lost' ? 'active' : ''}`}
                onClick={() => { setActiveTab('lost'); setPage(1); }}
              >
                🔴 Lost
              </button>
              <button
                className={`tab ${activeTab === 'found' ? 'active' : ''}`}
                onClick={() => { setActiveTab('found'); setPage(1); }}
              >
                🟢 Found
              </button>
            </div>

            <div className="filter-bar">
              <div className="search-box">
                <span className="search-icon">🔍</span>
                <input
                  type="text"
                  className="search-input"
                  placeholder="Search in hostels..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button className="clear-search" onClick={() => setSearchQuery('')}>✕</button>
                )}
              </div>
              <div className="select-wrapper">
                <span className="select-icon">📁</span>
                <select
                  className="category-select"
                  value={categoryFilter}
                  onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
                >
                  <option value="">All Categories</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.icon} {cat.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="select-wrapper">
                <span className="select-icon">🔖</span>
                <select
                  className="category-select"
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                >
                  <option value="">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="claimed">Claimed</option>
                  <option value="returned">Returned</option>
                </select>
              </div>
            </div>
          </div>

          {itemsError && (
            <div className="feed-error-banner glass-card" style={{ marginBottom: '1rem' }}>
              <span>⚠️ {itemsError}</span>
              <button type="button" className="btn-secondary" onClick={loadItems}>Retry</button>
            </div>
          )}

          <div className="items-grid stagger-children">
            {loadingItems ? (
              <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
                <h3 className="empty-state-title">Loading hostel items...</h3>
              </div>
            ) : !itemsError && items.length === 0 ? (
              <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
                <div className="empty-state-icon">🏠</div>
                <h3 className="empty-state-title">No hostel items found</h3>
                <p className="empty-state-text">
                  {searchQuery || categoryFilter || statusFilter
                    ? 'Try adjusting your filters.'
                    : 'No hostel items reported yet.'}
                </p>
                {!isAdmin && !isDayScholar && (
                  <button className="btn-primary" onClick={() => setShowModal(true)} style={{ marginTop: '1rem' }}>
                    <span>Report an Item</span>
                  </button>
                )}
              </div>
            ) : (
              items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  onClick={() => navigate(`/item/${item.id}`)}
                  onDeleted={loadItems}
                />
              ))
            )}
          </div>

          {pagination.totalPages > 1 && (
            <div className="hub-pagination glass-card">
              <span className="hub-pagination-info">
                Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} items)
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
        </>
      )}

      <ItemModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        module="hostel"
        lockedHostel={!isAdmin && !isHostelAdmin ? profile?.hostel || '' : selectedHostel}
        onItemAdded={loadItems}
      />
    </div>
  );
};

export default HostelPage;
