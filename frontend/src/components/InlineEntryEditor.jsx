import { useEffect, useState } from 'react';
import api from '../api/client';

// Reusable admin-only inline edit affordance for meal / expense /
// deposit entries. Renders TWO <tr> elements: the read/edit row
// (replacing the parent's own <tr>) and, only after the user opens
// the history panel, an audit-trail row that spans the table.
//
// Usage from a parent table:
//
//   rows.map((row) => (
//     <InlineEntryEditor
//       key={row._id}
//       type="meal"
//       row={row}
//       colspan={5}
//       onSaved={(updated) => replaceRowInState(updated)}
//     >
//       {(editableFields, setField) => (
//         <>
//           <td>{new Date(row.date).toLocaleDateString()}</td>
//           <td>{row._memberName}</td>
//           <td>
//             {editableFields
//               ? <MealEditor fields={editableFields} setField={setField} />
//               : row.skipped ? 'Skipped' : row.breakfast + row.lunch + row.dinner}
//           </td>
//         </>
//       )}
//     </InlineEntryEditor>
//   ))
//
// The children render-prop receives `editableFields` (null when not
// editing) so the cell knows whether to render the read-only view or
// the inputs.

export default function InlineEntryEditor({
  type,
  row,
  colspan,
  onSaved,
  children
}) {
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState(() => pickEditableFields(type, row));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Re-sync when the parent passes a fresh row (e.g. after a refetch).
    setFields(pickEditableFields(type, row));
  }, [type, row]);

  function setField(name, value) {
    setFields((prev) => ({ ...prev, [name]: value }));
  }

  function startEdit() {
    setEditing(true);
    setReason('');
    setError('');
    setFields(pickEditableFields(type, row));
  }
  function cancelEdit() {
    setEditing(false);
    setReason('');
    setError('');
  }

  async function saveEdit() {
    if (!reason.trim()) {
      setError('Reason is required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.patch(`/edits/${type}/${row._id}`, {
        ...fields,
        reason: reason.trim()
      });
      setEditing(false);
      setReason('');
      if (onSaved) onSaved(res.data.entry);
    } catch (err) {
      const detail = err.response?.data?.error || err.message;
      setError(detail ? `${detail} (status ${err.response?.status || '?'})` : 'Could not save edit');
    } finally {
      setBusy(false);
    }
  }

  const editableFields = editing ? fields : null;

  return (
    <>
      <tr className={editing ? 'row-editing' : ''}>
        {children(editableFields, setField)}
        <td className="row-actions-cell">
          {editing ? (
            <EditorFooter
              reason={reason}
              setReason={setReason}
              error={error}
              busy={busy}
              saveEdit={saveEdit}
              cancelEdit={cancelEdit}
            />
          ) : (
            <div className="row-actions">
              <button onClick={startEdit} className="btn-small" disabled={busy}>
                Edit
              </button>
            </div>
          )}
        </td>
      </tr>
    </>
  );
}

// ─── Editors ────────────────────────────────────────────────────
export function MealEditor({ fields, setField }) {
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

export function MoneyEditor({ fields, setField }) {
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

// ─── Internals ──────────────────────────────────────────────────
function pickEditableFields(type, row) {
  if (type === 'meal') {
    return {
      lunch: row.lunch ?? 0,
      dinner: row.dinner ?? 0,
      skipped: !!row.skipped,
      skipReason: row.skipReason || ''
    };
  }
  return {
    amount: row.amount,
    note: row.note || ''
  };
}

function EditorFooter({ reason, setReason, error, busy, saveEdit, cancelEdit }) {
  return (
    <div className="inline-editor-footer">
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="reason (required)"
        className="inline-reason"
      />
      <div className="inline-editor-buttons">
        <button onClick={saveEdit} className="btn-small" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button onClick={cancelEdit} className="btn-small btn-ghost" disabled={busy}>
          Cancel
        </button>
      </div>
      {error && <p className="error-text inline-error">{error}</p>}
    </div>
  );
}