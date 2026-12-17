import { createContext, useContext, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { api, tokenStore } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // On page load, ask the API who we are (if we have a saved token).
  useEffect(() => {
    if (!tokenStore.get()) {
      setLoading(false);
      return;
    }
    api
      .get('/api/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const data = await api.post('/api/auth/login', { email, password });
    tokenStore.set(data.token);
    setUser(data.user);
  }

  function logout() {
    tokenStore.clear();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

// Wrap a page to require login (and optionally certain roles).
//   <RequireAuth roles={['approver']}><ApprovalsPage /></RequireAuth>
// Hiding a page is only for convenience — the API must still check roles itself.
export function RequireAuth({ roles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted">Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="card stack">
        <span className="badge badge-danger" style={{ alignSelf: 'flex-start' }}>403 · Access Restricted</span>
        <h2 style={{ margin: 0 }}>You don&apos;t have access to this workspace</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Signed in as <strong>{user.email}</strong> (role: <strong>{user.role}</strong>). Allowed roles:{' '}
          {roles.join(', ')}.
        </p>
        <div>
          <Link to="/"><button type="button" className="secondary">Back to Dashboard</button></Link>
        </div>
      </div>
    );
  }
  return children;
}
