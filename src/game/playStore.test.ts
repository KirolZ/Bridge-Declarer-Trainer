import { beforeAll, describe, expect, it } from 'vitest';
import type { Card, Contract, Deal, PlayState } from '../engine';
import {
  applyPlay,
  auctionResult,
  cardCode,
  currentTrick,
  dealRandom,
  decodeAuction,
  isComplete,
  legalPlays,
  mulberry32,
  newPlayState,
  sameCard,
  sideOf,
  toPlay,
  tricksWon,
  withStrongerSouth,
} from '../engine';
import { chooseDefenderCard, dealSeed } from '../bot';
import type { CardAnalysis, Position } from '../solver';
import { positionFromPlayState } from '../solver/position';
import type { DdsSolver } from '../solver/dds';
import { loadDds } from '../solver/dds';
import { playerDdLog } from './ddLog';
import { reviewHand } from './review';
import type { HandSetup, PlaySolver, PlayStore } from './playStore';
import {
  canUndo,
  createPlayStore,
  finalNsTricks,
  handPath,
  isHandOver,
  isPlayerTurn,
  isSameHand,
  tricksLeft,
} from './playStore';
import { DEFAULT_DEAL_SETTINGS } from './settings';

let dds: DdsSolver;
beforeAll(async () => {
  dds = await loadDds();
});

const NO_PACE = { cardMs: 0, trickMs: 0 };

/** Solver backed by DDS in this thread; counts calls and can be made to hang or fail. */
function ddsSolver(opts: { hang?: boolean | (() => boolean); fail?: () => boolean } = {}) {
  const calls = { analyze: 0, solve: 0, ddTable: 0, aborted: 0 };
  const hangs = () => (typeof opts.hang === 'function' ? opts.hang() : opts.hang === true);
  const solver: PlaySolver = {
    analyze(pos: Position, { signal }) {
      calls.analyze++;
      if (opts.fail?.()) return Promise.reject(new Error('boom'));
      if (hangs()) {
        signal.addEventListener('abort', () => calls.aborted++);
        return new Promise((_, reject) =>
          signal.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          ),
        );
      }
      return Promise.resolve(dds.analyze(pos));
    },
    solve(pos: Position, { signal }) {
      calls.solve++;
      if (hangs()) {
        return new Promise((_, reject) =>
          signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          ),
        );
      }
      return Promise.resolve(dds.solve(pos));
    },
    ddTable(deal: Deal, { signal }) {
      calls.ddTable++;
      if (hangs()) {
        return new Promise((_, reject) =>
          signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          ),
        );
      }
      return Promise.resolve(dds.ddTable(deal));
    },
  };
  return { solver, calls };
}

/** Resolves once `cond` holds (polls the event loop; fails after `ms`). */
async function until(cond: () => boolean, ms = 10_000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 0));
  }
}

const playerTurn = (store: PlayStore) => {
  const { play, trickPause, botThinking } = store.getState();
  if (!play || trickPause || botThinking || isComplete(play)) return false;
  const seat = toPlay(play);
  return seat !== null && sideOf(seat) === 'NS';
};

const handOver = (store: PlayStore) => {
  const { play, trickPause } = store.getState();
  return play !== null && isComplete(play) && !trickPause;
};

function hand(seed: number, contract: Contract): HandSetup {
  return { deal: withStrongerSouth(dealRandom(mulberry32(seed))), contract, vulnerability: 'none' };
}

/** Plays the hand out; the player picks with `pick` (default: a DD-best card). */
async function playOut(store: PlayStore, pick?: (legal: Card[], lines: CardAnalysis[]) => Card) {
  while (!handOver(store)) {
    await until(() => playerTurn(store) || handOver(store));
    if (handOver(store)) break;
    const play = store.getState().play!;
    const lines = dds.analyze(positionFromPlayState(play));
    const best = Math.max(...lines.map((l) => l.nsTricks));
    const card = pick
      ? pick(legalPlays(play), lines)
      : lines.find((l) => l.nsTricks === best)!.card;
    expect(store.getState().playCard(card)).toBe(true);
  }
}

