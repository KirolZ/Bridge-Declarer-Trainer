// #/contest — the weekly contest (SPEC §7.9): the week on now and its time left, the rules, logging
// in and the nickname, then the 10 boards with how far the player is, the total and the thinking
// time. No cards here: a board is dealt only when the player opens it.

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ContestCurrent, MyWeek, PastWeek, WeekBoard } from '../../game/contest';
import { clockText, splitDuration } from '../../game/contest';
import type { Messages } from '../../i18n';
import { accountStore, contest, useAccount, useLanguage, useT } from '../gameStore';
import { PageHeader } from '../pages/PageHeader';
import { GoldLink } from './GoldLink';
import { answersPath, contestDate, leaderboardPath, profilePath, signedScore } from './format';
import { NicknameForm } from './NicknameForm';

const CARD = 'flex flex-col gap-3 rounded-2xl bg-black/25 p-4';
const BUTTON =
  'rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none disabled:opacity-60';
const PRIMARY =
  'rounded-lg bg-amber-400 px-4 py-2 font-semibold text-black hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60';

function timeLeftText(c: Messages['contest'], ms: number): string {
  const { days, hours, minutes } = splitDuration(ms);
  if (days > 0) return `${c.days(days)} ${c.hours(hours)}`;
  if (hours > 0) return `${c.hours(hours)} ${c.minutes(minutes)}`;
  return minutes > 0 ? c.minutes(minutes) : c.underMinute;
}

/** The server's clock, ticking: `offset` = server time − this device's time. */
function useServerNow(offset: number, everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // A new offset (the server answered): read the clock again, not at the last tick.
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs, offset]);
  return now + offset;
}

type Load<T> = { readonly state: 'loading' } | { readonly state: 'failed' } | T;

function BoardRow({ b, onOpen }: { b: WeekBoard; onOpen: (n: number) => void }) {
  const c = useT().contest;
  let detail: string;
  if (b.status === 'done' && b.result) detail = c.tricks(b.result.tricks);
  else if (b.status === 'playing') detail = c.statusPlaying(b.cards);
  else detail = c.statusNew;
  return (
    <li
      data-board={b.board}
      data-status={b.status}
      className="flex items-center gap-3 border-t border-white/10 py-2 first:border-t-0"
    >
      <span className="w-16 shrink-0 font-semibold">{c.board(b.board)}</span>
      <span className="min-w-0 flex-1 text-sm text-white/75">{detail}</span>
      {b.status === 'done' && b.result ? (
        <span className="font-bold tabular-nums" data-testid="board-score">
          {signedScore(b.result.score)}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onOpen(b.board)}
          className={b.status === 'playing' ? PRIMARY : BUTTON}
        >
          {b.status === 'playing' ? c.resume : c.play}
        </button>
      )}
    </li>
  );
}

function ConfirmStart({ onStart, onCancel }: { onStart: () => void; onCancel: () => void }) {
  const t = useT();
  const c = t.contest;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="contest-confirm-title"
        data-testid="contest-confirm"
        className="flex w-full max-w-sm flex-col gap-3 rounded-2xl border border-white/10 bg-felt-dark p-5 shadow-2xl"
      >
        <h2 id="contest-confirm-title" className="text-lg font-bold">
          {c.confirmTitle}
        </h2>
        <p className="text-sm text-white/80">{c.confirmNote}</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={BUTTON}>
            {t.common.cancel}
          </button>
          <button type="button" onClick={onStart} className={PRIMARY} autoFocus>
            {c.confirmStart}
          </button>
        </div>
      </div>
    </div>
  );
}

