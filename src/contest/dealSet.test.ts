import { beforeAll, describe, expect, it } from 'vitest';
import type { Contract, PlayState, Seat } from '../engine';
import {
  applyPlay,
  card,
  dealRandom,
  decodeAuction,
  decodeDeal,
  mulberry32,
  newPlayState,
  parseDealPbn,
  tricksNeeded,
} from '../engine';
import { DdsSolver, positionFromPlayState } from '../solver';
import type { BoardKind, ContestBoard } from './dealSet';
import {
  BOARDS_PER_WEEK,
  checkBoard,
  findBoard,
  generateWeek,
  isMonday,
  kindOf,
  naiveCard,
  naiveTricks,
  weekIds,
  weekKinds,
  weekSql,
} from './dealSet';

let solver: DdsSolver;
beforeAll(async () => {
  solver = await DdsSolver.load();
});

const contract = (level: Contract['level'], strain: Contract['strain']): Contract => ({
  level,
  strain,
  declarer: 'S',
});

function state(pbn: string, c: Contract, leader: Seat): PlayState {
  return newPlayState(parseDealPbn(pbn), c, leader);
}

describe('weekKinds', () => {
  it('always gives ten boards in one of the three mixes, in varying order', () => {
    const mixes = new Set<string>();
    const firsts = new Set<BoardKind>();
    for (let seed = 0; seed < 200; seed++) {
      const kinds = weekKinds(mulberry32(seed));
      expect(kinds).toHaveLength(BOARDS_PER_WEEK);
      const count = (k: BoardKind) => kinds.filter((x) => x === k).length;
      const mix = `${count('slam')}-${count('game')}-${count('partscore')}`;
      expect(['1-6-3', '2-6-2', '2-5-3']).toContain(mix);
      mixes.add(mix);
      firsts.add(kinds[0]!);
    }
    expect(mixes.size).toBe(3);
    expect(firsts.size).toBe(3);
  });
});

describe('kindOf', () => {
  it.each<[Contract, BoardKind]>([
    [contract(2, 'H'), 'partscore'],
    [contract(2, 'NT'), 'partscore'],
    [contract(4, 'C'), 'partscore'],
    [contract(3, 'NT'), 'game'],
    [contract(4, 'S'), 'game'],
    [contract(5, 'D'), 'game'],
    [contract(6, 'NT'), 'slam'],
    [contract(7, 'C'), 'slam'],
  ])('%o is a %s', (c, kind) => {
    expect(kindOf(c)).toBe(kind);
  });
});

describe('naiveCard', () => {
  it('draws trumps with a winning trump while the defenders have some', () => {
    const s = state('N:2.3.. K.4.. A.2.. Q.5..', contract(4, 'S'), 'S');
    expect(naiveCard(s)).toEqual(card('S', 14));
  });

  it('cashes a side-suit winner in notrump, else leads low from the longest suit', () => {
    const cash = state('N:.3.3. .K.4. .A.2. .Q.5.', contract(3, 'NT'), 'S');
    expect(naiveCard(cash)).toEqual(card('H', 14));
    const low = state('N:.A.3.2 .K.4.3 .2.95. .Q.T.5', contract(3, 'NT'), 'S');
    // No winner in South's hand (♦9 is below West's ♦10): low from the longest suit, diamonds.
    expect(naiveCard(low)).toEqual(card('D', 5));
  });

  it('plays low when partner is already winning', () => {
    let s = state('N:.A.3. .2.4. .K3.. .5.5.', contract(3, 'NT'), 'N');
    s = applyPlay(s, card('H', 14)); // North leads the ace
    s = applyPlay(s, card('H', 2)); // East follows
    expect(naiveCard(s)).toEqual(card('H', 3)); // not the king
  });

  it('wins as cheaply as it can, ruffing when void', () => {
    let s = state('N:.2.2.2 .A.3.3 95..4. .K.5.6', contract(4, 'S'), 'E');
    s = applyPlay(s, card('H', 14)); // East leads; South has no heart
    expect(naiveCard(s)).toEqual(card('S', 5));
  });

  it('refuses to play for the defenders', () => {
    const s = state('N:.2.2.2 .A.3.3 95..4. .K.5.6', contract(4, 'S'), 'E');
    expect(() => naiveCard(s)).toThrow('not declarer');
  });
});

