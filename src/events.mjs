import { menuBodyH, paged, select } from './core/term.mjs';
import { bodyRows, C, chance, rand, randFloat, randInt, refRows, round0 } from './core/util.mjs';
import { round1, termRows, usd, usdUp } from './core/util.mjs';
import { statusStrip } from './dashboard.mjs';
import { clampAll, giftInflation, repriceRun, repriceTxt, say, smallSpendInflation, trainCost } from './derive.mjs';
import { alignDecay, alignShown, BARRED_WHY, debtDropText, debtShown, gainDecay, wageInflation } from './derive.mjs';
import { BOUNDS, debtQuiet, nudgeAccord } from './derive.mjs';
import { CHAINS, MINOR } from './events/event-pack-1.mjs';
import { CHAIN_FOLLOWUPS } from './events/followups.mjs';
import { grace } from './grace.mjs';
import { chose, marksOf, remember, snapshot, weighOutcome } from './memory.mjs';
import { bodyOf, eventLines, eventScreen, fictionRow } from './screens.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 小事件 / 連鎖事件驅動 ═══════════
 * events/ 底下那幾張資料表與畫面之間的那一層。一則事件的一生：
 *   inPool()        進不進池：這一場沒演過、when 成立、能力還沒到 until
 *   weighted()      從池子裡按權重抽一則（after 命中的那些權重乘五）
 *   optionItems()   把選項上寫死的基準幣值換算成當期價碼，錢不夠的標成不可選；
 *                   開局閘掉的選項也標成不可選，說明換成閘門那一行；名字與說明照開局換字（labelBy／tagBy）
 *   choiceEvent()   畫成一頁抉擇，等玩家按鍵；考據照開局換字（refOf 讀 refBy）
 *   repriceRun()    跑 fx，把它動到的金額一起換算
 *   remember / tl   記進選擇的記憶層與時間線
 * later(state, turns, id, data) 排程一個 turns 季之後回來找你的後續事件。
 *
 * 檔案後半是**宣告式效果**（FIELDS 與 effect()）—— 內容檔寫 fx 的那個詞彙表。
 * 它落在這裡而不是自己一個模組，是因為它要用的函式散在 derive / accord /
 * grace / event-pack-1 上，而 accord 與 event-pack-1 跟這裡同在一個
 * 4 個模組的循環群組裡；新開一個模組的話，內容檔 import 它就會把它一起捲進去。
 */
/** 色名 → 色碼；事件資料的 color 欄寫的就是這裡的色名。事件沒寫 color 就查不到，由呼叫的地方給預設色。 */
export const EC = { red: C.Red, yellow: C.Yel, green: C.Grn, cyan: C.Cyn, gold: C.gold, gray: C.gray, magenta: C.Mag };

/**
 * 事件沒有寫 color 時，照 kicker（標題上面那一行小字）裡的詞挑顏色，回傳色碼：
 * 例如有「事故」是黃色、有「社群」是綠色，沒有對到任何一個詞就是青色。
 */
export function autoColor(k) {
  const text = k || '';
  if (text.indexOf('事故') >= 0 || text.indexOf('基建') >= 0 || text.indexOf('訴訟') >= 0) return C.Yel;
  if (text.indexOf('內部') >= 0 || text.indexOf('人才') >= 0) return C.Mag;
  if (text.indexOf('政治') >= 0 || text.indexOf('治理') >= 0) return C.Cyn;
  if (text.indexOf('社群') >= 0 || text.indexOf('科研') >= 0) return C.Grn;
  return C.Cyn;
}

/** 從 pool 照權重抽一則。權重讀 wf(e)；沒給 wf 就讀 e.w，沒寫 w 算 1。pool 是空的就回傳 undefined。 */
export function weighted(pool, wf) {
  const weightOf = wf || ((e) => e.w || 1);
  const tot = pool.reduce((total, e) => total + weightOf(e), 0);
  let remaining = rand() * tot;
  for (const e of pool) { remaining -= weightOf(e); if (remaining <= 0) return e; }
  return pool[pool.length - 1];
}

/*
 * 事件的 after: ['id', ...] 宣告「這一頁讀得到那幾個選擇」。
 * 只要其中任何一個真的發生過，這一頁的權重就乘 5。
 *
 * 為什麼需要這個：小事件池有一百多則，一場只抽得到十五則上下（minorEvent 每季 44%，
 * 抽中之後冷卻一季），所以兩個特定事件先後都出現的機率很低。
 * 沒有這個加權，寫在 b 裡面那些「你當初怎麼選」的段落等於白寫。
 */
const afterBoost = (e, state) =>
  (e.after && e.after.some((id) => chose(state, id) >= 0)) ? 5 : 1;
const evWeight = (state) => (e) => (e.w || 1) * afterBoost(e, state);

/*
 * 選項上寫的金額是基準幣值，要換成當期的價碼才是玩家真正付到或收到的數字。
 * 乘數跟 repriceRun 同一個分岔：進帳走 giftInflation（餽贈打折跟漲，所以你越大同一筆禮越不算什麼）；
 * 支出看選項的 wage —— 掛 wage: true 的走 wageInflation（買人的時間、少數幾個人、一件固定的東西，跟招募同一條），
 * 其餘走 smallSpendInflation。結算那一側的第四個參數由下面的 optionCurve 給，兩邊讀同一個欄位。
 *
 * 方向照 cost 判斷：會扣錢的選項一律有 cost，而且等於它扣的數字
 * （option-cost 那條檢查），所以沒有 cost 又寫了金額的就是進帳型。
 */
const optionK = (state, opt) => {
  if (!opt.cost) return giftInflation(state);
  return opt.wage ? wageInflation(state) : smallSpendInflation(state);
};

/** 選項扣款走哪一條曲線，就是 repriceRun 的第四個參數：掛 wage: true 的是 'wage'（人的曲線），其餘是 true（零花錢）。 */
export const optionCurve = (opt) => (opt.wage ? 'wage' : true);

