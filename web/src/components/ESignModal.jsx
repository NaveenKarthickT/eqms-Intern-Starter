import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { CloseIcon, KeyIcon, LockIcon, PenIcon, ShieldCheckIcon } from './Icons.jsx';

export default function ESignModal({
  title,
  summaryRows = [],
  confirmLabel = 'Sign & Confirm',
  onConfirm,
  onCancel,
}) {
  const { user } = useAuth();
  const [password, setPassword] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onConfirm(password, comment);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="modal stack" onSubmit={handleSubmit}>
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div className="row" style={{ gap: 10 }}>
            <span className="icon-badge blue">
              <ShieldCheckIcon size={18} />
            </span>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>{title}</h2>
              <span className="muted small">21 CFR Part 11 · ISO 13485 Attestation</span>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close modal">
            <CloseIcon size={18} />
          </button>
        </div>

        <p className="muted small" style={{ margin: 0 }}>
          Re-entering your password constitutes a legally binding electronic signature equivalent to your handwritten signature.
        </p>

        <div className="modal-summary">
          <div className="row" style={{ gap: 6, fontWeight: 700, marginBottom: 2 }}>
            <LockIcon size={14} />
            <span>Signature Attestation Summary</span>
          </div>
          {summaryRows.map((row) => (
            <div key={row.label} className="modal-summary-row">
              <span className="muted">{row.label}:</span>
              <span><strong>{row.value}</strong></span>
            </div>
          ))}
          {user && (
            <div className="modal-summary-row">
              <span className="muted">Signer:</span>
              <span>{user.name} ({user.email} · {user.role})</span>
            </div>
          )}
        </div>

        <label>
          <span className="row" style={{ gap: 5 }}><KeyIcon size={13} /> Account Password *</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Re-enter your password"
            required
            autoFocus
          />
        </label>

        <label>
          Review Comments / Signature Meaning (optional)
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Reason / verification note"
          />
        </label>

        {error && (
          <div className="callout callout-danger" role="alert">
            <LockIcon size={15} />
            <span>{error}</span>
          </div>
        )}

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
          <button type="submit" disabled={busy}>
            <PenIcon size={14} />
            {busy ? 'Signing…' : confirmLabel}
          </button>
          <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
