import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import AuditLogTable from '../components/AuditLogTable.jsx';
import ESignModal from '../components/ESignModal.jsx';
import {
  ActivityIcon,
  ArrowLeftIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClipboardCheckIcon,
  InfoIcon,
  PenIcon,
  UserIcon,
} from '../components/Icons.jsx';

const STAGES = ['Open', 'Root cause found', 'Closed'];

export default function CapaDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [capa, setCapa] = useState(null);
  const [activeTab, setActiveTab] = useState('investigation');
  const [rootCause, setRootCause] = useState('');
  const [actionText, setActionText] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCloseModal, setShowCloseModal] = useState(false);

  async function load() {
    setError('');
    try {
      const data = await api.get(`/api/capas/${id}`);
      setCapa(data);
      setRootCause(data.root_cause || '');
      setActionText(data.action || '');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  if (!capa) {
    return (
      <div className="card">
        {error ? <div className="callout callout-danger">{error}</div> : <p className="muted">Loading…</p>}
      </div>
    );
  }

  const canManage = ['quality_manager', 'admin'].includes(user.role);
  const isClosed = capa.status === 'Closed';
  const canClose = canManage && capa.status === 'Root cause found' && Boolean(capa.root_cause?.trim()) && Boolean(capa.action?.trim());
  const currentIdx = STAGES.indexOf(capa.status);

  async function onSaveInvestigation(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const updated = await api.patch(`/api/capas/${capa.id}`, {
        root_cause: rootCause,
        action: actionText,
      });
      setCapa(updated);
      setNotice('Investigation saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Link to="/capas" className="row small" style={{ gap: 4 }}>
            <ArrowLeftIcon size={14} /> Back to CAPAs
          </Link>
          <div className="stepper">
            {STAGES.map((stage, idx) => (
              <span
                key={stage}
                className={`step-pill${idx < currentIdx ? ' done' : idx === currentIdx ? ' active' : ''}`}
              >
                {idx < currentIdx && <CheckCircleIcon size={12} />}
                {idx + 1}. {stage}
              </span>
            ))}
          </div>
        </div>

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row" style={{ gap: 12 }}>
            <span className="icon-badge green"><ClipboardCheckIcon size={18} /></span>
            <div>
              <h1 style={{ margin: 0, fontSize: 21 }}>{capa.number}: {capa.title}</h1>
              <p className="muted small" style={{ margin: '2px 0 0 0' }}>{capa.description}</p>
            </div>
          </div>
          <StatusBadge value={capa.status} />
        </div>

        <div className="meta-grid">
          <div className="meta-box">
            <div className="meta-box-label"><InfoIcon size={12} /> Source</div>
            <div className="meta-box-value">{capa.source}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><UserIcon size={12} /> Owner</div>
            <div className="meta-box-value">{capa.owner_name}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><UserIcon size={12} /> Raised By</div>
            <div className="meta-box-value">{capa.raised_by_name}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><CalendarIcon size={12} /> Due Date</div>
            <div className="meta-box-value">{String(capa.due_date).slice(0, 10)}</div>
          </div>
        </div>

        {capa.closed_by_name && (
          <div className="callout callout-ok">
            <CheckCircleIcon size={16} />
            <span>Closed by <strong>{capa.closed_by_name}</strong> on {new Date(capa.closed_at).toLocaleString()}</span>
          </div>
        )}
        {error && <div className="callout callout-danger">{error}</div>}
        {notice && <div className="callout callout-ok"><CheckCircleIcon size={16} /><span>{notice}</span></div>}
      </div>

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn${activeTab === 'investigation' ? ' active' : ''}`}
          onClick={() => setActiveTab('investigation')}
        >
          <PenIcon size={15} />
          Investigation &amp; Action Plan
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'audit' ? ' active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          <ActivityIcon size={15} />
          Audit Trail
          <span className="tab-count">{capa.audit_logs.length}</span>
        </button>
      </div>

      {activeTab === 'investigation' && (
        <form className="card stack" onSubmit={onSaveInvestigation}>
          <div className="card-header" style={{ marginBottom: 4 }}>
            <h2 className="card-title">
              <span className="icon-badge blue"><ClipboardCheckIcon size={16} /></span>
              Investigation &amp; Corrective Action
            </h2>
            {!canManage && <span className="badge badge-muted">Quality Manager Sign-Off Required</span>}
          </div>
          <label>
            Root Cause
            <textarea
              rows={3}
              value={rootCause}
              onChange={(e) => setRootCause(e.target.value)}
              disabled={!canManage || isClosed}
              placeholder="Document root cause to advance from Open to Root cause found"
            />
          </label>
          <label>
            Corrective / Preventive Action
            <textarea
              rows={3}
              value={actionText}
              onChange={(e) => setActionText(e.target.value)}
              disabled={!canManage || isClosed}
              placeholder="Required before closing CAPA"
            />
          </label>
          {canManage && !isClosed && (
            <div className="row">
              <button type="submit"><PenIcon size={14} /> Save Investigation</button>
              <button
                type="button"
                disabled={!canClose}
                title={!canClose ? 'Both root cause and action must be saved before closing' : ''}
                onClick={() => setShowCloseModal(true)}
              >
                <CheckCircleIcon size={14} /> Verify &amp; Close (E-Sign)
              </button>
            </div>
          )}
        </form>
      )}

      {activeTab === 'audit' && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="icon-badge slate"><ActivityIcon size={16} /></span>
              Immutable Audit Trail
            </h2>
            <span className="badge badge-muted">{capa.audit_logs.length} Events</span>
          </div>
          <AuditLogTable logs={capa.audit_logs} />
        </div>
      )}

      {showCloseModal && (
        <ESignModal
          title={`Electronic Signature - Close ${capa.number}`}
          summaryRows={[
            { label: 'CAPA', value: `${capa.number} - ${capa.title}` },
            { label: 'Root Cause', value: capa.root_cause },
            { label: 'Action', value: capa.action },
          ]}
          confirmLabel="Sign & Close CAPA"
          onCancel={() => setShowCloseModal(false)}
          onConfirm={async (password, comment) => {
            const updated = await api.post(`/api/capas/${capa.id}/close`, { password, comment });
            setCapa(updated);
            setNotice(`${capa.number} closed with electronic signature.`);
            setShowCloseModal(false);
          }}
        />
      )}
    </>
  );
}
