import { useAuth } from '../context/AuthContext';

/**
 * Per-page "Submit for" member picker.
 *
 * Behavior:
 *   - Lists every active member from the roster.
 *   - When the current user is signed in as admin, prepends an
 *     "Admin (yourself)" entry — useful when the admin is also
 *     eating and wants their name to match what other members see.
 *   - Selection is persisted to localStorage via AuthContext so
 *     the X-Actor-Id header is set on every API call.
 *
 * Note: there is intentionally no "Admin sign in" button next to the
 * dropdown — the navbar already exposes that link in the top-right
 * corner. Adding it here would be redundant.
 *
 * Props:
 *   - id        : HTML id for the <select> (required for label binding)
 *   - label     : visible label, e.g. "Submit for" or "View as"
 *   - mode      : 'self' | 'other'
 *       self  — selection describes the human pressing the button
 *               (admin may also pick "Admin (yourself)")
 *       other — selection describes a different member to view/act on
 *   - showAdminRow : bool, whether to render the "Admin (yourself)" entry
 */
export default function MemberPicker({
  id,
  label = 'Submit for',
  mode = 'other',
  showAdminRow = true,
  extra = null
}) {
  const { members, admin, isAdmin, pickedMemberId, pickMemberId, membersLoading, membersError } = useAuth();

  const adminId = admin ? `admin:${admin._id}` : null;

  function onChange(e) {
    const v = e.target.value;
    // The "Admin (yourself)" row uses a synthetic id prefixed with
    // "admin:" so it never collides with a real member id. When
    // selected, we don't write anything to pickedMemberId — the
    // admin's JWT carries their identity automatically.
    if (v && v.startsWith('admin:')) {
      pickMemberId('');
    } else {
      pickMemberId(v);
    }
  }

  // Display the admin row's selection when the admin JWT is in play
  // and no guest member has been picked.
  const displayValue =
    pickedMemberId ||
    (mode === 'self' && isAdmin ? adminId : '');

  const list = members || [];
  const hasMembers = list.length > 0;

  return (
    <div className="form-card member-picker">
      <label htmlFor={id}>{label}</label>
      <div className="member-picker-row">
        <select id={id} value={displayValue} onChange={onChange} disabled={!hasMembers && membersLoading}>
          {membersLoading && !hasMembers && (
            <option value="">Loading members…</option>
          )}
          {!membersLoading && !hasMembers && (
            <option value="">No members yet — add one on the Members page</option>
          )}
          {showAdminRow && isAdmin && mode === 'self' && (
            <option value={adminId}>🛡 Admin ({admin?.name || 'yourself'})</option>
          )}
          {list.map((m) => (
            <option key={m._id} value={m._id}>{m.name}</option>
          ))}
        </select>
      </div>
      {membersError && <p className="error-text">{membersError}</p>}
      {extra}
    </div>
  );
}