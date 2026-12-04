import { useState, useEffect, useCallback } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { chatsApi } from '../utils/api';
import { useRealtimeEvents } from '../utils/useRealtimeEvents';
import logoImg from '../assets/Logo.jpg';
import './Sidebar.css';

const navItems = [
  { path: '/', label: 'Home', icon: '✨' },
  { path: '/dashboard', label: 'History', icon: '🏠' },
  { path: '/campus', label: 'Campus', icon: '🏫' },
  { path: '/hostel', label: 'Hostel', icon: '🏢' },
  { path: '/chat', label: 'Messages', icon: '💬' },
  { path: '/help', label: 'Support', icon: '🛡️' },
];

const Sidebar = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile, logout, isAdmin, isHostelAdmin, mustChangePassword } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(() => {
    if (!user || mustChangePassword) return;
    chatsApi
      .list()
      .then((res) => {
        const count = (res.chats || []).filter((c) => c.unread).length;
        setUnreadCount(count);
      })
      .catch(() => {
        setUnreadCount(0);
      });
  }, [user, mustChangePassword]);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread, location.pathname]);

  useEffect(() => {
    const onChatUpdate = () => refreshUnread();
    window.addEventListener('campustrace:chats-updated', onChatUpdate);
    return () => window.removeEventListener('campustrace:chats-updated', onChatUpdate);
  }, [refreshUnread]);

  useRealtimeEvents(
    {
      'chat:message': refreshUnread,
      'chat:updated': refreshUnread,
    },
    Boolean(user && !mustChangePassword)
  );

  let dynamicNavItems = [...navItems];
  if (isAdmin) {
    dynamicNavItems = [
      { path: '/admin', label: 'Global Dashboard', icon: '⚡' },
      { path: '/admin/actions', label: 'Take Actions', icon: '⚖️' },
      { path: '/campus', label: 'Campus Feed', icon: '🏫' },
      { path: '/hostel', label: 'Hostel Feed', icon: '🏢' },
      { path: '/chat', label: 'Monitor Chats', icon: '💬' },
      { path: '/admin/guidelines', label: 'Admin Guidelines', icon: '📖' },
    ];
  } else if (isHostelAdmin) {
    dynamicNavItems = [
      { path: '/', label: 'Home', icon: '✨' },
      { path: '/campus', label: 'Campus Feed', icon: '🏫' },
      { path: '/hostel', label: 'Hostel Admin', icon: '🏢' },
      { path: '/chat', label: 'Messages', icon: '💬' },
      { path: '/dashboard', label: 'History', icon: '🏠' },
      { path: '/help', label: 'Support', icon: '🛡️' },
    ];
  }

  return (
    <>
      <aside className={`sidebar ${isOpen ? 'show' : ''}`}>
        <div className="sidebar-header">
          <button
            className="sidebar-toggle-btn"
            onClick={(e) => { e.stopPropagation(); onClose(); }}
            aria-label="Close Sidebar"
          >
            <span className="toggle-bar"></span>
            <span className="toggle-bar"></span>
            <span className="toggle-bar"></span>
          </button>

          <div className="sidebar-logo" onClick={() => { navigate('/'); onClose(); }}>
            <img src={logoImg} alt="logo" className="logo-img" />
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section">
            <span className="section-label">MAIN NAVIGATION</span>
            <div className="nav-links">
              {dynamicNavItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/admin'}
                  className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                  onClick={onClose}
                >
                  <span className="nav-icon">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                  {item.path === '/chat' && unreadCount > 0 && (
                    <span className="nav-badge">{unreadCount}</span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        </nav>

        <div className="sidebar-footer">
          <div
            className="profile-btn-container"
            onClick={() => {
              navigate('/profile');
              onClose();
            }}
          >
            <div className="profile-mini-card">
              <div className="profile-avatar">
                {isAdmin ? '🛡️' : isHostelAdmin ? '🏢' : (profile?.name ? profile.name.charAt(0).toUpperCase() : '?')}
              </div>
              <div className="profile-info">
                <span className="profile-name">
                  {isAdmin
                    ? 'System Administrator'
                    : isHostelAdmin
                      ? (profile?.name || 'Hostel Admin')
                      : (profile?.name || 'Student')}
                </span>
                <span className="profile-status" style={isAdmin || isHostelAdmin ? { color: 'var(--accent-rose)' } : {}}>
                  {isHostelAdmin ? 'Hostel Admin · Profile' : 'View Profile'}
                </span>
              </div>
              <span className="profile-arrow">→</span>
            </div>
          </div>

          <button className="sidebar-logout" onClick={logout}>
            <span className="logout-icon">🚪</span>
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Nav */}
      <nav className="mobile-nav">
        {dynamicNavItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}
          >
            <span className="mobile-icon">{item.icon}</span>
            <span className="mobile-label">{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </>
  );
};

export default Sidebar;