/*
 * 選項的名字與說明照開局換字：labelBy／tagBy 是以 state.origin 為鍵的表（沒有原型，形狀同 barredWhy，值是一行字），
 * 查得到讀它，查不到讀 opt.label／opt.tag。只讀 state.origin。
 */
const labelOf = (state, opt) => (opt.labelBy && opt.labelBy[state.origin]) || opt.label;
const tagOf = (state, opt) => (opt.tagBy && opt.tagBy[state.origin]) || opt.tag;

/**
 * 事件的考據照開局換字：refBy 是以 state.origin 為鍵的表（沒有原型，形狀同 labelBy，值是一段字），查得到讀它，
 * 查不到讀 e.ref（ref 本身照舊是一段字）。只讀 state.origin；畫頁的那一刻才叫（choiceEvent、--audit 的 cellLines）。
 */
export const refOf = (state, e) => (e.refBy && e.refBy[state.origin]) || e.ref;

/**
 * 一頁抉擇的選單項目。**只有這一份** —— choiceEvent 與合約測試都走它，
 * 同一段邏輯在測試裡再寫一次，兩份就會漂開。
 *
 * cost 與 wage 決定換算的乘數（見上面的 optionK）、哪幾項買不起不能選、「資金不足」的理由，
 * 但不決定換不換：換算是無條件的（repriceTxt 對不含金額的字串是 no-op）。
 * 買不買得起看的是門檻：選項的當期價碼加半次訓練的錢。灰掉與理由讀同一個門檻，
 * 理由印的就是那個門檻，走 usdUp() 在顯示的那一位進位。
 *
 * 開局的閘門（選項的 barred，以 state.origin 為鍵、值是 (state) => 一行）優先於資金不足：
 * 查得到就是灰項，行內理由跟行動選單的灰項同一句，說明換成閘門回傳的那一行。
 * 只給一行，因為 choiceEvent 的分頁算式假設每一項的說明一行。只讀 state。
 * 那一項有 barredWhy（同樣以 state.origin 為鍵、值是一行字）的話，行內理由換成它。
 * 名字與說明走 labelOf／tagOf：labelBy、tagBy 查得到這一格就換字（說明照樣過 repriceTxt）；閘掉的那一項說明仍是閘門那一行。
 *
 * 一頁全部灰的時候整批解開，免得玩家卡在一頁按不下去的抉擇上 —— 只解開因為錢不夠而灰的那幾項，
 * 開局閘掉的那一項永遠是灰的。
 */
export function optionItems(state, e) {
  const bars = e.opts.map((opt) => opt.barred && opt.barred[state.origin]);
  const items = e.opts.map((opt, i) => {
    const k = optionK(state, opt);
    const bar = bars[i];
    const why = opt.barredWhy && opt.barredWhy[state.origin];
    // 留一點緩衝，別讓單一選擇直接送走你
    const need = opt.cost ? round0(opt.cost * k) + trainCost(state) * 0.5 : 0;
    return {
      label: labelOf(state, opt), hint: repriceTxt(opt.hint, k),
      tag: bar ? bar(state) : repriceTxt(tagOf(state, opt), k),
      value: i, good: opt.good,
      disabled: !!bar || !!(opt.cost && state.money < need),
      reason: bar ? why || BARRED_WHY : opt.cost ? '資金不足（需 ' + usdUp(need) + '：選項加半次訓練的錢）' : '',
    };
  });
  if (items.every((it) => it.disabled)) items.forEach((it, i) => { if (!bars[i]) it.disabled = false; });
  return items;
}

/** 排程一個 turns 季之後回來找你的後續事件 */
export function later(state, turns, id, data) {
  state.pending.push({ at: state.turn + turns, id, data: data || {} });
}

/** 時間感：寫出這件事是什麼時候種下的 */
export const chainDate = (data) => (data && data.y ? data.y + ' 年 Q' + data.q : '那一季');
/**
 * 離玩家做那個決定過了幾季，寫成「3 個季度以前」，最少寫 1。
 * data 是排程時存下來的資料（chainMark 蓋的時間戳）；裡面沒有 t0 就寫 4 個季度。
 */
export const chainAgo = (state, data) => {
  const turns = (data && typeof data.t0 === 'number') ? Math.max(1, state.turn - data.t0) : 4;
  return turns + ' 個季度以前';
};
/**
 * 蓋在後續事件 data 上的時間戳。金額（paid）不在這裡 ——
 * 這一刻 money 還是基準幣值，要等 repriceRun 換算完才蓋得上去。
 */
export const chainMark = (state) => ({ t0: state.turn, y: state.year, q: state.q });