function WeekBoards({ week }: { week: string }) {
  const t = useT();
  const c = t.contest;
  const navigate = useNavigate();
  const [me, setMe] = useState<Load<{ state: 'ready'; me: MyWeek }>>({ state: 'loading' });
  const [confirm, setConfirm] = useState<number | null>(null);

  const load = useCallback(() => {
    if (!contest) return;
    setMe({ state: 'loading' });
    contest.myWeek(week).then(
      (data) => setMe({ state: 'ready', me: data }),
      () => setMe({ state: 'failed' }),
    );
  }, [week]);
  useEffect(load, [load]);

  if (me.state === 'loading') return <p className="text-sm text-white/70">{c.loading}</p>;
  if (me.state === 'failed') {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-red-200">{c.offline}</p>
        <button type="button" onClick={load} className={`${BUTTON} self-start`}>
          {t.common.retry}
        </button>
      </div>
    );
  }
  const data = me.me;
  const go = (n: number) => navigate(`/contest/${week}/${n}`);
  // The first board of the week opens with a word on the rules (SPEC §7.9).
  const untouched = data.boards.every((b) => b.status === 'new');
  const onOpen = (n: number) => (untouched ? setConfirm(n) : go(n));

  return (
    <>
      <dl className="grid grid-cols-3 gap-2 text-center" data-testid="contest-summary">
        <div className="rounded-xl bg-black/25 p-2">
          <dt className="text-xs text-white/60">{c.finished}</dt>
          <dd className="font-semibold tabular-nums">
            {data.finished}/{data.boards.length}
          </dd>
        </div>
        <div className="rounded-xl bg-black/25 p-2">
          <dt className="text-xs text-white/60">{c.total}</dt>
          <dd className="font-bold tabular-nums" data-testid="contest-total">
            {signedScore(data.total)}
          </dd>
        </div>
        <div className="rounded-xl bg-black/25 p-2">
          <dt className="text-xs text-white/60">{c.thinkTime}</dt>
          <dd className="font-semibold tabular-nums" data-testid="contest-think">
            {clockText(data.thinkMs)}
          </dd>
        </div>
      </dl>
      <ol aria-label={c.boards} data-testid="contest-boards" className="flex flex-col">
        {data.boards.map((b) => (
          <BoardRow key={b.board} b={b} onOpen={onOpen} />
        ))}
      </ol>
      {confirm !== null && (
        <ConfirmStart onStart={() => go(confirm)} onCancel={() => setConfirm(null)} />
      )}
    </>
  );
}

/** Logging in, the nickname, then the boards. */
function Player({ week }: { week: string }) {
  const t = useT();
  const c = t.contest;
  const status = useAccount((s) => s.status);
  const user = useAccount((s) => s.user);

  if (status === 'idle' || status === 'loading') {
    return <p className="text-sm text-white/70">{c.loading}</p>;
  }
  if (status === 'offline') {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-white/70">{t.account.offline}</p>
        <button
          type="button"
          onClick={() => void accountStore.getState().load(true)}
          className={`${BUTTON} self-start`}
        >
          {t.common.retry}
        </button>
      </div>
    );
  }
  if (status !== 'user' || !user) {
    return (
      <div className="flex flex-col gap-3" data-testid="contest-login">
        <p className="text-sm text-white/80">{c.loginNote}</p>
        <button
          type="button"
          onClick={() => accountStore.getState().login('#/contest')}
          className="self-start rounded-lg bg-white px-4 py-2 font-semibold text-black hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
        >
          {t.account.login}
        </button>
      </div>
    );
  }
  if (user.nickname === null) {
    return (
      <div className="flex flex-col gap-2" data-testid="contest-nickname">
        <h2 className="font-semibold">{c.nicknameTitle}</h2>
        <p className="text-sm text-white/70">{c.nicknameNote}</p>
        <NicknameForm current={null} />
      </div>
    );
  }
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="text-white/70">{c.playingAs}</span>
        <strong data-testid="contest-nickname-shown" className="break-all text-base">
          {user.nickname}
        </strong>
        <Link to="/settings" className="text-amber-200 hover:underline">
          {c.nicknameChange}
        </Link>
        <Link
          to={profilePath(user.nickname)}
          className="text-amber-200 hover:underline"
          data-testid="contest-my-profile"
        >
          🏅 {t.leaderboard.myProfile}
        </Link>
      </p>
      <WeekBoards week={week} />
    </>
  );
}