describe('play store', () => {
  it('plays a whole hand with DD bots; best play makes the DD tricks', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    const setup = hand(11, { level: 1, strain: 'NT', declarer: 'S' });
    const dd = dds.solve({ hands: setup.deal, trump: 'NT', trick: [], toPlay: 'W' });

    store.getState().startHand(setup);
    // West leads on its own.
    await until(() => store.getState().play!.plays.length === 1);
    expect(store.getState().play!.plays[0]!.seat).toBe('W');

    await playOut(store);
    const { play, analyses } = store.getState();
    expect(play!.plays).toHaveLength(52);
    expect(tricksWon(play!).NS).toBe(dd);

    // Every player card has its DD value before and after, and best play loses nothing.
    await until(() => playerDdLog(play!, store.getState().analyses).every((e) => e.after !== null));
    const log = playerDdLog(play!, store.getState().analyses);
    expect(log).toHaveLength(26);
    expect(log.every((e) => e.before === dd && e.after === dd)).toBe(true);
    expect(Object.keys(analyses).length).toBeGreaterThanOrEqual(26);
  });

  it('defenders play the bot card for the deal (same as chooseDefenderCard)', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    const setup = hand(5, { level: 4, strain: 'S', declarer: 'S' });
    store.getState().startHand(setup);
    await playOut(store);

    const seed = dealSeed(setup.deal);
    let replay = newPlayState(setup.deal, setup.contract);
    for (const { seat, card } of store.getState().play!.plays) {
      if (sideOf(seat) === 'EW') {
        const pos = positionFromPlayState(replay);
        expect(cardCode(chooseDefenderCard(pos, dds.analyze(pos), seed))).toBe(cardCode(card));
      }
      replay = applyPlay(replay, card);
    }
  });

  it('logs the tricks lost by a bad card', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    // Find a deal whose first player turn has a card that costs a trick.
    let setup: HandSetup | null = null;
    for (let s = 100; !setup; s++) {
      const h = hand(s, { level: 1, strain: 'NT', declarer: 'S' });
      let st = newPlayState(h.deal, h.contract);
      const lead = dds.analyze(positionFromPlayState(st));
      st = applyPlay(st, chooseDefenderCard(positionFromPlayState(st), lead, dealSeed(h.deal)));
      const lines = dds.analyze(positionFromPlayState(st));
      if (new Set(lines.map((l) => l.nsTricks)).size > 1) setup = h;
    }
    store.getState().startHand(setup);

    let worst: { card: Card; lost: number } | null = null;
    await playOut(store, (legal, lines) => {
      if (worst) return lines.reduce((a, b) => (b.nsTricks > a.nsTricks ? b : a)).card;
      const best = Math.max(...lines.map((l) => l.nsTricks));
      const bad = lines.reduce((a, b) => (b.nsTricks < a.nsTricks ? b : a));
      worst = { card: bad.card, lost: best - bad.nsTricks };
      expect(legal.some((c) => sameCard(c, bad.card))).toBe(true);
      return bad.card;
    });
    const { play } = store.getState();
    await until(() => playerDdLog(play!, store.getState().analyses).every((e) => e.after !== null));
    const log = playerDdLog(play!, store.getState().analyses);
    const drops = log.filter((e) => e.after! < e.before!);
    expect(drops).toHaveLength(1);
    expect(sameCard(drops[0]!.card, worst!.card)).toBe(true);
    expect(drops[0]!.before! - drops[0]!.after!).toBe(worst!.lost);
    expect(tricksWon(play!).NS).toBe(log.at(-1)!.after);
  });

  it('rejects illegal cards, cards out of turn, and cards during the trick pause', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: { cardMs: 0, trickMs: 60_000 } });
    const setup = hand(3, { level: 3, strain: 'NT', declarer: 'S' });
    store.getState().startHand(setup);

    // West's turn (bot): the player can't play.
    expect(store.getState().playCard(setup.deal.S[0]!)).toBe(false);
    await until(() => playerTurn(store));

    const play = store.getState().play!;
    const led = currentTrick(play)[0]!.card.suit;
    const seat = toPlay(play)!;
    const illegal = setup.deal[seat].find(
      (c) => c.suit !== led && setup.deal[seat].some((d) => d.suit === led),
    );
    if (illegal) expect(store.getState().playCard(illegal)).toBe(false);
    expect(store.getState().play!.plays).toHaveLength(1);

    // Fill the trick; then the finished trick is on show and nothing can be played.
    while (store.getState().play!.plays.length < 4) {
      await until(() => playerTurn(store) || store.getState().trickPause);
      if (store.getState().trickPause) break;
      store.getState().playCard(legalPlays(store.getState().play!)[0]!);
    }
    await until(() => store.getState().trickPause);
    const next = store.getState().play!;
    const anyCard = [...next.deal.N, ...next.deal.S][0]!;
    expect(store.getState().playCard(anyCard)).toBe(false);
    store.getState().leave();
  });

  it('starting another hand cancels the bot that was thinking', async () => {
    const { solver, calls } = ddsSolver({ hang: true });
    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().startHand(hand(1, { level: 2, strain: 'H', declarer: 'S' }));
    await until(() => store.getState().botThinking);
    expect(calls.analyze).toBe(1);

    const second = hand(2, { level: 3, strain: 'NT', declarer: 'S' });
    store.getState().startHand(second);
    expect(isSameHand(store.getState(), second)).toBe(true);
    expect(store.getState().play!.plays).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 10));
    // The first job was aborted and nothing from it leaked into the new hand.
    expect(store.getState().error).toBeNull();
    expect(store.getState().play!.plays).toHaveLength(0);
    store.getState().leave();
    expect(store.getState().play).toBeNull();
  });

  it('a solver error stops the bot with a message; retry() carries on', async () => {
    let failing = true;
    const { solver } = ddsSolver({ fail: () => failing });
    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().startHand(hand(7, { level: 1, strain: 'C', declarer: 'S' }));
    await until(() => store.getState().error !== null);
    expect(store.getState().botThinking).toBe(false);
    expect(store.getState().play!.plays).toHaveLength(0);

    failing = false;
    store.getState().retry();
    await until(() => store.getState().play!.plays.length === 1);
    expect(store.getState().error).toBeNull();
    store.getState().leave();
  });

  it('dealNew deals and starts a hand; cancelDeal stops it', async () => {
    const { solver, calls } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    await expect(store.getState().dealNew(DEFAULT_DEAL_SETTINGS)).resolves.toBe(true);
    const { hand: h, play, dealing } = store.getState();
    expect(dealing).toBe(false);
    expect(h).not.toBeNull();
    expect(play!.contract).toEqual(h!.contract);
    // With an auction (the default, M30): bid boards go to `solve`, never `ddTable`.
    expect(h!.auction).toBeDefined();
    expect(auctionResult(h!.auction!)).toMatchObject({ ...h!.contract, doubling: 0 });
    expect(calls.solve).toBeGreaterThan(0);
    expect(calls.ddTable).toBe(0);
    expect(handPath(h!)).toContain('&a=');
    store.getState().leave();

    const plain = createPlayStore({ solver, pace: NO_PACE });
    await plain.getState().dealNew({ ...DEFAULT_DEAL_SETTINGS, showAuction: false });
    expect(plain.getState().hand!.auction).toBeUndefined();
    expect(calls.ddTable).toBeGreaterThan(0);
    plain.getState().leave();

    const hanging = createPlayStore({ solver: ddsSolver({ hang: true }).solver, pace: NO_PACE });
    const p = hanging.getState().dealNew(DEFAULT_DEAL_SETTINGS);
    expect(hanging.getState().dealing).toBe(true);
    hanging.getState().cancelDeal();
    await expect(p).resolves.toBe(false);
    expect(hanging.getState().dealing).toBe(false);
    expect(hanging.getState().dealError).toBeNull();
    expect(hanging.getState().hand).toBeNull();
  });

  it('handPath gives the link of a hand', () => {
    const setup = hand(9, { level: 4, strain: 'S', declarer: 'S' });
    expect(handPath(setup)).toMatch(/^\/play\/[A-Za-z0-9_-]{18}\/4S$/);
    expect(handPath({ ...setup, vulnerability: 'ns' })).toMatch(/\/4S\?v=ns$/);
  });

  it('isSameHand tells hands with and without an auction apart (M27)', () => {
    const { solver } = ddsSolver({ hang: true });
    const store = createPlayStore({ solver, pace: NO_PACE });
    const plain = hand(9, { level: 4, strain: 'S', declarer: 'S' });
    const bid = { ...plain, auction: decodeAuction('S', '1S-P-3S-P-4S-P-P-P')! };
    store.getState().startHand(bid);
    expect(isSameHand(store.getState(), bid)).toBe(true);
    expect(isSameHand(store.getState(), { ...bid, auction: { ...bid.auction } })).toBe(true);
    expect(isSameHand(store.getState(), plain)).toBe(false);
    expect(isSameHand(store.getState(), { ...bid, auction: { ...bid.auction, dealer: 'N' } })).toBe(
      false,
    );
    store.getState().leave();
  });
});

