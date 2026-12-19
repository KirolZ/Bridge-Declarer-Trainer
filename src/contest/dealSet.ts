// Deal sets for the weekly contest (SPEC §7.9, bridge-api SPEC §5.2): ten boards a week, made on
// the owner's machine ahead of time and uploaded to the API as SQL. Each board is bid by the game's
// own bidder (South declares, undoubled), makes double-dummy, and is not one a declarer can make by
// just cashing winners: a naive declarer (`naiveCard`) playing against the real defender bot must
// fall short, so the board needs a plan.

import type {
  Auction,
  Card,
  Contract,
  Deal,
  PlayState,
  Rng,
  Seat,
  Suit,
  Vulnerability,
} from '../engine';
import {
  SEATS,
  SUITS,
  applyPlay,
  auctionResult,
  currentTrick,
  dealRandom,
  encodeCalls,
  encodeContract,
  encodeDeal,
  isComplete,
  legalPlays,
  newPlayState,
  partnerOf,
  remainingHand,
  shuffle,
  sideOf,
  toPlay,
  trickWinner,
  tricksNeeded,
  tricksWon,
} from '../engine';
import { chooseCard, dealSeed } from '../bot';
import type { CardAnalysis, Position } from '../solver';
import { positionFromPlayState } from '../solver';
import { MIN_NS_HCP, isGameOrHigher, nsHcp } from '../game/contract';
import type { RejectReason } from '../game/newBoard';
import { bidBoard } from '../game/newBoard';

export const BOARDS_PER_WEEK = 10;

export type BoardKind = 'slam' | 'game' | 'partscore';

/** The solver calls a deal set needs (`DdsSolver` has them). */
export type DealSetSolver = {
  solve(pos: Position): number;
  analyze(pos: Position): CardAnalysis[];
  clear(): void;
};

export type ContestBoard = {
  readonly kind: BoardKind;
  readonly deal: Deal;
  readonly vulnerability: Vulnerability;
  readonly auction: Auction;
  readonly contract: Contract;
  /** NS tricks with double-dummy play, West on lead. */
  readonly ddTricks: number;
  /** NS tricks of the naive declarer against the defender bot (below the contract). */
  readonly naiveTricks: number;
};

/** Why a candidate deal was not kept: the bidding's own reasons, or the contest's. */
export type DealSetReject = RejectReason | 'kind' | 'dd' | 'easy';

export function kindOf(contract: Contract): BoardKind {
  if (contract.level >= 6) return 'slam';
  return isGameOrHigher(contract) ? 'game' : 'partscore';
}

/**
 * The kinds of a week's ten boards, in a random order: slam 1–2, game 5–6, partscore 2–3
 * (the three mixes that add up to ten).
 */
export function weekKinds(rng: Rng): BoardKind[] {
  const mixes: readonly (readonly [number, number, number])[] = [
    [1, 6, 3],
    [2, 6, 2],
    [2, 5, 3],
  ];
  const [slam, game, partscore] = mixes[Math.floor(rng() * mixes.length)]!;
  const kinds: BoardKind[] = [
    ...Array<BoardKind>(slam).fill('slam'),
    ...Array<BoardKind>(game).fill('game'),
    ...Array<BoardKind>(partscore).fill('partscore'),
  ];
  return shuffle(kinds, rng);
}

// ---------- The naive declarer ----------

const isTrump = (card: Card, state: PlayState) => card.suit === state.contract.strain;

/** Highest rank of `suit` the defenders still hold (0 when they have none). */
function defendersTop(state: PlayState, suit: Suit): number {
  let top = 0;
  for (const seat of ['E', 'W'] as const) {
    for (const c of remainingHand(state, seat)) if (c.suit === suit && c.rank > top) top = c.rank;
  }
  return top;
}

const lowest = (cards: readonly Card[]) =>
  cards.reduce((a, b) => (b.rank < a.rank ? b : a), cards[0]!);
const highest = (cards: readonly Card[]) =>
  cards.reduce((a, b) => (b.rank > a.rank ? b : a), cards[0]!);

