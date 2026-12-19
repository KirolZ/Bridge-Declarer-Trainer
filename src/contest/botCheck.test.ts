import { beforeAll, describe, expect, it } from 'vitest';
import type { Card, Contract, Deal, PlayState } from '../engine';
import {
  applyPlay,
  cardCode,
  dealRandom,
  isComplete,
  legalPlays,
  mulberry32,
  newPlayState,
  sideOf,
  toPlay,
} from '../engine';
import { chooseDefenderCard, dealSeed } from '../bot';
import { DdsSolver, positionFromPlayState } from '../solver';
import { cardPlace, checkBoard } from './botCheck';
import { naiveCard } from './dealSet';

let solver: DdsSolver;
beforeAll(async () => {
  solver = await DdsSolver.load();
});

const deal: Deal = dealRandom(mulberry32(7));
const contract: Contract = { level: 3, strain: 'NT', declarer: 'S' };

/**
 * A whole board as the game plays it: N/S by `naiveCard`, E/W by the bot — except the defender
 * card at the first decision with a choice after `cheatFrom` cards, which is another legal card.
 */
function line(cheatFrom: number | null = null): { cards: string[]; cheatAt: number | null } {
  const seed = dealSeed(deal);
  let state: PlayState = newPlayState(deal, contract);
  const cards: string[] = [];
  let cheatAt: number | null = null;
  while (!isComplete(state)) {
    let card: Card;
    if (sideOf(toPlay(state)!) === 'NS') {
      card = naiveCard(state);
    } else {
      const pos = positionFromPlayState(state);
      card = chooseDefenderCard(pos, solver.analyze(pos), seed);
      const other = legalPlays(state).find((c) => cardCode(c) !== cardCode(card));
      if (cheatFrom !== null && cheatAt === null && cards.length >= cheatFrom && other) {
        card = other;
        cheatAt = cards.length;
      }
    }
    cards.push(cardCode(card));
    state = applyPlay(state, card);
  }
  return { cards, cheatAt };
}

describe('checkBoard', () => {
  it('passes the bot defence card for card', () => {
    expect(checkBoard(deal, contract, line().cards, solver)).toEqual([]);
  });

  it('finds a defender card that is not the bot’s, and judges the rest from there', () => {
    const { cards, cheatAt } = line(10);
    expect(cheatAt).not.toBeNull();
    const problems = checkBoard(deal, contract, cards, solver);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ kind: 'bot', index: cheatAt, played: cards[cheatAt!] });
    expect(problems[0]).toHaveProperty('expected', line().cards[cheatAt!]);
  });

  it('stops at a card that breaks the rules or cannot be read', () => {
    const { cards } = line();
    const repeated = [...cards];
    repeated[5] = cards[0]!;
    expect(checkBoard(deal, contract, repeated, solver)).toEqual([
      { kind: 'illegal', index: 5, played: cards[0] },
    ]);
    const unreadable = [...cards];
    unreadable[0] = 'X9';
    expect(checkBoard(deal, contract, unreadable, solver)).toEqual([
      { kind: 'illegal', index: 0, played: 'X9' },
    ]);
  });

  it('wants all 52 cards', () => {
    expect(checkBoard(deal, contract, line().cards.slice(0, 51), solver)).toEqual([
      { kind: 'length', count: 51 },
    ]);
  });
});

describe('cardPlace', () => {
  it('gives the trick and the place in it', () => {
    expect(cardPlace(0)).toEqual({ trick: 1, nth: 1 });
    expect(cardPlace(7)).toEqual({ trick: 2, nth: 4 });
    expect(cardPlace(51)).toEqual({ trick: 13, nth: 4 });
  });
});
