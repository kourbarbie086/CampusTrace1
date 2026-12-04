import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { DEPARTMENTS, YEARS, HOSTELS } from '../data/mockDatabase';
import { itemsApi } from '../utils/api';
import { validatePasswordPolicy } from '../utils/auth';
import './ProfilePage.css';

const ProfilePage = () => {
  const { user, profile, updateProfile, changePassword, isAdmin, isHostelAdmin, assignedHostels } = useAuth();
  const isStaffRole = isAdmin || isHostelAdmin;
  const [editing, setEditing] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [name, setName] = useState(profile?.name || '');
  const [department, setDepartment] = useState(profile?.department || '');
  const [year, setYear] = useState(profile?.year || '');
  const [hostel, setHostel] = useState(profile?.hostel || '');
  const [roomNumber, setRoomNumber] = useState(profile?.roomNumber || '');
  const [designation, setDesignation] = useState(profile?.designation || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saved, setSaved] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [myStats, setMyStats] = useState({ lost: 0, found: 0, total: 0 });

  useEffect(() => {
    let active = true;
    if (!user?.rollNumber || isAdmin) return;

    itemsApi
      .list({ reportedBy: user.rollNumber, limit: 100 })
      .then((res) => {
        if (!active) return;
        const myItems = res.items || [];
        setMyStats({
          lost: myItems.filter((i) => i.type === 'lost').length,
          found: myItems.filter((i) => i.type === 'found').length,
          total: res.pagination?.total ?? myItems.length,
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [user?.rollNumber, isAdmin]);

  const startEditing = () => {
    if (profile) {
      setName(profile.name || '');
      setDepartment(profile.department || '');
      setYear(profile.year || '');
      setHostel(profile.hostel || '');
      setRoomNumber(profile.roomNumber || '');
      setDesignation(profile.designation || '');
      setPhone(profile.phone || '');
    }
    setProfileError('');
    setEditing(true);
  };

  const handleSave = async () => {
    setProfileError('');
    setSavingProfile(true);
    const res = await updateProfile({
      name: name.trim(),
      department,
      year,
      hostel,
      roomNumber: hostel?.includes('Day Scholar') ? '' : roomNumber.trim(),
      phone: phone.trim(),
      designation: designation.trim(),
    });
    setSavingProfile(false);

    if (!res?.success) {
      const msg = res?.error || 'Failed to update profile.';
      setProfileError(msg);
      toast.error(msg);
      return;
    }

    setEditing(false);
    setSaved(true);
    toast.success('Profile updated successfully!');
    setTimeout(() => setSaved(false), 2500);
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwError('Please fill in all password fields.');
      return;
    }

    const policyError = validatePasswordPolicy(newPassword);
    if (policyError) {
      setPwError(policyError);
      return;
    }

    if (currentPassword === newPassword) {
      setPwError('New password must be different from your current password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }

    setChangingPw(true);
    const res = await changePassword(currentPassword, newPassword);
    setChangingPw(false);

    if (!res.success) {
      const msg = res.error || 'Failed to update password.';
      setPwError(msg);
      toast.error(msg);
      return;
    }

    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwSuccess('Password updated successfully!');
    toast.success('Password updated successfully!');
    setTimeout(() => setPwSuccess(''), 3000);
  };

  const isHosteler = hostel && !hostel.includes('Day Scholar');

  return (
    <div className="profile-page">
      <div className="page-header animate-fade-in">
        <h1 className="page-title">👤 My Profile</h1>
        <p className="page-subtitle">Your account information and activity</p>
      </div>

      <div className="profile-grid">
        {/* Profile Card */}
        <div className="profile-card glass-card animate-fade-in" style={{ animationDelay: '0.1s' }}>
          <div className="profile-card-header">
            <div className="profile-avatar-large">
              {isAdmin ? '🛡️' : isHostelAdmin ? '🏢' : (profile?.name ? profile.name.charAt(0).toUpperCase() : '?')}
            </div>
            <h2 className="profile-name">
              {isAdmin ? (profile?.name || 'System Admin') : isHostelAdmin ? (profile?.name || 'Hostel Admin') : (profile?.name || 'Student')}
            </h2>
            <span className="profile-roll">{isStaffRole ? (profile?.department || 'Administration') : user?.rollNumber}</span>
            <div className="profile-tags">
              {!isStaffRole ? (
                <>
                  <span className="profile-tag">{profile?.department || 'No Department'}</span>
                  <span className={`hostel-badge ${isHosteler ? 'hosteler' : 'day-scholar'}`}>
                    {isHosteler ? `🏠 ${profile?.hostel}` : '🚌 Day Scholar'}
                  </span>
                </>
              ) : (
                <>
                  <span className="profile-tag admin-tag">{isAdmin ? 'System Administrator' : 'Hostel Administrator'}</span>
                  {isHostelAdmin && assignedHostels.length > 0 && (
                    <span className="hostel-badge hosteler">🏢 {assignedHostels.join(', ')}</span>
                  )}
                </>
              )}
            </div>
          </div>

          {!isAdmin && (
            <div className="profile-stats-row">
              <div className="profile-stat">
                <span className="profile-stat-value">{myStats.lost}</span>
                <span className="profile-stat-label">Lost Reports</span>
              </div>
              <div className="profile-stat-divider" />
              <div className="profile-stat">
                <span className="profile-stat-value">{myStats.found}</span>
                <span className="profile-stat-label">Found Reports</span>
              </div>
              <div className="profile-stat-divider" />
              <div className="profile-stat">
                <span className="profile-stat-value">{myStats.total}</span>
                <span className="profile-stat-label">Total</span>
              </div>
            </div>
          )}
        </div>

        <div className="profile-right-column">
          {/* Edit Profile */}
          <div className="profile-edit glass-card animate-fade-in" style={{ animationDelay: '0.15s' }}>
            <div className="profile-edit-header">
              <h3>Profile Details</h3>
              {!editing ? (
                <button className="btn-secondary" onClick={startEditing} style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}>
                  ✏️ Edit
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button className="btn-secondary" onClick={() => { setEditing(false); setProfileError(''); }} disabled={savingProfile} style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}>
                    Cancel
                  </button>
                  <button className="btn-primary" onClick={handleSave} disabled={savingProfile} style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}>
                    <span>{savingProfile ? 'Saving...' : 'Save'}</span>
                  </button>
                </div>
              )}
            </div>

            {saved && (
              <div className="save-success animate-scale-in">✅ Profile updated successfully!</div>
            )}
            {profileError && (
              <div className="password-error-alert animate-scale-in">⚠️ {profileError}</div>
            )}

            <div className="profile-fields">
              {isStaffRole ? (
                <>
                  <div className="profile-field">
                    <label className="input-label">Full Name</label>
                    {editing ? (
                      <input type="text" className="input-field" value={name} onChange={(e) => setName(e.target.value)} />
                    ) : (
                      <span className="field-value">{profile?.name || '—'}</span>
                    )}
                  </div>
                  <div className="profile-field">
                    <label className="input-label">Post (Designation)</label>
                    {editing ? (
                      <input type="text" className="input-field" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. System Administrator" />
                    ) : (
                      <span className="field-value">{profile?.designation || 'System Administrator'}</span>
                    )}
                  </div>
                  <div className="profile-field">
                    <label className="input-label">Department (Dept)</label>
                    {editing ? (
                      <select className="input-field" value={department} onChange={(e) => setDepartment(e.target.value)}>
                        <option value="">Select</option>
                        {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    ) : (
                      <span className="field-value">{profile?.department || 'Administration'}</span>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="profile-field">
                    <label className="input-label">Full Name</label>
                    {editing ? (
                      <input type="text" className="input-field" value={name} onChange={(e) => setName(e.target.value)} />
                    ) : (
                      <span className="field-value">{profile?.name || '—'}</span>
                    )}
                  </div>

                  <div className="profile-field">
                    <label className="input-label">Roll Number</label>
                    <span className="field-value">{user?.rollNumber}</span>
                  </div>

                  <div className="profile-field">
                    <label className="input-label">Department</label>
                    {editing ? (
                      <select className="input-field" value={department} onChange={(e) => setDepartment(e.target.value)}>
                        <option value="">Select</option>
                        {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    ) : (
                      <span className="field-value">{profile?.department || '—'}</span>
                    )}
                  </div>

                  <div className="profile-field">
                    <label className="input-label">Year</label>
                    {editing ? (
                      <select className="input-field" value={year} onChange={(e) => setYear(e.target.value)}>
                        <option value="">Select</option>
                        {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                      </select>
                    ) : (
                      <span className="field-value">{profile?.year || '—'}</span>
                    )}
                  </div>

                  <div className="profile-field full-width">
                    <label className="input-label">Hostel Status</label>
                    <div className={`hostel-status-display ${isHosteler ? 'is-hosteler' : 'is-day-scholar'}`}>
                      <span className="status-icon">{isHosteler ? '🏠' : '🚌'}</span>
                      <div className="status-info">
                        <p className="status-type">{isHosteler ? 'Resident Student (Hosteler)' : 'Non-Resident (Day Scholar)'}</p>
                        <p className="status-details">
                          {isHosteler ? `Staying at ${profile?.hostel}${profile?.roomNumber ? ` · Room ${profile.roomNumber}` : ''}` : 'Commuting from outside campus'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {editing && (
                    <div className="profile-field">
                      <label className="input-label">Update Hostel</label>
                      <select
                        className="input-field"
                        value={hostel}
                        onChange={(e) => setHostel(e.target.value)}
                      >
                        <option value="">Select where you stay</option>
                        {HOSTELS.map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {editing && isHosteler && (
                    <div className="profile-field">
                      <label className="input-label">Room Number</label>
                      <input type="text" className="input-field" value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} />
                    </div>
                  )}

                  <div className="profile-field">
                    <label className="input-label">Phone</label>
                    {editing ? (
                      <input type="tel" className="input-field" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={15} />
                    ) : (
                      <span className="field-value">{profile?.phone || '—'}</span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Change Password Section */}
          <div className="profile-edit profile-security glass-card animate-fade-in" style={{ animationDelay: '0.2s' }}>
            <div className="profile-edit-header">
              <h3>🔒 Security & Change Password</h3>
              <span className="security-hint-pill">Min 8 chars · Letters & numbers</span>
            </div>

            {pwSuccess && (
              <div className="save-success animate-scale-in">✅ {pwSuccess}</div>
            )}
            {pwError && (
              <div className="password-error-alert animate-scale-in">⚠️ {pwError}</div>
            )}

            <form onSubmit={handlePasswordChange} className="password-change-form">
              <div className="profile-fields">
                <div className="profile-field full-width">
                  <label className="input-label" htmlFor="profile-current-pw">Current Password</label>
                  <div className="pw-input-wrapper">
                    <input
                      id="profile-current-pw"
                      type={showCurrentPw ? 'text' : 'password'}
                      className="input-field"
                      placeholder="Enter current password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="pw-visibility-btn"
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                    >
                      {showCurrentPw ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>

                <div className="profile-field">
                  <label className="input-label" htmlFor="profile-new-pw">New Password</label>
                  <div className="pw-input-wrapper">
                    <input
                      id="profile-new-pw"
                      type={showNewPw ? 'text' : 'password'}
                      className="input-field"
                      placeholder="Enter new password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="pw-visibility-btn"
                      onClick={() => setShowNewPw((v) => !v)}
                      aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                    >
                      {showNewPw ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>

                <div className="profile-field">
                  <label className="input-label" htmlFor="profile-confirm-pw">Confirm New Password</label>
                  <div className="pw-input-wrapper">
                    <input
                      id="profile-confirm-pw"
                      type={showConfirmPw ? 'text' : 'password'}
                      className="input-field"
                      placeholder="Re-enter new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="pw-visibility-btn"
                      onClick={() => setShowConfirmPw((v) => !v)}
                      aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPw ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="password-form-actions">
                <button type="submit" className="btn-primary" disabled={changingPw}>
                  <span>{changingPw ? 'Updating Password...' : 'Update Password'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfilePage;
