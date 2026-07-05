import { useEffect, useMemo, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import MemberPicker from '../components/MemberPicker';
import InlineEntryEditor, { MoneyEditor } from '../components/InlineEntryEditor';

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function Expenses() {
  const { members, isAdmin, pickedMemberId, refreshMembers } = useAuth();
  const [tab, setTab] = useState('expense'); // 'expense' | 'deposit'
  const [date, setDate] = useState(todayStr());
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [expenses, setExpenses] = useState([]);
  const [deposits, setDeposits] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const firstMemberId =
    members && members.length > 0 ? members[0]._id : '';
  const memberId = pickedMemberId || firstMemberId;

  const selectedMember = useMemo(
    () => (members || []).find((m) => m._id === memberId) || null,
    [members, memberId]
  );
  const postingAsAdmin = isAdmin && !pickedMemberId;

  // Anyone signed in (admin via JWT or guest via the picker) can
  // edit entries — the inline editor is no longer admin-only.
  const canEdit = isAdmin || !!pickedMemberId;

  function loadData() {
    api.get('/expenses').then((res) => setExpenses(res.data)).catch(() => setExpenses([]));
    if (memberId) {
      api.get(`/deposits/member/${memberId}`).then((res) => setDeposits(res.data)).catch(() => setDeposits([]));
    } else {
      setDeposits([]);
    }
  }

  // Replace one row in either list. Used by the inline editor's
  // onSaved so the table updates without a refetch.
  function replaceDeposit(updated) {
    setDeposits((rows) =>
      rows.map((r) => (r._id === updated._id ? { ...r, ...updated } : r))
    );
  }
  function replaceExpense(updated) {
    setExpenses((rows) =>
      rows.map((r) => (r._id === updated._id ? { ...r, ...updated } : r))
    );
  }

  useEffect(loadData, [memberId]);

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    if (!memberId) {
      setError('Pick a member from the "Submit for" dropdown first.');
      return;
    }
    const endpoint = tab === 'expense' ? '/expenses' : '/deposits';
    try {
      await api.post(endpoint, { date, amount: +amount, note, onBehalfOf: memberId });
      setMessage(`Saved for ${selectedMember?.name || 'member'}.`);
      setAmount('');
      setNote('');
      loadData();
      refreshMembers();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save entry');
    }
  }

  return (
    <div className="page">
      <h1>Bazar &amp; deposits</h1>

      {/* Two-column layout: picker + tabs + entry form on the left,
          recent house-wide expenses on the right. Stacks on narrow
          viewports so the form stays usable on phones. */}
      <div className="expenses-layout">
        <div className="expenses-layout__left">
          <MemberPicker id="expenses-member" label="Submit for" mode="other" />

          <div className="tab-row">
            <button className={tab === 'expense' ? 'tab active' : 'tab'} onClick={() => setTab('expense')}>Bazar expense</button>
            <button className={tab === 'deposit' ? 'tab active' : 'tab'} onClick={() => setTab('deposit')}>Fund deposit</button>
          </div>

          {!memberId && !isAdmin && (
            <p className="info-banner">Add a member on the <strong>Members</strong> page first.</p>
          )}

          {memberId && !postingAsAdmin && (
            <form onSubmit={handleSubmit} className="form-card">
              <label>Date
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </label>
              <label>Amount (৳)
                <input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required />
              </label>
              <label>Note
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={tab === 'expense' ? 'e.g. rice, oil, vegetables' : 'optional note'} />
              </label>

              {message && <p className="success-text">{message}</p>}
              {error && <p className="error-text">{error}</p>}
              <button type="submit">{tab === 'expense' ? 'Log expense' : 'Log deposit'}</button>
            </form>
          )}

          {postingAsAdmin && (
            <p className="info-banner">
              Pick a member from the dropdown above to log an expense or deposit on their behalf.
            </p>
          )}

          <div className="section">
            <h2>{selectedMember ? `${selectedMember.name}'s deposits` : 'Deposits'}{canEdit ? ' — click Edit to fix' : ''}</h2>
            <table className="data-table">
              <thead><tr><th>Date</th><th>Amount</th>{canEdit ? <th></th> : null}</tr></thead>
              <tbody>
                {deposits.map((d) =>
                  canEdit ? (
                    <InlineEntryEditor
                      key={d._id}
                      type="deposit"
                      row={d}
                      colspan={3}
                      onSaved={replaceDeposit}
                    >
                      {(fields, setField) => (
                        <>
                          <td>{new Date(d.date).toLocaleDateString()}</td>
                          <td>
                            {fields ? (
                              <MoneyEditor fields={fields} setField={setField} />
                            ) : (
                              `৳${d.amount}`
                            )}
                          </td>
                        </>
                      )}
                    </InlineEntryEditor>
                  ) : (
                    <tr key={d._id}>
                      <td>{new Date(d.date).toLocaleDateString()}</td>
                      <td>৳{d.amount}</td>
                    </tr>
                  )
                )}
                {deposits.length === 0 && (
                  <tr><td colSpan={canEdit ? 3 : 2} className="muted">No deposits yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="expenses-layout__right section">
          <h2>Recent bazar expenses (house-wide){canEdit ? ' — click Edit to fix' : ''}</h2>
          <table className="data-table">
            <thead><tr><th>Date</th><th>Paid by</th><th>Amount</th><th>Note</th>{canEdit ? <th></th> : null}</tr></thead>
            <tbody>
              {expenses.map((e) =>
                canEdit ? (
                  <InlineEntryEditor
                    key={e._id}
                    type="expense"
                    row={e}
                    colspan={5}
                    onSaved={replaceExpense}
                  >
                    {(fields, setField) => (
                      <>
                        <td>{new Date(e.date).toLocaleDateString()}</td>
                        <td>{e.paidBy?.name || '—'}</td>
                        <td>
                          {fields ? (
                            <MoneyEditor fields={fields} setField={setField} />
                          ) : (
                            `৳${e.amount}`
                          )}
                        </td>
                        <td>
                          {fields ? (
                            <input
                              value={fields.note}
                              onChange={(ev) => setField('note', ev.target.value)}
                              placeholder="note"
                            />
                          ) : (
                            e.note || <span className="muted">—</span>
                          )}
                        </td>
                      </>
                    )}
                  </InlineEntryEditor>
                ) : (
                  <tr key={e._id}>
                    <td>{new Date(e.date).toLocaleDateString()}</td>
                    <td>{e.paidBy?.name}</td>
                    <td>৳{e.amount}</td>
                    <td>{e.note}</td>
                  </tr>
                )
              )}
              {expenses.length === 0 && (
                <tr><td colSpan={canEdit ? 5 : 4} className="muted">No expenses yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