/** The lowest card, taken from the longest suit among the cheapest (non-trump when possible). */
function throwAway(state: PlayState, cards: readonly Card[]): Card {
  const plain = cards.filter((c) => !isTrump(c, state));
  const pool = plain.length > 0 ? plain : cards;
  const low = lowest(pool).rank;
  const lows = pool.filter((c) => c.rank === low);
  const length = (c: Card) => cards.filter((x) => x.suit === c.suit).length;
  return lows.reduce((a, b) => (length(b) > length(a) ? b : a), lows[0]!);
}

/** Lead low from the longest suit (a side suit when there is one; ties go ♠ ♥ ♦ ♣). */
function lowFromLongest(state: PlayState, cards: readonly Card[]): Card {
  const plain = cards.filter((c) => !isTrump(c, state));
  const pool = plain.length > 0 ? plain : cards;
  const suits = SUITS.map((suit) => pool.filter((c) => c.suit === suit)).filter(
    (x) => x.length > 0,
  );
  const longest = suits.reduce((a, b) => (b.length > a.length ? b : a), suits[0]!);
  return lowest(longest);
}

/**
 * The card a declarer who only cashes winners plays for North or South (the seat to play):
 *
 * - Leading: draw trumps with a winning trump while the defenders have any; otherwise cash the
 *   highest card that is top of its suit; otherwise lead low from the longest suit.
 * - Following, partner already winning: the cheapest card.
 * - Otherwise: the lowest card that wins the trick so far (ruffing if void), else the cheapest.
 *
 * No finesses, no establishing, no planning entries — which is the point.
 */
export function naiveCard(state: PlayState): Card {
  const seat = toPlay(state);
  if (seat !== 'N' && seat !== 'S') throw new Error('naiveCard: not declarer to play');
  const legal = legalPlays(state);
  const trick = currentTrick(state);
  const trump = state.contract.strain;

  if (trick.length === 0) {
    const masters = legal.filter((c) => c.rank > defendersTop(state, c.suit));
    if (trump !== 'NT' && defendersTop(state, trump) > 0) {
      const masterTrumps = masters.filter((c) => c.suit === trump);
      if (masterTrumps.length > 0) return highest(masterTrumps);
    }
    const sideMasters = masters.filter((c) => c.suit !== trump);
    if (sideMasters.length > 0) return highest(sideMasters);
    if (masters.length > 0) return highest(masters);
    return lowFromLongest(state, legal);
  }

  const winner = trickWinner(trick, trump);
  if (winner === partnerOf(seat)) return throwAway(state, legal);
  const winning = legal.filter((c) => trickWinner([...trick, { seat, card: c }], trump) === seat);
  if (winning.length > 0) return lowest(winning);
  return throwAway(state, legal);
}

/** NS tricks when `naiveCard` declares and the defender bot defends. */
export function naiveTricks(
  deal: Deal,
  contract: Contract,
  solver: Pick<DealSetSolver, 'analyze'>,
): number {
  const seed = dealSeed(deal);
  let state = newPlayState(deal, contract);
  while (!isComplete(state)) {
    const seat = toPlay(state) as Seat;
    let card: Card;
    if (sideOf(seat) === 'NS') {
      card = naiveCard(state);
    } else {
      const pos = positionFromPlayState(state);
      card = chooseCard(pos, solver.analyze(pos), seed);
    }
    state = applyPlay(state, card);
  }
  return tricksWon(state).NS;
}

// ---------- Finding boards ----------

/** Deals bid while looking for one board of a kind (slams are the rarest: about 1 in 1,000). */
export const MAX_DEALS_PER_BOARD = 2_000_000;

/**
 * A board of `kind`: bid by the game's bidder from a random dealer at a random vulnerability,
 * South declaring undoubled, making double-dummy, and too hard for `naiveCard`.
 */
