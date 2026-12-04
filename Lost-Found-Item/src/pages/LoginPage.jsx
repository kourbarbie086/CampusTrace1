import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { validatePasswordPolicy } from '../utils/auth';
import { DEPARTMENTS, YEARS, HOSTELS } from '../data/mockDatabase';
import logoImg from '../assets/Logo.jpg';
import './LoginPage.css';

const LoginPage = () => {
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [rollNumber, setRollNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('');
  const [hostel, setHostel] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const redirectUser = (loggedInUser) => {
    if (loggedInUser?.mustChangePassword) {
      navigate('/change-password', { replace: true });
    } else if (loggedInUser?.isAdmin) {
      navigate('/admin', { replace: true });
    } else if (!loggedInUser?.hasProfile) {
      navigate('/setup-profile', { replace: true });
    } else {
      navigate('/dashboard', { replace: true });
    }
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (mode === 'login') {
      if (!rollNumber.trim() || !password) {
        setError('Please enter both roll number and password.');
        return;
      }

      setLoading(true);
      const result = await login(rollNumber.trim(), password);
      setLoading(false);

      if (result.success) {
        toast.success('Signed in successfully!');
        redirectUser(result.user);
      } else {
        setError(result.error);
      }
      return;
    }

    // Signup validation
    const cleanRoll = rollNumber.trim();
    const cleanName = name.trim();
    if (!cleanName || cleanName.length < 2) {
      setError('Full name is required (at least 2 characters).');
      return;
    }
    if (!/^[a-zA-Z0-9_-]{3,32}$/.test(cleanRoll)) {
      setError('Roll number must be 3-32 characters (letters, numbers, hyphens, underscores).');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!department || !year || !hostel) {
      setError('Please select your department, year, and accommodation status.');
      return;
    }
    const isHosteler = !hostel.includes('Day Scholar');
    if (isHosteler && !roomNumber.trim()) {
      setError('Please enter your hostel room number.');
      return;
    }
    const pwError = validatePasswordPolicy(password);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirmation do not match.');
      return;
    }

    setLoading(true);
    const result = await register({
      rollNumber: cleanRoll,
      name: cleanName,
      email: email.trim(),
      department,
      year,
      hostel,
      roomNumber: isHosteler ? roomNumber.trim() : '',
      password,
    });
    setLoading(false);

    if (result.success) {
      toast.success('Account created! Welcome to CampusTrace.');
      redirectUser(result.user);
    } else {
      setError(result.error);
    }
  };

  const isHosteler = hostel && !hostel.includes('Day Scholar');

  return (
    <div className="login-wrapper">
      <div className="login-card">
        {/* Left Side: Comforting Quote & Branding */}
        <div className="login-info-panel">
          <div className="abstract-design">
            <div className="shape circle-1"></div>
            <div className="shape circle-2"></div>
            <div className="shape dots-1"></div>
            <div className="shape dots-2"></div>
          </div>

          <div className="login-brand" onClick={() => navigate('/')}>
            <img src={logoImg} alt="logo" className="login-logo-img" />
          </div>

          <div className="quote-container">
            <h2 className="comfort-quote">
              Lost Something On Campus? <br /> Let's Help You Find It
            </h2>
            <div className="quote-divider"></div>
            <p className="quote-sub">
              Searched every corner of campus? Don't stress! Post, search, or report lost and found items in minutes. Reconnect with what matters.
            </p>
          </div>

          <div className="panel-footer">
            <div className="footer-stat">
              <span className="stat-num">500+</span>
              <span className="stat-label">Items Found</span>
            </div>
            <div className="footer-stat">
              <span className="stat-num">2k+</span>
              <span className="stat-label">Verified Users</span>
            </div>
          </div>
        </div>

        {/* Right Side: Login & Signup Form */}
        <div className="login-form-panel">
          <div className="form-header" style={{ marginBottom: '1.5rem' }}>
            <img src={logoImg} alt="CampusTrace logo" className="mobile-login-logo" />
            <h1 className="form-title">{mode === 'login' ? 'Welcome back!' : 'Create Account'}</h1>
            <p className="form-subtitle">
              {mode === 'login'
                ? 'Enter your roll number to access your account.'
                : 'Register with your campus roll number to get started.'}
            </p>
          </div>

          <div className="auth-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-mode-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              className={`auth-mode-tab ${mode === 'signup' ? 'active' : ''}`}
              onClick={() => switchMode('signup')}
            >
              Sign Up
            </button>
          </div>

          <form
            className={`login-form ${mode === 'signup' ? 'signup-form-scroll' : ''}`}
            onSubmit={handleSubmit}
          >
            {error && (
              <div className="login-error animate-scale-in">
                <span>⚠️</span> {error}
              </div>
            )}

            {mode === 'login' ? (
              <>
                <div className="form-group">
                  <label className="input-label" htmlFor="rollNumber">Roll Number</label>
                  <div className="input-wrapper">
                    <span className="input-icon">🎓</span>
                    <input
                      id="rollNumber"
                      type="text"
                      className="input-field with-icon"
                      placeholder="e.g., 2024001"
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      autoComplete="username"
                      autoFocus
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="input-label" htmlFor="password">Password</label>
                  <div className="input-wrapper">
                    <span className="input-icon">🔒</span>
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      className="input-field with-icon"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="signup-grid">
                <div className="form-group">
                  <label className="input-label" htmlFor="signup-name">Full Name *</label>
                  <input
                    id="signup-name"
                    type="text"
                    className="input-field"
                    placeholder="e.g., Aarav Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="input-label" htmlFor="signup-roll">Roll Number *</label>
                  <input
                    id="signup-roll"
                    type="text"
                    className="input-field"
                    placeholder="e.g., 2024001"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    autoComplete="username"
                    required
                  />
                </div>

                <div className="form-group full-span">
                  <label className="input-label" htmlFor="signup-email">College Email (Optional)</label>
                  <input
                    id="signup-email"
                    type="email"
                    className="input-field"
                    placeholder="student@college.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>

                <div className="form-group">
                  <label className="input-label" htmlFor="signup-dept">Department *</label>
                  <select
                    id="signup-dept"
                    className="input-field"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    required
                  >
                    <option value="">Select Dept</option>
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label className="input-label" htmlFor="signup-year">Year *</label>
                  <select
                    id="signup-year"
                    className="input-field"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    required
                  >
                    <option value="">Select Year</option>
                    {YEARS.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>

                <div className={`form-group ${isHosteler ? '' : 'full-span'}`}>
                  <label className="input-label" htmlFor="signup-hostel">Accommodation *</label>
                  <select
                    id="signup-hostel"
                    className="input-field"
                    value={hostel}
                    onChange={(e) => setHostel(e.target.value)}
                    required
                  >
                    <option value="">Select Hostel / Day Scholar</option>
                    {HOSTELS.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>

                {isHosteler && (
                  <div className="form-group">
                    <label className="input-label" htmlFor="signup-room">Room Number *</label>
                    <input
                      id="signup-room"
                      type="text"
                      className="input-field"
                      placeholder="e.g., 204"
                      value={roomNumber}
                      onChange={(e) => setRoomNumber(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div className="form-group">
                  <label className="input-label" htmlFor="signup-pw">Password *</label>
                  <input
                    id="signup-pw"
                    type={showPassword ? 'text' : 'password'}
                    className="input-field"
                    placeholder="Min 8 chars, letter + number"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                </div>

                <div className="form-group">
                  <label className="input-label" htmlFor="signup-confirm">Confirm Password *</label>
                  <input
                    id="signup-confirm"
                    type={showPassword ? 'text' : 'password'}
                    className="input-field"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>
            )}

            <button type="submit" className="btn-primary login-btn" disabled={loading}>
              <span>
                {loading
                  ? mode === 'login'
                    ? 'Authenticating...'
                    : 'Creating Account...'
                  : mode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
              </span>
            </button>

            <div className="login-hint">
              {mode === 'login' ? (
                <p className="hint-small">
                  New to CampusTrace?{' '}
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', color: 'var(--primary)', fontWeight: 700, cursor: 'pointer' }}
                    onClick={() => switchMode('signup')}
                  >
                    Create a student account
                  </button>
                </p>
              ) : (
                <p className="hint-small">
                  Already have an account?{' '}
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', color: 'var(--primary)', fontWeight: 700, cursor: 'pointer' }}
                    onClick={() => switchMode('login')}
                  >
                    Sign in here
                  </button>
                </p>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
