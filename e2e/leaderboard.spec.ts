import type { Page, Route } from './fixtures';
import { LOCAL_API, corsHeaders, expect, test } from './fixtures';

// TASKS M47: the contest leaderboard against a fake bridge-api answering like M9 (SPEC §5.5);
// M49: the player profiles it links to (bridge-api M11, SPEC §5.8).

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

const DAY = 86_400_000;
const THIS = '2026-12-21';
const LAST = '2026-12-14';
const SCORES = [420, -50, 1440, 110, 600, -100, 620, 140, 400, 980];

type Line = {
  rank: number;
  nickname: string;
  total: number;
  thinkMs: number;
  scores?: number[];
  you?: boolean;
};
type Me = {
  nickname: string;
  rank: number | null;
  disqualified?: boolean;
  finished: number;
  total: number;
  thinkMs: number;
};

type Profile = {
  trophies: { week: string; place: number; total: number }[];
  weeks: { week: string; rank: number; players: number; total: number }[];
};

type Fake = {
  /** null: nobody logged in. */
  me: Me | null;
  weeks: string[];
  /** Ranked lines of each week. */
  lines: Record<string, Line[]>;
  /** By nickname; a missing one is 404. */
  profiles: Record<string, Profile>;
  /** Profiles answer 503. */
  profilesDown?: boolean;
};

const ALPHA: Profile = {
  trophies: [
    { week: '2026-12-14', place: 1, total: 4560 },
    { week: '2026-12-07', place: 3, total: 900 },
  ],
  weeks: [
    { week: '2026-12-14', rank: 1, players: 12, total: 4560 },
    { week: '2026-12-07', rank: 3, players: 9, total: 900 },
    { week: '2026-11-30', rank: 7, players: 8, total: -40 },
  ],
};

const LIVE_LINES: Line[] = [
  { rank: 1, nickname: 'Bravo', total: 3360, thinkMs: 600_000 },
  { rank: 2, nickname: 'ชื่อเล่นยาวมากถึงยี่สิบตัว', total: 1500, thinkMs: 90_000 },
  { rank: 3, nickname: 'Alpha', total: 1000, thinkMs: 20_000 },
  { rank: 4, nickname: 'Delta', total: -450, thinkMs: 3_725_000 },
];

async function fakeApi(page: Page, init: Partial<Fake> = {}): Promise<Fake> {
  const fake: Fake = {
    me: null,
    weeks: [THIS, LAST],
    lines: {
      [THIS]: LIVE_LINES,
      [LAST]: [{ rank: 1, nickname: 'Alpha', total: 4560, thinkMs: 10_000, scores: SCORES }],
    },
    profiles: { Alpha: ALPHA, Bravo: { trophies: [], weeks: [] } },
    ...init,
  };
  await page.route(`${LOCAL_API}/**`, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = corsHeaders(request.headers()['origin']);
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const now = Date.now();
    const weekOf = (id: string) => {
      const live = id === THIS;
      return {
        id,
        startsAt: live ? now - DAY : now - 8 * DAY,
        endsAt: live ? now + 6 * DAY : now - DAY,
        boards: 10,
      };
    };
    if (url.pathname === '/me') {
      const user = fake.me
        ? { id: 'u1', name: 'Somchai Bridge', nickname: fake.me.nickname }
        : null;
      return route.fulfill({ headers, json: { user } });
    }
    if (url.pathname === '/contest/current') {
      return route.fulfill({ headers, json: { serverTime: now, week: null, next: null } });
    }
    if (url.pathname === '/contest/weeks') {
      return route.fulfill({
        headers,
        json: {
          serverTime: now,
          weeks: fake.weeks.map((id) => ({ ...weekOf(id), final: id !== THIS })),
        },
      });
    }
    const m = /^\/contest\/([\d-]+)\/leaderboard$/.exec(url.pathname);
    if (m && fake.weeks.includes(m[1]!)) {
      const id = m[1]!;
      const lines = (fake.lines[id] ?? []).map((l) =>
        fake.me && l.nickname === fake.me.nickname ? { ...l, you: true } : l,
      );
      return route.fulfill({
        headers,
        json: {
          serverTime: now,
          week: weekOf(id),
          final: id !== THIS,
          players: lines.length,
          playing: 2,
          ranking: lines,
          me: fake.me,
        },
      });
    }
    const p = /^\/players\/([^/]+)$/.exec(url.pathname);
    if (p) {
      if (fake.profilesDown) return route.fulfill({ status: 503, headers, body: '' });
      const nickname = decodeURIComponent(p[1]!);
      const profile = fake.profiles[nickname];
      if (profile) {
        // Weeks long over: their Monday a few weeks back, as the real API would give them.
        const past = (id: string) => {
          const startsAt = Date.parse(`${id}T00:00:00+07:00`);
          return { id, startsAt, endsAt: startsAt + 7 * DAY, boards: 10 };
        };
        return route.fulfill({
          headers,
          json: {
            nickname,
            trophies: profile.trophies.map((x) => ({ ...x, week: past(x.week), thinkMs: 60_000 })),
            weeks: profile.weeks.map((x) => ({ ...x, week: past(x.week), thinkMs: 60_000 })),
          },
        });
      }
    }
    return route.fulfill({ status: 404, headers, json: { error: 'not_found' } });
  });
  return fake;
}

