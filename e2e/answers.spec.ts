import type { PlayState } from '../src/engine';
import {
  applyPlay,
  cardCode,
  decodeDeal,
  legalPlays,
  newPlayState,
  score,
  tricksWon,
} from '../src/engine';
import type { Page, Route } from './fixtures';
import { LOCAL_API, corsHeaders, expect, test } from './fixtures';

// TASKS M48: the answers of a contest week that is over, against a fake bridge-api answering like
// M10 (SPEC §5.6): the boards, everybody's results, and the player's own cards.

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
const AUCTION = '1H-P-3H-P-P-P';
const LAST = '2026-12-14';
const THIS = '2026-12-21';
const DAY = 86_400_000;

/** The hand played out with the first legal card every turn (a poor line for NS). */
function playedOut(cards = 52): PlayState {
  let play = newPlayState(decodeDeal(DEAL)!, { level: 3, strain: 'H', declarer: 'S' });
  while (play.plays.length < cards) play = applyPlay(play, legalPlays(play)[0]!);
  return play;
}

const FULL = playedOut();
const NS = tricksWon(FULL).NS;
const SCORE = score(FULL.contract, NS, true);
const codes = (play: PlayState) => play.plays.map((p) => cardCode(p.card));

/** tricks[n] = players with n tricks: one with ours, two with 9. */
function spread() {
  const tricks = Array<number>(14).fill(0);
  tricks[NS] = (tricks[NS] ?? 0) + 1;
  tricks[9] = (tricks[9] ?? 0) + 2;
  return tricks;
}

async function fakeApi(page: Page, { loggedIn = true } = {}) {
  await page.route(`${LOCAL_API}/**`, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = corsHeaders(request.headers()['origin']);
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const now = Date.now();
    const last = { id: LAST, startsAt: now - 8 * DAY, endsAt: now - DAY, boards: 10 };
    if (url.pathname === '/me') {
      const user = loggedIn ? { id: 'u1', name: 'Somchai', nickname: 'สมชาย' } : null;
      return route.fulfill({ headers, json: { user } });
    }
    if (url.pathname === '/contest/current') {
      return route.fulfill({ headers, json: { serverTime: now, week: null, next: null } });
    }
    if (url.pathname === '/contest/weeks') {
      return route.fulfill({
        headers,
        json: { serverTime: now, weeks: [{ ...last, final: true }] },
      });
    }
    if (url.pathname === `/contest/${THIS}/answers`) {
      return route.fulfill({ status: 409, headers, json: { error: 'week_not_over' } });
    }
    if (url.pathname === `/contest/${LAST}/answers`) {
      const tricks = spread();
      const players = tricks.reduce((a, n) => a + n, 0);
      const made = tricks.reduce((a, n, t) => (t >= 9 ? a + n : a), 0);
      const boards = Array.from({ length: 10 }, (_, i) => {
        let mine = null;
        if (loggedIn && i === 0) {
          mine = { cards: codes(FULL), result: { tricks: NS, score: SCORE } };
        } else if (loggedIn && i === 1) {
          mine = { cards: codes(playedOut(8)), result: null };
        }
        return {
          board: i + 1,
          deal: DEAL,
          dealer: 'S',
          vul: 'ns',
          auction: AUCTION,
          contract: '3H',
          results:
            i < 2
              ? { players, made, tricks, average: Math.round((SCORE + 2 * 140) / 3) }
              : { players: 0, made: 0, tricks: Array<number>(14).fill(0), average: 0 },
          mine,
        };
      });
      return route.fulfill({ headers, json: { serverTime: now, week: last, boards } });
    }
    return route.fulfill({ status: 404, headers, json: { error: 'not_found' } });
  });
}

const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
const card = (page: Page, n: number) =>
  page.locator(`[data-testid="answer-board"][data-board="${n}"]`);
const hasHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test('lists the boards of the last week with your results and everybody’s', async ({ page }) => {
  const errors = collectErrors(page);
  await fakeApi(page);
  await page.goto('/#/contest');
  await page.getByTestId('contest-answers').click();
  await expect(page).toHaveURL(new RegExp(`#/contest/answers/${LAST}$`));

  await expect(page.getByTestId('answer-board')).toHaveCount(10);
  await expect(card(page, 1)).toContainText('3♥ โดย South');
  await expect(card(page, 1).getByTestId('answer-yours')).toHaveText(
    `ของคุณ: ${NS} trick · ${signed(SCORE)}`,
  );
  await expect(card(page, 1).getByTestId('answer-everyone')).toContainText('ทำได้ 2/3 คน');
  await expect(card(page, 1).getByRole('listitem')).toHaveText([
    `${NS} trick: 1 คน`,
    '9 trick: 2 คน',
  ]);
  await expect(card(page, 2).getByTestId('answer-yours')).toHaveText(
    'ของคุณ: เล่นไม่จบ (2/13 trick)',
  );
  await expect(card(page, 3).getByTestId('answer-yours')).toHaveText('ของคุณ: ไม่ได้เล่น');
  await expect(card(page, 3)).toContainText('ไม่มีใครเล่นมือนี้จบ');
  // Only a finished board has your play to review; every board can be practised.
  await expect(page.getByTestId('answer-review')).toHaveCount(1);
  await expect(page.getByTestId('answer-practice')).toHaveCount(10);
  expect(await hasHorizontalScroll(page)).toBe(false);
  expect(errors).toEqual([]);
});

