import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { complaintsApi } from '../utils/api';
import { formatDate } from '../utils/helpers';
import './HelpSupportPage.css';

const HelpSupportPage = () => {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState('guidelines');
  const [category, setCategory] = useState('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [myComplaints, setMyComplaints] = useState([]);
  const [loadingComplaints, setLoadingComplaints] = useState(false);

  const loadMyComplaints = useCallback(async () => {
    setLoadingComplaints(true);
    try {
      const res = await complaintsApi.listMine();
      setMyComplaints(res.complaints || []);
    } catch {
      setMyComplaints([]);
    } finally {
      setLoadingComplaints(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'contact') {
      loadMyComplaints();
    }
  }, [activeTab, loadMyComplaints]);

  const handleSubmitContact = async (e) => {
    e.preventDefault();
    if (subject.trim().length < 3 || message.trim().length < 5) {
      setError('Please enter a subject (min 3 chars) and description (min 5 chars).');
      return;
    }

    setSending(true);
    setError('');

    try {
      const res = await complaintsApi.submit({
        category,
        subject: subject.trim(),
        message: message.trim(),
      });
      setSubmitted(true);
      setSubject('');
      setMessage('');
      if (res.complaint) {
        setMyComplaints((prev) => [res.complaint, ...prev]);
      }
      toast.success('Report submitted to campus administration.');
    } catch (err) {
      const msg = err.message || 'Failed to submit report. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="help-page">
      <div className="page-header animate-fade-in">
        <h1 className="page-title">❓ Help & Support</h1>
        <p className="page-subtitle">Guidelines, contact us, and frequently asked questions</p>
      </div>

      <div className="tabs animate-fade-in" style={{ animationDelay: '0.1s' }}>
        <button className={`tab ${activeTab === 'guidelines' ? 'active' : ''}`} onClick={() => setActiveTab('guidelines')}>
          📖 Pickup Guidelines
        </button>
        <button className={`tab ${activeTab === 'contact' ? 'active' : ''}`} onClick={() => setActiveTab('contact')}>
          📩 Complaints & Support
        </button>
      </div>

      {activeTab === 'guidelines' && (
        <div className="guidelines-content animate-fade-in" style={{ animationDelay: '0.15s' }}>
          {/* Privacy Warning - MOST IMPORTANT - Full Width */}
          <div className="guideline-card critical-warning">
            <div className="critical-header">
              <span className="critical-icon">🚨</span>
              <h3>Privacy & Security — MUST READ</h3>
            </div>
            <div className="guideline-body">
              <div className="critical-alert">
                <span>⚠️</span>
                <div>
                  <strong>Strict Warning Regarding Personal Documents</strong>
                  <p>If you find any personal documents such as Aadhaar, ID cards, or Passports, <strong>DO NOT</strong> upload photos showing full details.</p>
                </div>
              </div>
              <ul className="guideline-list-two-col">
                <li><span className="list-icon">🔴</span> <span><strong>DO NOT</strong> reveal address or phone numbers.</span></li>
                <li><span className="list-icon">🔴</span> <span><strong>DO NOT</strong> share ID numbers in chat.</span></li>
                <li><span className="list-icon">🟢</span> <span><strong>DO</strong> blur sensitive info before uploading.</span></li>
                <li><span className="list-icon">🟢</span> <span><strong>DO</strong> verify via descriptive questions.</span></li>
              </ul>
            </div>
          </div>

          <div className="guidelines-grid">
            {/* How to Report */}
            <div className="guideline-card-compact">
              <div className="card-icon">📋</div>
              <h3>How to Report</h3>
              <ul className="step-list">
                <li>Select <strong>Campus</strong> or <strong>Hostel</strong>.</li>
                <li>Click <strong>"Report Item"</strong>.</li>
                <li>Describe distinguishing marks.</li>
                <li>Upload an obscured photo.</li>
              </ul>
            </div>

            {/* How to Claim */}
            <div className="guideline-card-compact">
              <div className="card-icon">🙋</div>
              <h3>How to Claim</h3>
              <ul className="step-list">
                <li>Browse <strong>Found Items</strong>.</li>
                <li>Click <strong>"Claim Item"</strong> to chat.</li>
                <li>Provide proof (marks/serial#).</li>
                <li>Finder marks as <strong>"Returned"</strong>.</li>
              </ul>
            </div>

            {/* Verification Tips */}
            <div className="guideline-card-compact">
              <div className="card-icon">✅</div>
              <h3>Verification Tips</h3>
              <ul className="step-list">
                <li>Ask for unique item damage.</li>
                <li>Ask about lock screen wallpapers.</li>
                <li>Ask about inner pocket contents.</li>
                <li>Meet only in <strong>Public Areas</strong>.</li>
              </ul>
            </div>

            {/* Prevention Tips */}
            <div className="guideline-card-compact">
              <div className="card-icon">🛡️</div>
              <h3>Prevention Tips</h3>
              <ul className="step-list">
                <li>Label items with Roll Number.</li>
                <li>Use distinctive tags or cases.</li>
                <li>Zip your pockets in the library.</li>
                <li>Don't leave items unattended.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'contact' && (
        <div className="contact-wrapper animate-fade-in" style={{ animationDelay: '0.15s' }}>
          <div className="contact-container">
            {/* Contact Sidebar */}
            <div className="contact-sidebar">
              <div className="sidebar-section">
                <h4>📞 Support Desk</h4>
                <p>Available Mon - Fri</p>
                <p className="contact-detail">9:00 AM - 5:00 PM</p>
              </div>
              <div className="sidebar-section">
                <h4>📧 Email Us</h4>
                <p className="contact-detail">support@campustrace.edu</p>
              </div>
              <div className="sidebar-section highlight">
                <h4>⚡ Quick Response</h4>
                <p>We typically respond within 24 hours to all student queries.</p>
              </div>
              <div className="sidebar-section">
                <h4>🔒 Stored Securely</h4>
                <p className="contact-powered">CampusTrace Portal</p>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '4px' }}>Submissions go directly to the campus admin dashboard.</p>
              </div>
            </div>

            {/* Form Section */}
            <div className="contact-form-section">
              <h3 className="contact-title">Submit a Complaint or Support Request</h3>
              <p className="contact-subtitle">Your submission is saved in the database and tracked by administrators.</p>

              {submitted ? (
                <div className="submit-success-box animate-scale-in">
                  <span className="success-icon">✅</span>
                  <h4>Report Submitted Successfully!</h4>
                  <p>Your report has been saved for administrator review. You can track its status below.</p>
                  <button className="btn-secondary" onClick={() => setSubmitted(false)}>
                    Submit Another Report
                  </button>
                </div>
              ) : (
                <form className="contact-form-layout" onSubmit={handleSubmitContact}>
                  {error && <div className="form-error-alert">{error}</div>}

                  <div className="form-row">
                    <div className="form-group flex-1">
                      <label className="input-label">Student Name</label>
                      <input
                        type="text"
                        className="input-field"
                        value={profile?.name || user?.rollNumber || ''}
                        disabled
                        style={{ opacity: 0.75 }}
                      />
                    </div>
                    <div className="form-group flex-1">
                      <label className="input-label">Roll Number</label>
                      <input
                        type="text"
                        className="input-field"
                        value={user?.rollNumber || ''}
                        disabled
                        style={{ opacity: 0.75 }}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="input-label">Category *</label>
                    <select className="input-field" value={category} onChange={(e) => setCategory(e.target.value)}>
                      <option value="general">General Support</option>
                      <option value="complaint">Campus Complaint</option>
                      <option value="hostel_issue">Hostel Issue</option>
                      <option value="moderation">Content / Conduct Report</option>
                      <option value="bug">Technical Bug</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="input-label">Subject *</label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="e.g., Hostel maintenance or chat issue"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      maxLength={150}
                    />
                  </div>

                  <div className="form-group">
                    <label className="input-label">Description *</label>
                    <textarea
                      className="input-field textarea"
                      placeholder="Tell us what happened..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      rows={4}
                      maxLength={2000}
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn-primary full-width-btn"
                    disabled={sending}
                  >
                    {sending ? (
                      <span className="sending-state">
                        <span className="sending-spinner"></span>
                        Submitting...
                      </span>
                    ) : (
                      <span>📩 Submit to Administration</span>
                    )}
                  </button>
                </form>
              )}

              <div style={{ marginTop: '2rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border-secondary)' }}>
                <h4 style={{ marginBottom: '0.75rem' }}>📋 My Submitted Reports ({myComplaints.length})</h4>
                {loadingComplaints ? (
                  <p style={{ color: 'var(--text-muted)' }}>Loading your reports...</p>
                ) : myComplaints.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>No reports submitted yet.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {myComplaints.map((c) => (
                      <div
                        key={c.id}
                        style={{
                          padding: '0.85rem 1rem',
                          borderRadius: '10px',
                          border: '1px solid var(--border-secondary)',
                          background: 'var(--bg-tertiary)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <strong>{c.subject}</strong>
                          <span className={`claim-pill claim-${c.status === 'resolved' ? 'approved' : c.status === 'dismissed' ? 'rejected' : 'pending'}`}>
                            {c.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p style={{ margin: '0.35rem 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>{c.message}</p>
                        {c.adminNote && (
                          <p style={{ margin: '0.3rem 0', fontSize: '0.82rem', color: 'var(--primary-dark)' }}>
                            <strong>Admin Note:</strong> {c.adminNote}
                          </p>
                        )}
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {c.category.replace('_', ' ')} · {formatDate(c.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HelpSupportPage;
