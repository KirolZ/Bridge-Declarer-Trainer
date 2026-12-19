// The weekly contest (SPEC §7.9, TASKS M46) on bridge-api (its SPEC §5.2–§5.4): the week on now,
// the player's boards, and playing one board. The browser plays the defenders with the usual bot;
// every card of the player is sent (with the bot cards before it) before the bots go on, so a card
// once shown can never be taken back by closing the page. The server checks every card and works
// out tricks and score; there is no claim and no analysis during the week.

import type { Auction, Card, PlayState } from '../engine';
import {
  cardCode,
  decodeAuction,
  decodeContract,
  decodeDeal,
  parseCardCode,
  sideOf,
} from '../engine';
import type { HandSetup } from './playStore';

/** A week of the contest (Monday 00:00 – Sunday 23:59 Thai time), times in ms. */
export type ContestWeek = {
  readonly id: string;
  readonly startsAt: number;
  readonly endsAt: number;
  readonly boards: number;
};

/** `GET /contest/current`: the week on now and the next one, null when none is ready. */
export type ContestCurrent = {
  /** The server's clock when it answered, for counting down without trusting this device. */
  readonly serverTime: number;
  readonly week: ContestWeek | null;
  readonly next: ContestWeek | null;
};

export type BoardResult = { readonly tricks: number; readonly score: number };
export type BoardStatus = 'new' | 'playing' | 'done';

/** A board in `GET /contest/{week}/me`: how far the player is, no cards. */
export type WeekBoard = {
  readonly board: number;
  readonly status: BoardStatus;
  /** Cards played so far. */
  readonly cards: number;
  readonly result: BoardResult | null;
};

export type MyWeek = {
  readonly week: string;
  readonly boards: readonly WeekBoard[];
  readonly finished: number;
  /** Score of the finished boards. */
  readonly total: number;
  /** Thinking time of all boards (breaks ties), ms. */
  readonly thinkMs: number;
};

/** A board opened by the player, as the server keeps it. */
export type BoardState = {
  readonly board: number;
  /** The board to play, `plays` = the cards the server has. */
  readonly hand: HandSetup & { readonly plays: readonly Card[] };
  readonly thinkMs: number;
  readonly result: BoardResult | null;
};

/** A refusal of the API (its `{ error }` code), or `network` when it could not be reached. */
export class ContestError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(`contest: ${code} (${status})`);
    this.name = 'ContestError';
  }
}

export type PlaysBody = {
  /** Cards the server has. */
  readonly from: number;
  /** 1–4 cards; a card of the player only as the last. */
  readonly cards: readonly Card[];
  /**
   * Thinking time per card, as `cards` (bridge-api keeps only the player's): 0 for the defenders',
   * whole ms.
   */
  readonly thinkMs: readonly number[];
};

/** A week in `GET /contest/weeks` (started, with its deal set): `final` once it is over. */
export type PastWeek = ContestWeek & { readonly final: boolean };

/** A line of the leaderboard (bridge-api SPEC §5.5). */
export type LeaderLine = {
  readonly rank: number;
  readonly nickname: string;
  readonly total: number;
  readonly thinkMs: number;
  /** Score of boards 1–10, once the week is over. */
  readonly scores: readonly number[] | null;
  /** The logged-in player's line. */
  readonly you: boolean;
};

export type Leaderboard = {
  readonly serverTime: number;
  readonly week: ContestWeek;
  /** The week is over: the ranking is final. */
  readonly final: boolean;
  /** Ranked players (all 10 boards finished). */
  readonly players: number;
  /** Players who opened a board but have not finished all 10. */
  readonly playing: number;
  /** At most 100 lines. */
  readonly ranking: readonly LeaderLine[];
  /** The logged-in player (null when nobody is). */
  readonly me: {
    readonly nickname: string | null;
    readonly rank: number | null;
    /** Taken out of the week after the owner's check (bridge-api M11): never ranked. */
    readonly disqualified: boolean;
    readonly finished: number;
    readonly total: number;
    readonly thinkMs: number;
  } | null;
};

