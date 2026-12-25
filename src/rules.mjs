import { LEVELS, levelOf } from './core/levels.mjs';
import { capBegin, capEnd, flush, out, paged } from './core/term.mjs';
import { C, screenW, syncW, termRows, titleRule, wrap } from './core/util.mjs';
import { readinessShown } from './derive.mjs';

/* ═══════════ 遊戲說明 ═══════════
 * 玩家從標題畫面的「遊戲說明」（state 是 null）與查看資訊的「規則與能力等級表」進來。本文是 RULE_SECTIONS 的段：
 * 基底段（when 是 null）局中一定印，其餘的段在它的條件成立之後才印，順序照表；標題畫面印基底段（onTitle 是 false 的不印）
 * 與 RULE_TITLE_HINT 那一行，同一份 state 換開局印的是同一頁。本文之後補空行補到 paged() 一頁，能力等級表從下一頁開頭、只印名字。
 * 加一段：表裡加一列，test/contract/layout.test.mjs「遊戲說明」那一組的條件表也加一列（沒加就紅；跟別段同一條條件的寫同一支）。
 */

/*
 * 說明頁的段，一列一段：when(state) 回 true 才印（null 是基底段；條件只讀 state 裡現有的欄位）；onTitle 是 false 的基底段
 * 標題畫面不印（標題畫面本文 44 欄 12 行以內）。text 是一行的字串或兩行的陣列，每一行各自照 screenW − 6 折行；
 * rows 是 44 欄折行之後整段的行數上限。安全債 L2 那一頁（riskSeen）才介紹，那之前印的段不寫它。
 * 各段的字是設計定的。test/contract/rules-sections.test.mjs 守其中幾段在不在、印的條件與順序（哪幾段寫在那一支的檔頭）。
 */
export const RULE_SECTIONS = [
  {
    id: 'goal', rows: 2,
    when: null,
    text: '你的目標：2045 年之前、搶在對手之前抵達 L10 AGI，而且不要把世界弄壞。',
  },
  {
    id: 'quarter', rows: 2,
    when: null,
    text: '每一季你只能做一件事。查看資訊不算時間。',
  },
  {
    /* 選行動的鍵（每一個行動綁一個不會動的鍵，才能靠肌肉記憶；還沒解鎖的號碼空著）：局中一定印；
       標題畫面不印，那一頁的本文已經滿 12 行。這一段的字 76 欄；46 欄的終端 screenW 是 44（util.mjs 的 syncW 取終端欄數減 2），照 screenW − 6 一行折 38 欄，兩行 */
    id: 'keys', rows: 2, onTitle: false,
    when: null,
    text: '按左欄那一鍵就選，沒解鎖的號碼空著；⌫ 是 Backspace，↑/↓ 讀說明，h 查看資訊。',
  },
  {
    id: 'choice', rows: 2,
    when: null,
    text: '每一個選擇都算數。沒有存檔，不能倒帶。',
  },
  {
    id: 'terminal', rows: 2,
    when: null,
    text: '建議在 98 欄寬度、50 列高度以上的終端機遊玩。',
  },
  {
    id: 'align', rows: 2,
    when: (state) => state.alignSeen === true,
    text: '對齊高，不代表你看得懂它，只代表驗過的沒出錯；結局看它跟得上能力多少。',
  },
  {
    /* 就緒那一格：跟儀表板上那一格同一道閘（derive.mjs 的 readinessShown，對齊研究上選單那一級起） */
    id: 'columns', rows: 2,
    when: (state) => readinessShown(state),
    text: '就緒是對齊除以能力：能力衝得比對齊快，這一格就往下掉；綠的時候你還跟得上它。',
  },
  {
    /* 爭議決策：團隊頁底下那一欄局中一定印（roster.mjs 的 rosterScreen），這一句也局中一定印；標題畫面不印 */
    id: 'sins', rows: 2, onTitle: false,
    when: null,
    text: '爭議決策是說得過去、但不好看的那些選擇的累計：它會慢慢淡掉，高的時候人會走。',
  },
  {
    /* 董事會與全球監管兩欄：開局就在儀表板上，但這一段講監管拖慢誰，不在標題畫面印，跟對齊那一段同一條條件 */
    id: 'board', rows: 4,
    when: (state) => state.alignSeen === true,
    text: [
      '董事會信心是董事會對你的耐心。太低，沒人肯投資；歸零，他們會換掉你。',
      '全球監管高不一定是壞事：它拖慢每一家，對能力跑在對齊前面的那一家最狠。',
    ],
  },
  {
    /* 對齊效率是什麼：長明的第二級演過（state.rel.changming 到 2）那一季起印 ——
       從那一季起，選單、結算句與對手頁會出現這個數；名字跟 derive.mjs 的 ALIGN_EFF_LABEL 同一個 */
    id: 'aligneff', rows: 2,
    when: (state) => (state.rel.changming || 0) >= 2,
    text: '對齊效率：人走了做得慢、評估給了量不準；之後對齊往上的每一筆都照它打折',
  },
  {
    /* 推出產品是什麼：推出產品上選單（L1）那一季起印；授權收入從第一季就有、推出產品是推向大眾，這個定調是設計定的 */
    id: 'product', rows: 2,
    when: (state) => Boolean(state.unlocked && state.unlocked.deploy),
    text: '公司從第一季就有授權收入；推出產品是把模型推向大眾。',
  },
  {
    /* 估值看什麼：跟 product 同一個條件，推出產品上選單（L1）那一季起印 */
    id: 'value', rows: 2,
    when: (state) => Boolean(state.unlocked && state.unlocked.deploy),
    text: '估值看的是每季都會進來的授權收入和模型本身；推出產品那一筆只來一次，不算。',
  },
  {
    /* 價錢跟著什麼漲：局中一定印、L0 也印，這一點是設計定的；標題畫面不印，那一頁的本文已經滿 12 行 */
    id: 'price', rows: 2, onTitle: false,
    when: null,
    text: '價錢只跟著你自己漲：你越強，想做的每一件事就越貴，好事也一樣。',
  },
  {
    id: 'treaty', rows: 2,
    when: (state) => Boolean(state.unlocked && state.unlocked.treaty),
    text: '業界安全協定在選單上，是請其他 AI 公司一起守的安全規矩。安全不只看你一家。',
  },
  {
    id: 'risk', rows: 2,
    when: (state) => state.riskSeen === true,
    text: '風險是這一季會不會出事；落差是它能做，但你還沒驗過的那一段。',
  },
  {
    id: 'historic', rows: 2,
    when: (state) => state.timeline.some((entry) => entry.kind === 'historic'),
    text: '歷史級事件，指的是發生了就回不去的事；框著金邊的那幾頁，時間線上都留著。',
  },
  {
    id: 'opensource', rows: 2,
    when: (state) => state.osCount > 0,
    text: '開源提案：學界要你們把上一代模型公開。放出去，對手也拿得到；回答記在時間線。',
  },
  {
    id: 'dawn', rows: 2,
    when: (state) => state.dawn.revealed === true,
    text: '國家級計畫是一個國家自己的 AI 計畫，在查看資訊的對手頁；全球監管綁不住它。',
  },
  {
    id: 'accord', rows: 2,
    when: (state) => Boolean(state.unlocked && state.unlocked.accord),
    text: '全球共管協議在選單上，談的是各家公司與各國簽同一份；它要所有人一起贏。',
  },
];

