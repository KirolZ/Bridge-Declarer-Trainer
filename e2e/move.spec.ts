import type { Page } from './fixtures';
import { expect, test } from './fixtures';

// TASKS M40: bridge-trainer.pages.dev sends players on to bridge-trainer.1cu.dev with their saved data
// in `#/import?d=…&next=…`, and the new address takes it in. The last spec plays both hosts with this
// build (requests to them are answered from the test server), so the browser really moves between
// two origins, each with its own storage.

// The specs seed storage themselves.
test.use({ cardPlay: null });

const KEYS = {
  settings: 'bridge-trainer.settings.v1',
  stats: 'bridge-trainer.stats.v1',
  learn: 'bridge-trainer.learn.v1',
};
const SETTINGS = { botSpeed: 'fast', cardPlay: 'tap' };
const STATS = { byStrain: { H: { hands: 3, made: 2, lost: 4, hints: 1 } } };
const LEARN = { read: [1, 2], passed: [], welcomed: true, tips: [] };

function importUrl(data: Record<string, unknown>, next: string) {
  const params = new URLSearchParams({ d: JSON.stringify(data), next });
  return `/#/import?${params.toString()}`;
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

const cell = (page: Page, row: string, col: string) =>
  page.locator(`[data-row="${row}"] [data-col="${col}"]`);

const saved = (page: Page, key: string) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown, key);

test('the new address takes in the moved data and opens the page that was asked for', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto(
    importUrl({ [KEYS.settings]: SETTINGS, [KEYS.stats]: STATS, [KEYS.learn]: LEARN }, '/stats'),
  );

  await expect(cell(page, 'H', 'hands')).toHaveText('3');
  await expect(cell(page, 'all', 'hands')).toHaveText('3');
  // The data left the address bar.
  expect(new URL(page.url()).hash).toBe('#/stats');
  expect(await saved(page, KEYS.learn)).toEqual(LEARN);

  // The settings came too.
  await page.getByRole('button', { name: 'กลับ' }).click();
  await page.getByRole('link', { name: 'ตั้งค่า' }).click();
  await expect(
    page.getByRole('group', { name: 'ความเร็วบอท' }).getByRole('radio', { name: 'เร็ว' }),
  ).toBeChecked();
  expect(errors).toEqual([]);
});

test('what this browser already has is kept; only the missing parts come in', async ({ page }) => {
  const mine = { byStrain: { NT: { hands: 1, made: 1, lost: 0, hints: 0 } } };
  await page.addInitScript(
    ([key, value]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    },
    [KEYS.stats, JSON.stringify(mine)] as const,
  );
  await page.goto(importUrl({ [KEYS.stats]: STATS, [KEYS.learn]: LEARN }, '/stats'));

  await expect(cell(page, 'NT', 'hands')).toHaveText('1');
  await expect(cell(page, 'H', 'hands')).toHaveText('0');
  expect(await saved(page, KEYS.stats)).toEqual(mine);
  expect(await saved(page, KEYS.learn)).toEqual(LEARN);
});

test('a broken import link still opens the app', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/#/import?d=%7Bbroken&next=https%3A%2F%2Fevil.example%2F');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/');
  expect(await saved(page, KEYS.stats)).toBeNull();
  expect(errors).toEqual([]);
});

test('a player on the old address arrives at the new one with their data and their hand', async ({
  page,
  baseURL,
}) => {
  test.skip(!baseURL?.includes('localhost'), 'needs the local test server');
  const errors = collectErrors(page);
  // Both hosts serve this build; nothing leaves the machine.
  for (const host of ['https://bridge-trainer.pages.dev', 'https://bridge-trainer.1cu.dev']) {
    await page.route(`${host}/**`, async (route) => {
      const { pathname, search } = new URL(route.request().url());
      await route.fulfill({
        response: await route.fetch({ url: `${baseURL}${pathname}${search}` }),
      });
    });
  }
  // A player of the old address: stats there, nothing yet at the new one.
  await page.addInitScript(
    ([key, value]) => {
      if (location.hostname === 'bridge-trainer.pages.dev') localStorage.setItem(key, value);
    },
    [KEYS.stats, JSON.stringify(STATS)] as const,
  );

  await page.goto('https://bridge-trainer.pages.dev/#/stats');
  await page.waitForURL('https://bridge-trainer.1cu.dev/#/stats');
  await expect(cell(page, 'H', 'hands')).toHaveText('3');
  expect(await saved(page, KEYS.stats)).toEqual(STATS);
  // The real address: no test-site notice.
  await page.getByRole('button', { name: 'กลับ' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('test-site-notice')).toHaveCount(0);

  // An old hand link lands on the same hand.
  await page.goto('https://bridge-trainer.pages.dev/#/play/GNA8WobYT233o4lpzA/3H');
  await page.waitForURL('https://bridge-trainer.1cu.dev/#/play/GNA8WobYT233o4lpzA/3H');
  await expect(page.getByTestId('contract')).toContainText('3♥');
  expect(errors).toEqual([]);
});
