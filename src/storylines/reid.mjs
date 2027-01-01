import { C, chance, randFloat, round1 } from '../core/util.mjs';
import { clampAll, debtDropText } from '../derive.mjs';
import { measuredLedger } from '../events.mjs';
import { legendCap, legendCount, markReady, personAsk, personPass } from '../legends/legends.mjs';
import { eventScreen } from '../screens.mjs';
import { tl } from '../timeline.mjs';

/* ═══════════ 隱藏事件：那個沒有人請得動的人 ═══════════
 * 艾芙琳·瑞德不看估值，不看排名，不回任何一封信。
 * 但她一直在看。而且她記得你做過的每一個選擇。
 * （條件不會顯示在任何地方。只有一路做對的人，才會在某個季度看到這一幕。）
 *
 * 她的信到的那一季是一個抉擇（legends.mjs 的 personAsk）：抉擇頁的內文是 body，請她來之後那一頁的內文是 after；
 * take／pass 是兩個選項，declined 是不請她那一頁的內文。不請，這一局她不會再寄信（state.legendMet.reid）。
 */
/* 她在會議室裡說的那一句：名冊上的台詞，也是請她來之後那一頁的最後一行 */
const REID_LINE = '「我不是回來幫你們跑得更快的。我是回來確保有人在終點等著。」';

/** 瑞德：名冊上的那一筆（收下時整份推進 state.staff）與她那一頁的字 */
export const REID = {
  id: 'reid', name: '艾芙琳·瑞德', honor: '這個領域的奠基者之一',
  tier: 5, ethic: 3, cap: 0.20, align: 0.26, debtCut: 6, voice: 0.40, talent: 15,
  line: REID_LINE,
  title: '一封沒有署名的信',
  miss: '她看了你這些年做的每一個決定。這一局，她沒有寄信來。',
  kicker: '？？？',
  body: [
    '信是手寫的，寄到公司的實體地址，沒有署名，只有一行字：',
    '',
    '　　「我看了你們這些年做的每一個決定。星期四我有空。」',
    '',
    '你的助理不知道該怎麼處理這封信。你知道。',
    '',
    '艾芙琳·瑞德的名字在教科書裡出現過兩次。',
    '',
    '第一次是在一條以她為名的定理旁邊：一個系統的目標如果是從行為推論出來的，',
    '那麼在資料稀疏的地方，它會推論出一個看起來非常合理、但是跟真實目標無關的東西。',
    '她三十一歲寫下這件事。當時沒有人覺得那有什麼實務上的意義。',
    '',
    '第二次是那份規範 —— 前沿模型上線之前要跑的那一組評估，最早的版本是她起草的。',
    '七頁，後面附了一份她自己列的清單，標題是「這份文件擋不住的東西」。',
    '清單上有十四項。到今天為止，被補起來的是六項。',
    '',
    '後來，她在領完獎的三個月後公開退出了整個產業，',
    '說她不想參與一場「所有人都在賭別人會先煞車」的競賽。',
    '',
    '她領獎那天的演說只有十一分鐘。最後一段是這樣的：',
    '',
    '　　「我這輩子做的事，是讓這個東西變得可以被信任。',
    '　　　我現在不確定，我們還有沒有時間把那件事做完。」',
    '',
    '此後她拒絕了每一家公司、每一場訪問、每一筆錢，沒有一次例外。',
  ],
  after: [
    '星期四她來了，帶著三個硬碟和一疊沒有發表過的筆記 ——',
    '那是她離開以後一個人做的可解釋性工作，沒有算力、沒有團隊、沒有截止日期。',
    '其中有一整套方法，能讓模型的內部狀態變成人類讀得懂的東西。',
    '這個產業裡沒有任何一個人擁有這些。',
    '',
    '她在會議室裡只說了一句話：',
    '',
    '「' + REID_LINE.slice(1, -1) + '」',
  ],
  ref: '瑞德是虛構人物，但她那條定理對應的是一條真實的研究線：從行為反推目標，在資料稀疏處會得到看似合理卻錯誤的目標 —— 見 Amodei et al.《Concrete Problems in AI Safety》(2016) 與 Hadfield-Menell et al.《Inverse Reward Design》(NeurIPS, 2017)；DeepMind 的規格遊戲 (specification gaming) 案例庫收錄了數十個真實發生過的例子。部署前評估規範的現實對應物包含 NIST AI Risk Management Framework (2023) 與各前沿實驗室自訂的能力門檻政策。',
  take: { label: '請她來', tag: '「我不是回來幫你們跑得更快的。我是回來確保有人在終點等著。」' },
  pass: { label: '收起那封信', tag: '信紙照原來的折痕折好，放回了信封。' },
  declined: ['星期四過去了。', '信封上的郵戳是星期一。'],
};