/* ═══════════ 宣告式效果 ═══════════
 * 一個選項的效果可以寫成資料，不必寫成函式：
 *
 *   fx: effect({ money: -12, debt: -9, board: -3 })
 *   跟下面這一支手寫的等價：收過 clampAll() 之後 state 逐位元相同（董事會信心本來不到 3 時，
 *   手寫的留著負數、effect() 當場夾到 0）；董事會信心本來 ≥ 3 時回傳的字一字不差。
 *   安全債那一段兩邊都接 derive.mjs 的 debtDropText，被地板收掉時也一樣：
 *   fx: (state) => { const debtWas = state.debt;
 *                    state.money -= 12; state.debt = Math.max(0, state.debt - 9); state.board -= 3;
 *                    const debtPart = debtDropText(debtWas, state.debt);
 *                    return '資金 -$12M' + (debtPart ? '、' + debtPart : '') + '、董事會信心 -3'; }
 *
 * 生成的有兩樣東西，所以這兩樣不可能跟效果漂開：
 *
 *   上下界  `Math.max(0, …)` 與 `clamp(…, 0, 100)` 變成欄位表上的一格。表上的定義域
 *           跟 derive.mjs 的 clampAll() 是同一份，effect.test.mjs 把兩邊綁在一起。
 *   摘要    照**宣告的順序**排，印**施加之後量到的差**。所以掛了遞減的欄位直接印
 *           「對齊 +0.9」，而不是「對齊 +2（越高越難再推進）」——
 *           後者是在承諾一個玩家沒有拿到的數字，再用括號註去補救。
 *           漏寫的欄位也不會再漏：帳是量出來的，不是另外寫的。
 *
 * 敘事仍然手寫：`tail` 接在帳後面，`after` 是多出來的幾行，兩個都完全自由。
 * 真的需要條件或擲骰的那些走 `raw:`，繼續是一個函式。
 *
 * ── 為什麼這一段一定要是 function 宣告 ──
 *
 * 內容檔會在**頂層**呼叫 effect()（`fx: effect({…})` 寫在物件字面值裡），
 * 而內容檔跟這裡同在一個 4 個模組的循環群組中。const 綁定在模組求值之前是 TDZ，
 * function 宣告在實例化階段就綁好了。同一個理由，effect() 自己**一個欄位都不讀** ——
 * 讀表全部發生在 fx 真的被跑的那一刻，那時候所有模組都已經求值完畢。
 */

/**
 * 效果宣告可以寫的全部欄位，一欄四件事：
 *   label       摘要裡叫什麼
 *   min / max   定義域：有界的那幾欄讀 derive.mjs 的 BOUNDS（clampAll 讀同一份）；沒有上界的不寫 max
 *   decay       加減要不要先過 gainDecay（宣告端可以用 { add, decay: false } 關掉）
 * money 的數字是**基準幣值**，跟內容裡寫死的 12 / 30 / 60 同一個單位，
 * 由 repriceRun() 換算成當期價碼；摘要印成 $NNM，repriceTxt 比對得到這個形狀。
 */
export const FIELDS = {
  money: { label: '資金', unit: 'base' },
  compute: { label: '算力', min: BOUNDS.compute[0] },
  cap: { label: '能力', min: BOUNDS.cap[0], decay: true },
  align: { label: '對齊', min: BOUNDS.align[0], decay: true },
  talent: { label: '人才', min: BOUNDS.talent[0], max: BOUNDS.talent[1] },
  trust: { label: '公眾信任', min: BOUNDS.trust[0], max: BOUNDS.trust[1] },
  mood: { label: '民意', min: BOUNDS.mood[0], max: BOUNDS.mood[1] },
  reg: { label: '全球監管', min: BOUNDS.reg[0], max: BOUNDS.reg[1] },
  debt: { label: '安全債', min: BOUNDS.debt[0] },
  board: { label: '董事會信心', min: BOUNDS.board[0], max: BOUNDS.board[1] },
  /* 共管協議不是普通的夾擊：往上是「推到 96 就不再往上、而且不會被推回去」的棘輪 */
  accord: { label: '共管協議', nudge: true },
  /* 公約履約不在 clampAll 裡：accord.mjs 動它的十一處當場夾，界跟這一格讀同一份 BOUNDS */
  pact: { label: '公約履約', min: BOUNDS.pact[0], max: BOUNDS.pact[1] },
  /* 三個只會往上加的計數器。玩家在團隊頁與結局頁看得到它們的累計值，
     所以每一次加減也入帳，而且用的是那兩頁上同一個名字。 */
  sins: { label: '爭議決策', min: 0 },
  coverups: { label: '未爆彈', min: 0 },
  incidents: { label: '事故紀錄', min: 0 },
};

/*
 * 欄位以外還可以寫的鍵。宣告上出現別的東西一律是打錯字，要當場炸掉 ——
 * 安靜地跳過的話，`taelnt: -5` 會是一個沒有效果、也沒有摘要的選項。
 * 檢查在 fx 被跑的那一刻做（見上面關於 TDZ 的那一段），
 * 而 fx-claims 那條契約會把每一個 fx 都跑一次，所以打錯字在 CI 上跑不掉。
 */
const VERBS = ['set', 'grace', 'later', 'say', 'tail', 'after', 'raw'];

/* 一格宣告這一次實際要加的數字。{ rand: [a, b] } 每跑一次擲一次，int 走 randInt。 */
function amountOf(spec) {
  if (typeof spec === 'number') return spec;
  if (spec.rand) {
    return spec.int ? randInt(spec.rand[0], spec.rand[1]) : randFloat(spec.rand[0], spec.rand[1]);
  }
  return spec.add;
}

/*
 * 把一格宣告施加到 state 上：遞減、上下界都在這裡收掉。對齊往上加、照遞減的那一種另外乘對齊效率
 * （derive.mjs 的 alignDecay）；往下扣與 decay: false 的照舊。
 */
function applyField(state, key, spec) {
  const field = FIELDS[key];
  const add = amountOf(spec);
  if (field.nudge) { nudgeAccord(state, add); return; }
  const decayed = field.decay && !(typeof spec === 'object' && spec.decay === false);
  const rate = key === 'align' && add > 0 ? alignDecay(state) : gainDecay(state[key]);
  let next = state[key] + (decayed ? add * rate : add);
  if (field.min !== undefined) next = Math.max(field.min, next);
  if (field.max !== undefined) next = Math.min(field.max, next);
  state[key] = next;
}

/* 欄位以外的四個動詞。set 是給表上沒有的欄位用的逃生口（旗標、計數器）。 */
function runVerbs(state, decl) {
  if (decl.set) for (const [key, value] of Object.entries(decl.set)) state[key] = value;
  if (decl.grace) grace(state, decl.grace === true ? '' : decl.grace);
  if (!decl.later) return;
  for (const one of (Array.isArray(decl.later) ? decl.later : [decl.later])) {
    later(state, one.in, one.id, one.mark ? chainMark(state) : {});
  }
}

