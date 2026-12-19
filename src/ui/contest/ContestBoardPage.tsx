// #/contest/<week>/<board> — plays one board of the weekly contest (SPEC §7.9). The server deals it
// on opening (and gives the cards played so far, to carry on); the table is the usual one with its
// own store and no practice tools. Each card of the player goes to the server before the bots go on
// (`gate`), with the time thought about it, counted only while the board is on the screen: leaving
// the page hides the cards until the player comes back. At the end: contract, tricks and score only.

import { motion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useStore } from 'zustand';
import { contractLabel, isDeclarerVulnerable, tricksNeeded } from '../../engine';
import type { BoardState, ContestApi, MyWeek } from '../../game/contest';
import { ContestError, ThinkClock, boardSession, nextBoard } from '../../game/contest';
import type { PlayStore } from '../../game/playStore';
import { createPlayStore, isHandOver, isPlayerTurn } from '../../game/playStore';
import { BOT_PACE } from '../../game/settings';
import { getSolver } from '../../worker';
import { contest, settingsStore, useT } from '../gameStore';
import { PlayTable } from '../table/PlayTable';
import { ScoreExplain } from '../table/ResultPanel';
import { answersPath, leaderboardPath, signedScore } from './format';
import { GoldLink } from './GoldLink';

const BUTTON =
  'rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none';
const PRIMARY =
  'rounded-lg bg-amber-400 px-4 py-2 font-semibold text-black hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none';

/** Refusals that stop the board: the page says why instead of "try again". */
const STOPPERS = new Set(['out_of_sync', 'contest_closed', 'not_opened', 'bad_play', 'not_found']);

/** A board being played: its store, and the clock of the player's thinking time. */
type Run = { readonly store: PlayStore; readonly clock: ThinkClock; readonly opened: BoardState };

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      {children}
    </main>
  );
}

