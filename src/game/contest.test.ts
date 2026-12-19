import { describe, expect, it, vi } from 'vitest';
import type { Card, PlayState } from '../engine';
import {
  applyPlay,
  cardCode,
  dealRandom,
  encodeDeal,
  legalPlays,
  mulberry32,
  newPlayState,
  sideOf,
  toPlay,
} from '../engine';
import type { BoardState, ContestApi, PlaysBody } from './contest';
import {
  ContestError,
  ThinkClock,
  boardSession,
  clockText,
  nextBoard,
  splitDuration,
  contestApi,
  parseBoardState,
  parseCurrent,
  parseAnswers,
  parseLeaderboard,
  parseProfile,
  parseWeeks,
  parseMyWeek,
} from './contest';

const deal = dealRandom(mulberry32(7));
const STATE = {
  board: 3,
  deal: encodeDeal(deal),
  dealer: 'S',
  vul: 'ns',
  auction: '1N-P-3N-P-P-P',
  contract: '3N',
  cards: ['SA', 'HT'],
  thinkMs: 1200,
  result: null,
};

describe('parsing the answers', () => {
  it('reads the week on now and the next one', () => {
    const week = { id: '2026-12-21', startsAt: 1, endsAt: 2, boards: 10 };
    expect(parseCurrent({ serverTime: 5, week, next: null })).toEqual({
      serverTime: 5,
      week,
      next: null,
    });
    expect(() => parseCurrent({ serverTime: 5, week: { id: 1 }, next: null })).toThrow(
      ContestError,
    );
  });

  it('reads the player’s week', () => {
    const me = {
      week: '2026-12-21',
      boards: [
        { board: 1, status: 'done', cards: 52, result: { tricks: 9, score: 600 } },
        { board: 2, status: 'new', cards: 0, result: null },
      ],
      finished: 1,
      total: 600,
      thinkMs: 9000,
    };
    expect(parseMyWeek(me)).toEqual(me);
    expect(() => parseMyWeek({ ...me, boards: [{ ...me.boards[0], status: 'x' }] })).toThrow();
  });

  it('reads a board into a hand with the cards played so far', () => {
    const s = parseBoardState(STATE);
    expect(s.board).toBe(3);
    expect(s.hand.contract).toEqual({ level: 3, strain: 'NT', declarer: 'S' });
    expect(s.hand.vulnerability).toBe('ns');
    expect(s.hand.auction?.dealer).toBe('S');
    expect(s.hand.plays.map(cardCode)).toEqual(['SA', 'HT']);
    expect(s.result).toBeNull();
    expect(parseBoardState({ ...STATE, result: { tricks: 9, score: 600 } }).result).toEqual({
      tricks: 9,
      score: 600,
    });
    expect(() => parseBoardState({ ...STATE, deal: 'x' })).toThrow();
    expect(() => parseBoardState({ ...STATE, cards: ['ZZ'] })).toThrow();
    expect(() => parseBoardState({ ...STATE, vul: 'ew' })).toThrow();
  });
});

