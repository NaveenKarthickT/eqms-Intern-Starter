import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import ESignModal from '../components/ESignModal.jsx';
import {
  AlertTriangleIcon,
  ArchiveIcon,
  CheckCircleIcon,
  ClockIcon,
  EyeIcon,
  FileTextIcon,
  InfoIcon,
  LayersIcon,
  PenIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
} from '../components/Icons.jsx';

const STATUS_TABS = [
  { value: '', label: 'All Documents', Icon: LayersIcon },
  { value: 'Draft', label: 'Draft', Icon: PenIcon },
  { value: 'In review', label: 'In Review', Icon: ClockIcon },
  { value: 'Effective', label: 'Effective', Icon: CheckCircleIcon },
  { value: 'Obsolete', label: 'Obsolete', Icon: ArchiveIcon },
];

const VIEW_TITLE = {
  author: 'Document Control Workspace (Author View)',
  approver: 'Document Control Approval Queue (Approver View)',
  quality_manager: 'Document Control Workspace (Quality Manager View)',
  admin: 'Document Control Workspace (Admin View)',
};

export default function Documents() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [docs, setDocs] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [typeFilter, setTypeFilter] = useState('');
  const [sortBy, setSortBy] = useState('number');
  const [sortOrder, setSortOrder] = useState('asc');
  const [showCreate, setShowCreate] = useState(false);
  const [signingDoc, setSigningDoc] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [number, setNumber] = useState('');
  const [title, setTitle] = useState('');
  const [type, setType] = useState('SOP');
  const [reason, setReason] = useState('First issue');
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);

  const canCreate = ['author', 'quality_manager', 'admin'].includes(user.role);
  const canApproveRole = ['approver', 'admin'].includes(user.role);

  useEffect(() => {
    setStatusFilter(searchParams.get('status') || '');
  }, [searchParams]);

  async function load() {
    setError('');
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (typeFilter) qs.set('type', typeFilter);
      if (search.trim()) qs.set('search', search.trim());
      qs.set('sort', sortBy);
      qs.set('order', sortOrder);
      setDocs(await api.get(`/api/documents?${qs.toString()}`));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter, typeFilter, search, sortBy, sortOrder]);

  function selectStatusTab(val) {
    setStatusFilter(val);
    setSearchParams(val ? { status: val } : {});
  }

  async function onCreate(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await api.post('/api/documents', {
        number,
        title,
        type,
        reason_for_change: reason,
        summary,
      });
      setNumber('');
      setTitle('');
      setSummary('');
      setShowCreate(false);
      setNotice('Draft document created.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function quickSubmit(doc) {
    setError('');
    setNotice('');
    try {
      await api.post(`/api/documents/revisions/${doc.latest_revision_id}/submit`);
      setNotice(`${doc.number} v${doc.latest_revision}.0 submitted for review.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const myDraftCount = docs.filter((d) => d.latest_status === 'Draft' && d.latest_owner_id === user.id).length;
  const inReviewCount = docs.filter((d) => d.latest_status === 'In review').length;

  const counts = {
    total: docs.length,
    effective: docs.filter((d) => d.latest_status === 'Effective').length,
    inReview: inReviewCount,
    draft: docs.filter((d) => d.latest_status === 'Draft').length,
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{VIEW_TITLE[user.role] || 'Document Control'}</h1>
          <p className="muted small" style={{ margin: '4px 0 0 0' }}>
            {canApproveRole
              ? 'Review submitted drafts and apply legally binding 21 CFR Part 11 Electronic Signatures.'
              : 'Draft, revise, and submit controlled SOPs and Forms for approval.'}
          </p>
        </div>
        {canCreate && (
          <button type="button" onClick={() => setShowCreate((v) => !v)}>
            <PlusIcon size={15} />
            {showCreate ? 'Close Form' : 'New Document Draft'}
          </button>
        )}
      </div>

      {user.role === 'author' && myDraftCount > 0 && (
        <div className="callout callout-warn" style={{ marginBottom: 16 }}>
          <AlertTriangleIcon size={16} />
          <span>
            You have <strong>{myDraftCount}</strong> pending draft revision(s). Click &apos;Submit for Review&apos; to route to Approvers.
          </span>
        </div>
      )}

      {canApproveRole && inReviewCount > 0 && (
        <div className="callout callout-info" style={{ marginBottom: 16 }}>
          <InfoIcon size={16} />
          <span>
            Pending review: <strong>{inReviewCount}</strong> document(s) require Electronic Signature review.
          </span>
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-card accent-blue">
          <div className="stat-head">
            <span className="stat-label">Matching Docs</span>
            <span className="icon-badge blue"><FileTextIcon size={15} /></span>
          </div>
          <div className="stat-value blue">{counts.total}</div>
          <div className="muted small">Filtered register</div>
        </div>
        <div className="stat-card accent-green">
          <div className="stat-head">
            <span className="stat-label">Effective</span>
            <span className="icon-badge green"><CheckCircleIcon size={15} /></span>
          </div>
          <div className="stat-value green">{counts.effective}</div>
          <div className="muted small">Active &amp; released</div>
        </div>
        <div className="stat-card accent-amber">
          <div className="stat-head">
            <span className="stat-label">In Review</span>
            <span className="icon-badge amber"><ClockIcon size={15} /></span>
          </div>
          <div className="stat-value amber">{counts.inReview}</div>
          <div className="muted small">Awaiting e-signature</div>
        </div>
        <div className="stat-card accent-slate">
          <div className="stat-head">
            <span className="stat-label">Drafts</span>
            <span className="icon-badge slate"><PenIcon size={15} /></span>
          </div>
          <div className="stat-value">{counts.draft}</div>
          <div className="muted small">Editable in progress</div>
        </div>
      </div>

      {showCreate && canCreate && (
        <form className="form-box stack" onSubmit={onCreate}>
          <div className="card-header" style={{ marginBottom: 4 }}>
            <h2 className="card-title">
              <span className="icon-badge blue"><FileTextIcon size={16} /></span>
              Create New Controlled Document Draft
            </h2>
            <span className="badge badge-muted">Initial Rev 1</span>
          </div>
          <div className="grid-2">
            <label>
              Document Number
              <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="SOP-005" required />
            </label>
            <label>
              Document Title
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sterilization Validation Protocol" required />
            </label>
            <label>
              Type
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="SOP">SOP</option>
                <option value="Form">Form</option>
              </select>
            </label>
            <label>
              Reason for Change
              <input value={reason} onChange={(e) => setReason(e.target.value)} required />
            </label>
          </div>
          <label>
            Scope / Summary
            <textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} required />
          </label>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={() => setShowCreate(false)}>Cancel</button>
            <button type="submit" disabled={busy}>
              <PlusIcon size={14} />
              {busy ? 'Creating…' : 'Create Draft'}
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
              onClick={() => selectStatusTab(value)}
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
              placeholder="Search document number, title, or author…"
            />
          </div>
          <div className="row">
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">All types</option>
              <option value="SOP">SOP</option>
              <option value="Form">Form</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="number">Sort: Number</option>
              <option value="title">Sort: Title</option>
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
                <th>Document ID</th>
                <th>Title</th>
                <th>Type</th>
                <th>Version</th>
                <th>Status</th>
                <th>Author / Owner</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {docs.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="empty-state">
                      <FileTextIcon size={22} />
                      <span>No matching documents found.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                docs.map((d) => {
                  const canSubmit =
                    d.latest_status === 'Draft' &&
                    canCreate &&
                    (user.role !== 'author' || d.latest_owner_id === user.id);
                  const canApproveRow =
                    d.latest_status === 'In review' &&
                    canApproveRole &&
                    d.latest_owner_id !== user.id;

                  return (
                    <tr key={d.id}>
                      <td><Link to={`/documents/${d.id}`}><strong>{d.number}</strong></Link></td>
                      <td>
                        <div>{d.title}</div>
                        {d.effective_revision && (
                          <div className="muted small">Effective: v{d.effective_revision}.0</div>
                        )}
                      </td>
                      <td><span className="badge badge-muted">{d.type}</span></td>
                      <td><strong>v{d.latest_revision}.0</strong></td>
                      <td><StatusBadge value={d.latest_status} /></td>
                      <td className="small">
                        <div>
                          {d.latest_owner_email}{' '}
                          {d.latest_owner_id === user.id && <span className="badge badge-info">Mine</span>}
                        </div>
                      </td>
                      <td>
                        <div className="row" style={{ gap: 6 }}>
                          {canSubmit ? (
                            <>
                              <Link to={`/documents/${d.id}`}>
                                <button type="button" className="secondary sm"><PenIcon size={13} /> Edit Draft</button>
                              </Link>
                              <button type="button" className="sm" onClick={() => quickSubmit(d)}>
                                <SendIcon size={13} /> Submit for Review
                              </button>
                            </>
                          ) : canApproveRow ? (
                            <button type="button" className="sm" onClick={() => setSigningDoc(d)}>
                              <PenIcon size={13} /> Review &amp; Sign
                            </button>
                          ) : (
                            <Link to={`/documents/${d.id}`}>
                              <button type="button" className="secondary sm">
                                <EyeIcon size={13} /> View Details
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

      {signingDoc && (
        <ESignModal
          title={`Electronic Signature - Approve ${signingDoc.number}`}
          summaryRows={[
            { label: 'Document', value: `${signingDoc.number} v${signingDoc.latest_revision}.0 - ${signingDoc.title}` },
            { label: 'Submitter', value: signingDoc.latest_owner_email },
            { label: 'Action Meaning', value: 'Approval - Certified that this procedure meets quality standards' },
          ]}
          confirmLabel="Sign & Approve Document"
          onCancel={() => setSigningDoc(null)}
          onConfirm={async (password, comment) => {
            await api.post(`/api/documents/revisions/${signingDoc.latest_revision_id}/approve`, {
              password,
              comment,
            });
            setNotice(`${signingDoc.number} v${signingDoc.latest_revision}.0 approved and marked Effective.`);
            setSigningDoc(null);
            await load();
          }}
        />
      )}
    </>
  );
}
