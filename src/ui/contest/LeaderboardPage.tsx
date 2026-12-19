// #/contest/leaderboard[/<week>] — the contest leaderboard (SPEC §7.9, bridge-api SPEC §5.5): live
// during the week (nickname, total, thinking time), final once it is over, when a tap on a line
// shows its score per board. Anyone may look; the logged-in player sees their own line too.

import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Leaderboard, LeaderLine, PastWeek } from '../../game/contest';
import { clockText } from '../../game/contest';
import { accountStore, contest, useAccount, useLanguage, useT } from '../gameStore';
import { PageHeader } from '../pages/PageHeader';
import { GoldLink } from './GoldLink';
import { answersPath, contestDate, profilePath, signedScore } from './format';

const CARD = 'flex flex-col gap-3 rounded-2xl bg-black/25 p-4';
const BUTTON =
  'rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none';

type Load<T> = { readonly state: 'loading' } | { readonly state: 'failed' } | T;

/** Medals for the top three, a number for the rest. */
function RankCell({ rank }: { rank: number }) {
  const medal = ['🥇', '🥈', '🥉'][rank - 1];
  return (
    <span className="tabular-nums">
      {medal ? (
        <>
          <span aria-hidden="true">{medal}</span>
          <span className="sr-only">{rank}</span>
        </>
      ) : (
        rank
      )}
    </span>
  );
}