/* 摘要裡的一個數字。金額走基準幣值的 $NNM，其餘是純數字。 */
function amountText(key, delta) {
  const sign = delta >= 0 ? '+' : '-';
  const size = Math.abs(delta);
  return FIELDS[key].unit === 'base' ? sign + '$' + size + 'M' : sign + size;
}

/**
 * 宣告了、但那一欄已經在頂或在底，差是 0 的時候接在「欄名 」後面的那一句；那一句的字是設計定的。
 * top 給被往上推、停在上界的欄；floor 給被往下推、停在 0 的欄。
 */
export const LEDGER_ZERO = { top: '+0（已滿）', floor: '−0（已是 0）' };

/**
 * choiceEvent 那一行結算句後面接 weighOutcome 那一段：用「；」接；左邊以「。」結尾（揭露前那一句，derive.mjs 的
 * debtQuiet）就先拿掉那個「。」，不印成「。；」。帳本身的字不動；左邊是空字串就只回右邊。
 */
export const bendJoin = (fx0, more) => (fx0 ? fx0.replace(/。$/, '') + '；' + more : more);

/* 一個值夾進那一欄的定義域；沒有上下界的欄（資金、共管協議）原樣回傳。 */
function within(field, value) {
  if (field.min !== undefined && value < field.min) return field.min;
  if (field.max !== undefined && value > field.max) return field.max;
  return value;
}

/*
 * 差是 0 的那一欄被往哪推：+1、-1 或 0。effect() 看宣告的正負（{ rand: [a, b] } 看兩端的和，不擲骰）——
 * 它當場就夾，施加前後的正負靠不住。手寫的看施加前後的正負；前後一樣（手寫的 Math.max(0, …)）就看停在哪一界。
 */
function pushOf(field, spec, raw, now) {
  if (typeof spec === 'number') return Math.sign(spec);
  if (spec) return Math.sign(spec.rand ? spec.rand[0] + spec.rand[1] : spec.add);
  if (raw !== 0) return Math.sign(raw);
  return now === field.max ? 1 : now === field.min ? -1 : 0;
}

/*
 * 帳面那一段：照宣告的順序，印施加前後量到的差 —— 不是宣告的數字。
 *
 * 前後兩個值都先夾進那一欄的上下界再相減。手寫的 fx 季末才夾：同一季前面一則把信任推到 102.7、
 * 這一則再宣告 +9，effect() 當場夾回 100，不夾的差是 -2.7 —— 一件好事印成負的。
 * 夾過之後差是 0、而被推的方向撞上上界或 0 的那一欄，印「欄名 ＋ LEDGER_ZERO 那一句」，不整欄跳過
 * （算力的下界是 1，不印）。推的方向見 pushOf。
 * 安全債減掉的那一段跟手寫的結算句同一支（derive.mjs 的 debtDropText）：
 * 實際減掉不到 1 那一段不印（join 的「、」跟著少一個），1 以上取一位小數。
 *
 * 對齊那一欄在它的解說頁演完之前、安全債那一欄在風險揭露頁演完之前整格不印
 * （derive.mjs 的 alignShown、debtShown）。不印的只有這一行字：state 照樣加減，
 * 所以那一頁揭開的不是 0，是一個已經被推了好幾季的數字。連數值都不加減的話，平衡會跟著動，
 * 而畫面上不會有任何徵兆 —— align-reveal 與 debt-before-reveal 拿整批內容池兩邊逐位元對過。
 * 安全債那一格不印、而這一筆讓它減了 1 以上（揭露之後會印「安全債 -N」的那幾種）：多一句不帶數、不寫「安全債」
 * 的話（derive.mjs 的 debtQuiet，照印過幾次輪、不抽亂數）。effect() 的帳（帶 decl）接在整句最後、tail 後面；
 * 手寫的帳（measuredLedger）不在這裡接 —— 呼叫端會把回的字拼進自己的行，能用幾欄要看前面那一段 ——
 * 改記一筆（state.debtQuietDue，跟 debtDropText(…, state) 同一筆），由 repriceRun 跑完接：陣列多一行，字串接在最後。
 * effect() 的 tail 也在這裡接。decl 是 effect() 的那一份宣告；measuredLedger 不給。
 */
function ledgerOf(state, keys, before, decl) {
  const parts = [];
  let quiet = '';
  for (const key of keys) {
    const field = FIELDS[key];
    if (!field) throw new Error('結算句寫了不存在的欄位：' + key + ' —— 要在 FIELDS 上');
    if (key === 'align' && !alignShown(state)) continue;
    if (key === 'debt' && !debtShown(state)) {
      const debtWas = within(field, before[key]);
      const debtNow = within(field, state[key]);
      if (decl) quiet = debtQuiet(state, debtWas, debtNow);
      else if (debtDropText(debtWas, debtNow)) state.debtQuietDue = true;
      continue;
    }
    const was = within(field, before[key]);
    const now = within(field, state[key]);
    if (key === 'debt' && now < was) {
      const debtPart = debtDropText(was, now);
      if (debtPart) parts.push(debtPart);
      continue;
    }
    const delta = round1(now - was);
    if (delta !== 0) {
      parts.push(field.label + ' ' + amountText(key, delta));
      continue;
    }
    const push = pushOf(field, decl ? decl[key] : undefined, state[key] - before[key], now);
    if (push > 0 && now === field.max) parts.push(field.label + ' ' + LEDGER_ZERO.top);
    if (push < 0 && now === 0 && field.min === 0) parts.push(field.label + ' ' + LEDGER_ZERO.floor);
  }
  const line = parts.join('、') + ((decl && decl.tail) || '');
  return quiet ? (line ? line + '。' : '') + quiet : line;
}