/*
 * 建議的終端大小（說明頁 terminal 那一段與 README 的數字）：cols 是版面寬度到頂（screenW 96）的那一個欄數，
 * 再寬版面不變、再窄就有字被截；rows 是全開 14 項的行動選單、最滿的儀表板一行都不丟的最小列數。
 * test/contract/terminal-size.test.mjs 守這兩個數與那兩句。
 */
export const TERM_SIZE = { cols: 98, rows: 50 };

/* 標題畫面（state 是 null）那一份在基底段之後多印的一行；局中不印 */
export const RULE_TITLE_HINT = {
  id: 'hint', rows: 1,
  text: '這一頁還有幾段，等你玩到之後就會出現。',
};

/* 這一份 state 該印的段：標題畫面是基底段（onTitle 是 false 的除外）與提示行；局中是基底段與條件成立的解鎖段，照表的順序 */
export const rulesSections = (state) => (state === null
  ? RULE_SECTIONS.filter((section) => !section.when && section.onTitle !== false).concat(RULE_TITLE_HINT)
  : RULE_SECTIONS.filter((section) => !section.when || section.when(state)));

/* 遊戲說明那一頁；state 是 null 時印標題畫面那一份（rulesSections）、等級表不標目前那一級 */
export async function rulesScreen(state) {
  syncW();
  const prev = capBegin();
  out();
  out(titleRule('遊戲說明'));
  out();
  rulesSections(state).forEach((section, i) => {
    if (i) out();
    /* text 是兩行的陣列時一行一行折，中間不空行 */
    for (const line of [].concat(section.text)) for (const row of wrap(line, screenW - 6)) out('   ' + row);
  });
  flush();
  const lines = capEnd(prev);
  /* 補空行補到 paged() 一頁的行數，等級表就從下一頁開頭；per 跟 paged() 算的同一條式子（標頭是 [''] 一行） */
  const per = Math.max(6, termRows() - 1 - 4);
  while (lines.length % per) lines.push('');
  const at = capBegin();
  out('  ' + C.bold + '能力等級' + C.reset);
  out();
  const cur = levelOf(state ? state.cap : 0);
  LEVELS.forEach((l, i) => {
    const on = state && i === cur;
    out('   ' + (on ? C.Cyn + '❯ ' : '  ') + (on ? C.bold : C.gray) + l.n + C.reset);
  });
  out();
  flush();
  await paged([''], lines.concat(capEnd(at)));
}
