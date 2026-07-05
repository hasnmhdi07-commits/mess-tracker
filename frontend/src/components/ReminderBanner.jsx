import { useState } from 'react';

/**
 * Always-visible reminder shown above every page (rendered once in App.jsx
 * so it doesn't have to be re-imported by each page). Users can dismiss it
 * with the ✕ button; the dismissal is persisted to localStorage so it stays
 * away until the message text changes (then it shows up again automatically).
 */
export default function ReminderBanner({
  message = 'Remember to log your meals every day so the meal rate is fair for everyone.',
  storageKey = 'reminderBanner:v1'
}) {
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem(storageKey) === '1'
  );

  function dismiss() {
    localStorage.setItem(storageKey, '1');
    setDismissed(true);
  }

  if (dismissed) return null;

  return (
    <div className="reminder-banner" role="status">
      <span className="reminder-banner-icon" aria-hidden="true">ℹ️</span>
      <span className="reminder-banner-text">{message}</span>
      <button
        type="button"
        onClick={dismiss}
        className="reminder-banner-close"
        aria-label="Dismiss reminder"
      >
        ✕
      </button>
    </div>
  );
}