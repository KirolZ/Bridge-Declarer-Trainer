// The app's stores: the play store wired to the solver worker, a second play store for the
// guide's play exercises, and the saved settings, stats and guide progress (SPEC §7.6, §7.7).
// Settings drive the play stores (bot speed, study mode, beginner mode) and the next deal; each finished hand
// of the game (not of an exercise) is added to the stats.

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from 'zustand';
import { loginError } from '../boot';
import { accountApi, apiBaseFor, loginUrl, settingsAddress } from '../game/account';
import type { AccountState } from '../game/accountStore';
import { createAccountStore } from '../game/accountStore';
import type { SyncStatus } from '../game/accountSync';
import { createAccountSync } from '../game/accountSync';
import type { ContestApi } from '../game/contest';
import { contestApi } from '../game/contest';
import type { PlayStore, PlayStoreState } from '../game/playStore';
import { createPlayStore, handPath } from '../game/playStore';
import type { LearnState, SettingsState, StatsState } from '../game/saved';
import { createLearnStore, createSettingsStore, createStatsStore } from '../game/saved';
import type { Settings } from '../game/settings';
import { BOT_PACE, botSpeedOf, dealSettingsOf } from '../game/settings';
import { watchHandResults } from '../game/stats';
import { STORAGE_KEYS, browserStorage } from '../game/storage';
import type { Messages } from '../i18n';
import { MESSAGES } from '../i18n';
import { getSolver } from '../worker';

const storage = browserStorage();
export const settingsStore = createSettingsStore(storage);
export const statsStore = createStatsStore(storage);
export const learnStore = createLearnStore(storage);

const initial = settingsStore.getState().settings;
export const gameStore = createPlayStore({
  solver: getSolver(),
  pace: BOT_PACE[botSpeedOf(initial)],
});
gameStore.getState().setStudyMode(initial.studyMode);

/** Plays the guide's play exercises; separate from the game, so they never reach the stats. */
export const exerciseStore = createPlayStore({
  solver: getSolver(),
  pace: BOT_PACE[botSpeedOf(initial)],
});

/** `<html lang>` follows the language setting (screen readers, hyphenation, fonts). */
function setDocumentLanguage(language: Settings['language']) {
  if (typeof document !== 'undefined') document.documentElement.lang = language;
}
setDocumentLanguage(initial.language);

settingsStore.subscribe(({ settings }, prev) => {
  if (settings.language !== prev.settings.language) setDocumentLanguage(settings.language);
  const game = gameStore.getState();
  // Beginner mode plays slow whatever the speed setting (SPEC §7.8).
  const speed = botSpeedOf(settings);
  if (speed !== botSpeedOf(prev.settings)) {
    game.setPace(BOT_PACE[speed]);
    exerciseStore.getState().setPace(BOT_PACE[speed]);
  }
  if (settings.studyMode !== game.studyMode) game.setStudyMode(settings.studyMode);
});

watchHandResults(gameStore, (result) => statsStore.getState().record(result));

/**
 * A store for practice outside the game (a contest board's answers, M48): it follows the speed and
 * study-mode settings like the game's, but never reaches the stats. Call `dispose` when done.
 */
export function practiceStore(): { store: PlayStore; dispose: () => void } {
  const settings = settingsStore.getState().settings;
  const store = createPlayStore({ solver: getSolver(), pace: BOT_PACE[botSpeedOf(settings)] });
  store.getState().setStudyMode(settings.studyMode);
  const unsubscribe = settingsStore.subscribe(({ settings: now }, prev) => {
    const speed = botSpeedOf(now);
    if (speed !== botSpeedOf(prev.settings)) store.getState().setPace(BOT_PACE[speed]);
    if (now.studyMode !== store.getState().studyMode) store.getState().setStudyMode(now.studyMode);
  });
  return {
    store,
    dispose: () => {
      unsubscribe();
      store.getState().leave();
    },
  };
}

// Another tab changed settings or stats.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === STORAGE_KEYS.settings) settingsStore.getState().reload();
    if (e.key === null || e.key === STORAGE_KEYS.stats) statsStore.getState().reload();
    if (e.key === null || e.key === STORAGE_KEYS.learn) learnStore.getState().reload();
  });
}

/** The optional account (TASKS M42): only on sites the API accepts. */
const apiBase = typeof window === 'undefined' ? null : apiBaseFor(window.location);
const api = apiBase ? accountApi(apiBase) : null;
/** The weekly contest on the same API (SPEC §7.9); null where this site has no account. */
export const contest: ContestApi | null = apiBase ? contestApi(apiBase) : null;
export const accountStore = createAccountStore({
  api,
  startLogin: (returnTo) => {
    if (!apiBase) return;
    const back =
      returnTo === undefined
        ? settingsAddress(window.location)
        : `${window.location.origin}${window.location.pathname}${returnTo}`;
    window.location.assign(loginUrl(apiBase, back));
  },
  loginError,
});

/** Settings and guide progress follow the account (TASKS M44). */
const accountSync = createAccountSync({
  api,
  account: accountStore,
  settings: settingsStore,
  learn: learnStore,
  storage,
});
// A device that is logged in asks the account at once; one that never logged in waits for the
// settings page as before (M42), so it never talks to the API unless the player goes there.
if (api && accountSync.isLinked()) void accountStore.getState().load();

export function useAccountSync(): SyncStatus {
  return useStore(accountSync.store, (s) => s.status);
}

export function useAccount<T>(selector: (state: AccountState) => T): T {
  return useStore(accountStore, selector);
}

export function useGame<T>(selector: (state: PlayStoreState) => T): T {
  return useStore(gameStore, selector);
}

export function useSettings<T>(selector: (state: SettingsState) => T): T {
  return useStore(settingsStore, selector);
}

export function useStats<T>(selector: (state: StatsState) => T): T {
  return useStore(statsStore, selector);
}

export function useLearn<T>(selector: (state: LearnState) => T): T {
  return useStore(learnStore, selector);
}

export function useExercise<T>(selector: (state: PlayStoreState) => T): T {
  return useStore(exerciseStore, selector);
}

/** The language of the screens (a setting, SPEC §7.6). */
export function useLanguage(): Settings['language'] {
  return useStore(settingsStore, (s) => s.settings.language);
}

/** The screens' text in the language of the settings (SPEC §7.6). */
export function useT(): Messages {
  return MESSAGES[useLanguage()];
}

/** The static privacy page (public/privacy.html, TASKS M42), at the part in the screen's language. */
export function usePrivacyHref(): string {
  return useLanguage() === 'en' ? 'privacy.html#en' : 'privacy.html';
}

/** Suit order for the hands on show (a setting). */
export function useSuitOrder() {
  return useStore(settingsStore, (s) => s.settings.suitOrder);
}

export function updateSettings(patch: Partial<Settings>): void {
  settingsStore.getState().update(patch);
}

/** Deals a new hand per the current settings and opens it at its link. */
export function useDealNew(): () => Promise<void> {
  const navigate = useNavigate();
  return useCallback(async () => {
    const settings = dealSettingsOf(settingsStore.getState().settings);
    const ok = await gameStore.getState().dealNew(settings);
    const { hand } = gameStore.getState();
    if (ok && hand) navigate(handPath(hand));
  }, [navigate]);
}
