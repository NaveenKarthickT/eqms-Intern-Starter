import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { KeyIcon, LockIcon, ShieldCheckIcon, UserIcon } from '../components/Icons.jsx';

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
    <div className="card narrow">
      <div className="row" style={{ gap: 12 }}>
        <span className="brand-mark">
          <ShieldCheckIcon size={19} />
        </span>
        <div>
          <h1 style={{ margin: 0, fontSize: 20 }}>eQMS Portal Sign In</h1>
          <p className="muted small" style={{ margin: 0 }}>Regulated Quality &amp; Risk Management</p>
        </div>
      </div>

      <form className="stack" onSubmit={onSubmit}>
        <label>
          <span className="row" style={{ gap: 5 }}><UserIcon size={13} /> Account Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            placeholder="author@eqms.local"
            required
          />
        </label>
        <label>
          <span className="row" style={{ gap: 5 }}><KeyIcon size={13} /> Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <div className="callout callout-danger" role="alert">
            <LockIcon size={15} />
            <span>{error}</span>
          </div>
        )}
        <button type="submit" disabled={busy}>
          <LockIcon size={14} />
          {busy ? 'Authenticating…' : 'Sign in'}
        </button>
      </form>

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
              <div className="small muted" style={{ fontWeight: 700, marginBottom: 4 }}>Track A (Doc Control &amp; CAPA)</div>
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
              <div className="small muted" style={{ fontWeight: 700, marginBottom: 4 }}>Track B (Risk Register) &amp; Admin</div>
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
    </div>
  );
}
