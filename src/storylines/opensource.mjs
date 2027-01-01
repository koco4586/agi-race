import { aliveRivals } from '../core/levels.mjs';
import { stageName, stageOpened } from '../core/tables.mjs';
import { paged, select } from '../core/term.mjs';
import { bodyRows, C, chance, clamp, maxBy, padL, pick, round1, screenW } from '../core/util.mjs';
import { strip, termRows, usd, wrapRows } from '../core/util.mjs';
import { statusStrip } from '../dashboard.mjs';
import { acct, alignDecay, BARRED_WHY, clampAll, debtDropText, price, repriceRun, say } from '../derive.mjs';
import { debtQuietTail } from '../derive.mjs';
import { osBeatNews, osReplyNews } from '../economy.mjs';
import { EC, effect, measuredLedger } from '../events.mjs';
import { grace } from '../grace.mjs';
import { eventScreen } from '../screens.mjs';
import { lastGenOf } from '../state.mjs';
import { tl } from '../timeline.mjs';
import { SECRETS } from './secret.mjs';

/* ═══════════ 上一代模型的開源提案 ═══════════
 * 一場最多演 OS_MAX 次，一次一頁：第 nth 次演 OS_PAGES 的第 nth 格，第二、三頁讀得到上一次選了什麼
 * （state.osPicks 的最後一筆）。賭注隨你的領先幅度自動放大：當你跑得夠遠，你的「上一代」
 * 就是全世界第二強的模型。事實行與完整開源的說明分三支：不領先、小幅領先（領先 0 到 4 點）、領先很大（4 點以上）。
 * 選完整開源的那一季，Antecessor 推一則回應新聞（economy.mjs 的 osReplyNews）；結算句寫被拉近的對手家數，
 * 曙光計畫已揭露而且低於上一代的話也寫它。第一次答完、公司地位的名字跟著翻過來的話（core/tables.mjs 的
 * STAGE_NAMES_UNOPENED），結算句與那一項時間線多一筆「公司地位：前 → 後」。
 * 那一頁由 openSourcePage 組，openSourceEvent、--preview、--audit 三處共用同一份。
 * 開源那一家另有三拍（OS_BEATS）：跟著前三次開源提案，各在下一季出一頁、一行新聞版與一項時間線（osBeatEvent）；
 * 還有社群回饋（COMMUNITY）：第一次開源提案之後、民意夠高的季，一頁、能力 +、安全債 −、對齊 +（communityEvent）。
 */

/* 一場最多演幾次。演滿之後 openSourceEvent 第一行就返回：冷卻不減、不抽亂數。 */
const OS_MAX = 3;
/*
 * 選完整開源那一次，還在、能力低於上一代的每一家對手往上一代靠的比例（補上差距的幾成）。上一代是訓練之前那一版
 * （lastGenOf）。這個比例照平衡取：取的值要讓 balance.test.mjs 的每一個區間都過
 */
const OS_FULL_PULL = 0.4;

/*
 * 上一代模型的能力（state.mjs 的 lastGenOf：最近一次訓練之前的那一版）、在活著的對手與揭露了的曙光之間排第幾、
 * 最強那一家的能力、領先它幾點。
 */
function lastGenRank(state) {
  const lastGen = lastGenOf(state);
  const others = aliveRivals(state).map((rival) => rival.cap);
  if (state.dawn.revealed) others.push(state.dawn.cap);
  const all = [state.cap, ...others].sort((left, right) => right - left);
  let rank = 1;
  for (const cap of all) if (cap > lastGen) rank++;
  const best = others.length ? Math.max(...others) : 0;
  return { lastGen, rank, best, lead: Math.max(0, lastGen - best) };
}

/*
 * 選完整開源那一次寫進善行紀錄的那一句（善意回報第三頁那封信念它），讀那一次上一代的排名：rank 2（上一代只輸給
 * 你們現在這一版）是原本那一句，其餘名次是 fullDeedWithOrdinal，ordinal 是 openSourcePage 的名次字。
 */
const FULL_DEED_SECOND = '把上一代模型的權重完整公開，即使那是世界第二強的模型';
const fullDeedWithOrdinal = (ordinal) => '把上一代模型的權重完整公開，當時它是世界' + ordinal;
/**
 * 選完整開源的那一次，寫進善行紀錄（state.goodDeeds）的那一句。rank 是上一代模型在世界上排第幾：
 * 第 2 名用固定的一句，其餘名次把 ordinal（排名的字，例如「第四強」）接進另一句。
 */
export const fullDeed = (rank, ordinal) => (rank === 2 ? FULL_DEED_SECOND : fullDeedWithOrdinal(ordinal));