const rows = (page: Page) => page.locator('[data-testid="leaderboard"] tbody tr[data-rank]');
const hasHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test('shows this week live to anyone, from the contest page', async ({ page }) => {
  const errors = collectErrors(page);
  await fakeApi(page, { weeks: [THIS, LAST] });
  await page.goto('/#/contest');
  await page.getByTestId('contest-leaderboard').click();
  await expect(page).toHaveURL(/#\/contest\/leaderboard$/);

  await expect(page.getByTestId('leaderboard-status')).toHaveAttribute('data-final', 'false');
  await expect(page.getByTestId('leaderboard-counts')).toHaveText(
    'ติดอันดับ 4 คน · กำลังเล่น 2 คน',
  );
  await expect(page.getByTestId('leaderboard-answers')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(4);
  await expect(rows(page).first()).toContainText('Bravo');
  await expect(rows(page).first()).toContainText('+3360');
  await expect(rows(page).first()).toContainText('10:00');
  await expect(rows(page).nth(3)).toContainText('−450');
  await expect(rows(page).nth(3)).toContainText('1:02:05');
  // Not logged in: how to take part. No board scores during the week.
  await expect(page.getByTestId('leaderboard-yours')).toContainText('เข้าสู่ระบบที่หน้าการแข่ง');
  await rows(page).first().locator('td').first().click();
  await expect(page.getByTestId('board-scores')).toHaveCount(0);
  expect(await hasHorizontalScroll(page)).toBe(false);
  expect(errors).toEqual([]);
});

test('marks the player’s own line and rank, or their progress', async ({ page }) => {
  const fake = await fakeApi(page, {
    me: { nickname: 'Alpha', rank: 3, finished: 10, total: 1000, thinkMs: 20_000 },
  });
  await page.goto('/#/contest/leaderboard');
  await expect(page.getByTestId('leaderboard-yours')).toContainText('อันดับ 3');
  await expect(rows(page).nth(2)).toHaveAttribute('data-you', 'true');
  await expect(rows(page).nth(2)).toContainText('คุณ');

  fake.me = { nickname: 'Echo', rank: null, finished: 4, total: 900, thinkMs: 1000 };
  await page.getByRole('button', { name: 'โหลดใหม่' }).click();
  await expect(page.getByTestId('leaderboard-yours')).toContainText(
    'จบแล้ว 4/10 มือ — จบครบ 10 มือถึงติดอันดับ',
  );
  await expect(page.locator('tr[data-you]')).toHaveCount(0);
});

test('a past week is final, and a line opens its board scores', async ({ page }) => {
  await fakeApi(page);
  await page.goto('/#/contest/leaderboard');
  await expect(page.getByTestId('leaderboard-status')).toHaveAttribute('data-final', 'false');
  await page.getByTestId('leaderboard-week').selectOption(LAST);
  await expect(page).toHaveURL(new RegExp(`#/contest/leaderboard/${LAST}$`));
  await expect(page.getByTestId('leaderboard-status')).toHaveText('ผลสุดท้าย');
  // A week that is over has its answers (M48); one on now does not.
  await expect(page.getByTestId('leaderboard-answers')).toHaveAttribute(
    'href',
    `#/contest/answers/${LAST}`,
  );

  const name = page.getByRole('button', { name: 'Alpha' });
  await expect(name).toHaveAttribute('aria-expanded', 'false');
  await name.click();
  const scores = page.getByTestId('board-scores');
  await expect(scores).toBeVisible();
  await expect(scores.locator('dd')).toHaveText(SCORES.map((s) => (s < 0 ? `−${-s}` : `+${s}`)));
  // Tap again (anywhere on the line) to close.
  await rows(page).first().click();
  await expect(scores).toHaveCount(0);
  expect(await hasHorizontalScroll(page)).toBe(false);
});

test('says so when nobody is ranked yet, or there is no week at all', async ({ page }) => {
  const fake = await fakeApi(page, { lines: {} });
  await page.goto(`/#/contest/leaderboard/${THIS}`);
  await expect(page.getByTestId('leaderboard-empty')).toHaveText('ยังไม่มีใครเล่นจบครบ 10 มือ');
  fake.weeks = [];
  await page.reload();
  await expect(page.getByTestId('leaderboard-none')).toHaveText('ยังไม่มีตารางอันดับ');
});

test('a name on the leaderboard opens its profile: trophy case and weekly places', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await fakeApi(page);
  await page.goto('/#/contest/leaderboard');
  await rows(page).nth(2).getByTestId('leaderboard-profile').click();
  await expect(page).toHaveURL(/#\/contest\/player\/Alpha$/);

  await expect(page.getByTestId('profile-nickname')).toHaveText('Alpha');
  await expect(page.getByTestId('trophy-count-1')).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('trophy-count-2')).toHaveAttribute('data-count', '0');
  await expect(page.getByTestId('trophy-count-3')).toHaveAttribute('data-count', '1');
  const trophies = page.getByTestId('profile-trophy');
  await expect(trophies).toHaveCount(2);
  await expect(trophies.first()).toHaveAttribute('data-place', '1');
  await expect(trophies.first()).toContainText('+4560');
  await expect(trophies.first().getByRole('link')).toHaveAttribute(
    'href',
    '#/contest/leaderboard/2026-12-14',
  );
  const weeks = page.getByTestId('profile-week');
  await expect(weeks).toHaveCount(3);
  await expect(weeks.nth(0)).toContainText('1/12');
  await expect(weeks.nth(2)).toContainText('7/8');
  await expect(weeks.nth(2)).toContainText('−40');
  await expect(weeks.nth(2)).toContainText('1:00');
  expect(await hasHorizontalScroll(page)).toBe(false);

  // Back goes to the leaderboard it came from.
  await page.getByRole('button', { name: 'กลับ' }).click();
  await expect(page).toHaveURL(/#\/contest\/leaderboard$/);
  expect(errors).toEqual([]);
});

test('a final line links its profile too; a player with nothing yet says so', async ({ page }) => {
  await fakeApi(page, {
    lines: {
      [THIS]: LIVE_LINES,
      [LAST]: [{ rank: 1, nickname: 'Bravo', total: 10, thinkMs: 1, scores: SCORES }],
    },
  });
  await page.goto(`/#/contest/leaderboard/${LAST}`);
  await page.getByRole('button', { name: 'Bravo' }).click();
  await page.getByRole('link', { name: 'ดูโปรไฟล์ของ Bravo' }).click();
  await expect(page.getByTestId('profile-nickname')).toHaveText('Bravo');
  await expect(page.getByTestId('profile-no-trophies')).toBeVisible();
  await expect(page.getByTestId('profile-no-weeks')).toBeVisible();
  await expect(page.getByTestId('trophy-count-1')).toHaveAttribute('data-count', '0');
});

test('the player’s own profile from the leaderboard, and a week they were taken out of', async ({
  page,
}) => {
  const fake = await fakeApi(page, {
    me: { nickname: 'Alpha', rank: 3, finished: 10, total: 1000, thinkMs: 20_000 },
  });
  await page.goto('/#/contest/leaderboard');
  await page.getByTestId('leaderboard-my-profile').click();
  await expect(page.getByTestId('profile-page')).toContainText('คุณ');

  fake.me = {
    nickname: 'Alpha',
    rank: null,
    disqualified: true,
    finished: 10,
    total: 1,
    thinkMs: 1,
  };
  fake.lines = { [THIS]: LIVE_LINES.filter((l) => l.nickname !== 'Alpha') };
  await page.goto('/#/contest/leaderboard');
  await expect(page.getByTestId('leaderboard-disqualified')).toContainText('ถูกตัดสิทธิ์');
  await expect(page.getByTestId('leaderboard-yours')).not.toContainText('อันดับ 3');
});

test('a nickname nobody has, and a profile that cannot load', async ({ page }) => {
  const fake = await fakeApi(page);
  await page.goto(`/#/contest/player/${encodeURIComponent('ไม่มีใคร')}`);
  await expect(page.getByTestId('profile-missing')).toContainText('ไม่พบผู้เล่นชื่อนี้');

  fake.profilesDown = true;
  await page.goto('/#/contest/player/Alpha');
  await expect(page.getByTestId('profile-failed')).toBeVisible();
  fake.profilesDown = false;
  await page.getByRole('button', { name: 'ลองใหม่' }).click();
  await expect(page.getByTestId('profile-nickname')).toHaveText('Alpha');
});
