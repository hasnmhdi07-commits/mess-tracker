import { useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import MemberPicker from '../components/MemberPicker';
import InlineEntryEditor, { MealEditor } from '../components/InlineEntryEditor';

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function Meals() {
  const { members, refreshMembers, isAdmin, admin, pickedMemberId } = useAuth();
  const [date, setDate] = useState(todayStr());
  const [lunch, setLunch] = useState(1);
  const [dinner, setDinner] = useState(1);
  const [skipped, setSkipped] = useState(false);
  const [skipReason, setSkipReason] = useState('');
  const [history, setHistory] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // The "subject" of this form's write is whichever member the picker
  // is currently set to. When the admin JWT is in play and no member
  // is picked, fall back to the first active member in the roster —
  // admins themselves are observers and the backend rejects admin-as-
  // subject with 403 "Members only — admins cannot submit entries".
  const firstMemberId =
    members && members.length > 0 ? members[0]._id : '';
  const memberId = pickedMemberId || firstMemberId;

  const selectedMember = (members || []).find((m) => m._id === memberId) || null;
  const postingAsAdmin = isAdmin && !pickedMemberId;

  // Anyone signed in (admin via JWT or guest via the picker) can
  // edit entries — the inline editor is no longer admin-only.
  const canEdit = isAdmin || !!pickedMemberId;

  function loadHistory(id) {
    if (!id || postingAsAdmin) {
      setHistory([]);
      return;
    }
    api.get(`/meals/member/${id}`).then((res) => setHistory(res.data)).catch(() => setHistory([]));
  }

  // Replace one row in the history list by id. Used by the inline
  // editor's onSaved callback so the table updates without a refetch.
  function replaceHistoryRow(updated) {
    setHistory((rows) =>
      rows.map((r) => (r._id === updated._id ? { ...r, ...updated } : r))
    );
  }

  useEffect(() => {
    loadHistory(memberId);
  }, [memberId]);

  async function handleSubmit(e) {
    e.preventDefault();
    setMessage('');
    setError('');
    if (!memberId) {
      setError('Pick a member from the "Submit for" dropdown first.');
      return;
    }
    try {
      await api.post('/meals', {
        date,
        breakfast: 0,
        lunch: skipped ? 0 : lunch,
        dinner: skipped ? 0 : dinner,
        skipped,
        skipReason,
        onBehalfOf: memberId
      });
      setMessage(`Meal saved for ${selectedMember?.name || 'member'}.`);
      loadHistory(memberId);
      refreshMembers();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save meal entry');
    }
  }

  return (
    <div className="page">
      <h1>Log meals</h1>

      <MemberPicker id="meals-member" label="Submit for" mode="other" />

      {!memberId && !isAdmin && (
        <p className="info-banner">Add a member on the <strong>Members</strong> page first.</p>
      )}

      {memberId && !postingAsAdmin && (
        <form onSubmit={handleSubmit} className="form-card">
          <label>Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>

          <label className="checkbox-row">
            <input type="checkbox" checked={skipped} onChange={(e) => setSkipped(e.target.checked)} />
            {selectedMember ? `${selectedMember.name} is skipping meals today` : 'Skipping meals today'}
          </label>

          {skipped ? (
            <label>Reason (optional)
              <input value={skipReason} onChange={(e) => setSkipReason(e.target.value)} placeholder="e.g. away this weekend" />
            </label>
          ) : (
            <div className="meal-count-row">
              <label>Lunch
                <input type="number" min="0" max="3" step="0.5" value={lunch} onChange={(e) => setLunch(+e.target.value)} />
              </label>
              <label>Dinner
                <input type="number" min="0" max="3" step="0.5" value={dinner} onChange={(e) => setDinner(+e.target.value)} />
              </label>
            </div>
          )}

          {message && <p className="success-text">{message}</p>}
          {error && <p className="error-text">{error}</p>}
          <button type="submit">Save entry</button>
        </form>
      )}

      {postingAsAdmin && (
        <p className="info-banner">
          Admins can't post their own meals — pick a member from the dropdown above (or ask them to log in as themselves).
        </p>
      )}

      <div className="section narrow">
        <h2>Recent entries{selectedMember ? ` — ${selectedMember.name}` : ''}{canEdit && memberId && !postingAsAdmin ? ' — click Edit to fix' : ''}</h2>
        <table className="data-table">
          <thead>
            <tr><th>Date</th><th>Meals</th>{canEdit && memberId && !postingAsAdmin ? <th></th> : null}</tr>
          </thead>
          <tbody>
            {history.map((h) =>
              canEdit && memberId && !postingAsAdmin ? (
                <InlineEntryEditor
                  key={h._id}
                  type="meal"
                  row={h}
                  colspan={3}
                  onSaved={replaceHistoryRow}
                >
                  {(fields, setField) => (
                    <>
                      <td>{new Date(h.date).toLocaleDateString()}</td>
                      <td>
                        {fields ? (
                          <MealEditor fields={fields} setField={setField} />
                        ) : h.skipped ? (
                          <span className="muted">Skipped{h.skipReason ? ` — ${h.skipReason}` : ''}</span>
                        ) : (
                          `${(h.lunch || 0) + (h.dinner || 0)} (L${h.lunch || 0} D${h.dinner || 0})`
                        )}
                      </td>
                    </>
                  )}
                </InlineEntryEditor>
              ) : (
                <tr key={h._id}>
                  <td>{new Date(h.date).toLocaleDateString()}</td>
                  <td>{h.skipped ? 'Skipped' : `${(h.lunch || 0) + (h.dinner || 0)} (L${h.lunch || 0} D${h.dinner || 0})`}</td>
                </tr>
              )
            )}
            {history.length === 0 && (
              <tr><td colSpan={canEdit && memberId && !postingAsAdmin ? 3 : 2} className="muted">No entries yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