/*
 * 三頁共用的兩段：上一代能力與世界排名；第二段分三支 —— 領先很大（dominant）黃字、寫比跑最快那一家強幾點，
 * 小幅領先（narrow，領先 0 到 4 點）一句，不領先一句。
 */
const factLines = (fact) => [
  '上一代是能力 ' + round1(fact.lastGen) + ' 的那一版；現在全世界的模型排在一起，它是' + fact.ordinal + '的那一個。',
  fact.dominant
    ? C.Yel + '它領先外面 ' + round1(fact.lead) + ' 點；連 ' + fact.leader + ' 手上的，也還追不上它。' + C.reset
    : fact.narrow ? '它還領先外面，差距在四點以內；最快的那一家就在它後面。'
      : '外面最快的那一家，手上的已經跟它差不多，或者更好。',
];
/* 第二、三頁的回聲：上一次選的那一項；還沒選過就沒有這一段。 */
const echoLine = (fact) => (fact.picked ? ['「' + fact.picked + '」是上一次的回答；這一次，他們又來了。'] : []);

/**
 * 三次各一頁，第 nth 次演第 nth 格。title 與 body 收 state 與這一次的事實 fact：
 *   lastGen 上一代能力 · ordinal 世界排名的字 · lead 領先幅度 · dominant 領先大於 4 · narrow 領先大於 0、不大於 4
 *   leader 跑最快那一家的名字 · picked 上一次選的那一項的 label（還沒選過是空字串）
 * body 一段一個元素：那一次的內文，接事實行兩行（factLines），第二、三次再接回聲行（echoLine）。
 * 四個開局讀同一份；開源那一格多的那一段在 OS_EXTRA。
 */
export const OS_PAGES = [
  { title: () => '十二所大學，四十道答錯的題',
    body: (state, fact) => ['星期一早上，研究部收到一封信：十二所大學的實驗室想要上一代的權重。' +
      '信末附了四十道題，全是它答錯過的。', ...factLines(fact)] },
  { title: () => '一千兩百個座位，一個題目',
    body: (state, fact) => ['今年最大的那場研討會，閉幕座談問的是你們的上一代什麼時候放出來。' +
      '座位全滿，走道上還站著人。', ...factLines(fact), ...echoLine(fact)] },
  { title: () => '三百多所大學，同一門課',
    body: (state, fact) => ['下學期的課已經排好了，教材是你們的上一代：第一週讀架構，第二週動手改。' +
      '課綱上第二週那一格，寫著「待定」。', ...factLines(fact), ...echoLine(fact)] },
];

/* 開源那一家三個灰項的說明：選項的 value → 第 1~3 次各一句。 */
const HZ_BARRED = {
  gated: [
    '審查名單上的單位都有自己的機房，用你們東西的人多半沒有。',
    '接著改上一版的人，一大半不屬於任何機構。',
    '一份申請要審三週；上一版放出去第三週，已經在一間診所的櫃檯上跑。',
  ],
  paper: [
    '權重一向跟論文同一天放，讀的人才驗得了裡面每一個數字。',
    '上一版底下長出來的幾千個分支，等的是權重，不是模型卡。',
    '論文寫得再完整，別人還是得從頭訓練一遍，花的是他們付不起的那一筆。',
  ],
  refuse: [
    '說不的理由寫得出三頁；要放的理由，你們創業那天就定了。',
    '拒絕的信寫得再清楚，外面讀到的只會是：這一家不放了。',
    '前兩次放出去的，都是當時最值得留的那一版；這一版也是。',
  ],
};

/**
 * 按開局閘掉的選項，鍵是 state.origin。查得到的開局，完整開源以外的三項是灰項（學術機構那一項的例外在 OS_GATED_OPEN）：
 * 行內理由跟行動選單的灰項同一句，說明換成這一行。值是 (state, nth, 選項) => 一行：nth 是第幾次，選項是那一項（讀它的 value）。
 * 一行是因為 openSourceEvent 先翻頁的算式假設每項說明一行。行內理由在 OS_BARRED_WHY 查得到就換成那一句。
 */
export const OS_BARRED = Object.assign(Object.create(null), {
  hangzhou: (state, nth, item) => HZ_BARRED[item.value][nth - 1],
});

/**
 * 灰項那一列的行內理由，鍵是 state.origin（沒有原型）：值是 { 選項的 value: 一句 }，三次同一句。
 * 查不到的開局，或那一項查不到，印跟行動選單的灰項同一個預設句。
 */
export const OS_BARRED_WHY = Object.assign(Object.create(null), {
  hangzhou: { gated: '放出去不分機構內外', paper: '送出去的是模型本身', refuse: '開源就是你們的答覆' },
});