describe('a finished contest board (M48)', () => {
  it('opens played out, reviews from the lead and restarts from the very start', async () => {
    const { solver } = ddsSolver();
    const played = createPlayStore({ solver, pace: NO_PACE });
    const setup = hand(21, { level: 3, strain: 'NT', declarer: 'S' });
    played.getState().startHand(setup);
    await playOut(played, (legal) => legal[0]!);
    const cards = played.getState().play!.plays.map((p) => p.card);

    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().showPlayed(setup, cards);
    const state = store.getState();
    expect(state.play!.plays.map((p) => p.card)).toEqual(cards);
    expect(isHandOver(state)).toBe(true);
    expect(state.startPlays).toBe(0);
    expect(tricksWon(state.play!).NS).toBe(tricksWon(played.getState().play!).NS);

    // The review needs the lead and every player card: all of them can be fetched.
    expect(await store.getState().completeReview()).toBe(true);
    const review = reviewHand(store.getState().play!, store.getState().analyses, null);
    expect(review.complete).toBe(true);
    expect(review.ddTricks).toBe(
      dds.solve({ hands: setup.deal, trump: 'NT', trick: [], toPlay: 'W' }),
    );

    // Restart goes back to before the opening lead (which the bot then plays again).
    store.getState().restart();
    await until(() => store.getState().play!.plays.length === 1);
    expect(store.getState().play!.plays[0]!.card).toEqual(cards[0]);
    // Rewinding into the middle works too.
    store.getState().showPlayed(setup, cards);
    expect(store.getState().rewindTo(8)).toBe(true);
  });
});