/** How everybody did on a board (finished boards only). */
export type BoardResults = {
  readonly players: number;
  readonly made: number;
  /** `tricks[n]` = players who took n tricks (0–13). */
  readonly tricks: readonly number[];
  /** Mean score, rounded. */
  readonly average: number;
};

/** A board of a week that is over (bridge-api SPEC §5.6). */
export type AnswerBoard = {
  readonly board: number;
  readonly hand: HandSetup & { readonly auction: Auction };
  readonly results: BoardResults;
  /** The logged-in player's cards (all of the hand's so far) and result; null if not opened. */
  readonly mine: { readonly cards: readonly Card[]; readonly result: BoardResult | null } | null;
};

export type WeekAnswers = {
  readonly serverTime: number;
  readonly week: ContestWeek;
  readonly boards: readonly AnswerBoard[];
};

/** A trophy: place 1–3 of a week that is over (bridge-api SPEC §5.7). */
export type Trophy = {
  readonly week: ContestWeek;
  readonly place: 1 | 2 | 3;
  readonly total: number;
  readonly thinkMs: number;
};

/** A week the player was ranked in, once it is over. */
export type ProfileWeek = {
  readonly week: ContestWeek;
  readonly rank: number;
  /** Ranked players that week. */
  readonly players: number;
  readonly total: number;
  readonly thinkMs: number;
};

/** `GET /players/{nickname}` (bridge-api SPEC §5.8): anyone may look. Newest first. */
export type PlayerProfile = {
  readonly nickname: string;
  readonly trophies: readonly Trophy[];
  readonly weeks: readonly ProfileWeek[];
};

export type ContestApi = {
  current(): Promise<ContestCurrent>;
  /** Weeks that have started, newest first. */
  weeks(): Promise<readonly PastWeek[]>;
  leaderboard(week: string): Promise<Leaderboard>;
  /** The answers of a week that is over (`week_not_over` before). */
  answers(week: string): Promise<WeekAnswers>;
  myWeek(week: string): Promise<MyWeek>;
  /** A player's trophies and weekly places (`not_found` for a nickname nobody has). */
  player(nickname: string): Promise<PlayerProfile>;
  /** Opens the board (counts from now on); opening again gives the board as it is. */
  open(week: string, board: number): Promise<BoardState>;
  plays(week: string, board: number, body: PlaysBody): Promise<BoardState>;
};

const bad = (what: string) => new ContestError(`bad_answer:${what}`, 200);

function obj(v: unknown, what: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null) throw bad(what);
  return v as Record<string, unknown>;
}
function num(v: unknown, what: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw bad(what);
  return v;
}
function str(v: unknown, what: string): string {
  if (typeof v !== 'string') throw bad(what);
  return v;
}

function parseWeek(v: unknown): ContestWeek | null {
  if (v === null) return null;
  const w = obj(v, 'week');
  return {
    id: str(w.id, 'week.id'),
    startsAt: num(w.startsAt, 'week.startsAt'),
    endsAt: num(w.endsAt, 'week.endsAt'),
    boards: num(w.boards, 'week.boards'),
  };
}

function parseResult(v: unknown): BoardResult | null {
  if (v === null || v === undefined) return null;
  const r = obj(v, 'result');
  return { tricks: num(r.tricks, 'result.tricks'), score: num(r.score, 'result.score') };
}

export function parseCurrent(body: unknown): ContestCurrent {
  const b = obj(body, 'current');
  return {
    serverTime: num(b.serverTime, 'serverTime'),
    week: parseWeek(b.week),
    next: parseWeek(b.next),
  };
}

export function parseWeeks(body: unknown): PastWeek[] {
  const b = obj(body, 'weeks');
  if (!Array.isArray(b.weeks)) throw bad('weeks');
  return b.weeks.map((v: unknown) => {
    const week = parseWeek(v);
    if (week === null) throw bad('weeks');
    return { ...week, final: obj(v, 'week').final === true };
  });
}

