// Sets the nickname the contest leaderboard shows (SPEC §7.9; bridge-api SPEC §5.3): on the contest
// page before the first board, and in the account section of the settings page.

import { useState } from 'react';
import type { NicknameOutcome } from '../../game/accountStore';
import { accountStore, useT } from '../gameStore';

const INPUT =
  'min-w-0 flex-1 rounded-lg bg-black/30 px-3 py-2 text-white ring-1 ring-white/20 placeholder:text-white/40 focus:ring-2 focus:ring-amber-300 focus:outline-none';

type Props = {
  /** The nickname now, if any (the field starts with it). */
  current: string | null;
  /** After a save went through. */
  onSaved?: () => void;
};

export function NicknameForm({ current, onSaved }: Props) {
  const t = useT().contest;
  const [value, setValue] = useState(current ?? '');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<NicknameOutcome | null>(null);

  const message: Record<NicknameOutcome, string> = {
    ok: t.nicknameSaved,
    taken: t.nicknameTaken,
    bad: t.nicknameBad,
    failed: t.nicknameFailed,
  };

  return (
    <form
      data-testid="nickname-form"
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        void accountStore
          .getState()
          .setNickname(value)
          .then((result) => {
            setBusy(false);
            setOutcome(result);
            if (result !== 'ok') return;
            // As the server keeps it (spaces tidied).
            setValue(accountStore.getState().user?.nickname ?? value);
            onSaved?.();
          });
      }}
    >
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-white/80">{t.nickname}</span>
        <div className="flex flex-wrap gap-2">
          <input
            name="nickname"
            value={value}
            maxLength={60}
            autoComplete="nickname"
            required
            onChange={(e) => {
              setValue(e.target.value);
              setOutcome(null);
            }}
            className={INPUT}
          />
          <button
            type="submit"
            disabled={busy || value.trim() === ''}
            className="rounded-lg bg-amber-400 px-4 py-2 font-semibold text-black hover:bg-amber-300 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
          >
            {t.nicknameSave}
          </button>
        </div>
      </label>
      {outcome && (
        <p
          role={outcome === 'ok' ? 'status' : 'alert'}
          data-testid="nickname-outcome"
          data-outcome={outcome}
          className={`text-sm ${outcome === 'ok' ? 'text-emerald-200' : 'text-red-200'}`}
        >
          {message[outcome]}
        </p>
      )}
    </form>
  );
}
