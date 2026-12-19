// The answers of a contest week that is over (SPEC §7.9, M48 — bridge-api SPEC §5.6):
// #/contest/answers/<week> lists the 10 boards with your result and everybody's, and
// #/contest/answers/<week>/<board> opens your play of a board on the table, at the usual end-of-hand
// summary: the double-dummy review, the replay with all four hands, playing it again. Practice is the
// ordinary link of the hand. None of it counts for the ranking or the stats.

import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { contractLabel, tricksNeeded } from '../../engine';
import type { AnswerBoard, WeekAnswers } from '../../game/contest';
import { ContestError } from '../../game/contest';
import { handPath } from '../../game/handLink';
import type { PlayStore } from '../../game/playStore';
import { contest, practiceStore, useLanguage, useT } from '../gameStore';
import { PageHeader } from '../pages/PageHeader';
import { PlayTable } from '../table/PlayTable';
import { GoldLink } from './GoldLink';
import { answersPath, contestDate, leaderboardPath, signedScore } from './format';

const CARD = 'flex flex-col gap-3 rounded-2xl bg-black/25 p-4';
const BUTTON =
  'rounded-lg bg-white/10 px-4 py-2 text-center hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none';
const PRIMARY =
  'rounded-lg bg-amber-400 px-4 py-2 text-center font-semibold text-black hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none';

type Load =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly code: string }
  | { readonly state: 'ready'; readonly data: WeekAnswers };

function useAnswers(week: string) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const reload = useCallback(() => {
    if (!contest) return;
    setLoad({ state: 'loading' });
    contest.answers(week).then(
      (data) => setLoad({ state: 'ready', data }),
      (err: unknown) =>
        setLoad({ state: 'failed', code: err instanceof ContestError ? err.code : 'failed' }),
    );
  }, [week]);
  useEffect(reload, [reload]);
  return { load, reload };
}

/** What went wrong, and a retry when trying again may help. */
function Failure({ code, onRetry }: { code: string; onRetry: () => void }) {
  const t = useT();
  const a = t.answers;
  const text =
    code === 'week_not_over'
      ? a.notOver
      : code === 'not_found'
        ? a.missing
        : code === 'network'
          ? t.contest.offline
          : a.failed;
  return (
    <>
      <p className="text-sm text-white/80" data-testid="answers-failure" data-code={code}>
        {text}
      </p>
      {code !== 'week_not_over' && code !== 'not_found' && (
        <button type="button" onClick={onRetry} className={`${BUTTON} self-start`}>
          {t.common.retry}
        </button>
      )}
    </>
  );
}

