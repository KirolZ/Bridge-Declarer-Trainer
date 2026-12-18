// State of the account section on the settings page (SPEC §7.6, TASKS M42). Nothing is asked of the
// API until the section opens or, on a logged-in device, the app starts (`load`, M44); the game
// never waits for it, and a dead API only shows a line with "retry".

import { createStore } from 'zustand/vanilla';
import type { AccountApi, AccountNotice, AccountStatus, AccountUser, LoginError } from './account';

export type AccountState = {
  readonly status: AccountStatus;
  readonly user: AccountUser | null;
  readonly notice: AccountNotice | null;
  /** A logout or delete is on its way (buttons off). */
  readonly busy: boolean;
  /** Asks the API who is logged in, once per page load unless `force` (retry). */
  load(force?: boolean): Promise<void>;
  /** Leaves for Google's login (a page change, not a request). */
  login(): void;
  logout(): Promise<void>;
  deleteAccount(): Promise<void>;
};

export type AccountDeps = {
  /** null: this site has no account (no API accepts it). */
  readonly api: AccountApi | null;
  /** Opens the login page of the API. */
  readonly startLogin: () => void;
  /** The login the API just sent back as failed (`?login_error=`), shown once. */
  readonly loginError?: LoginError | null;
};

export function createAccountStore({ api, startLogin, loginError = null }: AccountDeps) {
  return createStore<AccountState>()((set, get) => ({
    status: api ? 'idle' : 'off',
    user: null,
    notice: loginError ? { kind: 'loginError', error: loginError } : null,
    busy: false,
    async load(force = false) {
      const { status } = get();
      if (!api || status === 'loading' || (!force && status !== 'idle')) return;
      set({ status: 'loading' });
      try {
        const user = await api.me();
        set({ status: user ? 'user' : 'guest', user });
      } catch {
        set({ status: 'offline', user: null });
      }
    },
    login() {
      if (api) startLogin();
    },
    async logout() {
      if (!api || get().busy) return;
      set({ busy: true });
      try {
        await api.logout();
        set({ status: 'guest', user: null, notice: { kind: 'loggedOut' }, busy: false });
      } catch {
        set({ notice: { kind: 'actionFailed' }, busy: false });
      }
    },
    async deleteAccount() {
      if (!api || get().busy) return;
      set({ busy: true });
      try {
        await api.deleteAccount();
        set({ status: 'guest', user: null, notice: { kind: 'deleted' }, busy: false });
      } catch {
        set({ notice: { kind: 'actionFailed' }, busy: false });
      }
    },
  }));
}

export type AccountStore = ReturnType<typeof createAccountStore>;