describe('contestApi', () => {
  const fake = (status: number, body?: unknown) =>
    vi.fn<typeof fetch>(() =>
      Promise.resolve(
        body === undefined ? new Response(null, { status }) : Response.json(body, { status }),
      ),
    );

  it('calls the right routes with the cookie', async () => {
    const f = fake(200, STATE);
    const api = contestApi('http://api', f);
    await api.open('2026-12-21', 3);
    expect(f).toHaveBeenLastCalledWith('http://api/contest/2026-12-21/boards/3/open', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
    });
    const card: Card = { suit: 'H', rank: 10 };
    await api.plays('2026-12-21', 3, { from: 2, cards: [card], thinkMs: [800] });
    const [url, init] = f.mock.lastCall!;
    expect(url).toBe('http://api/contest/2026-12-21/boards/3/plays');
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(JSON.parse(String(init?.body))).toEqual({ from: 2, cards: ['HT'], thinkMs: [800] });
  });

  it('turns refusals into their codes, and a dead network into `network`', async () => {
    const refused = contestApi('http://api', fake(409, { error: 'out_of_sync' }));
    await expect(refused.plays('w', 1, { from: 0, cards: [], thinkMs: [] })).rejects.toMatchObject({
      code: 'out_of_sync',
      status: 409,
    });
    const bare = contestApi('http://api', fake(500));
    await expect(bare.current()).rejects.toMatchObject({ code: 'failed', status: 500 });
    const down = contestApi(
      'http://api',
      vi.fn<typeof fetch>(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(down.myWeek('w')).rejects.toMatchObject({ code: 'network', status: 0 });
  });
});

describe('ThinkClock', () => {
  it('counts only the player’s turn while the board is shown', () => {
    const c = new ThinkClock();
    c.update(null, true, 0);
    c.update(4, true, 1000); // turn starts
    c.update(4, false, 3000); // 2 s, then hidden
    c.update(4, false, 60_000);
    c.update(4, true, 61_000); // back
    expect(c.take(4, 62_500)).toBe(3500);
  });

  it('gives the same time when asked again (sending again after a failure)', () => {
    const c = new ThinkClock();
    c.update(0, true, 0);
    expect(c.take(0, 1000)).toBe(1000);
    c.update(0, true, 5000); // still on screen while the send fails
    expect(c.take(0, 9000)).toBe(1000);
  });

  it('starts again on the next card; a card it never saw counts 0', () => {
    const c = new ThinkClock();
    c.update(0, true, 0);
    c.take(0, 500);
    c.update(null, true, 600);
    c.update(2, true, 1000);
    expect(c.take(2, 1700)).toBe(700);
    expect(c.take(5, 2000)).toBe(0);
  });
});

/** A fake server that keeps the cards and answers like bridge-api. */
function fakeServer(start: readonly Card[] = []) {
  const kept: Card[] = [...start];
  const sent: PlaysBody[] = [];
  const api: ContestApi = {
    current: () => Promise.reject(new Error('unused')),
    weeks: () => Promise.reject(new Error('unused')),
    leaderboard: () => Promise.reject(new Error('unused')),
    answers: () => Promise.reject(new Error('unused')),
    myWeek: () => Promise.reject(new Error('unused')),
    player: () => Promise.reject(new Error('unused')),
    open: () => Promise.reject(new Error('unused')),
    plays(_week, _board, body) {
      sent.push(body);
      if (body.from !== kept.length) return Promise.reject(new ContestError('out_of_sync', 409));
      kept.push(...body.cards);
      const state: BoardState = {
        board: 1,
        hand: {
          deal,
          contract: { level: 1, strain: 'NT', declarer: 'S' },
          vulnerability: 'none',
          plays: [...kept],
        },
        thinkMs: 0,
        result: kept.length === 52 ? { tricks: 7, score: 90 } : null,
      };
      return Promise.resolve(state);
    },
  };
  return { api, kept, sent };
}

/** Plays the first legal card for every seat, calling `gate` like the store does. */
async function playThrough(gate: (p: PlayState) => Promise<void>) {
  let play = newPlayState(deal, { level: 1, strain: 'NT', declarer: 'S' });
  while (play.plays.length < 52) {
    const seat = toPlay(play)!;
    play = applyPlay(play, legalPlays(play)[0]!);
    if (sideOf(seat) === 'NS' || play.plays.length === 52) await gate(play);
  }
}

describe('boardSession', () => {
  it('sends each card of the player with the bot cards before it, and the end of the hand', async () => {
    const server = fakeServer();
    const clock = new ThinkClock();
    const states: BoardState[] = [];
    const session = boardSession({
      api: server.api,
      week: 'w',
      board: 1,
      synced: 0,
      clock,
      now: () => 0,
      onState: (s) => states.push(s),
    });
    await playThrough(session.gate);
    expect(server.kept).toHaveLength(52);
    expect(session.synced()).toBe(52);
    for (const body of server.sent) {
      expect(body.cards.length).toBeGreaterThanOrEqual(1);
      expect(body.cards.length).toBeLessThanOrEqual(4);
      // A time per card, as bridge-api wants it.
      expect(body.thinkMs).toHaveLength(body.cards.length);
    }
    expect(states.at(-1)?.result).toEqual({ tricks: 7, score: 90 });
  });

  it('sends the thinking time of the player’s card, 0 for a defender’s', async () => {
    const server = fakeServer();
    const clock = new ThinkClock();
    let now = 0;
    const session = boardSession({
      api: server.api,
      week: 'w',
      board: 1,
      synced: 0,
      clock,
      now: () => now,
      onState: () => undefined,
    });
    // West leads (a bot), then North (the player) thinks 1.5 s.
    let play = newPlayState(deal, { level: 1, strain: 'NT', declarer: 'S' });
    play = applyPlay(play, legalPlays(play)[0]!);
    clock.update(1, true, 0);
    now = 1500;
    play = applyPlay(play, legalPlays(play)[0]!);
    await session.gate(play);
    expect(server.sent[0]).toMatchObject({ from: 0, thinkMs: [0, 1500] });
    expect(server.sent[0]?.cards).toHaveLength(2);
  });

  it('passes a refusal on to the store', async () => {
    const server = fakeServer([{ suit: 'S', rank: 2 }]); // the server has a card this tab lacks
    const session = boardSession({
      api: server.api,
      week: 'w',
      board: 1,
      synced: 0,
      clock: new ThinkClock(),
      now: () => 0,
      onState: () => undefined,
    });
    let play = newPlayState(deal, { level: 1, strain: 'NT', declarer: 'S' });
    play = applyPlay(play, legalPlays(play)[0]!);
    play = applyPlay(play, legalPlays(play)[0]!);
    await expect(session.gate(play)).rejects.toMatchObject({ code: 'out_of_sync' });
  });
});

describe('helpers', () => {
  it('splits a duration into days, hours and minutes', () => {
    expect(splitDuration(((2 * 24 + 3) * 60 + 7) * 60_000 + 59_000)).toEqual({
      days: 2,
      hours: 3,
      minutes: 7,
    });
    expect(splitDuration(-5)).toEqual({ days: 0, hours: 0, minutes: 0 });
  });

  it('writes a clock', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(65_400)).toBe('1:05');
    expect(clockText(3_726_000)).toBe('1:02:06');
  });

  it('finds the next board to play', () => {
    const b = (board: number, status: 'new' | 'playing' | 'done') => ({
      board,
      status,
      cards: 0,
      result: null,
    });
    const week = [b(1, 'done'), b(2, 'new'), b(3, 'done'), b(4, 'playing')];
    expect(nextBoard(week, 2)).toBe(4);
    expect(nextBoard(week, 4)).toBe(2);
    expect(nextBoard([b(1, 'done')], 1)).toBeNull();
  });
});