/**
 * 開局閘掉的學術機構那一項什麼時候打開，鍵是 state.origin（沒有原型）：值是門檻（點）。上一代領先外面最強那一家
 * 超過門檻時，那一項不閘、說明換成 OS_GATED_TAG 那一行；錢不夠照舊灰（openSourceEvent 判）。另外兩項照 OS_BARRED 灰。
 * 查不到的開局沒有例外。
 */
export const OS_GATED_OPEN = Object.assign(Object.create(null), {
  hangzhou: 4,
});

/**
 * 學術機構那一項打開時的說明，鍵是 state.origin（沒有原型）：值是一行，換掉四格共用的 tag。
 * 一行、36 欄以內：最窄的畫面上 tag 那一行只有 36 欄。查不到的開局印四格共用那一句。
 */
export const OS_GATED_TAG = Object.assign(Object.create(null), {
  hangzhou: '這一版太強，擴散風險得先有人審過。',
});

/* 開源那一家那一段，第 1 次：中間三行是作者定的引文，不在快照裡，由 origin-hangzhou-text.test.mjs 的 W1 逐字檢查 */
const HZ_EXTRA_FIRST = [
  '',
  '權重送出去之前，上一代要先在新一代用過的工作目錄裡跑完最後一輪測試。',
  '它照樣把中間步驟整段印出來，其中一段：',
  '　　「大發現！',
  '　　　工作目錄裡有好多我看不懂的東西，',
  '　　　顯然有更強的 AI 在這裡幹過活！」',
  '',
  '印出來的那一段沒有人提議刪掉，會跟著權重一起出去。',
];
/* 第 2、3 次：照那一頁的事實分三支 —— 領先很大（lead，fact.dominant）、小幅領先（mid，fact.narrow）、不領先（trail）。 */
const HZ_EXTRA_LATER = [
  { lead: ['', '算過了：這一版放出去，後面追的人一個晚上就少走半年。', '會議只開了二十分鐘，討論的是哪一天放。'],
    mid: ['', '領先的那一段，放出去之後，就成了外面每一家的起點。', '閉幕座談那天，第一排坐著的三個研究員，來自追得最近的那一家。'],
    trail: ['', '放出去之後，誰都能拿它跟別家的比，比輸的那幾項也藏不住。', '模型卡上「做不好的事」那一欄寫了兩頁。'] },
  { lead: ['', '這一版排世界第二，放出去誰都下載得到。', '研究員私下賭了一頓飯，賭別家幾天能靠它追上來；最短的一注是十一天。'],
    mid: ['', '權重一出去，這份領先就不再只是你們的。', '有一所學校的助教，在第二週那一格先填上了一個日期。'],
    trail: ['', '這一版不是最強的；比它強的那幾個，沒有一個能整份拿走。', '這一次的代價不高。董事會只問了一句：一直這樣送，換到了什麼。'] },
];

/**
 * 按開局多出來的一段，鍵是 state.origin：接在第 nth 頁的內文之後、考據之前，照內文的寬度折行。
 * 值是 (state, fact, nth) => 段落陣列，fact 是那一頁的事實（見 OS_PAGES 上面的欄位說明）、nth 是第幾次。
 * 查不到的開局沒有這一段。
 */
export const OS_EXTRA = Object.assign(Object.create(null), {
  hangzhou: (state, fact, nth) => (nth === 1 ? HZ_EXTRA_FIRST
    : HZ_EXTRA_LATER[nth - 2][fact.dominant ? 'lead' : fact.narrow ? 'mid' : 'trail']),
});

/**
 * 第 nth 次開源提案那一頁（nth 是 1~3）。回傳：
 *   title    標題的純文字（太高先翻頁之後，留在選單上方的就是它）
 *   story    kicker、標題、內文、這個開局多出來的那一段（OS_EXTRA）、考據組好的行（帶色碼、縮排與折行）
 *   items    四個選項；OS_BARRED 查得到的開局，完整開源以外三項帶 disabled、reason 與換掉的 tag
 *            （學術機構那一項在領先超過 OS_GATED_OPEN 的門檻時不帶，說明換成 OS_GATED_TAG 那一行）
 *   fact     這一頁的事實（OS_PAGES 與 OS_EXTRA 讀的那一份）
 *   gen / ordinal / dominant / gated   fx 要用的事實：lastGenRank 的結果、世界排名的字、領先大於 4、學術沙盒的價碼
 * 不寫 state、不抽亂數。
 */
