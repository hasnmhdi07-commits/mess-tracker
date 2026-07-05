import { useEffect, useMemo, useState } from 'react';
import api from '../api/client';

// Admin-only page for editing already-approved meal / expense / deposit
// rows. The backend records one EntryEdit per field changed so the
// audit trail is a true diff. Edits inside a closed month are refused
// at the API layer.
//
// Layout: month picker on top, then three tabs (Meals, Expenses,
// Deposits), each rendering a table. Each row has an "Edit" button
// that turns the row into an inline editor. The editor has a required
// reason field and shows the existing values pre-filled. After a save
// the row updates in place and an audit-trail block is shown below it.
export default function AdminCorrections() {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [tab, setTab] = useState('meals'); // 'meals' | 'expenses' | 'deposits'

  // Active roster — used to label meal/deposit rows whose `user`
  // field is a raw id (the public /meals/member/:id endpoint doesn't
  // populate the user ref).
  const [members, setMembers] = useState([]);

  const [meals, setMeals] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [deposits, setDeposits] = useState([]);

  // Currently editing row. Each entry: { type, id, fields }.
  const [editing, setEditing] = useState(null);
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState('');
  const [editMessage, setEditMessage] = useState('');

  // Audit trail for the most recently edited entry. Cleared when a
  // new edit starts.
  const [recentAudit, setRecentAudit] = useState(null);

  const memberName = useMemo(() => {
    const m = new Map();
    for (const x of members) m.set(x._id, x.name);
    return m;
  }, [members]);

  // ─── Data loaders ─────────────────────────────────────────────
  function loadMembers() {
    api.get('/users').then((res) => setMembers(res.data)).catch(() => setMembers([]));
  }
  function loadMeals() {
    // Fan out across the active roster. For a 4-person house this
    // is fine; we can switch to a single /api/admin/meals-by-month
    // endpoint later if the house ever grows.
    const promises = members.map((m) =>
      api
        .get(`/meals/member/${m._id}`)
        .then((res) => res.data.map((row) => ({ ...row, _memberName: m.name })))
        .catch(() => [])
    );
    Promise.all(promises).then((rows) => {
      const flat = rows.flat();
      flat.sort((a, b) => new Date(b.date) - new Date(a.date));
      setMeals(flat);
    });
  }
  function loadExpenses() {
    api
      .get('/expenses')
      .then((res) => {
        const sorted = [...res.data].sort(
          (a, b) => new Date(b.date) - new Date(a.date)
        );
        setExpenses(sorted);
      })
      .catch(() => setExpenses([]));
  }
  function loadDeposits() {
    const promises = members.map((m) =>
      api
        .get(`/deposits/member/${m._id}`)
        .then((res) => res.data.map((row) => ({ ...row, _memberName: m.name })))
        .catch(() => [])
    );
    Promise.all(promises).then((rows) => {
      const flat = rows.flat();
      flat.sort((a, b) => new Date(b.date) - new Date(a.date));
      setDeposits(flat);
    });
  }

  useEffect(loadMembers, []);
  useEffect(() => {
    if (members.length === 0) return;
    loadMeals();
    loadExpenses();
    loadDeposits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members]);

  // Filter to selected month. Dates are ISO strings in the row, so
  // substring match on YYYY-MM is safe.
  const mealsInMonth = useMemo(
    () => meals.filter((m) => isoMonth(m.date) === month),
    [meals, month]
  );
  const expensesInMonth = useMemo(
    () => expenses.filter((e) => isoMonth(e.date) === month),
    [expenses, month]
  );
  const depositsInMonth = useMemo(
    () => deposits.filter((d) => isoMonth(d.date) === month),
    [deposits, month]
  );

  // ─── Edit handlers ────────────────────────────────────────────
  function startEdit(type, row) {
    setEditing({
      type,
      id: row._id,
      fields: pickEditableFields(type, row)
    });
    setEditReason('');
    setEditError('');
    setEditMessage('');
    setRecentAudit(null);
  }
  function cancelEdit() {
    setEditing(null);
    setEditReason('');
    setEditError('');
  }
  function setField(name, value) {
    setEditing((prev) => ({ ...prev, fields: { ...prev.fields, [name]: value } }));
  }

  async function saveEdit() {
    if (!editing) return;
    if (!editReason.trim()) {
      setEditError('Reason is required — it will be stored in the audit log.');
      return;
    }
    setEditError('');
    try {
      const path = `/edits/${editing.type}/${editing.id}`;
      const res = await api.patch(path, { ...editing.fields, reason: editReason.trim() });
      const updated = res.data.entry;
      if (editing.type === 'meal') {
        setMeals((rows) => rows.map((r) => (r._id === updated._id ? { ...r, ...updated } : r)));
      } else if (editing.type === 'expense') {
        setExpenses((rows) => rows.map((r) => (r._id === updated._id ? { ...r, ...updated } : r)));
      } else if (editing.type === 'deposit') {
        setDeposits((rows) => rows.map((r) => (r._id === updated._id ? { ...r, ...updated } : r)));
      }
      setRecentAudit({ type: editing.type, id: editing.id, edits: res.data.edits || [] });
      setEditMessage('Saved. Audit log updated below.');
      setEditing(null);
      setEditReason('');
    } catch (err) {
      const detail = err.response?.data?.error || err.message;
      setEditError(detail ? `${detail} (status ${err.response?.status || '?'})` : 'Could not save edit');
    }
  }

  async function openHistory(type, id) {
    setRecentAudit(null);
    try {
      const res = await api.get(`/edits/${type}/${id}`);
      setRecentAudit({ type, id, edits: res.data || [] });
    } catch {
      setRecentAudit({ type, id, edits: [] });
    }
  }

  const tableProps = {
    editing,
    editReason,
    editError,
    setEditReason,
    setField,
    startEdit,
    cancelEdit,
    saveEdit,
    openHistory,
    recentAudit
  };

  return (
    <div className="page">
      <h1>Admin corrections</h1>
      <p className="muted">
        Edit approved entries and leave an audit trail. Entries from a closed month
        cannot be edited — close the next month first if you need to back-fill.
      </p>

      <div className="form-card">
        <label>Month
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
      </div>

      <div className="tab-row">
        <button className={tab === 'meals' ? 'tab active' : 'tab'} onClick={() => setTab('meals')}>
          Meals ({mealsInMonth.length})
        </button>
        <button className={tab === 'expenses' ? 'tab active' : 'tab'} onClick={() => setTab('expenses')}>
          Expenses ({expensesInMonth.length})
        </button>
        <button className={tab === 'deposits' ? 'tab active' : 'tab'} onClick={() => setTab('deposits')}>
          Deposits ({depositsInMonth.length})
        </button>
      </div>

      {editMessage && <p className="success-text">{editMessage}</p>}
      {editError && !editing && <p className="error-text">{editError}</p>}

      {tab === 'meals' && (
        <MealsTable rows={mealsInMonth} memberName={memberName} {...tableProps} />
      )}
      {tab === 'expenses' && (
        <ExpensesTable rows={expensesInMonth} memberName={memberName} {...tableProps} />
      )}
      {tab === 'deposits' && (
        <DepositsTable rows={depositsInMonth} memberName={memberName} {...tableProps} />
      )}
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────
function isoMonth(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function pickEditableFields(type, row) {
  if (type === 'meal') {
    return {
      breakfast: row.breakfast ?? 0,
      lunch: row.lunch ?? 0,
      dinner: row.dinner ?? 0,
      skipped: !!row.skipped,
      skipReason: row.skipReason || ''
    };
  }
  // expense and deposit share the same editable surface
  return {
    amount: row.amount,
    note: row.note || ''
  };
}

// ─── Sub-tables ─────────────────────────────────────────────────
// Each table renders its own rows + a trailing audit block under
// the most recently edited row. Sharing the `tableProps` keeps the
// edit/audit chrome identical.

function MealsTable({ rows, memberName, editing, editReason, editError, setEditReason, setField, startEdit, cancelEdit, saveEdit, openHistory, recentAudit }) {
  return (
    <div className="section narrow">
      <table className="data-table">
        <thead>
          <tr><th>Date</th><th>Member</th><th>Meals</th><th></th></tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const isEditing = editing && editing.id === m._id;
            const showAudit = recentAudit && recentAudit.id === m._id;
            return (
              <RowFragment key={m._id}>
                <tr className={isEditing ? 'row-editing' : ''}>
                  <td>{new Date(m.date).toLocaleDateString()}</td>
                  <td>{m._memberName || memberName.get(String(m.user)) || '—'}</td>
                  <td>
                    {isEditing ? (
                      <MealEditor fields={editing.fields} setField={setField} />
                    ) : m.skipped ? (
                      <span className="muted">Skipped{m.skipReason ? ` — ${m.skipReason}` : ''}</span>
                    ) : (
                      `${m.breakfast + m.lunch + m.dinner} (B${m.breakfast} L${m.lunch} D${m.dinner})`
                    )}
                  </td>
                  <td>
                    {isEditing ? (
                      <EditorFooter
                        editReason={editReason}
                        setEditReason={setEditReason}
                        editError={editError}
                        saveEdit={saveEdit}
                        cancelEdit={cancelEdit}
                      />
                    ) : (
                      <div className="row-actions">
                        <button onClick={() => startEdit('meal', m)} className="btn-small">
                          Edit
                        </button>
                        <button onClick={() => openHistory('meal', m._id)} className="btn-link">
                          History
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
                {showAudit && (
                  <tr className="audit-row">
                    <td colSpan={4}>
                      <AuditBlock recentAudit={recentAudit} onRefresh={() => openHistory('meal', m._id)} />
                    </td>
                  </tr>
                )}
              </RowFragment>
            );
          })}
          {rows.length === 0 && (
            <tr><td colSpan={4} className="muted">No meal entries for this month.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function ExpensesTable({ rows, memberName, editing, editReason, editError, setEditReason, setField, startEdit, cancelEdit, saveEdit, openHistory, recentAudit }) {
  return (
    <div className="section narrow">
      <table className="data-table">
        <thead><tr><th>Date</th><th>Paid by</th><th>Amount</th><th>Note</th><th></th></tr></thead>
        <tbody>
          {rows.map((e) => {
            const isEditing = editing && editing.id === e._id;
            const showAudit = recentAudit && recentAudit.id === e._id;
            return (
              <RowFragment key={e._id}>
                <tr className={isEditing ? 'row-editing' : ''}>
                  <td>{new Date(e.date).toLocaleDateString()}</td>
                  <td>{e.paidBy?.name || '—'}</td>
                  <td>
                    {isEditing ? (
                      <MoneyEditor fields={editing.fields} setField={setField} />
                    ) : (
                      `৳${e.amount}`
                    )}
                  </td>
                  <td>
                    {isEditing ? (
                      <input
                        value={editing.fields.note}
                        onChange={(ev) => setField('note', ev.target.value)}
                        placeholder="note"
                      />
                    ) : (
                      e.note || <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    {isEditing ? (
                      <EditorFooter
                        editReason={editReason}
                        setEditReason={setEditReason}
                        editError={editError}
                        saveEdit={saveEdit}
                        cancelEdit={cancelEdit}
                      />
                    ) : (
                      <div className="row-actions">
                        <button onClick={() => startEdit('expense', e)} className="btn-small">
                          Edit
                        </button>
                        <button onClick={() => openHistory('expense', e._id)} className="btn-link">
                          History
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
                {showAudit && (
                  <tr className="audit-row">
                    <td colSpan={5}>
                      <AuditBlock recentAudit={recentAudit} onRefresh={() => openHistory('expense', e._id)} />
                    </td>
                  </tr>
                )}
              </RowFragment>
            );
          })}
          {rows.length === 0 && (
            <tr><td colSpan={5} className="muted">No expenses for this month.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function DepositsTable({ rows, memberName, editing, editReason, editError, setEditReason, setField, startEdit, cancelEdit, saveEdit, openHistory, recentAudit }) {
  return (
    <div className="section narrow">
      <table className="data-table">
        <thead><tr><th>Date</th><th>Member</th><th>Amount</th><th>Note</th><th></th></tr></thead>
        <tbody>
          {rows.map((d) => {
            const isEditing = editing && editing.id === d._id;
            const showAudit = recentAudit && recentAudit.id === d._id;
            return (
              <RowFragment key={d._id}>
                <tr className={isEditing ? 'row-editing' : ''}>
                  <td>{new Date(d.date).toLocaleDateString()}</td>
                  <td>{d._memberName || memberName.get(String(d.user)) || '—'}</td>
                  <td>
                    {isEditing ? (
                      <MoneyEditor fields={editing.fields} setField={setField} />
                    ) : (
                      `৳${d.amount}`
                    )}
                  </td>
                  <td>
                    {isEditing ? (
                      <input
                        value={editing.fields.note}
                        onChange={(ev) => setField('note', ev.target.value)}
                        placeholder="note"
                      />
                    ) : (
                      d.note || <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    {isEditing ? (
                      <EditorFooter
                        editReason={editReason}
                        setEditReason={setEditReason}
                        editError={editError}
                        saveEdit={saveEdit}
                        cancelEdit={cancelEdit}
                      />
                    ) : (
                      <div className="row-actions">
                        <button onClick={() => startEdit('deposit', d)} className="btn-small">
                          Edit
                        </button>
                        <button onClick={() => openHistory('deposit', d._id)} className="btn-link">
                          History
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
                {showAudit && (
                  <tr className="audit-row">
                    <td colSpan={5}>
                      <AuditBlock recentAudit={recentAudit} onRefresh={() => openHistory('deposit', d._id)} />
                    </td>
                  </tr>
                )}
              </RowFragment>
            );
          })}
          {rows.length === 0 && (
            <tr><td colSpan={5} className="muted">No deposits for this month.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// Tiny fragment wrapper so we can return multiple <tr> elements per
// row from a map() callback without a div (which would break the
// table layout).
function RowFragment({ children }) {
  return <>{children}</>;
}

// Inline editors for the three entry types. Each one is a small
// field group; the row's right-hand cell hosts the save/cancel
// buttons + the required reason input via EditorFooter.

function MealEditor({ fields, setField }) {
  return (
    <div className="inline-editor">
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={!!fields.skipped}
          onChange={(e) => setField('skipped', e.target.checked)}
        />
        Skipped
      </label>
      {fields.skipped ? (
        <input
          value={fields.skipReason}
          onChange={(e) => setField('skipReason', e.target.value)}
          placeholder="reason"
        />
      ) : (
        <div className="meal-count-row">
          <label>Breakfast
            <input type="number" min="0" max="3" step="0.5" value={fields.breakfast}
              onChange={(e) => setField('breakfast', +e.target.value)} />
          </label>
          <label>Lunch
            <input type="number" min="0" max="3" step="0.5" value={fields.lunch}
              onChange={(e) => setField('lunch', +e.target.value)} />
          </label>
          <label>Dinner
            <input type="number" min="0" max="3" step="0.5" value={fields.dinner}
              onChange={(e) => setField('dinner', +e.target.value)} />
          </label>
        </div>
      )}
    </div>
  );
}

function MoneyEditor({ fields, setField }) {
  return (
    <input
      type="number"
      min="0"
      step="0.01"
      value={fields.amount}
      onChange={(e) => setField('amount', +e.target.value)}
      className="inline-amount"
    />
  );
}

function EditorFooter({ editReason, setEditReason, editError, saveEdit, cancelEdit }) {
  return (
    <div className="inline-editor-footer">
      <input
        value={editReason}
        onChange={(e) => setEditReason(e.target.value)}
        placeholder="reason (required)"
        className="inline-reason"
      />
      <div className="inline-editor-buttons">
        <button onClick={saveEdit} className="btn-small">Save</button>
        <button onClick={cancelEdit} className="btn-small btn-ghost">Cancel</button>
      </div>
      {editError && <p className="error-text inline-error">{editError}</p>}
    </div>
  );
}

// Audit-trail block shown under a row that was just edited (or whose
// history the admin explicitly opened). Newest edits first.
function AuditBlock({ recentAudit, onRefresh }) {
  return (
    <div className="audit-block">
      <div className="audit-block-header">
        <strong>Audit trail</strong>
        <span className="muted"> ({recentAudit.edits.length} change{recentAudit.edits.length === 1 ? '' : 's'})</span>
        <button onClick={onRefresh} className="btn-link">Refresh</button>
      </div>
      {recentAudit.edits.length === 0 ? (
        <p className="muted">No edits yet.</p>
      ) : (
        <ul className="audit-list">
          {recentAudit.edits.map((e) => (
            <li key={e._id}>
              <strong>{e.field}</strong>: {e.oldValue || '∅'} → {e.newValue || '∅'}
              <span className="muted"> — {e.reason}</span>
              <span className="muted"> — {e.editedBy?.name || 'admin'} on {new Date(e.editedAt).toLocaleString()}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