describe('leaderboard answers', () => {
  const week = { id: '2026-12-21', startsAt: 1, endsAt: 2, boards: 10 };

  it('reads the weeks', () => {
    expect(parseWeeks({ serverTime: 3, weeks: [{ ...week, final: true }] })).toEqual([
      { ...week, final: true },
    ]);
    expect(() => parseWeeks({ weeks: [{ id: 1 }] })).toThrow(ContestError);
  });

  it('reads a live leaderboard and the player’s own line', () => {
    const live = parseLeaderboard({
      serverTime: 5,
      week,
      final: false,
      players: 1,
      playing: 2,
      ranking: [{ rank: 1, nickname: 'สมชาย', total: 1500, thinkMs: 90_000, you: true }],
      me: { nickname: 'สมชาย', rank: 1, finished: 10, total: 1500, thinkMs: 90_000 },
    });
    expect(live.ranking).toEqual([
      { rank: 1, nickname: 'สมชาย', total: 1500, thinkMs: 90_000, scores: null, you: true },
    ]);
    expect(live.me?.rank).toBe(1);
    expect(live.me?.disqualified).toBe(false);
    expect(live.final).toBe(false);
    const out = parseLeaderboard({
      serverTime: 5,
      week,
      final: true,
      players: 0,
      playing: 0,
      ranking: [],
      me: { nickname: 'สมชาย', rank: null, disqualified: true, finished: 10, total: 1, thinkMs: 1 },
    });
    expect(out.me).toMatchObject({ rank: null, disqualified: true });
  });

  it('reads the scores of a final week; nobody logged in is no own line', () => {
    const scores = [420, -50, 1440, 110, 600, -100, 620, 140, 400, 980];
    const final = parseLeaderboard({
      serverTime: 5,
      week,
      final: true,
      players: 1,
      playing: 0,
      ranking: [{ rank: 1, nickname: 'A', total: 4560, thinkMs: 1, scores }],
      me: null,
    });
    expect(final.ranking[0]?.scores).toEqual(scores);
    expect(final.ranking[0]?.you).toBe(false);
    expect(final.me).toBeNull();
    expect(() =>
      parseLeaderboard({ serverTime: 5, week, final: true, players: 1, playing: 0, ranking: [{}] }),
    ).toThrow();
  });
});

