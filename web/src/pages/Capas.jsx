import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import ESignModal from '../components/ESignModal.jsx';
import {
  CheckCircleIcon,
  ClipboardCheckIcon,
  ClockIcon,
  EyeIcon,
  LayersIcon,
  PenIcon,
  PlusIcon,
  SearchIcon,
} from '../components/Icons.jsx';

const STATUS_TABS = [
  { value: '', label: 'All CAPAs', Icon: LayersIcon },
  { value: 'Open', label: 'Open', Icon: ClockIcon },
  { value: 'Root cause found', label: 'Root Cause Found', Icon: SearchIcon },
  { value: 'Closed', label: 'Closed', Icon: CheckCircleIcon },
];

const VIEW_TITLE = {
  quality_manager: 'CAPA Management Dashboard (Quality Manager View)',
  admin: 'CAPA Management Dashboard (Admin View)',
  author: 'CAPA Management Register (Author View)',
  approver: 'CAPA Management Register (Approver View)',
};

export default function Capas() {
  const { user } = useAuth();
  const [capas, setCapas] = useState([]);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('number');
  const [sortOrder, setSortOrder] = useState('asc');
  const [showCreate, setShowCreate] = useState(false);
  const [closingCapa, setClosingCapa] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [number, setNumber] = useState('');
  const [source, setSource] = useState('Internal audit');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [dueDate, setDueDate] = useState('2026-12-31');
  const [busy, setBusy] = useState(false);

  const canManage = ['quality_manager', 'admin'].includes(user.role);

  async function load() {
    setError('');
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      qs.set('sort', sortBy);
      qs.set('order', sortOrder);
      const [capaRows, userRows] = await Promise.all([
        api.get(`/api/capas?${qs.toString()}`),
        api.get('/api/users'),
      ]);
      setCapas(capaRows);
      setUsers(userRows.filter((u) => ['author', 'approver', 'quality_manager', 'admin'].includes(u.role)));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter, search, sortBy, sortOrder]);

  async function onCreate(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api.post('/api/capas', {
        number,
        source,
        title,
        description,
        owner_id: ownerId ? Number(ownerId) : undefined,
        due_date: dueDate,
      });
      setNumber('');
      setTitle('');
      setDescription('');
      setShowCreate(false);
      setNotice('CAPA opened and assigned.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const counts = {
    total: capas.length,
    open: capas.filter((c) => c.status === 'Open').length,
    rootCause: capas.filter((c) => c.status === 'Root cause found').length,
    closed: capas.filter((c) => c.status === 'Closed').length,
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{VIEW_TITLE[user.role] || 'CAPA Management'}</h1>
          <p className="muted small" style={{ margin: '4px 0 0 0' }}>
            Log, investigate, and close Corrective and Preventive Actions (CAPAs) following quality deviations and non-conformances.
          </p>
        </div>
        <button type="button" onClick={() => setShowCreate((v) => !v)}>
          <PlusIcon size={15} />
          {showCreate ? 'Close Form' : 'Log New CAPA'}
        </button>
      </div>

      <div className="stat-grid">
        <div className="stat-card accent-blue">
          <div className="stat-head">
            <span className="stat-label">Open CAPAs</span>
            <span className="icon-badge blue"><ClockIcon size={15} /></span>
          </div>
          <div className="stat-value blue">{counts.open}</div>
          <div className="muted small">Initial intake</div>
        </div>
        <div className="stat-card accent-amber">
          <div className="stat-head">
            <span className="stat-label">Root Cause Found</span>
            <span className="icon-badge amber"><SearchIcon size={15} /></span>
          </div>
          <div className="stat-value amber">{counts.rootCause}</div>
          <div className="muted small">Action / closure pending</div>
        </div>
        <div className="stat-card accent-green">
          <div className="stat-head">
            <span className="stat-label">Closed CAPAs</span>
            <span className="icon-badge green"><CheckCircleIcon size={15} /></span>
          </div>
          <div className="stat-value green">{counts.closed}</div>
          <div className="muted small">Verified &amp; archived</div>
        </div>
        <div className="stat-card accent-slate">
          <div className="stat-head">
            <span className="stat-label">Matching CAPAs</span>
            <span className="icon-badge slate"><ClipboardCheckIcon size={15} /></span>
          </div>
          <div className="stat-value">{counts.total}</div>
          <div className="muted small">Track A register</div>
        </div>
      </div>

      {showCreate && (
        <form className="form-box stack" onSubmit={onCreate}>
          <div className="card-header" style={{ marginBottom: 4 }}>
            <h2 className="card-title">
              <span className="icon-badge blue"><ClipboardCheckIcon size={16} /></span>
              Log New CAPA (Corrective / Preventive Action)
            </h2>
          </div>
          <div className="grid-2">
            <label>
              CAPA Number
              <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="CAPA-004" required />
            </label>
            <label>
              Source
              <select value={source} onChange={(e) => setSource(e.target.value)}>
                <option value="Complaint">Complaint</option>
                <option value="Internal audit">Internal audit</option>
                <option value="Internal">Internal</option>
              </select>
            </label>
            <label>
              Owner
              <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">Assign to me</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                ))}
              </select>
            </label>
            <label>
              Due Date
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
            </label>
          </div>
          <label>
            CAPA Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label>
            Description
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} required />
          </label>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={() => setShowCreate(false)}>Cancel</button>
            <button type="submit" disabled={busy}>
              <PlusIcon size={14} />
              {busy ? 'Saving…' : 'Open CAPA & Assign'}
            </button>
          </div>
        </form>
      )}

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
              placeholder="Search CAPA ID, title, or owner…"
            />
          </div>
          <div className="row">
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="number">Sort: Number</option>
              <option value="due_date">Sort: Due Date</option>
              <option value="status">Sort: Status</option>
            </select>
            <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}>
              <option value="asc">Asc</option>
              <option value="desc">Desc</option>
            </select>
          </div>
        </div>

        {error && <div className="callout callout-danger">{error}</div>}
        {notice && <div className="callout callout-ok"><CheckCircleIcon size={16} /><span>{notice}</span></div>}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>CAPA ID</th>
                <th>Title</th>
                <th>Source</th>
                <th>Root Cause</th>
                <th>Status</th>
                <th>Raised By</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {capas.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="empty-state">
                      <ClipboardCheckIcon size={22} />
                      <span>No matching CAPAs found.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                capas.map((c) => {
                  const readyToClose =
                    canManage &&
                    c.status === 'Root cause found' &&
                    Boolean(c.root_cause?.trim()) &&
                    Boolean(c.action?.trim());

                  return (
                    <tr key={c.id}>
                      <td><Link to={`/capas/${c.id}`}><strong>{c.number}</strong></Link></td>
                      <td>
                        <div>{c.title}</div>
                        <div className="muted small">Due: {String(c.due_date).slice(0, 10)}</div>
                      </td>
                      <td><span className="badge badge-muted">{c.source}</span></td>
                      <td className="small muted">{c.root_cause || 'Pending investigation'}</td>
                      <td><StatusBadge value={c.status} /></td>
                      <td className="small">{c.raised_by_email}</td>
                      <td>
                        <div className="row" style={{ gap: 6 }}>
                          {c.status === 'Closed' ? (
                            <Link to={`/capas/${c.id}`}>
                              <button type="button" className="secondary sm"><EyeIcon size={13} /> View Archive</button>
                            </Link>
                          ) : readyToClose ? (
                            <button type="button" className="sm" onClick={() => setClosingCapa(c)}>
                              <CheckCircleIcon size={13} /> Verify &amp; Close (E-Sign)
                            </button>
                          ) : (
                            <Link to={`/capas/${c.id}`}>
                              <button type="button" className="secondary sm">
                                <PenIcon size={13} /> {canManage ? 'Investigate' : 'View'}
                              </button>
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {closingCapa && (
        <ESignModal
          title={`Electronic Signature - Close ${closingCapa.number}`}
          summaryRows={[
            { label: 'CAPA', value: `${closingCapa.number} - ${closingCapa.title}` },
            { label: 'Root Cause', value: closingCapa.root_cause },
            { label: 'Action', value: closingCapa.action },
          ]}
          confirmLabel="Sign & Close CAPA"
          onCancel={() => setClosingCapa(null)}
          onConfirm={async (password, comment) => {
            await api.post(`/api/capas/${closingCapa.id}/close`, { password, comment });
            setNotice(`${closingCapa.number} closed with electronic signature.`);
            setClosingCapa(null);
            await load();
          }}
        />
      )}
    </>
  );
}