/** The board's end (SPEC §7.9): no analysis, no replay, no share. */
function ContestResult({ week, state }: { week: string; state: BoardState }) {
  const t = useT();
  const c = t.contest;
  const navigate = useNavigate();
  const [me, setMe] = useState<MyWeek | null>(null);
  useEffect(() => {
    let live = true;
    contest?.myWeek(week).then(
      (data) => {
        if (live) setMe(data);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [week]);
  const result = state.result;
  if (!result) return null;
  const { contract, vulnerability } = state.hand;
  const needed = tricksNeeded(contract);
  const made = result.tricks >= needed;
  const next = me ? nextBoard(me.boards, state.board) : null;
  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 px-4 py-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="contest-result-title"
        data-testid="contest-result"
        data-made={made}
        className="flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto rounded-2xl border border-white/10 bg-felt-dark p-5 text-center shadow-2xl"
      >
        <p className="text-sm text-white/70">{c.resultTitle(state.board)}</p>
        <h2
          id="contest-result-title"
          className={`text-2xl font-bold ${made ? 'text-amber-300' : 'text-red-300'}`}
        >
          {made
            ? t.result.made(contractLabel(contract))
            : t.result.down(contractLabel(contract), needed - result.tricks)}
        </h2>
        <p className="text-white/85" data-testid="contest-result-tricks">
          {c.resultTricks(result.tricks, needed)}
        </p>
        <p className="text-3xl font-bold tabular-nums" data-testid="contest-result-score">
          {signedScore(result.score)}
          <span className="ml-1 text-base font-normal text-white/70">{t.result.points}</span>
        </p>
        <ScoreExplain
          contract={contract}
          tricks={result.tricks}
          vulnerable={isDeclarerVulnerable(vulnerability)}
        />
        <p className="text-sm text-white/60">{c.resultNote}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/contest" className={BUTTON}>
            {c.backToContest}
          </Link>
          <GoldLink
            to={leaderboardPath(week)}
            icon="🏆"
            label={t.leaderboard.open}
            testId="contest-result-leaderboard"
          />
          {next !== null && (
            <button
              type="button"
              onClick={() => navigate(`/contest/${week}/${next}`)}
              className={PRIMARY}
            >
              {c.nextBoard(next)}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

/** Covers the cards while the board is not on the screen (the clock stops too). */
function Cover({ onContinue }: { onContinue: () => void }) {
  const c = useT().contest;
  return (
    <div
      data-testid="contest-cover"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-felt-dark px-6 text-center"
    >
      <h2 className="text-xl font-bold">{c.hiddenTitle}</h2>
      <p className="max-w-sm text-white/80">{c.hiddenNote}</p>
      <button type="button" onClick={onContinue} className={PRIMARY}>
        {c.continue}
      </button>
    </div>
  );
}

/** A refusal that stops the board: why, and what to do. */
function Stopped({ code, onReload }: { code: string; onReload: () => void }) {
  const t = useT();
  const c = t.contest;
  const text =
    code === 'out_of_sync'
      ? c.outOfSync
      : code === 'contest_closed'
        ? c.closed
        : code === 'not_found'
          ? c.notFound
          : c.loadFailed;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="contest-stopped"
        data-testid="contest-stopped"
        data-code={code}
        className="flex w-full max-w-sm flex-col gap-3 rounded-2xl border border-white/10 bg-felt-dark p-5 text-center shadow-2xl"
      >
        <p id="contest-stopped">{text}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/contest" className={BUTTON}>
            {c.backToContest}
          </Link>
          {code === 'out_of_sync' && (
            <button type="button" onClick={onReload} className={PRIMARY}>
              {c.reload}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Hidden when the tab is hidden or the window loses focus; shown again only by the player. */
function useCovered(active: boolean): [boolean, () => void] {
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    if (!active) return;
    const hide = () => setCovered(true);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hide();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', hide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', hide);
    };
  }, [active]);
  return [covered && active, useCallback(() => setCovered(false), [])];
}

function ContestTable({
  week,
  run,
  server,
  stopped,
  onReload,
}: {
  week: string;
  run: Run;
  server: BoardState;
  stopped: string | null;
  onReload: () => void;
}) {
  const { store, clock } = run;
  const turn = useStore(store, (s) => (isPlayerTurn(s) && s.play ? s.play.plays.length : null));
  const over = useStore(store, isHandOver);
  const [covered, uncover] = useCovered(!over && stopped === null);

  useEffect(() => {
    clock.update(turn, !covered, performance.now());
  }, [clock, turn, covered]);

  let overlay: React.ReactNode = null;
  if (stopped !== null) overlay = <Stopped code={stopped} onReload={onReload} />;
  else if (covered) overlay = <Cover onContinue={uncover} />;
  else if (over && server.result) overlay = <ContestResult week={week} state={server} />;

  return <PlayTable store={store} contest={{ backTo: '/contest', overlay }} />;
}

/** Opens the board and builds its store; `attempt` opens it again (after `out_of_sync`). */
function useBoard(api: ContestApi, week: string, board: number, attempt: number) {
  const [run, setRun] = useState<Run | null>(null);
  const [server, setServer] = useState<BoardState | null>(null);
  const [failure, setFailure] = useState<ContestError | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    let store: PlayStore | null = null;
    setRun(null);
    setFailure(null);
    setStopped(null);
    api.open(week, board).then(
      (opened) => {
        if (!live) return;
        const clock = new ThinkClock();
        const session = boardSession({
          api,
          week,
          board,
          synced: opened.hand.plays.length,
          clock,
          now: () => performance.now(),
          onState: (s) => {
            if (live) setServer(s);
          },
        });
        store = createPlayStore({
          solver: getSolver(),
          // The speed setting; beginner mode (slow bots) is not used in the contest.
          pace: BOT_PACE[settingsStore.getState().settings.botSpeed],
          gate: async (play) => {
            try {
              await session.gate(play);
            } catch (err) {
              if (live && err instanceof ContestError && STOPPERS.has(err.code)) {
                setStopped(err.code);
              }
              throw err;
            }
          },
        });
        store.getState().startHand(opened.hand);
        setServer(opened);
        setRun({ store, clock, opened });
      },
      (err: unknown) => {
        if (!live) return;
        setFailure(err instanceof ContestError ? err : new ContestError('failed', 0));
      },
    );
    return () => {
      live = false;
      store?.getState().leave();
    };
  }, [api, week, board, attempt]);

  return { run, server, failure, stopped };
}

function BoardView({ api, week, board }: { api: ContestApi; week: string; board: number }) {
  const t = useT();
  const c = t.contest;
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const { run, server, failure, stopped } = useBoard(api, week, board, attempt);

  if (failure) {
    // Not logged in or no nickname yet: the contest page sorts that out.
    if (failure.code === 'unauthorized' || failure.code === 'nickname_required') {
      return <Navigate to="/contest" replace />;
    }
    const text =
      failure.code === 'contest_closed'
        ? c.closed
        : failure.code === 'not_found'
          ? c.notFound
          : c.loadFailed;
    const retry = !['contest_closed', 'not_found'].includes(failure.code);
    return (
      <Centered>
        <p data-testid="contest-board-error" data-code={failure.code}>
          {text}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link to="/contest" className={BUTTON}>
            {c.backToContest}
          </Link>
          {/* A closed week is over (or not started — the answers page says so). */}
          {failure.code === 'contest_closed' && (
            <GoldLink
              to={answersPath(week)}
              icon="📖"
              label={t.answers.open}
              testId="contest-board-answers"
            />
          )}
          {retry && (
            <button type="button" onClick={reload} className={PRIMARY}>
              {t.common.retry}
            </button>
          )}
        </div>
      </Centered>
    );
  }
  if (!run || !server) {
    return (
      <Centered>
        <p className="text-white/70">{c.loading}</p>
      </Centered>
    );
  }
  return <ContestTable week={week} run={run} server={server} stopped={stopped} onReload={reload} />;
}

export function ContestBoardPage() {
  const { week = '', board = '' } = useParams();
  const c = useT().contest;
  const n = Number(board);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(week) && Number.isInteger(n) && n >= 1 && n <= 10;
  if (!contest) {
    return (
      <Centered>
        <p>{c.off}</p>
      </Centered>
    );
  }
  if (!valid) return <Navigate to="/contest" replace />;
  // A new board, a new view: nothing of the last board's state carries over.
  return <BoardView key={`${week}/${n}`} api={contest} week={week} board={n} />;
}