describe('practice tools (M9)', () => {
  const bestOf = (lines: readonly CardAnalysis[]) => Math.max(...lines.map((l) => l.nsTricks));
  const bestCard = (play: PlayState) => {
    const lines = dds.analyze(positionFromPlayState(play));
    return lines.find((l) => l.nsTricks === bestOf(lines))!.card;
  };
  const codes = (cards: readonly Card[]) => cards.map(cardCode).sort();

  it('a hint shows every DD-best card and the tricks they make, counted once per position', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().startHand(hand(21, { level: 2, strain: 'S', declarer: 'S' }));

    // Not on the bots' turn.
    expect(store.getState().play!.plays).toHaveLength(0);
    await expect(store.getState().showHint()).resolves.toBe(false);

    for (let turn = 0; turn < 4; turn++) {
      await until(() => playerTurn(store));
      const play = store.getState().play!;
      const lines = dds.analyze(positionFromPlayState(play));
      const best = bestOf(lines);
      await expect(store.getState().showHint()).resolves.toBe(true);
      const { hint, hintsUsed } = store.getState();
      expect(hint!.at).toBe(play.plays.length);
      expect(codes(hint!.cards)).toEqual(
        codes(lines.filter((l) => l.nsTricks === best).map((l) => l.card)),
      );
      expect(hint!.tricks).toBe(tricksWon(play).NS + best);
      expect(hintsUsed).toBe(turn + 1);
      // Asking again at the same position costs nothing.
      await store.getState().showHint();
      expect(store.getState().hintsUsed).toBe(turn + 1);

      store.getState().playCard(hint!.cards[0]!);
      expect(store.getState().hint).toBeNull();
    }
    store.getState().leave();
  });

  it('undo takes back the last player card and the bot cards after it', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().startHand(hand(22, { level: 3, strain: 'NT', declarer: 'S' }));

    // Nothing to undo before the player's first card (West's lead is not theirs).
    await until(() => playerTurn(store));
    expect(canUndo(store.getState())).toBe(false);
    expect(store.getState().undo()).toBe(false);
    expect(store.getState().play!.plays).toHaveLength(1);

    // Play a few cards, then undo them one at a time.
    const marks: number[] = [];
    for (let i = 0; i < 5; i++) {
      await until(() => playerTurn(store));
      const play = store.getState().play!;
      marks.push(play.plays.length);
      store.getState().playCard(legalPlays(play)[0]!);
    }
    await until(() => playerTurn(store));
    const longest = store.getState().play!.plays;

    for (const mark of marks.reverse()) {
      const epoch = store.getState().epoch;
      expect(store.getState().undo()).toBe(true);
      const { play, analyses } = store.getState();
      expect(play!.plays).toEqual(longest.slice(0, mark));
      expect(store.getState().epoch).toBe(epoch + 1);
      expect(Object.keys(analyses).every((k) => Number(k) <= mark)).toBe(true);
      expect(playerTurn(store)).toBe(true);
    }
    expect(store.getState().undo()).toBe(false);

    // Replaying the same cards brings the same defence.
    for (let i = 0; i < 5; i++) {
      await until(() => playerTurn(store));
      store.getState().playCard(legalPlays(store.getState().play!)[0]!);
    }
    await until(() => playerTurn(store));
    expect(store.getState().play!.plays).toEqual(longest);
    store.getState().leave();
  });

  it('undo while a bot is thinking cancels it, and play carries on cleanly', async () => {
    let hang = false;
    const { solver, calls } = ddsSolver({ hang: () => hang });
    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().startHand(hand(23, { level: 4, strain: 'H', declarer: 'S' }));
    await until(() => playerTurn(store));

    // Get to dummy's turn; dummy's card then leaves East thinking forever.
    let before = store.getState().play!;
    while (toPlay(before) !== 'N') {
      store.getState().playCard(legalPlays(before)[0]!);
      await until(() => playerTurn(store));
      before = store.getState().play!;
    }
    hang = true;
    store.getState().playCard(legalPlays(before)[0]!);
    await until(() => store.getState().botThinking);
    expect(toPlay(store.getState().play!)).toBe('E');

    hang = false;
    expect(store.getState().undo()).toBe(true);
    expect(calls.aborted).toBeGreaterThan(0);
    expect(store.getState().botThinking).toBe(false);
    expect(store.getState().play!.plays).toEqual(before.plays);
    await new Promise((r) => setTimeout(r, 10));
    // Nothing from the cancelled job leaked in.
    expect(store.getState().error).toBeNull();
    expect(store.getState().play!.plays).toEqual(before.plays);

    // From here, best play still makes what the position is worth.
    const worth = tricksWon(before).NS + bestOf(dds.analyze(positionFromPlayState(before)));
    await playOut(store);
    expect(store.getState().play!.plays).toHaveLength(52);
    expect(tricksWon(store.getState().play!).NS).toBe(worth);
  });

  it('undo works during the trick pause and after the hand is over', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: { cardMs: 0, trickMs: 60_000 } });
    store.getState().startHand(hand(24, { level: 1, strain: 'D', declarer: 'S' }));
    while (!store.getState().trickPause) {
      await until(() => playerTurn(store) || store.getState().trickPause);
      if (store.getState().trickPause) break;
      store.getState().playCard(legalPlays(store.getState().play!)[0]!);
    }
    const trick = store.getState().play!.plays;
    expect(trick).toHaveLength(4);
    expect(store.getState().undo()).toBe(true);
    expect(store.getState().trickPause).toBe(false);
    const back = store.getState().play!.plays.length;
    expect(sideOf(trick[back]!.seat)).toBe('NS');
    expect(trick.slice(back + 1).every((p) => sideOf(p.seat) === 'EW')).toBe(true);
    store.getState().leave();

    const fast = createPlayStore({ solver, pace: NO_PACE });
    fast.getState().startHand(hand(25, { level: 1, strain: 'NT', declarer: 'S' }));
    await playOut(fast);
    expect(isHandOver(fast.getState())).toBe(true);
    expect(fast.getState().undo()).toBe(true);
    expect(isHandOver(fast.getState())).toBe(false);
    expect(playerTurn(fast)).toBe(true);
    fast.getState().leave();
  });

  it('restart plays the same hand again from the same opening lead', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().startHand(hand(26, { level: 2, strain: 'C', declarer: 'S' }));
    await until(() => playerTurn(store));
    const lead = store.getState().play!.plays[0]!;
    await store.getState().showHint();
    store.getState().playCard(legalPlays(store.getState().play!)[0]!);
    await until(() => playerTurn(store));
    expect(store.getState().hintsUsed).toBe(1);

    store.getState().restart();
    expect(store.getState().play!.plays).toHaveLength(0);
    expect(store.getState().hintsUsed).toBe(0);
    expect(Object.keys(store.getState().analyses).every((k) => k === '0')).toBe(true);
    await until(() => playerTurn(store));
    expect(store.getState().play!.plays).toEqual([lead]);
    store.getState().leave();
  });

  it('a claim is accepted only when NS can still take that many tricks', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    // Seed 30 / 3NT: checked below that a too-high claim exists at the claim point.
    store.getState().startHand(hand(30, { level: 3, strain: 'NT', declarer: 'S' }));
    // Best play for three tricks, then claim at the player's next turn.
    for (;;) {
      await until(() => playerTurn(store));
      const play = store.getState().play!;
      if (play.plays.length >= 12) break;
      store.getState().playCard(bestCard(play));
    }
    const play = store.getState().play!;
    const can = bestOf(dds.analyze(positionFromPlayState(play)));
    const won = tricksWon(play).NS;
    const left = tricksLeft(play);
    expect(can).toBeLessThan(left);

    // Out of range: ignored.
    await expect(store.getState().claim(left + 1)).resolves.toBe('cancelled');
    await expect(store.getState().claim(-1)).resolves.toBe('cancelled');

    await expect(store.getState().claim(can + 1)).resolves.toBe('rejected');
    expect(isHandOver(store.getState())).toBe(false);
    expect(store.getState().claimed).toBeNull();
    expect(playerTurn(store)).toBe(true);

    await expect(store.getState().claim(can)).resolves.toBe('accepted');
    expect(isHandOver(store.getState())).toBe(true);
    expect(finalNsTricks(store.getState())).toBe(won + can);
    // The hand is over: nothing more can be played or hinted.
    expect(store.getState().playCard(legalPlays(play)[0]!)).toBe(false);
    await expect(store.getState().showHint()).resolves.toBe(false);

    // Undo takes back the claim only.
    expect(store.getState().undo()).toBe(true);
    expect(store.getState().claimed).toBeNull();
    expect(store.getState().play!.plays).toEqual(play.plays);
    expect(playerTurn(store)).toBe(true);
    store.getState().leave();
  });

  it('study mode marks the attempt as studied until a fresh start', () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().startHand(hand(28, { level: 1, strain: 'S', declarer: 'S' }));
    expect(store.getState().studied).toBe(false);
    store.getState().setStudyMode(true);
    expect(store.getState().studied).toBe(true);
    store.getState().setStudyMode(false);
    expect(store.getState().studied).toBe(true); // peeked once: still not counted
    store.getState().restart();
    expect(store.getState().studied).toBe(false);
    store.getState().setStudyMode(true);
    store.getState().startHand(hand(29, { level: 1, strain: 'H', declarer: 'S' }));
    expect(store.getState().studied).toBe(true);
    store.getState().leave();
  });
});

