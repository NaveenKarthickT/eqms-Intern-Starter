import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import {
  AlertTriangleIcon,
  ClipboardCheckIcon,
  EyeIcon,
  EyeOffIcon,
  FileTextIcon,
  KeyIcon,
  LockIcon,
  ShieldCheckIcon,
  UserIcon,
} from '../components/Icons.jsx';

const DEV_TRACK_A = [
  { label: 'Author', email: 'author@eqms.local' },
  { label: 'Author 2', email: 'author2@eqms.local' },
  { label: 'Approver', email: 'approver@eqms.local' },
  { label: 'Quality Mgr', email: 'qm@eqms.local' },
];

const DEV_TRACK_B = [
  { label: 'Risk Eng', email: 'engineer@eqms.local' },
  { label: 'Reviewer', email: 'reviewer@eqms.local' },
  { label: 'Viewer', email: 'viewer@eqms.local' },
  { label: 'Admin (A+B)', email: 'admin@eqms.local' },
];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    setBusy(true);
    try {
      await login(email.trim(), password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <section className="login-hero">
        <div className="stack" style={{ gap: 20 }}>
          <div className="row" style={{ gap: 12 }}>
            <span className="login-hero-mark">
              <ShieldCheckIcon size={22} />
            </span>
            <div>
              <div style={{ fontWeight: 800, fontSize: 19, letterSpacing: '-0.02em' }}>
                eQMS Portal
              </div>
              <div style={{ fontSize: 12.5, color: '#cbd5e1' }}>
                Electronic Quality Management System
              </div>
            </div>
          </div>

          <div>
            <h1 style={{ margin: '0 0 8px 0', fontSize: 24, lineHeight: 1.2, letterSpacing: '-0.02em' }}>
              Regulated Quality &amp; Risk Workspace
            </h1>
            <p style={{ margin: 0, fontSize: 13.5, color: '#cbd5e1', lineHeight: 1.55 }}>
              Role-enforced workflows with immutable audit trails, server-side state validation,
              and password-verified electronic signatures.
            </p>
          </div>

          <div className="login-feature-list">
            <div className="login-feature">
              <span className="login-feature-icon">
                <FileTextIcon size={16} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>Document Control</div>
                <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                  Versioned SOPs &amp; Forms with self-approval protection
                </div>
              </div>
            </div>

            <div className="login-feature">
              <span className="login-feature-icon">
                <ClipboardCheckIcon size={16} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>CAPA Management</div>
                <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                  Root-cause &amp; action gates before e-signed closure
                </div>
              </div>
            </div>

            <div className="login-feature">
              <span className="login-feature-icon">
                <AlertTriangleIcon size={16} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>Risk Register</div>
                <div style={{ fontSize: 12, color: '#cbd5e1' }}>
                  ISO 14971 5×5 matrix scoring &amp; control verification
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="login-compliance-pill">
          <LockIcon size={13} />
          <span>21 CFR Part 11 · ISO 13485 · ISO 14971</span>
        </div>
      </section>

      <section className="login-panel">
        <div>
          <span className="badge badge-info">Authorized Access Only</span>
          <h2 style={{ margin: '10px 0 4px 0', fontSize: 22, letterSpacing: '-0.015em' }}>
            Sign in to your account
          </h2>
          <p className="muted small" style={{ margin: 0 }}>
            Enter your assigned Track A, Track B, or Admin credentials.
          </p>
        </div>

        <form className="stack" onSubmit={onSubmit} style={{ gap: 14 }}>
          <label>
            Account Email
            <div className="input-wrap">
              <UserIcon size={15} className="input-leading" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                placeholder="name@eqms.local"
                required
                autoFocus
              />
            </div>
          </label>

          <label>
            Password
            <div className="input-wrap">
              <KeyIcon size={15} className="input-leading" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="Enter your password"
                required
              />
              <button
                type="button"
                className="input-trailing-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
              </button>
            </div>
          </label>

          {error && (
            <div className="callout callout-danger" role="alert">
              <LockIcon size={15} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="login-submit-btn" disabled={busy}>
            <LockIcon size={15} />
            {busy ? 'Authenticating…' : 'Sign in'}
          </button>
        </form>

        <div className="login-track-box">
          <div style={{ fontWeight: 700, color: 'var(--text)' }}>Workspace Separation</div>
          <div className="muted">
            <strong>Track A:</strong> Author, Approver, Quality Manager (Document Control &amp; CAPA)
          </div>
          <div className="muted">
            <strong>Track B:</strong> Risk Engineer, Reviewer, Viewer (Device Risk Register)
          </div>
        </div>

        {import.meta.env.DEV && (
          <details style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <summary className="small muted" style={{ cursor: 'pointer', fontWeight: 600 }}>
              Seed Role Reference (local dev only)
            </summary>
            <div className="stack" style={{ marginTop: 10, gap: 8 }}>
              <p className="muted small" style={{ margin: 0 }}>
                Local seed accounts use the password in <code>README.md</code>. Select a role to fill its email:
              </p>
              <div>
                <div className="small muted" style={{ fontWeight: 700, marginBottom: 4 }}>
                  Track A (Doc Control &amp; CAPA)
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {DEV_TRACK_A.map((u) => (
                    <button
                      key={u.email}
                      type="button"
                      className="demo-chip"
                      onClick={() => {
                        setEmail(u.email);
                        setError('');
                      }}
                    >
                      {u.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="small muted" style={{ fontWeight: 700, marginBottom: 4 }}>
                  Track B (Risk Register) &amp; Admin
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {DEV_TRACK_B.map((u) => (
                    <button
                      key={u.email}
                      type="button"
                      className="demo-chip"
                      onClick={() => {
                        setEmail(u.email);
                        setError('');
                      }}
                    >
                      {u.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
