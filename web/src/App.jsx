import { useEffect, useState } from 'react';
import { NavLink, Link, Route, Routes, useLocation } from 'react-router-dom';
import { RequireAuth, useAuth } from './auth.jsx';
import { api } from './api.js';
import {
  ActivityIcon,
  AlertTriangleIcon,
  ClipboardCheckIcon,
  ClockIcon,
  DashboardIcon,
  FileTextIcon,
  LayersIcon,
  LogOutIcon,
  PenIcon,
  ShieldCheckIcon,
  UserIcon,
} from './components/Icons.jsx';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';
import Documents from './pages/Documents.jsx';
import DocumentDetail from './pages/DocumentDetail.jsx';
import Capas from './pages/Capas.jsx';
import CapaDetail from './pages/CapaDetail.jsx';
import RiskRegister from './pages/RiskRegister.jsx';
import HazardDetail from './pages/HazardDetail.jsx';

const TRACK_A_ROLES = ['author', 'approver', 'quality_manager', 'admin'];
const TRACK_B_ROLES = ['risk_engineer', 'reviewer', 'viewer', 'admin'];

export default function App() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [navCounts, setNavCounts] = useState({});

  const showTrackA = user && TRACK_A_ROLES.includes(user.role);
  const showTrackB = user && TRACK_B_ROLES.includes(user.role);

  useEffect(() => {
    if (!user) {
      setNavCounts({});
      return;
    }
    let active = true;
    const reqs = [];
    if (showTrackA) {
      reqs.push(
        api.get('/api/documents').then((docs) => ({
          docsTotal: docs.length,
          myDrafts: docs.filter((d) => d.latest_status === 'Draft' && d.latest_owner_id === user.id).length,
          inReview: docs.filter((d) => d.latest_status === 'In review').length,
        })),
        api.get('/api/capas').then((capas) => ({
          openCapas: capas.filter((c) => c.status !== 'Closed').length,
        }))
      );
    }
    if (showTrackB) {
      reqs.push(
        api.get('/api/risks/hazards').then((hazards) => ({
          openHazards: hazards.filter((h) => h.status !== 'Closed').length,
        }))
      );
    }
    Promise.all(reqs)
      .then((parts) => {
        if (active) setNavCounts(Object.assign({}, ...parts));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user, showTrackA, showTrackB, location.pathname]);

  const trackClass =
    user?.role === 'admin'
      ? 'track-both'
      : showTrackA
      ? 'track-a'
      : 'track-b';

  const trackLabel =
    user?.role === 'admin'
      ? 'TRACK A + B: FULL WORKSPACE'
      : showTrackA
      ? 'TRACK A: DOCUMENT CONTROL & CAPA'
      : 'TRACK B: RISK REGISTER';

  const isDocsQueueDraft = location.pathname === '/documents' && location.search.includes('Draft');
  const isDocsQueueReview = location.pathname === '/documents' && location.search.includes('In%20review');

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand-lockup">
          <span className="brand-mark">
            <ShieldCheckIcon size={18} />
          </span>
          <span>
            <div className="brand-title">eQMS Portal</div>
            <div className="brand-sub">Regulated Quality Management</div>
          </span>
        </Link>

        <span className="spacer" />

        {user && (
          <div className="row" style={{ gap: 8 }}>
            <span className="user-pill">
              <UserIcon size={14} />
              {user.email}
            </span>
            <span className="role-pill">ROLE: {user.role.replace('_', ' ')}</span>
            <span className={`track-pill ${trackClass}`}>
              <LayersIcon size={12} />
              {trackLabel}
            </span>
            <button type="button" className="secondary sm" onClick={logout}>
              <LogOutIcon size={14} />
              Logout
            </button>
          </div>
        )}
      </header>

      <div className={user ? 'shell' : ''}>
        {user && (
          <aside className="sidebar">
            <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <DashboardIcon size={16} />
              Dashboard
            </NavLink>

            {showTrackA && (
              <>
                <div className="sidebar-section">Assignment A · Track A</div>
                <NavLink
                  to="/documents"
                  className={({ isActive }) =>
                    `nav-link${isActive && !isDocsQueueDraft && !isDocsQueueReview ? ' active' : ''}`
                  }
                >
                  <FileTextIcon size={16} />
                  Document Control
                  {navCounts.docsTotal !== undefined && (
                    <span className="nav-count">{navCounts.docsTotal}</span>
                  )}
                </NavLink>
                <NavLink to="/capas" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  <ClipboardCheckIcon size={16} />
                  CAPA Management
                  {navCounts.openCapas !== undefined && (
                    <span className="nav-count">{navCounts.openCapas}</span>
                  )}
                </NavLink>
              </>
            )}

            {showTrackB && (
              <>
                <div className="sidebar-section">Assignment B · Track B</div>
                <NavLink to="/risks" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  <AlertTriangleIcon size={16} />
                  Risk Register
                  {navCounts.openHazards !== undefined && (
                    <span className="nav-count">{navCounts.openHazards}</span>
                  )}
                </NavLink>
              </>
            )}

            <div className="sidebar-section">Queues &amp; Audit</div>
            {showTrackA && user.role === 'author' && (
              <Link
                to="/documents?status=Draft"
                className={`nav-link${isDocsQueueDraft ? ' active' : ''}`}
              >
                <PenIcon size={15} />
                My Drafts
                {navCounts.myDrafts !== undefined && (
                  <span className="nav-count">{navCounts.myDrafts}</span>
                )}
              </Link>
            )}
            {showTrackA && (user.role === 'approver' || user.role === 'admin') && (
              <Link
                to="/documents?status=In%20review"
                className={`nav-link${isDocsQueueReview ? ' active' : ''}`}
              >
                <ClockIcon size={15} />
                Pending Reviews
                {navCounts.inReview !== undefined && (
                  <span className="nav-count">{navCounts.inReview}</span>
                )}
              </Link>
            )}
            <Link to="/?tab=activity" className="nav-link">
              <ActivityIcon size={16} />
              Activity Log
            </Link>

            <div className="sidebar-footer stack" style={{ gap: 4 }}>
              <div className="muted" style={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase' }}>
                Active Session
              </div>
              <div><strong>{user.name}</strong></div>
              <div className="muted">Role: {user.role}</div>
            </div>
          </aside>
        )}

        <main className="content" style={user ? undefined : { margin: '24px auto' }}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <Home />
                </RequireAuth>
              }
            />
            <Route
              path="/documents"
              element={
                <RequireAuth roles={TRACK_A_ROLES}>
                  <Documents />
                </RequireAuth>
              }
            />
            <Route
              path="/documents/:id"
              element={
                <RequireAuth roles={TRACK_A_ROLES}>
                  <DocumentDetail />
                </RequireAuth>
              }
            />
            <Route
              path="/capas"
              element={
                <RequireAuth roles={TRACK_A_ROLES}>
                  <Capas />
                </RequireAuth>
              }
            />
            <Route
              path="/capas/:id"
              element={
                <RequireAuth roles={TRACK_A_ROLES}>
                  <CapaDetail />
                </RequireAuth>
              }
            />
            <Route
              path="/risks"
              element={
                <RequireAuth roles={TRACK_B_ROLES}>
                  <RiskRegister />
                </RequireAuth>
              }
            />
            <Route
              path="/risks/hazards/:id"
              element={
                <RequireAuth roles={TRACK_B_ROLES}>
                  <HazardDetail />
                </RequireAuth>
              }
            />
            <Route path="*" element={<div className="card"><p>Page not found.</p></div>} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