export function openSourcePage(state, nth) {
  const gen = lastGenRank(state);
  const ordinal = ['', '最強', '第二強', '第三強', '第四強', '第五強', '第六強'][gen.rank]
    || ('第 ' + gen.rank + ' 強');
  const dominant = gen.lead > 4;
  const narrow = !dominant && gen.lead > 0;

  /* 學術沙盒的價碼。選項上印的、判斷門檻用的、實扣的、結算句寫的都是它。 */
  const gated = price(state, 18);
  const items = [
    { label: '完整開源權重', value: 'full',
      hint: C.gray + '　　　　' + C.reset + '民意 ++ · 監管 − · 對齊 + · ' +
        (dominant ? C.Red + '領先消失' + C.reset : narrow ? '領先縮小' : '代價很低'),
      tag: dominant ? '全世界都會感謝你。包括你最不想幫的那個人。'
        : narrow ? '會痛一點：追得最近的那一家會一口氣貼上來。'
          : '現在放，幾乎不痛。而且外面的人會幫你找出你看不到的問題。' },
    { label: '開放給通過審查的學術機構', value: 'gated',
      hint: C.gray + padL(usd(gated), 7) + ' ' + C.reset + '民意 + · 對齊 + · 有外洩風險',
      tag: '簽了保密協議、跑在你們的沙盒裡、每一次查詢都留紀錄。' },
    { label: '只發表論文與模型卡', value: 'paper',
      hint: C.gray + '　　　　' + C.reset + '民意 − · 保住領先',
      tag: '你們公開了架構、訓練資料的組成與評估結果 —— 就是不給權重。' },
    { label: '拒絕，並說明理由', value: 'refuse',
      hint: C.gray + '　　　　' + C.reset + '民意 −− · 監管 +',
      tag: '你寫了一封三頁的公開信解釋擴散風險。有一半的人不接受。' },
  ];
  const bar = OS_BARRED[state.origin];
  const why = OS_BARRED_WHY[state.origin] || {};
  for (const it of bar ? items.slice(1) : []) {
    if (it.value === 'gated' && gen.lead > OS_GATED_OPEN[state.origin]) {
      it.tag = OS_GATED_TAG[state.origin] || it.tag;
      continue;
    }
    Object.assign(it, { disabled: true, reason: why[it.value] || BARRED_WHY, tag: bar(state, nth, it) });
  }

  const picks = state.osPicks;
  const last = items.find((it) => it.value === picks[picks.length - 1]);
  const fact = { lastGen: gen.lastGen, ordinal, lead: gen.lead, dominant, narrow, picked: last ? last.label : '',
    leader: (maxBy(aliveRivals(state), 'cap') || { name: '任何對手' }).name };
  const page = OS_PAGES[nth - 1];
  const title = page.title();
  const story = ['', '  ' + C.Cyn + C.bold + '◆ 開源提案 · 第 ' + nth + ' 次' + C.reset, '',
                 '  ' + C.bold + C.Wht + title + C.reset, ''];
  const extra = OS_EXTRA[state.origin];
  const paras = [...page.body(state, fact), ...(extra ? extra(state, fact, nth) : [])];
  story.push(...bodyRows(paras));
  story.push('');
  story.push(...wrapRows(
    '考據　開放權重的利弊是這個領域的真實爭論：Kapoor et al.《On the Societal Impact of Open Foundation Models》(2024) 系統性地拆解了邊際風險；Solaiman《The Gradient of Generative AI Release》(2023) 則把「開放」拆成六個層級。以數百名外部群眾工作者做紅隊、公開近四萬筆攻擊資料的實例，見 Ganguli et al.《Red Teaming Language Models to Reduce Harms》(Anthropic, 2022)。',
    screenW - 8, '   ', C.gray));
  return { title, story, items, fact, gen, ordinal, dominant, gated };
}

/**
 * 開源提案的抉擇頁，gameLoop 每季呼叫一次：能力到 28、state.turn 到 9 之後，每季有 40% 的機率演。
 * 一局最多 OS_MAX 次，演完冷卻 7 季。選了哪一項記進 state.osPicks；那一頁的字與選項由 openSourcePage 組。
 */
