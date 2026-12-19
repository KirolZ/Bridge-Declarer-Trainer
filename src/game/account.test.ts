// TASKS M42: which sites have an account, the failed-login query, and the account store against a
// fake API.

import { describe, expect, it, vi } from 'vitest';
import type { AccountApi } from './account';
import {
  LOCAL_API,
  PRODUCTION_API,
  accountApi,
  apiBaseFor,
  loginUrl,
  settingsAddress,
  takeLoginError,
} from './account';
import { createAccountStore } from './accountStore';

const at = (url: string) => {
  const { protocol, hostname, port } = new URL(url);
  return apiBaseFor({ protocol, hostname, port });
};

describe('apiBaseFor', () => {
  it('uses the real API on the real site only', () => {
    expect(at('https://bridge-trainer.1cu.dev/')).toBe(PRODUCTION_API);
    expect(at('https://BRIDGE-TRAINER.1cu.dev./#/settings')).toBe(PRODUCTION_API);
    expect(at('http://bridge-trainer.1cu.dev/')).toBeNull();
    expect(at('https://bridge-trainer.1cu.dev:8443/')).toBeNull();
    expect(at('https://bjj.1cu.dev/')).toBeNull();
  });

  it('uses the local API for pnpm dev and vite preview on localhost', () => {
    expect(at('http://localhost:5173/')).toBe(LOCAL_API);
    expect(at('http://localhost:4173/')).toBe(LOCAL_API);
    // Docker, another port, 127.0.0.1 (another site: no cookie), https.
    expect(at('http://localhost:8081/')).toBeNull();
    expect(at('http://127.0.0.1:5173/')).toBeNull();
    expect(at('https://localhost:5173/')).toBeNull();
  });

  it('has no account on test hosts and other servers', () => {
    expect(at('https://bridge-trainer.pages.dev/')).toBeNull();
    expect(at('https://feature-login.bridge-trainer.pages.dev/')).toBeNull();
    expect(at('http://192.168.1.10:8081/')).toBeNull();
  });
});

describe('takeLoginError', () => {
  it('reads the code and leaves the rest of the query', () => {
    expect(takeLoginError('?login_error=denied')).toEqual({ error: 'denied', search: '' });
    expect(takeLoginError('?a=1&login_error=bad_state')).toEqual({
      error: 'bad_state',
      search: '?a=1',
    });
    expect(takeLoginError('?login_error=failed')).toEqual({ error: 'failed', search: '' });
  });

  it('counts an unknown code as failed, and changes nothing without one', () => {
    expect(takeLoginError('?login_error=<script>')).toEqual({ error: 'failed', search: '' });
    expect(takeLoginError('')).toEqual({ error: null, search: '' });
    expect(takeLoginError('?a=1')).toEqual({ error: null, search: '?a=1' });
  });
});

describe('addresses', () => {
  it('sends the login back to the settings page, without any query', () => {
    const back = settingsAddress({ origin: 'https://bridge-trainer.1cu.dev', pathname: '/' });
    expect(back).toBe('https://bridge-trainer.1cu.dev/#/settings');
    expect(loginUrl(PRODUCTION_API, back)).toBe(
      'https://bridge-api.1cu.dev/auth/google?return=https%3A%2F%2Fbridge-trainer.1cu.dev%2F%23%2Fsettings',
    );
  });
});

describe('accountApi', () => {
  const fake = (status: number, body?: unknown) =>
    vi.fn<typeof fetch>(() =>
      Promise.resolve(
        body === undefined ? new Response(null, { status }) : Response.json(body, { status }),
      ),
    );

  it('sends the cookie and reads the player', async () => {
    const fetcher = fake(200, { user: { id: 'u1', name: 'Somchai', picture: null } });
    expect(await accountApi(LOCAL_API, fetcher).me()).toEqual({
      id: 'u1',
      name: 'Somchai',
      nickname: null,
    });
    expect(fetcher).toHaveBeenCalledWith(`${LOCAL_API}/me`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
  });

  it('gives null when not logged in, and throws on anything unexpected', async () => {
    expect(await accountApi(LOCAL_API, fake(200, { user: null })).me()).toBeNull();
    expect(await accountApi(LOCAL_API, fake(401, { error: 'unauthorized' })).me()).toBeNull();
    await expect(accountApi(LOCAL_API, fake(500)).me()).rejects.toThrow();
    await expect(accountApi(LOCAL_API, fake(200, { user: { id: 1 } })).me()).rejects.toThrow();
  });

  it('reads the nickname when the player has one', async () => {
    const fetcher = fake(200, { user: { id: 'u1', name: 'Somchai', nickname: 'สมชาย' } });
    expect((await accountApi(LOCAL_API, fetcher).me())?.nickname).toBe('สมชาย');
  });

  it('sets the nickname: saved, taken, against the rules, or an error', async () => {
    const ok = fake(200, { nickname: 'สมชาย' });
    expect(await accountApi(LOCAL_API, ok).setNickname(' สมชาย ')).toEqual({
      ok: true,
      nickname: 'สมชาย',
    });
    expect(ok.mock.calls[0]?.[0]).toBe(`${LOCAL_API}/me/nickname`);
    expect(ok.mock.calls[0]?.[1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ nickname: ' สมชาย ' }),
    });
    expect(await accountApi(LOCAL_API, fake(409)).setNickname('a b')).toEqual({
      ok: false,
      reason: 'taken',
    });
    expect(await accountApi(LOCAL_API, fake(400)).setNickname('x')).toEqual({
      ok: false,
      reason: 'bad',
    });
    await expect(accountApi(LOCAL_API, fake(401)).setNickname('ab')).rejects.toThrow();
  });

  it('logs out and deletes with the right method; a gone session counts as deleted', async () => {
    const out = fake(204);
    await accountApi(LOCAL_API, out).logout();
    expect(out.mock.calls[0]?.[0]).toBe(`${LOCAL_API}/auth/logout`);
    expect(out.mock.calls[0]?.[1]?.method).toBe('POST');

    const del = fake(204);
    await accountApi(LOCAL_API, del).deleteAccount();
    expect(del.mock.calls[0]?.[1]?.method).toBe('DELETE');
    await accountApi(LOCAL_API, fake(401)).deleteAccount();
    await expect(accountApi(LOCAL_API, fake(403)).deleteAccount()).rejects.toThrow();
  });
});