/** The ten board scores of a final line. */
function BoardScores({ line }: { line: LeaderLine }) {
  const t = useT();
  if (!line.scores) return null;
  return (
    <dl
      aria-label={t.leaderboard.boardScores(line.nickname)}
      data-testid="board-scores"
      className="grid grid-cols-5 gap-1 text-center text-xs"
    >
      {line.scores.map((s, i) => (
        <div key={i} className="rounded bg-black/30 px-1 py-1">
          <dt className="text-white/60">{t.contest.board(i + 1)}</dt>
          <dd className="font-semibold tabular-nums">{signedScore(s)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Ranking({ board }: { board: Leaderboard }) {
  const t = useT();
  const l = t.leaderboard;
  const [open, setOpen] = useState<number | null>(null);
  if (board.ranking.length === 0) {
    return (
      <p className="text-sm text-white/70" data-testid="leaderboard-empty">
        {l.empty}
      </p>
    );
  }
  return (
    <>
      {board.final && <p className="text-xs text-white/60">{l.scoresHelp}</p>}
      <table className="w-full text-sm" data-testid="leaderboard">
        <thead>
          <tr className="text-xs text-white/60">
            <th scope="col" className="w-12 py-1 text-left font-normal">
              {l.rank}
            </th>
            <th scope="col" className="py-1 text-left font-normal">
              {l.player}
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              {l.total}
            </th>
            <th scope="col" className="w-16 py-1 text-right font-normal">
              {l.time}
            </th>
          </tr>
        </thead>
        <tbody>
          {board.ranking.map((line, i) => {
            const expanded = open === i;
            const toggle = () => setOpen(expanded ? null : i);
            return (
              <Fragment key={`${line.rank}-${line.nickname}`}>
                <tr
                  data-rank={line.rank}
                  data-you={line.you || undefined}
                  className={`border-t border-white/10 ${line.you ? 'bg-amber-300/15' : ''} ${
                    board.final ? 'cursor-pointer hover:bg-white/5' : ''
                  }`}
                  // Tapping anywhere on a final line opens it; the button is for the keyboard.
                  onClick={board.final ? toggle : undefined}
                >
                  <td className="py-2 pl-1">
                    <RankCell rank={line.rank} />
                  </td>
                  <td className="py-2 break-all">
                    {board.final ? (
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggle();
                        }}
                        className="rounded text-left focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
                      >
                        {line.nickname}
                      </button>
                    ) : (
                      <Link
                        to={profilePath(line.nickname)}
                        className="rounded hover:underline focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
                        data-testid="leaderboard-profile"
                      >
                        {line.nickname}
                      </Link>
                    )}
                    {line.you && (
                      <span className="ml-1.5 rounded-full bg-amber-300 px-1.5 text-xs font-semibold text-black">
                        {l.you}
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-right font-semibold tabular-nums">
                    {signedScore(line.total)}
                  </td>
                  <td className="py-2 pr-1 text-right text-white/75 tabular-nums">
                    {clockText(line.thinkMs)}
                  </td>
                </tr>
                {expanded && (
                  <tr>
                    <td colSpan={4} className="pb-2">
                      <BoardScores line={line} />
                      <Link
                        to={profilePath(line.nickname)}
                        className="mt-2 inline-block text-sm text-amber-200 hover:underline focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
                        data-testid="leaderboard-profile"
                      >
                        {l.profileOf(line.nickname)} →
                      </Link>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

/** The logged-in player's place, or what it takes to get one. */
function Yours({ board }: { board: Leaderboard }) {
  const t = useT();
  const l = t.leaderboard;
  const status = useAccount((s) => s.status);
  const me = board.me;
  if (me === null) {
    if (status === 'off' || board.final) return null;
    return (
      <p className="text-sm text-white/75" data-testid="leaderboard-yours">
        {l.guest}{' '}
        <Link to="/contest" className="text-amber-200 hover:underline">
          {l.toContest}
        </Link>
      </p>
    );
  }
  return (
    <div
      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl bg-amber-300/15 px-3 py-2 text-sm"
      data-testid="leaderboard-yours"
    >
      <span className="font-semibold">{l.yours}</span>
      {me.disqualified ? (
        <span className="text-red-200" data-testid="leaderboard-disqualified">
          {l.disqualified}
        </span>
      ) : me.rank !== null ? (
        <>
          <span>{l.yourRank(me.rank)}</span>
          <span className="tabular-nums">{signedScore(me.total)}</span>
          <span className="text-white/75 tabular-nums">{clockText(me.thinkMs)}</span>
        </>
      ) : (
        <span className="text-white/80">{l.yourProgress(me.finished)}</span>
      )}
      {me.nickname !== null && (
        <Link
          to={profilePath(me.nickname)}
          className="ml-auto text-amber-200 hover:underline"
          data-testid="leaderboard-my-profile"
        >
          🏅 {l.myProfile}
        </Link>
      )}
    </div>
  );
}

function WeekBoard({ week, weeks }: { week: string; weeks: readonly PastWeek[] }) {
  const t = useT();
  const l = t.leaderboard;
  const language = useLanguage();
  const navigate = useNavigate();
  const [board, setBoard] = useState<Load<{ state: 'ready'; data: Leaderboard }>>({
    state: 'loading',
  });

  const load = useCallback(() => {
    if (!contest) return;
    setBoard({ state: 'loading' });
    contest.leaderboard(week).then(
      (data) => setBoard({ state: 'ready', data }),
      () => setBoard({ state: 'failed' }),
    );
  }, [week]);
  useEffect(load, [load]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          <span className="text-white/70">{l.week}</span>
          <select
            value={week}
            onChange={(e) => navigate(`/contest/leaderboard/${e.target.value}`, { replace: true })}
            className="min-w-0 flex-1 rounded-lg bg-black/30 px-2 py-2 ring-1 ring-white/20 focus:ring-2 focus:ring-amber-300 focus:outline-none"
            data-testid="leaderboard-week"
          >
            {weeks.map((w) => (
              <option key={w.id} value={w.id} className="bg-felt-dark">
                {contestDate(w.startsAt, language)}
                {w.final ? '' : ` · ${l.liveShort}`}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={load} className={BUTTON}>
          {l.refresh}
        </button>
      </div>
      {board.state === 'loading' && <p className="text-sm text-white/70">{l.loading}</p>}
      {board.state === 'failed' && <p className="text-sm text-red-200">{l.failed}</p>}
      {board.state === 'ready' && (
        <>
          <p
            className={`text-sm font-semibold ${board.data.final ? 'text-amber-200' : 'text-emerald-200'}`}
            data-testid="leaderboard-status"
            data-final={board.data.final}
          >
            {board.data.final ? l.final : l.live}
          </p>
          <p className="text-sm text-white/75" data-testid="leaderboard-counts">
            {l.counts(board.data.players, board.data.playing)}
          </p>
          {board.data.final && (
            <GoldLink
              to={answersPath(week)}
              icon="📖"
              label={t.answers.open}
              wide
              testId="leaderboard-answers"
            />
          )}
          <Yours board={board.data} />
          <Ranking board={board.data} />
          <p className="text-xs text-white/60">{l.rule}</p>
        </>
      )}
    </>
  );
}

export function LeaderboardPage() {
  const t = useT();
  const l = t.leaderboard;
  const { week } = useParams();
  const [weeks, setWeeks] = useState<Load<{ state: 'ready'; list: readonly PastWeek[] }>>({
    state: 'loading',
  });

  const load = useCallback(() => {
    if (!contest) return;
    setWeeks({ state: 'loading' });
    contest.weeks().then(
      (list) => setWeeks({ state: 'ready', list }),
      () => setWeeks({ state: 'failed' }),
    );
  }, []);
  useEffect(() => {
    void accountStore.getState().load();
    load();
  }, [load]);

  let body;
  if (!contest) body = <p className="text-sm text-white/80">{t.contest.off}</p>;
  else if (weeks.state === 'loading') body = <p className="text-sm text-white/70">{l.loading}</p>;
  else if (weeks.state === 'failed') {
    body = (
      <>
        <p className="text-sm text-white/80">{t.contest.offline}</p>
        <button type="button" onClick={load} className={`${BUTTON} self-start`}>
          {t.common.retry}
        </button>
      </>
    );
  } else if (weeks.list.length === 0) {
    body = (
      <p className="text-sm text-white/80" data-testid="leaderboard-none">
        {l.noWeeks}
      </p>
    );
  } else {
    // A week that is not in the list (not started, or a typo) shows the newest instead.
    const shown = weeks.list.find((w) => w.id === week)?.id ?? weeks.list[0]!.id;
    body = <WeekBoard key={shown} week={shown} weeks={weeks.list} />;
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 pb-10">
      <PageHeader title={l.title} to="/contest" />
      <section className={CARD} data-testid="leaderboard-page">
        {body}
      </section>
    </main>
  );
}
