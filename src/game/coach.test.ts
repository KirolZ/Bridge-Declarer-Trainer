// Beginner-mode tips and the `?` chapter (SPEC §7.7, §7.8).

import { describe, expect, it } from 'vitest';
import type { Call, Contract, Level, PlayState, Strain } from '../engine';
import { applyPlay, newPlayState, parseCardCode, parseHand } from '../engine';
import type { CoachTip } from './coach';
import { coachTip, coachTips, guideChapterFor, trickWin } from './coach';

// West leads ♥A; South has no ♥ and ruffs, then wins ♦5 and ♠3.
const deal = {
  N: parseHand('.Q2.3.'),
  E: parseHand('.J3.4.'),
  S: parseHand('32..5.'),
  W: parseHand('.AK.2.'),
};
const LINE = ['HA', 'H2', 'H3', 'S2', 'D5', 'D2', 'D3', 'D4', 'S3', 'HK', 'HQ', 'HJ'];

function after(n: number, strain: Strain = 'S'): PlayState {
  const contract: Contract = { level: 1, strain, declarer: 'S' };
  let play = newPlayState(deal, contract);
  for (const code of LINE.slice(0, n)) play = applyPlay(play, parseCardCode(code));
  return play;
}

const summary = (tip: CoachTip | null) =>
  tip === null
    ? null
    : 'win' in tip
      ? `${tip.id}:${tip.win.trick}:${tip.win.winner}:${tip.win.how}`
      : tip.id;

describe('coachTip', () => {
  it('shows the contract first, then dummy, until each is dismissed', () => {
    expect(summary(coachTip(after(0), []))).toBe('contract');
    // Dummy is not face up before the opening lead.
    expect(coachTip(after(0), ['contract'])).toBeNull();
    expect(summary(coachTip(after(1), ['contract', 'north-turn']))).toBe('dummy');
  });

  it('puts "North to play" first while it is North’s turn', () => {
    expect(summary(coachTip(after(1), []))).toBe('north-turn');
    expect(summary(coachTip(after(2), []))).toBe('contract');
  });

  it('explains a ruff, then who won each of the first 3 tricks', () => {
    const seen = ['contract', 'north-turn', 'dummy'];
    expect(summary(coachTip(after(4), seen))).toBe('ruff:1:S:ruff');
    expect(summary(coachTip(after(4), [...seen, 'ruff']))).toBe('trick-won:1:S:ruff');
    // The ruff tip stays until dismissed, also after later tricks.
    expect(summary(coachTip(after(8), seen))).toBe('ruff:1:S:ruff');
    expect(summary(coachTip(after(8), [...seen, 'ruff']))).toBe('trick-won:2:S:high');
    expect(summary(coachTip(after(6), [...seen, 'ruff']))).toBe('trick-won:1:S:ruff');
    expect(coachTip(after(12), [...seen, 'ruff', 'trick-won'])).toBeNull();
  });

  it('points at the first call a defender made, after the contract (M31)', () => {
    const bid = (level: Level, strain: Strain): Call => ({ kind: 'bid', level, strain });
    const pass: Call = { kind: 'pass' };
    // N passes, East opens 1♥, South 1♠, West 2♥, then 2♠ by North and passes.
    const auction = {
      dealer: 'N' as const,
      calls: [pass, bid(1, 'H'), bid(1, 'S'), bid(2, 'H'), bid(2, 'S'), pass, pass, pass],
    };
    expect(summary(coachTip(after(0), [], auction))).toBe('contract');
    expect(coachTip(after(0), ['contract'], auction)).toEqual({
      id: 'auction',
      index: 1,
      seat: 'E',
    });
    // It waits behind "North to play" like the others, and goes once dismissed.
    expect(summary(coachTip(after(1), ['contract'], auction))).toBe('north-turn');
    expect(summary(coachTip(after(1), ['contract', 'north-turn', 'auction'], auction))).toBe(
      'dummy',
    );
    // No tip when only North-South bid, nor without an auction.
    const quiet = {
      dealer: 'S' as const,
      calls: [bid(1, 'NT'), pass, bid(3, 'NT'), pass, pass, pass],
    };
    expect(coachTip(after(0), ['contract'], quiet)).toBeNull();
    expect(coachTip(after(0), ['contract'])).toBeNull();
  });

  it('stops explaining tricks after the third', () => {
    const play = after(12);
    const tip = coachTip(play, ['contract', 'north-turn', 'dummy', 'ruff']);
    expect(summary(tip)).toBe('trick-won:3:S:high');
    expect(tip && 'win' in tip && tip.win.discard).toBe(true);
  });
});