export function parseLeaderboard(body: unknown): Leaderboard {
  const b = obj(body, 'leaderboard');
  const week = parseWeek(b.week);
  if (week === null || !Array.isArray(b.ranking)) throw bad('leaderboard');
  const ranking = b.ranking.map((v: unknown): LeaderLine => {
    const x = obj(v, 'line');
    let scores: number[] | null = null;
    if (x.scores !== undefined) {
      if (!Array.isArray(x.scores)) throw bad('scores');
      scores = x.scores.map((n: unknown) => num(n, 'score'));
    }
    return {
      rank: num(x.rank, 'rank'),
      nickname: str(x.nickname, 'nickname'),
      total: num(x.total, 'total'),
      thinkMs: num(x.thinkMs, 'thinkMs'),
      scores,
      you: x.you === true,
    };
  });
  let me: Leaderboard['me'] = null;
  if (b.me !== null && b.me !== undefined) {
    const m = obj(b.me, 'me');
    me = {
      nickname: typeof m.nickname === 'string' ? m.nickname : null,
      rank: m.rank === null ? null : num(m.rank, 'me.rank'),
      disqualified: m.disqualified === true,
      finished: num(m.finished, 'me.finished'),
      total: num(m.total, 'me.total'),
      thinkMs: num(m.thinkMs, 'me.thinkMs'),
    };
  }
  return {
    serverTime: num(b.serverTime, 'serverTime'),
    week,
    final: b.final === true,
    players: num(b.players, 'players'),
    playing: num(b.playing, 'playing'),
    ranking,
    me,
  };
}

export function parseAnswers(body: unknown): WeekAnswers {
  const b = obj(body, 'answers');
  const week = parseWeek(b.week);
  if (week === null || !Array.isArray(b.boards)) throw bad('answers');
  const boards = b.boards.map((v: unknown): AnswerBoard => {
    const x = obj(v, 'board');
    const r = obj(x.results, 'results');
    if (!Array.isArray(r.tricks) || r.tricks.length !== 14) throw bad('results');
    let mine: AnswerBoard['mine'] = null;
    if (x.mine !== null && x.mine !== undefined) {
      const m = obj(x.mine, 'mine');
      mine = { cards: parseCards(m.cards), result: parseResult(m.result) };
    }
    return {
      board: num(x.board, 'board'),
      hand: parseHand(x),
      results: {
        players: num(r.players, 'players'),
        made: num(r.made, 'made'),
        tricks: r.tricks.map((n: unknown) => num(n, 'tricks')),
        average: num(r.average, 'average'),
      },
      mine,
    };
  });
  return { serverTime: num(b.serverTime, 'serverTime'), week, boards };
}

export function parseProfile(body: unknown): PlayerProfile {
  const b = obj(body, 'profile');
  if (!Array.isArray(b.trophies) || !Array.isArray(b.weeks)) throw bad('profile');
  const week = (v: unknown) => {
    const w = parseWeek(v);
    if (w === null) throw bad('week');
    return w;
  };
  const trophies = b.trophies.map((v: unknown): Trophy => {
    const x = obj(v, 'trophy');
    const place = x.place;
    if (place !== 1 && place !== 2 && place !== 3) throw bad('place');
    return {
      week: week(x.week),
      place,
      total: num(x.total, 'total'),
      thinkMs: num(x.thinkMs, 'thinkMs'),
    };
  });
  const weeks = b.weeks.map((v: unknown): ProfileWeek => {
    const x = obj(v, 'week');
    return {
      week: week(x.week),
      rank: num(x.rank, 'rank'),
      players: num(x.players, 'players'),
      total: num(x.total, 'total'),
      thinkMs: num(x.thinkMs, 'thinkMs'),
    };
  });
  return { nickname: str(b.nickname, 'nickname'), trophies, weeks };
}

