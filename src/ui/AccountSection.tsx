// The account section at the bottom of the settings page (SPEC §7.6, TASKS M42): log in with Google
// (never needed to play), who is logged in, log out, delete the account. Not shown on sites the API
// does not accept. Asks the API when the section opens (a logged-in device has asked at start-up,
// M44). Settings and guide progress follow the account (accountSync.ts). The contest nickname is
// changed here too (M46).

import { useEffect, useState } from 'react';
import type { AccountNotice } from '../game/account';
import type { Messages } from '../i18n';
import { NicknameForm } from './contest/NicknameForm';
import { accountStore, useAccount, useAccountSync, usePrivacyHref, useT } from './gameStore';

const BUTTON =
  'rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none disabled:opacity-60';

function noticeText(t: Messages['account'], notice: AccountNotice): string {
  switch (notice.kind) {
    case 'loginError':
      return t.loginError[notice.error];
    case 'loggedOut':
      return t.loggedOut;
    case 'deleted':
      return t.deleted;
    case 'actionFailed':
      return t.actionFailed;
  }
}

/** "Delete account", pressed twice like "clear stats"; disarms itself after a few seconds. */
function DeleteButton({ busy }: { busy: boolean }) {
  const t = useT().account;
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(id);
  }, [armed]);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        if (armed) void accountStore.getState().deleteAccount();
        setArmed(!armed);
      }}
      className={`rounded-lg px-4 py-2 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none disabled:opacity-60 ${
        armed ? 'bg-red-600 font-semibold hover:bg-red-500' : 'bg-white/10 hover:bg-white/20'
      }`}
    >
      {armed ? t.deleteArmed : t.deleteAccount}
    </button>
  );
}

export function AccountSection() {
  const t = useT();
  const a = t.account;
  const status = useAccount((s) => s.status);
  const user = useAccount((s) => s.user);
  const notice = useAccount((s) => s.notice);
  const busy = useAccount((s) => s.busy);
  const privacyHref = usePrivacyHref();
  const sync = useAccountSync();

  useEffect(() => {
    void accountStore.getState().load();
  }, []);

  if (status === 'off') return null;
  const isError = notice?.kind === 'loginError' || notice?.kind === 'actionFailed';

  return (
    <section
      aria-labelledby="account-title"
      data-testid="account"
      data-status={status}
      className="flex flex-col gap-3 rounded-2xl bg-black/25 p-4"
    >
      <h2 id="account-title" className="text-sm font-semibold tracking-wide text-amber-200">
        {a.title}
      </h2>
      {notice && (
        <p
          role={isError ? 'alert' : 'status'}
          data-testid="account-notice"
          className={`rounded-lg px-3 py-2 text-sm ${isError ? 'bg-red-900/60 text-red-100' : 'bg-white/10'}`}
        >
          {noticeText(a, notice)}
        </p>
      )}

      {(status === 'idle' || status === 'loading') && (
        <p className="text-sm text-white/70">{a.loading}</p>
      )}

      {status === 'guest' && (
        <>
          <p className="text-sm text-white/70">{a.guestNote}</p>
          <button
            type="button"
            onClick={() => accountStore.getState().login()}
            className="self-start rounded-lg bg-white px-4 py-2 font-semibold text-black hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none"
          >
            {a.login}
          </button>
        </>
      )}

      {status === 'user' && user && (
        <>
          <p>
            {a.loggedInAs}{' '}
            <strong data-testid="account-name" className="break-words">
              {user.name}
            </strong>
          </p>
          <p className="text-sm text-white/70">{a.userNote}</p>
          <div className="flex flex-col gap-1" data-testid="account-nickname">
            <p className="text-sm text-white/70">{a.nicknameNote}</p>
            <NicknameForm current={user.nickname} />
          </div>
          {sync === 'failed' && (
            <p
              role="status"
              data-testid="account-sync-failed"
              className="rounded-lg bg-amber-900/50 px-3 py-2 text-sm text-amber-100"
            >
              {a.syncFailed}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void accountStore.getState().logout()}
              className={BUTTON}
            >
              {a.logout}
            </button>
            <DeleteButton busy={busy} />
          </div>
          <p className="text-sm text-white/60">{a.deleteNote}</p>
        </>
      )}

      {status === 'offline' && (
        <>
          <p className="text-sm text-white/70">{a.offline}</p>
          <button
            type="button"
            onClick={() => void accountStore.getState().load(true)}
            className={`${BUTTON} self-start`}
          >
            {t.common.retry}
          </button>
        </>
      )}

      <a
        href={privacyHref}
        target="_blank"
        rel="noopener"
        className="self-start text-sm text-white/70 underline hover:text-white"
      >
        {t.common.privacy}
      </a>
    </section>
  );
}