/** Everybody's results of a board: made / finished, the average, and players by tricks taken. */
function Everyone({ board }: { board: AnswerBoard }) {
  const t = useT();
  const a = t.answers;
  const { players, made, tricks, average } = board.results;
  if (players === 0) return <p className="text-sm text-white/60">{a.nobody}</p>;
  const needed = tricksNeeded(board.hand.contract);
  return (
    <div className="flex flex-col gap-1.5" data-testid="answer-everyone">
      <p className="text-sm">
        <span className="text-white/60">{a.everyone}: </span>
        {a.made(made, players)} · {a.average(signedScore(average))}
      </p>
      <ul aria-label={a.spreadLabel} className="flex flex-wrap gap-1.5 text-xs">
        {tricks.map((n, i) =>
          n === 0 ? null : (
            <li
              key={i}
              className={`rounded-full px-2 py-0.5 tabular-nums ${
                i >= needed ? 'bg-emerald-400/20 text-emerald-100' : 'bg-red-400/15 text-red-100'
              }`}
            >
              {a.spread(i, n)}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

function BoardAnswer({ week, board }: { week: string; board: AnswerBoard }) {
  const t = useT();
  const a = t.answers;
  const { hand, mine } = board;
  const done = mine?.result ?? null;
  return (
    <li className={CARD} data-testid="answer-board" data-board={board.board}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-semibold">
          {t.contest.board(board.board)} · {a.contract(contractLabel(hand.contract))}
        </h2>
        <span className="text-sm text-white/70">{t.vulnerability[hand.vulnerability]}</span>
      </div>
      <p className="text-sm" data-testid="answer-yours">
        <span className="text-white/60">{a.yours}: </span>
        {done
          ? `${t.contest.tricks(done.tricks)} · ${signedScore(done.score)}`
          : mine
            ? a.unfinished(Math.floor(mine.cards.length / 4))
            : a.notPlayed}
      </p>
      <Everyone board={board} />
      <div className="flex flex-wrap gap-2">
        {done && (
          <Link
            to={answersPath(week, board.board)}
            className={`${PRIMARY} grow`}
            data-testid="answer-review"
          >
            {a.review}
          </Link>
        )}
        <Link to={handPath(hand)} className={`${BUTTON} grow`} data-testid="answer-practice">
          {a.practice}
        </Link>
      </div>
    </li>
  );
}

export function AnswersPage() {
  const t = useT();
  const a = t.answers;
  const language = useLanguage();
  const { week = '' } = useParams();
  const { load, reload } = useAnswers(week);

  let body;
  if (!contest) body = <p className="text-sm text-white/80">{t.contest.off}</p>;
  else if (load.state === 'loading') body = <p className="text-sm text-white/70">{a.loading}</p>;
  else if (load.state === 'failed') body = <Failure code={load.code} onRetry={reload} />;
  else {
    body = (
      <>
        <p className="text-sm text-white/80">{a.intro}</p>
        <GoldLink
          to={leaderboardPath(week)}
          icon="🏆"
          label={t.leaderboard.open}
          wide
          testId="answers-leaderboard"
        />
      </>
    );
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 pb-10">
      <PageHeader
        title={
          load.state === 'ready'
            ? `${a.title} · ${contestDate(load.data.week.startsAt, language)}`
            : a.title
        }
        to={leaderboardPath(week)}
      />
      <section className={CARD} data-testid="answers-page">
        {body}
      </section>
      {load.state === 'ready' && (
        <ol className="flex flex-col gap-3">
          {load.data.boards.map((b) => (
            <BoardAnswer key={b.board} week={week} board={b} />
          ))}
        </ol>
      )}
    </main>
  );
}

/** Your play of a board on the table, at the end-of-hand summary. */
function PlayedBoard({ week, board }: { week: string; board: AnswerBoard }) {
  const [store, setStore] = useState<PlayStore | null>(null);
  useEffect(() => {
    const { store: s, dispose } = practiceStore();
    s.getState().showPlayed(board.hand, board.mine?.cards ?? []);
    setStore(s);
    return dispose;
  }, [board]);
  const t = useT();
  return (
    store && (
      <PlayTable store={store} exit={{ to: answersPath(week), label: t.answers.backToAnswers }} />
    )
  );
}

export function AnswerBoardPage() {
  const t = useT();
  const a = t.answers;
  const { week = '', board: n = '' } = useParams();
  const { load, reload } = useAnswers(week);

  if (contest && load.state === 'ready') {
    const board = load.data.boards.find((b) => String(b.board) === n);
    if (!board) return <Navigate to={answersPath(week)} replace />;
    if (board.mine?.result) return <PlayedBoard week={week} board={board} />;
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 pb-10">
      <PageHeader title={a.title} to={answersPath(week)} />
      <section className={CARD} data-testid="answers-page">
        {!contest ? (
          <p className="text-sm text-white/80">{t.contest.off}</p>
        ) : load.state === 'loading' ? (
          <p className="text-sm text-white/70">{a.loading}</p>
        ) : load.state === 'failed' ? (
          <Failure code={load.code} onRetry={reload} />
        ) : (
          <>
            <p className="text-sm text-white/80" data-testid="answers-not-yours">
              {a.notYours}
            </p>
            <Link to={answersPath(week)} className={`${BUTTON} self-start`}>
              {a.backToAnswers}
            </Link>
          </>
        )}
      </section>
    </main>
  );
}
