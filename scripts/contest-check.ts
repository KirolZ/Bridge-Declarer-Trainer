// Checks the top players of a contest week (SPEC §7.9, bridge-api SPEC §5.7): every East / West
// card they sent must be the card the defender bot picks (`src/contest/botCheck.ts`). Trophies are
// given by the API's Cron as soon as the week is over; run this afterwards, on the owner's machine.
//
//   pnpm contest:check                      the last week that is over, places 1–3, the real D1
//   pnpm contest:check --week 2026-12-21    another week
//   pnpm contest:check --top 5              places 1–5
//   pnpm contest:check --local              the D1 of `pnpm dev` in bridge-api instead
//
// Reads the D1 of bridge-api with `wrangler d1 execute --json`, run in ../bridge-api (another place:
// BRIDGE_API_DIR). Changes nothing: for a player who fails it prints the SQL that takes them out of
// the week (bridge-api README), for the owner to run. Exit 1 when someone fails.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeContract, decodeDeal } from '../src/engine';
import { DdsSolver } from '../src/solver';
import type { BotCheckProblem } from '../src/contest/botCheck';
import { cardPlace, checkBoard } from '../src/contest/botCheck';
import { BOARDS_PER_WEEK, isMonday } from '../src/contest/dealSet';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function fail(message: string): never {
  console.error(`contest:check: ${message}`);
  process.exit(2);
}

const WEEK_MS = 7 * 24 * 3600 * 1000;
const THAI_MS = 7 * 3600 * 1000;

