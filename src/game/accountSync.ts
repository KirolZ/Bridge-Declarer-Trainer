// Settings and guide progress follow the account (SPEC §7.6, TASKS M44). Rules the player chose:
// - on login the account wins: its settings replace this device's; an account with none gets this
//   device's;
// - guide progress adds up from every device (it only grows);
// - after that each change on this device goes to the account;
// - logging out (or deleting the account) keeps what is on the device, and nothing more is sent.
//
// A device remembers it is logged in (`STORAGE_KEYS.account`), so it asks the account at start-up
// (gameStore) while devices that never logged in never talk to the API. The same record marks
// changes made while logged in that have not reached the account yet: those win over the account on
// the next connect, so a change made offline is not lost to the account's older copy.

import { createStore } from 'zustand/vanilla';
import { parseProgress } from '../learn/progress';
import type { AccountApi } from './account';
import type { AccountStore } from './accountStore';
import type { LearnStore, SettingsStore } from './saved';
import { parseSettings } from './settings';
import type { SafeStorage } from './storage';
import { STORAGE_KEYS } from './storage';

/** `off`: not logged in · `syncing`: reading the account · `failed`: the last exchange failed. */
export type SyncStatus = 'off' | 'syncing' | 'synced' | 'failed';

type Kind = 'settings' | 'learn';

/** What this device keeps about its account. */
export type AccountLink = {
  readonly userId: string;
  /** Changed here while logged in, not sent yet. */
  readonly pending: Readonly<Record<Kind, boolean>>;
};

export function parseLink(raw: unknown): AccountLink | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.userId !== 'string' || o.userId === '') return null;
  const p = typeof o.pending === 'object' && o.pending !== null ? o.pending : {};
  const pending = p as Record<string, unknown>;
  return {
    userId: o.userId,
    pending: { settings: pending.settings === true, learn: pending.learn === true },
  };
}

export type AccountSyncDeps = {
  readonly api: AccountApi | null;
  readonly account: AccountStore;
  readonly settings: SettingsStore;
  readonly learn: LearnStore;
  readonly storage: SafeStorage;
  /** Changes within this time go to the account together (ms). */
  readonly delayMs?: number;
};

export type AccountSync = ReturnType<typeof createAccountSync>;

