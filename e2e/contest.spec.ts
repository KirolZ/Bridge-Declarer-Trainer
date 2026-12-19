import type { PlayState } from '../src/engine';
import {
  applyPlay,
  cardCode,
  decodeDeal,
  newPlayState,
  parseCardCode,
  score,
  sideOf,
  tricksWon,
} from '../src/engine';
import type { Page, Route } from './fixtures';
import { LOCAL_API, corsHeaders, expect, test } from './fixtures';

// TASKS M46: the weekly contest against a fake bridge-api that keeps the boards like the real one
// (bridge-api M7 / M8): it checks every card with the engine, wants the player's card last in each
// request, and works out the result at 52 cards.

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    // The fake refuses on purpose in some tests; the browser logs those answers.
    if (msg.type() === 'error' && !msg.text().includes('the server responded with a status'))
      errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Deal of e2e/play.spec.ts: South plays 3♥ (DD 9 tricks). */
const DEAL = 'GNA8WobYT233o4lpzA';
const WEEK = '2026-12-21';
const DAY = 86_400_000;

type Board = { play: PlayState; think: number[] };

type Fake = {
  loggedIn: boolean;
  nickname: string | null;
  /** No week on now (only a next one). */
  noWeek: boolean;
  boards: Map<number, Board>;
  /** Every `plays` request: the cards and the time sent. */
  sent: { from: number; cards: string[]; thinkMs: number[] }[];
  /** The next `plays` request is refused with this code. */
  refuse: string | null;
};

function stateOf(n: number, b: Board) {
  const play = b.play;
  const done = play.plays.length === 52;
  const ns = tricksWon(play).NS;
  return {
    board: n,
    deal: DEAL,
    dealer: 'S',
    vul: 'ns',
    auction: '1H-P-3H-P-P-P',
    contract: '3H',
    cards: play.plays.map((p) => cardCode(p.card)),
    thinkMs: b.think.reduce((a, x) => a + x, 0),
    result: done ? { tricks: ns, score: score(play.contract, ns, true) } : null,
  };
}