/** Monday (Thai time) of the last week that is over. */
function lastWeekOver(now: number): string {
  const thai = new Date(now + THAI_MS - WEEK_MS);
  const back = (thai.getUTCDay() + 6) % 7;
  return new Date(thai.getTime() - back * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

const week = arg('week') ?? lastWeekOver(Date.now());
if (!isMonday(week)) fail(`--week ${week} is not a Monday (YYYY-MM-DD)`);
const top = Number(arg('top') ?? '3');
if (!Number.isInteger(top) || top < 1 || top > 100) fail('--top must be 1–100');
const where = process.argv.includes('--local') ? '--local' : '--remote';
const apiDir = resolve(process.env.BRIDGE_API_DIR ?? '../bridge-api');
if (!existsSync(resolve(apiDir, 'wrangler.jsonc')))
  fail(`no bridge-api at ${apiDir} (BRIDGE_API_DIR)`);

const wrangler = resolve(apiDir, 'node_modules/wrangler/bin/wrangler.js');
if (!existsSync(wrangler)) fail(`no wrangler at ${wrangler} — run pnpm install in bridge-api`);

/** Rows of one SQL query on the D1 of bridge-api. The SQL holds only checked values (week id, numbers). */
function query<T>(sql: string): T[] {
  // Node runs wrangler straight, with no shell: the SQL stays one argument (cmd.exe would split it).
  const args = [wrangler, 'd1', 'execute', 'bridge-api', where, '--json', '--command', sql];
  let out: string;
  try {
    out = execFileSync(process.execPath, args, {
      cwd: apiDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' },
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string };
    fail(`wrangler failed:\n${err.stderr ?? ''}${err.stdout ?? ''}`.trim());
  }
  const parsed = JSON.parse(out.slice(out.indexOf('['))) as { results: T[] }[];
  return parsed.flatMap((p) => p.results);
}

type BoardRow = { board: number; deal: string; contract: string };
type PlayRow = { userId: string; nickname: string; rank: number; board: number; cards: string };

const boards = new Map(
  query<BoardRow>(
    `SELECT board, deal, contract FROM contest_boards WHERE week_id = '${week}' ORDER BY board`,
  ).map((b) => [b.board, b]),
);
if (boards.size !== BOARDS_PER_WEEK) fail(`week ${week} has ${String(boards.size)} boards`);

// The ranking as the API works it out (bridge-api SPEC §5.5: all 10 boards finished, not taken
// out, best total then least thinking time), cut at `top`.
const plays = query<PlayRow>(
  `WITH totals AS (
     SELECT p.user_id, SUM(p.score) AS total, SUM(p.think_ms) AS think_ms
     FROM contest_plays p JOIN users u ON u.id = p.user_id
     WHERE p.week_id = '${week}' AND u.nickname IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM contest_disqualified d WHERE d.week_id = p.week_id AND d.user_id = p.user_id)
     GROUP BY p.user_id HAVING COUNT(p.finished_at) = ${String(BOARDS_PER_WEEK)}
   ),
   ranked AS (SELECT user_id, RANK() OVER (ORDER BY total DESC, think_ms ASC) AS rank FROM totals)
   SELECT r.user_id AS userId, u.nickname AS nickname, r.rank AS rank, p.board AS board, p.cards AS cards
   FROM ranked r JOIN users u ON u.id = r.user_id
   JOIN contest_plays p ON p.user_id = r.user_id AND p.week_id = '${week}'
   WHERE r.rank <= ${String(top)}
   ORDER BY r.rank, u.nickname, p.board`,
);
if (plays.length === 0) {
  console.log(`${week}: nobody finished all ${String(BOARDS_PER_WEEK)} boards — nothing to check`);
  process.exit(0);
}

const LINES_PER_BOARD = 3;
const solver = await DdsSolver.load();
const players = new Map<string, { nickname: string; rank: number; problems: string[] }>();
for (const p of plays) {
  const player = players.get(p.userId) ?? { nickname: p.nickname, rank: p.rank, problems: [] };
  players.set(p.userId, player);
  const b = boards.get(p.board)!;
  const deal = decodeDeal(b.deal);
  const contract = decodeContract(b.contract);
  if (deal === null || contract === null) fail(`board ${String(p.board)} cannot be read`);
  const cards = p.cards === '' ? [] : p.cards.split(' ');
  // The first few cards of a board say enough; the rest only make the report long.
  const problems = checkBoard(deal, contract, cards, solver);
  for (const problem of problems.slice(0, LINES_PER_BOARD)) {
    player.problems.push(`board ${String(p.board)}: ${describe(problem)}`);
  }
  if (problems.length > LINES_PER_BOARD) {
    player.problems.push(
      `board ${String(p.board)}: … ${String(problems.length - LINES_PER_BOARD)} more cards`,
    );
  }
}

function describe(problem: BotCheckProblem): string {
  if (problem.kind === 'length') return `${String(problem.count)} cards, not 52`;
  const { trick, nth } = cardPlace(problem.index);
  const at = `trick ${String(trick)} card ${String(nth)}`;
  if (problem.kind === 'illegal') return `${at}: ${problem.played} breaks the rules`;
  return `${at}: ${problem.seat} played ${problem.played}, the bot plays ${problem.expected}`;
}

console.log(`${week} (${where.slice(2)} D1): places 1–${String(top)}`);
let failed = 0;
for (const [userId, p] of players) {
  console.log(`  ${String(p.rank)}. ${p.nickname} — ${p.problems.length === 0 ? 'OK' : 'FAILED'}`);
  for (const line of p.problems) console.log(`       ${line}`);
  if (p.problems.length === 0) continue;
  failed++;
  console.log(`     take out (bridge-api, run it yourself):
       pnpm exec wrangler d1 execute bridge-api ${where} --command "INSERT INTO contest_disqualified (week_id, user_id, reason, created_at) VALUES ('${week}', '${userId}', 'bot cards', unixepoch() * 1000); UPDATE contest_weeks SET settled_at = NULL WHERE id = '${week}';"`);
}
if (failed > 0) {
  console.log(
    `${String(failed)} failed — after taking them out the Cron gives the trophies again within the hour; run this again for the new places`,
  );
  process.exit(1);
}