/**
 * 手寫 fx 的結算句：跟 effect() 同一套帳（ledgerOf），給施加寫成 state.trust -= 3 的那幾處用。
 *
 *   fx: (state) => { const was = { ...state };
 *                    state.trust -= 3; state.reg += 5; state.sins += 1;
 *                    return measuredLedger(state, ['trust', 'reg', 'sins'], was) + '（對手更激進）'; }
 *
 * keys 是要入帳的欄位，照印的順序，只收 FIELDS 上的；before 是施加之前的值（整份 { ...state } 也行）。
 * 回傳一行字，一段都沒有是空字串。資金印基準幣值，跟 effect() 一樣交給 repriceRun 換算。
 * 只讀 state、不抽亂數。function 宣告、自己不讀模組層的 const：events.mjs 在循環群組裡，
 * 它只在 fx 被跑的那一刻呼叫，那時候 FIELDS 早就求值完了。
 */
export function measuredLedger(state, keys, before) {
  for (const key of keys) {
    if (typeof before[key] !== 'number') throw new Error('量帳少了施加之前的值：' + key);
  }
  return ledgerOf(state, keys, before);
}

/* 跑一份宣告：施加效果，然後回傳（或 say 出）玩家看到的那一行。 */
function applyEffect(state, decl, data) {
  if (decl.raw) return decl.raw(state, data);
  for (const key of Object.keys(decl)) {
    if (key in FIELDS || VERBS.includes(key)) continue;
    throw new Error('效果宣告上寫了不存在的鍵：' + key + ' —— 欄位要在 FIELDS 上，動詞只有 ' + VERBS.join(' / '));
  }
  const keys = Object.keys(decl).filter((key) => key in FIELDS);
  const before = {};
  for (const key of keys) before[key] = state[key];
  for (const key of keys) applyField(state, key, decl[key]);
  runVerbs(state, decl);
  const line = ledgerOf(state, keys, before, decl);
  /* 帳整段都不印的（揭露前只動安全債的那幾個選項）：那一行整行拿掉，不留空行 */
  const head = line ? [line] : [];
  const txt = decl.after ? [...head, ...decl.after] : line;
  if (!decl.say) return txt;
  const color = decl.say === true ? '' : C[decl.say];
  for (const one of (Array.isArray(txt) ? txt : head)) say(state, one, color);
  return undefined;
}

/**
 * 把一份效果宣告變成一個 fx 函式。呼叫端完全不必改寫法 ——
 * 拿到的東西跟手寫的 fx 一樣是 `(state, data) => 摘要`，
 * 所以 repriceRun(state, () => opt.fx(state, data), …) 那十幾處一行都不用動。
 *
 * 宣告會掛回函式身上（fn.decl）。memory.mjs 的 marksOf() 讀的是它 ——
 * 掃原始碼推不出側寫，施加器的原始碼裡一個 state.trust += 都沒有。
 */
export function effect(decl) {
  if (decl.raw && Object.keys(decl).length > 1) {
    throw new Error('raw: 是整個效果的逃生口，不能再配欄位或動詞');
  }
  const fn = (state, data) => applyEffect(state, decl, data);
  fn.decl = decl;
  return fn;
}

/*
 * SAFE 兩種性格共用的事件側（行動側在 loop.mjs 的 safeChoice，那裡也寫著兩者的差別）。
 *
 * 預設的無人值守有 72% 機率按第一項。那個偏誤壓低的正好是安全鏈在數的東西 ——
 * 安全鏈只讀 mend（回頭把欠的補完）與 open（把對自己不利的先公布）兩種側寫，
 * 所以「某一階沒有人到得了」量到的有多少是門檻、有多少是那個偏誤，
 * 預設玩法分不出來。這一支照那兩種側寫挑。
 *
 * GOOD=1 不夠：全遊戲只有 33 個選項標了 good: true，其餘事件它一樣退回第一項。
 * 側寫是從選項的 fx 推出來的（marksOf），不必標。
 */
const SAFE_MARK = { open: 2, mend: 2, cover: -2, defer: -1 };
const safePolicy = (e) => (!process.env.SAFE ? undefined : (ok) => {
  const score = (slot) => {
    const opt = e.opts[slot.i] || {};
    let points = opt.good ? 1 : 0;
    for (const mark of marksOf(opt)) points += SAFE_MARK[mark] || 0;
    return points;
  };
  return ok.reduce((top, one) => (score(one) > score(top) ? one : top));
});

/**
 * 一頁敘事 + 數個有代價的選項。
 * e.real（或回傳真的函式，讀這一刻的 state）：寫到真實人物的頁，考據行上面一行白字聲明，
 * 畫法同 screens.mjs 的 eventLines。
 */
