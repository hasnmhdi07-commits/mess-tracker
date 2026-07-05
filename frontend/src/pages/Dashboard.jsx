import { useEffect, useMemo, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

function currentMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function Dashboard() {
  // pickedMemberId now lives in AuthContext (persisted to localStorage so
  // it survives navigation and gets attached as X-Actor-Id by the axios
  // interceptor on every write). The marquee + "X's balance" card scope
  // to whichever member is picked here.
  const { members, isAdmin, pickedMemberId, admin, cleaning } = useAuth();
  const [summary, setSummary] = useState(null);
  const [recent, setRecent] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [closing, setClosing] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [month, setMonth] = useState(currentMonthStr());

  // "Admin (yourself)" row uses synthetic id "admin:<admin._id>".
  // Strip that prefix when matching against summary.perMember[].userId.
  const viewerId = pickedMemberId && pickedMemberId.startsWith('admin:')
    ? pickedMemberId.slice('admin:'.length)
    : pickedMemberId;
  const viewerName = useMemo(() => {
    if (!viewerId) return '';
    if (admin && viewerId === admin._id) return admin.name;
    const m = (members || []).find((mm) => mm._id === viewerId);
    return m ? m.name : '';
  }, [viewerId, members, admin]);

  useEffect(() => {
    setMessage('');
    setError('');
    api.get(`/summary/${month}`).then((res) => setSummary(res.data)).catch((err) => {
      setError(err.response?.data?.error || 'Could not load summary');
    });
    api.get(`/meals/recent?month=${month}`).then((res) => setRecent(res.data)).catch((err) => {
      console.error('meals/recent failed', err);
    });
    if (viewerId) {
      api.get(`/notifications?for=${viewerId}`).then((res) => setNotifications(res.data)).catch(() => {});
    } else {
      setNotifications([]);
    }
    // Cleaning-status is now polled globally by AuthContext and rendered
    // by <CleaningAlertBanner/> so the alert is visible on every page.
  }, [month, viewerId]);

  async function closeMonth() {
    if (!summary) return;
    const typed = window.prompt(
      `This will permanently drop every meal entry, expense, deposit, and notification in ${month}.\n\n` +
      `Summary of what's about to be archived:\n` +
      `  Bazar: ৳${summary.totalExpense}\n` +
      `  Meals: ${summary.totalMeals}\n` +
      `  Deposited: ৳${summary.totalDeposited}\n` +
      `  Meal rate: ৳${summary.mealRate}\n\n` +
      `Cleaning tasks and rotation are NOT touched.\n\n` +
      `Type CLOSE ${month} to confirm:`
    );
    if (typed !== `CLOSE ${month}`) return;
    setClosing(true);
    setError('');
    setMessage('');
    try {
      const res = await api.post('/admin/close-month', { month });
      setMessage(
        `${month} closed. Archived: ${res.data.totals.totalMeals} meals, ৳${res.data.totals.totalExpense} bazar, ` +
        `${res.data.totals.totalDeposited} deposited. Dropped ${res.data.deletedCounts.mealEntries} meal(s), ` +
        `${res.data.deletedCounts.expenses} expense(s), ${res.data.deletedCounts.deposits} deposit(s), ` +
        `${res.data.deletedCounts.notifications} notification(s).`
      );
      const fresh = await api.get(`/summary/${month}`);
      setSummary(fresh.data);
      setNotifications([]);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not close month');
    } finally {
      setClosing(false);
    }
  }

  async function autoFillToday() {
    setError('');
    setMessage('');
    setAutoFilling(true);
    try {
      const res = await api.post('/admin/auto-fill-meals');
      setMessage(
        `Auto-filled meals for ${res.data.day ? res.data.day.slice(0, 10) : 'today'}: ` +
        `${res.data.filled} missing entries, ${res.data.skipped} already present ` +
        `(${res.data.members} members total).`
      );
      // Refresh the recent meals grid so the new rows show up.
      const fresh = await api.get(`/meals/recent?month=${month}`);
      setRecent(fresh.data);
      const summary = await api.get(`/summary/${month}`);
      setSummary(summary.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not auto-fill meals');
    } finally {
      setAutoFilling(false);
    }
  }

  async function downloadXlsx() {
    setError('');
    setMessage('');
    try {
      const res = await api.get(`/export/month/${month}`, { responseType: 'blob' });
      const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
      // If the server actually returned a JSON error (e.g. 401, 500) the
      // axios `responseType: 'blob'` request will still surface it as a
      // blob but with a JSON content-type. Detect that and show the
      // error inline instead of writing a broken .xlsx to disk.
      const ct = (res.headers && (res.headers['content-type'] || res.headers['Content-Type'])) || '';
      if (ct.includes('application/json')) {
        const text = await blob.text();
        let msg = 'Could not download export';
        try {
          const parsed = JSON.parse(text);
          msg = parsed.detail || parsed.error || msg;
        } catch { /* keep default */ }
        setError(`Export failed: ${msg}`);
        return;
      }
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${month}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setMessage(`Downloaded ${month}.xlsx`);
    } catch (err) {
      // axios can throw on non-2xx; the response body may still be a
      // JSON blob. Try to extract the server's error message.
      let msg = 'Could not download export';
      if (err.response && err.response.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          msg = parsed.detail || parsed.error || msg;
        } catch { /* keep default */ }
      } else if (err.response && err.response.data && err.response.data.error) {
        msg = err.response.data.error;
      }
      setError(`Export failed: ${msg}`);
    }
  }

  if (error) return <div className="page"><p className="error-text">{error}</p></div>;
  if (!summary) return <div className="page">Loading dashboard…</div>;

  return (
    <div className="page">
      <div className="dashboard-header">
        <h1>This month — {summary.month}{viewerName ? ` · ${viewerName}` : ''}</h1>
        <div className="dashboard-controls">
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Select month"
          />
          {isAdmin && (
            <>
              <button onClick={downloadXlsx} className="btn-small">Download .xlsx</button>
              <button
                onClick={autoFillToday}
                disabled={autoFilling}
                className="btn-small"
                title="Auto-fill today's meal entries: any member without a submission gets one (zeroed, marked as auto-counted)."
              >
                {autoFilling ? 'Auto-filling…' : 'Auto-fill today'}
              </button>
              <button
                onClick={closeMonth}
                disabled={closing || !summary || (summary.totalMeals === 0 && summary.totalExpense === 0 && summary.totalDeposited === 0)}
                className="btn-small btn-danger"
                title="Archive the current month and drop all meal/expense/deposit/notification data. Cleaning rotation is preserved."
              >
                {closing ? 'Closing…' : `Close ${month} & reset`}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="card-row summary-cards">
        <div className="stat-card">
          <span className="stat-label">Meal rate</span>
          <span className="stat-value">৳{summary.mealRate}</span>
          <span className="stat-sub">per meal</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Total bazar spend</span>
          <span className="stat-value">৳{summary.totalExpense}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Total meals eaten</span>
          <span className="stat-value">{summary.totalMeals}</span>
        </div>
        <div
          className={`stat-card ${(summary.totalDeposited - summary.totalExpense) >= 0 ? 'stat-positive' : 'stat-negative'}`}
          title="Total deposits minus total bazar expenses this month. Sum of all members' balances."
        >
          <span className="stat-label">House fund</span>
          <span className="stat-value">৳{summary.totalDeposited - summary.totalExpense}</span>
          <span className="stat-sub">deposited − bazar</span>
        </div>
      </div>

      {message && <p className="success-text">{message}</p>}

      {notifications.length > 0 && (
        <div className="section">
          <h2>Notifications</h2>
          <ul className="notification-list">
            {notifications.map((n) => (
              <li key={n._id} className={n.read ? 'read' : 'unread'}>{n.message}</li>
            ))}
          </ul>
        </div>
      )}

      {recent && recent.members && recent.members.length > 0 && (
        <div className="section">
          <h2>{recent.month || month} — meals per member</h2>
          <div className="table-scroll">
            <table className="data-table recent-meals-table">
              <thead>
                <tr>
                  <th>Date</th>
                  {recent.members.map((m) => (
                    <th key={m.id} className={viewerId === m.id ? 'highlight-row' : ''}>{m.name}</th>
                  ))}
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {recent.days.map((row) => {
                  const rowTotal = recent.members.reduce((s, m) => s + (row.meals[m.id] || 0), 0);
                  return (
                    <tr key={row.date}>
                      <td>{new Date(row.date).toLocaleDateString()}</td>
                      {recent.members.map((m) => (
                        <td key={m.id} className={`${(row.meals[m.id] || 0) > 0 ? 'text-positive' : 'text-muted'} ${viewerId === m.id ? 'highlight-row' : ''}`}>
                          {row.meals[m.id] || '-'}
                        </td>
                      ))}
                      <td><strong>{rowTotal}</strong></td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td><strong>Total</strong></td>
                  {recent.members.map((m) => (
                    <td key={m.id} className={viewerId === m.id ? 'highlight-row' : ''}>
                      <strong>{recent.totalByMember[m.id] || 0}</strong>
                    </td>
                  ))}
                  <td>
                    <strong>
                      {recent.members.reduce((s, m) => s + (recent.totalByMember[m.id] || 0), 0)}
                    </strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      <div className="section">
        <h2>Everyone's balance</h2>
        <table className="data-table">
          <thead>
            <tr><th>Member</th><th>Meals</th><th>Deposited</th><th>Cost</th><th>Balance</th></tr>
          </thead>
          <tbody>
            {summary.perMember.map((m) => {
              const isPicked = viewerId === m.userId;
              const owes = m.balance < 0;
              return (
                <tr key={m.userId} className={isPicked ? 'highlight-row' : ''}>
                  <td>{m.name}{isPicked && ' ←'}</td>
                  <td>{m.meals}</td>
                  <td>৳{m.deposited}</td>
                  <td>৳{m.cost}</td>
                  <td className={m.balance >= 0 ? 'text-positive' : 'text-negative'}>
                    ৳{m.balance}
                    {owes && <span className="due-badge">DUE</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