export function createAccountSync({
  api,
  account,
  settings,
  learn,
  storage,
  delayMs = 600,
}: AccountSyncDeps) {
  const store = createStore<{ readonly status: SyncStatus }>()(() => ({ status: 'off' }));
  const setStatus = (status: SyncStatus) => store.setState({ status });

  const readLink = () => parseLink(storage.read(STORAGE_KEYS.account));
  const writeLink = (link: AccountLink) => storage.write(STORAGE_KEYS.account, link);
  function setPending(kind: Kind, on: boolean) {
    const link = readLink();
    if (link && link.pending[kind] !== on)
      writeLink({ ...link, pending: { ...link.pending, [kind]: on } });
  }

  /** The account this device is in step with; null while not logged in or not connected yet. */
  let connected: string | null = null;
  /** Bumped by each local change, so an answer to an older send does not clear a newer change. */
  const version: Record<Kind, number> = { settings: 0, learn: 0 };
  /** What the account was last known to hold (JSON), to skip sends that change nothing. */
  const known: Record<Kind, string | null> = { settings: null, learn: null };
  const timers: Record<Kind, ReturnType<typeof setTimeout> | null> = {
    settings: null,
    learn: null,
  };
  /** Writing the account's values here must not send them back. */
  let applying = false;

  const localSettings = () => settings.getState().settings;
  const localLearn = () => learn.getState().progress;

  function applyFromAccount(change: () => void) {
    applying = true;
    try {
      change();
    } finally {
      applying = false;
    }
  }

  async function send(kind: Kind): Promise<void> {
    if (!api || connected === null) return;
    const v = version[kind];
    try {
      if (kind === 'settings') {
        const value = localSettings();
        await api.putSettings(value);
        known.settings = JSON.stringify(value);
      } else {
        const merged = parseProgress(await api.postLearn(localLearn()));
        known.learn = JSON.stringify(merged);
        applyFromAccount(() => learn.getState().merge(merged));
      }
      if (version[kind] === v) setPending(kind, false);
      const left = readLink()?.pending;
      if (left && !left.settings && !left.learn) setStatus('synced');
    } catch {
      setStatus('failed');
    }
  }

  function schedule(kind: Kind) {
    const timer = timers[kind];
    if (timer !== null) clearTimeout(timer);
    timers[kind] = setTimeout(() => {
      timers[kind] = null;
      void send(kind);
    }, delayMs);
  }

  function changedHere(kind: Kind) {
    if (applying) return;
    const now = JSON.stringify(kind === 'settings' ? localSettings() : localLearn());
    if (now === known[kind]) return;
    version[kind] += 1;
    // Marked at once: the tab may close before the send.
    setPending(kind, true);
    if (connected !== null) schedule(kind);
    else if (store.getState().status === 'failed') {
      // Connecting failed earlier: this change is a chance to try again.
      const user = account.getState().user;
      if (account.getState().status === 'user' && user) void connect(user.id);
    }
  }

  let connecting: string | null = null;

  async function connect(userId: string): Promise<void> {
    if (!api || connecting === userId) return;
    connecting = userId;
    connected = null;
    setStatus('syncing');
    const before = readLink();
    const same = before?.userId === userId;
    // A new account on this device: its settings will win, and nothing here is "pending" for it.
    if (!same) writeLink({ userId, pending: { settings: false, learn: false } });
    try {
      const data = await api.data();
      if (connecting !== userId) return;

      const keepLocal = same && before.pending.settings;
      if (data.settings === null || keepLocal) {
        const value = localSettings();
        await api.putSettings(value);
        known.settings = JSON.stringify(value);
      } else {
        const sent = typeof data.settings === 'object' ? data.settings : {};
        // A field the account lacks (saved by an older Trainer) keeps this device's value.
        const theirs = parseSettings({ ...localSettings(), ...sent });
        known.settings = JSON.stringify(theirs);
        applyFromAccount(() => settings.getState().update(theirs));
      }

      const theirs = data.learn === null ? null : parseProgress(data.learn);
      const mine = localLearn();
      const hasNew =
        theirs === null ||
        mine.read.some((n) => !theirs.read.includes(n)) ||
        mine.passed.some((id) => !theirs.passed.includes(id)) ||
        mine.tips.some((id) => !theirs.tips.includes(id)) ||
        (mine.welcomed && !theirs.welcomed);
      const merged = hasNew ? parseProgress(await api.postLearn(mine)) : theirs;
      known.learn = JSON.stringify(merged);
      applyFromAccount(() => learn.getState().merge(merged));

      if (connecting !== userId) return;
      writeLink({ userId, pending: { settings: false, learn: false } });
      connected = userId;
      setStatus('synced');
    } catch {
      if (connecting === userId) setStatus('failed');
    } finally {
      if (connecting === userId) connecting = null;
    }
  }

  function disconnect() {
    connecting = null;
    connected = null;
    for (const kind of ['settings', 'learn'] as const) {
      const timer = timers[kind];
      if (timer !== null) clearTimeout(timer);
      timers[kind] = null;
      known[kind] = null;
    }
    storage.remove(STORAGE_KEYS.account);
    setStatus('off');
  }

  account.subscribe((s, prev) => {
    if (s.status === 'user' && s.user && (prev.status !== 'user' || prev.user?.id !== s.user.id))
      void connect(s.user.id);
    // Logged out, deleted, or the session ended: keep the values, forget the account.
    if (s.status === 'guest' && prev.status !== 'guest') disconnect();
  });
  settings.subscribe((s, prev) => {
    if (s.settings !== prev.settings) changedHere('settings');
  });
  learn.subscribe((s, prev) => {
    if (s.progress !== prev.progress) changedHere('learn');
  });

  return {
    store,
    /** This device was logged in when last seen: ask the account at start-up. */
    isLinked: () => readLink() !== null,
  };
}