export async function choiceEvent(state, e, data, kind) {
  const title = typeof e.t === 'function' ? e.t(state, data) : e.t;
  const body = bodyOf(e.b, state, data);
  const real = typeof e.real === 'function' ? e.real(state, data) : e.real;
  const col = EC[e.color] || autoColor(e.kicker);
  const strip = statusStrip(state);
  const story = [''];
  story.push('  ' + col + C.bold + '◆ ' + (e.kicker || '事件') + C.reset);
  story.push('');
  story.push('  ' + C.bold + C.Wht + title + C.reset);
  story.push('');
  story.push(...bodyRows(body));
  if (real) story.push('', fictionRow());
  /* 考據照開局換字（refOf） */
  const ref = refOf(state, e);
  if (ref) {
    if (!real) story.push('');
    story.push(...refRows(ref));
  }
  const optH = e.opts.length + 6;
  let headLines = strip.concat(story);
  if (headLines.length + optH > termRows() - 1) {
    await paged(strip, story);
    headLines = strip.concat(['', '  ' + col + C.bold + '◆ ' + (e.kicker || '事件') + C.reset,
                              '', '  ' + C.bold + C.Wht + title + C.reset]);
  }
  const head = () => headLines;
  const items = optionItems(state, e);
  /* ← 回去讀內文：兩頁版面回到內文的最後一頁，同頁版面是拿掉選項的同一頁 */
  const picked = await select({ header: head, title: '你要怎麼做？', allowQuit: false, items,
                                confirm: 'number', policy: safePolicy(e), back: () => paged(strip, story, Infinity) });
  const i = typeof picked === 'number' ? picked : 0;
  const opt = e.opts[i] || e.opts[0];
  /* 選項名照開局換字（labelOf）：選單、時間線、結算句與記憶裡的名字是同一個 */
  const label = labelOf(state, opt);
  const shown = label === opt.label ? opt : { ...opt, label };
  const prof = { ...(state.marks || {}) };                // 這一次之前的你
  remember(state, kind || 'minor', e.id, i, shown, title);   // 這一行讓每一個選項都留下痕跡
  const before = snapshot(state);
  const fx0 = repriceRun(state, () => opt.fx(state, data), '選項', optionCurve(opt)) || '';
  /* 先收進定義域 —— weighOutcome 彎的是差額，而信任 99 的時候 +7 只有 +1 進得去。 */
  clampAll(state);
  const profileNote = weighOutcome(state, opt, prof, before);    // 同一個選項，你不同就不一樣
  clampAll(state);                                               // bend 會把值推出去，再收一次
  /*
   * 回頭補那一支（memory.mjs 的 weighOutcome 放大安全債的那一段「安全債 ±N → ±M」）揭露頁演過之前不接進結算句與時間線（揭露頁寫明安全債是什麼之前就先提它，玩家不知道它是什麼）；
   * why 照印、bend 照寫回。接的時候「；」之前拿掉左邊結尾的「。」（bendJoin）
   */
  const bend = profileNote && !(profileNote.fx.startsWith(FIELDS.debt.label + ' ') && !debtShown(state))
    ? profileNote.fx : '';
  const fx = bend ? bendJoin(fx0, bend) : fx0;
  tl(state, kind || 'minor', title, label + (fx ? '　→　' + fx : ''));
  say(state, '▸ ' + title + '：' + label, col);
  if (fx) say(state, '  ' + fx, C.gray);
  if (profileNote) say(state, '  ' + profileNote.why, C.Yel);
  return fx;
}

/**
 * 小事件與連鎖起始頁進池的條件：這一場還沒演過、when 成立、能力還沒到 until。
 * until 是能力的上限，掛在小公司規模的故事上：能力 ≥ until 的那一季不進池；沒掛的沒有上限。
 * 跟 when 一樣每一季照當下的狀態判。
 */
export const inPool = (state, e) => !state.seen[e.id] && (!e.when || e.when(state)) &&
  (e.until === undefined || state.cap < e.until);

/**
 * 小事件，每季呼叫一次。不在冷卻的時候有 44% 的機率，從 MINOR 抽一則進得了池的（inPool），畫成一頁抉擇；
 * 抽到之後冷卻一季。
 */
export async function minorEvent(state) {
  if (state.minorCd > 0) { state.minorCd--; return; }
  if (!chance(0.44)) return;
  const pool = MINOR.filter((event) => inPool(state, event));
  if (!pool.length) return;
  const e = weighted(pool, evWeight(state));
  state.seen[e.id] = true;
  state.minorCd = 1;
  await choiceEvent(state, e, null, 'minor');
}

/** 有後續掛在上面的關鍵事件，不能因為機率抽不到就不演 */
export async function forcedChains(state) {
  const must = [{ id: 'paed_onc', at: 12, ok: () => state.cap >= 34 && state.stage >= 2 }];
  for (const forced of must) {
    if (state.seen[forced.id] || state.turn < forced.at || !forced.ok()) continue;
    const e = CHAINS.find((event) => event.id === forced.id);
    if (!e) continue;
    state.seen[e.id] = true;
    state.chainCd = 2;
    await choiceEvent(state, e, null, 'chain');
    return;
  }
}

/**
 * 連鎖事件的第一頁，每季呼叫一次。不在冷卻的時候有 30% 的機率，從 CHAINS 抽一則進得了池的（inPool），畫成一頁抉擇；
 * 抽到之後冷卻兩季。
 */
export async function chainEvent(state) {
  if (state.chainCd > 0) { state.chainCd--; return; }
  if (!chance(0.30)) return;
  const pool = CHAINS.filter((event) => inPool(state, event));
  if (!pool.length) return;
  const e = weighted(pool, evWeight(state));
  state.seen[e.id] = true;
  state.chainCd = 2;
  await choiceEvent(state, e, null, 'chain');
}

/** 到期的後續事件：你三年前的那個決定回來了 */
export async function runPending(state) {
  if (!state.pending.length) return;
  const due = state.pending.filter((queued) => queued.at <= state.turn);
  if (!due.length) return;
  state.pending = state.pending.filter((queued) => queued.at > state.turn);
  for (const queued of due) {
    const f = CHAIN_FOLLOWUPS[queued.id];
    if (!f) continue;
    /* 決定型（帶 decide）的先演抉擇頁：第一項就是 f.fx 那一支，無人值守按它、不抽亂數 */
    if (f.decide) { await decideEvent(state, f, queued.data, '後續'); continue; }
    if (f.opts) { await choiceEvent(state, f, queued.data, 'chain'); continue; }
    /* 帶 arrive 的（人物到來）先演抉擇頁：回 false 是婉拒，那一頁它自己演完了，這一筆就到這裡 */
    if (f.arrive && !(await f.arrive(state, queued.data))) continue;
    const title = typeof f.t === 'function' ? f.t(state, queued.data) : f.t;
    const before = state.money;
    /*
     * 扣款跟事件選項同一條曲線：帶 wage: true 的後續（買的是人的價碼）走 wageInflation（第四個參數 'wage'），
     * 其餘走 smallSpendInflation（true）；金框排出去的帳單也是
     */
    let fx = f.fx ? (repriceRun(state, () => f.fx(state, queued.data), '後續', f.wage ? 'wage' : true) || '') : '';
    fx += emergencyFloor(state, before);
    clampAll(state);
    tl(state, 'chain', title, fx, !!f.real);
    /*
     * body 原封不動傳下去 —— 它可以是 (state, data) => 陣列，渲染層自己會解開；kicker 照開局換字（followupKicker）。
     * 帶 arrive 的那一筆，抉擇頁已經演過 b，這一頁的內文是收下之後的 after
     */
    await eventScreen(state, {
      kicker: followupKicker(state, f) || '連鎖事件',
      gold: !!f.gold,
      title, body: f.arrive ? f.after : f.b,
      // 　／　是這個專案裡效果字串的分隔符，拆開來一行一句比較讀得下去
      fx: fx ? fx.split('　／　') : [],
      real: !!f.real,
      ref: f.ref,
      color: EC[f.color] || C.Yel,
    }, queued.data);
  }
}

