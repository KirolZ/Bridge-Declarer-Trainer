// The table (SPEC §8): dummy on top, South at the bottom, the defenders left and right and the
// trick in the middle. The player plays South's and dummy's cards; the store plays the defenders.
// Practice tools (SPEC §7.2–§7.4, §7.6): hint (H), undo (U), claim, play again, study mode.
// The `?` button opens the guide chapter about the situation in a side panel (SPEC §7.7); beginner
// mode (SPEC §7.8) adds tips at the corner and says why a card cannot be played.
// The weekly contest (SPEC §7.9) plays on the same table with its own store and none of the
// practice tools: no hint, undo, claim, study mode, beginner mode, guide or review.

import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { Card, Seat } from '../../engine';
import {
  completedTricks,
  currentTrick,
  illegalReason,
  legalPlays,
  remainingHands,
  sameCard,
  toPlay,
  totalTricks,
  tricksNeeded,
  tricksWon,
} from '../../engine';
import { coachTips, guideChapterFor } from '../../game/coach';
import type { PlayStore, PlayStoreState } from '../../game/playStore';
import { canUndo, isHandOver, isPlayerTurn, tricksLeft } from '../../game/playStore';
import { reviewHand } from '../../game/review';
import { DealingOverlay } from '../DealingOverlay';
import {
  gameStore,
  learnStore,
  updateSettings,
  useDealNew,
  useLearn,
  useSettings,
  useT,
} from '../gameStore';
import { GuidePanel } from '../learn/GuidePanel';
import { ActionBar } from './ActionBar';
import { AuctionPanel, AuctionSheet, AuctionTable, AuctionTop } from './AuctionTable';
import { useAuctionInfo } from './auctionInfo';
import { SIDE_SCREEN, TOP_SCREEN, useMediaQuery } from '../useMediaQuery';
import { ClaimDialog } from './ClaimDialog';
import { CoachTipView } from './CoachTip';
import { useCardPick } from './cardPick';
import type { BlockedHandler, CardMode, PlayHandler } from './hands';
import { DummyHand, FaceDownRow, FannedHand, HiddenHand, OpenHand } from './hands';
import { InfoBar } from './InfoBar';
import { SEAT_NAME } from './labels';
import type { ReviewStatus, TableExit } from './ResultPanel';
import { ResultPanel } from './ResultPanel';
import { ReplayView } from './ReplayView';
import type { PendingPlay } from './TrickArea';
import { TrickArea } from './TrickArea';

type SeatTagProps = { seat: Seat; active: boolean; thinking?: boolean; className?: string };

function SeatTag({ seat, active, thinking, className }: SeatTagProps) {
  const t = useT();
  return (
    <span
      data-seat={seat}
      data-active={active || undefined}
      className={[
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap sm:text-sm',
        active
          ? 'bg-amber-300 text-black shadow-[0_0_12px_rgba(252,211,77,0.7)]'
          : 'bg-black/35 text-white/85',
        className,
      ].join(' ')}
    >
      {t.seatRole[seat]}
      {thinking && (
        <span className="inline-flex gap-0.5" aria-label={t.table.seatThinking}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="size-1 animate-bounce rounded-full bg-current"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </span>
      )}
    </span>
  );
}

/**
 * Keys for the practice tools; ignored while typing or with a modifier held. No `onUndo`: U does
 * nothing (undo is for beginner mode only, M22).
 */
function useShortcuts(
  enabled: boolean,
  onHint?: () => void,
  onUndo?: () => void,
  onAuction?: () => void,
) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')) {
        return;
      }
      // `code` is the physical key, so H / U also work with the Thai keyboard layout.
      if (e.code === 'KeyH' && onHint) onHint();
      else if (e.code === 'KeyU' && onUndo) onUndo();
      else if (e.code === 'KeyA' && onAuction) onAuction();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, onHint, onUndo, onAuction]);
}

function reviewStatus(complete: boolean, failed: boolean): ReviewStatus {
  if (complete) return 'ready';
  return failed ? 'failed' : 'loading';
}

/** The table in the weekly contest (SPEC §7.9). */
export type ContestTable = {
  /** Where the back arrow goes. */
  readonly backTo: string;
  /** Shown over the table: the result, or the cover while the board is hidden. */
  readonly overlay: ReactNode;
};

