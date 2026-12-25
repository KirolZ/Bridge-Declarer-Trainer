import type { Page } from './fixtures';
import { expect, test } from './fixtures';

// SPEC §10 — the two end-to-end journeys, on desktop and phone, with no console error (the CSP of
// docker/security-headers.conf is sent by `vite preview` as well as nginx, so a violation fails here).
// Run against the Docker image with E2E_BASE_URL=http://localhost:8081.

// Seeded deal 5: South makes 3♥ exactly (9 tricks) with best play.
const HAND = '/#/play/GNA8WobYT233o4lpzA/3H';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Overlapped cards show only their corner index, so click there (as a person would). */
const CORNER = { position: { x: 6, y: 6 } };

const noSideScroll = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(0);

test('a new player: "never played" → quick guide → reads chapter 1 → passes the chapter 2 exercises', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.getByRole('button', { name: /ยังไม่เคย/ }).click();

  // The quick guide first (M25); the full guide is a link away.
  await expect(page).toHaveURL(/#\/learn\/quick$/);
  await expect(page.getByRole('heading', { name: 'คู่มือฉบับย่อ' })).toBeVisible();
  await noSideScroll(page);
  await page.getByTestId('quick-done').getByRole('link', { name: 'อ่านคู่มือเต็ม' }).click();
  await expect(page).toHaveURL(/#\/learn$/);
  await page.locator('[data-chapter="1"]').click();

  // Chapter 1, read to the end.
  await expect(page).toHaveURL(/#\/learn\/1$/);
  await expect(page.getByRole('heading', { name: 'Bridge คืออะไร' })).toBeVisible();
  await page.getByTestId('lesson-end').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('lesson-end')).toHaveAttribute('data-read', 'true');
  await noSideScroll(page);

  // On to chapter 2 and its exercises, one after the other.
  await page.getByRole('link', { name: /บทถัดไป/ }).click();
  await expect(page).toHaveURL(/#\/learn\/2$/);
  await page.locator('[data-exercise="ch2-follow-suit"]').click();

  const feedback = page.getByTestId('feedback');
  const check = page.getByRole('button', { name: 'ตรวจคำตอบ' });
  await page.locator('[data-card="HA"]').click();
  await page.locator('[data-card="H8"]').click();
  await check.click();
  await expect(feedback).toHaveAttribute('data-tone', 'ok');
  await noSideScroll(page);

  await page.getByRole('link', { name: 'ข้อต่อไป →' }).click();
  await expect(page).toHaveURL(/ch2-void-discard$/);
  for (const code of ['SA', 'HQ', 'CJ']) await page.locator(`[data-card="${code}"]`).click();
  await check.click();
  await expect(feedback).toHaveAttribute('data-tone', 'ok');

  await page.getByRole('link', { name: 'ข้อต่อไป →' }).click();
  await expect(page).toHaveURL(/ch2-who-wins$/);
  await page.getByRole('button', { name: 'North' }).click();
  await expect(feedback).toHaveAttribute('data-tone', 'ok');

  await page.goto('/#/learn/2');
  for (const id of ['ch2-follow-suit', 'ch2-void-discard', 'ch2-who-wins']) {
    await expect(page.locator(`[data-exercise="${id}"]`)).toHaveAttribute('data-passed', 'true');
  }
  expect(errors).toEqual([]);
});

test('a hand from a link, following the hint every turn: contract made, 0 tricks lost', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await page.goto(HAND);
  const result = page.getByTestId('result');
  const playable = page.locator('[data-playable="true"]');

  let turns = 0;
  for (;;) {
    await expect(playable.first().or(result)).toBeVisible({ timeout: 15_000 });
    if (await result.isVisible()) break;
    await page.getByRole('button', { name: /^คำใบ้/ }).click();
    const hinted = page.locator('[data-hint="true"]');
    await expect(hinted.first()).toBeVisible();
    // Best play keeps the 9 tricks the contract needs.
    await expect(page.getByTestId('status')).toContainText('ยังทำได้ 9 trick');
    turns++;
    await expect(page.getByTestId('hints-used')).toHaveText(String(turns));
    await hinted.first().click(CORNER);
  }

  expect(turns).toBe(26);
  await expect(result).toHaveAttribute('data-made', 'true');
  await expect(page.getByTestId('result-tricks')).toContainText('ได้ 9 trick (DD ทำได้ 9)');
  await expect(page.getByTestId('review')).toContainText('เสีย 0 trick');
  await expect(page.getByTestId('result-notes')).toContainText('ใช้คำใบ้ 26 ครั้ง');
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test('the server sends the security headers', async ({ request }) => {
  const res = await request.get('/');
  const csp = res.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("worker-src 'self'");
  expect(csp).toContain("'wasm-unsafe-eval'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
});

test('the DDS license ships with the app and the home page credits it', async ({
  page,
  request,
}) => {
  const license = await request.get('/LICENSE-DDS.txt');
  expect(license.ok()).toBe(true);
  expect(await license.text()).toContain('Apache License');
  await page.goto('/');
  await expect(page.getByTestId('credits')).toContainText('DDS');
  await expect(
    page.getByTestId('credits').getByRole('link', { name: 'Apache-2.0' }),
  ).toHaveAttribute('href', 'LICENSE-DDS.txt');
  await expect(page.getByTestId('author')).toHaveText('Created by 1Cu');
});

test('the BJJ icon at the top left of the home page opens BJJ in a new tab (M50)', async ({
  page,
}) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: /^Bridge-Jing-Jing/ });
  await expect(link).toHaveAttribute('href', 'https://bjj.1cu.dev/');
  await expect(link).toHaveAttribute('target', '_blank');
  // The icon really loaded.
  await expect
    .poll(() => link.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0);
  const icon = (await link.boundingBox())!;
  const flags = (await page.getByTestId('language-switch').boundingBox())!;
  expect(icon.x).toBeLessThan(20);
  expect(icon.y).toBeLessThan(20);
  expect(icon.x + icon.width).toBeLessThan(flags.x);
  // Clear of the notice (M26), which only test hosts show: beside it or above it.
  if (/^(localhost|127\.0\.0\.1)$/.test(new URL(page.url()).hostname)) {
    const notice = (await page.getByTestId('test-site-notice').boundingBox())!;
    expect(icon.x + icon.width <= notice.x || icon.y + icon.height <= notice.y).toBe(true);
  }
});

// TASKS M23: bug reports and feedback from the floating button on the home page, in both languages.
test('the feedback button opens a box to copy the address or start an email', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  const feedback = page.getByTestId('contact');
  const box = page.getByTestId('contact-box');
  const toggle = feedback.getByRole('button', { name: 'ติดต่อ' });

  const mail = async (name: string) => {
    const href = (await box.getByRole('link', { name }).getAttribute('href')) ?? '';
    expect(href.startsWith('mailto:shinhiichi0@gmail.com?')).toBe(true);
    const params = new URLSearchParams(href.slice(href.indexOf('?') + 1));
    return { subject: params.get('subject') ?? '', body: params.get('body') ?? '' };
  };

  // Closed at first; the button opens it and becomes "close".
  await expect(box).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(box.getByRole('heading', { name: 'แจ้งปัญหา / ข้อเสนอแนะ' })).toBeVisible();
  await expect(box.getByTestId('contact-email')).toHaveValue('shinhiichi0@gmail.com');
  const th = await mail('ส่งอีเมล');
  expect(th.subject).toContain('แจ้งปัญหา');
  expect(th.body).toContain('language: th');
  expect(th.body).toContain('page: ');
  expect(th.body).toContain('browser: ');

  await box.getByRole('button', { name: 'คัดลอก' }).click();
  await expect(box.getByRole('button', { name: /คัดลอกแล้ว/ })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('shinhiichi0@gmail.com');

  await feedback.getByRole('button', { name: 'ปิด' }).click();
  await expect(box).toBeHidden();

  // Esc closes it and gives the focus back to the button; so does a tap outside.
  await toggle.click();
  await expect(box).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await expect(toggle).toBeFocused();
  await toggle.click();
  await expect(box).toBeVisible();
  await page.getByRole('heading', { level: 1 }).click();
  await expect(box).toBeHidden();

  await page.getByTestId('language-switch').getByRole('button', { name: 'English' }).click();
  await feedback.getByRole('button', { name: 'Contact' }).click();
  await expect(box.getByRole('heading', { name: 'Report a bug / feedback' })).toBeVisible();
  const en = await mail('Send email');
  expect(en.subject).toContain('bug report');
  expect(en.body).toContain('language: en');
});

// TASKS M40: the real address (E2E_BASE_URL=https://bridge-trainer.1cu.dev) is not a test host.
const onTestHost = (url: string) =>
  /^(localhost|127\.0\.0\.1|(.+\.)?pages\.dev)$/.test(new URL(url).hostname);

test('the real address shows no test-site notice', async ({ page }) => {
  await page.goto('/');
  test.skip(onTestHost(page.url()), 'only against a real domain (E2E_BASE_URL)');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('test-site-notice')).toHaveCount(0);
});

// TASKS M26: the e2e server runs on localhost, a test host, so the home page shows the notice.
test('the test-site notice shows on the home page until it is closed', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  test.skip(!onTestHost(page.url()), 'the real address has no notice (test above)');
  const notice = page.getByTestId('test-site-notice');
  // The text alone (the close button's ✕ is part of the bar's text).
  const text = notice.getByTestId('test-site-notice-text');
  await expect(text).toHaveText('นี่เป็นเว็บทดสอบ ที่อยู่เว็บอาจเปลี่ยนในอนาคต');

  // On a small phone the first-visit page is taller than the screen and starts at the top padding:
  // the notice must still sit below the language switch, with no sideways scroll.
  await page.setViewportSize({ width: 360, height: 640 });
  const box = await notice.boundingBox();
  const flags = await page.getByTestId('language-switch').boundingBox();
  expect(box && flags && box.y >= flags.y + flags.height).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );

  await page.getByTestId('language-switch').getByRole('button', { name: 'English' }).click();
  await expect(text).toHaveText('This is a test site. Its address may change in the future.');

  await notice.getByRole('button', { name: 'Dismiss notice' }).click();
  await expect(notice).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(notice).toBeHidden();
  expect(errors).toEqual([]);
});
