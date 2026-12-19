// The owner's check of a contest player's cards (SPEC §7.9, bridge-api SPEC §5.7): the defenders
// are the game's bot, which plays in the player's browser, so a changed client could send weaker
// defence. The API replays the rules but has no solver; this replays each board on the owner's
// machine and compares every East / West card with the card the real bot picks there (the same
// `chooseDefenderCard` and seed as the play store, so an honest game matches card for card).

import type { Card, Contract, Deal, Seat } from '../engine';
import {
  applyPlay,
  cardCode,
  illegalReason,
  isComplete,
  newPlayState,
  parseCardCode,
  sideOf,
  toPlay,
} from '../engine';
import { chooseDefenderCard, dealSeed } from '../bot';
import type { CardAnalysis, Position } from '../solver';
import { positionFromPlayState } from '../solver';

/** The solver call the check needs (`DdsSolver` has it). */
export type BotCheckSolver = { analyze(pos: Position): CardAnalysis[]; clear(): void };

export type BotCheckProblem =
  /** A defender card that is not the bot's: `expected` is what the bot plays there. */
  | {
      readonly kind: 'bot';
      readonly index: number;
      readonly seat: Seat;
      readonly played: string;
      readonly expected: string;
    }
  /** A card that breaks the rules or cannot be read (the API should never have taken it). */
  | { readonly kind: 'illegal'; readonly index: number; readonly played: string }
  /** Fewer or more than 52 cards. */
  | { readonly kind: 'length'; readonly count: number };

/**
 * Every problem of one finished board (empty = the defence is the bot's throughout). `cards` are
 * the engine card codes in the order played, as the API stores them (`contest_plays.cards`).
 */
export function checkBoard(
  deal: Deal,
  contract: Contract,
  cards: readonly string[],
  solver: BotCheckSolver,
): BotCheckProblem[] {
  if (cards.length !== 52) return [{ kind: 'length', count: cards.length }];
  solver.clear();
  const seed = dealSeed(deal);
  let state = newPlayState(deal, contract);
  const problems: BotCheckProblem[] = [];
  for (const [index, code] of cards.entries()) {
    let card: Card;
    try {
      card = parseCardCode(code);
    } catch {
      return [...problems, { kind: 'illegal', index, played: code }];
    }
    if (illegalReason(state, card) !== null) {
      return [...problems, { kind: 'illegal', index, played: code }];
    }
    const seat = toPlay(state)!;
    if (sideOf(seat) === 'EW') {
      const pos = positionFromPlayState(state);
      const bot = chooseDefenderCard(pos, solver.analyze(pos), seed);
      if (cardCode(bot) !== cardCode(card)) {
        problems.push({ kind: 'bot', index, seat, played: code, expected: cardCode(bot) });
      }
    }
    // Carry on with the card played, so later cards are judged where the player really was.
    state = applyPlay(state, card);
  }
  if (!isComplete(state)) return [...problems, { kind: 'length', count: cards.length }];
  return problems;
}

/** Trick (1–13) and place in it (1–4) of the card at `index`, for the report. */
export function cardPlace(index: number): { readonly trick: number; readonly nth: number } {
  return { trick: Math.floor(index / 4) + 1, nth: (index % 4) + 1 };
}