describe('coachTips (M43)', () => {
  const all = (play: PlayState, dismissed: string[] = []) =>
    coachTips(play, dismissed).map(summary);

  it('lists every waiting tip in the order they show; coachTip is the first', () => {
    expect(all(after(0))).toEqual(['contract']);
    // West led, North to play: the turn first, then the contract, then dummy.
    expect(all(after(1))).toEqual(['north-turn', 'contract', 'dummy']);
    expect(all(after(4))).toEqual(['contract', 'dummy', 'ruff:1:S:ruff', 'trick-won:1:S:ruff']);
    for (const n of [0, 1, 4, 8, 12]) {
      expect(summary(coachTip(after(n), []))).toBe(all(after(n))[0] ?? null);
    }
  });

  it('drops what was dismissed and is empty once all are read', () => {
    expect(all(after(1), ['north-turn'])).toEqual(['contract', 'dummy']);
    expect(all(after(12), ['contract', 'north-turn', 'dummy', 'ruff', 'trick-won'])).toEqual([]);
  });
});

describe('trickWin', () => {
  it('tells a high card, a ruff and an overruff apart', () => {
    const p = (seat: 'N' | 'E' | 'S' | 'W', code: string) => ({ seat, card: parseCardCode(code) });
    const trick = (winner: 'N' | 'E' | 'S' | 'W', ...plays: ReturnType<typeof p>[]) => ({
      leader: plays[0]!.seat,
      plays,
      winner,
    });
    const over = trickWin(
      trick('E', p('W', 'HA'), p('N', 'S2'), p('E', 'S3'), p('S', 'H4')),
      5,
      'S',
    );
    expect(over).toMatchObject({
      trick: 5,
      winner: 'E',
      how: 'overruff',
      led: 'H',
      discard: false,
    });
    const high = trickWin(
      trick('W', p('W', 'SA'), p('N', 'S2'), p('E', 'S3'), p('S', 'H4')),
      1,
      'S',
    );
    // Trumps led: the highest trump wins as a high card.
    expect(high).toMatchObject({ how: 'high', discard: true });
    const nt = trickWin(
      trick('W', p('W', 'HA'), p('N', 'S2'), p('E', 'S3'), p('S', 'H4')),
      1,
      'NT',
    );
    expect(nt).toMatchObject({ winner: 'W', how: 'high', discard: true });
  });
});

describe('guideChapterFor', () => {
  it('opens the chapter about the situation', () => {
    expect(guideChapterFor(after(0), false)).toBe(4); // contract, before the lead
    expect(guideChapterFor(after(1), false)).toBe(5); // North (dummy) to play
    expect(guideChapterFor(after(2), false)).toBe(2); // a defender to play
    expect(guideChapterFor(after(3), false)).toBe(3); // South has no ♥: may trump
    expect(guideChapterFor(after(3, 'NT'), false)).toBe(2); // …or discard in NT
    expect(guideChapterFor(after(4), false)).toBe(3); // leading after a ruff
    expect(guideChapterFor(after(8), false)).toBe(7); // leading: plan the play
    expect(guideChapterFor(after(12), true)).toBe(6); // hand over: the score
  });
});
