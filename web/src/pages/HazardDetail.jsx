import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import AuditLogTable from '../components/AuditLogTable.jsx';
import ESignModal from '../components/ESignModal.jsx';
import {
  ActivityIcon,
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  EyeIcon,
  InfoIcon,
  LayersIcon,
  PenIcon,
  PlusIcon,
  ShieldCheckIcon,
  SlidersIcon,
  XCircleIcon,
} from '../components/Icons.jsx';

export default function HazardDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [hazard, setHazard] = useState(null);
  const [matrix, setMatrix] = useState(null);
  const [activeTab, setActiveTab] = useState('controls');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showCloseModal, setShowCloseModal] = useState(false);

  const [resSev, setResSev] = useState('');
  const [resProb, setResProb] = useState('');

  const [ctrlDesc, setCtrlDesc] = useState('');
  const [ctrlType, setCtrlType] = useState('design');
  const [ctrlTestId, setCtrlTestId] = useState('');

  async function load() {
    setError('');
    try {
      const [data, matrixData] = await Promise.all([
        api.get(`/api/risks/hazards/${id}`),
        api.get('/api/risks/matrix'),
      ]);
      setHazard(data);
      setMatrix(matrixData);
      setResSev(data.residual_severity ?? '');
      setResProb(data.residual_probability ?? '');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  if (!hazard) {
    return (
      <div className="card">
        {error ? <div className="callout callout-danger">{error}</div> : <p className="muted">Loading…</p>}
      </div>
    );
  }

  const isClosed = hazard.status === 'Closed';
  const isViewer = user.role === 'viewer';
  const canEdit = ['risk_engineer', 'admin'].includes(user.role) && !isClosed;
  const canVerify = ['risk_engineer', 'reviewer', 'admin'].includes(user.role) && !isClosed;
  const canCloseRole = ['reviewer', 'admin'].includes(user.role) && !isClosed;

  const hasControls = hazard.controls.length > 0;
  const allControlsPass = hasControls && hazard.controls.every((c) => c.result === 'Pass');
  const residualAcceptable = hazard.residual_risk?.code === 'A';

  async function onSaveResidual(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const updated = await api.patch(`/api/risks/hazards/${hazard.id}`, {
        residual_severity: Number(resSev),
        residual_probability: Number(resProb),
      });
      setHazard(updated);
      setNotice('Residual risk score updated.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function onAddControl(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const updated = await api.post(`/api/risks/hazards/${hazard.id}/controls`, {
        description: ctrlDesc,
        type: ctrlType,
        verification_test_id: ctrlTestId,
      });
      setHazard(updated);
      setCtrlDesc('');
      setCtrlTestId('');
      setNotice('Risk control added.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function onVerifyControl(controlId, resultValue) {
    setError('');
    setNotice('');
    try {
      const updated = await api.patch(`/api/risks/controls/${controlId}`, {
        result: resultValue || null,
      });
      setHazard(updated);
      setNotice('Control verification updated.');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      {isViewer && (
        <div className="callout callout-info" style={{ marginBottom: 16 }}>
          <EyeIcon size={16} />
          <span><strong>Read-Only Mode (viewer):</strong> Controls and closure actions are disabled for this role.</span>
        </div>
      )}

      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Link to="/risks" className="row small" style={{ gap: 4 }}>
            <ArrowLeftIcon size={14} /> Back to Risk Register
          </Link>
          <StatusBadge value={hazard.status} />
        </div>

        <div className="row" style={{ gap: 12 }}>
          <span className="icon-badge amber"><AlertTriangleIcon size={18} /></span>
          <div>
            <h1 style={{ margin: 0, fontSize: 21 }}>{hazard.code}: {hazard.hazard}</h1>
            <p className="muted small" style={{ margin: '2px 0 0 0' }}>
              Device: {hazard.device_code} · {hazard.device_name}
            </p>
          </div>
        </div>

        <div className="meta-grid">
          <div className="meta-box">
            <div className="meta-box-label"><LayersIcon size={12} /> Category</div>
            <div className="meta-box-value">{hazard.category}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><AlertTriangleIcon size={12} /> Potential Harm</div>
            <div className="meta-box-value">{hazard.harm}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><InfoIcon size={12} /> Sequence of Events</div>
            <div className="small">{hazard.sequence_of_events}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><InfoIcon size={12} /> Hazardous Situation</div>
            <div className="small">{hazard.hazardous_situation}</div>
          </div>
        </div>

        <div className="compare-grid">
          <div className="compare-box stack" style={{ gap: 6 }}>
            <div className="stat-label">Before Mitigation (Initial Risk)</div>
            <div className="row">
              <strong>S{hazard.initial_severity} × P{hazard.initial_probability}</strong>
              <StatusBadge value={hazard.initial_risk.level} />
            </div>
          </div>
          <div className="compare-box stack" style={{ gap: 6 }}>
            <div className="stat-label">After Mitigation (Residual Risk)</div>
            <div className="row">
              {hazard.residual_risk ? (
                <>
                  <strong>S{hazard.residual_severity} × P{hazard.residual_probability}</strong>
                  <StatusBadge value={hazard.residual_risk.level} />
                </>
              ) : (
                <span className="muted small">Not assessed yet</span>
              )}
            </div>
          </div>
        </div>

        <div className={`callout ${hazard.closure_eligibility.can_close ? 'callout-ok' : 'callout-warn'}`} style={{ flexDirection: 'column', gap: 6 }}>
          <div className="row" style={{ gap: 8 }}>
            {hazard.closure_eligibility.can_close ? <CheckCircleIcon size={16} /> : <AlertTriangleIcon size={16} />}
            <strong>ISO 14971 Closure Gate Checklist</strong>
          </div>
          <div className="gate-list">
            <div className="gate-item">
              {hasControls ? <CheckCircleIcon size={15} className="success" /> : <XCircleIcon size={15} className="error" />}
              <span>At least one mitigation control logged ({hazard.controls.length} present)</span>
            </div>
            <div className="gate-item">
              {allControlsPass ? <CheckCircleIcon size={15} className="success" /> : <XCircleIcon size={15} className="error" />}
              <span>All controls verified with result = Pass</span>
            </div>
            <div className="gate-item">
              {residualAcceptable ? <CheckCircleIcon size={15} className="success" /> : <XCircleIcon size={15} className="error" />}
              <span>Residual risk evaluated and Acceptable on 5×5 matrix</span>
            </div>
          </div>
        </div>

        {hazard.closed_by_name && (
          <div className="callout callout-ok">
            <CheckCircleIcon size={16} />
            <span>Closed by <strong>{hazard.closed_by_name}</strong> on {new Date(hazard.closed_at).toLocaleString()}</span>
          </div>
        )}

        {canCloseRole && (
          <div>
            <button
              disabled={!hazard.closure_eligibility.can_close}
              onClick={() => setShowCloseModal(true)}
            >
              <CheckCircleIcon size={14} /> Close Hazard (E-Sign)
            </button>
          </div>
        )}

        {error && <div className="callout callout-danger">{error}</div>}
        {notice && <div className="callout callout-ok"><CheckCircleIcon size={16} /><span>{notice}</span></div>}
      </div>

      {matrix && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                <span className="icon-badge blue"><SlidersIcon size={16} /></span>
                {hazard.code} Individual Risk Matrix (5×5)
              </h2>
              <p className="muted small" style={{ margin: '4px 0 0 0' }}>
                <strong>A</strong> = Acceptable · <strong>N</strong> = Not acceptable · Highlighted cells show this hazard&apos;s risk position before and after mitigation.
              </p>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <span className="matrix-pin matrix-pin-initial">
                Initial: S{hazard.initial_severity} × P{hazard.initial_probability}
              </span>
              {hazard.residual_risk ? (
                <span className="matrix-pin matrix-pin-residual">
                  Residual: S{hazard.residual_severity} × P{hazard.residual_probability}
                </span>
              ) : (
                <span className="badge badge-muted">Residual: Not assessed</span>
              )}
            </div>
          </div>

          <div className="table-wrap">
            <table className="matrix-table">
              <thead>
                <tr>
                  <th>Severity \ Probability</th>
                  {matrix.probability.map((p) => (
                    <th key={p.level} title={p.description}>{p.level}. {p.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.severity.map((s, sIdx) => (
                  <tr key={s.level}>
                    <th title={s.description}>{s.level}. {s.name}</th>
                    {matrix.matrix[sIdx].map((cell, pIdx) => {
                      const prob = pIdx + 1;
                      const isInitial =
                        hazard.initial_severity === s.level && hazard.initial_probability === prob;
                      const isResidual =
                        hazard.residual_severity === s.level && hazard.residual_probability === prob;
                      const cellHighlight =
                        isInitial && isResidual
                          ? ' matrix-cell-both'
                          : isResidual
                          ? ' matrix-cell-residual'
                          : isInitial
                          ? ' matrix-cell-initial'
                          : '';

                      return (
                        <td key={pIdx} className={`matrix-${cell}${cellHighlight}`}>
                          <div>{cell}</div>
                          {isInitial && (
                            <div className="matrix-pin matrix-pin-initial">Initial</div>
                          )}
                          {isResidual && (
                            <div className="matrix-pin matrix-pin-residual">Residual</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn${activeTab === 'controls' ? ' active' : ''}`}
          onClick={() => setActiveTab('controls')}
        >
          <ShieldCheckIcon size={15} />
          Controls &amp; Verification
          <span className="tab-count">{hazard.controls.length}</span>
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'audit' ? ' active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          <ActivityIcon size={15} />
          Audit Trail
          <span className="tab-count">{hazard.audit_logs.length}</span>
        </button>
      </div>

      {activeTab === 'controls' && (
        <>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <span className="icon-badge slate"><ShieldCheckIcon size={16} /></span>
                Risk Mitigation Controls
              </h2>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Description</th>
                    <th>Verification Test</th>
                    <th>Result</th>
                    {canVerify && <th>Update Result</th>}
                  </tr>
                </thead>
                <tbody>
                  {hazard.controls.length === 0 ? (
                    <tr>
                      <td colSpan={canVerify ? 5 : 4}>
                        <div className="empty-state">
                          <ShieldCheckIcon size={22} />
                          <span>No risk controls added yet.</span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    hazard.controls.map((c) => (
                      <tr key={c.id}>
                        <td><span className="badge badge-muted">{c.type}</span></td>
                        <td>{c.description}</td>
                        <td className="small">{c.verification_test_id}</td>
                        <td><StatusBadge value={c.result} /></td>
                        {canVerify && (
                          <td>
                            <select
                              value={c.result || ''}
                              onChange={(e) => onVerifyControl(c.id, e.target.value)}
                            >
                              <option value="">Pending</option>
                              <option value="Pass">Pass</option>
                              <option value="Fail">Fail</option>
                            </select>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {canEdit && (
            <div className="grid-2">
              <form className="form-box stack" onSubmit={onSaveResidual}>
                <div className="card-header" style={{ marginBottom: 4 }}>
                  <h2 className="card-title">
                    <span className="icon-badge blue"><PenIcon size={16} /></span>
                    Residual Risk Assessment
                  </h2>
                </div>
                <label>
                  Residual Severity (1–5)
                  <input type="number" min={1} max={5} value={resSev} onChange={(e) => setResSev(e.target.value)} required />
                </label>
                <label>
                  Residual Probability (1–5)
                  <input type="number" min={1} max={5} value={resProb} onChange={(e) => setResProb(e.target.value)} required />
                </label>
                <div>
                  <button type="submit"><PenIcon size={14} /> Save Residual Risk</button>
                </div>
              </form>

              <form className="form-box stack" onSubmit={onAddControl}>
                <div className="card-header" style={{ marginBottom: 4 }}>
                  <h2 className="card-title">
                    <span className="icon-badge blue"><PlusIcon size={16} /></span>
                    Add Risk Control
                  </h2>
                </div>
                <div className="grid-2">
                  <label>
                    Control Type
                    <select value={ctrlType} onChange={(e) => setCtrlType(e.target.value)}>
                      <option value="design">design</option>
                      <option value="protective">protective</option>
                      <option value="information">information</option>
                    </select>
                  </label>
                  <label>
                    Verification Test ID
                    <input value={ctrlTestId} onChange={(e) => setCtrlTestId(e.target.value)} placeholder="TC-15 ..." required />
                  </label>
                </div>
                <label>
                  Description
                  <input value={ctrlDesc} onChange={(e) => setCtrlDesc(e.target.value)} required />
                </label>
                <div>
                  <button type="submit"><PlusIcon size={14} /> Add Control</button>
                </div>
              </form>
            </div>
          )}
        </>
      )}

      {activeTab === 'audit' && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="icon-badge slate"><ActivityIcon size={16} /></span>
              Immutable Audit Trail
            </h2>
            <span className="badge badge-muted">{hazard.audit_logs.length} Events</span>
          </div>
          <AuditLogTable logs={hazard.audit_logs} />
        </div>
      )}

      {showCloseModal && (
        <ESignModal
          title={`Electronic Signature - Close ${hazard.code}`}
          summaryRows={[
            { label: 'Hazard', value: `${hazard.code} - ${hazard.hazard}` },
            { label: 'Residual Risk', value: `S${hazard.residual_severity} × P${hazard.residual_probability} (${hazard.residual_risk?.level})` },
            { label: 'Action Meaning', value: 'Closure - All controls verified Pass and residual risk accepted' },
          ]}
          confirmLabel="Sign & Close Hazard"
          onCancel={() => setShowCloseModal(false)}
          onConfirm={async (password, comment) => {
            const updated = await api.post(`/api/risks/hazards/${hazard.id}/close`, { password, comment });
            setHazard(updated);
            setNotice(`${hazard.code} closed with electronic signature.`);
            setShowCloseModal(false);
          }}
        />
      )}
    </>
  );
}