test('reviews your play: the summary, the analysis, the replay, playing again', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await fakeApi(page);
  await page.goto(`/#/contest/answers/${LAST}`);
  await card(page, 1).getByTestId('answer-review').click();
  await expect(page).toHaveURL(new RegExp(`#/contest/answers/${LAST}/1$`));

  await expect(page.getByTestId('result')).toBeVisible();
  // The usual summary writes a plain minus sign.
  await expect(page.getByTestId('score')).toContainText(SCORE > 0 ? `+${SCORE}` : String(SCORE));
  // The double-dummy review of the player's cards (the first legal card loses tricks).
  const review = page.getByTestId('review');
  await expect(review).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  // The fake's defenders do not play double-dummy, so the losses add up to more than 9 − NS.
  expect(Number(await review.getAttribute('data-lost'))).toBeGreaterThan(0);
  await expect(page.getByTestId('loss').first()).toBeVisible();
  expect(await hasHorizontalScroll(page)).toBe(false);

  await page.getByRole('button', { name: '▶ ดูย้อนหลัง' }).click();
  await expect(page.getByTestId('replay')).toBeVisible();
  await page.getByTestId('replay').getByRole('button').first().click();
  await expect(page.getByTestId('result')).toBeVisible();

  // The main button goes back to the answers (no new deal here).
  await expect(page.getByTestId('result-exit')).toHaveText('กลับหน้าเฉลย');
  await expect(page.getByTestId('result-exit')).toHaveAttribute(
    'href',
    `#/contest/answers/${LAST}`,
  );
  await expect(page.getByRole('button', { name: 'แจกไพ่ใหม่' })).toHaveCount(0);

  // Playing it again starts from the opening lead, as practice.
  await page.getByRole('button', { name: 'เล่นมือนี้ใหม่' }).click();
  await expect(page.getByTestId('result')).toHaveCount(0);
  await expect(page.locator('[data-playable="true"]').first()).toBeVisible({ timeout: 30_000 });

  // The back arrow goes to the answers.
  await page.locator(`a[href="#/contest/answers/${LAST}"]`).first().click();
  await expect(page.getByTestId('answer-board')).toHaveCount(10);
  expect(errors).toEqual([]);
});

test('practises a board through its ordinary link', async ({ page }) => {
  await fakeApi(page);
  await page.goto(`/#/contest/answers/${LAST}`);
  await card(page, 3).getByTestId('answer-practice').click();
  await expect(page).toHaveURL(
    new RegExp(`#/play/${DEAL}/3H\\?v=ns&d=S&a=${AUCTION.replaceAll('-', '\\-')}$`),
  );
  await expect(page.locator('[data-playable="true"]').first()).toBeVisible({ timeout: 30_000 });
});

test('says so when the week is still on, or the board was not yours', async ({ page }) => {
  await fakeApi(page);
  await page.goto(`/#/contest/answers/${THIS}`);
  await expect(page.getByTestId('answers-failure')).toHaveAttribute('data-code', 'week_not_over');
  await expect(page.getByTestId('answers-failure')).toHaveText(
    'สัปดาห์นี้ยังแข่งอยู่ — เฉลยเปิดเมื่อจบสัปดาห์',
  );
  await page.goto(`/#/contest/answers/${LAST}/2`);
  await expect(page.getByTestId('answers-not-yours')).toBeVisible();
});

test('shows the answers without logging in', async ({ page }) => {
  await fakeApi(page, { loggedIn: false });
  await page.goto(`/#/contest/answers/${LAST}`);
  await expect(page.getByTestId('answer-board')).toHaveCount(10);
  await expect(page.getByTestId('answer-review')).toHaveCount(0);
  await expect(card(page, 1).getByTestId('answer-yours')).toHaveText('ของคุณ: ไม่ได้เล่น');
});

test('the summary’s main button goes back to the answers', async ({ page }) => {
  await fakeApi(page);
  await page.goto(`/#/contest/answers/${LAST}/1`);
  await page.getByTestId('result-exit').click();
  await expect(page).toHaveURL(new RegExp(`#/contest/answers/${LAST}$`));
  await expect(page.getByTestId('answer-board')).toHaveCount(10);
});