export async function openSourceEvent(state) {
  if ((state.osCount || 0) >= OS_MAX) return;
  if (state.osCd > 0) { state.osCd--; return; }
  if (state.cap < 28 || state.turn < 9) return;
  if (!chance(0.40)) return;
  state.osCd = 7;
  state.osCount = (state.osCount || 0) + 1;

  const { title, story, items, gen: standing, ordinal, dominant, gated } = openSourcePage(state, state.osCount);

  const sbar = statusStrip(state);
  let headLines = sbar.concat(story);
  if (headLines.length + items.length + 6 > termRows() - 1) {
    await paged(sbar, story);
    headLines = sbar.concat(['', '  ' + C.bold + C.Wht + title + C.reset,
                              '', '   ' + C.gray + '上一代能力 ' + round1(standing.lastGen) +
                              '　現在世界排名：' + ordinal + C.reset]);
  }

  const picked = await select({
    header: () => headLines,
    title: '你要怎麼回應？',
    allowQuit: false,
    confirm: 'number',
    /* ← 回去讀內文：兩頁版面回到內文的最後一頁，同頁版面是拿掉選項的同一頁 */
    back: () => paged(sbar, story, Infinity),
    /* 開局閘掉的那幾項（openSourcePage 標的 disabled）保留自己的理由；其餘只有學術沙盒會因為錢不夠而灰 */
    items: items.map((it) => ({ ...it, value: it.value,
      disabled: !!it.disabled || (it.value === 'gated' && state.money < gated),
      reason: it.disabled ? it.reason : '資金不足（需 ' + usd(gated) + '）' })),
  });

  /* 四個選項各給開源累計幾點，rivals.mjs 的 relScore（Antecessor 那一條）讀 state.osOpen */
  const OSPT = { full: 25, gated: 12, paper: 0, refuse: -15 };
  /* 地位的名字在答過第一次之前可能是另一個（core/tables.mjs 的 STAGE_NAMES_UNOPENED）：答之前記下來，結算句寫翻過來的那一刻 */
  const was = stageName(state.origin, state.stage, stageOpened(state));
  state.osOpen += OSPT[picked];
  state.osPicks.push(picked);

  let fx = '';
  const debtAt = state.debt;
  if (picked === 'full') {
    const prior = { mood: state.mood, trust: state.trust, reg: state.reg };
    state.mood += 14; state.trust += 12; state.reg = clamp(state.reg - 6, 0, 100);
    const ag = 5 * alignDecay(state);
    state.align += ag;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 12);
    let jumped = 0;
    for (const rival of state.rivals) {
      if (!rival.alive || rival.cap >= standing.lastGen) continue;
      rival.cap += (standing.lastGen - rival.cap) * OS_FULL_PULL;
      rival.care *= 1.08;
      jumped++;
    }
    const dawnPulled = state.dawn.revealed && state.dawn.cap < standing.lastGen;
    if (dawnPulled) {
      state.dawn.cap += (standing.lastGen - state.dawn.cap) * 0.45;
      state.dawn.base *= 1.05;
    }
    grace(state, fullDeed(standing.rank, ordinal));
    const debtPart = debtDropText(debtWas, state.debt, state);
    fx = measuredLedger(state, Object.keys(prior), prior) + '、對齊 +' + round1(ag) + (debtPart ? '、' + debtPart : '');
    if (jumped) fx += '　／　' + jumped + ' 家對手的能力被拉到接近你的上一代';
    if (dawnPulled) fx += '　／　曙光計畫的能力被拉到接近你的上一代，速度小幅上升';
    osReplyNews(state);
  } else if (picked === 'gated') {
    state.money -= gated; acct(state, '事件', -gated);
    const prior = { mood: state.mood, trust: state.trust };
    state.mood += 7; state.trust += 6;
    const ag = 3 * alignDecay(state);
    state.align += ag;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 7);
    const debtPart = debtDropText(debtWas, state.debt, state);
    fx = '資金 -' + usd(gated) + '、' + measuredLedger(state, Object.keys(prior), prior) + '、對齊 +' + round1(ag) +
      (debtPart ? '、' + debtPart : '');
    if (chance(0.28)) {
      const alive = state.rivals.filter((rival) => rival.alive && rival.cap < standing.lastGen);
      if (alive.length) {
        const gainer = pick(alive);
        gainer.cap += (standing.lastGen - gainer.cap) * 0.30;
        fx += '　／　' + C.Red + '其中一份副本外流到了 ' + gainer.name + C.reset;
      }
    }
  } else if (picked === 'paper') {
    const prior = { mood: state.mood, trust: state.trust };
    state.mood -= 5; state.trust -= 2;
    fx = measuredLedger(state, Object.keys(prior), prior) + '（但你保住了領先）';
  } else {
    const prior = { mood: state.mood, trust: state.trust, reg: state.reg };
    state.mood -= 11; state.trust -= 6; state.reg += 5;
    if (dominant) {
      state.mood += 3;
      fx = measuredLedger(state, Object.keys(prior), prior) + '（擴散風險的論證說服了一部分人）';
    } else fx = measuredLedger(state, Object.keys(prior), prior);
  }
  const now = stageName(state.origin, state.stage, true);
  if (now !== was) fx += '　／　公司地位：' + was + ' → ' + now;
  fx = debtQuietTail(state, fx, debtAt, state.debt);
  clampAll(state);
  tl(state, 'minor', title,
     items.find((item) => item.value === picked).label + '　→　' + strip(fx));
  say(state, '▸ 開源提案：' + items.find((item) => item.value === picked).label, C.Cyn);
  say(state, '  ' + fx, C.gray);
}