export function parseMyWeek(body: unknown): MyWeek {
  const b = obj(body, 'me');
  if (!Array.isArray(b.boards)) throw bad('boards');
  const boards = b.boards.map((v: unknown): WeekBoard => {
    const x = obj(v, 'board');
    const status = x.status;
    if (status !== 'new' && status !== 'playing' && status !== 'done') throw bad('status');
    return {
      board: num(x.board, 'board'),
      status,
      cards: num(x.cards, 'cards'),
      result: parseResult(x.result),
    };
  });
  return {
    week: str(b.week, 'week'),
    boards,
    finished: num(b.finished, 'finished'),
    total: num(b.total, 'total'),
    thinkMs: num(b.thinkMs, 'thinkMs'),
  };
}

/** The board of an answer: deal, contract, vulnerability and auction. */
function parseHand(b: Record<string, unknown>): HandSetup & { readonly auction: Auction } {
  const deal = decodeDeal(str(b.deal, 'deal'));
  const contract = decodeContract(str(b.contract, 'contract'));
  const auction = decodeAuction(str(b.dealer, 'dealer'), str(b.auction, 'auction'));
  const vul = b.vul;
  if (!deal || !contract || !auction || (vul !== 'none' && vul !== 'ns')) throw bad('board');
  return { deal, contract, vulnerability: vul, auction };
}

function parseCards(v: unknown): Card[] {
  if (!Array.isArray(v)) throw bad('cards');
  try {
    return v.map((c: unknown) => parseCardCode(str(c, 'card')));
  } catch {
    throw bad('cards');
  }
}

export function parseBoardState(body: unknown): BoardState {
  const b = obj(body, 'state');
  const hand = parseHand(b);
  const plays = parseCards(b.cards);
  return {
    board: num(b.board, 'board'),
    hand: { ...hand, plays },
    thinkMs: num(b.thinkMs, 'thinkMs'),
    result: parseResult(b.result),
  };
}

