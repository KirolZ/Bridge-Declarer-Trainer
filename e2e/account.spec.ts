import type { Page, Route } from './fixtures';
import { LOCAL_API, corsHeaders, expect, test } from './fixtures';

// TASKS M42: the optional Google login in the account part of the settings page, against a fake
// bridge-api at the local address (`vite preview` is one of the API's allowed sites). The fake
// keeps "logged in" in the test instead of a cookie; the real cookie flow is bridge-api's tests.

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

type FakeApi = { loggedIn: boolean; calls: string[]; down: boolean };

/** A bridge-api with one player, "Somchai Bridge". */
async function fakeApi(page: Page, loggedIn = false): Promise<FakeApi> {
  const api: FakeApi = { loggedIn, calls: [], down: false };
  await page.route(`${LOCAL_API}/**`, async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = corsHeaders(request.headers()['origin']);
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    api.calls.push(`${request.method()} ${url.pathname}`);
    if (api.down) return route.abort('connectionrefused');
    switch (`${request.method()} ${url.pathname}`) {
      case 'GET /auth/google': {
        // Google says yes at once: back to where the site asked, logged in.
        api.loggedIn = true;
        const back = url.searchParams.get('return') ?? '';
        return route.fulfill({ status: 302, headers: { Location: back } });
      }
      case 'GET /me':
        return api.loggedIn
          ? route.fulfill({
              headers,
              json: { user: { id: 'u1', name: 'Somchai Bridge', picture: null } },
            })
          : route.fulfill({ headers, json: { user: null } });
      case 'POST /auth/logout':
      case 'DELETE /me':
        api.loggedIn = false;
        return route.fulfill({ status: 204, headers });
      default:
        return route.fulfill({ status: 404, headers, json: { error: 'not_found' } });
    }
  });
  return api;
}

const account = (page: Page) => page.getByTestId('account');

test('logs in with Google from the settings page, shows the name, and logs out', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const api = await fakeApi(page);
  await page.goto('/#/settings');

  await expect(account(page)).toHaveAttribute('data-status', 'guest');
  await expect(account(page)).toContainText('ไม่ต้องเข้าสู่ระบบก็เล่นได้ทุกอย่าง');
  await account(page).getByRole('button', { name: 'เข้าสู่ระบบด้วย Google' }).click();

  // Back on the settings page, logged in.
  await page.waitForURL('**/#/settings');
  await expect(page.getByTestId('account-name')).toHaveText('Somchai Bridge');
  await expect(account(page)).toHaveAttribute('data-status', 'user');
  const login = api.calls.find((c) => c.startsWith('GET /auth/google'));
  expect(login).toBeDefined();

  await account(page).getByRole('button', { name: 'ออกจากระบบ' }).click();
  await expect(page.getByTestId('account-notice')).toHaveText('ออกจากระบบแล้ว');
  await expect(account(page)).toHaveAttribute('data-status', 'guest');
  expect(api.calls).toContain('POST /auth/logout');
  expect(errors).toEqual([]);
});

test('the login goes back to the settings page of this site', async ({ page }) => {
  await fakeApi(page);
  await page.goto('/#/settings');
  const asked = page.waitForRequest(`${LOCAL_API}/auth/google?*`);
  await account(page).getByRole('button', { name: 'เข้าสู่ระบบด้วย Google' }).click();
  const url = new URL((await asked).url());
  expect(url.searchParams.get('return')).toBe('http://localhost:4173/#/settings');
});

test('deletes the account only on the second press', async ({ page }) => {
  const errors = collectErrors(page);
  const api = await fakeApi(page, true);
  await page.goto('/#/settings');
  await expect(page.getByTestId('account-name')).toHaveText('Somchai Bridge');

  await account(page).getByRole('button', { name: 'ลบบัญชี' }).click();
  expect(api.calls).not.toContain('DELETE /me');
  await account(page).getByRole('button', { name: 'กดอีกครั้งเพื่อลบบัญชีถาวร' }).click();

  await expect(page.getByTestId('account-notice')).toHaveText('ลบบัญชีแล้ว');
  await expect(account(page)).toHaveAttribute('data-status', 'guest');
  expect(api.calls).toContain('DELETE /me');
  expect(errors).toEqual([]);
});

test('tells a failed login and takes it out of the address', async ({ page }) => {
  await fakeApi(page);
  await page.goto('/?login_error=denied#/settings');
  await expect(page.getByTestId('account-notice')).toHaveText('ยกเลิกการเข้าสู่ระบบแล้ว');
  expect(page.url()).toBe('http://localhost:4173/#/settings');
});

test('a dead API leaves the settings working and can be retried', async ({ page }) => {
  const api = await fakeApi(page, true);
  api.down = true;
  await page.goto('/#/settings');
  await expect(account(page)).toHaveAttribute('data-status', 'offline');
  await expect(account(page)).toContainText('ติดต่อเซิร์ฟเวอร์บัญชีไม่ได้ตอนนี้');

  // The rest of the page still works.
  const speed = page.getByRole('group', { name: 'ความเร็วบอท' });
  await speed.locator('label', { hasText: 'เร็ว' }).click();
  await expect(speed.getByRole('radio', { name: 'เร็ว' })).toBeChecked();

  api.down = false;
  await account(page).getByRole('button', { name: 'ลองใหม่' }).click();
  await expect(page.getByTestId('account-name')).toHaveText('Somchai Bridge');
});

test('the API is asked only once the settings page opens', async ({ page }) => {
  const api = await fakeApi(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/#/stats');
  await expect(page.getByRole('heading', { name: 'สถิติ' })).toBeVisible();
  expect(api.calls).toEqual([]);
});

test('the privacy policy opens from the home page and the account, in both languages', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await fakeApi(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'นโยบายความเป็นส่วนตัว' })).toHaveAttribute(
    'href',
    'privacy.html',
  );
  await page.goto('/#/settings');
  await expect(account(page).getByRole('link', { name: 'นโยบายความเป็นส่วนตัว' })).toHaveAttribute(
    'href',
    'privacy.html',
  );
  await page.getByRole('group', { name: 'ภาษา' }).locator('label', { hasText: 'English' }).click();
  await expect(account(page).getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
    'href',
    'privacy.html#en',
  );

  // The page itself: static, both languages, under the site's CSP.
  await page.goto('/privacy.html');
  await expect(
    page.getByRole('heading', { level: 1, name: 'นโยบายความเป็นส่วนตัว' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeAttached();
  await expect(page.locator('#th')).toContainText('shinhiichi0@gmail.com');
  await expect(page.locator('#en')).toContainText('Limited Use');
  // Styled by its own file (the CSP allows no inline style).
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(10, 54, 34)');
  // No sideways scroll.
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(wide).toBe(false);
  await page.getByRole('link', { name: '← Bridge Declarer Trainer' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bridge Declarer Trainer');
  expect(errors).toEqual([]);
});
