// Thai text of every screen (SPEC §1): the source dictionary. `en.ts` must have the same shape
// (the `Messages` type), so a missing translation fails the type check. Bridge terms stay in
// English as Thai players say them. The guide's own content (chapters, exercises, glossary) lives
// in src/learn, not here.

import type { Card, IllegalReason, Seat, Suit, SuitOrder, Vulnerability } from '../engine';
import { SUIT_INFO, rankLabel } from '../engine';
import type { LoginError } from '../game/account';
import type { StoreMessage } from '../game/playStore';
import type { BotSpeed, CardPlay, ContractType, Difficulty } from '../game/settings';
import type { Forcing, MeaningName } from '../bidding';

type Option = { readonly label: string; readonly note?: string };

const SEAT: Readonly<Record<Seat, string>> = { N: 'North', E: 'East', S: 'South', W: 'West' };

const CONTRACT_TYPE: Readonly<Record<ContractType, string>> = {
  any: 'อะไรก็ได้',
  gameUp: 'game ขึ้นไป',
  slam: 'slam',
  nt: 'NT เท่านั้น',
  suit: 'suit เท่านั้น',
  noSlam: 'partscore / game',
};

const BEGINNER_ON = 'โหมดมือใหม่เปิดอยู่';

export const th = {
  common: {
    back: 'กลับ',
    backHome: 'กลับหน้าแรก',
    home: 'หน้าแรก',
    cancel: 'ยกเลิก',
    retry: 'ลองใหม่',
    close: 'ปิด',
    settings: 'ตั้งค่า',
    stats: 'สถิติ',
    guide: 'คู่มือ',
    language: 'ภาษา',
    /** `what` cannot be saved (blocked storage, SPEC §7.6). */
    notSaved: (what: string) =>
      `เบราว์เซอร์นี้ไม่ให้บันทึกข้อมูล — ${what}ใช้ได้ตามปกติ แต่จะหายเมื่อปิดหรือรีเฟรชหน้า`,
    notFound: 'ไม่พบหน้านี้',
    privacy: 'นโยบายความเป็นส่วนตัว',
    badHandLink: 'ลิงก์มือไพ่ไม่ถูกต้อง',
  },

  /** Seat with its role, e.g. "North (dummy)". */
  seatRole: { N: 'North (dummy)', E: 'East', S: 'South (คุณ)', W: 'West' } as Readonly<
    Record<Seat, string>
  >,
  suitName: {
    S: SUIT_INFO.S.thaiName,
    H: SUIT_INFO.H.thaiName,
    D: SUIT_INFO.D.thaiName,
    C: SUIT_INFO.C.thaiName,
  } as Readonly<Record<Suit, string>>,
  /** Spoken name of a card, e.g. "A โพดำ", "10 โพแดง". */
  cardName: (card: Card) => `${rankLabel(card.rank)} ${SUIT_INFO[card.suit].thaiName}`,
  /** "♠K, ♠Q หรือ ♥2": the word before the last card of a list. */
  or: ' หรือ ',
  /**
   * Why a card cannot be played, e.g. "ต้องลง ♥ เพราะยังมี ♥ อยู่". With the seat of the card's
   * hand (the table, SPEC §7.8): "…เพราะคุณยังมี ♥ อยู่", or for dummy "…เพราะ dummy ยังมี…".
   */
  illegal: (reason: IllegalReason, owner?: Seat): string => {
    switch (reason.code) {
      case 'must-follow-suit': {
        const s = SUIT_INFO[reason.suit].symbol;
        const who = owner === 'S' ? 'คุณ' : owner === 'N' ? ' dummy ' : '';
        return `ต้องลง ${s} เพราะ${who}ยังมี ${s} อยู่`;
      }
      case 'not-in-hand':
        if (reason.seat === 'N') return 'ตอนนี้ถึงตา dummy — กดไพ่ของ North ด้านบน';
        if (reason.seat === 'S') return 'ตอนนี้ถึงตาคุณ — กดไพ่จากมือ South ด้านล่าง';
        return `ไม่ใช่ไพ่ของ ${SEAT[reason.seat]}`;
      case 'hand-complete':
        return 'เล่นครบทุก trick แล้ว';
    }
  },
  vulnerability: { none: 'ไม่มีฝ่ายไหน vul', ns: 'NS vul' } as Readonly<
    Record<Vulnerability, string>
  >,
  contractType: CONTRACT_TYPE,
  /** Errors and notices of the play store. */
  storeMessage: (m: StoreMessage): string => {
    switch (m.kind) {
      case 'botFailed':
        return `บอทคิดไม่สำเร็จ (${m.detail})`;
      case 'hintFailed':
        return `คำใบ้ไม่สำเร็จ (${m.detail})`;
      case 'claimFailed':
        return `ตรวจ claim ไม่สำเร็จ (${m.detail})`;
      case 'dealFailed':
        return `แจกไพ่ไม่สำเร็จ (${m.detail})`;
      case 'syncFailed':
        return 'บันทึกไพ่ที่ลงไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วกดลองใหม่';
      case 'dealRelaxed':
        return (
          `หามือแบบ "${CONTRACT_TYPE[m.wanted]}" ไม่เจอใน 30 มือ ` +
          `เลยแจกแบบ "${CONTRACT_TYPE[m.got]}" แทน`
        );
      case 'dealNoAuction':
        return 'หาบอร์ดที่มีการประมูลตามตั้งค่าไม่เจอ มือนี้เลยแจกแบบไม่มีการประมูล';
    }
  },

  home: {
    tagline: 'ฝึกเดินไพ่ฝั่ง declarer กับบอทที่เห็นไพ่ทุกมือ',
    welcomeTitle: 'เคยเล่น bridge ไหม?',
    welcomeNew: 'ยังไม่เคย',
    welcomeNewNote: 'เริ่มจากคู่มือ + โหมดมือใหม่',
    welcomeKnown: 'เคยเล่นแล้ว',
    welcomeKnownNote: 'เริ่มเล่นเลย',
    welcomeLater: 'เปลี่ยนใจได้ทุกเมื่อ: คู่มืออยู่ที่หน้านี้ โหมดมือใหม่อยู่ในตั้งค่า',
    play: 'เริ่มเล่น',
    mainMenu: 'เมนูหลัก',
    bjj: 'Bridge-Jing-Jing: เล่น bridge ออนไลน์กับเพื่อน (เปิดแท็บใหม่)',
    chapters: (read: number, total: number) => `${read}/${total} บท`,
    creditsBy: 'โดย Bo Haglund, Soren Hein และคณะ',
    testSiteNotice: 'นี่เป็นเว็บทดสอบ ที่อยู่เว็บอาจเปลี่ยนในอนาคต',
    testSiteDismiss: 'ปิดประกาศ',
    feedbackOpen: 'ติดต่อ',
    feedbackTitle: 'แจ้งปัญหา / ข้อเสนอแนะ',
    feedbackNote: 'เจอบั๊ก หรืออยากให้เพิ่มอะไร ส่งมาได้เลย',
    feedbackEmail: 'อีเมลผู้พัฒนา',
    feedbackCopy: 'คัดลอก',
    feedbackCopied: '✓ คัดลอกแล้ว',
    feedbackCopiedStatus: 'คัดลอกที่อยู่อีเมลแล้ว',
    feedbackCopyFailed: 'คัดลอกไม่ได้ เลือกข้อความไว้ให้แล้ว กดคัดลอกเองได้เลย',
    feedbackSend: 'ส่งอีเมล',
    feedbackSubject: 'Bridge Declarer Trainer: แจ้งปัญหา / ข้อเสนอแนะ',
    feedbackIntro:
      'เล่าปัญหาหรือข้อเสนอแนะตรงนี้ (ถ้าเป็นบั๊ก บอกด้วยว่ากดอะไรก่อนเกิด และแนบภาพหน้าจอได้):',
  },

  dealing: 'กำลังแจกไพ่...',

  settings: {
    notSavedWhat: 'ตั้งค่า',
    beginner: 'โหมดมือใหม่',
    beginnerNote:
      'contract ง่าย (มีเผื่อ ไม่มี slam), บอทเล่นช้า, บอกเหตุผลเมื่อกดใบที่ลงไม่ได้, ข้อความแนะนำบนโต๊ะ และหน้าสรุปอธิบายแต้มทีละส่วน',
    /** A setting decided by beginner mode: why it is locked. */
    locked: (why: string) => `${BEGINNER_ON}: ${why}`,
    dealSection: 'การแจกไพ่ (มีผลตั้งแต่มือถัดไป)',
    showAuction: 'แสดงการประมูล',
    showAuctionNote:
      'contract มาจากการประมูลที่ระบบประมูลให้ดู (คุณไม่ต้องประมูลเอง) ใช้เดาไพ่ของฝั่งป้องกันได้ — ปิด: ระบบเลือก contract จากผลวิเคราะห์ double dummy โดยไม่มีการประมูล',
    contractType: 'ประเภท contract',
    contractTypeLocked: 'partscore หรือ game เท่านั้น ไม่มี slam',
    difficulty: 'ความยาก',
    difficultyLocked: 'ใช้แบบมีเผื่อเสมอ',
    difficultyOptions: {
      exact: { label: 'พอดี', note: 'contract ทำได้พอดี ไม่มี trick เหลือ ต้องเล่นแม่นทุกใบ' },
      cushion: {
        label: 'มีเผื่อ',
        note: 'contract ทำได้เกินอย่างน้อย 1 trick (ถ้าเป็นไปได้) พลาดได้ 1 trick',
      },
    } as Readonly<Record<Difficulty, Option>>,
    vulnerability: 'Vulnerability',
    vulnerabilityOptions: {
      none: { label: 'ไม่ vul' },
      ns: { label: 'NS vul', note: 'ทำได้แต้มสูงขึ้น แต่ขาดก็เสียแต้มมากขึ้น' },
    } as Readonly<Record<Vulnerability, Option>>,
    playSection: 'ระหว่างเล่น',
    cardPlay: 'การลงไพ่',
    cardPlayOptions: {
      tap: { label: 'แตะแล้วลงเลย', note: 'แตะไพ่ครั้งเดียว ไพ่ลงทันที' },
      confirm: {
        label: 'แตะเลือก แล้วยืนยัน',
        note: 'แตะครั้งแรก ไพ่จะไปรอกลางโต๊ะ แล้วแตะไพ่กลางโต๊ะ (หรือใบเดิมซ้ำ) เพื่อลงจริง กันลงผิดใบ — แตะที่อื่นบนโต๊ะหรือกด Esc เพื่อยกเลิก',
      },
    } as Readonly<Record<CardPlay, Option>>,
    botSpeed: 'ความเร็วบอท',
    botSpeedLocked: 'บอทเล่นช้า',
    botSpeedOptions: { slow: 'ช้า', normal: 'ปกติ', fast: 'เร็ว' } as Readonly<
      Record<BotSpeed, string>
    >,
    suitOrder: 'การเรียงดอก',
    suitOrderOptions: {
      alternate: { label: 'สลับดำ-แดง', note: 'trump ขึ้นก่อน แบบที่ dummy วางบนโต๊ะจริง' },
      rank: { label: '♠ ♥ ♦ ♣', note: 'ลำดับเดิมตลอด ไม่ขึ้นกับ contract' },
    } as Readonly<Record<SuitOrder, Option>>,
    study: 'โหมดศึกษา',
    studyNote: 'เปิดไพ่ทุกมือระหว่างเล่น — มือที่เปิดโหมดนี้ตอนไหนก็ตามไม่นับสถิติ',
    saved: 'บันทึกให้อัตโนมัติทุกครั้งที่เปลี่ยน',
    notSaved: 'เปลี่ยนแล้วมีผลทันที',
  },

  /** The account section of the settings page (TASKS M42). */
  account: {
    title: 'บัญชี',
    loading: 'กำลังโหลด…',
    guestNote:
      'ไม่ต้องเข้าสู่ระบบก็เล่นได้ทุกอย่าง — เข้าสู่ระบบแล้วการตั้งค่าและความคืบหน้าคู่มือจะตามไปทุกเครื่องที่ใช้บัญชีเดียวกัน (และใช้เข้าแข่งรายสัปดาห์) ใช้แค่ชื่อในบัญชี Google ของคุณ ไม่ขออีเมล',
    login: 'เข้าสู่ระบบด้วย Google',
    loggedInAs: 'เข้าสู่ระบบเป็น',
    userNote:
      'การตั้งค่าและความคืบหน้าคู่มือผูกกับบัญชีนี้ — เข้าสู่ระบบที่เครื่องอื่นก็ได้ค่าเดียวกัน ส่วนสถิติยังเก็บในเบราว์เซอร์นี้เท่านั้น',
    syncFailed:
      'บันทึกขึ้นบัญชีไม่สำเร็จ — ค่าในเครื่องนี้ยังอยู่ครบ จะส่งให้อีกครั้งเมื่อเปลี่ยนค่าหรือเปิดเว็บครั้งหน้า',
    nicknameNote:
      'ชื่อเล่นในการแข่งรายสัปดาห์ — ตารางอันดับแสดงชื่อนี้ต่อทุกคน (ไม่แสดงชื่อจาก Google)',
    logout: 'ออกจากระบบ',
    deleteAccount: 'ลบบัญชี',
    deleteArmed: 'กดอีกครั้งเพื่อลบบัญชีถาวร',
    deleteNote:
      'ลบชื่อ ชื่อเล่น การเล่นในการแข่ง การตั้งค่า และความคืบหน้าคู่มือที่ผูกกับบัญชีออกจากเซิร์ฟเวอร์ทันที กู้คืนไม่ได้ — ข้อมูลในเบราว์เซอร์นี้ไม่หาย',
    offline: 'ติดต่อเซิร์ฟเวอร์บัญชีไม่ได้ตอนนี้ — เล่นได้ตามปกติ',
    loginError: {
      denied: 'ยกเลิกการเข้าสู่ระบบแล้ว',
      bad_state: 'เข้าสู่ระบบไม่สำเร็จ (ใช้เวลานานเกินไปหรือเริ่มจากหน้าอื่น) ลองใหม่อีกครั้ง',
      failed: 'เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง',
    } as Readonly<Record<LoginError, string>>,
    loggedOut: 'ออกจากระบบแล้ว',
    deleted: 'ลบบัญชีแล้ว',
    actionFailed: 'ทำไม่สำเร็จ ติดต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง',
  },

  stats: {
    notSavedWhat: 'สถิติ',
    empty: 'ยังไม่มีสถิติ — เล่นให้จบสักมือก่อน',
    kind: 'ประเภท',
    hands: 'มือ',
    made: 'ทำได้',
    lost: 'เสีย trick',
    hints: 'คำใบ้',
    perHand: '/มือ',
    all: 'ทั้งหมด',
    suit: 'suit',
    note: '"เสีย trick" นับเทียบกับการเล่นที่ดีที่สุด (double dummy) ตามหน้าวิเคราะห์หลังจบมือ · นับครั้งแรกที่เล่นจบของแต่ละมือ ส่วนการย้อนหรือเล่นมือเดิมซ้ำไม่นับเพิ่ม · มือที่เปิดโหมดศึกษาไม่นับ',
    reset: 'ล้างสถิติ',
    resetArmed: 'กดอีกครั้งเพื่อล้างสถิติทั้งหมด',
  },

  table: {
    tools: 'เครื่องมือฝึก',
    hint: 'คำใบ้',
    hintUsed: (n: number) => `คำใบ้ (ใช้ไปแล้ว ${n} ครั้ง)`,
    thinking: 'กำลังคิด…',
    undo: 'ย้อน',
    guideHere: 'คู่มือบทที่เกี่ยวกับตอนนี้',
    menu: 'เมนู',
    restart: 'เล่นมือนี้ใหม่',
    newDeal: 'แจกไพ่ใหม่',
    studyMode: 'โหมดศึกษา (เปิดไพ่ทุกมือ)',
    byDeclarer: 'โดย South',
    needed: (n: number) => `ต้องได้ ${n} trick`,
    seatThinking: 'กำลังคิด',
    waitFor: (seat: Seat) => `รอ ${SEAT[seat]} ลงก่อน`,
    wonTrick: (seat: Seat) => `${SEAT[seat]} กิน trick นี้`,
    confirmStatus: (card: string) => `แตะไพ่กลางโต๊ะ หรือกด ${card} อีกครั้งเพื่อลง`,
    hintStatus: (tricks: number, needed: number) =>
      `คำใบ้: ใบที่ยกขึ้นยังทำได้ ${tricks} trick${tricks < needed ? ` — ไม่พอแล้ว (ต้องได้ ${needed})` : ''}`,
    dummyTurn: 'ถึงตา dummy — กดไพ่ของ North ด้านบน',
    yourTurn: 'ถึงตาคุณ — ลงไพ่จากมือ South',
    botThinking: (seat: Seat) => `${SEAT[seat]} กำลังคิด…`,
    saving: 'กำลังบันทึกไพ่ที่ลง…',
    played: (seat: Seat, card: string) => `${SEAT[seat]} ลง ${card}`,
    tapToPlay: 'แตะเพื่อลง',
    playCard: (card: string) => `ลง ${card}`,
    trickNumber: (n: number) => `trick ที่ ${n}`,
    cardIllegal: ' (ลงไม่ได้)',
    cardPicked: ' (เลือกอยู่ — กดอีกครั้งเพื่อลง)',
    cardHinted: ' (คำใบ้)',
    cardCount: (n: number) => `${n} ใบ`,
    noCards: 'ไม่มีไพ่',
    dummyFaceDown: (n: number) => `dummy ยังคว่ำอยู่: ${n} ใบ`,
    tip: 'คำแนะนำ',
    gotIt: 'เข้าใจแล้ว',
    /** Where the tip is among those waiting (M43), for screen readers; the screen shows "1/3". */
    tipCount: (n: number, total: number) => `คำแนะนำที่ ${n} จาก ${total}`,
  },

  /** The auction above the table (SPEC §8, M27). Calls are written the same in both languages. */
  auction: {
    title: 'การประมูล',
    show: 'ดูการประมูล',
    hide: 'ซ่อน',
    dealer: (seat: Seat) => `แจก: ${SEAT[seat]}`,
    pass: 'Pass',
    double: 'X',
    redouble: 'XX',
    vulnerableSeat: 'vul',
  },

  /**
   * The meaning of a call and what the defenders hold (SPEC §6.5, §8 — M31), in guide markup:
   * `[[term]]` opens the glossary, `{H}` is a suit symbol.
   */
  meaning: {
    name: {
      opening: '[[opening|เปิดประมูล]]',
      strongTwoClubs: 'เปิด 2{C} มือแรงมาก',
      weakTwo: '[[weak-two|weak two]]',
      preempt: '[[preempt]]',
      raise: '[[raise]] ดอกของคู่',
      preference: 'กลับไปดอกของคู่',
      limitRaise: '[[raise|limit raise]] (ชวนไป game)',
      preemptiveRaise: '[[raise]] ข้ามระดับแบบ [[preempt]]',
      newSuit: 'ดอกใหม่',
      twoOverOne: '[[two-over-one|2/1]] ดอกใหม่ระดับ 2',
      jumpShift: '[[jump-shift|jump shift]]',
      reverse: '[[reverse]]',
      rebid: '[[rebid]] ดอกเดิม',
      notrump: '[[nt|NT]]',
      stayman: '[[stayman|Stayman]] ถามว่ามี {H} หรือ {S} 4 ใบไหม',
      staymanReply: 'ตอบ [[stayman|Stayman]]',
      transfer: '[[transfer]] ให้คู่ประมูลดอกถัดไป',
      transferAccept: 'รับ [[transfer]]',
      waiting: 'ตอบรอดูมือ',
      blackwood: '[[blackwood|Blackwood]] ถามจำนวน A',
      aceReply: 'ตอบจำนวน A',
      invite: 'ชวนคู่ไปต่อ',
      game: '[[game]]',
      slam: '[[slam]]',
      signoff: 'หยุดที่นี่',
      overcall: '[[overcall]]',
      weakJumpOvercall: '[[overcall]] กระโดดแบบมือเบา',
      notrumpOvercall: '[[overcall]] [[nt|NT]]',
      takeoutDouble: '[[takeout-double|takeout double]]',
      advance: 'ตอบคู่ที่แทรกประมูล',
      compete: 'แย่ง [[partscore]]',
      pass: '[[pass|Pass]]',
    } satisfies Record<MeaningName, string>,
    none: 'ระบบไม่มีคำอธิบายของ call นี้',
    hcp: (range: string) => `${range} [[hcp|HCP]]`,
    /** Cards of a suit, from `min` to `max` (null: no limit). */
    cards: (suit: Suit, min: number, max: number | null) =>
      max === 0
        ? `ไม่มี {${suit}}`
        : max === null
          ? `{${suit}} ${min} ใบขึ้นไป`
          : min === max
            ? `{${suit}} ${min} ใบ`
            : min === 0
              ? `{${suit}} ไม่เกิน ${max} ใบ`
              : `{${suit}} ${min}–${max} ใบ`,
    balanced: 'มือ [[balanced]]',
    aces: (counts: readonly number[]) => `A ${counts.join(' หรือ ')} ใบ`,
    stoppers: (suits: readonly Suit[]) =>
      `มี[[stopper|ใบกั้น]]ใน ${suits.map((s) => `{${s}}`).join(' ')}`,
    forcing: { round: 'บังคับคู่ประมูลต่อ', game: 'บังคับถึง [[game]]' } as Record<Forcing, string>,
    artificial: 'ไม่ได้บอกว่ามีดอกที่ประมูล',
    /** The detail line: "2♥ (East) — …" */
    call: (call: string, seat: Seat) => `${call} (${SEAT[seat]})`,
    pick: 'แตะ call เพื่อดูความหมาย',
    inferTitle: 'ฝั่งป้องกันน่าจะมี',
    inferNote: 'จากการประมูล + ไพ่ที่คุณเห็น',
    nothing: 'การประมูลไม่ได้บอกอะไร',
  },

  /** Beginner-mode tips on the table (SPEC §7.8), in guide markup. */
  coach: {
    who: (seat: Seat): string =>
      seat === 'S' ? 'คุณ (South)' : seat === 'N' ? 'dummy (North)' : SEAT[seat],
    contractNT: (level: number, needed: number) =>
      `contract คือ ${level}NT — ต้องได้ ${needed} [[trick]] และไม่มี [[trump]]: ใบใหญ่ที่สุดของดอกที่[[lead|นำ]]กินเสมอ`,
    contractSuit: (level: number, suit: string, needed: number) =>
      `contract คือ ${level}${suit} — ต้องได้ ${needed} [[trick]] โดย ${suit} เป็น [[trump]]`,
    ruff: (trick: number, who: string, led: string, card: string) =>
      `trick ${trick}: ${who} ไม่มี ${led} จึง[[ruff|ตัด]]ด้วย ${card} — [[trump]] ชนะทุกดอกอื่น จึงกิน`,
    overruff: (trick: number, who: string, card: string) =>
      `trick ${trick}: มีคนตัดด้วย [[trump]] มากกว่า 1 คน ${card} ของ ${who} เป็น trump ใบใหญ่ที่สุด จึงกิน ([[overruff|ตัดซ้อน]])`,
    won: (trick: number, who: string, card: string, led: string) =>
      `trick ${trick}: ${who} กินด้วย ${card} — ใบใหญ่ที่สุดของดอกที่[[lead|นำ]] (${led})`,
    discard: ' ใบดอกอื่นที่[[discard|ทิ้ง]]ลงมากินไม่ได้',
    nextLead: (who: string) => ` · ${who} นำ trick ถัดไป`,
    dummy: 'North คือ [[dummy]] — หงายไพ่ให้ทุกคนเห็น และ**คุณเป็นคนเลือก**ทุกใบที่มือนี้ลง',
    northTurn: 'ตอนนี้ถึงตา dummy — กดไพ่ของ **North ด้านบน**',
    auction: (who: string, call: string, meaning: string) =>
      `${who} ประมูล ${call} — ${meaning} · [[auction|การประมูล]]ช่วยเดาว่าไพ่ที่คุณไม่เห็นอยู่ที่ใคร แตะ call ใน**การประมูล**เพื่อดูความหมาย`,
  },

  claim: {
    rejected: 'Claim ไม่ผ่าน — ฝั่งป้องกันยังมีทางกิน',
    goOnNote: 'เล่นต่อจากตรงนี้ได้เลย',
    goOn: 'เล่นต่อ',
    question: (left: number) =>
      `จะได้อีกกี่ trick จาก ${left} trick ที่เหลือ? ระบบจะตรวจว่าฝั่งป้องกันเล่นดีที่สุดแล้วยังได้ตามนั้นไหม`,
    fewer: 'ลด',
    more: 'เพิ่ม',
    total: (total: number, needed: number) =>
      `NS จะได้รวม ${total} trick (ต้องได้ ${needed}) · ${total >= needed ? 'ทำ contract ได้' : `ขาด ${needed - total}`}`,
    checking: 'กำลังตรวจ…',
    submit: (n: number) => `Claim ${n} trick`,
  },

  share: {
    share: '🔗 แชร์มือนี้',
    copied: '✓ คัดลอกลิงก์แล้ว',
    copiedStatus: 'คัดลอกลิงก์ของมือนี้แล้ว',
    failed: 'คัดลอกอัตโนมัติไม่ได้ — คัดลอกลิงก์นี้เอง',
  },

  result: {
    made: (contract: string) => `ทำ ${contract} ได้!`,
    down: (contract: string, n: number) => `${contract} ขาด ${n} trick`,
    tricks: (ns: number, dd: number | null, needed: number, over: number) =>
      `ได้ ${ns} trick${dd !== null ? ` (DD ทำได้ ${dd})` : ''} · ต้องได้ ${needed}${over > 0 ? ` · เกิน ${over}` : ''}`,
    points: 'แต้ม',
    byClaim: 'จบด้วย claim',
    hints: (n: number): string => (n > 0 ? `ใช้คำใบ้ ${n} ครั้ง` : 'ไม่ได้ใช้คำใบ้'),
    studied: 'โหมดศึกษา (ไม่นับสถิติ)',
    scoreSource: 'ที่มาของแต้ม',
    total: 'รวม',
    scoreChapter: 'การคิดแต้ม (คู่มือบทที่ 6)',
    /** "<seat> ลง <card> · ควรลง <cards>" */
    lossPlayed: 'ลง',
    lossBetter: 'ควรลง',
    lossClaim: (claimed: number, before: number) =>
      `Claim รวม ${claimed} trick แต่ยังทำได้ ${before} · ควรเล่นต่อ เช่น`,
    reviewFailed: 'วิเคราะห์ไม่สำเร็จ',
    reviewing: 'กำลังวิเคราะห์…',
    perfect: 'เสีย 0 trick — เล่นได้ดีที่สุดแบบ double-dummy ทุกใบ',
    lost: (n: number) => `เสีย ${n} trick เทียบกับ double-dummy`,
    trick: (n: number) => `trick ${n}`,
    lossHelp: 'กดรายการเพื่อดูย้อนหลัง trick นั้น',
    hideButtons: 'ซ่อนปุ่ม',
    showButtons: 'แสดงปุ่ม',
    replay: '▶ ดูย้อนหลัง',
    undo: (claimed: boolean): string => `↶ ย้อน${claimed ? ' claim' : 'ใบล่าสุด'}`,
  },

  /** The score line by line (beginner mode, SPEC §7.8), in the words of chapter 6. */
  score: {
    vul: (vulnerable: boolean): string => (vulnerable ? 'vul' : 'ไม่ vul'),
    down: (n: number) => `ขาด ${n} trick`,
    downDetail: (n: number, per: number, vul: string) => `${n} × ${per} (${vul}: trick ละ ${per})`,
    downSummary: (contract: string, needed: number, tricks: number) =>
      `${contract} ต้องได้ ${needed} trick แต่ได้ ${tricks} — ทำไม่ได้จึงไม่ได้แต้มของ trick เลย และเสียแต้มให้ฝั่งป้องกันตามจำนวน trick ที่ขาด`,
    contractTricks: (level: number) => `trick ตามสัญญา (${level} trick เกิน 6)`,
    ntFirst: 'NT trick แรก 40',
    ntMore: (more: number) => `NT trick แรก 40 + อีก ${more} × 30`,
    suitDetail: (level: number, per: number, suit: string) =>
      `${level} × ${per} (${suit} trick ละ ${per})`,
    overtricks: (n: number) => `trick ที่เกิน ${n} trick`,
    gameBonus: 'โบนัส game',
    partscoreBonus: 'โบนัส partscore',
    gameDetail: (vul: string, bonus: number) =>
      `แต้มของ trick ตามสัญญาถึง 100 · ${vul} ได้ ${bonus}`,
    partscoreDetail: 'แต้มของ trick ตามสัญญาไม่ถึง 100',
    slamBonus: (grand: boolean): string => (grand ? 'โบนัส grand slam' : 'โบนัส small slam'),
    madeSummary: (contract: string, needed: number, tricks: number, over: boolean) =>
      `${contract} ต้องได้ ${needed} trick และได้ ${tricks} — ทำได้ จึงได้แต้มของ trick ตามสัญญา${over ? ' trick ที่เกิน' : ''} และโบนัส`,
  },

  replay: {
    legendPlayed: 'ลงใน trick นี้',
    legendWrong: 'ใบที่เสีย trick',
    legendBetter: 'ใบที่ควรลง',
    back: 'กลับหน้าสรุป',
    title: (trick: number, count: number) => `ดูย้อนหลัง · trick ${trick}/${count}`,
    pickTrick: 'เลือก trick',
    trick: (n: number, lossy: boolean) => `trick ${n}${lossy ? ' (เสีย trick)' : ''}`,
    led: (seat: Seat) => `${SEAT[seat]} นำ`,
    ddBefore: (n: number) => `ก่อน trick นี้ DD ทำได้ ${n} trick`,
    claimHere: (n: number) => `Claim ตรงนี้ — NS ได้รวม ${n} trick`,
    lost: (n: number) => `เสีย ${n} trick: `,
    prev: '◀ trick ก่อน',
    next: 'trick ถัดไป ▶',
    playFromHere: 'ลองเล่นใหม่จากตรงนี้',
  },

  /** The guide's pages around the content (the content itself is in src/learn). */
  learn: {
    notFound: (what: string) => `ไม่พบ${what}`,
    thisChapter: 'บทนี้',
    thisExercise: 'แบบฝึกนี้',
    toGuide: 'ไปที่คู่มือ',
    progressWhat: 'ความคืบหน้า',
    progress: 'ความคืบหน้า',
    /** "อ่านแล้ว <b>3/14</b> บท · แบบฝึกผ่าน <b>2/32</b> ข้อ" around the two numbers. */
    progressRead: 'อ่านแล้ว',
    progressPassed: 'บท · แบบฝึกผ่าน',
    progressEnd: 'ข้อ',
    chaptersRead: 'บทที่อ่านแล้ว',
    readInOrder: 'อ่านเรียงตามลำดับ หรือข้ามไปบทไหนก็ได้',
    glossary: 'อภิธานศัพท์',
    glossaryNote: 'ศัพท์ bridge ทุกคำพร้อมคำอธิบายภาษาไทย',
    system: 'ระบบประมูลของเกม',
    systemNote: 'การประมูลทุกแบบที่ระบบใช้ พร้อมความหมาย (SAYC)',
    chapter: (n: number) => `บทที่ ${n}`,
    chapterOf: (n: number, total: number) => `บทที่ ${n} / ${total}`,
    soon: 'เร็ว ๆ นี้',
    read: 'อ่านแล้ว',
    exercisesDone: (done: number, total: number) => `แบบฝึก ${done}/${total}`,
    /** Parts of the chapter list (M21). */
    partRead: (read: number, total: number) => `อ่านแล้ว ${read}/${total}`,
    showPart: (n: number) => `ดู ${n} บท`,
    hidePart: 'ซ่อน',
    rulesDone: 'อ่านกฎครบแล้ว — เล่นได้เลย',
    rulesDoneNote:
      'เทคนิคการเล่นในบทที่ 7–13 ค่อยกลับมาอ่านหลังจากลองเล่นสักพักก็ได้ ระหว่างเล่นกดปุ่ม ? บนโต๊ะเพื่อเปิดคู่มือได้ตลอด',
    backToChapters: 'กลับไปรายการบท',
    /** The quick guide (M25). */
    quickNote: 'ไม่อยากอ่านทั้ง 15 บท? อ่าน 2 นาทีก็เล่นได้',
    quickDone: 'แค่นี้ก็เล่นได้แล้ว',
    quickDoneNote:
      'เล่นไปสักพักแล้วอยากรู้ละเอียด กลับมาอ่านคู่มือเต็มได้ทุกเมื่อ — กติกาครบในบทที่ 1–6 เทคนิคการเล่นอยู่ในบทที่ 7–13',
    fullGuide: 'อ่านคู่มือเต็ม',
    pending: (topic: string) => `บทนี้ยังเขียนไม่เสร็จ — เรื่องที่จะมี: ${topic}`,
    exercises: 'แบบฝึก',
    passed: 'ผ่านแล้ว',
    notDone: 'ยังไม่ได้ทำ',
    lessons: 'บทเรียน',
    prevChapter: '← บทก่อน',
    nextChapter: 'บทถัดไป →',
    backToChapter: (n: number) => `กลับไปบทที่ ${n}`,
    exerciseOf: (chapter: number, i: number, total: number) =>
      `แบบฝึกบทที่ ${chapter} · ข้อ ${i}/${total}`,
    hint: 'คำใบ้:',
    askHint: 'ขอคำใบ้',
    nextExercise: 'ข้อต่อไป →',
    toChapter: (n: number) => `บทที่ ${n} →`,
    backToGuide: 'กลับไปคู่มือ',
    glossaryIntro: 'ศัพท์ bridge ใช้ภาษาอังกฤษตามที่คนไทยเล่นกัน เรียงตามตัวอักษร',
    related: 'คำที่เกี่ยวข้อง:',
    allTerms: 'อภิธานศัพท์ทั้งหมด',
    pickChapter: 'เลือกบท',
    closeGuide: 'ปิดคู่มือ',
    openInGuide: 'เปิดในหน้าคู่มือ (ออกจากโต๊ะ)',
    /** Trick diagrams in the guide. */
    led: (seat: Seat) => `${SEAT[seat]} นำ`,
    wins: ' · กิน',
    winsLabel: ' (กิน)',
    toPlay: (seat: Seat) => `${SEAT[seat]}: ถึงตา`,
  },

  /** The weekly contest (SPEC §7.9). */
  contest: {
    title: 'แข่งรายสัปดาห์',
    menu: 'แข่งรายสัปดาห์',
    intro:
      'ทุกสัปดาห์มี 10 มือชุดเดียวกันสำหรับทุกคน เล่นกับบอทป้องกันตัวเดิม แต้มรวม 10 มือจัดอันดับ — สัปดาห์ละรอบ จันทร์ 00:00 ถึงอาทิตย์ 23:59 (เวลาไทย)',
    rules: [
      'เปิดมือแล้วนับทันที เล่นต่อได้ (แม้เปลี่ยนเครื่อง) แต่เริ่มมือนั้นใหม่ไม่ได้',
      'ไม่มีคำใบ้ / ย้อน / Claim / โหมดศึกษา / โหมดมือใหม่ — ต้องเล่นครบ 13 trick',
      'จับเวลาคิดเฉพาะตาคุณ ใช้ตัดสินเมื่อแต้มรวมเท่ากัน — ออกจากหน้าแล้วไพ่จะถูกซ่อน',
      'ตารางอันดับดูได้ตลอด (ติดอันดับเมื่อจบครบ 10 มือ) — จบสัปดาห์แล้วเปิดเฉลย: ไพ่ทั้งชุด ผลของทุกคนรายมือ วิเคราะห์การเล่นของตัวเอง และเล่นฝึกได้',
    ] as readonly string[],
    off: 'การแข่งใช้ได้เฉพาะบนเว็บหลัก (bridge-trainer.1cu.dev)',
    loading: 'กำลังโหลด…',
    offline: 'ติดต่อเซิร์ฟเวอร์การแข่งไม่ได้ตอนนี้',
    noWeek: 'สัปดาห์นี้ยังไม่มีการแข่ง',
    nextWeek: (when: string) => `รอบถัดไปเริ่ม ${when}`,
    weekOf: (date: string) => `สัปดาห์ของ ${date}`,
    timeLeft: (left: string) => `เหลือเวลา ${left}`,
    ended: 'สัปดาห์นี้จบแล้ว',
    days: (n: number) => `${n} วัน`,
    hours: (n: number) => `${n} ชั่วโมง`,
    minutes: (n: number) => `${n} นาที`,
    underMinute: 'ไม่ถึง 1 นาที',
    loginNote: 'เข้าสู่ระบบก่อนเพื่อเข้าแข่ง (ใช้แค่ชื่อในบัญชี Google ไม่ขออีเมล)',
    nicknameTitle: 'ตั้งชื่อเล่นสำหรับตารางอันดับ',
    nicknameNote:
      'ตารางอันดับแสดงชื่อเล่นนี้ต่อทุกคน (ไม่แสดงชื่อจาก Google) — 2–20 ตัวอักษร: ตัวอักษร ตัวเลข ช่องว่าง _ - . เปลี่ยนได้ทีหลังในหน้าตั้งค่า',
    nickname: 'ชื่อเล่น',
    nicknameSave: 'บันทึกชื่อเล่น',
    nicknameSaved: 'บันทึกชื่อเล่นแล้ว',
    nicknameTaken: 'ชื่อนี้มีคนใช้แล้ว ลองชื่ออื่น',
    nicknameBad: 'ใช้ได้ 2–20 ตัวอักษร: ตัวอักษร ตัวเลข ช่องว่าง _ - . (ไม่รับ emoji / สัญลักษณ์)',
    nicknameFailed: 'บันทึกไม่สำเร็จ ติดต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง',
    nicknameChange: 'เปลี่ยนชื่อเล่น',
    playingAs: 'แข่งในชื่อ',
    boards: 'มือของสัปดาห์นี้',
    board: (n: number) => `มือ ${n}`,
    statusNew: 'ยังไม่เปิด',
    statusPlaying: (cards: number) => `เล่นไปแล้ว ${Math.floor(cards / 4)}/13 trick`,
    play: 'เล่น',
    resume: 'เล่นต่อ',
    tricks: (n: number) => `${n} trick`,
    finished: 'มือที่จบ',
    total: 'แต้มรวม',
    thinkTime: 'เวลาคิดรวม',
    confirmTitle: 'เริ่มมือแรกของสัปดาห์?',
    confirmNote:
      'เปิดมือแล้วนับทันที เล่นต่อทีหลังได้แต่เริ่มใหม่ไม่ได้ ระหว่างเล่นไม่มีคำใบ้ / ย้อน / Claim และจับเวลาคิดเฉพาะตาคุณ',
    confirmStart: 'เริ่มเลย',
    /** Errors when opening or playing a board. */
    closed: 'สัปดาห์นี้ปิดแล้ว — เล่นมือนี้ต่อไม่ได้',
    notFound: 'ไม่พบมือนี้',
    loadFailed: 'โหลดมือไม่สำเร็จ',
    outOfSync: 'มือนี้มีการเล่นต่อจากแท็บหรือเครื่องอื่น — โหลดใหม่เพื่อเล่นต่อจากตรงนั้น',
    reload: 'โหลดใหม่',
    backToContest: 'กลับหน้าการแข่ง',
    hiddenTitle: 'ซ่อนไพ่ไว้',
    hiddenNote: 'ออกจากหน้าแล้วไพ่จะถูกซ่อนและนาฬิกาหยุด — กดเล่นต่อเมื่อพร้อม',
    continue: 'เล่นต่อ',
    resultTitle: (n: number) => `จบมือ ${n}`,
    resultTricks: (tricks: number, needed: number) => `ได้ ${tricks} trick · ต้องได้ ${needed}`,
    resultNote: 'เฉลยและการวิเคราะห์จะเปิดเมื่อจบสัปดาห์',
    nextBoard: (n: number) => `มือ ${n} →`,
  },

  /** The contest leaderboard (SPEC §7.9). */
  leaderboard: {
    title: 'ตารางอันดับ',
    open: 'ดูตารางอันดับ',
    week: 'สัปดาห์',
    live: 'กำลังแข่ง — อันดับเปลี่ยนได้จนจบสัปดาห์',
    liveShort: 'กำลังแข่ง',
    final: 'ผลสุดท้าย',
    counts: (players: number, playing: number) =>
      `ติดอันดับ ${players} คน · กำลังเล่น ${playing} คน`,
    rule: 'ติดอันดับเมื่อเล่นจบครบ 10 มือ — แต้มรวมมากกว่าอยู่บน เท่ากันดูเวลาคิดรวมที่น้อยกว่า',
    empty: 'ยังไม่มีใครเล่นจบครบ 10 มือ',
    noWeeks: 'ยังไม่มีตารางอันดับ',
    rank: 'อันดับ',
    player: 'ชื่อเล่น',
    total: 'แต้มรวม',
    time: 'เวลาคิด',
    you: 'คุณ',
    yours: 'ของคุณ',
    yourRank: (rank: number) => `อันดับ ${rank}`,
    yourProgress: (finished: number) => `จบแล้ว ${finished}/10 มือ — จบครบ 10 มือถึงติดอันดับ`,
    disqualified: 'ถูกตัดสิทธิ์สัปดาห์นี้ (ตรวจพบไพ่ของฝั่งป้องกันที่ไม่ใช่ของบอท) — ไม่ติดอันดับ',
    myProfile: 'ถ้วยของฉัน',
    profileOf: (nickname: string) => `ดูโปรไฟล์ของ ${nickname}`,
    guest: 'เข้าสู่ระบบที่หน้าการแข่งเพื่อเข้าแข่งและติดอันดับ',
    toContest: 'ไปหน้าการแข่ง',
    scoresHelp: 'แตะแถวเพื่อดูแต้มรายมือ',
    boardScores: (nickname: string) => `แต้มรายมือของ ${nickname}`,
    refresh: 'โหลดใหม่',
    loading: 'กำลังโหลด…',
    failed: 'โหลดตารางอันดับไม่สำเร็จ',
  },

  /** A contest player's profile: trophies and weekly places (SPEC §7.9, M49). */
  profile: {
    title: 'โปรไฟล์',
    trophies: 'ตู้ถ้วย',
    place: (place: number) => `อันดับ ${place}`,
    noTrophies: 'ยังไม่มีถ้วย — ติดอันดับ 1–3 ของสัปดาห์เพื่อรับถ้วย',
    weekOf: (date: string) => `สัปดาห์ของ ${date}`,
    weeks: 'ผลแต่ละสัปดาห์',
    noWeeks: 'ยังไม่มีผลของสัปดาห์ที่จบแล้ว',
    rankOf: (rank: number, players: number) => `${rank}/${players}`,
    rule: 'ถ้วยแจกหลังจบสัปดาห์ (อันดับเท่ากันได้ถ้วยเดียวกัน) — แสดงเฉพาะสัปดาห์ที่จบแล้วและเล่นครบ 10 มือ',
    missing: 'ไม่พบผู้เล่นชื่อนี้ (อาจเปลี่ยนชื่อเล่นไปแล้ว)',
  },

  /** The answers of a contest week that is over (SPEC §7.9, M48). */
  answers: {
    title: 'เฉลย',
    open: 'ดูเฉลย',
    openWeek: (date: string) => `ดูเฉลยสัปดาห์ของ ${date}`,
    intro:
      'ไพ่ทั้งชุดและผลของทุกคนรายมือ — ดูการวิเคราะห์การเล่นของตัวเอง หรือเล่นฝึกมือไหนก็ได้ (ไม่นับอันดับ)',
    contract: (contract: string) => `${contract} โดย South`,
    yours: 'ของคุณ',
    notPlayed: 'ไม่ได้เล่น',
    unfinished: (tricks: number) => `เล่นไม่จบ (${tricks}/13 trick)`,
    everyone: 'ทุกคน',
    made: (made: number, players: number) => `ทำได้ ${made}/${players} คน`,
    average: (score: string) => `แต้มเฉลี่ย ${score}`,
    nobody: 'ไม่มีใครเล่นมือนี้จบ',
    spread: (tricks: number, players: number) => `${tricks} trick: ${players} คน`,
    spreadLabel: 'จำนวนคนตาม trick ที่ได้',
    review: 'ดูการเล่นของคุณ',
    practice: 'เล่นฝึก',
    notOver: 'สัปดาห์นี้ยังแข่งอยู่ — เฉลยเปิดเมื่อจบสัปดาห์',
    missing: 'ไม่มีเฉลยของสัปดาห์นี้',
    loading: 'กำลังโหลด…',
    failed: 'โหลดเฉลยไม่สำเร็จ',
    notYours: 'คุณไม่ได้เล่นมือนี้จนจบ — เล่นฝึกได้จากหน้าเฉลย',
    backToAnswers: 'กลับหน้าเฉลย',
  },

  exercise: {
    hand: (role: string) => `มือ ${role}`,
    pickCards: (role: string) => `มือ ${role} — กดเลือกใบ`,
    check: 'ตรวจคำตอบ',
    right: 'ถูกต้อง!',
    legalShown: 'เฉลย: ใบที่มีเครื่องหมาย ✓ คือใบที่ลงได้',
    wrong: 'ยังไม่ถูก',
    cannotPlay: 'ลงไม่ได้ —',
    missed: 'ก็ลงได้ แต่ยังไม่ได้เลือก',
    fixAndCheck: 'แก้ที่เลือกแล้วกดตรวจอีกครั้ง หรือดูเฉลย',
    showAnswer: 'ดูเฉลย',
    options: 'ตัวเลือก',
    answer: 'เฉลย:',
    tryOther: 'ยังไม่ใช่ — ลองตัวเลือกอื่น',
    /** Play exercises. */
    noTrump: 'ไม่มี trump (NT)',
    goal: 'เป้า: NS ได้',
    goalOf: (total: number) => `จาก ${total} trick`,
    northTurn: 'ถึงตา North (dummy) — กดไพ่ด้านบน',
    southTurn: 'ถึงตา South (คุณ) — ลงไพ่จากมือด้านล่าง',
    solution: 'เฉลย',
    solutionFailed: 'โหลดเฉลยไม่สำเร็จ',
    solutionLoading: 'กำลังเตรียมเฉลย…',
    backToPlay: 'กลับไปเล่นเอง',
    solutionStep: (step: number, total: number) => `เฉลย — ใบที่ ${step}/${total}`,
    stepHelp: 'กด "ถัดไป" เพื่อดูทีละใบ',
    solutionEnd: (n: number) => `จบแล้ว NS ได้ ${n} trick ตามเป้า`,
    prev: '← ก่อนหน้า',
    next: 'ถัดไป →',
    playYourself: 'เล่นเอง',
    retry: '↺ ลองใหม่',
    preparing: 'กำลังเตรียมโต๊ะ…',
    passed: (n: number) => `ผ่าน! NS ได้ ${n} trick ตามเป้า`,
    failed: (n: number, goal: number) => `ยังไม่ผ่าน — NS ได้ ${n} trick (เป้า ${goal})`,
    mistakeAt: (trick: number) => `พลาดที่ trick ${trick}:`,
    reviewFailed: 'หาจุดพลาดไม่สำเร็จ',
    reviewing: 'กำลังหาจุดที่พลาด…',
  },
};

export type Messages = typeof th;