/** The contest API over `fetch`, with the session cookie. */
export function contestApi(base: string, fetcher: typeof fetch = fetch): ContestApi {
  async function call(path: string, method: string, body?: object): Promise<unknown> {
    let res: Response;
    try {
      res = await fetcher(`${base}${path}`, {
        method,
        credentials: 'include',
        cache: 'no-store',
        ...(body === undefined
          ? {}
          : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
    } catch {
      throw new ContestError('network', 0);
    }
    if (!res.ok) {
      let code = 'failed';
      try {
        const e: unknown = await res.json();
        if (typeof e === 'object' && e !== null && 'error' in e && typeof e.error === 'string')
          code = e.error;
      } catch {
        // No JSON body: keep `failed`.
      }
      throw new ContestError(code, res.status);
    }
    return res.json();
  }
  const boardPath = (week: string, board: number) =>
    `/contest/${encodeURIComponent(week)}/boards/${board}`;
  return {
    async current() {
      return parseCurrent(await call('/contest/current', 'GET'));
    },
    async weeks() {
      return parseWeeks(await call('/contest/weeks', 'GET'));
    },
    async leaderboard(week) {
      return parseLeaderboard(
        await call(`/contest/${encodeURIComponent(week)}/leaderboard`, 'GET'),
      );
    },
    async answers(week) {
      return parseAnswers(await call(`/contest/${encodeURIComponent(week)}/answers`, 'GET'));
    },
    async myWeek(week) {
      return parseMyWeek(await call(`/contest/${encodeURIComponent(week)}/me`, 'GET'));
    },
    async player(nickname) {
      return parseProfile(await call(`/players/${encodeURIComponent(nickname)}`, 'GET'));
    },
    async open(week, board) {
      return parseBoardState(await call(`${boardPath(week, board)}/open`, 'POST'));
    },
    async plays(week, board, body) {
      return parseBoardState(
        await call(`${boardPath(week, board)}/plays`, 'POST', {
          from: body.from,
          cards: body.cards.map(cardCode),
          thinkMs: body.thinkMs,
        }),
      );
    },
  };
}

/**
 * Time the player thinks about each of their cards (SPEC §7.9): counts only while it is their turn
 * and the board is on the screen. `now` is passed in (ms), so tests need no real clock.
 */
export class ThinkClock {
  /** The card (index in the play) the player is thinking about, or null. */
  private turn: number | null = null;
  private acc = 0;
  private since: number | null = null;
  /** Time of cards already played, kept for sending again after a failure. */
  private readonly taken = new Map<number, number>();

  /**
   * The state on the screen: the player's turn on card `turn` (null: not theirs), and whether the
   * board can be seen.
   */
  update(turn: number | null, shown: boolean, now: number): void {
    if (turn !== this.turn) {
      this.turn = turn;
      this.acc = 0;
      this.since = null;
    }
    const run = turn !== null && shown && !this.taken.has(turn);
    if (run && this.since === null) this.since = now;
    else if (!run && this.since !== null) {
      this.acc += now - this.since;
      this.since = null;
    }
  }

  /** Time spent on card `index` (the same answer when asked again), whole ms. */
  take(index: number, now: number): number {
    const kept = this.taken.get(index);
    if (kept !== undefined) return kept;
    const ms = this.turn === index ? this.acc + (this.since === null ? 0 : now - this.since) : 0;
    const whole = Math.max(0, Math.round(ms));
    this.taken.set(index, whole);
    if (this.turn === index) {
      this.acc = 0;
      this.since = null;
    }
    return whole;
  }
}

/** Most a request may hold (bridge-api `plays`). */
const MAX_CARDS = 4;

export type BoardSession = {
  /** The store's `gate`: sends the cards the server lacks; throws a `ContestError` on failure. */
  gate(play: PlayState): Promise<void>;
  /** Cards the server has. */
  readonly synced: () => number;
};

export type BoardSessionDeps = {
  readonly api: ContestApi;
  readonly week: string;
  readonly board: number;
  /** Cards the server had when the board was opened. */
  readonly synced: number;
  readonly clock: ThinkClock;
  readonly now: () => number;
  /** Each answer of the server (the result is in the last one). */
  readonly onState: (state: BoardState) => void;
};

/** Sends the play of one board as the store plays it (SPEC §7.9). */
export function boardSession(deps: BoardSessionDeps): BoardSession {
  let synced = deps.synced;
  return {
    synced: () => synced,
    async gate(play) {
      const cards = play.plays.slice(synced);
      if (cards.length === 0) return;
      if (cards.length > MAX_CARDS) throw new ContestError('too_many_cards', 0);
      const last = cards[cards.length - 1]!;
      const index = play.plays.length - 1;
      const think = sideOf(last.seat) === 'NS' ? deps.clock.take(index, deps.now()) : 0;
      const state = await deps.api.plays(deps.week, deps.board, {
        from: synced,
        cards: cards.map((p) => p.card),
        thinkMs: cards.map((_, i) => (i === cards.length - 1 ? think : 0)),
      });
      synced = state.hand.plays.length;
      deps.onState(state);
    },
  };
}

/** Whole days, hours and minutes in `ms` (rounded down; never negative). */
export function splitDuration(ms: number): { days: number; hours: number; minutes: number } {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  return {
    days: Math.floor(minutes / 1440),
    hours: Math.floor((minutes % 1440) / 60),
    minutes: minutes % 60,
  };
}

/** `m:ss`, or `h:mm:ss` from an hour. */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/** The first board after `board` not finished yet, else the first not finished from the top. */
export function nextBoard(boards: readonly WeekBoard[], board: number): number | null {
  const open = boards.filter((b) => b.status !== 'done');
  return (open.find((b) => b.board > board) ?? open[0])?.board ?? null;
}
