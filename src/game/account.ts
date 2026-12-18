// The optional player account on bridge-api (SPEC §7.6, TASKS M42). Logging in is never needed to
// play: it is for the leaderboard to come. The app talks to the API only where the API accepts this
// site (its CORS allowlist), and only once the settings page is opened.
//
// No imports: vite.config.ts reads the API addresses from here for the CSP.

/** The API of the real site, and of `pnpm dev` / `vite preview` on this machine. */
export const PRODUCTION_API = 'https://bridge-api.1cu.dev';
export const LOCAL_API = 'http://localhost:8787';
const PRODUCTION_HOST = 'bridge-trainer.1cu.dev';
/** `pnpm dev` and `vite preview`: the local origins bridge-api's `.dev.vars` allows. */
const LOCAL_PORTS: readonly string[] = ['5173', '4173'];

/**
 * The API this page may use, or null where the API would refuse it (Docker on another host, branch
 * previews on pages.dev): no account there. 127.0.0.1 is left out: it is another site than
 * `localhost`, so the session cookie would not go with the requests.
 */
export function apiBaseFor(location: {
  readonly protocol: string;
  readonly hostname: string;
  readonly port: string;
}): string | null {
  const host = location.hostname.toLowerCase().replace(/\.$/, '');
  if (location.protocol === 'https:' && host === PRODUCTION_HOST && location.port === '')
    return PRODUCTION_API;
  if (location.protocol === 'http:' && host === 'localhost' && LOCAL_PORTS.includes(location.port))
    return LOCAL_API;
  return null;
}

/** Why a login came back without a session (bridge-api SPEC §3; anything else counts as `failed`). */
export type LoginError = 'denied' | 'bad_state' | 'failed';

/**
 * The API sends a failed login back with `?login_error=<code>` before the `#`. Gives the error and
 * the query without it, for `history.replaceState`.
 */
export function takeLoginError(search: string): { error: LoginError | null; search: string } {
  const params = new URLSearchParams(search);
  const code = params.get('login_error');
  if (code === null) return { error: null, search };
  params.delete('login_error');
  const rest = params.toString();
  const error: LoginError = code === 'denied' || code === 'bad_state' ? code : 'failed';
  return { error, search: rest ? `?${rest}` : '' };
}

/** Where the browser goes to log in; Google brings it back to `returnTo` (a full address). */
export function loginUrl(api: string, returnTo: string): string {
  return `${api}/auth/google?return=${encodeURIComponent(returnTo)}`;
}

/** The settings page of this site (where the account section is), without any query. */
export function settingsAddress(location: { readonly origin: string; readonly pathname: string }) {
  return `${location.origin}${location.pathname}#/settings`;
}

export type AccountUser = { readonly id: string; readonly name: string };

/** `off`: no API for this site · `idle`: not asked yet · `offline`: the API did not answer. */
export type AccountStatus = 'off' | 'idle' | 'loading' | 'guest' | 'user' | 'offline';

/** A line above the account section after something happened. */
export type AccountNotice =
  | { readonly kind: 'loginError'; readonly error: LoginError }
  | { readonly kind: 'loggedOut' }
  | { readonly kind: 'deleted' }
  | { readonly kind: 'actionFailed' };

function parseUser(body: unknown): AccountUser | null {
  if (typeof body !== 'object' || body === null || !('user' in body)) return null;
  const user: unknown = body.user;
  if (typeof user !== 'object' || user === null) return null;
  if (!('id' in user) || !('name' in user)) return null;
  const { id, name } = user;
  if (typeof id !== 'string' || typeof name !== 'string') return null;
  return { id, name };
}

export type AccountApi = {
  /** `GET /me`: the player, null when nobody is logged in. Throws when the API cannot be reached. */
  me(): Promise<AccountUser | null>;
  /** `POST /auth/logout`. Throws on failure. */
  logout(): Promise<void>;
  /** `DELETE /me`. Throws on failure; an already-gone session counts as done. */
  deleteAccount(): Promise<void>;
};

/** The API over `fetch`, sending the session cookie (`credentials: 'include'`). */
export function accountApi(base: string, fetcher: typeof fetch = fetch): AccountApi {
  const call = (path: string, method: string) =>
    fetcher(`${base}${path}`, { method, credentials: 'include', cache: 'no-store' });
  return {
    async me() {
      const res = await call('/me', 'GET');
      // Nobody logged in is `{ user: null }` (bridge-api M4); 401 was the answer before that.
      if (res.status === 401) return null;
      if (!res.ok) throw new Error(`GET /me: ${res.status}`);
      const body: unknown = await res.json();
      if (typeof body === 'object' && body !== null && 'user' in body && body.user === null)
        return null;
      const user = parseUser(body);
      if (!user) throw new Error('GET /me: unexpected body');
      return user;
    },
    async logout() {
      const res = await call('/auth/logout', 'POST');
      if (!res.ok) throw new Error(`POST /auth/logout: ${res.status}`);
    },
    async deleteAccount() {
      const res = await call('/me', 'DELETE');
      if (!res.ok && res.status !== 401) throw new Error(`DELETE /me: ${res.status}`);
    },
  };
}