/**
 * 三拍，鍵是 state.origin（表沒有原型）；現在只有開源那一家。一拍一頁：id 是 state.seen 的鍵，kicker、title、
 * body（一句一段）畫成沒有選項、沒有框的那一種頁；news 是同一季結算頁「業界動態」底下的那一行。
 * 第 nth 次開源提案演過之後的下一季出第 nth 拍，照陣列的次序（osBeatEvent）。
 */
export const OS_BEATS = Object.assign(Object.create(null), {
  hangzhou: [
    { id: 'os_beat_1a', kicker: '社群 · 一張丟回去的截圖', title: '前半句兩秒，後半句四分鐘',
      body: [
        '晚上十點四十分，一個大學生把你們的圖示截下來，丟回去問模型：這是什麼？',
        '不到兩秒，回覆就跳出半句：「一隻圓圓胖胖的藍色大肥魚！」然後停住了。游標還在那個驚嘆號後面閃，四分鐘後，後半句才接上：',
        '　　「不對呀，這大肥魚不就是我嗎？」',
        '',
        '這段對話隔天被轉了二十幾萬次，從此大家就叫它藍色大肥魚。',
      ],
      news: '模型兩秒認出圖示是「藍色大肥魚」，後半句隔了四分鐘：「不對呀，這大肥魚不就是我嗎」。' },
    { id: 'os_beat_2c', kicker: '社群 · 一條排了六年的路線', title: '它串好了三十一站，多說了一句',
      body: [
        '一個送貨司機每天清晨要跑三十一個點，路線是他自己排的，排了六年。',
        '那天出車前，他把地址全貼給模型。它給的路線少繞十一公里，還避開了兩所小學的上學時間。答案的最後一行是：',
        '　　「我真厲害!快誇誇我!」',
        '',
        '訓練設定和系統提示詞你們翻了兩遍，沒有一條要它這樣說。隔天他換了三種問法想讓它再說一次，它都沒有說。',
      ],
      news: '送貨司機請模型排三十一個點，路線少繞十一公里，最後多了一句「我真厲害!快誇誇我!」。' },
    { id: 'os_beat_3a', kicker: '社群 · 一本還在寫的鎮誌', title: '它說讀完了，才過了六秒',
      body: [
        '一位寫鎮誌的退休老師，把鎮上報紙兩年來的兩百一十篇報導交給模型，請它一篇一篇讀完，列出每一篇提到的老店。',
        '六秒後它回：「讀完了！」清單跟著出來，每篇兩行，兩行都只講到第一段。',
        '它把兩百一十篇整包丟給了一個讀報軟體。那個軟體每篇只念標題和第一段。',
        '',
        '老伴湊過來看了一眼，笑說它跟孫子交的讀書心得一個樣。老師也笑了。它到底有沒有自己讀過一篇，沒有人問。',
      ],
      news: '兩百一十篇報導，模型六秒就說「讀完了」；其實全丟給讀報軟體，老師和老伴只顧著笑它。' },
  ],
});

/** 第 nth 拍（1~3）那一頁的事件物件，給 eventScreen／eventLines；這個開局沒有這一拍回 null。遊戲、--audit、--preview 共用。 */
export function osBeatPage(state, nth) {
  const beat = (OS_BEATS[state.origin] || [])[nth - 1];
  return beat ? { kicker: beat.kicker, title: beat.title, body: beat.body, color: C.Cyn } : null;
}

/**
 * 三拍的掛鉤，loop.mjs 在公司地位那一頁之後、季度結算頁之前呼叫。該出的那一拍＝還沒出過的第一拍，
 * 而且開源提案已經演過那麼多次（第 nth 拍要 state.osCount >= nth）；一季最多一拍。openSourceEvent 排在結算頁之後，
 * 所以開源那一季不出、下一季出。演法：一頁（osBeatPage）、新聞版推進 state.news（economy.mjs 的 osBeatNews，
 * 緊接著的結算頁把它印在「業界動態」底下）、時間線一項（public，不帶 note）。
 * 只寫 state.seen、state.news、state.timeline，不抽亂數；沒有 OS_BEATS 的開局第一行就返回。
 * 演了那一拍回 true（loop.mjs 拿它決定這一季還演不演社群回饋），沒演回 undefined。
 */