describe('createAccountStore', () => {
  const USER = { id: 'u1', name: 'Somchai', nickname: null };
  function fakeApi(overrides: Partial<AccountApi> = {}): AccountApi {
    return {
      me: vi.fn(() => Promise.resolve(USER)),
      logout: vi.fn(() => Promise.resolve()),
      deleteAccount: vi.fn(() => Promise.resolve()),
      data: vi.fn(() => Promise.resolve({ settings: null, learn: null })),
      putSettings: vi.fn(() => Promise.resolve()),
      postLearn: vi.fn(() => Promise.resolve({})),
      setNickname: vi.fn((nickname: string) => Promise.resolve({ ok: true as const, nickname })),
      ...overrides,
    };
  }

  it('is off without an API and never asks anything', async () => {
    const startLogin = vi.fn();
    const store = createAccountStore({ api: null, startLogin });
    await store.getState().load();
    store.getState().login();
    expect(store.getState().status).toBe('off');
    expect(startLogin).not.toHaveBeenCalled();
  });

  it('asks who is logged in once, and again on retry', async () => {
    const api = fakeApi();
    const store = createAccountStore({ api, startLogin: vi.fn() });
    expect(store.getState().status).toBe('idle');
    await store.getState().load();
    expect(store.getState()).toMatchObject({ status: 'user', user: USER });
    await store.getState().load();
    expect(api.me).toHaveBeenCalledTimes(1);
    await store.getState().load(true);
    expect(api.me).toHaveBeenCalledTimes(2);
  });

  it('is a guest when not logged in, offline when the API does not answer', async () => {
    const guest = createAccountStore({
      api: fakeApi({ me: () => Promise.resolve(null) }),
      startLogin: vi.fn(),
    });
    await guest.getState().load();
    expect(guest.getState().status).toBe('guest');

    let up = false;
    const flaky = createAccountStore({
      api: fakeApi({
        me: () => (up ? Promise.resolve(USER) : Promise.reject(new Error('down'))),
      }),
      startLogin: vi.fn(),
    });
    await flaky.getState().load();
    expect(flaky.getState().status).toBe('offline');
    up = true;
    await flaky.getState().load(true);
    expect(flaky.getState().status).toBe('user');
  });

  it('tells a failed login once it is back, and logs in through startLogin', () => {
    const startLogin = vi.fn();
    const store = createAccountStore({ api: fakeApi(), startLogin, loginError: 'denied' });
    expect(store.getState().notice).toEqual({ kind: 'loginError', error: 'denied' });
    store.getState().login();
    expect(startLogin).toHaveBeenCalledOnce();
  });

  it('logs out and deletes the account, and says so', async () => {
    const store = createAccountStore({ api: fakeApi(), startLogin: vi.fn() });
    await store.getState().load();
    await store.getState().logout();
    expect(store.getState()).toMatchObject({
      status: 'guest',
      user: null,
      notice: { kind: 'loggedOut' },
      busy: false,
    });

    await store.getState().load(true);
    await store.getState().deleteAccount();
    expect(store.getState()).toMatchObject({ status: 'guest', notice: { kind: 'deleted' } });
  });

  it('keeps the player when logout or delete fails', async () => {
    const store = createAccountStore({
      api: fakeApi({
        logout: () => Promise.reject(new Error('down')),
        deleteAccount: () => Promise.reject(new Error('down')),
      }),
      startLogin: vi.fn(),
    });
    await store.getState().load();
    await store.getState().logout();
    expect(store.getState()).toMatchObject({
      status: 'user',
      user: USER,
      notice: { kind: 'actionFailed' },
      busy: false,
    });
    await store.getState().deleteAccount();
    expect(store.getState()).toMatchObject({ status: 'user', notice: { kind: 'actionFailed' } });
  });

  it('sets the nickname on the logged-in user; reports why not otherwise', async () => {
    const api = fakeApi({
      setNickname: vi.fn((n: string) =>
        Promise.resolve(
          n === 'taken'
            ? { ok: false as const, reason: 'taken' as const }
            : { ok: true as const, nickname: n },
        ),
      ),
    });
    const store = createAccountStore({ api, startLogin: vi.fn() });
    expect(await store.getState().setNickname('Somchai')).toBe('failed'); // not loaded
    await store.getState().load();
    expect(await store.getState().setNickname('taken')).toBe('taken');
    expect(store.getState().user?.nickname).toBeNull();
    expect(await store.getState().setNickname('Somchai')).toBe('ok');
    expect(store.getState().user?.nickname).toBe('Somchai');

    const down = createAccountStore({
      api: fakeApi({ setNickname: () => Promise.reject(new Error('down')) }),
      startLogin: vi.fn(),
    });
    await down.getState().load();
    expect(await down.getState().setNickname('Somchai')).toBe('failed');
  });

  it('passes where to come back to after logging in', async () => {
    const startLogin = vi.fn();
    const store = createAccountStore({ api: fakeApi(), startLogin });
    store.getState().login('#/contest');
    expect(startLogin).toHaveBeenCalledWith('#/contest');
  });
});
