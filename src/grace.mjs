import { aliveRivals } from './core/levels.mjs';
import { C, pick, strip } from './core/util.mjs';
import { clampAll } from './derive.mjs';
import { eventScreen } from './screens.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 堅持好事，總會有回報 ═══════════
 * 每一個「明明可以不做」的選擇都會被記下來。
 * 累積到一定程度，那些人會回來 —— 而且會記得是為了什麼。
 */
/** 記一件善行：state.grace 加 1。deed 是一句話寫做了什麼，連同年季存進 state.goodDeeds；不給就只加次數。 */
export function grace(state, deed) {
  state.grace = (state.grace || 0) + 1;
  state.goodDeeds = state.goodDeeds || [];
  if (deed) state.goodDeeds.push({ y: state.year, q: state.q, deed });
}

/**
 * 善意回報那幾頁跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，查不到讀原字
 * （原字留在原位）。hangzhou 是開源那一格那一版、taipei 是台北那一版，兩版用同一組短鍵。
 *   g2Hearing   回報 g2 內文第 1 個元素（聽證會上誰手上有三份不利的報告）
 */
export const GRACE_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: { g2Hearing: '那場聽證會本來是衝著你們來的。人大代表手上有三份不利的報告。' },
  taipei: { g2Hearing: '那場聽證會本來是衝著你們來的。立委手上有三份不利的報告。' },
});

/* GRACE_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const graceWord = (state, key) => (GRACE_ORIGIN_WORDS[state.origin] || {})[key];

/* 善行紀錄裡最後 maxDeeds 件不同的事，照發生的先後：同一句記過幾次只留最後那一次（第三頁那封信一件事只列一次） */
function lastDistinct(deeds, maxDeeds) {
  const out = [];
  for (let i = deeds.length - 1; i >= 0 && out.length < maxDeeds; i--) {
    if (!out.some((one) => one.deed === deeds[i].deed)) out.unshift(deeds[i]);
  }
  return out;
}

/** 善意累積到 at 時演的那三頁（g1～g3，一次一頁，checkGrace 畫；--audit 也畫） */
export const GRACE_CHAIN = [
  {
    at: 3, key: 'g1',
    kicker: '回報 · 你沒有注意到的那些人',
    title: '有人把你們的名字寫在論文的致謝欄裡',
    body: (state) => [
      '不是一篇，是十四篇。來自六個國家，大部分你們從來沒有聽過的實驗室。',
      '',
      '他們用的是你們公開的評估流程、你們釋出的失敗案例、',
      '以及那些你們大可以不公開的東西。',
      '',
      '其中一篇的致謝欄寫著：',
      '「感謝那家願意把自己做錯的地方寫下來的公司。」',
    ],
    fx: (state, measure) => {
      const was = { trust: state.trust, mood: state.mood, talent: state.talent };
      state.trust += 9; state.mood += 5; state.talent += 5;
      return measure(state, Object.keys(was), was);
    },
  },
  {
    at: 5, key: 'g2',
    kicker: '回報 · 有人替你說話',
    title: '聽證會上，替你說話的是你沒見過的人',
    body: (state) => [
      /* 通用版讀作證過沒有（state.testified）：沒作證過不寫聽證會是衝著你們來的 */
      graceWord(state, 'g2Hearing') || (state.testified > 0
        ? '那場聽證會本來是衝著你們來的。議員手上有三份不利的報告。'
        : '那場聽證會你們沒有被傳喚，議題卻是你們。議員手上有三份不利的報告。'),
      '',
      '然後證人席上坐下了四個人：一位公衛學者、一位前監管官員、',
      '一位開源社群的維護者，還有一位兒童腫瘤科醫師。',
      '',
      '他們彼此不認識。他們作證的內容也不一樣。',
      '但他們都提到了同一件事 —— 你在某個時候，做了一個對你自己不利的決定。',
      '',
      '散會之後你想去道謝，他們已經走了。',
    ],
    fx: (state, measure) => {
      const was = { trust: state.trust, mood: state.mood, board: state.board, reg: state.reg };
      state.trust += 14; state.mood += 8; state.board += 6; state.reg -= 3;
      const alive = aliveRivals(state);
      if (alive.length) { const rival = pick(alive); rival.care *= 1.12; }
      return measure(state, Object.keys(was), was);
    },
  },
  {
    at: 8, key: 'g3',
    kicker: '回報 · 他們記得是為了什麼',
    title: '在你最需要的那一天，他們一個一個出現了',
    body: (state) => {
      const deeds = lastDistinct(state.goodDeeds || [], 3);
      const lines = [
        '這件事沒有人組織，也沒有人發起。',
        '',
        '公開信在四十八小時內累積了兩萬三千個署名：研究者、醫師、',
        '前員工、競爭對手的工程師、以及大量你根本不認識的人。',
        '',
        '信的正文只有一段，列的是你做過而且對你自己不利的那些事。',
        '',
      ];
      for (const deed of deeds) lines.push('　　' + deed.y + ' 年 Q' + deed.q + '　' + deed.deed + '。');
      lines.push('');
      lines.push('署名的人大多沒有親眼看過其中任何一件。');
      lines.push('但每一件都有人在場，而他們記得。');
      lines.push('');
      lines.push('從今天起，如果你們出了事，這個世界願意先聽你解釋。');
      return lines;
    },
    fx: (state, measure) => {
      const was = { trust: state.trust, mood: state.mood, board: state.board, talent: state.talent };
      state.trust += 20; state.mood += 14; state.board += 12; state.talent += 8;
      state.graceShield = true;
      return measure(state, Object.keys(was), was) +
             '　／　' + C.Grn + '你獲得了一次緩衝：下一次本該重創你的事故，會有人替你擋一次。' + C.reset;
    },
  },
];

/**
 * 善意（state.grace）累積到門檻時，畫 GRACE_CHAIN 裡的下一頁、套用效果。一次最多一頁，每一頁一局只出現一次。
 * measure 傳 events.mjs 的 measuredLedger，結算句用它寫出實際改了多少。
 */
export async function checkGrace(state, measure) {
  const goodwill = state.grace || 0;
  for (const st of GRACE_CHAIN) {
    if (state.graceDone && state.graceDone[st.key]) continue;
    if (goodwill < st.at) continue;
    state.graceDone = state.graceDone || {};
    state.graceDone[st.key] = true;
    /* measure 是 events.mjs 的 measuredLedger，loop.mjs 傳進來，三格的結算句都用它量帳。這一檔不 import events.mjs：
       events.mjs 已經 import 這一檔（effect() 的 grace 動詞），反過來 import 就是一個循環 */
    const fx = st.fx(state, measure);
    clampAll(state);
    tl(state, 'grace', st.title, '善意累積 ' + goodwill + '　→　' + strip(fx).split('　／　')[0]);
    await eventScreen(state, {
      kicker: st.kicker,
      title: st.title,
      body: st.body,
      fx: [fx],
      color: C.Grn,
    });
    return;
  }
}