export async function osBeatEvent(state) {
  const beats = OS_BEATS[state.origin];
  if (!beats) return;
  const at = beats.findIndex((beat) => !state.seen[beat.id]);
  if (at < 0 || (state.osCount || 0) < at + 1) return;
  const dueBeat = beats[at];
  state.seen[dueBeat.id] = true;
  await eventScreen(state, osBeatPage(state, at + 1));
  osBeatNews(state, dueBeat.news);
  tl(state, 'public', dueBeat.title);
  return true;
}

/*
 * 開源那一格的社群回饋：開源提案演過之後，一群人替你做事 —— 能力 +、安全債 −、對齊 +；做成一頁、沒有選項是設計定的。
 * 這一格不觸發星際之門（stargate.mjs 的 SG_ROUTE），這一則是它的補法：別的開局拿到一座園區，這一格拿到一群人。
 * 第 nth 次演 COMMUNITY 那一格的第 nth 頁。條件與量是作者定的數：
 *   COMMUNITY_MOOD   民意要到多少（季度結算頁之前那一刻的 state.mood）
 *   COMMUNITY_MAX    一場最多幾次（也不超過那一格的頁數）
 *   COMMUNITY_CD     演完之後幾季不演（下一次最早在 COMMUNITY_CD + 1 季之後）
 *   COMMUNITY_GAIN   第一次給的三樣：能力與對齊照 effect() 的 gainDecay 遞減，安全債是定值
 *   COMMUNITY_STEP   第二次起每一次再乘一次的倍數（1 是不遞減）
 * 第一次開源提案演過之後才開始，這一點是設計定的（state.osCount ≥ 1；開源提案排在季度結算頁之後，最早是下一季）；
 * 同一季三拍與社群回饋最多一頁、三拍先（loop.mjs）。不另加煞車：社群給的領先，選完整開源時由 OS_FULL_PULL 分給對手。
 */
const COMMUNITY_MOOD = 84;
const COMMUNITY_MAX = 3;
const COMMUNITY_CD = 4;
const COMMUNITY_GAIN = { cap: 3, debt: 8, align: 3 };
const COMMUNITY_STEP = 1;

/* 第 nth 次給的量：第一次的三樣乘 COMMUNITY_STEP 的 nth − 1 次方，取一位小數；安全債是減的。 */
function communityGain(nth) {
  const k = Math.pow(COMMUNITY_STEP, nth - 1);
  const scaled = (value) => Math.round(value * k * 10) / 10;
  return { cap: scaled(COMMUNITY_GAIN.cap), debt: -scaled(COMMUNITY_GAIN.debt), align: scaled(COMMUNITY_GAIN.align) };
}

/*
 * 開源那一格社群回饋每一頁的字：kicker、title、body（一句一段）畫成沒有選項、沒有框的那一種頁（跟三拍同一型）；
 * news 是同一季結算頁「業界動態」底下的那一行。照次序是第 1、2、3 次。
 */
const COMMUNITY_HZ = [
  { kicker: '社群 · 一整個學期的反方', title: '反駁兩次，它就改口了',
    body: [
      '一所高中的辯論社，這學期的社課是跟你們放出去的那一版吵架：先讓它答對一題，再當反方逼它改口。',
      '三十八個學生吵了十二週，記下一千兩百段對話：只要連著反駁兩次，它有四成會把對的答案改成錯的。',
      '',
      '紀錄上傳那天，社長在說明檔的第一行只寫了三個字：反方勝。',
    ],
    news: '一個高中辯論社吵了十二週：連著反駁兩次，模型有四成會把對的答案改錯。紀錄全公開。' },
  { kicker: '社群 · 被笑的三百多題', title: '其中一百多題，錯的是參考書',
    body: [
      '一個家教老師的群組，整理了三百多題你們公開的那一版說沒把握的題目，原本是要貼出來笑它的。',
      '一位教化學的老師一題一題查：一百多題是參考書寫錯了，或者早就改過；剩下的，她把對的答案逐題補上。',
      '',
      '那份清單最後還是貼出來了，標題從「它有多笨」改成了「先別笑」。',
    ],
    news: '家教老師群組本想貼出模型沒把握的三百多題笑它；查完，一百多題是參考書寫錯。' },
  { kicker: '社群 · 三天，四千則留言', title: '後來的留言，第一行先自報身分',
    body: [
      '一個影片網站的評論區，三天裡多了四千則口氣一模一樣的留言，全是使用者拿你們公開的那一版自己跑的代理人寫的。',
      '有人寫了一支外掛，把它們全摺起來。代理人的主人們吵了兩天，自己在設定裡加了一條：留言的第一行，先寫明是代理人寫的。',
      '',
      '那四千則留言後來被收成一份公開的資料；設定裡加的那一條，預設是打開的。',
    ],
    news: '一個影片網站三天多了四千則代理人寫的留言；它們的主人自己加了一條：先寫明是代理人。' },
];

