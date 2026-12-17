import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import AuditLogTable from '../components/AuditLogTable.jsx';
import {
  ActivityIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  ClipboardCheckIcon,
  ClockIcon,
  DashboardIcon,
  EyeIcon,
  FileTextIcon,
  PenIcon,
  UsersIcon,
} from '../components/Icons.jsx';

const TRACK_A_ROLES = ['author', 'approver', 'quality_manager', 'admin'];
const TRACK_B_ROLES = ['risk_engineer', 'reviewer', 'viewer', 'admin'];

export default function Home() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'overview';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [users, setUsers] = useState([]);
  const [recentLogs, setRecentLogs] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const canTrackA = TRACK_A_ROLES.includes(user.role);
  const canTrackB = TRACK_B_ROLES.includes(user.role);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && ['overview', 'activity', 'directory'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      setLoading(true);
      setError('');
      try {
        const requests = [
          api.get('/api/users'),
          api.get('/api/audit-logs?limit=15'),
          canTrackA ? api.get('/api/documents') : Promise.resolve(null),
          canTrackA ? api.get('/api/capas') : Promise.resolve(null),
          canTrackB ? api.get('/api/risks/hazards') : Promise.resolve(null),
        ];
        const [userRows, logRows, docs, capas, hazards] = await Promise.all(requests);
        if (!active) return;
        setUsers(userRows);
        setRecentLogs(logRows);
        setMetrics({
          docsTotal: docs?.length ?? 0,
          myDrafts: docs?.filter((d) => d.latest_status === 'Draft' && d.latest_owner_id === user.id).length ?? 0,
          pendingApprovals: docs?.filter((d) => d.latest_status === 'In review').length ?? 0,
          effectiveDocs: docs?.filter((d) => d.latest_status === 'Effective').length ?? 0,
          capasTotal: capas?.length ?? 0,
          openCapas: capas?.filter((c) => c.status !== 'Closed').length ?? 0,
          hazardsTotal: hazards?.length ?? 0,
          openHazards: hazards?.filter((h) => h.status !== 'Closed').length ?? 0,
          notAcceptableHazards:
            hazards?.filter((h) => (h.residual_risk || h.initial_risk).code === 'N').length ?? 0,
        });
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadDashboard();
    return () => {
      active = false;
    };
  }, [canTrackA, canTrackB, user.id]);

  function selectTab(tab) {
    setActiveTab(tab);
    setSearchParams(tab === 'overview' ? {} : { tab });
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Welcome, {user.name}</h1>
          <p className="muted small" style={{ margin: '4px 0 0 0' }}>
            {user.email} · Role: <strong>{user.role}</strong>
          </p>
        </div>
      </div>

      {user.role === 'viewer' && (
        <div className="callout callout-info" style={{ marginBottom: 16 }}>
          <EyeIcon size={16} />
          <span>
            <strong>Read-Only Role:</strong> You have read access to the Track B Risk Register. Create, edit, and sign-off actions are restricted.
          </span>
        </div>
      )}

      <div className="tab-bar" role="tablist">
        <button
          type="button"
          className={`tab-btn${activeTab === 'overview' ? ' active' : ''}`}
          onClick={() => selectTab('overview')}
        >
          <DashboardIcon size={15} />
          Overview &amp; KPIs
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'activity' ? ' active' : ''}`}
          onClick={() => selectTab('activity')}
        >
          <ActivityIcon size={15} />
          Activity &amp; Audit Feed
          <span className="tab-count">{recentLogs.length}</span>
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'directory' ? ' active' : ''}`}
          onClick={() => selectTab('directory')}
        >
          <UsersIcon size={15} />
          User Directory
          <span className="tab-count">{users.length}</span>
        </button>
      </div>

      {error && <div className="callout callout-danger" style={{ marginBottom: 16 }}>{error}</div>}

      {activeTab === 'overview' && (
        <>
          {loading ? (
            <div className="card"><p className="muted">Loading dashboard metrics…</p></div>
          ) : (
            metrics && (
              <div className="stat-grid">
                {user.role === 'author' && (
                  <>
                    <div className="stat-card accent-blue">
                      <div className="stat-head">
                        <span className="stat-label">My Draft Revisions</span>
                        <span className="icon-badge blue"><PenIcon size={15} /></span>
                      </div>
                      <div className="stat-value blue">{metrics.myDrafts}</div>
                      <div className="muted small">Ready to edit or submit</div>
                    </div>
                    <div className="stat-card accent-amber">
                      <div className="stat-head">
                        <span className="stat-label">In Review</span>
                        <span className="icon-badge amber"><ClockIcon size={15} /></span>
                      </div>
                      <div className="stat-value amber">{metrics.pendingApprovals}</div>
                      <div className="muted small">Awaiting approver e-sign</div>
                    </div>
                  </>
                )}

                {user.role === 'approver' && (
                  <div className="stat-card accent-amber">
                    <div className="stat-head">
                      <span className="stat-label">Pending Approval Queue</span>
                      <span className="icon-badge amber"><ClockIcon size={15} /></span>
                    </div>
                    <div className="stat-value amber">{metrics.pendingApprovals}</div>
                    <div className="muted small">Requires 21 CFR Part 11 e-signature</div>
                  </div>
                )}

                {canTrackA && (
                  <>
                    <div className="stat-card accent-blue">
                      <div className="stat-head">
                        <span className="stat-label">Controlled Documents</span>
                        <span className="icon-badge blue"><FileTextIcon size={15} /></span>
                      </div>
                      <div className="stat-value blue">{metrics.docsTotal}</div>
                      <div className="muted small">{metrics.effectiveDocs} Effective procedures</div>
                      <div>
                        <Link to="/documents">
                          <button type="button" className="sm"><FileTextIcon size={13} /> Open Documents</button>
                        </Link>
                      </div>
                    </div>
                    <div className="stat-card accent-green">
                      <div className="stat-head">
                        <span className="stat-label">Active CAPAs</span>
                        <span className="icon-badge green"><ClipboardCheckIcon size={15} /></span>
                      </div>
                      <div className="stat-value green">{metrics.openCapas}</div>
                      <div className="muted small">Out of {metrics.capasTotal} total CAPAs</div>
                      <div>
                        <Link to="/capas">
                          <button type="button" className="sm"><ClipboardCheckIcon size={13} /> Open CAPAs</button>
                        </Link>
                      </div>
                    </div>
                  </>
                )}

                {canTrackB && (
                  <>
                    <div className="stat-card accent-blue">
                      <div className="stat-head">
                        <span className="stat-label">Risk Register (DEV-01)</span>
                        <span className="icon-badge blue"><AlertTriangleIcon size={15} /></span>
                      </div>
                      <div className="stat-value blue">{metrics.hazardsTotal}</div>
                      <div className="muted small">{metrics.openHazards} Open hazards</div>
                      <div>
                        <Link to="/risks">
                          <button type="button" className="sm"><AlertTriangleIcon size={13} /> Open Risk Register</button>
                        </Link>
                      </div>
                    </div>
                    <div className="stat-card accent-red">
                      <div className="stat-head">
                        <span className="stat-label">Not Acceptable Risks</span>
                        <span className="icon-badge red"><CheckCircleIcon size={15} /></span>
                      </div>
                      <div className="stat-value red">{metrics.notAcceptableHazards}</div>
                      <div className="muted small">Requires mitigation &amp; verification</div>
                    </div>
                  </>
                )}
              </div>
            )
          )}

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <span className="icon-badge slate"><ActivityIcon size={16} /></span>
                Latest Activity Preview
              </h2>
              <button type="button" className="secondary sm" onClick={() => selectTab('activity')}>
                View Full Feed
              </button>
            </div>
            <AuditLogTable logs={recentLogs.slice(0, 5)} />
          </div>
        </>
      )}

      {activeTab === 'activity' && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="icon-badge blue"><ActivityIcon size={16} /></span>
              Recent Activity &amp; Audit Feed
            </h2>
            <span className="badge badge-muted">Immutable Trail</span>
          </div>
          <AuditLogTable logs={recentLogs} />
        </div>
      )}

      {activeTab === 'directory' && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <span className="icon-badge slate"><UsersIcon size={16} /></span>
              Seeded User Directory
            </h2>
            <span className="badge badge-muted">{users.length} Accounts</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th></tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.name}</strong></td>
                    <td className="small muted">{u.email}</td>
                    <td><span className="badge badge-muted">{u.role}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
