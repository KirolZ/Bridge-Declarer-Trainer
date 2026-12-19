// Numbers and dates on the contest pages (SPEC §7.9).

/** `+600`, `−100`. */
export const signedScore = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** A moment in Thai time (the contest's clock), in the player's language. */
export function contestDate(ms: number, language: string, withTime = false): string {
  return new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-GB', {
    timeZone: 'Asia/Bangkok',
    weekday: withTime ? 'long' : undefined,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(ms);
}

/** The leaderboard of `week` (null: the newest week). */
export const leaderboardPath = (week: string | null) =>
  week === null ? '/contest/leaderboard' : `/contest/leaderboard/${week}`;

/** A player's profile (trophies, weekly places). */
export const profilePath = (nickname: string) => `/contest/player/${encodeURIComponent(nickname)}`;

/** The answers of a week that is over, or of one of its boards. */
export const answersPath = (week: string, board?: number) =>
  board === undefined ? `/contest/answers/${week}` : `/contest/answers/${week}/${board}`;
