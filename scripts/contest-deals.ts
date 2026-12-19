// Makes deal sets for the weekly contest (SPEC §7.9) as SQL for bridge-api (its SPEC §5.2).
//
//   pnpm contest:deals --from 2026-12-21 --weeks 8            → contest-sets/2026-12-21_8w.sql
//   pnpm contest:deals --from 2026-12-21 --weeks 1 --seed 42  reproducible (tests / trying out)
//   pnpm contest:deals ... --out <file>                       another file name
//
// The file holds the secret boards: contest-sets/ is git-ignored, and the file is never committed
// or shared. Upload it (owner only): pnpm exec wrangler d1 execute bridge-api --remote --file <file>
// from the bridge-api repo. An existing file is never overwritten.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Rng } from '../src/engine';
import { cryptoRng, encodeContract, mulberry32 } from '../src/engine';
import { DdsSolver } from '../src/solver';
import type { DealSetReject } from '../src/contest/dealSet';
import { generateWeek, weekIds, weekSql } from '../src/contest/dealSet';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function fail(message: string): never {
  console.error(`contest:deals: ${message}`);
  process.exit(1);
}

const from = arg('from') ?? fail('--from <Monday YYYY-MM-DD> is required');
const weeks = Number(arg('weeks') ?? '1');
if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) fail('--weeks must be 1–52');
const seedText = arg('seed');
const seed = seedText === undefined ? null : Number(seedText);
if (seed !== null && !Number.isInteger(seed)) fail('--seed must be an integer');

let ids: string[];
try {
  ids = weekIds(from, weeks);
} catch (e) {
  fail((e as Error).message);
}
const out = resolve(arg('out') ?? `contest-sets/${from}_${String(weeks)}w.sql`);
if (existsSync(out)) fail(`${out} exists already — never overwritten`);

const rng: Rng = seed === null ? cryptoRng() : mulberry32(seed);
const solver = await DdsSolver.load();
const createdAt = Date.now();
const parts = [
  `-- Contest deal set made by \`pnpm contest:deals\` (Trainer) on ${new Date(createdAt).toISOString()}.`,
  '-- SECRET until each week starts: never commit or share this file.',
  '',
];

for (const id of ids) {
  const started = performance.now();
  const rejects = new Map<DealSetReject, number>();
  const boards = generateWeek(rng, solver, (r) => rejects.set(r, (rejects.get(r) ?? 0) + 1));
  parts.push(`-- week ${id}`, weekSql(id, boards, createdAt));
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  // Contracts and kinds only: the cards stay in the file.
  const contracts = boards.map(
    (b) => `${encodeContract(b.contract)}${b.vulnerability === 'ns' ? '*' : ''}`,
  );
  const count = (k: string) => boards.filter((b) => b.kind === k).length;
  console.log(
    `${id}: slam ${String(count('slam'))} · game ${String(count('game'))} · partscore ${String(count('partscore'))}` +
      ` — ${contracts.join(' ')} (* = vulnerable) — ${seconds} s`,
  );
  console.log(`  rejected: ${[...rejects].map(([r, n]) => `${r} ${String(n)}`).join(', ')}`);
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, parts.join('\n'));
console.log(`wrote ${String(ids.length)} week(s) to ${out}`);