describe('naiveTricks', () => {
  // South holds every spade, North every heart, East every diamond, West every club.
  const ONE_SUIT_EACH = 'N:.AKQJT98765432.. ..AKQJT98765432. AKQJT98765432... ...AKQJT98765432';

  it('makes a contract that only needs its winners cashed', () => {
    expect(naiveTricks(parseDealPbn(ONE_SUIT_EACH), contract(7, 'S'), solver)).toBe(13);
  });

  it('never takes more than double-dummy', () => {
    for (let seed = 0; seed < 8; seed++) {
      const deal = dealRandom(mulberry32(seed));
      const c = contract(
        ((seed % 4) + 1) as Contract['level'],
        (['NT', 'S', 'H', 'D'] as const)[seed % 4]!,
      );
      const naive = naiveTricks(deal, c, solver);
      solver.clear();
      expect(naive).toBeLessThanOrEqual(solver.solve(positionFromPlayState(newPlayState(deal, c))));
    }
  });
});

describe('findBoard', () => {
  it.each<BoardKind>(['partscore', 'game', 'slam'])(
    'finds a %s board that makes double-dummy but not by cashing winners',
    (kind) => {
      const board = findBoard(kind, mulberry32(11), solver);
      expect(board.kind).toBe(kind);
      expect(kindOf(board.contract)).toBe(kind);
      expect(() => checkBoard(board)).not.toThrow();
      const need = tricksNeeded(board.contract);
      expect(board.ddTricks).toBeGreaterThanOrEqual(need);
      expect(board.naiveTricks).toBeLessThan(need);
      // The stored numbers are what the solver and the naive declarer give.
      expect(naiveTricks(board.deal, board.contract, solver)).toBe(board.naiveTricks);
    },
  );

  it('reports why candidates were dropped', () => {
    const reasons = new Set<string>();
    findBoard('slam', mulberry32(3), solver, (r) => reasons.add(r));
    expect(reasons.size).toBeGreaterThan(0);
  });
});

describe('weeks and SQL', () => {
  it('knows Mondays', () => {
    expect(isMonday('2026-12-21')).toBe(true);
    expect(isMonday('2026-12-22')).toBe(false);
    expect(isMonday('2027-02-29')).toBe(false);
    expect(isMonday('21-12-2026')).toBe(false);
    expect(weekIds('2026-12-21', 3)).toEqual(['2026-12-21', '2026-12-28', '2027-01-04']);
    expect(() => weekIds('2026-12-22', 1)).toThrow('not a Monday');
  });

  let week: ContestBoard[];
  beforeAll(() => {
    week = generateWeek(mulberry32(42), solver);
  });

  it('writes plain INSERTs in the format bridge-api reads', () => {
    const sql = weekSql('2026-12-21', week, 1_797_600_000_000);
    const lines = sql.trimEnd().split('\n');
    expect(lines).toHaveLength(1 + BOARDS_PER_WEEK);
    expect(lines[0]).toBe(
      "INSERT INTO contest_weeks (id, created_at) VALUES ('2026-12-21', 1797600000000);",
    );
    const row =
      /^INSERT INTO contest_boards \(week_id, board, deal, dealer, vul, auction, contract\) VALUES \('2026-12-21', (\d+), '([A-Za-z0-9_-]{18})', '([NESW])', '(none|ns)', '([0-9A-Z-]+)', '([1-7][CDHSN])'\);$/;
    lines.slice(1).forEach((line, i) => {
      const m = row.exec(line);
      expect(m, line).not.toBeNull();
      const [, board, deal, dealer, , calls, code] = m!;
      expect(Number(board)).toBe(i + 1);
      expect(decodeDeal(deal!)).not.toBeNull();
      expect(decodeAuction(dealer!, calls!)).not.toBeNull();
      expect(code).toMatch(/^[1-7][CDHSN]$/);
    });
    expect(sql).not.toMatch(/REPLACE|UPDATE|DELETE/);
  });

  it('gives the same set for the same seed', () => {
    const again = generateWeek(mulberry32(42), solver);
    expect(weekSql('2026-12-21', again, 1)).toBe(weekSql('2026-12-21', week, 1));
    const other = generateWeek(mulberry32(43), solver);
    expect(weekSql('2026-12-21', other, 1)).not.toBe(weekSql('2026-12-21', week, 1));
  });

  it('refuses a wrong week id, a short week, or a board the API would reject', () => {
    expect(() => weekSql('2026-12-22', week, 1)).toThrow('not a Monday');
    expect(() => weekSql('2026-12-21', week.slice(1), 1)).toThrow('10 boards');
    const wrong = week.map((b, i) => (i === 4 ? { ...b, contract: contract(7, 'NT') } : b));
    expect(() => weekSql('2026-12-21', wrong, 1)).toThrow('by South, undoubled');
  });
});
