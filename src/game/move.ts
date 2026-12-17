// The move from bridge-trainer.pages.dev to bridge-trainer.1cu.dev (SPEC §9, TASKS M40).
// `localStorage` belongs to one origin, so a server redirect would leave the player's settings,
// stats and guide progress behind. Instead the old address sends the browser on with that data in
// the URL fragment (never sent to a server), and the new address takes it in before the app starts.
// Both run in main.tsx before the first render; everything here is pure and testable.

import type { SafeStorage } from './storage';
import { STORAGE_KEYS } from './storage';

/** The old production address (Cloudflare Pages). Branch previews are its subdomains and stay. */
export const OLD_HOST = 'bridge-trainer.pages.dev';
export const NEW_ORIGIN = 'https://bridge-trainer.1cu.dev';

/** The hash route that takes moved data in. */
export const IMPORT_ROUTE = '/import';

/** What moves: not the test-site notice, which the new address never shows. */
export const MOVED_KEYS = [STORAGE_KEYS.settings, STORAGE_KEYS.stats, STORAGE_KEYS.learn] as const;

/** Real data is well under 1 KB; anything far bigger is not ours. */
export const MAX_DATA_LENGTH = 16_384;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The route of a `location.hash` (`#/play/x/3H` → `/play/x/3H`), or the home page. */
function routeOf(hash: string): string {
  const route = hash.startsWith('#') ? hash.slice(1) : hash;
  return route.startsWith('/') ? route : '/';
}

/**
 * Where the old address sends the browser: the new address, carrying the saved data and the page
 * that was asked for. Null on every other host, which keeps working as it is.
 */
export function moveTarget(hostname: string, hash: string, storage: SafeStorage): string | null {
  if (hostname.toLowerCase().replace(/\.$/, '') !== OLD_HOST) return null;
  const data: Record<string, unknown> = {};
  for (const key of MOVED_KEYS) {
    const value = storage.read(key);
    if (value !== undefined) data[key] = value;
  }
  const params = new URLSearchParams();
  if (Object.keys(data).length > 0) params.set('d', JSON.stringify(data));
  params.set('next', routeOf(hash));
  return `${NEW_ORIGIN}/#${IMPORT_ROUTE}?${params.toString()}`;
}

/**
 * Takes in data from an import hash (`#/import?d=…&next=…`). Only keys this browser has nothing
 * under are written, so a link can never replace what a player already has here; values must be
 * objects (the stores parse them field by field on read, as for anything in storage).
 * Returns the hash to go on to, or null when `hash` is not an import.
 */
export function importMoved(hash: string, storage: SafeStorage): string | null {
  const route = routeOf(hash);
  const [path, query = ''] = route.split(/\?(.*)/s, 2);
  if (path !== IMPORT_ROUTE) return null;
  const params = new URLSearchParams(query);

  const raw = params.get('d');
  if (raw !== null && raw.length <= MAX_DATA_LENGTH) {
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      data = undefined;
    }
    if (isObject(data)) {
      for (const key of MOVED_KEYS) {
        const value = data[key];
        if (isObject(value) && storage.read(key) === undefined) storage.write(key, value);
      }
    }
  }

  const next = params.get('next') ?? '/';
  // Not back into the import itself (a loop), and only an app route.
  const safe = next.startsWith('/') && !next.startsWith(IMPORT_ROUTE) ? next : '/';
  return `#${safe}`;
}
