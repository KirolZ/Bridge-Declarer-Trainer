// The way to the leaderboard: a gold-framed 🏆 button, plainer than the solid gold "play" button
// so it stands out without competing with it (M47 — the user asked for it to stand out more).

import { Link } from 'react-router-dom';
import { useT } from '../gameStore';

export function LeaderboardLink({
  week,
  wide = false,
  testId,
}: {
  /** null: the newest week. */
  week: string | null;
  /** Full width with an arrow (the contest page); otherwise a button among buttons. */
  wide?: boolean;
  testId: string;
}) {
  const t = useT();
  return (
    <Link
      to={week === null ? '/contest/leaderboard' : `/contest/leaderboard/${week}`}
      data-testid={testId}
      className={`flex items-center gap-2 rounded-lg border border-amber-300/70 bg-amber-300/15 px-4 py-2 font-semibold text-amber-100 hover:bg-amber-300/25 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none ${
        wide ? 'w-full py-3' : ''
      }`}
    >
      <span aria-hidden="true" className="text-lg leading-none">
        🏆
      </span>
      <span className={wide ? 'flex-1' : ''}>{t.leaderboard.open}</span>
      {wide && (
        <span aria-hidden="true" className="text-amber-200">
          →
        </span>
      )}
    </Link>
  );
}