describe('profile', () => {
  const week = { id: '2026-12-21', startsAt: 1, endsAt: 2, boards: 10 };

  it('reads the trophies and the weeks', () => {
    const profile = parseProfile({
      nickname: 'สมชาย Bridge',
      trophies: [{ week, place: 2, total: 900, thinkMs: 10_000 }],
      weeks: [{ week, rank: 2, players: 3, total: 900, thinkMs: 10_000 }],
    });
    expect(profile).toEqual({
      nickname: 'สมชาย Bridge',
      trophies: [{ week, place: 2, total: 900, thinkMs: 10_000 }],
      weeks: [{ week, rank: 2, players: 3, total: 900, thinkMs: 10_000 }],
    });
  });

  it('refuses a body that is not a profile', () => {
    for (const body of [
      null,
      { nickname: 'A', trophies: [] },
      { nickname: 'A', trophies: [{ week, place: 4, total: 1, thinkMs: 1 }], weeks: [] },
      {
        nickname: 'A',
        trophies: [],
        weeks: [{ week: null, rank: 1, players: 1, total: 1, thinkMs: 1 }],
      },
    ]) {
      expect(() => parseProfile(body)).toThrow(ContestError);
    }
  });
});

describe('answers', () => {
  const week = { id: '2026-12-21', startsAt: 1, endsAt: 2, boards: 10 };
  const deal = encodeDeal(dealRandom(mulberry32(3)));
  const tricks = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0];
  const board = {
    board: 1,
    deal,
    dealer: 'S',
    vul: 'ns',
    auction: '1N-P-3N-P-P-P',
    contract: '3N',
    results: { players: 3, made: 2, tricks, average: 260 },
  };

  it('reads the boards, everybody’s results and the player’s own cards', () => {
    const answers = parseAnswers({
      serverTime: 5,
      week,
      boards: [
        { ...board, mine: { cards: ['SA', 'H2'], result: { tricks: 9, score: 600 } } },
        { ...board, board: 2, mine: null },
      ],
    });
    const [first, second] = answers.boards;
    expect(first!.hand.contract).toEqual({ level: 3, strain: 'NT', declarer: 'S' });
    expect(first!.hand.vulnerability).toBe('ns');
    expect(first!.hand.auction.dealer).toBe('S');
    expect(encodeDeal(first!.hand.deal)).toBe(deal);
    expect(first!.results).toEqual({ players: 3, made: 2, tricks, average: 260 });
    expect(first!.mine?.cards.map(cardCode)).toEqual(['SA', 'H2']);
    expect(first!.mine?.result).toEqual({ tricks: 9, score: 600 });
    expect(second!.mine).toBeNull();
  });

  it('refuses a broken answer', () => {
    expect(() => parseAnswers({ serverTime: 5, week, boards: [{ ...board, deal: 'x' }] })).toThrow(
      ContestError,
    );
    expect(() =>
      parseAnswers({ serverTime: 5, week, boards: [{ ...board, results: { tricks: [1] } }] }),
    ).toThrow(ContestError);
  });
});
