// TASKS M44: settings and guide progress follow the account, against a fake bridge-api that keeps
// what it is sent (bridge-api SPEC §5.1: settings replaced, progress merged).

import { describe, expect, it, vi } from 'vitest';
import type { LearnProgress } from '../learn/progress';
import { EMPTY_PROGRESS, mergeProgress, parseProgress } from '../learn/progress';
import type { AccountApi, AccountUser } from './account';
import { LOCAL_API, accountApi } from './account';
import { createAccountStore } from './accountStore';
import { createAccountSync, parseLink } from './accountSync';
import { createLearnStore, createSettingsStore } from './saved';
import { DEFAULT_SETTINGS } from './settings';
import type { SafeStorage } from './storage';
import { STORAGE_KEYS, createSafeStorage } from './storage';

const A: AccountUser = { id: 'u1', name: 'Somchai', nickname: null };
const B: AccountUser = { id: 'u2', name: 'Somsri', nickname: null };

type Server = {
  settings: object | null;
  learn: LearnProgress | null;
  calls: string[];
  down: boolean;
  /** Calls that fail while the rest answer. */
  failing: Set<string>;
  user: AccountUser | null;
};

function fakeServer(init: Partial<Server> = {}): { server: Server; api: AccountApi } {
  const server: Server = {
    settings: null,
    learn: null,
    calls: [],
    down: false,
    failing: new Set(),
    user: A,
    ...init,
  };
  const reach = (call: string) => {
    server.calls.push(call);
    if (server.down || server.failing.has(call)) throw new Error('down');
  };
  const api: AccountApi = {
    me: () => {
      reach('me');
      return Promise.resolve(server.user);
    },
    logout: () => {
      reach('logout');
      return Promise.resolve();
    },
    deleteAccount: () => {
      reach('delete');
      return Promise.resolve();
    },
    data: () => {
      reach('data');
      return Promise.resolve({ settings: server.settings, learn: server.learn });
    },
    putSettings: (settings) => {
      reach('putSettings');
      server.settings = JSON.parse(JSON.stringify(settings)) as object;
      return Promise.resolve();
    },
    postLearn: (progress) => {
      reach('postLearn');
      const sent = parseProgress(progress);
      server.learn = server.learn ? mergeProgress(server.learn, sent) : sent;
      return Promise.resolve(server.learn);
    },
    setNickname: (nickname) => {
      reach('setNickname');
      return Promise.resolve({ ok: true, nickname });
    },
  };
  return { server, api };
}

/** One device: its storage, stores and the sync, wired as gameStore does. */
function device(api: AccountApi, storage: SafeStorage = createSafeStorage(() => null)) {
  const settings = createSettingsStore(storage);
  const learn = createLearnStore(storage);
  const account = createAccountStore({ api, startLogin: vi.fn() });
  const sync = createAccountSync({ api, account, settings, learn, storage, delayMs: 0 });
  return { storage, settings, learn, account, sync };
}

/** Lets the fake answers and the 0 ms sends run. */
const settle = () => new Promise((r) => setTimeout(r, 10));

async function logIn(d: ReturnType<typeof device>) {
  await d.account.getState().load(true);
  await settle();
}

const link = (storage: SafeStorage) => parseLink(storage.read(STORAGE_KEYS.account));

describe('logging in', () => {
  it('gives an empty account this device’s settings and progress', async () => {
    const { server, api } = fakeServer();
    const d = device(api);
    d.settings.getState().update({ language: 'en', botSpeed: 'fast' });
    d.learn.getState().markRead(2);
    await logIn(d);

    expect(server.settings).toEqual({ ...DEFAULT_SETTINGS, language: 'en', botSpeed: 'fast' });
    expect(server.learn?.read).toEqual([2]);
    expect(d.sync.store.getState().status).toBe('synced');
    expect(link(d.storage)).toEqual({ userId: 'u1', pending: { settings: false, learn: false } });
  });

  it('lets the account’s settings win, and adds the progress of both', async () => {
    const { server, api } = fakeServer({
      settings: { ...DEFAULT_SETTINGS, language: 'en', suitOrder: 'rank' },
      learn: { ...EMPTY_PROGRESS, read: [1], passed: ['ch2-who-wins'] },
    });
    const d = device(api);
    d.settings.getState().update({ botSpeed: 'slow' });
    d.learn.getState().markRead(3);
    await logIn(d);

    expect(d.settings.getState().settings).toEqual({
      ...DEFAULT_SETTINGS,
      language: 'en',
      suitOrder: 'rank',
    });
    expect(server.calls).not.toContain('putSettings');
    expect(d.learn.getState().progress.read).toEqual([1, 3]);
    expect(d.learn.getState().progress.passed).toEqual(['ch2-who-wins']);
    expect(server.learn?.read).toEqual([1, 3]);
  });

  it('does not send progress the account already has', async () => {
    const { server, api } = fakeServer({
      settings: DEFAULT_SETTINGS,
      learn: { ...EMPTY_PROGRESS, read: [1, 2], welcomed: true },
    });
    const d = device(api);
    d.learn.getState().markRead(2);
    await logIn(d);
    expect(server.calls).toEqual(['me', 'data']);
    expect(d.learn.getState().progress).toMatchObject({ read: [1, 2], welcomed: true });
  });

  it('keeps fields the account lacks and fixes bad ones', async () => {
    // Saved by an older Trainer: no `showAuction`; a value this Trainer does not know.
    const { api } = fakeServer({ settings: { language: 'en', botSpeed: 'warp' } });
    const d = device(api);
    d.settings.getState().update({ showAuction: false, botSpeed: 'fast' });
    await logIn(d);
    const s = d.settings.getState().settings;
    expect(s.language).toBe('en');
    expect(s.showAuction).toBe(false);
    expect(s.botSpeed).toBe(DEFAULT_SETTINGS.botSpeed);
  });
});

