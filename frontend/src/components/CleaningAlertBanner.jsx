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
  const { cleaning, admin, isAdmin, members } = useAuth();

  const assignedName = useMemo(() => {
    if (!cleaning?.myTask) return '';
    return cleaning.myTask.assignedToName
      || cleaning.headsupName
      || (members.find((m) => String(m._id) === String(cleaning.myTask.assignedTo))?.name)
      || '';
  }, [cleaning, members]);

  // Always show the banner for any viewer as long as the backend
  // returned a task. Otherwise we have nothing to report — let the
  // route remain silent. Wording inside `body` is what tells you who
  // is on the hook (you vs somebody else).
  if (!cleaning || !cleaning.myTask) {
    return null;
  }

  // Prefer the task's explicit assigned-to name supplied by the
  // backend. Fallback to the `headsupName` field if present, then
  // to a roster lookup for backward compatibility.
  const headsupName = cleaning.myTask?.assignedToName
    || cleaning.headsupName
    || (members.find((m) => String(m._id) === String(cleaning.myTask?.assignedTo))?.name)
    || 'Someone';

  const tone = cleaning.isMyTurn
    ? (cleaning.myTask.status || 'due')
    : 'headsup';

  const nextTaskDate = cleaning.nextTaskDate ? new Date(cleaning.nextTaskDate) : null;
  const dateText = nextTaskDate ? `on ${nextTaskDate.toLocaleDateString()}` : '';
  const firstName = headsupName.split(' ')[0];
  const pendingSuffix = cleaning.myTask.status === 'pending_review'
    ? ' — awaiting admin approval'
    : '';

  let body;
  if (cleaning.isMyTurn) {
    const nextText = cleaning.nextMembers.length > 0
      ? ` · Next up: ${cleaning.nextMembers.map((m) => m.name).join(', ')}`
      : '';
    body = (
      <>
        🧹 It's {headsupName.split(' ')[0]}'s turn to clean the toilet today
        {pendingSuffix}
        {nextText}
        {' '}· Mark it done on the Cleaning page
      </>
    );
  } else {
    const nextText = cleaning.nextMembers.length > 0
      ? ` · After that: ${cleaning.nextMembers.map((m) => m.name).join(', ')}`
      : '';
    body = (
      <>
        🧹 Next up: {firstName} {dateText}{pendingSuffix}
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
