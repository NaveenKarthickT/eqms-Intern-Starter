import { ActivityIcon, ArrowRightIcon, ShieldCheckIcon } from './Icons.jsx';

export default function AuditLogTable({ logs }) {
  if (!logs || logs.length === 0) {
    return (
      <div className="empty-state">
        <ActivityIcon size={22} />
        <span>No audit entries recorded yet.</span>
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Action</th>
            <th>Actor</th>
            <th>Transition</th>
            <th>E-Sign</th>
            <th>Comment</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((l) => (
            <tr key={l.id}>
              <td className="small muted">{new Date(l.created_at).toLocaleString()}</td>
              <td><strong>{l.action}</strong></td>
              <td className="small">
                <div>{l.actor_name}</div>
                <span className="badge badge-muted" style={{ marginTop: 2 }}>{l.actor_role}</span>
              </td>
              <td className="small">
                {l.from_status ? (
                  <span className="row" style={{ gap: 4 }}>
                    <span>{l.from_status}</span>
                    <ArrowRightIcon size={12} />
                    <strong>{l.to_status || '—'}</strong>
                  </span>
                ) : (
                  <strong>{l.to_status || '—'}</strong>
                )}
              </td>
              <td>
                {l.e_signed ? (
                  <span className="badge badge-ok">
                    <ShieldCheckIcon size={12} /> Signed
                  </span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td className="small">{l.comment || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