describe('after logging in', () => {
  it('sends each settings change, several quick ones together', async () => {
    const { server, api } = fakeServer({ settings: DEFAULT_SETTINGS });
    const d = device(api);
    await logIn(d);
    server.calls.length = 0;

    d.settings.getState().update({ botSpeed: 'fast' });
    d.settings.getState().update({ cardPlay: 'tap' });
    expect(link(d.storage)?.pending.settings).toBe(true);
    await settle();

    expect(server.calls).toEqual(['putSettings']);
    expect(server.settings).toMatchObject({ botSpeed: 'fast', cardPlay: 'tap' });
    expect(link(d.storage)?.pending.settings).toBe(false);
  });

  it('sends new progress only', async () => {
    const { server, api } = fakeServer();
    const d = device(api);
    await logIn(d);
    server.calls.length = 0;

    d.learn.getState().markPassed('ch3-overruff');
    await settle();
    expect(server.calls).toEqual(['postLearn']);
    expect(server.learn?.passed).toEqual(['ch3-overruff']);

    d.learn.getState().markPassed('ch3-overruff');
    await settle();
    expect(server.calls).toEqual(['postLearn']);
  });

  it('keeps a change that failed to send and sends it with the next one', async () => {
    const { server, api } = fakeServer({ settings: DEFAULT_SETTINGS });
    const d = device(api);
    await logIn(d);

    server.down = true;
    d.settings.getState().update({ language: 'en' });
    await settle();
    expect(d.sync.store.getState().status).toBe('failed');
    expect(link(d.storage)?.pending.settings).toBe(true);

    server.down = false;
    d.settings.getState().update({ botSpeed: 'slow' });
    await settle();
    expect(server.settings).toMatchObject({ language: 'en', botSpeed: 'slow' });
    expect(d.sync.store.getState().status).toBe('synced');
    expect(link(d.storage)?.pending.settings).toBe(false);
  });

  it('tries to connect again at the next change when the first try failed', async () => {
    const { server, api } = fakeServer({ settings: { ...DEFAULT_SETTINGS, language: 'en' } });
    const d = device(api);
    // `me` answers, the data does not.
    server.failing.add('data');
    await logIn(d);
    expect(d.account.getState().status).toBe('user');
    expect(d.sync.store.getState().status).toBe('failed');

    server.failing.clear();
    d.settings.getState().update({ botSpeed: 'fast' });
    await settle();
    // Changed while logged in: this device's settings go up.
    expect(server.settings).toMatchObject({ language: 'th', botSpeed: 'fast' });
    expect(d.sync.store.getState().status).toBe('synced');
  });
});

describe('logging out and deleting', () => {
  it('keeps the settings on the device and sends nothing more', async () => {
    const { server, api } = fakeServer({ settings: { ...DEFAULT_SETTINGS, language: 'en' } });
    const d = device(api);
    await logIn(d);
    await d.account.getState().logout();
    expect(d.settings.getState().settings.language).toBe('en');
    expect(link(d.storage)).toBeNull();
    expect(d.sync.isLinked()).toBe(false);
    expect(d.sync.store.getState().status).toBe('off');

    server.calls.length = 0;
    d.settings.getState().update({ botSpeed: 'fast' });
    d.learn.getState().markRead(4);
    await settle();
    expect(server.calls).toEqual([]);
  });

  it('forgets the account when it is deleted', async () => {
    const { api } = fakeServer();
    const d = device(api);
    await logIn(d);
    await d.account.getState().deleteAccount();
    expect(link(d.storage)).toBeNull();
  });

  it('forgets the account when the session is gone', async () => {
    const { server, api } = fakeServer();
    const d = device(api);
    await logIn(d);
    server.user = null;
    await d.account.getState().load(true);
    await settle();
    expect(link(d.storage)).toBeNull();
  });
});

