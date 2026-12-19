// A gold-framed button link of the contest pages (the leaderboard, the answers): plainer than the
// solid gold "play" button, so it stands out without competing with it (M47 — the user asked for
// the way to the leaderboard to stand out more).

import { Link } from 'react-router-dom';

export function GoldLink({
  to,
  icon,
  label,
  wide = false,
  testId,
}: {
  to: string;
  icon: string;
  label: string;
  /** Full width with an arrow (on a page); otherwise a button among buttons. */
  wide?: boolean;
  testId: string;
}) {
  return (
    <Link
      to={to}
      data-testid={testId}
      className={`flex items-center gap-2 rounded-lg border border-amber-300/70 bg-amber-300/15 px-4 py-2 font-semibold text-amber-100 hover:bg-amber-300/25 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none ${
        wide ? 'w-full py-3' : ''
      }`}
    >
      <span aria-hidden="true" className="text-lg leading-none">
        {icon}
      </span>
      <span className={wide ? 'flex-1' : ''}>{label}</span>
      {wide && (
        <span aria-hidden="true" className="text-amber-200">
          →
        </span>
      )}
    </Link>
  );
}