type PlayTableProps = {
  /** The store that plays the hand (default: the game's). */
  store?: PlayStore;
  /** Set in the contest: no practice tools, no review. */
  contest?: ContestTable;
  /** Outside the contest: the page the hand came from (the answers of a board, M48) — default home. */
  exit?: TableExit;
};

export function PlayTable({ store = gameStore, contest, exit }: PlayTableProps) {
  const state = useStore(store, (s: PlayStoreState) => s);
  const t = useT();
  const practice = contest === undefined;
  const { hand, play, trickPause, botThinking, error, notice, hint, studyMode, epoch, handSerial } =
    state;
  const dealing = state.dealing;
  const dealNew = useDealNew();
  const root = useRef<HTMLDivElement>(null);
  /** The last action came from the keyboard: keep focus on the cards. */
  const keyboard = useRef(false);
  const [claimOpen, setClaimOpen] = useState(false);
  /** Trick on show in the replay (1-based), or null for the summary. */
  const [replayTrick, setReplayTrick] = useState<number | null>(null);
  const [reviewFailed, setReviewFailed] = useState(false);
  /** Bumped by "try again" on a failed review. */
  const [reviewTry, setReviewTry] = useState(0);
  /** Chapter open in the guide panel, or null when closed. */
  const [guide, setGuide] = useState<number | null>(null);
  /** Why the card just clicked cannot be played (beginner mode), for position `at`. */
  const [blocked, setBlocked] = useState<{ at: number; text: string } | null>(null);
  const beginner = useSettings((s) => s.settings.beginnerMode) && practice;
  /** The player opened or closed the auction during hand number `serial`. */
  const [auctionToggle, setAuctionToggle] = useState<{ serial: number; open: boolean } | null>(
    null,
  );
  const dismissedTips = useLearn((s) => s.progress.tips);
  /**
   * Beginner tips read (dismissed) in hand `serial` since none was waiting, for the "2/3" on the
   * tip (M43): counting starts again once every waiting tip is read, and with each new hand.
   */
  const [tipsRead, setTipsRead] = useState({ serial: handSerial, read: 0 });

  const seat = play ? toPlay(play) : null;
  const playerTurn = isPlayerTurn(state);
  const plays = play?.plays.length ?? 0;
  const over = isHandOver(state);
  const pick = useCardPick(playerTurn ? `${epoch}:${plays}` : null, (card, viaKeyboard) => {
    keyboard.current = viaKeyboard;
    store.getState().playCard(card);
  });

  // Post-hand review (SPEC §7.5): fetch any analysis still missing once the hand is over.
  const { analyses, claimed } = state;
  const review = useMemo(
    () => (over && play && practice ? reviewHand(play, analyses, claimed) : null),
    [over, play, analyses, claimed, practice],
  );
  useEffect(() => {
    if (!over || !practice) {
      setReplayTrick(null);
      return;
    }
    let live = true;
    setReviewFailed(false);
    // The store on the table (the game's, or a contest board's answers — M48).
    void store
      .getState()
      .completeReview()
      .then((ok) => {
        if (live && !ok) setReviewFailed(true);
      });
    return () => {
      live = false;
    };
  }, [over, epoch, reviewTry, practice, store]);

  useEffect(() => {
    if (!playerTurn || !keyboard.current) return;
    root.current?.querySelector<HTMLElement>('[data-playable="true"]')?.focus();
  }, [playerTurn, plays, epoch]);

  useEffect(() => {
    if (!hint || !keyboard.current) return;
    root.current?.querySelector<HTMLElement>('[data-hint="true"]')?.focus();
  }, [hint]);

  const onHint = useCallback(() => {
    void store.getState().showHint();
  }, [store]);
  const onUndo = useCallback(() => {
    store.getState().undo();
  }, [store]);
  const onRestart = useCallback(() => store.getState().restart(), [store]);
  // Study mode is a saved setting; the store follows it (see gameStore.ts).
  const onStudyMode = useCallback((on: boolean) => updateSettings({ studyMode: on }), []);
  const onKeyHint = useCallback(() => {
    keyboard.current = true;
    onHint();
  }, [onHint]);
  const onKeyUndo = useCallback(() => {
    keyboard.current = true;
    onUndo();
  }, [onUndo]);
  const onPlayFrom = useCallback(
    (trick: number) => {
      store.getState().rewindTo((trick - 1) * 4);
    },
    [store],
  );
  const onCloseReplay = useCallback(() => setReplayTrick(null), []);
  const onCloseGuide = useCallback(() => setGuide(null), []);
  const onDismissTip = useCallback(
    (id: string) => {
      setTipsRead((r) => ({ serial: handSerial, read: r.serial === handSerial ? r.read + 1 : 1 }));
      learnStore.getState().dismissTip(id);
    },
    [handSerial],
  );
  // The auction (M33): with room beside the table, a panel there that is always open; otherwise one
  // line above the table and a sheet the player opens (never on its own, so the table keeps its
  // room). The sheet stays as the player left it until the hand ends.
  // A tall screen without that room (M37): always open above the table.
  const side = useMediaQuery(SIDE_SCREEN);
  const top = useMediaQuery(TOP_SCREEN);
  const sheet = !side && !top;
  const auctionOpen = auctionToggle?.serial === handSerial && auctionToggle.open;
  const dummyUp = plays > 0 || studyMode;
  const auctionInfo = useAuctionInfo(hand, dummyUp);
  const onToggleAuction = useCallback(
    () => setAuctionToggle({ serial: handSerial, open: !auctionOpen }),
    [handSerial, auctionOpen],
  );
  useShortcuts(
    !claimOpen && !dealing && replayTrick === null && guide === null,
    practice ? onKeyHint : undefined,
    beginner ? onKeyUndo : undefined,
    hand?.auction && !over && sheet ? onToggleAuction : undefined,
  );

  if (!hand || !play) return null;

  const done = completedTricks(play);
  const total = totalTricks(play);
  const shown = trickPause ? done.at(-1) : undefined;
  const trickPlays = shown ? shown.plays : currentTrick(play);
  const trickNumber = Math.min(done.length + (trickPause ? 0 : 1), total);
  const legal = playerTurn ? legalPlays(play) : [];
  const hands = remainingHands(play);
  const trump = play.contract.strain;
  const last = play.plays.at(-1);
  const won = tricksWon(play);
  const needed = tricksNeeded(play.contract);
  const liveHint = playerTurn && hint?.at === plays ? hint : null;

  const modeOf =
    (owner: Seat) =>
    (card: Card): CardMode => {
      if (!playerTurn || seat !== owner) return 'idle';
      return legal.some((c) => sameCard(c, card)) ? 'playable' : 'illegal';
    };
  const hintOf =
    (owner: Seat) =>
    (card: Card): boolean =>
      liveHint !== null && seat === owner && liveHint.cards.some((c) => sameCard(c, card));
  const onPlay: PlayHandler = pick.onPlay;
  const picked = pick.picked;
  const pending: PendingPlay | null =
    picked && seat ? { seat, card: picked, onConfirm: pick.confirm } : null;
  // Beginner mode: say why the card cannot be played now (SPEC §7.8).
  const onBlocked: BlockedHandler | undefined = beginner
    ? (card) => {
        if (trickPause || over || !seat) return;
        let text: string;
        if (!playerTurn) text = t.table.waitFor(seat);
        else {
          const reason = illegalReason(play, card);
          if (!reason) return;
          text = t.illegal(reason, hands.N.some((c) => sameCard(c, card)) ? 'N' : 'S');
        }
        setBlocked({ at: plays, text });
      }
    : undefined;
  const blockedText = blocked?.at === plays ? blocked.text : null;
  const tips = beginner && !over ? coachTips(play, dismissedTips, hand.auction) : [];
  const tip = tips[0] ?? null;
  // Nothing waiting, or a new hand: the next tip is "1/…" again (adjusting state while rendering,
  // the React way to reset it from what changed).
  if (tipsRead.read !== 0 && (tips.length === 0 || tipsRead.serial !== handSerial)) {
    setTipsRead({ serial: handSerial, read: 0 });
  }
  const tipCount = tipsRead.serial === handSerial ? tipsRead.read : 0;
  const active = (s: Seat) => !trickPause && !over && seat === s;

  let status = '';
  if (over) status = '';
  else if (error) status = t.storeMessage(error);
  else if (shown?.winner) status = t.table.wonTrick(shown.winner);
  else if (blockedText) status = blockedText;
  else if (state.syncing && !botThinking) status = t.table.saving;
  else if (picked) status = t.table.confirmStatus(t.cardName(picked));
  else if (liveHint) status = t.table.hintStatus(liveHint.tricks, needed);
  else if (seat === 'N') status = t.table.dummyTurn;
  else if (seat === 'S') status = t.table.yourTurn;
  else if (seat) status = t.table.botThinking(seat);

  const defender = (s: 'W' | 'E') =>
    studyMode ? (
      <OpenHand cards={hands[s]} trump={trump} label={SEAT_NAME[s]} />
    ) : (
      <HiddenHand count={hands[s].length} label={SEAT_NAME[s]} />
    );

  return (
    <div ref={root} className="flex min-h-full flex-col">
      <InfoBar
        contract={play.contract}
        vulnerability={hand.vulnerability}
        won={won}
        trickNumber={trickNumber}
        totalTricks={total}
        backTo={contest?.backTo ?? exit?.to}
        actions={
          practice && (
            <ActionBar
              canHint={playerTurn}
              hintLoading={state.hintLoading}
              hintsUsed={state.hintsUsed}
              showUndo={beginner}
              canUndo={canUndo(state)}
              canClaim={playerTurn && !state.claimChecking}
              studyMode={studyMode}
              onHint={onHint}
              onUndo={onUndo}
              onClaim={() => setClaimOpen(true)}
              onGuide={() => setGuide(guideChapterFor(play, over))}
              onRestart={onRestart}
              onNewHand={() => void dealNew()}
              onStudyMode={onStudyMode}
            />
          )
        }
      />
      {notice && (
        <div
          className="flex items-start gap-2 bg-amber-300 px-3 py-2 text-sm text-black"
          role="status"
        >
          <span className="flex-1">{t.storeMessage(notice)}</span>
          <button
            type="button"
            onClick={() => store.getState().dismissNotice()}
            className="rounded px-2 font-semibold hover:bg-black/10"
          >
            {t.common.close}
          </button>
        </div>
      )}

      {hand.auction && auctionInfo && top && (
        <AuctionTop
          key={`top${state.handSerial}`}
          auction={hand.auction}
          vulnerability={hand.vulnerability}
          info={auctionInfo}
        />
      )}
      {hand.auction && auctionInfo && sheet && (
        <AuctionTable
          key={`table${state.handSerial}`}
          auction={hand.auction}
          vulnerability={hand.vulnerability}
          info={auctionInfo}
          open={false}
          onToggle={onToggleAuction}
        />
      )}
      {hand.auction && auctionInfo && sheet && auctionOpen && (
        <AuctionSheet
          key={`sheet${state.handSerial}`}
          auction={hand.auction}
          vulnerability={hand.vulnerability}
          info={auctionInfo}
          onClose={onToggleAuction}
        />
      )}

      <main className="flex flex-1 flex-col p-2 sm:p-4 xl:flex-row xl:justify-center xl:gap-4">
        {hand.auction && auctionInfo && side && (
          <AuctionPanel
            key={`panel${state.handSerial}`}
            auction={hand.auction}
            vulnerability={hand.vulnerability}
            info={auctionInfo}
          />
        )}
        <div
          className="table-felt relative mx-auto flex w-full max-w-4xl flex-1 flex-col xl:mx-0"
          onClick={pick.onTableClick}
          style={{ containerType: 'inline-size' }}
        >
          <CoachTipView
            tip={tip}
            contract={play.contract}
            totalTricks={total}
            onDismiss={onDismissTip}
            position={{ n: tipCount + 1, total: tipCount + tips.length }}
            bidding={
              hand.auction && auctionInfo
                ? { auction: hand.auction, meanings: auctionInfo.meanings }
                : undefined
            }
          />
          <div className="table-cards play-cards flex flex-1 flex-col justify-between gap-2 p-2 sm:gap-3 sm:p-4">
            <section
              aria-label="North (dummy)"
              data-turn={active('N') || undefined}
              className={[
                'relative flex flex-col items-center gap-1.5 rounded-2xl p-1.5 transition-colors',
                active('N') && 'bg-amber-300/10 ring-2 ring-amber-300',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {/* Wider screens: name tags in the corner, to save height. */}
              <SeatTag seat="N" active={active('N')} className="sm:absolute sm:top-2 sm:left-3" />
              {dummyUp ? (
                <DummyHand
                  cards={hands.N}
                  trump={trump}
                  modeOf={modeOf('N')}
                  hintOf={hintOf('N')}
                  picked={picked}
                  onPlay={onPlay}
                  onBlocked={onBlocked}
                />
              ) : (
                <FaceDownRow count={hands.N.length} />
              )}
            </section>

            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-1">
              <section aria-label="West" className="flex flex-col items-center gap-1.5">
                <SeatTag seat="W" active={active('W')} thinking={active('W') && botThinking} />
                {defender('W')}
              </section>
              <div className="flex justify-center">
                {/* Remounted on undo / restart so rewound cards don't animate. */}
                <TrickArea
                  key={epoch}
                  trickNumber={trickNumber}
                  plays={trickPlays}
                  winner={shown?.winner ?? null}
                  gatherTo={done.at(-1)?.winner ?? null}
                  pending={pending}
                />
              </div>
              <section aria-label="East" className="flex flex-col items-center gap-1.5">
                <SeatTag seat="E" active={active('E')} thinking={active('E') && botThinking} />
                {defender('E')}
              </section>
            </div>

            <section
              aria-label={t.seatRole.S}
              data-turn={active('S') || undefined}
              className={[
                'relative flex flex-col items-center gap-1.5 rounded-2xl p-1.5 transition-colors',
                active('S') && 'bg-amber-300/10 ring-2 ring-amber-300',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <p
                className={`min-h-5 text-center text-sm ${
                  blockedText && status === blockedText
                    ? 'font-semibold text-amber-200'
                    : picked
                      ? 'font-semibold text-amber-100'
                      : liveHint
                        ? 'font-semibold text-emerald-200'
                        : 'text-white/90'
                }`}
                data-testid="status"
                aria-live="polite"
              >
                {status}
                {error && (
                  <button
                    type="button"
                    onClick={() => store.getState().retry()}
                    className="ml-2 rounded bg-white/15 px-2 py-0.5 hover:bg-white/25"
                  >
                    {t.common.retry}
                  </button>
                )}
              </p>
              <FannedHand
                cards={hands.S}
                trump={trump}
                modeOf={modeOf('S')}
                hintOf={hintOf('S')}
                picked={picked}
                onPlay={onPlay}
                onBlocked={onBlocked}
              />
              <SeatTag seat="S" active={active('S')} className="sm:absolute sm:top-2 sm:left-3" />
            </section>
          </div>
        </div>
      </main>

      <p className="sr-only" aria-live="polite">
        {last ? t.table.played(last.seat, t.cardName(last.card)) : ''}
      </p>
      {practice && claimOpen && playerTurn && (
        <ClaimDialog
          left={tricksLeft(play)}
          won={won.NS}
          needed={needed}
          checking={state.claimChecking}
          onClaim={(n) => store.getState().claim(n)}
          onClose={() => setClaimOpen(false)}
        />
      )}
      {review && replayTrick === null && (
        <ResultPanel
          hand={hand}
          contract={play.contract}
          vulnerability={hand.vulnerability}
          auctionInfo={auctionInfo}
          review={review}
          reviewStatus={reviewStatus(review.complete, reviewFailed)}
          claimed={claimed !== null}
          hintsUsed={state.hintsUsed}
          studied={state.studied}
          beginner={beginner}
          onRetryReview={() => setReviewTry((n) => n + 1)}
          onReplay={setReplayTrick}
          onNewHand={() => void dealNew()}
          exit={exit}
          onRestart={onRestart}
          onUndo={onUndo}
        />
      )}
      {review && replayTrick !== null && (
        <ReplayView
          play={play}
          auction={hand.auction}
          vulnerability={hand.vulnerability}
          auctionInfo={auctionInfo}
          analyses={analyses}
          review={review}
          claimed={claimed}
          trick={replayTrick}
          onTrick={setReplayTrick}
          onClose={onCloseReplay}
          onPlayFrom={onPlayFrom}
        />
      )}
      {contest?.overlay}
      {guide !== null && <GuidePanel chapter={guide} onChapter={setGuide} onClose={onCloseGuide} />}
      <DealingOverlay />
    </div>
  );
}
