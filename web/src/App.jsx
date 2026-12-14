import { Link, Route, Routes } from 'react-router-dom';
import { RequireAuth, useAuth } from './auth.jsx';
import Login from './pages/Login.jsx';
import Home from './pages/Home.jsx';

export default function App() {
  const { user, logout } = useAuth();

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand">eQMS</Link>
        {/* Add your nav links here, e.g. <Link to="/documents">Documents</Link> */}
        <span className="spacer" />
        {user && (
          <>
            <span className="muted">
              {user.name} · {user.role}
            </span>
            <button className="link" onClick={logout}>Log out</button>
          </>
        )}
      </header>

      <main className="content">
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
          {/* Add your pages here, e.g.
          <Route path="/documents" element={<RequireAuth><Documents /></RequireAuth>} /> */}
          <Route path="*" element={<p>Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
