// The weekly contest (SPEC §7.9, TASKS M46) on bridge-api (its SPEC §5.2–§5.4): the week on now,
// the player's boards, and playing one board. The browser plays the defenders with the usual bot;
// every card of the player is sent (with the bot cards before it) before the bots go on, so a card
// once shown can never be taken back by closing the page. The server checks every card and works
// out tricks and score; there is no claim and no analysis during the week.

import type { Card, PlayState } from '../engine';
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

export type ContestApi = {
  current(): Promise<ContestCurrent>;
  myWeek(week: string): Promise<MyWeek>;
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

export function parseBoardState(body: unknown): BoardState {
  const b = obj(body, 'state');
  const deal = decodeDeal(str(b.deal, 'deal'));
  const contract = decodeContract(str(b.contract, 'contract'));
  const auction = decodeAuction(str(b.dealer, 'dealer'), str(b.auction, 'auction'));
  const vul = b.vul;
  if (!deal || !contract || !auction || (vul !== 'none' && vul !== 'ns')) throw bad('board');
  if (!Array.isArray(b.cards)) throw bad('cards');
  let plays: Card[];
  try {
    plays = b.cards.map((c: unknown) => parseCardCode(str(c, 'card')));
  } catch {
    throw bad('cards');
  }
  return {
    board: num(b.board, 'board'),
    hand: { deal, contract, vulnerability: vul, auction, plays },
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
    async myWeek(week) {
      return parseMyWeek(await call(`/contest/${encodeURIComponent(week)}/me`, 'GET'));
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