async function fakeContest(page: Page, init: Partial<Fake> = {}): Promise<Fake> {
  const fake: Fake = {
    loggedIn: true,
    nickname: 'สมชาย',
    noWeek: false,
    boards: new Map(),
    sent: [],
    refuse: null,
    ...init,
  };
  const deal = decodeDeal(DEAL)!;
  await page.route(`${LOCAL_API}/**`, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = corsHeaders(request.headers()['origin']);
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const fail = (status: number, error: string) =>
      route.fulfill({ status, headers, json: { error } });
    const path = `${request.method()} ${url.pathname}`;
    const now = Date.now();

    if (path === 'GET /auth/google') {
      fake.loggedIn = true;
      return route.fulfill({
        status: 302,
        headers: { Location: url.searchParams.get('return') ?? '' },
      });
    }
    if (path === 'GET /me') {
      return route.fulfill({
        headers,
        json: {
          user: fake.loggedIn
            ? { id: 'u1', name: 'Somchai Bridge', nickname: fake.nickname }
            : null,
        },
      });
    }
    if (path === 'GET /trainer/data')
      return route.fulfill({ headers, json: { settings: null, learn: null } });
    if (path === 'PUT /trainer/settings') return route.fulfill({ status: 204, headers });
    if (path === 'POST /trainer/learn') {
      return route.fulfill({ headers, json: { learn: request.postDataJSON() as unknown } });
    }
    if (path === 'PUT /me/nickname') {
      const { nickname } = request.postDataJSON() as { nickname: string };
      const name = nickname.trim();
      if (name.toLowerCase() === 'taken') return fail(409, 'nickname_taken');
      if ([...name].length < 2) return fail(400, 'bad_nickname');
      fake.nickname = name;
      return route.fulfill({ headers, json: { nickname: name } });
    }
    if (path === 'GET /contest/current') {
      const week = {
        id: WEEK,
        startsAt: now - DAY,
        endsAt: now + 2 * DAY + 3.5 * 3_600_000,
        boards: 10,
      };
      const next = {
        id: '2026-12-28',
        startsAt: now + 3 * DAY,
        endsAt: now + 10 * DAY,
        boards: 10,
      };
      return route.fulfill({
        headers,
        json: { serverTime: now, week: fake.noWeek ? null : week, next: fake.noWeek ? next : null },
      });
    }
    if (!fake.loggedIn) return fail(401, 'unauthorized');
    if (path === `GET /contest/${WEEK}/me`) {
      const boards = Array.from({ length: 10 }, (_, i) => {
        const b = fake.boards.get(i + 1);
        if (!b) return { board: i + 1, status: 'new', cards: 0, result: null };
        const s = stateOf(i + 1, b);
        return {
          board: i + 1,
          status: s.result ? 'done' : 'playing',
          cards: s.cards.length,
          result: s.result,
        };
      });
      const done = boards.filter((b) => b.result);
      return route.fulfill({
        headers,
        json: {
          week: WEEK,
          boards,
          finished: done.length,
          total: done.reduce((a, b) => a + (b.result?.score ?? 0), 0),
          thinkMs: [...fake.boards.values()].reduce(
            (a, b) => a + b.think.reduce((x, y) => x + y, 0),
            0,
          ),
        },
      });
    }
    const m = /^POST \/contest\/(.+)\/boards\/(\d+)\/(open|plays)$/.exec(path);
    if (m && m[1] === WEEK) {
      const n = Number(m[2]);
      if (m[3] === 'open') {
        if (fake.nickname === null) return fail(403, 'nickname_required');
        if (!fake.boards.has(n)) {
          fake.boards.set(n, {
            play: newPlayState(deal, { level: 3, strain: 'H', declarer: 'S' }),
            think: [],
          });
        }
        return route.fulfill({ headers, json: stateOf(n, fake.boards.get(n)!) });
      }
      const b = fake.boards.get(n);
      if (!b) return fail(409, 'not_opened');
      const body = request.postDataJSON() as { from: number; cards: string[]; thinkMs: number[] };
      // Shaped as bridge-api wants it: a time per card, whole ms up to an hour.
      const okTime = (t: unknown) =>
        Number.isInteger(t) && Number(t) >= 0 && Number(t) <= 3_600_000;
      if (
        !Array.isArray(body.cards) ||
        body.cards.length < 1 ||
        body.cards.length > 4 ||
        !Array.isArray(body.thinkMs) ||
        body.thinkMs.length !== body.cards.length ||
        !body.thinkMs.every(okTime)
      )
        return fail(400, 'bad_body');
      fake.sent.push(body);
      if (fake.refuse) {
        const code = fake.refuse;
        fake.refuse = null;
        return fail(409, code);
      }
      if (body.from !== b.play.plays.length) return fail(409, 'out_of_sync');
      let play = b.play;
      try {
        body.cards.forEach((code, i) => {
          play = applyPlay(play, parseCardCode(code));
          const seat = play.plays.at(-1)!.seat;
          // The player's card only last; defenders alone only at the end of the hand.
          if (sideOf(seat) === 'NS' && i !== body.cards.length - 1) throw new Error('NS not last');
        });
      } catch {
        return fail(400, 'bad_play');
      }
      const last = play.plays.at(-1)!;
      if (sideOf(last.seat) !== 'NS' && play.plays.length !== 52) return fail(400, 'bad_play');
      b.play = play;
      if (sideOf(last.seat) === 'NS') b.think.push(body.thinkMs.at(-1) ?? 0);
      return route.fulfill({ headers, json: stateOf(n, b) });
    }
    return fail(404, 'not_found');
  });
  return fake;
}

/** Fast bots, one click to play (the contest uses the speed setting). */
async function fastBots(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'bridge-trainer.settings.v1',
      JSON.stringify({ cardPlay: 'tap', botSpeed: 'fast' }),
    );
  });
}

const CORNER = { position: { x: 6, y: 6 } };
const boardRow = (page: Page, n: number) =>
  page.locator(`[data-testid="contest-boards"] li[data-board="${n}"]`);

/** Plays the board out, clicking the first playable card on each turn. */
async function playOut(page: Page) {
  const result = page.getByTestId('contest-result');
  const playable = page.locator('[data-playable="true"]');
  for (let turn = 0; turn < 26; turn++) {
    await expect(playable.first().or(result)).toBeVisible({ timeout: 15_000 });
    if (await result.isVisible()) break;
    await playable.first().click(CORNER);
  }
  await expect(result).toBeVisible({ timeout: 15_000 });
}