export function findBoard(
  kind: BoardKind,
  rng: Rng,
  solver: DealSetSolver,
  onReject?: (reason: DealSetReject) => void,
): ContestBoard {
  for (let i = 0; i < MAX_DEALS_PER_BOARD; i++) {
    const deal = dealRandom(rng);
    const dealer = SEATS[Math.floor(rng() * 4)]!;
    const vulnerability: Vulnerability = rng() < 0.5 ? 'none' : 'ns';
    // The bidder bids a slam only with 33+ HCP between the pair (SPEC §6.5).
    if (kind === 'slam' && nsHcp(deal) < MIN_NS_HCP.slam) continue;
    const board = bidBoard(deal, dealer, vulnerability);
    if (typeof board === 'string') {
      onReject?.(board);
      continue;
    }
    if (kindOf(board.contract) !== kind) {
      onReject?.('kind');
      continue;
    }
    solver.clear();
    const need = tricksNeeded(board.contract);
    const ddTricks = solver.solve(positionFromPlayState(newPlayState(board.deal, board.contract)));
    if (ddTricks < need) {
      onReject?.('dd');
      continue;
    }
    const naive = naiveTricks(board.deal, board.contract, solver);
    if (naive >= need) {
      onReject?.('easy');
      continue;
    }
    return { kind, ...board, vulnerability, ddTricks, naiveTricks: naive };
  }
  throw new Error(`no ${kind} board in ${MAX_DEALS_PER_BOARD} deals`);
}

/** The ten boards of one week. */
export function generateWeek(
  rng: Rng,
  solver: DealSetSolver,
  onReject?: (reason: DealSetReject) => void,
): ContestBoard[] {
  return weekKinds(rng).map((kind) => findBoard(kind, rng, solver, onReject));
}

// ---------- Weeks and SQL ----------

const DAY = 24 * 60 * 60 * 1000;

/** True for a YYYY-MM-DD date that exists and is a Monday (a contest week id). */
export function isMonday(id: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return false;
  const date = new Date(`${id}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().startsWith(id) && date.getUTCDay() === 1
  );
}

/** `count` week ids from the Monday `from`, a week apart. */
export function weekIds(from: string, count: number): string[] {
  if (!isMonday(from)) throw new Error(`${from} is not a Monday (YYYY-MM-DD)`);
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) =>
    new Date(start + i * 7 * DAY).toISOString().slice(0, 10),
  );
}

/**
 * Throws unless `board` is what the API accepts (bridge-api `parseBoard`): a full deal, an auction
 * that ends in `contract`, declared by South, undoubled.
 */
export function checkBoard(board: ContestBoard): void {
  encodeDeal(board.deal); // throws on a deal that is not 4 × 13 distinct cards
  const result = auctionResult(board.auction);
  if (
    result === null ||
    result.declarer !== 'S' ||
    result.doubling !== 0 ||
    result.level !== board.contract.level ||
    result.strain !== board.contract.strain
  ) {
    throw new Error(`board does not end in ${encodeContract(board.contract)} by South, undoubled`);
  }
  if (kindOf(board.contract) !== board.kind) throw new Error('board kind does not match');
}

/** SQL for bridge-api (SPEC §5.2 there): plain INSERTs, so a week that exists already fails. */
export function weekSql(
  weekId: string,
  boards: readonly ContestBoard[],
  createdAt: number,
): string {
  if (!isMonday(weekId)) throw new Error(`${weekId} is not a Monday`);
  if (boards.length !== BOARDS_PER_WEEK) throw new Error(`a week has ${BOARDS_PER_WEEK} boards`);
  const lines = [
    `INSERT INTO contest_weeks (id, created_at) VALUES ('${weekId}', ${String(createdAt)});`,
  ];
  boards.forEach((board, i) => {
    checkBoard(board);
    const values = [
      `'${weekId}'`,
      String(i + 1),
      `'${encodeDeal(board.deal)}'`,
      `'${board.auction.dealer}'`,
      `'${board.vulnerability}'`,
      `'${encodeCalls(board.auction.calls)}'`,
      `'${encodeContract(board.contract)}'`,
    ];
    lines.push(
      `INSERT INTO contest_boards (week_id, board, deal, dealer, vul, auction, contract) VALUES (${values.join(', ')});`,
    );
  });
  return lines.join('\n') + '\n';
}
