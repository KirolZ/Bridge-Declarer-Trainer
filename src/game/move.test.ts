import { describe, expect, it } from 'vitest';
import { IMPORT_ROUTE, MAX_DATA_LENGTH, NEW_ORIGIN, importMoved, moveTarget } from './move';
import { STORAGE_KEYS, createSafeStorage } from './storage';

/** Real-looking storage over a Map; `blocked` throws on every access, as private modes do. */
function storageWith(entries: Record<string, unknown> = {}, blocked = false) {
  const data = new Map(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
  const s = {
    getItem: (k: string) => {
      if (blocked) throw new DOMException('denied', 'SecurityError');
      return data.get(k) ?? null;
    },
    setItem: (k: string, v: string) => {
      if (blocked) throw new DOMException('denied', 'SecurityError');
      data.set(k, v);
    },
    removeItem: (k: string) => data.delete(k),
  } as unknown as Storage;
  return { storage: createSafeStorage(() => s), data };
}

const SETTINGS = { language: 'en', botSpeed: 'fast' };
const STATS = { byStrain: { H: { hands: 3, made: 2, lost: 4, hints: 1 } } };
const LEARN = { read: [1, 2], passed: ['2.1'], welcomed: true, tips: [] };

/** Parses a target URL back into its fragment parameters. */
function paramsOf(url: string) {
  const hash = new URL(url).hash;
  const [path, query] = hash.slice(1).split('?');
  return { path, params: new URLSearchParams(query) };
}

describe('moveTarget', () => {
  it('sends the old address on to the new one with the saved data and the page asked for', () => {
    const { storage } = storageWith({
      [STORAGE_KEYS.settings]: SETTINGS,
      [STORAGE_KEYS.stats]: STATS,
      [STORAGE_KEYS.learn]: LEARN,
      [STORAGE_KEYS.testNotice]: true,
    });
    const url = moveTarget('bridge-trainer.pages.dev', '#/play/GNA8WobYT233o4lpzA/3H', storage);
    expect(url?.startsWith(`${NEW_ORIGIN}/#${IMPORT_ROUTE}?`)).toBe(true);
    const { path, params } = paramsOf(url!);
    expect(path).toBe(IMPORT_ROUTE);
    expect(params.get('next')).toBe('/play/GNA8WobYT233o4lpzA/3H');
    // The test-site notice does not move: the new address never shows it.
    expect(JSON.parse(params.get('d')!)).toEqual({
      [STORAGE_KEYS.settings]: SETTINGS,
      [STORAGE_KEYS.stats]: STATS,
      [STORAGE_KEYS.learn]: LEARN,
    });
  });

  it('still moves with nothing saved, to the home page when there is no route', () => {
    const { storage } = storageWith();
    for (const hash of ['', '#', '#/']) {
      const { params } = paramsOf(moveTarget('bridge-trainer.pages.dev', hash, storage)!);
      expect(params.get('d')).toBeNull();
      expect(params.get('next')).toBe('/');
    }
  });

  it('works when storage is blocked (moves without data)', () => {
    const { storage } = storageWith({ [STORAGE_KEYS.stats]: STATS }, true);
    const { params } = paramsOf(moveTarget('bridge-trainer.pages.dev', '#/stats', storage)!);
    expect(params.get('d')).toBeNull();
    expect(params.get('next')).toBe('/stats');
  });

  it('accepts the host in any case and with a trailing dot', () => {
    const { storage } = storageWith();
    expect(moveTarget('Bridge-Trainer.Pages.Dev', '', storage)).not.toBeNull();
    expect(moveTarget('bridge-trainer.pages.dev.', '', storage)).not.toBeNull();
  });

  it('leaves every other host alone: the new address, branch previews, this machine, Docker', () => {
    const { storage } = storageWith({ [STORAGE_KEYS.stats]: STATS });
    for (const host of [
      'bridge-trainer.1cu.dev',
      'chore-move-to-1cu-dev.bridge-trainer.pages.dev',
      'da5b6014.bridge-trainer.pages.dev',
      'other.pages.dev',
      'localhost',
      '127.0.0.1',
      '192.168.1.20',
    ]) {
      expect(moveTarget(host, '#/stats', storage)).toBeNull();
    }
  });
});

/** The import hash the old address builds, for the given data and route. */
function importHash(data: unknown, next = '/') {
  const params = new URLSearchParams({ d: JSON.stringify(data), next });
  return `#${IMPORT_ROUTE}?${params.toString()}`;
}

describe('importMoved', () => {
  it('ignores every hash that is not an import', () => {
    const { storage, data } = storageWith();
    for (const hash of [
      '',
      '#/',
      '#/stats',
      '#/play/x/3H',
      '#/importx?d=%7B%7D',
      '#/learn/import',
    ]) {
      expect(importMoved(hash, storage)).toBeNull();
    }
    expect(data.size).toBe(0);
  });

  it('takes in everything from the old address, then goes on to the page asked for', () => {
    const { storage } = storageWith();
    const hash = importHash(
      {
        [STORAGE_KEYS.settings]: SETTINGS,
        [STORAGE_KEYS.stats]: STATS,
        [STORAGE_KEYS.learn]: LEARN,
      },
      '/play/GNA8WobYT233o4lpzA/3H',
    );
    expect(importMoved(hash, storage)).toBe('#/play/GNA8WobYT233o4lpzA/3H');
    expect(storage.read(STORAGE_KEYS.settings)).toEqual(SETTINGS);
    expect(storage.read(STORAGE_KEYS.stats)).toEqual(STATS);
    expect(storage.read(STORAGE_KEYS.learn)).toEqual(LEARN);
  });

  it('round-trips with moveTarget', () => {
    const old = storageWith({ [STORAGE_KEYS.stats]: STATS, [STORAGE_KEYS.learn]: LEARN });
    const url = moveTarget('bridge-trainer.pages.dev', '#/learn/3', old.storage)!;
    const fresh = storageWith();
    expect(importMoved(new URL(url).hash, fresh.storage)).toBe('#/learn/3');
    expect(fresh.storage.read(STORAGE_KEYS.stats)).toEqual(STATS);
    expect(fresh.storage.read(STORAGE_KEYS.learn)).toEqual(LEARN);
    expect(fresh.data.has(STORAGE_KEYS.settings)).toBe(false);
  });

  it('never replaces what this browser already has, but fills in what it lacks', () => {
    const mine = { byStrain: { NT: { hands: 1, made: 1, lost: 0, hints: 0 } } };
    const { storage } = storageWith({ [STORAGE_KEYS.stats]: mine });
    importMoved(importHash({ [STORAGE_KEYS.stats]: STATS, [STORAGE_KEYS.learn]: LEARN }), storage);
    expect(storage.read(STORAGE_KEYS.stats)).toEqual(mine);
    expect(storage.read(STORAGE_KEYS.learn)).toEqual(LEARN);
  });

  it('drops bad data but still goes on', () => {
    const cases = [
      `#${IMPORT_ROUTE}?d=%7Bnot-json&next=%2Fstats`,
      importHash([1, 2], '/stats'),
      importHash('text', '/stats'),
      importHash(
        { [STORAGE_KEYS.stats]: [1], [STORAGE_KEYS.learn]: 'x', other: { a: 1 } },
        '/stats',
      ),
      importHash({ [STORAGE_KEYS.stats]: { pad: 'x'.repeat(MAX_DATA_LENGTH) } }, '/stats'),
    ];
    for (const hash of cases) {
      const { storage, data } = storageWith();
      expect(importMoved(hash, storage)).toBe('#/stats');
      expect(data.size).toBe(0);
    }
  });

  it('only goes on to an app route, never back into the import', () => {
    const { storage } = storageWith();
    const go = (next: string | null) => {
      const params = new URLSearchParams(next === null ? {} : { next });
      return importMoved(`#${IMPORT_ROUTE}?${params.toString()}`, storage);
    };
    expect(go(null)).toBe('#/');
    expect(go('')).toBe('#/');
    expect(go('https://evil.example/')).toBe('#/');
    expect(go('/import?d=%7B%7D')).toBe('#/');
    expect(go('/settings')).toBe('#/settings');
    expect(importMoved(`#${IMPORT_ROUTE}`, storage)).toBe('#/');
  });

  it('goes on even when storage is blocked', () => {
    const { storage } = storageWith({}, true);
    expect(importMoved(importHash({ [STORAGE_KEYS.stats]: STATS }, '/stats'), storage)).toBe(
      '#/stats',
    );
  });
});