test('logs in, picks a nickname and sees the 10 boards of the week', async ({ page }) => {
  const errors = collectErrors(page);
  await fakeContest(page, { loggedIn: false, nickname: null });
  await page.goto('/');
  await page.getByTestId('home-contest').click();
  await expect(page).toHaveURL(/#\/contest$/);
  await expect(page.getByTestId('contest-time-left')).toHaveText('เหลือเวลา 2 วัน 3 ชั่วโมง');

  await page
    .getByTestId('contest-login')
    .getByRole('button', { name: 'เข้าสู่ระบบด้วย Google' })
    .click();
  // Back on the contest page, logged in, with no nickname yet.
  await expect(page).toHaveURL(/#\/contest$/);
  const form = page.getByTestId('nickname-form');
  await expect(form).toBeVisible();
  await form.getByRole('textbox').fill('taken');
  await form.getByRole('button', { name: 'บันทึกชื่อเล่น' }).click();
  await expect(page.getByTestId('nickname-outcome')).toHaveAttribute('data-outcome', 'taken');
  await form.getByRole('textbox').fill('x');
  await form.getByRole('button', { name: 'บันทึกชื่อเล่น' }).click();
  await expect(page.getByTestId('nickname-outcome')).toHaveAttribute('data-outcome', 'bad');
  await form.getByRole('textbox').fill('สมชาย Bridge');
  await form.getByRole('button', { name: 'บันทึกชื่อเล่น' }).click();

  await expect(page.getByTestId('contest-nickname-shown')).toHaveText('สมชาย Bridge');
  // Their own trophy case (M49).
  await expect(page.getByTestId('contest-my-profile')).toHaveAttribute(
    'href',
    `#/contest/player/${encodeURIComponent('สมชาย Bridge')}`,
  );
  await expect(page.locator('[data-testid="contest-boards"] li')).toHaveCount(10);
  await expect(boardRow(page, 1)).toHaveAttribute('data-status', 'new');
  await expect(page.getByTestId('contest-total')).toHaveText('0');
  const scroll = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(scroll).toBe(false);
  expect(errors).toEqual([]);
});

test('plays a board through: no practice tools, each card saved, the server’s result', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await fastBots(page);
  const fake = await fakeContest(page);
  await page.goto('/#/contest');

  // The first board of the week asks first.
  await boardRow(page, 1).getByRole('button', { name: 'เล่น' }).click();
  await expect(page.getByTestId('contest-confirm')).toBeVisible();
  await page.getByRole('button', { name: 'เริ่มเลย' }).click();
  await expect(page).toHaveURL(new RegExp(`#/contest/${WEEK}/1$`));
  await expect(page.getByTestId('contract')).toContainText('3♥');

  // None of the practice tools.
  for (const name of ['คำใบ้', 'Claim', 'เมนู', 'คู่มือบทที่เกี่ยวกับตอนนี้']) {
    await expect(page.getByRole('button', { name, exact: false })).toHaveCount(0);
  }
  await page.keyboard.press('h');
  await expect(page.locator('[data-hint="true"]')).toHaveCount(0);

  await playOut(page);
  const board = fake.boards.get(1)!;
  expect(board.play.plays).toHaveLength(52);
  // Every request ends with the player's card (or the hand), 1–4 cards.
  for (const s of fake.sent) {
    expect(s.cards.length).toBeGreaterThanOrEqual(1);
    expect(s.cards.length).toBeLessThanOrEqual(4);
    expect(s.thinkMs).toHaveLength(s.cards.length);
    expect(s.thinkMs.slice(0, -1).every((t) => t === 0)).toBe(true);
  }
  expect(board.think).toHaveLength(26);

  const ns = tricksWon(board.play).NS;
  const points = score(board.play.contract, ns, true);
  const result = page.getByTestId('contest-result');
  await expect(page.getByTestId('contest-result-tricks')).toHaveText(`ได้ ${ns} trick · ต้องได้ 9`);
  await expect(page.getByTestId('contest-result-score')).toContainText(
    points > 0 ? `+${points}` : `−${-points}`,
  );
  // No analysis, replay or share.
  await expect(result.getByText('DD')).toHaveCount(0);
  await expect(result.getByRole('button', { name: /ดูย้อนหลัง|แชร์|เล่นมือนี้ใหม่/ })).toHaveCount(
    0,
  );

  await result.getByRole('button', { name: 'มือ 2 →' }).click();
  await expect(page).toHaveURL(new RegExp(`#/contest/${WEEK}/2$`));
  await expect(page.getByTestId('contract')).toContainText('3♥');
  // Exact: the closing result of board 1 has "กลับหน้าการแข่ง" for a moment.
  await page.getByRole('link', { name: 'กลับ', exact: true }).click();
  await expect(boardRow(page, 1)).toHaveAttribute('data-status', 'done');
  await expect(boardRow(page, 2)).toHaveAttribute('data-status', 'playing');
  await expect(page.getByTestId('contest-total')).toHaveText(
    points > 0 ? `+${points}` : `−${-points}`,
  );
  expect(errors).toEqual([]);
});

test('carries on where the board was left, and hides the cards away from the page', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await fastBots(page);
  const fake = await fakeContest(page);
  await page.goto(`/#/contest/${WEEK}/3`);
  const playable = page.locator('[data-playable="true"]');
  for (let i = 0; i < 3; i++) {
    await expect(playable.first()).toBeVisible();
    await playable.first().click(CORNER);
    await expect.poll(() => fake.boards.get(3)!.think.length).toBe(i + 1);
  }
  const kept = fake.boards.get(3)!.play.plays.length;

  // Opening it again (another device, a reload) carries on from the server's cards.
  await page.reload();
  await expect(playable.first()).toBeVisible();
  const shown = await page.locator('[data-card]').count();
  expect(shown).toBeLessThanOrEqual(52 - kept + 4);
  await expect(
    page.getByTestId('tricks-ns').or(page.getByTestId('tricks-ew')).first(),
  ).toBeVisible();

  // Leaving the page covers the cards until the player comes back.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByTestId('contest-cover')).toBeVisible();
  await page.getByRole('button', { name: 'เล่นต่อ' }).click();
  await expect(page.getByTestId('contest-cover')).toHaveCount(0);
  await expect(playable.first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('another tab played on: the board stops and reloads from the server', async ({ page }) => {
  await fastBots(page);
  const fake = await fakeContest(page);
  await page.goto(`/#/contest/${WEEK}/4`);
  const playable = page.locator('[data-playable="true"]');
  await expect(playable.first()).toBeVisible();
  fake.refuse = 'out_of_sync';
  await playable.first().click(CORNER);
  await expect(page.getByTestId('contest-stopped')).toHaveAttribute('data-code', 'out_of_sync');
  await page.getByRole('button', { name: 'โหลดใหม่' }).click();
  await expect(page.getByTestId('contest-stopped')).toHaveCount(0);
  await expect(playable.first()).toBeVisible();
});

test('a dropped connection stops play until "try again"', async ({ page }) => {
  await fastBots(page);
  const fake = await fakeContest(page);
  await page.goto(`/#/contest/${WEEK}/5`);
  const playable = page.locator('[data-playable="true"]');
  await expect(playable.first()).toBeVisible();
  await page.route(`${LOCAL_API}/contest/*/boards/5/plays`, (route) =>
    route.abort('connectionrefused'),
  );
  await playable.first().click(CORNER);
  await expect(page.getByTestId('status')).toContainText('บันทึกไพ่ที่ลงไม่สำเร็จ');
  await expect(playable).toHaveCount(0);
  await page.unroute(`${LOCAL_API}/contest/*/boards/5/plays`);
  await page.getByTestId('status').getByRole('button', { name: 'ลองใหม่' }).click();
  await expect.poll(() => fake.boards.get(5)!.think.length).toBe(1);
  await expect(playable.first()).toBeVisible();
});

test('without a week on now it says when the next one starts', async ({ page }) => {
  await fakeContest(page, { noWeek: true });
  await page.goto('/#/contest');
  await expect(page.getByTestId('contest-no-week')).toHaveText('สัปดาห์นี้ยังไม่มีการแข่ง');
  await expect(page.getByTestId('contest-week')).toContainText('รอบถัดไปเริ่ม');
});

test('a board without a nickname goes to the contest page; the nickname changes in settings', async ({
  page,
}) => {
  const fake = await fakeContest(page, { nickname: null });
  await page.goto(`/#/contest/${WEEK}/1`);
  await expect(page).toHaveURL(/#\/contest$/);
  await expect(page.getByTestId('nickname-form')).toBeVisible();
  expect(fake.boards.size).toBe(0);

  // Another device set it meanwhile: a fresh load of the settings page shows it.
  fake.nickname = 'สมชาย';
  await page.goto('/#/settings');
  await page.reload();
  const section = page.getByTestId('account-nickname');
  await expect(section.getByRole('textbox')).toHaveValue('สมชาย');
  await section.getByRole('textbox').fill('Somchai 2');
  await section.getByRole('button', { name: 'บันทึกชื่อเล่น' }).click();
  await expect(page.getByTestId('nickname-outcome')).toHaveAttribute('data-outcome', 'ok');
  expect(fake.nickname).toBe('Somchai 2');
});
