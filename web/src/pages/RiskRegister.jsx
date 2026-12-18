import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  CpuIcon,
  EyeIcon,
  LayersIcon,
  PenIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
  SlidersIcon,
  XCircleIcon,
} from '../components/Icons.jsx';

const STATUS_TABS = [
  { value: '', label: 'All Hazards', Icon: LayersIcon },
  { value: 'Open', label: 'Open', Icon: ClockIcon },
  { value: 'In review', label: 'In Review', Icon: EyeIcon },
  { value: 'Closed', label: 'Closed', Icon: CheckCircleIcon },
];

const VIEW_TITLE = {
  risk_engineer: 'Device Risk Register (Risk Engineer View)',
  reviewer: 'Device Risk Register (Reviewer View)',
  viewer: 'Device Risk Register (Read-Only Viewer)',
  admin: 'Device Risk Register (Admin View)',
};

export default function RiskRegister() {
  const { user } = useAuth();
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [matrix, setMatrix] = useState(null);
  const [pageTab, setPageTab] = useState('hazards');
  const [matrixMode, setMatrixMode] = useState('initial');
  const [hazards, setHazards] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [riskLevelFilter, setRiskLevelFilter] = useState('');
  const [mitigationFilter, setMitigationFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [devCode, setDevCode] = useState('');
  const [devName, setDevName] = useState('');
  const [devClass, setDevClass] = useState('IIa');
  const [devIntendedUse, setDevIntendedUse] = useState('');
  const [devBusy, setDevBusy] = useState(false);

  const [code, setCode] = useState('');
  const [category, setCategory] = useState('Electrical energy');
  const [hazardText, setHazardText] = useState('');
  const [sequence, setSequence] = useState('');
  const [situation, setSituation] = useState('');
  const [harm, setHarm] = useState('');
  const [initSev, setInitSev] = useState(3);
  const [initProb, setInitProb] = useState(3);
  const [busy, setBusy] = useState(false);

  const canCreate = ['risk_engineer', 'admin'].includes(user.role);
  const isAdmin = user.role === 'admin';
  const isViewer = user.role === 'viewer';

  async function load(overrideDeviceId) {
    setError('');
    try {
      const [devList, matrixData] = await Promise.all([
        api.get('/api/risks/devices'),
        api.get('/api/risks/matrix'),
      ]);
      setDevices(devList);
      setMatrix(matrixData);

      const activeId =
        overrideDeviceId !== undefined
          ? overrideDeviceId
          : selectedDeviceId || (devList[0] ? String(devList[0].id) : '');
      if (!selectedDeviceId && activeId) {
        setSelectedDeviceId(activeId);
      }

      const qs = new URLSearchParams();
      if (activeId) qs.set('device_id', activeId);
      if (statusFilter) qs.set('status', statusFilter);
      if (riskLevelFilter) qs.set('risk_level', riskLevelFilter);
      if (mitigationFilter) qs.set('mitigation_state', mitigationFilter);
      if (search.trim()) qs.set('search', search.trim());
      const queryStr = qs.toString() ? `?${qs.toString()}` : '';

      setHazards(await api.get(`/api/risks/hazards${queryStr}`));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [selectedDeviceId, statusFilter, riskLevelFilter, mitigationFilter, search]);

  async function onCreateDevice(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setDevBusy(true);
    try {
      const created = await api.post('/api/risks/devices', {
        code: devCode,
        name: devName,
        device_class: devClass,
        intended_use: devIntendedUse,
      });
      setDevCode('');
      setDevName('');
      setDevClass('IIa');
      setDevIntendedUse('');
      setShowAddDevice(false);
      setSelectedDeviceId(String(created.id));
      setNotice(`Registered device ${created.code} (${created.name}).`);
      await load(String(created.id));
    } catch (err) {
      setError(err.message);
    } finally {
      setDevBusy(false);
    }
  }

  async function onCreate(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api.post('/api/risks/hazards', {
        device_id: selectedDeviceId ? Number(selectedDeviceId) : undefined,
        code,
        category,
        hazard: hazardText,
        sequence_of_events: sequence,
        hazardous_situation: situation,
        harm,
        initial_severity: Number(initSev),
        initial_probability: Number(initProb),
      });
      setCode('');
      setHazardText('');
      setSequence('');
      setSituation('');
      setHarm('');
      setShowCreate(false);
      setNotice('Hazard logged and scored against the 5×5 risk matrix.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const counts = {
    total: hazards.length,
    closed: hazards.filter((h) => h.status === 'Closed').length,
    residualOk: hazards.filter((h) => h.residual_risk?.code === 'A').length,
    initialUnacceptable: hazards.filter((h) => h.initial_risk?.code === 'N').length,
  };

  function cellHazardCount(sev, prob) {
    return hazards.filter((h) =>
      matrixMode === 'initial'
        ? h.initial_severity === sev && h.initial_probability === prob
        : h.residual_severity === sev && h.residual_probability === prob
    ).length;
  }

  const device = devices.find((d) => String(d.id) === String(selectedDeviceId)) || devices[0] || null;

  const previewCode = matrix?.matrix?.[Number(initSev) - 1]?.[Number(initProb) - 1];
  const previewLevel = previewCode === 'A' ? 'Acceptable' : previewCode === 'N' ? 'Not acceptable' : null;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{VIEW_TITLE[user.role] || 'Device Risk Register'}</h1>
          <p className="muted small" style={{ margin: '4px 0 0 0' }}>
            ISO 14971 Medical Device Hazard Analysis &amp; 5×5 Risk Matrix Scoring.
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {isAdmin && (
            <button
              type="button"
              className="secondary"
              onClick={() => setShowAddDevice((v) => !v)}
            >
              <CpuIcon size={15} />
              {showAddDevice ? 'Close Device Form' : 'Add Device'}
            </button>
          )}
          {canCreate && (
            <button type="button" onClick={() => setShowCreate((v) => !v)}>
              <PlusIcon size={15} />
              {showCreate ? 'Close Form' : 'Log New Hazard'}
            </button>
          )}
        </div>
      </div>

      {isViewer && (
        <div className="callout callout-info" style={{ marginBottom: 16 }}>
          <EyeIcon size={16} />
          <span>
            <strong>Read-Only Mode (viewer):</strong> You can inspect the device profile, risk matrix, hazards, controls, and audit logs. Mutations and sign-offs are restricted.
          </span>
        </div>
      )}

      {showAddDevice && isAdmin && (
        <form className="form-box stack" onSubmit={onCreateDevice}>
          <div className="card-header" style={{ marginBottom: 4 }}>
            <h2 className="card-title">
              <span className="icon-badge blue"><CpuIcon size={16} /></span>
              Register New Medical Device (Admin Only)
            </h2>
          </div>
          <div className="grid-3">
            <label>
              Device Code
              <input value={devCode} onChange={(e) => setDevCode(e.target.value)} placeholder="DEV-02" required />
            </label>
            <label>
              Device Name
              <input value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="Infusion Pump Model X1" required />
            </label>
            <label>
              Device Class
              <input value={devClass} onChange={(e) => setDevClass(e.target.value)} placeholder="IIb" required />
            </label>
          </div>
          <label>
            Intended Use
            <textarea
              rows={2}
              value={devIntendedUse}
              onChange={(e) => setDevIntendedUse(e.target.value)}
              placeholder="Describe clinical environment, target patient population, and primary function"
              required
            />
          </label>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={() => setShowAddDevice(false)}>Cancel</button>
            <button type="submit" disabled={devBusy}>
              <PlusIcon size={14} />
              {devBusy ? 'Registering…' : 'Register Device'}
            </button>
          </div>
        </form>
      )}

      {device && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="icon-badge blue"><CpuIcon size={17} /></span>
              Active Device Profile
            </h2>
            <div className="row" style={{ gap: 8 }}>
              {devices.length > 1 && (
                <select
                  aria-label="Select active device"
                  value={String(device.id)}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                >
                  {devices.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.code} — {d.name} ({d.hazard_count})
                    </option>
                  ))}
                </select>
              )}
              <span className="badge badge-info">{device.code}</span>
            </div>
          </div>
          <div className="meta-grid">
            <div className="meta-box">
              <div className="meta-box-label"><CpuIcon size={12} /> Device Name</div>
              <div className="meta-box-value">{device.name}</div>
            </div>
            <div className="meta-box">
              <div className="meta-box-label"><ShieldCheckIcon size={12} /> Risk Classification</div>
              <div className="meta-box-value">{device.device_class}</div>
            </div>
            <div className="meta-box" style={{ gridColumn: 'span 2' }}>
              <div className="meta-box-label"><LayersIcon size={12} /> Intended Use</div>
              <div className="small" style={{ color: 'var(--text)' }}>{device.intended_use}</div>
            </div>
          </div>
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-card accent-blue">
          <div className="stat-head">
            <span className="stat-label">Matching Hazards</span>
            <span className="icon-badge blue"><AlertTriangleIcon size={15} /></span>
          </div>
          <div className="stat-value blue">{counts.total}</div>
          <div className="muted small">Filtered register</div>
        </div>
        <div className="stat-card accent-red">
          <div className="stat-head">
            <span className="stat-label">Initial Not Acceptable</span>
            <span className="icon-badge red"><XCircleIcon size={15} /></span>
          </div>
          <div className="stat-value red">{counts.initialUnacceptable}</div>
          <div className="muted small">Mitigation required</div>
        </div>
        <div className="stat-card accent-green">
          <div className="stat-head">
            <span className="stat-label">Residual Acceptable</span>
            <span className="icon-badge green"><ShieldCheckIcon size={15} /></span>
          </div>
          <div className="stat-value green">{counts.residualOk}</div>
          <div className="muted small">Acceptable post-control</div>
        </div>
        <div className="stat-card accent-slate">
          <div className="stat-head">
            <span className="stat-label">Closed Hazards</span>
            <span className="icon-badge slate"><CheckCircleIcon size={15} /></span>
          </div>
          <div className="stat-value">{counts.closed}</div>
          <div className="muted small">Reviewer e-signed</div>
        </div>
      </div>

      {showCreate && canCreate && (
        <form className="form-box stack" onSubmit={onCreate}>
          <div className="card-header" style={{ marginBottom: 4 }}>
            <h2 className="card-title">
              <span className="icon-badge blue"><AlertTriangleIcon size={16} /></span>
              Log New Device Hazard / Failure Mode
            </h2>
          </div>
          <div className="grid-3">
            <label>
              Hazard Code
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="RSK-11" required />
            </label>
            <label>
              Category
              <input value={category} onChange={(e) => setCategory(e.target.value)} required />
            </label>
            <label>
              Harm
              <input value={harm} onChange={(e) => setHarm(e.target.value)} required />
            </label>
          </div>
          <label>
            Hazard Description
            <input value={hazardText} onChange={(e) => setHazardText(e.target.value)} required />
          </label>
          <div className="grid-2">
            <label>
              Sequence of Events
              <input value={sequence} onChange={(e) => setSequence(e.target.value)} required />
            </label>
            <label>
              Hazardous Situation
              <input value={situation} onChange={(e) => setSituation(e.target.value)} required />
            </label>
          </div>
          <div className="grid-3" style={{ alignItems: 'end' }}>
            <label>
              Initial Severity (S)
              <select value={initSev} onChange={(e) => setInitSev(Number(e.target.value))}>
                {(matrix?.severity || []).map((s) => (
                  <option key={s.level} value={s.level}>{s.level} - {s.name}</option>
                ))}
              </select>
            </label>
            <label>
              Initial Probability (P)
              <select value={initProb} onChange={(e) => setInitProb(Number(e.target.value))}>
                {(matrix?.probability || []).map((p) => (
                  <option key={p.level} value={p.level}>{p.level} - {p.name}</option>
                ))}
              </select>
            </label>
            <div className="meta-box">
              <div className="meta-box-label">Resulting Matrix Risk</div>
              {previewLevel && <StatusBadge value={previewLevel} />}
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={() => setShowCreate(false)}>Cancel</button>
            <button type="submit" disabled={busy}>
              <PlusIcon size={14} />
              {busy ? 'Adding…' : 'Add Hazard & Calculate Risk'}
            </button>
          </div>
        </form>
      )}

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn${pageTab === 'hazards' ? ' active' : ''}`}
          onClick={() => setPageTab('hazards')}
        >
          <AlertTriangleIcon size={15} />
          Hazards Register
          <span className="tab-count">{hazards.length}</span>
        </button>
        <button
          type="button"
          className={`tab-btn${pageTab === 'matrix' ? ' active' : ''}`}
          onClick={() => setPageTab('matrix')}
        >
          <SlidersIcon size={15} />
          5×5 Risk Matrix
        </button>
      </div>

      {pageTab === 'matrix' && matrix && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                <span className="icon-badge slate"><SlidersIcon size={16} /></span>
                5×5 Risk Acceptability Matrix (Fixed)
              </h2>
              <p className="muted small" style={{ margin: '4px 0 0 0' }}>
                <strong>A</strong> = Acceptable · <strong>N</strong> = Not acceptable · Counts in parentheses show hazards scored in each cell.
              </p>
            </div>
            <div className="tab-bar" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={`tab-btn${matrixMode === 'initial' ? ' active' : ''}`}
                onClick={() => setMatrixMode('initial')}
              >
                Initial Risk
              </button>
              <button
                type="button"
                className={`tab-btn${matrixMode === 'residual' ? ' active' : ''}`}
                onClick={() => setMatrixMode('residual')}
              >
                Residual Risk
              </button>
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
                      const n = cellHazardCount(s.level, pIdx + 1);
                      return (
                        <td key={pIdx} className={`matrix-${cell}`}>
                          {cell}{n > 0 ? ` (${n})` : ''}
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

      {pageTab === 'hazards' && (
        <div className="card stack">
          <div className="tab-bar" style={{ marginBottom: 4 }}>
            {STATUS_TABS.map(({ value, label, Icon }) => (
              <button
                key={value || 'all'}
                type="button"
                className={`tab-btn${statusFilter === value ? ' active' : ''}`}
                onClick={() => setStatusFilter(value)}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>

          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="search-box">
              <SearchIcon size={15} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, category, hazard, or harm…"
              />
            </div>
            <div className="row">
              <select value={riskLevelFilter} onChange={(e) => setRiskLevelFilter(e.target.value)}>
                <option value="">All risk levels</option>
                <option value="Acceptable">Acceptable</option>
                <option value="Not acceptable">Not acceptable</option>
              </select>
              <select value={mitigationFilter} onChange={(e) => setMitigationFilter(e.target.value)}>
                <option value="">All mitigation states</option>
                <option value="verified_pass">All controls Pass</option>
                <option value="has_fail">Has failed control</option>
                <option value="pending">Has pending verification</option>
                <option value="no_controls">No controls yet</option>
              </select>
            </div>
          </div>

          {error && <div className="callout callout-danger">{error}</div>}
          {notice && <div className="callout callout-ok"><CheckCircleIcon size={16} /><span>{notice}</span></div>}

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Hazard &amp; Harm</th>
                  <th>S × P</th>
                  <th>Before Mitigation</th>
                  <th>Residual Risk</th>
                  <th>Controls</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {hazards.length === 0 ? (
                  <tr>
                    <td colSpan={8}>
                      <div className="empty-state">
                        <AlertTriangleIcon size={22} />
                        <span>No matching hazards found.</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  hazards.map((h) => (
                    <tr key={h.id}>
                      <td>
                        <Link to={`/risks/hazards/${h.id}`}><strong>{h.code}</strong></Link>
                        <div className="small muted">{h.category}</div>
                      </td>
                      <td className="small">
                        <div><strong>{h.hazard}</strong></div>
                        <div className="muted">Harm: {h.harm}</div>
                      </td>
                      <td className="small"><strong>{h.initial_severity} × {h.initial_probability}</strong></td>
                      <td className="small"><StatusBadge value={h.initial_risk.level} /></td>
                      <td className="small">
                        {h.residual_risk ? (
                          <div>
                            <StatusBadge value={h.residual_risk.level} />
                            <div className="muted" style={{ marginTop: 2 }}>
                              {h.residual_severity} × {h.residual_probability}
                            </div>
                          </div>
                        ) : <span className="muted">Not assessed</span>}
                      </td>
                      <td className="small">
                        {h.control_count} ({h.passed_count} Pass · {h.failed_count} Fail · {h.pending_count} Pend)
                      </td>
                      <td><StatusBadge value={h.status} /></td>
                      <td>
                        <Link to={`/risks/hazards/${h.id}`}>
                          <button type="button" className="secondary sm">
                            {isViewer || h.status === 'Closed' ? (
                              <><EyeIcon size={13} /> View</>
                            ) : user.role === 'reviewer' ? (
                              <><CheckCircleIcon size={13} /> Review</>
                            ) : (
                              <><PenIcon size={13} /> Mitigate</>
                            )}
                          </button>
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
