// Runs before every other module of the app (the first import of main.tsx): the stores read storage
// and the router reads the address as soon as their modules load, so moved data must be in storage
// and the import route gone from the address by then (TASKS M40). A failed login's
// `?login_error=` leaves the address here too (TASKS M42).

import type { LoginError } from './game/account';
import { takeLoginError } from './game/account';
import { importMoved, moveTarget } from './game/move';
import { browserStorage } from './game/storage';

const storage = browserStorage();
const target = moveTarget(window.location.hostname, window.location.hash, storage);

if (target) {
  window.location.replace(target);
} else {
  const next = importMoved(window.location.hash, storage);
  // Replace, not push: the data leaves the address bar and the history.
  if (next) window.history.replaceState(null, '', next);
}

/** The old address is sending the browser on: nothing to draw. */
export const moving = target !== null;

/** The login bridge-api sent back as failed, for the account section to tell (once). */
export let loginError: LoginError | null = null;
if (!moving) {
  const taken = takeLoginError(window.location.search);
  loginError = taken.error;
  if (taken.error) {
    const { pathname, hash } = window.location;
    window.history.replaceState(window.history.state, '', `${pathname}${taken.search}${hash}`);
  }
}
