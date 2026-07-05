import { useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import MemberPicker from '../components/MemberPicker';

function currentMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function currentDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function Cleaning() {
  const { isAdmin, pickedMemberId, members, membersLoading } = useAuth();
  const [schedule, setSchedule] = useState([]);
  const [pendingReview, setPendingReview] = useState([]);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [month, setMonth] = useState(currentMonthStr());
  const [assignTo, setAssignTo] = useState('');
  const [assignDate, setAssignDate] = useState(currentDateStr());

  // "viewerId" — whose schedule is highlighted and whose "I cleaned it"
  // button gets enabled. Falls back to the persisted pick from any
  // other page; if nothing has been picked yet, the picker will auto-
  // select the first member once the roster loads.
  const viewerId = pickedMemberId;

  function loadData() {
    api.get('/cleaning/schedule').then((res) => setSchedule(res.data)).catch(() => {});
    if (isAdmin) {
      api.get('/cleaning/pending-review').then((res) => setPendingReview(res.data)).catch(() => {});
    }
    api.get(`/cleaning/stats?month=${month}`).then((res) => setStats(res.data)).catch(() => {});
  }

  useEffect(loadData, [isAdmin, month]);
  useEffect(() => {
    if (isAdmin && members.length > 0 && !assignTo) {
      setAssignTo(members[0]._id);
    }
  }, [isAdmin, members, assignTo]);
  useEffect(() => {
    const id = setInterval(loadData, 10000);
    return () => clearInterval(id);
  }, [isAdmin, month]);

  async function markDone(taskId) {
    setError('');
    try {
      await api.post(`/cleaning/${taskId}/complete`);
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not mark task done');
    }
  }

  async function review(taskId, decision) {
    setError('');
    try {
      await api.patch(`/cleaning/${taskId}/review`, { decision });
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not submit review');
    }
  }

  async function assignCleaning(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.post('/cleaning/assign', { assignedTo: assignTo, scheduledDate: assignDate });
      setSuccess('Cleaning assigned successfully.');
      setAssignDate(currentDateStr());
      loadData();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not assign cleaning');
    }
  }

  return (
    <div className="page">
      <h1>Toilet cleaning rotation</h1>

      <MemberPicker id="cleaning-member" label="View as" mode="self" />

      <div className="form-card">
        <label className="control-label" htmlFor="cleaning-month">Month</label>
        <input
          id="cleaning-month"
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          aria-label="Select month"
        />
      </div>

      {error && <p className="error-text">{error}</p>}
      {success && <p className="success-text">{success}</p>}

      {isAdmin && (
        <div className="section narrow">
          <h2>Assign cleaning manually</h2>
          <form onSubmit={assignCleaning} className="form-card">
            <label className="control-label" htmlFor="assign-member">Member</label>
            <select
              id="assign-member"
              value={assignTo}
              onChange={(e) => setAssignTo(e.target.value)}
              disabled={membersLoading || members.length === 0}
            >
              {members.map((m) => (
                <option key={m._id} value={m._id}>{m.name}</option>
              ))}
            </select>

            <label className="control-label" htmlFor="assign-date">Date</label>
            <input
              id="assign-date"
              type="date"
              value={assignDate}
              onChange={(e) => setAssignDate(e.target.value)}
            />

            <button type="submit" className="btn-small" disabled={membersLoading || !assignTo}>
              Assign cleaning
            </button>
          </form>
        </div>
      )}

      <div className="section narrow">
        <h2>Cleaning count — {month}</h2>
        {!stats && <p className="text-muted">Loading…</p>}
        {stats && stats.perMember.length === 0 && (
          <p className="text-muted">No active members.</p>
        )}
        {stats && stats.perMember.length > 0 && (
          <>
            <p className="text-muted">
              {stats.total} cleaning{stats.total === 1 ? '' : 's'} approved this month. Each filled box is one approved cleaning.
            </p>
            <table className="data-table cleaning-count-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Cleanings</th>
                  <th style={{ width: '60%' }}>Ticks</th>
                </tr>
              </thead>
              <tbody>
                {stats.perMember.map((m) => {
                  const boxes = Math.max(m.count, 1);
                  return (
                    <tr key={m.id} className={viewerId === m.id ? 'highlight-row' : ''}>
                      <td>{m.name}{viewerId === m.id && ' (you)'}</td>
                      <td><strong>{m.count}</strong></td>
                      <td>
                        <div className="tick-row" aria-label={`${m.count} cleaning(s) approved`}>
                          {Array.from({ length: boxes }).map((_, i) => {
                            const filled = i < m.count;
                            return (
                              <span
                                key={i}
                                className={`tick-box ${filled ? 'tick-box-filled' : ''}`}
                                title={m.dates[i] || 'not yet'}
                              >
                                {filled ? '✓' : ''}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>

      <div className="section narrow">
        <h2>Upcoming schedule</h2>
        <table className="data-table">
          <thead><tr><th>Date</th><th>Assigned to</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {schedule.map((t) => {
              const isMine = viewerId && t.assignedTo?._id === viewerId;
              return (
                <tr key={t._id} className={isMine ? 'highlight-row' : ''}>
                  <td>{new Date(t.scheduledDate).toLocaleDateString()}</td>
                  <td>{t.assignedTo?.name}{isMine && ' (you)'}</td>
                  <td><span className={`status-badge status-${t.status}`}>{t.status.replace('_', ' ')}</span></td>
                  <td>
                    {isMine && t.status !== 'approved' && t.status !== 'pending_review' && (
                      <button onClick={() => markDone(t._id)} className="btn-small">I cleaned it</button>
                    )}
                    {isMine && t.status === 'pending_review' && (
                      <span className="text-muted">Awaiting admin</span>
                    )}
                    {isMine && t.status === 'approved' && (
                      <span className="status-badge status-approved">✓ done</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isAdmin && (
        <div className="section narrow">
          <h2>Awaiting your approval</h2>
          {pendingReview.length === 0 && <p className="text-muted">Nothing pending.</p>}
          <table className="data-table">
            <thead><tr><th>Date</th><th>Member</th><th>Completed at</th><th></th></tr></thead>
            <tbody>
              {pendingReview.map((t) => (
                <tr key={t._id}>
                  <td>{new Date(t.scheduledDate).toLocaleDateString()}</td>
                  <td>{t.assignedTo?.name}</td>
                  <td>{t.completedAt ? new Date(t.completedAt).toLocaleString() : '-'}</td>
                  <td className="action-cell">
                    <button onClick={() => review(t._id, 'approve')} className="btn-small btn-success">Accept</button>
                    <button onClick={() => review(t._id, 'reject')} className="btn-small btn-danger">Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
