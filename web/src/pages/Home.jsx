import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';

// Placeholder home page. Replace it with your module's main screen.
export default function Home() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/api/users').then(setUsers).catch((e) => setError(e.message));
  }, []);

  return (
    <div className="card">
      <h1>Welcome, {user.name}</h1>
      <p>
        You are logged in as <strong>{user.role}</strong>. The starter works end to end:
        this list comes from the API, which checked your login token.
      </p>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr><th>Name</th><th>Email</th><th>Role</th></tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
