import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { validatePasswordPolicy } from '../utils/auth';
import './ProfileSetup.css';

const ChangePasswordPage = () => {
  const { user, changePassword, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const hasMinLen = newPassword.length >= 8;
  const hasLetterAndNum = /[A-Za-z]/.test(newPassword) && /[0-9]/.test(newPassword);
  const matchesConfirm = Boolean(newPassword) && newPassword === confirmPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Please fill in all password fields.');
      return;
    }

    const policyError = validatePasswordPolicy(newPassword);
    if (policyError) {
      setError(policyError);
      return;
    }

    if (currentPassword === newPassword) {
      setError('New password must be different from your current temporary password.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    const result = await changePassword(currentPassword, newPassword);
    setSubmitting(false);

    if (!result.success) {
      setError(result.error || 'Could not update password.');
      return;
    }

    toast.success('Password updated successfully!');
    if (result.user?.isAdmin) {
      navigate('/admin', { replace: true });
    } else if (!result.user?.hasProfile) {
      navigate('/setup-profile', { replace: true });
    } else {
      navigate('/dashboard', { replace: true });
    }
  };

  return (
    <div className="profile-setup-page">
      <div className="login-bg">
        <div className="bg-orb orb-1"></div>
        <div className="bg-orb orb-2"></div>
        <div className="bg-grid"></div>
      </div>

      <div className="profile-setup-container animate-fade-in-up">
        <button
          type="button"
          className="back-to-login-btn"
          onClick={logout}
          title="Sign out and return to login screen"
        >
          <span className="btn-arrow">←</span> Back to Login
        </button>

        <div className="global-journey-stepper">
          <div className="macro-step completed">
            <div className="macro-step-icon">✓</div>
            <span className="macro-step-text">Login</span>
          </div>
          <div className="macro-connector completed"></div>

          <div className="macro-step current">
            <div className="macro-step-icon">2</div>
            <span className="macro-step-text">Password</span>
          </div>
          <div className="macro-connector"></div>

          <div className="macro-step upcoming">
            <div className="macro-step-icon">3</div>
            <span className="macro-step-text">Profile</span>
          </div>
          <div className="macro-connector"></div>

          <div className="macro-step upcoming">
            <div className="macro-step-icon">4</div>
            <span className="macro-step-text">Dashboard</span>
          </div>
        </div>

        <div className="setup-header">
          <h1 className="setup-title">Set Your New Password</h1>
          <p className="setup-subtitle">
            For your security, please replace your temporary password before continuing.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="setup-form">
          {error && (
            <div className="login-error animate-scale-in">
              <span>⚠️</span> {error}
            </div>
          )}

          <div className="form-group">
            <label className="input-label" htmlFor="current-temp-password">
              Current / Temporary Password *
            </label>
            <div className="input-with-icon">
              <span className="input-icon">🔑</span>
              <input
                id="current-temp-password"
                type={showCurrent ? 'text' : 'password'}
                className="input-field"
                placeholder="Enter your temporary password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                autoFocus
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowCurrent((v) => !v)}
                aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
              >
                {showCurrent ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="input-label" htmlFor="new-password">
              New Password *
            </label>
            <div className="input-with-icon">
              <span className="input-icon">🔒</span>
              <input
                id="new-password"
                type={showNew ? 'text' : 'password'}
                className="input-field"
                placeholder="Create a strong password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowNew((v) => !v)}
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
              >
                {showNew ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="input-label" htmlFor="confirm-new-password">
              Confirm New Password *
            </label>
            <div className="input-with-icon">
              <span className="input-icon">✅</span>
              <input
                id="confirm-new-password"
                type={showConfirm ? 'text' : 'password'}
                className="input-field"
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirm ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          <div className="password-policy-box">
            <p className={hasMinLen ? 'policy-met' : 'policy-pending'}>
              {hasMinLen ? '✓' : '○'} At least 8 characters (max 72)
            </p>
            <p className={hasLetterAndNum ? 'policy-met' : 'policy-pending'}>
              {hasLetterAndNum ? '✓' : '○'} Contains both letters and numbers
            </p>
            <p className={matchesConfirm ? 'policy-met' : 'policy-pending'}>
              {matchesConfirm ? '✓' : '○'} Passwords match
            </p>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn-primary full-width-btn" disabled={submitting}>
              <span>{submitting ? 'Updating Password...' : 'Update Password & Continue'}</span>
            </button>
          </div>
        </form>

        <div className="setup-footer">
          <p className="setup-roll">
            Logged in as: <span className="highlight-roll">{user?.rollNumber}</span>
          </p>
        </div>
      </div>
    </div>
  );
};

export default ChangePasswordPage;