function virtueScore(state) {
  let score = 0;
  score += (state.openReports || 0) * 2;
  score += (state.hardAppeals || 0) * 2;
  score += state.treatySigned ? 1 : 0;
  score += state.exportUsed ? 1 : 0;
  score += Math.min(4, Math.floor(state.accord / 25) * 2);
  score += (state.coverups === 0 && state.sins < 0.5) ? 3 : 0;
  score += (state.lostStaff || []).length === 0 ? 2 : 0;
  score += Math.min(4, Math.floor((state.cleanQ || 0) / 5));
  score += state.staff.some((member) => member.ethic >= 3) ? 2 : 0;
  return score;
}

/** 她的條件在這一刻成立：能力 28 以上、沒有掩蓋、sins 不到 0.6、沒有人離職、virtueScore 12 以上。不看季數與名額。 */
export const reidReady = (state) => !(state.cap < 28)
  && !(state.coverups > 0 || state.sins >= 0.6)
  && !((state.lostStaff || []).length > 0)
  && !(virtueScore(state) < 12);

/**
 * 每季一開頭記條件成立（名額滿、turn 16 之前照記，結局頁讀），然後才是來過沒有、季數、名額與機率。
 * 機率過了先演抉擇頁（personAsk），不請她就記時間線、演婉拒頁，什麼數字都不動；請她來才入隊、跑能力與對齊那一段。
 */
export async function checkLegend(state) {
  const ready = reidReady(state);
  if (ready) markReady(state, 'reid');
  if (state.reid || state.legendMet.reid !== undefined || state.turn < 16 || !ready) return;
  if (legendCount(state) >= legendCap(state)) return;
  if (!chance(0.30 * Math.pow(0.45, legendCount(state)))) return;
  const ask = { kicker: REID.kicker, gold: true, title: REID.title, body: REID.body, ref: REID.ref, color: C.Grn };
  if (!(await personAsk(state, 'reid', ask, REID))) {
    await personPass(state, 'legend', REID.name, ask, REID);
    return;
  }

  state.reid = true;
  state.staff.push({ ...REID });
  const was = { trust: state.trust, mood: state.mood, board: state.board, talent: state.talent };
  state.talent += REID.talent;
  const capJump = randFloat(1.8, 3);
  const alignJump = randFloat(16, 24);
  state.cap += capJump;
  state.align += alignJump;
  const debtWas = state.debt;
  state.debt = Math.max(0, state.debt - 18);
  state.trust += 15; state.mood += 8; state.board += 10;
  clampAll(state);
  tl(state, 'legend', '艾芙琳·瑞德加入了 Prophecy', '奠基者之一 · 退出後第一次回到這個產業');

  const debtPart = debtDropText(debtWas, state.debt, state);
  await eventScreen(state, {
    kicker: REID.kicker,
    gold: true,
    title: REID.title,
    body: REID.after,
    fx: [
      '能力 +' + round1(capJump) + '、對齊 +' + round1(alignJump) + (debtPart ? '、' + debtPart : ''),
      measuredLedger(state, Object.keys(was), was),
      C.Grn + '訓練效率 +20%　對齊效率 +26%　每季安全債 -6　公開呼籲 +40%' + C.reset,
      C.gray + '她之所以會來，是因為這一路上：沒有掩蓋、沒有人離職，爭議決策也幾乎沒有。' + C.reset,
    ],
    ref: REID.ref,
    color: C.Grn,
  });
}
