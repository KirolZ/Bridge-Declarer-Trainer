// Runs before every other module of the app (the first import of main.tsx): the stores read storage
// and the router reads the address as soon as their modules load, so moved data must be in storage
// and the import route gone from the address by then (TASKS M40).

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