describe('post-hand review (M10)', () => {
  const bestOf = (lines: readonly CardAnalysis[]) => Math.max(...lines.map((l) => l.nsTricks));
  const codes = (cards: readonly Card[]) => cards.map(cardCode).sort();
  const ddStart = (setup: HandSetup) =>
    dds.solve({ hands: setup.deal, trump: setup.contract.strain, trick: [], toPlay: 'W' });

  it('points at the one card that lost tricks and the cards that would have kept them', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    const setup = hand(41, { level: 4, strain: 'H', declarer: 'S' });
    store.getState().startHand(setup);

    // Best play, except for the first turn where some card loses a trick.
    let mistake: { index: number; card: Card; lost: number; best: Card[] } | null = null;
    await playOut(store, (_, lines) => {
      const best = bestOf(lines);
      const bad = lines.reduce((a, b) => (b.nsTricks < a.nsTricks ? b : a));
      if (!mistake && bad.nsTricks < best) {
        mistake = {
          index: store.getState().play!.plays.length,
          card: bad.card,
          lost: best - bad.nsTricks,
          best: lines.filter((l) => l.nsTricks === best).map((l) => l.card),
        };
        return bad.card;
      }
      return lines.find((l) => l.nsTricks === best)!.card;
    });
    expect(mistake).not.toBeNull();
    const m = mistake!;

    await expect(store.getState().completeReview()).resolves.toBe(true);
    const { play, analyses, claimed } = store.getState();
    const review = reviewHand(play!, analyses, claimed);
    expect(review.complete).toBe(true);
    expect(review.ddTricks).toBe(ddStart(setup));
    expect(review.losses).toHaveLength(1);
    const loss = review.losses[0]!;
    expect(loss.kind).toBe('card');
    if (loss.kind !== 'card') return;
    expect(loss.index).toBe(m.index);
    expect(loss.trick).toBe(Math.floor(m.index / 4) + 1);
    expect(cardCode(loss.card)).toBe(cardCode(m.card));
    expect(codes(loss.best)).toEqual(codes(m.best));
    expect(loss.lost).toBe(m.lost);
    expect(review.lost).toBe(m.lost);
    expect(review.nsTricks).toBe(ddStart(setup) - m.lost);
  });

  it('fills in analyses that failed during play', async () => {
    let failNs = true;
    const { solver: inner } = ddsSolver();
    const solver: PlaySolver = {
      analyze: (pos, o) =>
        failNs && sideOf(pos.toPlay) === 'NS'
          ? Promise.reject(new Error('boom'))
          : inner.analyze(pos, o),
      solve: (pos, o) => inner.solve(pos, o),
      ddTable: (deal, o) => inner.ddTable(deal, o),
    };
    const store = createPlayStore({ solver, pace: NO_PACE });
    const setup = hand(42, { level: 2, strain: 'NT', declarer: 'S' });
    store.getState().startHand(setup);
    await playOut(store, (legal) => legal[0]!);

    const reviewNow = () => {
      const { play, analyses, claimed } = store.getState();
      return reviewHand(play!, analyses, claimed);
    };
    expect(reviewNow().complete).toBe(false);
    await expect(store.getState().completeReview()).resolves.toBe(false);

    failNs = false;
    await expect(store.getState().completeReview()).resolves.toBe(true);
    const review = reviewNow();
    expect(review.complete).toBe(true);
    expect(review.ddTricks).toBe(ddStart(setup));
    // The defence never errs, so every trick below DD is one the review points at.
    expect(review.nsTricks).toBe(review.ddTricks! - review.lost);
    expect(review.losses.every((l) => l.kind === 'card' && l.lost > 0)).toBe(true);
    // Nothing more to fetch.
    await expect(store.getState().completeReview()).resolves.toBe(true);
  });

  it('a claim for fewer tricks than best play counts as tricks lost', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    const setup = hand(43, { level: 3, strain: 'NT', declarer: 'S' });
    store.getState().startHand(setup);
    for (;;) {
      await until(() => playerTurn(store));
      const play = store.getState().play!;
      if (play.plays.length >= 8) break;
      const lines = dds.analyze(positionFromPlayState(play));
      store.getState().playCard(lines.find((l) => l.nsTricks === bestOf(lines))!.card);
    }
    const play = store.getState().play!;
    const lines = dds.analyze(positionFromPlayState(play));
    const can = bestOf(lines);
    expect(can).toBeGreaterThan(0);
    await expect(store.getState().claim(can - 1)).resolves.toBe('accepted');

    await expect(store.getState().completeReview()).resolves.toBe(true);
    const s = store.getState();
    const review = reviewHand(s.play!, s.analyses, s.claimed);
    expect(review.complete).toBe(true);
    expect(review.losses).toHaveLength(1);
    const loss = review.losses[0]!;
    expect(loss.kind).toBe('claim');
    if (loss.kind !== 'claim') return;
    expect(loss.index).toBe(play.plays.length);
    expect(loss.lost).toBe(1);
    expect(loss.claimed).toBe(tricksWon(play).NS + can - 1);
    expect(codes(loss.best)).toEqual(
      codes(lines.filter((l) => l.nsTricks === can).map((l) => l.card)),
    );
    expect(review.nsTricks).toBe(ddStart(setup) - 1);
    store.getState().leave();
  });

  it('rewindTo cuts play back to any point and the bots carry on from there', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    const setup = hand(44, { level: 1, strain: 'S', declarer: 'S' });
    store.getState().startHand(setup);
    await playOut(store, (legal) => legal[0]!);
    const full = store.getState().play!.plays;
    const hintsUsed = store.getState().hintsUsed;

    expect(store.getState().rewindTo(-1)).toBe(false);
    expect(store.getState().rewindTo(53)).toBe(false);
    expect(store.getState().rewindTo(2.5)).toBe(false);
    expect(isHandOver(store.getState())).toBe(true);

    // Back to the start of trick 5: the same cards bring the same play.
    expect(store.getState().rewindTo(16)).toBe(true);
    expect(isHandOver(store.getState())).toBe(false);
    expect(Object.keys(store.getState().analyses).every((k) => Number(k) <= 16)).toBe(true);
    expect(store.getState().hintsUsed).toBe(hintsUsed);
    await until(() => playerTurn(store));
    expect(store.getState().play!.plays).toEqual(
      full.slice(0, store.getState().play!.plays.length),
    );
    await playOut(store, (legal) => legal[0]!);
    expect(store.getState().play!.plays).toEqual(full);
    store.getState().leave();
  });
});