export function ContestPage() {
  const t = useT();
  const c = t.contest;
  const language = useLanguage();
  const [current, setCurrent] = useState<
    Load<{ state: 'ready'; data: ContestCurrent; offset: number }>
  >({ state: 'loading' });

  const load = useCallback(() => {
    if (!contest) return;
    setCurrent({ state: 'loading' });
    contest.current().then(
      (data) => setCurrent({ state: 'ready', data, offset: data.serverTime - Date.now() }),
      () => setCurrent({ state: 'failed' }),
    );
  }, []);
  useEffect(() => {
    void accountStore.getState().load();
    load();
  }, [load]);

  // The newest week that is over: its answers (M48). Nothing shows when this fails.
  const [lastWeek, setLastWeek] = useState<PastWeek | null>(null);
  useEffect(() => {
    contest?.weeks().then(
      (weeks) => setLastWeek(weeks.find((w) => w.final) ?? null),
      () => setLastWeek(null),
    );
  }, []);

  const offset = current.state === 'ready' ? current.offset : 0;
  const now = useServerNow(offset, 30_000);
  const week = current.state === 'ready' ? current.data.week : null;
  const over = week !== null && now >= week.endsAt;
  // This week once it is over (while the page is open), otherwise the last one that is.
  const answersWeek = over ? week : lastWeek;

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 pb-10">
      <PageHeader title={c.title} to="/" />
      <section className={CARD} aria-label={c.title}>
        <p className="text-sm text-white/85">{c.intro}</p>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-white/75">
          {c.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>

      <section className={CARD} data-testid="contest-week">
        {!contest && <p className="text-sm text-white/80">{c.off}</p>}
        {contest && current.state === 'loading' && (
          <p className="text-sm text-white/70">{c.loading}</p>
        )}
        {contest && current.state === 'failed' && (
          <>
            <p className="text-sm text-white/80">{c.offline}</p>
            <button type="button" onClick={load} className={`${BUTTON} self-start`}>
              {t.common.retry}
            </button>
          </>
        )}
        {current.state === 'ready' && week === null && (
          <>
            <h2 className="font-semibold" data-testid="contest-no-week">
              {c.noWeek}
            </h2>
            {current.data.next && (
              <p className="text-sm text-white/75">
                {c.nextWeek(contestDate(current.data.next.startsAt, language, true))}
              </p>
            )}
            {/* The newest week that has been played, if any. */}
            <GoldLink
              to={leaderboardPath(null)}
              icon="🏆"
              label={t.leaderboard.open}
              wide
              testId="contest-leaderboard"
            />
          </>
        )}
        {week !== null && (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="font-semibold">{c.weekOf(contestDate(week.startsAt, language))}</h2>
              <p className="text-sm text-amber-200" data-testid="contest-time-left">
                {over ? c.ended : c.timeLeft(timeLeftText(c, week.endsAt - now))}
              </p>
            </div>
            <GoldLink
              to={leaderboardPath(week.id)}
              icon="🏆"
              label={t.leaderboard.open}
              wide
              testId="contest-leaderboard"
            />
            {over ? (
              <button type="button" onClick={load} className={`${BUTTON} self-start`}>
                {c.reload}
              </button>
            ) : (
              <Player week={week.id} />
            )}
          </>
        )}
      </section>
      {answersWeek !== null && (
        <section className={CARD} aria-label={t.answers.title}>
          <GoldLink
            to={answersPath(answersWeek.id)}
            icon="📖"
            label={t.answers.openWeek(contestDate(answersWeek.startsAt, language))}
            wide
            testId="contest-answers"
          />
        </section>
      )}
    </main>
  );
}