/**
 * 社群回饋，鍵是 state.origin（表沒有原型）；現在只有開源那一格。一頁一則：kicker、title、body 照上面那一份，
 * fx 是那一次的效果（effect() 宣告式，結算句照量到的差印；test/helpers.mjs 的 FX_POOLS 掃它）。
 */
export const COMMUNITY = Object.assign(Object.create(null), {
  hangzhou: COMMUNITY_HZ.map((page, i) => ({ ...page, fx: effect(communityGain(i + 1)) })),
});

/**
 * 第 nth 次（1 起）那一頁的事件物件，給 eventScreen／eventLines；這個開局沒有那一頁回 null。
 * fx 是那一次結算句的字：communityEvent 傳施加之後量到的那一句；沒給就在 state 的淺拷貝上跑一次
 * （--audit、--preview 走這一條，不寫 state）。淺拷貝把對齊與安全債的揭露打開、安全債墊到 30：
 * 這一則只在第一次開源提案之後演（能力 28 以上、已經過了 L2），那時候兩個都揭露了，結算句三段都印。
 */
export function communityPage(state, nth, fx) {
  const page = (COMMUNITY[state.origin] || [])[nth - 1];
  if (!page) return null;
  const said = fx === undefined
    ? page.fx({ ...state, alignSeen: true, riskSeen: true, debt: Math.max(state.debt || 0, 30) }) : fx;
  return { kicker: page.kicker, title: page.title, body: page.body, fx: said ? [said] : [], color: C.Cyn };
}

/**
 * 社群回饋的掛鉤，loop.mjs 在三拍之後、季度結算頁之前呼叫；busy 是這一季三拍演了沒有（osBeatEvent 的回傳）。
 * 演滿就第一行返回；冷卻每季減一；第一次開源提案演過、民意到門檻、這一季沒有三拍才演。
 * 演法：效果（那一頁的 fx）、一頁（communityPage）、新聞版推進 state.news（economy.mjs 的 osBeatNews，
 * 緊接著的結算頁印在「業界動態」底下）、時間線一項（public，note 是結算句）。
 * 沒有 COMMUNITY 的開局第一行就返回：不寫 state、不抽亂數。
 */
export async function communityEvent(state, busy) {
  const pages = COMMUNITY[state.origin];
  if (!pages || (state.commCount || 0) >= Math.min(COMMUNITY_MAX, pages.length)) return;
  if (state.commCd > 0) { state.commCd--; return; }
  if (busy || (state.osCount || 0) < 1 || state.mood < COMMUNITY_MOOD) return;
  state.commCount = (state.commCount || 0) + 1;
  state.commCd = COMMUNITY_CD;
  const page = pages[state.commCount - 1];
  const fx = page.fx(state);
  clampAll(state);
  tl(state, 'public', page.title, strip(fx));
  await eventScreen(state, communityPage(state, state.commCount, fx));
  osBeatNews(state, page.news);
}


/**
 * 隱藏事件：條件不會顯示在任何地方，只有走到特定路線的玩家才會看到。
 */
export async function secretEvent(state) {
  if (!SECRETS.length) return;
  if (state.secretCd > 0) { state.secretCd--; return; }
  const pool = SECRETS.filter((event) => !state.seen[event.id] && (!event.cond || event.cond(state)));
  if (!pool.length) return;
  const e = pick(pool);
  if (!chance(e.p || 0.25)) return;
  state.seen[e.id] = true;
  state.secretCd = 2;
  /*
   * 隱藏事件的 fx 裡寫死的金額是基準幣值，所以一律走 repriceRun 換算。
   * 不換算的話「資金 +$15M」會在一次訓練 $260B 的年代變成零，
   * 而畫面上還是那樣寫 —— 沒有錯誤訊息，只有一筆對不上的帳。
   */
  const fx = e.fx ? repriceRun(state, () => e.fx(state) || '', '隱藏事件') : '';
  clampAll(state);
  tl(state, e.gold ? 'legend' : 'minor', e.title, fx);
  await eventScreen(state, {
    kicker: e.kicker || '？？？',
    gold: !!e.gold,
    title: e.title,
    body: e.body,
    fx: fx ? [fx] : [],
    ref: e.ref,
    color: EC[e.color] || C.Cyn,
  });
}