/*
 * 後續結算之後的緊急融資：結算前在地板（負一次訓練的錢）之上、結算後掉到地板以下的，補到地板、
 * 董事會 -8，回傳接在效果字後面的那一段（沒補回空字串）。董事會那一段照量到的差印：本來就是 0 的局
 * 差是 0，那一段整段不印。不讓一則後續直接送走你 ——
 * 自動結算的後續（runPending）與決定型抉擇（decideApply）共用這一支。
 */
function emergencyFloor(state, before) {
  const floor = -trainCost(state);
  if (!(state.money < floor && before > floor)) return '';
  const gap = round0(floor - state.money);
  const wasBoard = state.board;
  state.money = floor;
  state.board -= 8;
  const board = within(FIELDS.board, wasBoard) > 0 ? '，' + measuredLedger(state, ['board'], { board: wasBoard }) : '';
  return '　／　緊急融資補上 ' + usd(gap) + ' 缺口' + board;
}

/**
 * 這一檔跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，查不到讀原字
 * （原字留在原位）。hangzhou 是開源那一格那一版、taipei 是台北那一版；taipei 的短鍵是 hangzhou 的全部，另有只有台北寫了的
 * siteKicker、siteOffshore。選項的說明換字不在這裡，在那一項的 tagBy（town_deal_leaks 第 1 項；只有開源那一格，台北讀通用版）。
 *   returnsAsk     whistleblower_returns 內文（保密協議限制不了誰可以問什麼）
 *   allySaid       whistleblower_ally 內文（他對誰說那句話）
 *   votesCounties  town_votes_yes 內文（有幾個地方寄企劃書來）
 *   votesKicker    town_votes_yes 的 kicker（followupKicker）
 *   votesTitle     town_votes_yes 的標題
 *   votesDay       town_votes_yes 內文（那一天鎮上的電費）
 *   leaksMargin    town_deal_leaks 內文第 2 個元素（第二期是怎麼過的）
 *   leaksColumn    town_deal_leaks 內文（試算表最後一欄的標題）
 *   leaksVillages  town_deal_leaks 內文（哪兩個地方被標成黃色）
 *   siteKicker    offshore_site 的 kicker（followupKicker 讀；只有台北）
 *   siteOffshore  offshore_site 內文第 4 個元素（只有台北）
 */
export const FOLLOWUP_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: {
    returnsAsk: '管不住聽證會可以問什麼。',
    allySaid: '他對代表們說：我們公司不是沒有犯過錯，',
    votesCounties: '現在有六個縣主動寄企劃書給你們，',
    votesKicker: '連鎖事件 · 環評結果',
    votesTitle: '第二期的環評通過了',
    votesDay: '聽證會那天，鎮上的電費比三年前低。',
    leaksMargin: '環評通過了，聽證會上沒有人反對。',
    leaksColumn: '最後一欄的標題是「反對者單價」。',
    leaksVillages: '有兩個村的數字被標成黃色，備註寫著：',
  },
  taipei: {
    returnsAsk: '管不住立委可以問什麼。',
    siteKicker: '連鎖事件 · 沒有人檢查的那個機房',
    siteOffshore: '機房提前四個月完工，成本低了三成。',
    allySaid: '他對立委說：我們公司不是沒有犯過錯，',
    votesCounties: '現在有六個縣市主動寄企劃書給你們，',
    votesKicker: '連鎖事件 · 鎮長選舉',
    votesTitle: '主張動工的那一位當選了，61% 對 39%',
    votesDay: '開票那天，鎮上的電費比三年前低。',
    leaksMargin: '主張動工的那一位當選了，票數只多了四個百分點。',
    leaksColumn: '最後一欄只有兩個字：「票價」。',
    leaksVillages: '有兩個里的數字被圈了起來，備註寫著：',
  },
});

/** FOLLOWUP_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
export const followupWord = (state, key) => (FOLLOWUP_ORIGIN_WORDS[state.origin] || {})[key];

/**
 * 沒有選項的後續那一頁的 kicker（events.mjs 的 runPending 組頁時讀它，--audit 照同一個組法）：town_votes_yes 那一則
 * 照開局換成 votesKicker、offshore_site 那一則換成 siteKicker（只有台北），查不到讀原字；其餘讀那一則自己的 kicker。只讀 state.origin。
 */
export function followupKicker(state, entry) {
  return (entry.id === 'town_votes_yes' && followupWord(state, 'votesKicker'))
    || (entry.id === 'offshore_site' && followupWord(state, 'siteKicker')) || entry.kicker;
}

