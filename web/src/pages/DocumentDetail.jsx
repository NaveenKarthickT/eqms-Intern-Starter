import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import AuditLogTable from '../components/AuditLogTable.jsx';
import ESignModal from '../components/ESignModal.jsx';
import {
  ActivityIcon,
  ArchiveIcon,
  ArrowLeftIcon,
  CalendarIcon,
  CheckCircleIcon,
  CloseIcon,
  FileTextIcon,
  LayersIcon,
  LockIcon,
  PenIcon,
  PlusIcon,
  RotateCcwIcon,
  SendIcon,
  UserIcon,
} from '../components/Icons.jsx';

export default function DocumentDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [doc, setDoc] = useState(null);
  const [activeTab, setActiveTab] = useState('revisions');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [signingRev, setSigningRev] = useState(null);
  const [rejectingRev, setRejectingRev] = useState(null);
  const [rejectComment, setRejectComment] = useState('');

  const [editRevId, setEditRevId] = useState(null);
  const [editSummary, setEditSummary] = useState('');
  const [editReason, setEditReason] = useState('');

  const [newReason, setNewReason] = useState('');
  const [newSummary, setNewSummary] = useState('');

  async function load() {
    setError('');
    try {
      setDoc(await api.get(`/api/documents/${id}`));
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  if (!doc) {
    return (
      <div className="card">
        {error ? <div className="callout callout-danger">{error}</div> : <p className="muted">Loading…</p>}
      </div>
    );
  }

  const canAuthor = ['author', 'quality_manager', 'admin'].includes(user.role);
  const canApproveRole = ['approver', 'admin'].includes(user.role);
  const canObsolete = ['approver', 'quality_manager', 'admin'].includes(user.role);
  const hasActiveDraftOrReview = doc.revisions.some((r) => r.status === 'Draft' || r.status === 'In review');
  const latestRev = doc.revisions[0];
  const effectiveRev = doc.revisions.find((r) => r.status === 'Effective');

  async function runAction(fn, msg = '') {
    setError('');
    setNotice('');
    try {
      setDoc(await fn());
      if (msg) setNotice(msg);
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveDraft(e) {
    e.preventDefault();
    await runAction(
      () =>
        api.patch(`/api/documents/revisions/${editRevId}`, {
          reason_for_change: editReason,
          summary: editSummary,
        }),
      'Draft revision updated.'
    );
    setEditRevId(null);
  }

  async function createRevision(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await api.post(`/api/documents/${doc.id}/revisions`, {
        reason_for_change: newReason,
        summary: newSummary,
      });
      setDoc(res.document);
      setNewReason('');
      setNewSummary('');
      setNotice('New Draft revision created.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitReject(e) {
    e.preventDefault();
    if (!rejectComment.trim()) return;
    await runAction(
      () => api.post(`/api/documents/revisions/${rejectingRev.id}/reject`, { comment: rejectComment.trim() }),
      `Revision v${rejectingRev.revision}.0 returned to Draft.`
    );
    setRejectingRev(null);
    setRejectComment('');
  }

  return (
    <>
      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Link to="/documents" className="row small" style={{ gap: 4 }}>
            <ArrowLeftIcon size={14} /> Back to Documents
          </Link>
          {latestRev && (
            <div className="stepper">
              {['Draft', 'In review', 'Effective', 'Obsolete'].map((step) => (
                <span key={step} className={`step-pill${latestRev.status === step ? ' active' : ''}`}>
                  {step}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row" style={{ gap: 12 }}>
            <span className="icon-badge blue"><FileTextIcon size={18} /></span>
            <div>
              <h1 style={{ margin: 0, fontSize: 21 }}>{doc.number}: {doc.title}</h1>
              <p className="muted small" style={{ margin: '2px 0 0 0' }}>Controlled Document Record</p>
            </div>
          </div>
          {latestRev && <StatusBadge value={latestRev.status} />}
        </div>

        <div className="meta-grid">
          <div className="meta-box">
            <div className="meta-box-label"><LayersIcon size={12} /> Document Type</div>
            <div className="meta-box-value">{doc.type}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><UserIcon size={12} /> Created By</div>
            <div className="meta-box-value">{doc.created_by_name}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><CheckCircleIcon size={12} /> Effective Version</div>
            <div className="meta-box-value">{effectiveRev ? `v${effectiveRev.revision}.0` : 'None yet'}</div>
          </div>
          <div className="meta-box">
            <div className="meta-box-label"><CalendarIcon size={12} /> Created On</div>
            <div className="meta-box-value">{new Date(doc.created_at).toLocaleDateString()}</div>
          </div>
        </div>

        {error && <div className="callout callout-danger">{error}</div>}
        {notice && <div className="callout callout-ok"><CheckCircleIcon size={16} /><span>{notice}</span></div>}
      </div>

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn${activeTab === 'revisions' ? ' active' : ''}`}
          onClick={() => setActiveTab('revisions')}
        >
          <LayersIcon size={15} />
          Revisions &amp; Workflow
          <span className="tab-count">{doc.revisions.length}</span>
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'audit' ? ' active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          <ActivityIcon size={15} />
          Audit Trail
          <span className="tab-count">{doc.audit_logs.length}</span>
        </button>
      </div>

      {activeTab === 'revisions' && (
        <>
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <span className="icon-badge slate"><LayersIcon size={16} /></span>
                Revision History
              </h2>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Status</th>
                    <th>Owner</th>
                    <th>Reason &amp; Summary</th>
                    <th>Approval / Effective</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.revisions.map((r) => {
                    const canEditRev =
                      r.status === 'Draft' &&
                      canAuthor &&
                      (user.role !== 'author' || r.owner_id === user.id);
                    const isSelfOwned = r.owner_id === user.id;

                    return (
                      <tr key={r.id}>
                        <td><strong>v{r.revision}.0</strong></td>
                        <td><StatusBadge value={r.status} /></td>
                        <td className="small">{r.owner_email}</td>
                        <td className="small">
                          <div><strong>Reason:</strong> {r.reason_for_change}</div>
                          <div className="muted">{r.summary}</div>
                        </td>
                        <td className="small">
                          {r.approved_by_name ? (
                            <>
                              <div>{r.approved_by_name}</div>
                              <div className="muted">Eff: {String(r.effective_date).slice(0, 10)}</div>
                            </>
                          ) : '—'}
                        </td>
                        <td>
                          <div className="row" style={{ gap: 6 }}>
                            {canEditRev && (
                              <>
                                <button
                                  className="secondary sm"
                                  onClick={() => {
                                    setEditRevId(r.id);
                                    setEditReason(r.reason_for_change);
                                    setEditSummary(r.summary);
                                  }}
                                >
                                  <PenIcon size={13} /> Edit
                                </button>
                                <button
                                  className="sm"
                                  onClick={() =>
                                    runAction(
                                      () => api.post(`/api/documents/revisions/${r.id}/submit`),
                                      `Revision v${r.revision}.0 submitted for review.`
                                    )
                                  }
                                >
                                  <SendIcon size={13} /> Submit for Review
                                </button>
                              </>
                            )}
                            {r.status === 'In review' && canApproveRole && (
                              <>
                                <button
                                  className="sm"
                                  disabled={isSelfOwned}
                                  title={isSelfOwned ? 'Self-approval is prohibited' : ''}
                                  onClick={() => setSigningRev(r)}
                                >
                                  <PenIcon size={13} /> Review &amp; Sign
                                </button>
                                <button
                                  className="secondary sm"
                                  onClick={() => {
                                    setRejectingRev(r);
                                    setRejectComment('');
                                  }}
                                >
                                  <RotateCcwIcon size={13} /> Return to Draft
                                </button>
                                {isSelfOwned && (
                                  <span className="muted small">
                                    <LockIcon size={12} /> Owner cannot self-approve
                                  </span>
                                )}
                              </>
                            )}
                            {r.status === 'Effective' && canObsolete && (
                              <button
                                className="danger sm"
                                onClick={() =>
                                  runAction(
                                    () => api.post(`/api/documents/revisions/${r.id}/obsolete`, {}),
                                    `Revision v${r.revision}.0 marked Obsolete.`
                                  )
                                }
                              >
                                <ArchiveIcon size={13} /> Mark Obsolete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {editRevId && (
            <form className="form-box stack" onSubmit={saveDraft}>
              <div className="card-header" style={{ marginBottom: 4 }}>
                <h2 className="card-title">
                  <span className="icon-badge blue"><PenIcon size={16} /></span>
                  Edit Draft Revision
                </h2>
              </div>
              <label>
                Reason for Change
                <input value={editReason} onChange={(e) => setEditReason(e.target.value)} required />
              </label>
              <label>
                Summary
                <textarea rows={2} value={editSummary} onChange={(e) => setEditSummary(e.target.value)} required />
              </label>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="secondary" onClick={() => setEditRevId(null)}>Cancel</button>
                <button type="submit">Save Draft</button>
              </div>
            </form>
          )}

          {canAuthor && !hasActiveDraftOrReview && (
            <form className="form-box stack" onSubmit={createRevision}>
              <div className="card-header" style={{ marginBottom: 4 }}>
                <h2 className="card-title">
                  <span className="icon-badge blue"><PlusIcon size={16} /></span>
                  Create Next Revision (Draft)
                </h2>
              </div>
              <label>
                Reason for Change
                <input value={newReason} onChange={(e) => setNewReason(e.target.value)} required />
              </label>
              <label>
                Summary
                <textarea rows={2} value={newSummary} onChange={(e) => setNewSummary(e.target.value)} required />
              </label>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="submit"><PlusIcon size={14} /> Create Revision</button>
              </div>
            </form>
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
            <span className="badge badge-muted">{doc.audit_logs.length} Events</span>
          </div>
          <AuditLogTable logs={doc.audit_logs} />
        </div>
      )}

      {signingRev && (
        <ESignModal
          title={`Electronic Signature - Approve ${doc.number}`}
          summaryRows={[
            { label: 'Document', value: `${doc.number} v${signingRev.revision}.0 - ${doc.title}` },
            { label: 'Submitter', value: signingRev.owner_email },
            { label: 'Action Meaning', value: 'Approval - Certified that this procedure meets quality standards' },
          ]}
          confirmLabel="Sign & Approve Document"
          onCancel={() => setSigningRev(null)}
          onConfirm={async (password, comment) => {
            const updated = await api.post(`/api/documents/revisions/${signingRev.id}/approve`, {
              password,
              comment,
            });
            setDoc(updated);
            setNotice(`Revision v${signingRev.revision}.0 approved with electronic signature.`);
            setSigningRev(null);
          }}
        />
      )}

      {rejectingRev && (
        <div className="modal-backdrop">
          <form className="modal stack" onSubmit={submitReject}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row" style={{ gap: 10 }}>
                <span className="icon-badge amber"><RotateCcwIcon size={16} /></span>
                <h2 style={{ margin: 0, fontSize: 17 }}>Return {doc.number} v{rejectingRev.revision}.0 to Draft</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setRejectingRev(null)}>
                <CloseIcon size={18} />
              </button>
            </div>
            <label>
              Reason / Review Feedback *
              <textarea
                rows={3}
                value={rejectComment}
                onChange={(e) => setRejectComment(e.target.value)}
                placeholder="Explain what the author must update before re-submitting…"
                required
                autoFocus
              />
            </label>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="secondary" onClick={() => setRejectingRev(null)}>Cancel</button>
              <button type="submit"><RotateCcwIcon size={14} /> Return to Draft</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
