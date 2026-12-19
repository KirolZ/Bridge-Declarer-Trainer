// #/contest/player/<nickname> — a contest player's profile (SPEC §7.9, bridge-api SPEC §5.8):
// their trophy case (places 1–3 of weeks that are over) and how they placed each week. Anyone may
// look; it shows what the final leaderboards show already, gathered in one place.

import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PlayerProfile } from '../../game/contest';
import { ContestError, clockText } from '../../game/contest';
import { contest, useAccount, useLanguage, useT } from '../gameStore';
import { PageHeader } from '../pages/PageHeader';
import { contestDate, leaderboardPath, signedScore } from './format';

const CARD = 'flex flex-col gap-3 rounded-2xl bg-black/25 p-4';
const BUTTON =
  'rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none';
const LINK =
  'text-amber-200 hover:underline focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none rounded';

export const MEDALS = ['🥇', '🥈', '🥉'] as const;

type Load =
  | { readonly state: 'loading' }
  | { readonly state: 'missing' }
  | { readonly state: 'failed' }
  | { readonly state: 'ready'; readonly profile: PlayerProfile };

function TrophyCase({ profile }: { profile: PlayerProfile }) {
  const t = useT();
  const p = t.profile;
  const language = useLanguage();
  const counts = [1, 2, 3].map((place) => profile.trophies.filter((x) => x.place === place).length);
  return (
    <section className={CARD} aria-labelledby="trophies-title" data-testid="profile-trophies">
      <h2 id="trophies-title" className="font-semibold">
        {p.trophies}
      </h2>
      <ul className="grid grid-cols-3 gap-2 text-center">
        {counts.map((n, i) => (
          <li
            key={i}
            className={`rounded-xl px-2 py-3 ${n > 0 ? 'bg-amber-300/15 ring-1 ring-amber-300/40' : 'bg-black/25'}`}
            data-testid={`trophy-count-${i + 1}`}
            data-count={n}
          >
            <span
              aria-hidden="true"
              className={`block text-3xl ${n > 0 ? '' : 'opacity-35 grayscale'}`}
            >
              {MEDALS[i]}
            </span>
            <span className="block text-xs text-white/70">{p.place(i + 1)}</span>
            <span className="block text-xl font-bold tabular-nums">{n}</span>
          </li>
        ))}
      </ul>
      {profile.trophies.length === 0 ? (
        <p className="text-sm text-white/70" data-testid="profile-no-trophies">
          {p.noTrophies}
        </p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {profile.trophies.map((x) => (
            <li
              key={x.week.id}
              className="flex flex-wrap items-baseline gap-x-2"
              data-testid="profile-trophy"
              data-place={x.place}
            >
              <span aria-hidden="true">{MEDALS[x.place - 1]}</span>
              <span className="sr-only">{p.place(x.place)}</span>
              <Link to={leaderboardPath(x.week.id)} className={LINK}>
                {p.weekOf(contestDate(x.week.startsAt, language))}
              </Link>
              <span className="ml-auto font-semibold tabular-nums">{signedScore(x.total)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Weeks({ profile }: { profile: PlayerProfile }) {
  const t = useT();
  const p = t.profile;
  const language = useLanguage();
  return (
    <section className={CARD} aria-labelledby="weeks-title" data-testid="profile-weeks">
      <h2 id="weeks-title" className="font-semibold">
        {p.weeks}
      </h2>
      {profile.weeks.length === 0 ? (
        <p className="text-sm text-white/70" data-testid="profile-no-weeks">
          {p.noWeeks}
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-white/60">
              <th scope="col" className="py-1 text-left font-normal">
                {t.leaderboard.week}
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                {t.leaderboard.rank}
              </th>
              <th scope="col" className="py-1 text-right font-normal">
                {t.leaderboard.total}
              </th>
              <th scope="col" className="w-16 py-1 text-right font-normal">
                {t.leaderboard.time}
              </th>
            </tr>
          </thead>
          <tbody>
            {profile.weeks.map((w) => (
              <tr key={w.week.id} className="border-t border-white/10" data-testid="profile-week">
                <td className="py-2">
                  <Link to={leaderboardPath(w.week.id)} className={LINK}>
                    {contestDate(w.week.startsAt, language)}
                  </Link>
                </td>
                <td className="py-2 text-right whitespace-nowrap tabular-nums">
                  {w.rank <= 3 && <span aria-hidden="true">{MEDALS[w.rank - 1]} </span>}
                  {p.rankOf(w.rank, w.players)}
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">
                  {signedScore(w.total)}
                </td>
                <td className="py-2 text-right text-white/75 tabular-nums">
                  {clockText(w.thinkMs)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function ProfilePage() {
  const t = useT();
  const p = t.profile;
  const { nickname = '' } = useParams();
  const mine = useAccount((s) => s.user?.nickname ?? null);
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  const fetchProfile = useCallback(() => {
    if (!contest) return;
    setLoad({ state: 'loading' });
    contest.player(nickname).then(
      (profile) => setLoad({ state: 'ready', profile }),
      (e: unknown) =>
        setLoad({
          state: e instanceof ContestError && e.code === 'not_found' ? 'missing' : 'failed',
        }),
    );
  }, [nickname]);
  useEffect(fetchProfile, [fetchProfile]);

  let body;
  if (!contest) body = <p className={`${CARD} text-sm`}>{t.contest.off}</p>;
  else if (load.state === 'loading')
    body = <p className="text-sm text-white/70">{t.leaderboard.loading}</p>;
  else if (load.state === 'missing') {
    body = (
      <p className={`${CARD} text-sm`} data-testid="profile-missing">
        {p.missing}
      </p>
    );
  } else if (load.state === 'failed') {
    body = (
      <div className={CARD} data-testid="profile-failed">
        <p className="text-sm">{t.contest.offline}</p>
        <button type="button" onClick={fetchProfile} className={`${BUTTON} self-start`}>
          {t.common.retry}
        </button>
      </div>
    );
  } else {
    const you = mine !== null && mine === load.profile.nickname;
    body = (
      <>
        <p className="flex flex-wrap items-baseline gap-x-2 px-1" data-testid="profile-page">
          <strong className="text-xl break-all" data-testid="profile-nickname">
            {load.profile.nickname}
          </strong>
          {you && (
            <span className="rounded-full bg-amber-300 px-1.5 text-xs font-semibold text-black">
              {t.leaderboard.you}
            </span>
          )}
        </p>
        <TrophyCase profile={load.profile} />
        <Weeks profile={load.profile} />
        <p className="px-1 text-xs text-white/60">{p.rule}</p>
      </>
    );
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 pb-10">
      <PageHeader title={p.title} />
      {body}
    </main>
  );
}