/* ═══════════ 決定型抉擇 ═══════════
 * 內文寫的是一件要你決定的事、原本卻替你決定好就結算的那幾則（金框與後續），帶 decide：
 *
 *   decide: [{ label, cost, tag: [兩行] 或 (state) => 兩行, after: 結果頁的內文（陣列或 (state, data) => 陣列）, fx }, …]
 *
 * cost 是那一項扣的錢（基準幣值，跟 choiceEvent 的選項同一個欄位；不扣錢的不寫），選單照它印當期價碼。
 * 第一項不寫 fx：它就是事件本身的 fx（改前那一支），扣款曲線、緊急融資、clampAll、時間線照原本的入口
 * （後續：runPending；金框：checkHistorics）。第二項起各帶自己的 fx。內文（b／body）只寫到要你決定的那裡，
 * 之後的字在每一項的 after。無人值守按第一項、不抽亂數（select 的 policy），十個平衡數字跟沒有選項時逐位元相同。
 * 不走 choiceEvent（那一條照側寫彎效果、寫側寫、無人值守抽亂數），不寫側寫；選了第幾項記在 state.decided[e.id]。
 * 事件要有 id（後續的 id 等於它在 CHAIN_FOLLOWUPS 的鍵）。decide-events.test 檢查這一段。
 */

/* 抉擇頁與結果頁共用的頁頭：金框照 checkHistorics 組（金框、kicker、標題），後續照 runPending 組 */
function decideHead(state, e, data, how) {
  if (how === '金框') return { kicker: e.kicker, gold: true, title: e.title, color: C.gold };
  return { kicker: followupKicker(state, e) || '連鎖事件', gold: !!e.gold,
    title: typeof e.t === 'function' ? e.t(state, data) : e.t, color: EC[e.color] || C.Yel };
}

/** 抉擇頁的內文那一段（eventLines，跟其他抉擇頁同一支）：頁頭、內文、真實人物那一行；考據在結果頁。只讀 */
export function decideStory(state, e, data, how) {
  const body = how === '金框' ? e.body : e.b;
  return eventLines({ ...decideHead(state, e, data, how), body, real: !!e.real }, state, data);
}

/**
 * 選單：每一項一個名字、錢那一欄、兩行說明（第二行翻轉第一行）。錢那一欄跟事件選項的提示同一個寫法：
 * 扣錢的印 cost 換成當期價碼（曲線照那一則的入口：後續 smallSpendInflation、金框 giftInflation，
 * 就是結果頁效果行印的那一筆），不扣的印「無成本」。不灰掉 —— 第一項永遠按得到。只讀
 */
export function decideItems(state, e, how) {
  const k = how === '金框' ? giftInflation(state) : smallSpendInflation(state);
  return e.decide.map((opt, i) => {
    const tag = typeof opt.tag === 'function' ? opt.tag(state) : opt.tag;
    return { label: opt.label, hint: opt.cost ? repriceTxt('$' + opt.cost + 'M', k) : '無成本', tag, value: i };
  });
}

/**
 * 金框那一筆時間線的兩句：第一句預設是那一頁的標題，帶 tlOwn 的讀自己那一句（tl[0]）；第二句是 tl 剩下的那一句
 * （tlOwn 的 tl[1]，其餘的 tl[0]）。decideApply、historics-1.mjs 的 checkHistorics 與 --audit 的金框探針都讀這一支，
 * same-page.test.mjs 的 S3 檢查。只讀
 */
export function frameTl(e) {
  return e.tlOwn ? [e.tl[0], e.tl[1]] : [e.title, e.tl[0]];
}

/**
 * 選了第 i 項：記下來、施加，回傳結果頁（傳給 eventLines 的物件：頁頭、那一項的 after、效果行、考據）。
 * 施加的路跟改前一行一行相同 —— 後續：repriceRun 走 smallSpendInflation、緊急融資、clampAll、時間線一筆（標題、效果）；
 * 金框：repriceRun 走 giftInflation、clampAll、時間線一筆（frameTl 那兩句）。
 */
export function decideApply(state, e, data, how, i) {
  const opt = e.decide[i];
  const fn = i === 0 ? e.fx : opt.fx;
  const head = decideHead(state, e, data, how);
  state.decided[e.id] = i;
  if (how === '金框') {
    const lines = repriceRun(state, () => fn(state), '金框');
    clampAll(state);
    tl(state, 'historic', ...frameTl(e));
    return { ...head, body: opt.after, fx: [].concat(lines || []), ref: e.ref, real: !!e.real };
  }
  const before = state.money;
  let fx = fn ? (repriceRun(state, () => fn(state, data), '後續', true) || '') : '';
  fx += emergencyFloor(state, before);
  clampAll(state);
  tl(state, 'chain', head.title, fx, !!e.real);
  return { ...head, body: opt.after, fx: fx ? fx.split('　／　') : [], ref: e.ref, real: !!e.real };
}

/**
 * 決定型抉擇：狀態列接內文，整頁放不下就先翻內文，選單上方只留頁頭（金框三行、標題一行，照 choiceEvent）；
 * 選項頁按 ← 回內文（畫法照 core/term.mjs 的 storySelect）。選了之後演結果頁。how 是 '後續' 或 '金框'。
 */
export async function decideEvent(state, e, data, how) {
  const top = statusStrip(state);
  const story = decideStory(state, e, data, how);
  const items = decideItems(state, e, how);
  const tagRows = Math.max(1, ...items.map((item) => (Array.isArray(item.tag) ? item.tag.length : 1)));
  let head = top.concat(story);
  if (head.length + menuBodyH(items.length, false, tagRows) > termRows() - 1) {
    await paged(top, story);
    head = top.concat(story.slice(0, how === '金框' || e.gold ? 6 : 4));
  }
  const picked = await select({ header: () => head, title: '你要怎麼做？', allowQuit: false, confirm: 'number',
    items, policy: (ok) => ok[0], back: () => paged(top, story, Infinity) });
  await eventScreen(state, decideApply(state, e, data, how, typeof picked === 'number' ? picked : 0), data);
}
