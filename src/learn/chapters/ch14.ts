// Chapter 14 (SPEC §7.7): how to practise with this game — hint, undo, claim, the review, study
// mode, beginner mode — and, said plainly, that the bots see every hand.

import type { Bilingual, Chapter } from '../types';

export const CH14: Chapter<Bilingual> = {
  n: 14,
  title: { th: 'ใช้เกมนี้ฝึกยังไง', en: 'How to practise with this game' },
  topic: {
    th: 'คำใบ้, ย้อน, Claim, หน้าวิเคราะห์, โหมดศึกษา',
    en: 'Hints, undo, claim, the analysis, study mode',
  },
  blocks: [
    {
      kind: 'p',
      text: {
        th: 'ในเกมนี้คุณฝึกเป็น [[declarer]] อย่างเดียว: ระบบแจกไพ่และเลือก [[contract]] ให้ คุณเล่นทั้ง South และ [[dummy]] ส่วน West กับ East เป็นบอท บทนี้อธิบายเครื่องมือที่ช่วยให้ฝึกได้เร็วขึ้น',
        en: 'In this game you practise only as [[declarer]]: the game deals and picks the [[contract]], you play both South and [[dummy]], and West and East are bots. This chapter explains the tools that help you learn faster.',
      },
    },
    { kind: 'h', text: { th: 'บอทเห็นไพ่ทุกมือ', en: 'The bots see every card' } },
    {
      kind: 'p',
      text: {
        th: 'ต้องรู้ก่อนอย่างหนึ่ง: **บอทฝั่งป้องกันเห็นไพ่ทุกใบ** ทั้งมือคุณ มือ dummy และมือของกันและกัน แล้วเลือกใบที่ดีที่สุดเสมอ การเล่นแบบเห็นไพ่ทั้ง 4 มือนี้เรียกว่า [[double-dummy]] บอทจึงป้องกันได้แม่นกว่าคนจริงมาก',
        en: "One thing to know first: **the defending bots see every card** — your hand, dummy and each other's — and always choose the best one. Playing with all 4 hands in view like this is called [[double-dummy]], so the bots defend far more accurately than real people.",
      },
    },
    {
      kind: 'list',
      items: [
        {
          th: 'บอทไม่เคยพลาด และไม่หลงกล — ทางเล่นที่หวังให้คนจริงเดาผิด ใช้กับบอทไม่ได้',
          en: 'The bots never slip and are never fooled — a play that hopes a real player guesses wrong does not work against them',
        },
        {
          th: 'แต่บอทย้ายไพ่ไม่ได้: ถ้าไพ่วางอยู่ให้ [[finesse]] ได้ ก็ได้เสมอ ถ้าวางไม่ดี ก็ไม่ได้เสมอ (บทที่ 10)',
          en: 'But the bots cannot move the cards: if a [[finesse]] is on, it always works; if it is not, it never does (chapter 10)',
        },
        {
          th: 'ทุกมือที่แจก ระบบเลือก contract ที่**ทำได้จริงถ้าเล่นถูกทุกใบ** ไม่มีมือที่เป็นไปไม่ได้',
          en: 'For every deal, the game picks a contract that **can really be made if every card is right** — there are no impossible hands',
        },
      ],
    },
    {
      kind: 'note',
      text: {
        th: 'ถ้าไปเล่นกับคนจริงแล้วรู้สึกว่าง่ายกว่าในเกมนี้ เป็นเรื่องปกติ — คนจริงพลาดได้ บอทไม่พลาด',
        en: 'If you play against real people and find it easier than this game, that is normal — people make mistakes, the bots do not.',
      },
    },
    { kind: 'h', text: { th: 'ตารางการประมูล', en: 'The auction table' } },
    {
      kind: 'p',
      text: {
        th: 'มือที่แจกในเกมมี[[auction|การประมูล]]มาด้วย: ระบบประมูลให้ทั้ง 4 ที่นั่งแล้วแสดงตาราง**การประมูล**เหนือโต๊ะ (คุณไม่ต้องประมูลเอง และ South เป็น [[declarer]] เสมอ) เรียงคอลัมน์ West, North, East, South แถวบนบอกว่าใครเป็น [[dealer]] (ชื่อขีดเส้นใต้ และเป็นคนประมูลก่อน) แต่ละช่องคือ [[call]] หนึ่งครั้ง ฝั่งที่ [[vulnerable|vul]] เป็นสีแดง [[pass|Pass]] คือไม่ประมูลเพิ่ม ไม่อยากเห็นการประมูล? ปิด**แสดงการประมูล**ในหน้าตั้งค่า แล้วระบบจะเลือก contract ให้แบบไม่มีการประมูล',
        en: 'Hands dealt in the game come with their [[auction]]: the game bids for all 4 seats and shows an **Auction** table above the table (you never bid, and South is always [[declarer]]). The columns are West, North, East, South. The [[dealer]] is underlined and makes the first [[call]]; the [[vulnerable]] side is in red. [[pass|Pass]] means no bid on that turn. Rather not see the auction? Turn off **Show the auction** in Settings and the game picks the contract without one.',
      },
    },
    {
      kind: 'p',
      text: {
        th: 'บนจอกว้าง ตารางการประมูลอยู่ด้านซ้ายของโต๊ะและเปิดอยู่ตลอด บนแท็บเล็ตจอสูง (เช่นแท็บเล็ตที่ถือแนวตั้ง) ตารางอยู่เหนือโต๊ะและเปิดอยู่ตลอดเช่นกัน บนมือถือหรือจออื่นที่แคบกว่า การประมูลเป็นบรรทัดเดียวเหนือโต๊ะ แตะบรรทัดนั้น (หรือกดปุ่ม A บนคีย์บอร์ด) แล้วตารางเต็มจะขึ้นมาจากด้านล่างของจอ ปิดด้วย **ปิด ✕** หรือแตะนอกกล่อง',
        en: 'On a wide screen the auction table sits to the left of the table and stays open; on a tall tablet (such as an iPad held upright) it sits above the table and stays open too. On a phone or another narrower screen the auction is one line above the table: tap it (or press the A key) and the whole table comes up from the bottom of the screen; close it with **Close ✕**, a tap outside it or Esc.',
      },
    },
    {
      kind: 'p',
      text: {
        th: 'แตะ call ในตาราง แล้วบรรทัดใต้ตารางจะบอกว่า call นั้นบอกอะไร เช่น "2{H} (East) — [[weak-two|weak two]] · 5–10 [[hcp|HCP]] · {H} 6 ใบ" ความหมายนี้เป็นข้อมูลชุดเดียวกับที่ระบบใช้ตัดสินใจประมูลจริง: ระบบประมูล call นั้นก็ต่อเมื่อมือเข้ากับความหมายนั้น วิธีอ่านการประมูลและชื่อที่จะเห็นบ่อยอยู่ในบท 15',
        en: 'Tap a call in the table and the line under it says what the call shows, e.g. "2{H} (East) — [[weak-two|Weak two]] · 5–10 [[hcp|HCP]] · {H} 6". It is the same data the system bids with: it only makes a call when the hand fits its meaning. How to read an auction, and the names you will often see, are in chapter 15.',
      },
    },
    {
      kind: 'p',
      text: {
        th: 'ในโหมดมือใหม่ ใต้ตารางการประมูลมี **ฝั่งป้องกันน่าจะมี**: West และ East แต่ละคนน่าจะมีกี่ HCP และกี่ใบในดอกไหน นับจากทุก call ของเขารวมกัน และจากไพ่ที่คุณเห็น (ทั้งสำรับมี 40 แต้ม แต่ละดอกมี 13 ใบ ที่ไม่อยู่ในมือ South และ dummy ต้องอยู่ที่ West หรือ East — dummy นับเมื่อหงายแล้ว) ใช้ช่วยเดาว่าใบสำคัญอยู่ที่ใคร เช่นจะ [[finesse]] ทางไหน หน้าสรุปผลและหน้าดูย้อนหลังก็เปิดดูการประมูลได้',
        en: "In beginner mode, under the auction table, **The defenders probably hold** says how many HCP and how many cards of each suit West and East each probably have, from all of their calls together and the cards you can see (the pack has 40 points and 13 cards in each suit; what is not in South's hand or dummy is with West or East — dummy counts once it is face up). Use it to guess who holds the key cards, such as which way to [[finesse]]. The summary and the replay show the auction too.",
      },
    },
    { kind: 'h', text: { th: 'คำใบ้', en: 'Hints' } },
    {
      kind: 'p',
      text: {
        th: 'กดปุ่ม **คำใบ้** (หรือกดปุ่ม H บนคีย์บอร์ด) ตอนถึงตาคุณ เกมจะยกใบที่ดีที่สุดขึ้น (อาจมีหลายใบที่ดีเท่ากัน) และบอกว่าถ้าลงใบนั้นแล้วเล่นดีต่อไปจะได้รวมกี่ [[trick]] จำนวนครั้งที่ใช้คำใบ้แสดงในหน้าสรุปผล',
        en: 'Press **Hint** (or the H key) on your turn and the game raises the best card (there may be several equally good ones) and says how many [[trick|tricks]] you will take in all if you play it and keep playing well. The number of hints you used is shown on the summary.',
      },
    },
    {
      kind: 'p',
      text: {
        th: 'วิธีใช้ที่ดี: คิดเองก่อนว่าจะลงใบไหน แล้วค่อยกดคำใบ้เพื่อเช็ก จะได้ฝึกมากกว่ากดทุกตา',
        en: 'A good way to use it: decide on your card first, then press Hint to check — you learn more than by pressing it every turn.',
      },
    },
    { kind: 'h', text: { th: 'ย้อน และเล่นใหม่', en: 'Undo and play again' } },
    {
      kind: 'list',
      items: [
        {
          th: '**ย้อน** (ปุ่ม U, มีเฉพาะ**โหมดมือใหม่**): เอาใบล่าสุดของคุณกลับมา พร้อมใบของบอทที่ลงตามหลัง ย้อนได้ไม่จำกัด',
          en: "**Undo** (the U key, in **beginner mode** only): takes back your last card, and the bots' cards played after it. Undo as often as you like",
        },
        {
          th: '**เล่นมือนี้ใหม่** (ในเมนู): เริ่มมือเดิมตั้งแต่ [[opening-lead|ใบนำแรก]] บอทเล่นเหมือนเดิมทุกครั้งถ้าคุณเล่นเหมือนเดิม จึงลองแผนอื่นกับไพ่ชุดเดิมได้',
          en: '**Play this hand again** (in the menu): starts the same hand from the [[opening-lead]]. The bots play the same way every time if you do, so you can try another plan with the same cards',
        },
        {
          th: '**แจกไพ่ใหม่** (ในเมนู และในหน้าสรุปผล): แจกไพ่ชุดใหม่ตามตั้งค่า',
          en: '**New deal** (in the menu and on the summary): deals new cards, following your settings',
        },
      ],
    },
    {
      kind: 'p',
      text: {
        th: 'แตะไพ่ครั้งแรก ไพ่จะแค่ไปรอกลางโต๊ะ (กันกดผิดใบ) ไพ่ลงจริงเมื่อแตะไพ่ใบนั้นกลางโต๊ะ หรือแตะใบเดิมในมืออีกครั้ง ถ้าเปลี่ยนใจ แตะที่อื่นบนโต๊ะเพื่อยกเลิก อยากให้แตะครั้งเดียวแล้วลงเลย? ในหน้าตั้งค่า เลือก**การลงไพ่**แบบ "แตะแล้วลงเลย"',
        en: 'The first tap on a card only sends it to wait in the middle of the table (so a slip of the finger costs nothing); it is played when you tap it there, or tap the same card in your hand again. Changed your mind? Tap elsewhere on the table to cancel. Want one tap to play? In Settings, set **Playing a card** to "Tap to play".',
      },
    },
    { kind: 'h', text: { th: 'Claim', en: 'Claim' } },
    {
      kind: 'p',
      text: {
        th: 'ถ้าเห็นว่า trick ที่เหลือได้แน่แล้ว ไม่ต้องเล่นต่อทีละใบ กด [[claim|Claim]] แล้วบอกว่าจะได้อีกกี่ trick เกมจะตรวจว่าถ้าฝั่งป้องกันเล่นดีที่สุดแล้วคุณยังได้ตามนั้นไหม ถ้าได้ มือจบทันที ถ้าไม่ได้ เกมบอกว่า "ฝั่งป้องกันยังมีทางกิน" แล้วให้เล่นต่อจากเดิม ไม่เสียอะไร',
        en: 'When you can see that the remaining tricks are yours, there is no need to play them out card by card: press [[claim|Claim]] and say how many more tricks you will take. The game checks that you still get them against the best defence. If you do, the hand ends at once; if not, it says "the defenders can still take tricks" and you carry on from where you were, with nothing lost.',
      },
    },
    { kind: 'h', text: { th: 'หน้าสรุปผล', en: 'The summary' } },
    {
      kind: 'p',
      text: {
        th: 'จบมือแล้ว เกมบอกว่าทำ contract ได้ไหม ได้กี่แต้ม (บทที่ 6) และเทียบกับ double-dummy เช่น "ได้ 9 trick (DD ทำได้ 10)" คือถ้าเล่นถูกทุกใบจะได้ 10',
        en: 'At the end of the hand the game says whether you made the contract, your score (chapter 6), and how you did against double-dummy: "Took 9 tricks (DD makes 10)" means that with every card right you would have taken 10.',
      },
    },
    {
      kind: 'p',
      text: {
        th: 'ใต้นั้นคือรายการ**จุดที่เสีย trick**: trick ที่เท่าไหร่ คุณลงใบไหน และควรลงใบไหน กดรายการเพื่อ**ดูย้อนหลัง** เห็นไพ่ทั้ง 4 มือทีละ trick และกด "ลองเล่นใหม่จากตรงนี้" เพื่อเล่นจุดนั้นใหม่ได้ ถ้าสรุปยาวจนต้องเลื่อน แถบเล็กรูปลูกศร ▾ ที่มุมขวาบนของแถวปุ่มเก็บปุ่มลงไปให้อ่านได้เต็มความสูง (กดแถบเดิม ▴ ที่ขอบล่างเพื่อเอากลับมา)',
        en: 'Below that is the list of **where tricks were lost**: which trick, the card you played and the card to play instead. Tap an item to **replay** it, with all 4 hands shown trick by trick, and press "Play again from here" to try that point again. When the summary is long enough to scroll, the small ▾ tab at the top right of the buttons tucks them away so you can read with the whole height (the same tab, ▴ at the bottom edge, brings them back).',
      },
    },
    {
      kind: 'note',
      text: {
        th: '"เสีย 0 trick" แปลว่าคุณเล่นได้ดีเท่ากับคนที่เห็นไพ่ทุกใบ — เป้าที่ดีที่สุดของแต่ละมือ',
        en: '"No tricks lost" means you played as well as someone who could see every card — the best you can do on any hand.',
      },
    },
    { kind: 'h', text: { th: 'โหมดศึกษา', en: 'Study mode' } },
    {
      kind: 'p',
      text: {
        th: 'เปิดได้ใน**เมนู**บนโต๊ะ หรือหน้าตั้งค่า แล้วจะเห็นไพ่ของ West และ East ระหว่างเล่น ใช้ดูว่าทำไมแผนได้ผลหรือไม่ได้ผล มือที่เปิดโหมดนี้ไม่นับในสถิติ',
        en: "Turn it on from the **menu** on the table or in Settings, and you see West's and East's cards while you play. Use it to see why a plan worked or failed. Hands with this mode on do not count for the stats.",
      },
    },
    { kind: 'h', text: { th: 'โหมดมือใหม่ และปุ่ม ?', en: 'Beginner mode and the ? button' } },
    {
      kind: 'p',
      text: {
        th: '**โหมดมือใหม่** (เปิด / ปิดในหน้าตั้งค่า) ได้ contract ที่มีเผื่อ 1 trick และไม่มี [[slam]] บอทเล่นช้าลง กดใบที่ลงไม่ได้แล้วบอกเหตุผล มีข้อความแนะนำสั้น ๆ ในจังหวะสำคัญ และหน้าสรุปอธิบายแต้มทีละส่วน',
        en: '**Beginner mode** (on / off in Settings) gives contracts with a trick to spare and no [[slam|slams]], slower bots, a reason when you tap a card you cannot play, short tips at key moments, and the score explained part by part on the summary.',
      },
    },
    {
      kind: 'p',
      text: {
        th: 'ปุ่ม **?** บนโต๊ะเปิดบทในคู่มือที่เกี่ยวกับตอนนั้นไว้ข้างโต๊ะ เช่นถึงตา dummy จะเปิดบทที่ 5 อ่านจบแล้วปิดกลับมาเล่นต่อได้เลย',
        en: "The **?** button on the table opens the guide chapter about what is happening, beside the table — on dummy's turn it opens chapter 5. Read it, close it and carry on playing.",
      },
    },
    { kind: 'h', text: { th: 'ภาษา', en: 'Language' } },
    {
      kind: 'p',
      text: {
        th: 'ปุ่ม**ธงชาติ**ที่มุมขวาบนของหน้าแรก (ธงไทย = ภาษาไทย, ธงสหราชอาณาจักร = ภาษาอังกฤษ หรือหัวข้อ**ภาษา**ในหน้าตั้งค่า) สลับหน้าจอเป็นภาษาไทยหรือภาษาอังกฤษได้ทุกเมื่อ ศัพท์ bridge เป็นคำเดียวกันทั้งสองภาษา',
        en: 'The **flags** at the top right of the home page (Thai flag = Thai, UK flag = English), or **Language** in Settings, switch the screens between Thai and English at any time. The bridge terms are the same in both.',
      },
    },
    { kind: 'h', text: { th: 'เล่นกับเพื่อน', en: 'Playing with friends' } },
    {
      kind: 'p',
      text: {
        th: 'ปุ่มไอคอน **BJJ** ที่มุมซ้ายบนของหน้าแรกเปิดเว็บ Bridge-Jing-Jing ในแท็บใหม่ สำหรับเล่น bridge ออนไลน์กับเพื่อนหรือกับบอท',
        en: 'The **BJJ** icon at the top left of the home page opens Bridge-Jing-Jing in a new tab, a site for playing bridge online with friends or with bots.',
      },
    },
    { kind: 'h', text: { th: 'บัญชี', en: 'Account' } },
    {
      kind: 'p',
      text: {
        th: 'ไม่ต้องเข้าสู่ระบบก็เล่นได้ทุกอย่าง ถ้าอยากให้การตั้งค่าตามไปเครื่องอื่น หรืออยากเข้าแข่งรายสัปดาห์ ไปที่ส่วน**บัญชี**ท้ายหน้าตั้งค่า แล้วกด**เข้าสู่ระบบด้วย Google** ในส่วนเดียวกันมีปุ่ม**ออกจากระบบ** ปุ่ม**ลบบัญชี** (กดสองครั้ง) และลิงก์นโยบายความเป็นส่วนตัว เข้าสู่ระบบแล้วการตั้งค่าและความคืบหน้าคู่มือผูกกับบัญชี: เข้าสู่ระบบที่เครื่องไหนก็ได้ค่าของบัญชี (ใช้แทนค่าในเครื่องนั้น) ส่วนบทที่อ่านและแบบฝึกที่ผ่านรวมจากทุกเครื่อง ออกจากระบบแล้วค่าในเครื่องคงเดิม สถิติยังเก็บในเบราว์เซอร์นี้เท่านั้น',
        en: "You can play everything without logging in. To have your settings follow you to other devices, or to enter the weekly contest, go to **Account** at the bottom of Settings and press **Log in with Google**. The same part has **Log out**, **Delete account** (press twice) and the privacy policy. Logged in, your settings and guide progress are tied to the account: on any device you log in on you get the account's settings (in place of that device's), and chapters read and exercises passed add up from every device. Logging out keeps what is on the device. Stats stay in this browser only.",
      },
    },
    { kind: 'h', text: { th: 'แข่งรายสัปดาห์', en: 'Weekly contest' } },
    {
      kind: 'p',
      text: {
        th: 'ปุ่ม**แข่งรายสัปดาห์**ในหน้าแรกพาไปการแข่งที่ทุกคนเล่น 10 มือชุดเดียวกันในแต่ละสัปดาห์ (จันทร์ 00:00 ถึงอาทิตย์ 23:59 เวลาไทย) ต้องเข้าสู่ระบบและตั้ง**ชื่อเล่น**ที่จะแสดงในตารางอันดับก่อน (เปลี่ยนชื่อเล่นได้ที่ส่วน**บัญชี**ในหน้าตั้งค่า) หน้าการแข่งบอกเวลาที่เหลือ มือที่เล่นแล้ว แต้มรวม และเวลาคิดรวม กด**เล่น**เพื่อเปิดมือ หรือ**เล่นต่อ**สำหรับมือที่ค้างไว้',
        en: 'The **Weekly contest** button on the home page takes you to a contest where everyone plays the same 10 boards each week (Monday 00:00 to Sunday 23:59, Thailand time). Log in and pick the **nickname** the leaderboard shows first (change it under **Account** in Settings). The contest page shows the time left, the boards played, your total score and thinking time. Press **Play** to open a board, or **Continue** for one you left part-way.',
      },
    },
    {
      kind: 'list',
      items: [
        {
          th: 'เปิดมือแล้วนับทันที เล่นต่อได้แม้เปลี่ยนเครื่อง แต่เริ่มมือนั้นใหม่ไม่ได้',
          en: 'A board counts as soon as it opens: you can carry on, even on another device, but never start it again',
        },
        {
          th: 'ไม่มีคำใบ้ ย้อน Claim โหมดศึกษา และโหมดมือใหม่ ต้องเล่นครบ 13 trick — ไพ่ทุกใบที่คุณลงถูกบันทึกก่อนบอทเล่นต่อ',
          en: 'No hints, undo, claim, study mode or beginner mode, and you play all 13 tricks — each card you play is saved before the bots go on',
        },
        {
          th: 'เวลาคิดนับเฉพาะตาคุณ ใช้ตัดสินเมื่อแต้มรวมเท่ากัน ออกจากหน้าหรือสลับแอปแล้วไพ่จะถูกซ่อนและนาฬิกาหยุด จนกด**เล่นต่อ**',
          en: 'Thinking time counts on your turns only and breaks ties. Leave the page or switch apps and the cards are hidden and the clock stops until you press **Continue**',
        },
        {
          th: 'จบมือเห็นแค่ trick ที่ได้และแต้ม ส่วนเฉลยเปิดเมื่อจบสัปดาห์',
          en: 'At the end of a board you see only your tricks and score; the answers come when the week is over',
        },
        {
          th: '**ดูตารางอันดับ** (ในหน้าการแข่ง) ดูได้โดยไม่ต้องเข้าสู่ระบบ: ติดอันดับเมื่อจบครบ 10 มือ แต้มรวมมากกว่าอยู่บน เท่ากันดูเวลาคิดรวมที่น้อยกว่า ระหว่างสัปดาห์อันดับยังเปลี่ยนได้ จบสัปดาห์แล้วเป็นผลสุดท้าย และแตะแถวเพื่อดูแต้มรายมือ เลือกดูสัปดาห์ก่อน ๆ ได้',
          en: '**See the leaderboard** (on the contest page) works without logging in: players are ranked once they finish all 10 boards, highest total first, ties going to the shorter thinking time. Ranks can change during the week; once it is over the results are final and a tap on a line shows its board scores. Earlier weeks can be picked too.',
        },
        {
          th: '**ดูเฉลย** (ในตารางอันดับของสัปดาห์ที่จบแล้ว และในหน้าการแข่ง) เปิดเมื่อจบสัปดาห์ ดูได้โดยไม่ต้องเข้าสู่ระบบ: ทั้ง 10 มือพร้อมผลของทุกคน (ทำได้กี่คน แต้มเฉลี่ย จำนวนคนตาม trick ที่ได้) — **ดูการเล่นของคุณ** เปิดมือที่คุณเล่นจบที่หน้าสรุปผลแบบปกติ (การวิเคราะห์ ดูย้อนหลังเห็นทั้ง 4 มือ เล่นมือนี้ใหม่) และ **เล่นฝึก** เปิดมือนั้นแบบเล่นปกติ — ทั้งหมดไม่นับอันดับ',
          en: '**See the answers** (on the leaderboard of a week that is over, and on the contest page) opens when the week is over, without logging in: all 10 boards with everyone’s results (how many made it, the average score, players by tricks taken). **Review your play** opens a board you finished at the usual summary (the analysis, the replay with all four hands, playing it again), and **Practise** opens the board as an ordinary hand — none of it is ranked.',
        },
        {
          th: '**โปรไฟล์**: แตะชื่อในตารางอันดับ (หรือ **🏅 ถ้วยของฉัน** ในหน้าการแข่ง) เพื่อดูตู้ถ้วยและผลแต่ละสัปดาห์ — อันดับ 1–3 ของสัปดาห์ได้ถ้วย 🥇🥈🥉 (เท่ากันได้ถ้วยเดียวกัน) หลังจบสัปดาห์ ทุกคนดูโปรไฟล์ได้',
          en: '**Profile**: tap a name on the leaderboard (or **🏅 My trophies** on the contest page) to see the trophy case and weekly results — places 1 to 3 of a week win a 🥇🥈🥉 trophy (a tie shares it) once the week is over. Anyone can see a profile.',
        },
      ],
    },
    { kind: 'h', text: { th: 'แจ้งปัญหา / ข้อเสนอแนะ', en: 'Report a bug / feedback' } },
    {
      kind: 'p',
      text: {
        th: 'เจอบั๊กหรืออยากเสนออะไร กดปุ่ม**ติดต่อ**ที่มุมขวาล่างของหน้าแรก แล้วกด**ส่งอีเมล** จะเปิดอีเมลถึงผู้พัฒนาที่มีหัวเรื่องและข้อมูลช่วยหาบั๊ก (หน้าที่เปิด ภาษา เบราว์เซอร์) ใส่ไว้ให้แล้ว เขียนเล่าเพิ่มแล้วส่งได้เลย ถ้าเครื่องไม่มีโปรแกรมอีเมล กด**คัดลอก**ที่อยู่อีเมลไปส่งเองแทน',
        en: 'Found a bug or have an idea? Press **Contact** at the bottom right of the home page, then **Send email**: it opens an email to the developer with the subject and some details that help find bugs (the page, the language, the browser) already filled in. Add what happened and send it. With no mail app on the device, press **Copy** and write to the address yourself.',
      },
    },
    { kind: 'h', text: { th: 'ฝึกยังไงให้ได้ผล', en: 'How to practise well' } },
    {
      kind: 'list',
      items: [
        {
          th: 'เริ่มด้วยโหมดมือใหม่ จนลงไพ่ถูกกติกาได้คล่อง',
          en: 'Start with beginner mode until you play legal cards with ease',
        },
        {
          th: 'ก่อนลงใบแรก นับ [[winner]] หรือ [[loser]] แล้ววางแผน (บทที่ 7)',
          en: 'Before the first card, count [[winner|winners]] or [[loser|losers]] and make a plan (chapter 7)',
        },
        {
          th: 'เล่นให้จบโดยไม่ใช้คำใบ้ แล้วดูหน้าสรุปว่าพลาดตรงไหน',
          en: 'Play the hand out without hints, then see on the summary where you went wrong',
        },
        {
          th: 'กด "เล่นมือนี้ใหม่" แล้วแก้จุดที่พลาด',
          en: 'Press "Play this hand again" and fix the mistake',
        },
        {
          th: 'คล่องแล้วตั้งความยากเป็น **พอดี** — contract ทำได้พอดี ไม่มี trick เหลือ ต้องเล่นถูกทุกใบ',
          en: 'Once you are comfortable, set the difficulty to **Exact** — the contract makes with no trick to spare, so every card has to be right',
        },
        { th: 'ดูความก้าวหน้าในหน้า**สถิติ**', en: 'Follow your progress on the **Stats** page' },
      ],
    },
  ],
};
