import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { CATEGORIES, CAMPUS_LOCATIONS, DEPARTMENTS } from '../data/mockDatabase';
import { itemsApi } from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useRealtimeEvents } from '../utils/useRealtimeEvents';
import FeedSection from '../components/FeedSection';
import ItemCard from '../components/ItemCard';
import ItemModal from '../components/ItemModal';
import './CampusPage.css';

const CampusPage = () => {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [hubSection, setHubSection] = useState(
    location.state?.openModal ? 'items' : 'feed'
  );

  const [items, setItemsList] = useState([]);
  const [activeTab, setActiveTab] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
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
  const [itemsError, setItemsError] = useState('');
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setItemsError('');
    try {
      const res = await itemsApi.list({
        module: 'campus',
        type: activeTab === 'all' ? '' : activeTab,
        category: categoryFilter,
        department: departmentFilter,
        location: locationFilter,
        status: statusFilter,
        dateFrom,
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
      setItemsError(err.message || 'Failed to load campus items.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, categoryFilter, departmentFilter, locationFilter, statusFilter, dateFrom, debouncedSearch, page]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  useRealtimeEvents({
    'item:created': (item) => {
      if (item?.module !== 'campus') return;
      loadItems();
    },
    'item:deleted': (payload) => {
      if (payload?.module !== 'campus') return;
      setItemsList((prev) => prev.filter((it) => it.id !== payload.id));
    },
  });

  useEffect(() => {
    if (location.state?.openModal) {
      const frame = requestAnimationFrame(() => {
        setHubSection('items');
        setShowModal(true);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [location.state]);

  const hasFilters = Boolean(
    searchQuery || categoryFilter || departmentFilter || locationFilter || statusFilter || dateFrom || activeTab !== 'all'
  );

  return (
    <div className="campus-page">
      <div className="page-header animate-fade-in">
        <div>
          {isAdmin ? (
            <h1 className="page-title" style={{ color: 'var(--accent-rose)', fontWeight: 'bold' }}>🏫 Campus Feed & Monitoring</h1>
          ) : (
            <h1 className="page-title">🏫 Campus Hub & Feed</h1>
          )}
          <p className="page-subtitle">
            {isAdmin
              ? 'Publish campus announcements, moderate discussions, and monitor campus lost & found items'
              : 'View campus announcements, share posts, and report or find lost items'}
          </p>
        </div>
        {!isAdmin && hubSection === 'items' && (
          <button className="btn-primary report-btn" onClick={() => setShowModal(true)}>
            <span>+</span>
            <span>Report Item</span>
          </button>
        )}
      </div>

      <div className="mode-switch-bar animate-fade-in">
        <button
          type="button"
          className={hubSection === 'feed' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setHubSection('feed')}
        >
          <span>📰 Campus Feed & Announcements</span>
        </button>
        <button
          type="button"
          className={hubSection === 'items' ? 'btn-primary' : 'btn-secondary'}
          onClick={() => setHubSection('items')}
        >
          <span>🔍 Lost & Found Items ({pagination.total})</span>
        </button>
      </div>

      {hubSection === 'feed' ? (
        <FeedSection
          module="campus"
          canPost
          canPostAnnouncement={isAdmin}
          emptyTitle="No campus posts yet"
          emptySubtitle="Share an update, campus discussion, or announcement with students."
        />
      ) : (
        <>
          {/* Tabs & Filters */}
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
                  placeholder="Search items by title, location or keywords..."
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
                <span className="select-icon">📍</span>
                <select
                  className="category-select"
                  value={locationFilter}
                  onChange={(e) => { setLocationFilter(e.target.value); setPage(1); }}
                >
                  <option value="">All Locations</option>
                  {CAMPUS_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              </div>

              <div className="select-wrapper">
                <span className="select-icon">🎓</span>
                <select
                  className="category-select"
                  value={departmentFilter}
                  onChange={(e) => { setDepartmentFilter(e.target.value); setPage(1); }}
                >
                  <option value="">All Departments</option>
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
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

              <div className="select-wrapper">
                <span className="select-icon">📅</span>
                <input
                  type="date"
                  className="category-select date-filter-input"
                  value={dateFrom}
                  onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
                  title="From Date"
                  aria-label="Filter from date"
                />
              </div>
            </div>
          </div>

          {itemsError && (
            <div className="feed-error-banner glass-card" style={{ marginBottom: '1rem' }}>
              <span>⚠️ {itemsError}</span>
              <button type="button" className="btn-secondary" onClick={loadItems}>Retry</button>
            </div>
          )}

          {/* Items Grid */}
          <div className="items-grid stagger-children">
            {loading ? (
              <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
                <h3 className="empty-state-title">Loading campus items...</h3>
              </div>
            ) : !itemsError && items.length === 0 ? (
              <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
                <div className="empty-state-icon">🔍</div>
                <h3 className="empty-state-title">No items found</h3>
                <p className="empty-state-text">
                  {hasFilters
                    ? 'Try adjusting your filters or search query.'
                    : 'No items have been reported yet. Be the first!'}
                </p>
                {!isAdmin && (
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
        module="campus"
        onItemAdded={loadItems}
      />
    </div>
  );
};

export default CampusPage;