describe('opening the app again', () => {
  it('remembers the device is logged in, and the account wins again', async () => {
    const { server, api } = fakeServer();
    const storage = createSafeStorage(() => null);
    const first = device(api, storage);
    await logIn(first);
    expect(first.sync.isLinked()).toBe(true);

    // Another device changed the account meanwhile.
    server.settings = { ...DEFAULT_SETTINGS, language: 'en' };
    const again = device(api, storage);
    expect(again.sync.isLinked()).toBe(true);
    await logIn(again);
    expect(again.settings.getState().settings.language).toBe('en');
  });

  it('sends changes made while offline instead of taking the account’s', async () => {
    const { server, api } = fakeServer({ settings: { ...DEFAULT_SETTINGS, language: 'en' } });
    const storage = createSafeStorage(() => null);
    const first = device(api, storage);
    await logIn(first);
    server.down = true;
    first.settings.getState().update({ language: 'th', botSpeed: 'slow' });
    await settle();

    server.down = false;
    const again = device(api, storage);
    await logIn(again);
    expect(again.settings.getState().settings).toMatchObject({ language: 'th', botSpeed: 'slow' });
    expect(server.settings).toMatchObject({ language: 'th', botSpeed: 'slow' });
  });

  it('lets another account win even over unsent changes of the last one', async () => {
    const { server, api } = fakeServer({ settings: { ...DEFAULT_SETTINGS, language: 'en' } });
    const storage = createSafeStorage(() => null);
    storage.write(STORAGE_KEYS.account, {
      userId: 'u1',
      pending: { settings: true, learn: false },
    });
    server.user = B;
    const d = device(api, storage);
    await logIn(d);
    expect(d.settings.getState().settings.language).toBe('en');
    expect(link(storage)?.userId).toBe('u2');
  });
});

describe('parseLink', () => {
  it('reads what was written and nothing else', () => {
    expect(parseLink(undefined)).toBeNull();
    expect(parseLink({ userId: '' })).toBeNull();
    expect(parseLink({ userId: 'u1' })).toEqual({
      userId: 'u1',
      pending: { settings: false, learn: false },
    });
  });
});

describe('mergeProgress', () => {
  it('adds up both and keeps the first when nothing is new', () => {
    const a: LearnProgress = { read: [3], passed: ['x'], welcomed: false, tips: ['dummy'] };
    const b: LearnProgress = { read: [1, 3], passed: ['y', 'x'], welcomed: true, tips: [] };
    expect(mergeProgress(a, b)).toEqual({
      read: [1, 3],
      passed: ['x', 'y'],
      welcomed: true,
      tips: ['dummy'],
    });
    expect(mergeProgress(b, { ...EMPTY_PROGRESS, read: [1] })).toBe(b);
  });
});

describe('accountApi: Trainer data', () => {
  function fake(status: number, body?: unknown) {
    return vi.fn<typeof fetch>(() =>
      Promise.resolve(
        body === undefined ? new Response(null, { status }) : Response.json(body, { status }),
      ),
    );
  }

  it('reads, replaces settings and merges progress with JSON bodies and the cookie', async () => {
    const get = fake(200, { settings: null, learn: { read: [1] } });
    expect(await accountApi(LOCAL_API, get).data()).toEqual({
      settings: null,
      learn: { read: [1] },
    });
    expect(get.mock.calls[0]?.[0]).toBe(`${LOCAL_API}/trainer/data`);
    expect(get.mock.calls[0]?.[1]?.credentials).toBe('include');

    const put = fake(204);
    await accountApi(LOCAL_API, put).putSettings({ language: 'en' });
    const init = put.mock.calls[0]?.[1];
    expect(put.mock.calls[0]?.[0]).toBe(`${LOCAL_API}/trainer/settings`);
    expect(init?.method).toBe('PUT');
    expect(init?.body).toBe('{"language":"en"}');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });

    const post = fake(200, { learn: { read: [1, 2] } });
    expect(await accountApi(LOCAL_API, post).postLearn({ read: [2] })).toEqual({ read: [1, 2] });
    expect(post.mock.calls[0]?.[1]?.method).toBe('POST');
  });

  it('throws on errors and odd answers', async () => {
    await expect(accountApi(LOCAL_API, fake(401)).data()).rejects.toThrow();
    await expect(accountApi(LOCAL_API, fake(200, { settings: null })).data()).rejects.toThrow();
    await expect(accountApi(LOCAL_API, fake(400)).putSettings({})).rejects.toThrow();
    await expect(accountApi(LOCAL_API, fake(200, {})).postLearn({})).rejects.toThrow();
  });
});
