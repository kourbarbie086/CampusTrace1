import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { DEPARTMENTS, YEARS, HOSTELS } from '../data/mockDatabase';
import { adminStudentsApi, itemsApi, claimsApi } from '../utils/api';
import { formatDate } from '../utils/helpers';
import {
  AdminFeedsTab,
  AdminHostelsTab,
  AdminComplaintsTab,
  AdminActivityTab,
} from '../components/AdminExtraTabs';
import './AdminPage.css';

const EMPTY_STUDENT_FORM = {
  rollNumber: '',
  email: '',
  password: '',
  role: 'student',
  name: '',
  department: '',
  year: '',
  hostel: '',
  roomNumber: '',
  phone: '',
};

const generateTempPassword = () => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = letters + digits;
  const buf = new Uint32Array(12);
  window.crypto.getRandomValues(buf);
  let pwd = letters[buf[0] % letters.length] + digits[buf[1] % digits.length];
  for (let i = 2; i < 10; i++) {
    pwd += all[buf[i] % all.length];
  }
  return pwd;
};

const formatTimestamp = (value) => {
  if (!value) return 'Never';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const AdminActionsPage = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('items');

  // Items state (MongoDB API)
  const [items, setItemsList] = useState([]);
  const [itemsTotal, setItemsTotal] = useState(0);
  const [loadingItems, setLoadingItems] = useState(true);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [deletingItem, setDeletingItem] = useState(false);

  // Claims state (MongoDB API)
  const [claims, setClaims] = useState([]);
  const [claimsSummary, setClaimsSummary] = useState({
    pendingCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
  });
  const [claimStatusFilter, setClaimStatusFilter] = useState('pending');
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [claimReviewModal, setClaimReviewModal] = useState(null); // { claim, action: 'approve' | 'reject' }
  const [reviewNote, setReviewNote] = useState('');
  const [reviewingClaim, setReviewingClaim] = useState(false);

  // Students state (MongoDB API)
  const [students, setStudents] = useState([]);
  const [studentsSummary, setStudentsSummary] = useState({
    totalStudents: 0,
    activeCount: 0,
    suspendedCount: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentsError, setStudentsError] = useState('');

  // Student modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState(EMPTY_STUDENT_FORM);
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [savingStudent, setSavingStudent] = useState(false);

  const [studentToEdit, setStudentToEdit] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_STUDENT_FORM);

  const [studentDetail, setStudentDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [studentToResetPw, setStudentToResetPw] = useState(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);

  const [studentToDelete, setStudentToDelete] = useState(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState(null);
  const [studentToChangeRole, setStudentToChangeRole] = useState(null);
  const [nextRole, setNextRole] = useState('student');
  const [nextAssignedHostel, setNextAssignedHostel] = useState('');

  const loadItems = useCallback(async () => {
    setLoadingItems(true);
    try {
      const res = await itemsApi.list({ limit: 100 });
      setItemsList(res.items || []);
      setItemsTotal(res.pagination?.total ?? (res.items || []).length);
    } catch {
      setItemsList([]);
    } finally {
      setLoadingItems(false);
    }
  }, []);

  const loadClaims = useCallback(async () => {
    setLoadingClaims(true);
    try {
      const res = await claimsApi.listAll({ status: claimStatusFilter, limit: 50 });
      setClaims(res.claims || []);
      setClaimsSummary(
        res.summary || {
          pendingCount: 0,
          approvedCount: 0,
          rejectedCount: 0,
        }
      );
    } catch {
      setClaims([]);
    } finally {
      setLoadingClaims(false);
    }
  }, [claimStatusFilter]);

  const loadStudents = useCallback(async () => {
    setLoadingStudents(true);
    setStudentsError('');
    try {
      const data = await adminStudentsApi.list({
        search: debouncedSearch,
        department: departmentFilter,
        status: statusFilter,
        role: roleFilter,
        page,
        limit,
      });
      setStudents(data.students || []);
      setPagination(
        data.pagination || {
          page: 1,
          limit,
          total: 0,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        }
      );
      setStudentsSummary(
        data.summary || {
          totalStudents: 0,
          activeCount: 0,
          suspendedCount: 0,
        }
      );
    } catch (err) {
      setStudents([]);
      setStudentsError(err.message || 'Failed to load students.');
    } finally {
      setLoadingStudents(false);
    }
  }, [debouncedSearch, departmentFilter, statusFilter, roleFilter, page, limit]);

  useEffect(() => {
    loadItems();
    loadClaims();
  }, [loadItems, loadClaims]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  // Item deletion handlers
  const handleDeleteItem = (id) => setItemToDelete(id);
  const confirmDeleteItem = async () => {
    if (!itemToDelete) return;
    setDeletingItem(true);
    try {
      await itemsApi.remove(itemToDelete);
      toast.success('Item deleted successfully.');
      setItemToDelete(null);
      await Promise.all([loadItems(), loadClaims()]);
    } catch (err) {
      toast.error(err.message || 'Failed to delete item.');
    } finally {
      setDeletingItem(false);
    }
  };

  // Claim review handlers
  const handleReviewClaim = async (e) => {
    e.preventDefault();
    if (!claimReviewModal) return;
    setReviewingClaim(true);
    try {
      if (claimReviewModal.action === 'approve') {
        const res = await claimsApi.approve(claimReviewModal.claim.id, reviewNote.trim());
        toast.success(res.message || 'Claim approved.');
      } else {
        const res = await claimsApi.reject(claimReviewModal.claim.id, reviewNote.trim());
        toast.success(res.message || 'Claim rejected.');
      }
      setClaimReviewModal(null);
      setReviewNote('');
      await Promise.all([loadClaims(), loadItems()]);
    } catch (err) {
      toast.error(err.message || 'Could not process claim.');
    } finally {
      setReviewingClaim(false);
    }
  };

  // Add student handlers
  const openAddModal = () => {
    setAddForm({ ...EMPTY_STUDENT_FORM, password: generateTempPassword() });
    setShowAddPassword(true);
    setShowAddModal(true);
  };

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    if (!addForm.rollNumber.trim() || !addForm.password) {
      toast.error('Roll number and temporary password are required.');
      return;
    }

    setSavingStudent(true);
    try {
      const payload = {
        rollNumber: addForm.rollNumber.trim(),
        password: addForm.password,
        role: addForm.role || 'student',
        email: addForm.email.trim(),
        name: addForm.name.trim(),
        department: addForm.department,
        year: addForm.year,
        hostel: addForm.hostel,
        assignedHostels:
          addForm.role === 'hostel_admin' && addForm.hostel && !addForm.hostel.includes('Day Scholar')
            ? [addForm.hostel]
            : [],
        roomNumber: addForm.hostel.includes('Day Scholar') ? '' : addForm.roomNumber.trim(),
        phone: addForm.phone.trim(),
      };
      const res = await adminStudentsApi.create(payload);
      toast.success(res.message || 'Student account created.');
      setShowAddModal(false);
      setAddForm(EMPTY_STUDENT_FORM);
      await loadStudents();
    } catch (err) {
      toast.error(err.message || 'Could not create student.');
    } finally {
      setSavingStudent(false);
    }
  };

  // View details handler
  const handleViewStudent = async (student) => {
    setStudentDetail(student);
    setLoadingDetail(true);
    try {
      const res = await adminStudentsApi.getById(student.id);
      if (res.student) {
        setStudentDetail(res.student);
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load student details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  // Edit student handlers
  const openEditModal = (student) => {
    setStudentToEdit(student);
    setEditForm({
      rollNumber: student.rollNumber || '',
      email: student.email || '',
      password: '',
      name: student.profile?.name || '',
      department: student.profile?.department || '',
      year: student.profile?.year || '',
      hostel: student.profile?.hostel || '',
      roomNumber: student.profile?.roomNumber || '',
      phone: student.profile?.phone || '',
    });
  };

  const handleUpdateStudent = async (e) => {
    e.preventDefault();
    if (!studentToEdit) return;

    setSavingStudent(true);
    try {
      const payload = {
        rollNumber: editForm.rollNumber.trim(),
        email: editForm.email.trim(),
        name: editForm.name.trim(),
        department: editForm.department,
        year: editForm.year,
        hostel: editForm.hostel,
        roomNumber: editForm.hostel.includes('Day Scholar') ? '' : editForm.roomNumber.trim(),
        phone: editForm.phone.trim(),
      };
      const res = await adminStudentsApi.update(studentToEdit.id, payload);
      toast.success(res.message || 'Student updated.');
      setStudentToEdit(null);
      await loadStudents();
    } catch (err) {
      toast.error(err.message || 'Failed to update student.');
    } finally {
      setSavingStudent(false);
    }
  };

  // Activate / Deactivate handler
  const handleToggleStatus = async (student) => {
    const nextStatus = student.status === 'suspended' ? 'active' : 'suspended';
    setStatusUpdatingId(student.id);
    try {
      const res = await adminStudentsApi.updateStatus(student.id, nextStatus);
      if (nextStatus === 'suspended') {
        toast.error(res.message || `Student ${student.rollNumber} deactivated.`);
      } else {
        toast.success(res.message || `Student ${student.rollNumber} activated.`);
      }
      await loadStudents();
    } catch (err) {
      toast.error(err.message || 'Could not update student status.');
    } finally {
      setStatusUpdatingId(null);
    }
  };

  // Reset password handlers
  const openResetPasswordModal = (student) => {
    setStudentToResetPw(student);
    setResetPasswordValue(generateTempPassword());
    setShowResetPw(true);
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!studentToResetPw || !resetPasswordValue) return;
    setSavingStudent(true);
    try {
      const res = await adminStudentsApi.resetPassword(studentToResetPw.id, resetPasswordValue);
      toast.success(res.message || 'Password reset successfully.');
      setStudentToResetPw(null);
      setResetPasswordValue('');
      await loadStudents();
    } catch (err) {
      toast.error(err.message || 'Failed to reset password.');
    } finally {
      setSavingStudent(false);
    }
  };

  // Delete student handler
  const confirmDeleteStudent = async () => {
    if (!studentToDelete) return;
    setSavingStudent(true);
    try {
      const res = await adminStudentsApi.remove(studentToDelete.id);
      toast.success(res.message || 'Student deleted.');
      setStudentToDelete(null);
      await loadStudents();
    } catch (err) {
      toast.error(err.message || 'Could not delete student.');
    } finally {
      setSavingStudent(false);
    }
  };

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setDepartmentFilter('');
    setStatusFilter('');
    setRoleFilter('all');
    setPage(1);
  };

  const openRoleModal = (student) => {
    setStudentToChangeRole(student);
    setNextRole(student.role || 'student');
    const currentHostel =
      (Array.isArray(student.assignedHostels) && student.assignedHostels[0]) ||
      (student.profile?.hostel && !student.profile.hostel.includes('Day Scholar')
        ? student.profile.hostel
        : '');
    setNextAssignedHostel(currentHostel);
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (!studentToChangeRole) return;
    if (nextRole === 'hostel_admin' && !nextAssignedHostel) {
      toast.error('Please select a hostel to assign to this Hostel Administrator.');
      return;
    }
    setSavingStudent(true);
    try {
      const res = await adminStudentsApi.updateRole(studentToChangeRole.id, {
        role: nextRole,
        assignedHostels: nextRole === 'hostel_admin' ? [nextAssignedHostel] : [],
      });
      toast.success(res.message || 'Role updated.');
      setStudentToChangeRole(null);
      await loadStudents();
    } catch (err) {
      toast.error(err.message || 'Failed to update role.');
    } finally {
      setSavingStudent(false);
    }
  };

  const hasActiveFilters = Boolean(searchInput || departmentFilter || statusFilter);

  return (
    <div className="admin-page">
      <div className="admin-header animate-fade-in">
        <h1 className="admin-title">⚡ Admin Control Panel</h1>
        <p className="admin-subtitle">Manage system users, review claims, and moderate historical items</p>
      </div>

      <div className="admin-tabs animate-fade-in" style={{ animationDelay: '0.1s' }}>
        <button
          className={`admin-tab ${activeTab === 'items' ? 'active' : ''}`}
          onClick={() => setActiveTab('items')}
        >
          📋 Manage Items ({itemsTotal})
        </button>
        <button
          className={`admin-tab ${activeTab === 'claims' ? 'active' : ''}`}
          onClick={() => setActiveTab('claims')}
        >
          🙋 Review Claims ({claimsSummary.pendingCount} pending)
        </button>
        <button
          className={`admin-tab ${activeTab === 'users' ? 'active' : ''}`}
          onClick={() => setActiveTab('users')}
        >
          👥 Accounts & Roles ({studentsSummary.totalStudents})
        </button>
        <button
          className={`admin-tab ${activeTab === 'feeds' ? 'active' : ''}`}
          onClick={() => setActiveTab('feeds')}
        >
          📢 Announcements & Feeds
        </button>
        <button
          className={`admin-tab ${activeTab === 'hostels' ? 'active' : ''}`}
          onClick={() => setActiveTab('hostels')}
        >
          🏢 Hostels
        </button>
        <button
          className={`admin-tab ${activeTab === 'complaints' ? 'active' : ''}`}
          onClick={() => setActiveTab('complaints')}
        >
          📩 Complaints
        </button>
        <button
          className={`admin-tab ${activeTab === 'activity' ? 'active' : ''}`}
          onClick={() => setActiveTab('activity')}
        >
          📜 Activity Logs
        </button>
      </div>

      <div className="admin-content animate-fade-in" style={{ animationDelay: '0.2s' }}>
        {activeTab === 'items' && (
          <div className="admin-card glass-card">
            <h2>All System Items</h2>
            {loadingItems ? (
              <div className="admin-loading-state">
                <div className="admin-spinner" />
                <p>Loading items...</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Type</th>
                      <th>Title</th>
                      <th>Status</th>
                      <th>Reporter</th>
                      <th>Date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.length === 0 ? (
                      <tr><td colSpan="7" className="text-center">No items found.</td></tr>
                    ) : items.map((item) => (
                      <tr key={item.id}>
                        <td data-label="ID" className="admin-id-col" title={item.id}>{item.id.substring(0, 8)}...</td>
                        <td data-label="Type">
                          <span className={`admin-badge admin-badge-${item.type}`}>{item.type}</span>
                        </td>
                        <td data-label="Title">
                          <button
                            type="button"
                            className="admin-link-btn"
                            onClick={() => navigate(`/item/${item.id}`)}
                          >
                            {item.title}
                          </button>
                        </td>
                        <td data-label="Status">
                          <span className={`badge badge-${item.status}`}>{item.status}</span>
                        </td>
                        <td data-label="Reporter">{item.reportedBy}</td>
                        <td data-label="Date">{formatDate(item.reportedAt || item.date)}</td>
                        <td data-label="Actions">
                          <button
                            className="admin-btn admin-btn-danger"
                            onClick={() => handleDeleteItem(item.id)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'claims' && (
          <div className="admin-card glass-card">
            <div className="student-mgmt-header">
              <div>
                <h2>Claim Verification Requests</h2>
                <div className="student-summary-pills">
                  <span className="summary-pill">Pending: <strong>{claimsSummary.pendingCount}</strong></span>
                  <span className="summary-pill pill-active">Approved: <strong>{claimsSummary.approvedCount}</strong></span>
                  <span className="summary-pill pill-suspended">Rejected: <strong>{claimsSummary.rejectedCount}</strong></span>
                </div>
              </div>
              <select
                className="input-field student-filter-select"
                style={{ maxWidth: '200px' }}
                value={claimStatusFilter}
                onChange={(e) => setClaimStatusFilter(e.target.value)}
                aria-label="Filter claims by status"
              >
                <option value="pending">Pending Claims</option>
                <option value="approved">Approved Claims</option>
                <option value="rejected">Rejected Claims</option>
                <option value="">All Claims</option>
              </select>
            </div>

            {loadingClaims ? (
              <div className="admin-loading-state">
                <div className="admin-spinner" />
                <p>Loading claims...</p>
              </div>
            ) : claims.length === 0 ? (
              <div className="admin-empty-state">
                <div className="empty-state-icon">🙋</div>
                <h3>No claims found</h3>
                <p>There are no {claimStatusFilter || ''} claim requests right now.</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Claimant</th>
                      <th>Verification Details</th>
                      <th>Status</th>
                      <th>Submitted</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {claims.map((claim) => (
                      <tr key={claim.id}>
                        <td data-label="Item">
                          {claim.item ? (
                            <button
                              type="button"
                              className="admin-link-btn"
                              onClick={() => navigate(`/item/${claim.item.id}`)}
                            >
                              {claim.item.title}
                            </button>
                          ) : '—'}
                        </td>
                        <td data-label="Claimant">
                          {claim.claimantName} ({claim.claimantRollNumber})
                        </td>
                        <td data-label="Verification Details" style={{ maxWidth: '300px' }}>
                          {claim.verificationDetails}
                        </td>
                        <td data-label="Status">
                          <span className={`admin-badge ${claim.status === 'approved' ? 'admin-badge-active' : claim.status === 'rejected' ? 'admin-badge-suspended' : 'admin-badge-pending'}`}>
                            {claim.status}
                          </span>
                        </td>
                        <td data-label="Submitted">{formatDate(claim.createdAt)}</td>
                        <td data-label="Actions">
                          {claim.status === 'pending' ? (
                            <div className="admin-actions-row">
                              <button
                                type="button"
                                className="admin-btn admin-btn-success"
                                onClick={() => {
                                  setClaimReviewModal({ claim, action: 'approve' });
                                  setReviewNote('');
                                }}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="admin-btn admin-btn-danger"
                                onClick={() => {
                                  setClaimReviewModal({ claim, action: 'reject' });
                                  setReviewNote('');
                                }}
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                              Reviewed by {claim.reviewedBy || 'admin'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'users' && (
          <div className="admin-card glass-card">
            <div className="student-mgmt-header">
              <div>
                <h2>Student Accounts</h2>
                <div className="student-summary-pills">
                  <span className="summary-pill">Total: <strong>{studentsSummary.totalStudents}</strong></span>
                  <span className="summary-pill pill-active">Active: <strong>{studentsSummary.activeCount}</strong></span>
                  <span className="summary-pill pill-suspended">Suspended: <strong>{studentsSummary.suspendedCount}</strong></span>
                </div>
              </div>
              <button className="btn-primary" onClick={openAddModal}>
                <span>+ Add Student</span>
              </button>
            </div>

            <div className="student-filters-bar">
              <div className="student-search-wrap">
                <span className="filter-icon">🔍</span>
                <input
                  type="text"
                  className="input-field student-search-input"
                  placeholder="Search by roll number, name, or email..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
                {searchInput && (
                  <button
                    type="button"
                    className="clear-input-btn"
                    onClick={() => setSearchInput('')}
                    aria-label="Clear search"
                  >
                    ✕
                  </button>
                )}
              </div>

              <select
                className="input-field student-filter-select"
                value={departmentFilter}
                onChange={(e) => {
                  setDepartmentFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by department"
              >
                <option value="">All Departments</option>
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>{dept}</option>
                ))}
              </select>

              <select
                className="input-field student-filter-select"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by status"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>

              <select
                className="input-field student-filter-select"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by role"
              >
                <option value="all">All Roles</option>
                <option value="student">Students Only</option>
                <option value="hostel_admin">Hostel Admins</option>
              </select>

              <select
                className="input-field student-limit-select"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Rows per page"
              >
                <option value={10}>10 / page</option>
                <option value={20}>20 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>

            {studentsError && (
              <div className="admin-error-banner">
                <span>⚠️ {studentsError}</span>
                <button type="button" className="btn-secondary admin-retry-btn" onClick={loadStudents}>
                  Retry
                </button>
              </div>
            )}

            {loadingStudents ? (
              <div className="admin-loading-state">
                <div className="admin-spinner" />
                <p>Loading student accounts...</p>
              </div>
            ) : students.length === 0 ? (
              <div className="admin-empty-state">
                <div className="empty-state-icon">🎓</div>
                <h3>No students found</h3>
                <p>
                  {hasActiveFilters
                    ? 'No student accounts match your search or filters.'
                    : 'No student accounts have been provisioned yet.'}
                </p>
                <div className="empty-state-actions">
                  {hasActiveFilters && (
                    <button type="button" className="btn-secondary" onClick={clearFilters}>
                      Clear Filters
                    </button>
                  )}
                  <button type="button" className="btn-primary" onClick={openAddModal}>
                    <span>+ Add Student</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="table-responsive">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Roll Number</th>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Department</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((student) => (
                        <tr key={student.id}>
                          <td data-label="Roll Number" className="admin-id-col">{student.rollNumber}</td>
                          <td data-label="Name">{student.profile?.name || '—'}</td>
                          <td data-label="Email">{student.email || '—'}</td>
                          <td data-label="Department">
                            {student.profile?.department || '—'}
                            {student.role === 'hostel_admin' && (
                              <div style={{ fontSize: '0.74rem', color: 'var(--accent-cyan)', fontWeight: 600 }}>
                                🛡️ Hostel Admin{student.assignedHostels?.length ? ` (${student.assignedHostels.join(', ')})` : ''}
                              </div>
                            )}
                          </td>
                          <td data-label="Status">
                            <div className="status-badge-group">
                              {student.status === 'suspended' ? (
                                <span className="admin-badge admin-badge-suspended">Suspended</span>
                              ) : (
                                <span className="admin-badge admin-badge-active">Active</span>
                              )}
                              {student.mustChangePassword && (
                                <span className="admin-badge admin-badge-pending" title="Student must change temporary password on next login">
                                  Temp PW
                                </span>
                              )}
                            </div>
                          </td>
                          <td data-label="Actions">
                            <div className="admin-actions-row">
                              <button
                                type="button"
                                className="admin-btn admin-btn-neutral"
                                onClick={() => handleViewStudent(student)}
                              >
                                View
                              </button>
                              <button
                                type="button"
                                className="admin-btn admin-btn-info"
                                onClick={() => openEditModal(student)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className={`admin-btn ${student.status === 'suspended' ? 'admin-btn-success' : 'admin-btn-warning'}`}
                                onClick={() => handleToggleStatus(student)}
                                disabled={statusUpdatingId === student.id}
                              >
                                {statusUpdatingId === student.id
                                  ? '...'
                                  : student.status === 'suspended'
                                    ? 'Activate'
                                    : 'Deactivate'}
                              </button>
                              <button
                                type="button"
                                className="admin-btn admin-btn-neutral"
                                onClick={() => openResetPasswordModal(student)}
                              >
                                Reset PW
                              </button>
                              <button
                                type="button"
                                className="admin-btn admin-btn-info"
                                onClick={() => openRoleModal(student)}
                              >
                                Role
                              </button>
                              <button
                                type="button"
                                className="admin-btn admin-btn-danger"
                                onClick={() => setStudentToDelete(student)}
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

                <div className="admin-pagination">
                  <span className="pagination-info">
                    Showing page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} matching)
                  </span>
                  <div className="pagination-buttons">
                    <button
                      type="button"
                      className="btn-secondary pagination-btn"
                      disabled={!pagination.hasPrevPage}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      ← Previous
                    </button>
                    <button
                      type="button"
                      className="btn-secondary pagination-btn"
                      disabled={!pagination.hasNextPage}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next →
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === 'feeds' && <AdminFeedsTab />}
        {activeTab === 'hostels' && <AdminHostelsTab />}
        {activeTab === 'complaints' && <AdminComplaintsTab />}
        {activeTab === 'activity' && <AdminActivityTab />}
      </div>

      {/* Delete Item Confirmation Modal */}
      {itemToDelete && createPortal(
        <div className="admin-delete-modal-overlay" onClick={() => !deletingItem && setItemToDelete(null)}>
          <div className="admin-delete-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">⚠️</div>
            <h3>Delete this report?</h3>
            <p>This action is permanent and cannot be undone.</p>
            <div className="modal-actions">
              <button className="btn-secondary" onClick={() => setItemToDelete(null)} disabled={deletingItem}>Cancel</button>
              <button className="btn-primary modal-confirm-btn" onClick={confirmDeleteItem} disabled={deletingItem}>
                {deletingItem ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Claim Review Modal */}
      {claimReviewModal && createPortal(
        <div className="admin-modal-overlay" onClick={() => !reviewingClaim && setClaimReviewModal(null)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>
                {claimReviewModal.action === 'approve' ? '✅ Approve Claim' : '❌ Reject Claim'}
              </h3>
              <button type="button" className="modal-close-btn" onClick={() => setClaimReviewModal(null)}>✕</button>
            </div>
            <p className="modal-helper-text">
              Claimant: <strong>{claimReviewModal.claim.claimantName} ({claimReviewModal.claim.claimantRollNumber})</strong>
              <br />
              Verification: {claimReviewModal.claim.verificationDetails}
            </p>
            <form onSubmit={handleReviewClaim} className="admin-modal-form">
              <div className="form-group">
                <label className="input-label">Review Note (Optional)</label>
                <textarea
                  className="input-field"
                  rows={3}
                  placeholder={claimReviewModal.action === 'approve' ? 'e.g., Ownership details verified.' : 'Reason for rejection...'}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setClaimReviewModal(null)} disabled={reviewingClaim}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className={claimReviewModal.action === 'approve' ? 'btn-success' : 'btn-danger'}
                  disabled={reviewingClaim}
                >
                  {reviewingClaim
                    ? 'Processing...'
                    : claimReviewModal.action === 'approve'
                      ? 'Confirm Approval'
                      : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Add Student Modal */}
      {showAddModal && createPortal(
        <div className="admin-modal-overlay" onClick={() => !savingStudent && setShowAddModal(false)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Add Student Account</h3>
              <button type="button" className="modal-close-btn" onClick={() => setShowAddModal(false)}>✕</button>
            </div>
            <form onSubmit={handleCreateStudent} className="admin-modal-form">
              <div className="admin-form-grid">
                <div className="form-group">
                  <label className="input-label">Roll Number *</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="e.g., 2024051"
                    value={addForm.rollNumber}
                    onChange={(e) => setAddForm({ ...addForm, rollNumber: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="input-label">Email</label>
                  <input
                    type="email"
                    className="input-field"
                    placeholder="student@college.edu"
                    value={addForm.email}
                    onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                  />
                </div>
                <div className="form-group full-span">
                  <label className="input-label">Temporary Password * (min 8 chars, letters + numbers)</label>
                  <div className="password-input-row">
                    <input
                      type={showAddPassword ? 'text' : 'password'}
                      className="input-field"
                      value={addForm.password}
                      onChange={(e) => setAddForm({ ...addForm, password: e.target.value })}
                      required
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setShowAddPassword((v) => !v)}
                    >
                      {showAddPassword ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setAddForm({ ...addForm, password: generateTempPassword() })}
                    >
                      Generate
                    </button>
                  </div>
                </div>
                <div className="form-group">
                  <label className="input-label">Full Name</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Student full name"
                    value={addForm.name}
                    onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="input-label">Phone</label>
                  <input
                    type="tel"
                    className="input-field"
                    placeholder="10-digit number"
                    value={addForm.phone}
                    onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="input-label">Department</label>
                  <select
                    className="input-field"
                    value={addForm.department}
                    onChange={(e) => setAddForm({ ...addForm, department: e.target.value })}
                  >
                    <option value="">Select Department</option>
                    {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="input-label">Year</label>
                  <select
                    className="input-field"
                    value={addForm.year}
                    onChange={(e) => setAddForm({ ...addForm, year: e.target.value })}
                  >
                    <option value="">Select Year</option>
                    {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="input-label">Account Role *</label>
                  <select
                    className="input-field"
                    value={addForm.role}
                    onChange={(e) => setAddForm({ ...addForm, role: e.target.value })}
                  >
                    <option value="student">Student</option>
                    <option value="hostel_admin">Hostel Administrator</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="input-label">
                    {addForm.role === 'hostel_admin' ? 'Assigned Hostel *' : 'Hostel Status'}
                  </label>
                  <select
                    className="input-field"
                    value={addForm.hostel}
                    onChange={(e) => setAddForm({ ...addForm, hostel: e.target.value })}
                  >
                    <option value="">Select Accommodation</option>
                    {HOSTELS.filter((h) => addForm.role !== 'hostel_admin' || !h.includes('Day Scholar')).map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>
                {addForm.hostel && !addForm.hostel.includes('Day Scholar') && (
                  <div className="form-group">
                    <label className="input-label">Room Number</label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="e.g., Room 204"
                      value={addForm.roomNumber}
                      onChange={(e) => setAddForm({ ...addForm, roomNumber: e.target.value })}
                    />
                  </div>
                )}
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowAddModal(false)} disabled={savingStudent}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={savingStudent}>
                  <span>{savingStudent ? 'Creating...' : 'Create Student'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Edit Student Modal */}
      {studentToEdit && createPortal(
        <div className="admin-modal-overlay" onClick={() => !savingStudent && setStudentToEdit(null)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Edit Student: {studentToEdit.rollNumber}</h3>
              <button type="button" className="modal-close-btn" onClick={() => setStudentToEdit(null)}>✕</button>
            </div>
            <form onSubmit={handleUpdateStudent} className="admin-modal-form">
              <div className="admin-form-grid">
                <div className="form-group">
                  <label className="input-label">Roll Number *</label>
                  <input
                    type="text"
                    className="input-field"
                    value={editForm.rollNumber}
                    onChange={(e) => setEditForm({ ...editForm, rollNumber: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="input-label">Email</label>
                  <input
                    type="email"
                    className="input-field"
                    value={editForm.email}
                    onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="input-label">Full Name</label>
                  <input
                    type="text"
                    className="input-field"
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="input-label">Phone</label>
                  <input
                    type="tel"
                    className="input-field"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="input-label">Department</label>
                  <select
                    className="input-field"
                    value={editForm.department}
                    onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                  >
                    <option value="">Select Department</option>
                    {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="input-label">Year</label>
                  <select
                    className="input-field"
                    value={editForm.year}
                    onChange={(e) => setEditForm({ ...editForm, year: e.target.value })}
                  >
                    <option value="">Select Year</option>
                    {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="input-label">Hostel Status</label>
                  <select
                    className="input-field"
                    value={editForm.hostel}
                    onChange={(e) => setEditForm({ ...editForm, hostel: e.target.value })}
                  >
                    <option value="">Select Accommodation</option>
                    {HOSTELS.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
                {editForm.hostel && !editForm.hostel.includes('Day Scholar') && (
                  <div className="form-group">
                    <label className="input-label">Room Number</label>
                    <input
                      type="text"
                      className="input-field"
                      value={editForm.roomNumber}
                      onChange={(e) => setEditForm({ ...editForm, roomNumber: e.target.value })}
                    />
                  </div>
                )}
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setStudentToEdit(null)} disabled={savingStudent}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={savingStudent}>
                  <span>{savingStudent ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Student Details Modal */}
      {studentDetail && createPortal(
        <div className="admin-modal-overlay" onClick={() => setStudentDetail(null)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Student Details: {studentDetail.rollNumber}</h3>
              <button type="button" className="modal-close-btn" onClick={() => setStudentDetail(null)}>✕</button>
            </div>
            {loadingDetail ? (
              <div className="admin-loading-state">
                <div className="admin-spinner" />
                <p>Refreshing details...</p>
              </div>
            ) : (
              <div className="student-details-grid">
                <div><span className="detail-label">Roll Number</span><span className="detail-val">{studentDetail.rollNumber}</span></div>
                <div><span className="detail-label">Full Name</span><span className="detail-val">{studentDetail.profile?.name || '—'}</span></div>
                <div><span className="detail-label">Email</span><span className="detail-val">{studentDetail.email || '—'}</span></div>
                <div><span className="detail-label">Phone</span><span className="detail-val">{studentDetail.profile?.phone || '—'}</span></div>
                <div><span className="detail-label">Department</span><span className="detail-val">{studentDetail.profile?.department || '—'}</span></div>
                <div><span className="detail-label">Year</span><span className="detail-val">{studentDetail.profile?.year || '—'}</span></div>
                <div><span className="detail-label">Hostel</span><span className="detail-val">{studentDetail.profile?.hostel || '—'}</span></div>
                <div><span className="detail-label">Room</span><span className="detail-val">{studentDetail.profile?.roomNumber || '—'}</span></div>
                <div><span className="detail-label">Account Status</span><span className="detail-val">{studentDetail.status}</span></div>
                <div><span className="detail-label">Password Change Required</span><span className="detail-val">{studentDetail.mustChangePassword ? 'Yes (Temp Password)' : 'No'}</span></div>
                <div><span className="detail-label">Created</span><span className="detail-val">{formatTimestamp(studentDetail.createdAt)}</span></div>
                <div><span className="detail-label">Last Login</span><span className="detail-val">{formatTimestamp(studentDetail.lastLoginAt)}</span></div>
              </div>
            )}
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setStudentDetail(null)}>Close</button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Reset Student Password Modal */}
      {studentToResetPw && createPortal(
        <div className="admin-modal-overlay" onClick={() => !savingStudent && setStudentToResetPw(null)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Reset Password: {studentToResetPw.rollNumber}</h3>
              <button type="button" className="modal-close-btn" onClick={() => setStudentToResetPw(null)}>✕</button>
            </div>
            <p className="modal-helper-text">
              This will revoke any active sessions for {studentToResetPw.rollNumber} and require them to set a new password upon next login.
            </p>
            <form onSubmit={handleResetPassword} className="admin-modal-form">
              <div className="form-group">
                <label className="input-label">New Temporary Password *</label>
                <div className="password-input-row">
                  <input
                    type={showResetPw ? 'text' : 'password'}
                    className="input-field"
                    value={resetPasswordValue}
                    onChange={(e) => setResetPasswordValue(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowResetPw((v) => !v)}
                  >
                    {showResetPw ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setResetPasswordValue(generateTempPassword())}
                  >
                    Generate
                  </button>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setStudentToResetPw(null)} disabled={savingStudent}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={savingStudent}>
                  <span>{savingStudent ? 'Resetting...' : 'Reset Password'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Change Role Modal */}
      {studentToChangeRole && createPortal(
        <div className="admin-modal-overlay" onClick={() => !savingStudent && setStudentToChangeRole(null)}>
          <div className="admin-form-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Manage Role & Permissions: {studentToChangeRole.rollNumber}</h3>
              <button type="button" className="modal-close-btn" onClick={() => setStudentToChangeRole(null)}>✕</button>
            </div>
            <form onSubmit={handleSaveRole} className="admin-modal-form">
              <div className="form-group">
                <label className="input-label">Role</label>
                <select
                  className="input-field"
                  value={nextRole}
                  onChange={(e) => setNextRole(e.target.value)}
                >
                  <option value="student">Student</option>
                  <option value="hostel_admin">Hostel Administrator</option>
                </select>
              </div>
              {nextRole === 'hostel_admin' && (
                <div className="form-group">
                  <label className="input-label">Assigned Hostel *</label>
                  <select
                    className="input-field"
                    value={nextAssignedHostel}
                    onChange={(e) => setNextAssignedHostel(e.target.value)}
                    required
                  >
                    <option value="">Select Hostel</option>
                    {HOSTELS.filter((h) => !h.includes('Day Scholar')).map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setStudentToChangeRole(null)} disabled={savingStudent}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={savingStudent}>
                  <span>{savingStudent ? 'Updating...' : 'Save Role'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Student Confirmation Modal */}
      {studentToDelete && createPortal(
        <div className="admin-delete-modal-overlay" onClick={() => !savingStudent && setStudentToDelete(null)}>
          <div className="admin-delete-modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-icon">⚠️</div>
            <h3>Delete student {studentToDelete.rollNumber}?</h3>
            <p>
              This permanently removes <strong>{studentToDelete.profile?.name || studentToDelete.rollNumber}</strong> and cannot be undone.
            </p>
            <div className="modal-actions">
              <button className="btn-secondary" onClick={() => setStudentToDelete(null)} disabled={savingStudent}>Cancel</button>
              <button className="btn-danger" onClick={confirmDeleteStudent} disabled={savingStudent}>
                {savingStudent ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default AdminActionsPage;