describe('gate (weekly contest, SPEC §7.9)', () => {
  const setup = () => hand(11, { level: 1, strain: 'NT', declarer: 'S' });

  /** A gate that holds each call until the test lets it go (or fails it). */
  function heldGate() {
    const calls: PlayState[] = [];
    let release: (() => void) | null = null;
    let fail: ((e: Error) => void) | null = null;
    const gate = (play: PlayState) => {
      calls.push(play);
      return new Promise<void>((resolve, reject) => {
        release = resolve;
        fail = reject;
      });
    };
    return {
      gate,
      calls,
      release: () => release?.(),
      fail: (msg: string) => fail?.(new Error(msg)),
    };
  }

  it('holds the bots until the player’s card is through the gate', async () => {
    const { solver } = ddsSolver();
    const g = heldGate();
    const store = createPlayStore({ solver, pace: NO_PACE, gate: g.gate });
    store.getState().startHand(setup());
    await until(() => isPlayerTurn(store.getState()));
    const play = store.getState().play!;
    const before = play.plays.length;
    expect(store.getState().playCard(legalPlays(play)[0]!)).toBe(true);
    expect(g.calls).toHaveLength(1);
    expect(g.calls[0]!.plays).toHaveLength(before + 1);
    expect(sideOf(g.calls[0]!.plays.at(-1)!.seat)).toBe('NS');
    expect(store.getState().syncing).toBe(true);
    expect(isPlayerTurn(store.getState())).toBe(false);
    // Nothing moves while the gate holds.
    await new Promise((r) => setTimeout(r, 50));
    expect(store.getState().play!.plays).toHaveLength(before + 1);
    g.release();
    await until(
      () => store.getState().play!.plays.length > before + 1 || isPlayerTurn(store.getState()),
    );
    expect(store.getState().syncing).toBe(false);
  });

  it('stops on a failed gate and passes it again on retry', async () => {
    const { solver } = ddsSolver();
    const g = heldGate();
    const store = createPlayStore({ solver, pace: NO_PACE, gate: g.gate });
    store.getState().startHand(setup());
    await until(() => isPlayerTurn(store.getState()));
    store.getState().playCard(legalPlays(store.getState().play!)[0]!);
    const at = store.getState().play!.plays.length;
    g.fail('offline');
    await until(() => store.getState().error !== null);
    expect(store.getState().error).toEqual({ kind: 'syncFailed', detail: 'offline' });
    expect(store.getState().syncing).toBe(false);
    expect(isPlayerTurn(store.getState())).toBe(false);
    store.getState().retry();
    expect(g.calls).toHaveLength(2);
    expect(g.calls[1]!.plays).toHaveLength(at); // the same play again
    g.release();
    await until(() => store.getState().play!.plays.length > at || isPlayerTurn(store.getState()));
    expect(store.getState().error).toBeNull();
  });

  it('passes every N/S card and the end of the hand through the gate', async () => {
    const { solver } = ddsSolver();
    const seen: PlayState[] = [];
    const store = createPlayStore({
      solver,
      pace: NO_PACE,
      gate: (play) => {
        seen.push(play);
        return Promise.resolve();
      },
    });
    store.getState().startHand(setup());
    await playOut(store);
    const play = store.getState().play!;
    expect(isHandOver(store.getState())).toBe(true);
    const nsCards = play.plays.filter((p) => sideOf(p.seat) === 'NS').length;
    const endsWithBot = sideOf(play.plays.at(-1)!.seat) === 'EW';
    expect(seen).toHaveLength(nsCards + (endsWithBot ? 1 : 0));
    expect(seen.at(-1)!.plays).toHaveLength(52);
  });

  it('does nothing extra without a gate', async () => {
    const { solver } = ddsSolver();
    const store = createPlayStore({ solver, pace: NO_PACE });
    store.getState().startHand(setup());
    await until(() => isPlayerTurn(store.getState()));
    store.getState().playCard(legalPlays(store.getState().play!)[0]!);
    expect(store.getState().syncing).toBe(false);
  });
});
