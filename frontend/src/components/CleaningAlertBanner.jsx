import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';

// Same wording logic as <CleaningCountdown/> but duplicated here so the
// banner stays self-contained (no need to import the helper from the
// Dashboard page module). Three messages:
//   days === 1 → "tomorrow"
//   days >= 2  → "X days later"
//   days <= 0  → handled by the "due today" branch above
function dueLabel(daysUntilDue) {
  if (daysUntilDue === 1) return 'tomorrow';
  if (typeof daysUntilDue === 'number' && daysUntilDue >= 2) {
    return `${daysUntilDue} days later`;
  }
  if (daysUntilDue === 0) return 'today';
  return `in ${daysUntilDue} days`;
}

/**
 * Always-on cleaning reminder. Rendered once in App.jsx so the alert
 * appears on every page (Dashboard, Meals, Expenses, Cleaning, …).
 *
 * Reads the latest `/cleaning-status` payload from AuthContext (the
 * provider polls it every 15s). Renders nothing when there is nothing
 * to remind about.
 */
export default function CleaningAlertBanner() {
  const { cleaning, pickedMemberId, admin, isAdmin, members } = useAuth();

  const viewerId = pickedMemberId && pickedMemberId.startsWith('admin:')
    ? pickedMemberId.slice('admin:'.length)
    : pickedMemberId;

  const viewerName = useMemo(() => {
    if (!viewerId) return '';
    if (admin && viewerId === admin._id) return admin.name;
    const m = (members || []).find((mm) => mm._id === viewerId);
    return m ? m.name : '';
  }, [viewerId, admin, members]);

  // Always show the banner for any viewer as long as the backend
  // returned a task. Otherwise we have nothing to report — let the
  // route remain silent. Wording inside `body` is what tells you who
  // is on the hook (you vs somebody else).
  if (!cleaning || !cleaning.myTask) {
    return null;
  }

  // Pick whichever name the backend already gave us. `headsupName`
  // is the global-next-up name from the no-viewer fallback; for the
  // viewer-scoped path we look it up on the roster from the assigned
  // task by id, falling back to a generic label.
  const headsupName = cleaning.headsupName
    || (members.find((m) => String(m._id) === String(cleaning.myTask.assignedTo))?.name)
    || 'Someone';

  const tone = cleaning.isMyTurn
    ? (cleaning.myTask.status || 'due')
    : 'headsup';

  const scheduledDate = cleaning.myTask.scheduledDate;
  const dateText = scheduledDate ? `(${new Date(scheduledDate).toLocaleDateString()})` : '';

  let body;
  if (cleaning.isMyTurn && viewerName) {
    // Viewer is the one whose turn it is today.
    const nextText = cleaning.nextMembers.length > 0
      ? ` · Next up: ${cleaning.nextMembers.map((m) => m.name).join(', ')}`
      : '';
    const pendingSuffix = cleaning.myTask.status === 'pending_review'
      ? ' — awaiting admin approval'
      : '';
    body = (
      <>
        🧹 It's {viewerName.split(' ')[0]}'s turn to clean the toilet today
        {pendingSuffix}
        {nextText}
        {' '}· Mark it done on the Cleaning page
      </>
    );
  } else {
    // Global, viewer-agnostic alert. Shows for EVERY picker — even
    // someone whose turn it isn't — so the next-up reminder reaches
    // the whole house instead of only the assignee.
    const firstName = headsupName.split(' ')[0];
    const nextText = cleaning.nextMembers.length > 0
      ? ` · Next up: ${cleaning.nextMembers.map((m) => m.name).join(', ')}`
      : '';
    const pendingSuffix = cleaning.myTask.status === 'pending_review'
      ? ' — awaiting admin approval'
      : '';
    body = (
      <>
        🧹 It's {firstName}'s turn to clean the toilet today{pendingSuffix}
        {nextText}
        {' '}· Mark it done on the Cleaning page
      </>
    );
  }

  return (
    <div className="cleaning-marquee-wrap">
      <div
        className={`cleaning-marquee cleaning-marquee-${tone}`}
        role="alert"
      >
        <div className="cleaning-marquee-track">
          <span className="cleaning-marquee-text">{body}</span>
          <span className="cleaning-marquee-text" aria-hidden="true">{body}</span>
        </div>
      </div>
    </div>
  );
}
