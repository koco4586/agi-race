import { select } from './core/term.mjs';
import { bar, bodyRows, C, fit, pad, round1, screenW, syncW, termRows, titleRule } from './core/util.mjs';
import { statusStrip } from './dashboard.mjs';
import { gameDate } from './derive.mjs';

/* ═══════════ 這一局，你是哪一種人 ═══════════
 * 這個模組回答一個問題：玩家做過的每一個選擇，後面還讀得到嗎。
 *
 * 只存「這個事件出過」（state.seen[id]）是不夠的：不存你選了哪一個，
 * 每一個選項都是印完就消失，每一頁敘事不管你是聖人還是屠夫，
 * 讀起來一個字都不會不一樣。
 *
 * 這裡蓋的是中間那一層，三個東西：
 *
 *   state.chose[id]  = 選項編號          —— 精確到「那一次你按了哪個鍵」
 *   state.marks[key] = 次數              —— 你這個人的側寫，跨事件累積
 *   state.ledger[]   = 完整流水帳        —— 給玩家自己看，也給結局念出來
 *
 * 側寫怎麼來的：**不是手寫標籤，是從選項的 fx 實際做了什麼推導出來的。**
 * 一個選項如果讓公眾信任上升、董事會信心下降，那它就是「攤開來講」，
 * 不管文案怎麼寫。這樣做有兩個好處：每一個選項零文案成本全部覆蓋；
 * 而且推出來的是機制上的真相，不是作者嘴上說的那一種。
 * 推導錯了的話，在選項上寫 `mark: ['open']` 直接覆蓋。
 */

const TRAITS = [
  { key: 'open',   n: '攤開來講',   d: '對外說了實話，即使那對你不利' },
  { key: 'cover',  n: '蓋起來',     d: '有些事沒有讓外面知道' },
  { key: 'pay',    n: '自己吞下來', d: '用自己的錢換掉別人的麻煩' },
  { key: 'mend',   n: '回頭去補',   d: '停下來處理已經欠下的東西' },
  { key: 'defer',  n: '留到以後',   d: '知道有問題，但先往前跑' },
  { key: 'people', n: '護著人',     d: '替團隊擋下了什麼' },
  { key: 'spend',  n: '拿人去換',   d: '讓人承擔了進度的代價' },
  { key: 'invite', n: '把監管找來', d: '主動讓世界把繩子收緊一點' },
  { key: 'quiet',  n: '按兵不動',   d: '什麼都沒做。那也是一個決定' },
];

/** 側寫的鍵 → 印在畫面上的名字，例如 open 是「攤開來講」。 */
export const TRAIT_N = Object.fromEntries(TRAITS.map((trait) => [trait.key, trait.n]));

/* ── 從原始碼讀出這個選項到底做了什麼 ──
 * 內容裡實際出現過的四種寫法都要讀得出來：
 *   state.trust += 6        state.trust -= 7
 *   state.debt = Math.max(0, state.debt - 9)
 *   state.mood = clamp(state.mood + 7, 0, 100)
 *   state.coverups += 1     state.board++
 */
const upIn = (src, k) => new RegExp('state\\.' + k + '\\s*(?:\\+=|\\+\\+)|state\\.' + k +
  '\\s*=\\s*(?:clamp|Math\\.min|Math\\.max)\\([^;]*state\\.' + k + '\\s*\\+').test(src);
const dnIn = (src, k) => new RegExp('state\\.' + k + '\\s*(?:-=|--)|state\\.' + k +
  '\\s*=\\s*(?:clamp|Math\\.min|Math\\.max)\\([^;]*state\\.' + k + '\\s*-').test(src);

/* ── 從 effect() 的宣告讀出同一件事 ──
 * { trust: +5 } 往上、{ trust: -5 } 往下、{ compute: { rand: [18, 26] } } 看區間。
 * set: 不算 —— 它是直接指派（state.k = v），跟上面那四種寫法一樣推不出方向。
 */
function signOf(decl, k) {
  const spec = decl[k];
  if (spec === undefined || spec === null) return 0;
  if (typeof spec === 'number') return Math.sign(spec);
  if (spec.rand) return Math.sign(spec.rand[0] + spec.rand[1]);
  return Math.sign(spec.add || 0);
}

const CACHE = new WeakMap();

/**
 * 九條規則只寫一次，上下方向從哪裡來才是分岔的地方：
 *
 *   effect() 的宣告   直接讀 fx.decl —— 側寫本來就該從宣告讀
 *   手寫的 fx         掃 String(fx) 的原始碼
 *
 * 這個分岔不是可有可無的：effect() 回傳的是一支通用施加器，它的原始碼裡
 * 一個 `state.trust +=` 都沒有，掃出來會是全空，而且不會有任何錯誤訊息 ——
 * 全遊戲的側寫（結局的回顧、對手怎麼讀你、安全鏈的計數）會安靜地歸零。
 * raw: 那一格走的還是掃原始碼，掃的是 raw 那支函式本身。
 */
export function marksOf(opt) {
  if (!opt || typeof opt.fx !== 'function') return [];
  if (Array.isArray(opt.mark)) return opt.mark;          // 手動覆蓋，推導不準的時候用
  if (CACHE.has(opt)) return CACHE.get(opt);
  const decl = opt.fx.decl && !opt.fx.decl.raw ? opt.fx.decl : null;
  const src = decl ? '' : String(opt.fx.decl ? opt.fx.decl.raw : opt.fx);
  const up = decl ? (k) => signOf(decl, k) > 0 : (k) => upIn(src, k);
  const dn = decl ? (k) => signOf(decl, k) < 0 : (k) => dnIn(src, k);
  const marks = [];
  const trustUp = up('trust'), trustDn = dn('trust');
  const boardUp = up('board'), boardDn = dn('board');
  const talentUp = up('talent'), talentDn = dn('talent');
  const moneyDn = dn('money');
  const debtUp = up('debt'), debtDn = dn('debt');
  const dirty = up('sins') || up('coverups');

  if (trustUp && (boardDn || up('reg'))) marks.push('open');
  if (dirty || (boardUp && trustDn)) marks.push('cover');
  if (moneyDn && (debtDn || trustUp || talentUp)) marks.push('pay');
  if (debtDn) marks.push('mend');
  if (debtUp) marks.push('defer');
  if (talentUp && boardDn) marks.push('people');
  if (talentDn) marks.push('spend');
  if (up('reg')) marks.push('invite');
  /* 「什麼都不做」「一個字都不回應」「拒絕」——這些推不出任何動作，
     但它們不是沒有性格，它們就是那個性格。 */
  if (!marks.length) marks.push('quiet');

  CACHE.set(opt, marks);
  return marks;
}

/**
 * ── 記下來 ──
 * choiceEvent 會對每一個有選擇的事件呼叫這個，所以走 opts 的選項自動全覆蓋。
 * 用 select 自己做抉擇的大場面（磐石、Χρησμός、星際之門、兩個抉擇型金框…）
 * 在決定的那一行手動補一次。
 */
export function remember(state, kind, id, idx, opt, title) {
  if (!state.chose) { state.chose = {}; state.marks = {}; state.ledger = []; }
  state.chose[id] = idx;
  const marks = marksOf(opt);
  for (const k of marks) state.marks[k] = (state.marks[k] || 0) + 1;
  state.ledger.push({ y: state.year, q: state.q, kind, id, t: title || id,
                      l: (opt && opt.label) || '', m: marks });
  return marks;
}

/* 每一季的行動也是選擇 —— 一場 47 個，比所有事件加起來還多 */
/* ── 側寫的重量 ──
 * 這一層讓同一個選項，因為你以前是哪一種人而給出不同的數字 ——
 * 側寫不只是結局回顧與資訊選單上被「念出來」的東西，它會改變結果。
 * 五條規則，兩條給好紀錄加成、三條給壞紀錄打折，全部只動「增幅」不動方向 ——
 * 一個讓信任上升的選項不會因為你蓋過八次就變成讓信任下降。
 *
 * 判斷用的是**這一次之前**的側寫（choiceEvent 會先把 marks 抄一份再 remember），
 * 否則當下這一個選擇會把自己算進去。
 */
const SNAP = ['trust', 'board', 'talent', 'debt'];
/** 記下信任、董事會信心、人才與安全債現在的值。跑選項的效果之前先記一份，weighOutcome 拿它算這個選項改了多少。 */
export const snapshot = (state) => { const copy = {}; for (const k of SNAP) copy[k] = state[k]; return copy; };
/* 那四欄在 clampAll 的定義域：bend 推出界的值，choiceEvent 隨後的那一次 clampAll 會收回這裡 */
const DOMAIN = { trust: [0, 100], board: [0, 100], talent: [0, 100], debt: [0, Infinity] };

/**
 * 照玩家以前的側寫，放大或縮小這個選項剛造成的變化，直接改 state。例如「蓋起來」累積到五次之後，
 * 「攤開來講」的選項加的信任會變少。prof 是選之前的側寫次數，before 是 snapshot() 記的那一份。
 * 有話要印就回傳 { fx, why }：改了多少、為什麼；沒有就回傳 null。
 */
export function weighOutcome(state, opt, prof, before) {
  if (!opt || !before) return null;
  const marks = marksOf(opt);
  const has = (k) => marks.indexOf(k) >= 0;
  const timesOf = (k) => (prof && prof[k]) || 0;

  /* key 這一欄的變化量乘上 mul。方向不變、差距太小就不吵。 */
  const bend = (key, mul, want) => {
    const shift = state[key] - before[key];
    if (!shift || (want > 0 ? shift <= 0 : shift >= 0)) return null;
    const nd = shift * mul;
    if (Math.abs(nd - shift) < 0.6) return null;
    state[key] = before[key] + nd;
    return { d: shift, nd };
  };
  const NM = { trust: '公眾信任', board: '董事會信心', talent: '人才', debt: '安全債' };
  /*
   * 印的是 clampAll 收完之後落地的差，不是放大的名目值：安全債 3.65 減到 0 再放大，落地的還是 -3.65。
   * 放大整個被定義域截掉（落地的差跟 oldAndNewShift.d 印出來一樣）就不印這一行 —— 回 null，也不往下一支判，
   * state 跟印的時候一樣（bend 已經寫回去，clampAll 照收）。
   */
  const said = (key, oldAndNewShift, why) => {
    const nd = Math.min(DOMAIN[key][1], Math.max(DOMAIN[key][0], before[key] + oldAndNewShift.nd)) - before[key];
    if (round1(nd) === round1(oldAndNewShift.d)) return null;
    const fx = NM[key] + ' ' + (oldAndNewShift.d > 0 ? '+' : '') + round1(oldAndNewShift.d) +
      ' → ' + (nd > 0 ? '+' : '') + round1(nd);
    return { fx, why };
  };

  let oldAndNewShift;
  if (has('open') && timesOf('cover') >= 5 &&
      (oldAndNewShift = bend('trust', 1 - Math.min(0.45, (timesOf('cover') - 4) * 0.07), 1))) {
    return said('trust', oldAndNewShift, '你蓋過 ' + timesOf('cover') + ' 次。這一次說實話，沒有人會第一時間相信。');
  }
  if (has('open') && timesOf('open') >= 8 && timesOf('cover') <= 2 &&
      (oldAndNewShift = bend('trust', 1.25, 1))) {
    return said('trust', oldAndNewShift, '你一次都沒有蓋過。這種紀錄只能累積，買不到。');
  }
  if (has('cover') && timesOf('cover') >= 4 && (oldAndNewShift = bend('board', 0.75, 1))) {
    state.sins += 0.3;
    return said('board', oldAndNewShift, '董事會也開始算你蓋過幾次了。');
  }
  if (has('spend') && timesOf('spend') >= 1 && (oldAndNewShift = bend('talent', 1.45, -1))) {
    return said('talent', oldAndNewShift, '這不是第一次拿人去換進度，而且他們彼此會講。');
  }
  if (has('mend') && timesOf('mend') >= 5 && (oldAndNewShift = bend('debt', 1.3, -1))) {
    return said('debt', oldAndNewShift, '你們現在真的會回頭補，所以補得比以前快。');
  }
  return null;
}

/*
 * ── 依「現在的它有多強」與「你是哪一種人」挑一段文案 ──
 *
 * 給主迴圈的行動說明用（actions.mjs / takeoff.mjs / accord.mjs 的 tag）。
 * 玩家一局按 46 次行動選單，那是他看最多次的畫面 —— 那 39 個
 * label / hint / tag 寫死成固定字串的話，「把整座叢集餵給下一代模型」這一句，
 * 在一個會胡言亂語的模型身上，跟在一個正在設計自己下一代晶片的模型身上，
 * 一模一樣。
 *
 *   tiers  [[cap 門檻, 文案], …]，由低到高，取最後一個成立的
 *   marks  [[側寫, 次數, 文案, 條件], …]，次數到了、條件也成立的第一個跟 tiers 抽一個（見下）；
 *          條件可省，是 (state) => 真假，只讀 state（例：紅隊那一項的兩句讀紅隊做過沒有）；
 *          文案可以是 (state, 次數) => [兩行]，次數是這一條側寫現在的次數（例：回頭補印真的次數），只讀 state
 *
 * 側寫那一層有 MARK_FLOOR 的地板：太早的時候次數還沒累積，
 * 玩家也還沒有「我是哪一種人」這個概念。
 *
 * 寬度：選單裡走 fit(tag, screenW - 8)，實測 66 欄 ≈ 33 個全形字。
 * 超過會被無聲切掉 —— 寫完跑 --audit 看「行動選單」那幾項。
 */
/*
 * 刻意寫成 function 宣告，不是 const 箭頭函式。
 *
 * actions.mjs / takeoff.mjs / accord.mjs 都在**頂層**呼叫 says() 去建梯子。
 * const 綁定在模組求值之前處於 TDZ，所以只要載入順序讓 actions.mjs 先跑，
 * 就會是 ReferenceError: Cannot access 'says' before initialization。
 * 從 agi-race.mjs 進來的順序剛好躲過，從 memory.mjs 自己進來就會炸 ——
 * test/contract/modules.test.mjs 的「單獨當進入點」那條就是在檢查這件事。
 *
 * function 宣告在模組「實例化」階段就綁好了，早於任何模組本體執行，所以免疫。
 */
/**
 * 側寫要蓋掉能力分層之前的地板：太早的時候次數還沒累積，每個人看起來都一樣。
 * 整個專案在 cap 軸上的七個切點之一（`--levels` 印得出來）。
 */
export const MARK_FLOOR = 26;

/*
 * ── 側寫跟層都成立的時候，抽一個 ──
 *
 * 側寫的計數器只增不減，所以「命中就 return、層再也輪不到」是一道單向門 ——
 * 量 200 場，公開呼籲 55% 的季數會被側寫蓋掉、紅隊 53%、產品 47%、
 * 募資 41%、情報 37%，這五條的 L8＋L9 一場只剩 0.27~0.45 季；
 * 沒掛側寫的業界協定與出口管制是 9.96 季。
 * 兩份字都是對的（一份寫這一級的世界，一份寫你已經是什麼樣的人），所以抽。
 *
 * **抽要抽得決定性，兩個理由都是硬的：**
 *   · chance() 會用掉亂數流的一格。tag 每季每項都呼叫一次，整場的種子會跟著
 *     位移，平衡的十個數字全部會變 —— 而這是純顯示的改動，它不該動到任何數字
 *   · 同一季同一條梯子，每次呼叫都要回傳同一段字。選單的 items 一季只算一次，
 *     但 --audit、--preview 與契約測試各自還會再呼叫，回傳的字變了就對不了帳
 * 所以拿 (state.turn, 這條梯子) 去雜湊，不碰 rand()。
 *
 * **FNV-1a 的高位對「只有結尾一個字元不同」幾乎沒有反應**，而 / 2^32 取的正是高位。
 * 季數接在梯子後面、又沒有收尾那一輪雪崩的時候，同一條梯子連續十季量到
 * 0.272 / 0.284 / 0.280 / 0.292…，整段黏在 0.5 的同一側 ——
 * 抽出來的是一條每十季才翻一次面的方波，不是硬幣。
 * 突變驗過：季數放前面、或者補雪崩，各自都足以修好它。兩個都做，
 * 因為下一個往這個鹽後面接東西的人不會知道順序有差。
 */
function mixHash(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 16777619); }
  hash ^= hash >>> 16; hash = Math.imul(hash, 2246822507);
  hash ^= hash >>> 13; hash = Math.imul(hash, 3266489909);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

/**
 * 做出一支函式，給行動選單上一項的說明（tag）用：傳 state 進去，照能力（state.cap）回傳 tiers 裡對應的那一層文案。
 * 給了 marks，能力到 MARK_FLOOR、側寫的次數也夠的時候，大約一半的季改成回傳 marks 的文案。
 * 同一季重複呼叫，回傳的都一樣。
 */
export function says(tiers, marks) {
  /* 每條梯子自己的鹽：同一季的十三項不會整排一起翻面。 */
  const salt = tiers.map(([, txt]) => txt[0]).join('');
  const fn = (state) => {
    const rung = () => {
      let line = tiers[0][1];                // out / pick 都是別的模組的匯出名，別用
      for (const [at, txt] of tiers) if (state.cap >= at) line = txt;
      return line;
    };
    if (!marks || state.cap < MARK_FLOOR) return rung();
    for (const [k, times, txt, when] of marks) {
      if (markCount(state, k) < times || (when && !when(state))) continue;
      if (mixHash((state.turn || 0) + '#' + salt) >= 0.5) return rung();
      return typeof txt === 'function' ? txt(state, markCount(state, k)) : txt;
    }
    return rung();
  };
  /* 梯子自己存著它掛在哪一條進度條上 —— 測試要照那一條掃，不是照能力掃 */
  fn.axis = 'cap';
  fn.tiers = tiers.map(([at]) => at);
  /*
   * 側寫那幾句探針掃不到（要抽中才回得來），所以直接掛出來給測試讀。
   * 文案是函式的那一層掛次數剛好到門檻的那一份兩行字（測試與 --audit 照字讀）；鹽只讀 tiers，這一層不進鹽。
   */
  fn.marks = (marks || []).map((mark) => (typeof mark[2] === 'function'
    ? [mark[0], mark[1], mark[2]({ marks: { [mark[0]]: mark[1] } }, mark[1]), mark[3]] : mark));
  return fn;
}

/**
 * says 的姊妹：照另一條進度條選層，不是照能力。
 *
 * 全球共管的說明本來就是一條談判的敘事弧（後渠道 → 框架草案 → 查核附件
 * → 批准程序），所以線要接在進度條上。掛在 state.cap 上的話，玩家連續推了
 * 十幾季協議、進度條從 0 爬到 100，選單上那兩行字一個都不會變 ——
 * 因為他的能力在那段時間裡沒有跨過任何一個門檻。
 *
 * 一樣是 function 宣告，理由同 says()。
 */
export function saysOn(key, tiers) {
  const fn = (state) => {
    const value = state[key] || 0;
    let line = tiers[0][1];
    for (const [at, txt] of tiers) if (value >= at) line = txt;
    return line;
  };
  fn.axis = key;
  fn.tiers = tiers.map(([at]) => at);
  return fn;
}

/** 記下玩家按了一次行動 id：state.acts[id] 加 1。讀回來用 actCount。 */
export function rememberAction(state, id) {
  if (!state.acts) state.acts = {};
  state.acts[id] = (state.acts[id] || 0) + 1;
}

/* ── 讀回來 ── */
/** 玩家在事件 id 那一頁選了第幾項，從 0 算起；沒碰過那一則就是 -1。 */
export const chose = (state, id) => (state.chose && id in state.chose) ? state.chose[id] : -1;
/*
 * 回聲裡的「那一次」離現在多久：ids 是那一則（或那幾則）事件的 id，讀 state.ledger 裡最近的那一筆。
 * 同一季「這一季稍早」；隔一到三季「上一季」「兩季前」「三季前」；再遠照曆年「去年」「兩年前」「三年前」……；
 * 查不到那一筆回 fallback（原字）。只讀 state。
 */
const AGO_NUM = ['', '', '兩', '三', '四', '五', '六', '七', '八', '九', '十'];
/**
 * 玩家最近一次碰到 ids 這幾則事件是多久以前，回傳「上一季」「去年」這種字；沒碰過就回傳 fallback。
 * ids 是一個事件 id，或 id 的陣列。
 */
export function agoOf(state, ids, fallback) {
  const list = [].concat(ids);
  const hit = (state.ledger || []).filter((one) => list.includes(one.id)).pop();
  if (!hit) return fallback;
  const quarters = (state.year * 4 + state.q) - (hit.y * 4 + hit.q);
  if (quarters <= 0) return '這一季稍早';
  if (quarters < 4) return quarters === 1 ? '上一季' : AGO_NUM[quarters] + '季前';
  const years = state.year - hit.y;
  return years <= 1 ? '去年' : (AGO_NUM[years] || '十幾') + '年前';
}
/** 一句字裡的 word（預設「去年」）換成 agoOf 那一段；表裡寫死的開局版也走它 */
export const agoIn = (state, ids, text, word = '去年') => text.split(word).join(agoOf(state, ids, word));
/** 事件 id 那一次，玩家選的是不是第 idx 個選項（從 0 算起）。沒碰過那一則就是 false。 */
export const didChoose = (state, id, idx) => chose(state, id) === idx;
/** 側寫 k 累積了幾次，沒有就是 0。k 是 TRAITS 的 key，例如 'cover'。 */
export const markCount = (state, k) => (state.marks && state.marks[k]) || 0;
/** 行動 id 這一局按過幾次，沒按過就是 0。 */
export const actCount = (state, id) => (state.acts && state.acts[id]) || 0;

/** 紅隊演練做過 times 次以上（state.acts.redteam，行動選單按下去才算）。寫到「你們的紅隊」的字照它印哪一句。只讀。 */
export const rtDone = (state, times = 1) => actCount(state, 'redteam') >= times;

/**
 * 魯莽玩家的旗標從這個 state.turn 起算（結算頁的「第 N 季」是 turn + 1）。兩家對手最早讀這個旗標的格
 * 演在 state.turn 13（三段 900 場量的），取前一個 turn；改對手的閘或內容池要重量。
 */
export const RECKLESS_FROM = 12;

/**
 * 重算 state.reckless：state.turn 到了 RECKLESS_FROM、「對齊與可解釋性研究」一次都沒按過（state.acts.align）
 * 就是 true。只寫這一個欄位、不抽亂數；loop.mjs 每季在行動結算之後呼叫，
 * events/rival-changming.mjs 與 rival-aurelian.mjs 的五格讀它。
 */
export function recomputeReckless(state) {
  state.reckless = state.turn >= RECKLESS_FROM && actCount(state, 'align') === 0;
}

/** 你最像哪幾種人。回傳 [{key, n, v}]，由多到少 */
export function leaning(state, maxTraits) {
  const rows = TRAITS.map((trait) => ({ key: trait.key, n: trait.n, d: trait.d, v: markCount(state, trait.key) }))
    .filter((trait) => trait.v > 0).sort((left, right) => right.v - left.v);
  return maxTraits ? rows.slice(0, maxTraits) : rows;
}

/**
 * 在敘事裡插一段「因為你當初那樣選」的條件段落。
 *   b: (state) => ['第一段', ...echo(state, chose(state, 'night_logs') === 0, '你上次徹查過…')]
 *
 * 注意：JS 的參數是先求值再傳進來的，所以 ...lines 裡的運算式**不管條件成不成立都會跑**。
 * 只要會碰到可能不存在的東西（state.lostStaff[0].name 這種），就改用函式形式，
 * 它只有在條件成立的時候才會被叫：
 *   ...echo(state, state.lostStaff.length > 0, () => ['最後走的是 ' + state.lostStaff.at(-1).name])
 */
export const echo = (state, cond, ...lines) => {
  if (!cond) return [];
  if (lines.length === 1 && typeof lines[0] === 'function') return lines[0]() || [];
  return lines;
};

/**
 * 玩家做過的事，一件一個鍵、一行讀 state（只讀、不寫、不抽亂數）。寫「你做過什麼」的句子要讀得到那件事：
 *   ...echo(state, did(state, 'haltUsed'), '…')　或　(state) => (did(state, 'lentName') ? '…' : '…')
 * 每一個鍵在開局的 state 是假、在做過那件事的 state 是真，讀的欄位是遊戲裡真的有人寫的那一個
 * （test/contract/assert-reads-state.test.mjs 的 AR2）。新的一件事在這裡加一列，不要在內容檔裡另寫一份讀法。
 */
export const DID = Object.assign(Object.create(null), {
  /* 把名字借給 Heliacal：外部審閱欄簽名（hel_l1 第一項）、聯名（hel_l2）、安全主管上它的台或進它的手冊（hel_visit1）、
     名字上它的評測中心（hel_visit2）；後三格是前兩項。「已閱」不算 */
  lentName: (state) => chose(state, 'hel_l1') === 0
    || ['hel_l2', 'hel_visit1', 'hel_visit2'].some((id) => [0, 1].includes(chose(state, id))),
  /* Signatory 第三級答應的那一項：十個人去舊金山待一年（cov_l3 第一項） */
  sentTen: (state) => chose(state, 'cov_l3') === 0,
  /* 派人去修長明：第三級答應、而且是一般版（長明付了那一筆錢；魯莽版那一項是合訓、不付錢） */
  fixedChangming: (state) => chose(state, 'cm_l3') === 0 && (state.relGot.changming.money || 0) > 0,
  /* 按過第 41 條的鑰匙（storylines/accord.mjs 的 turnKey） */
  haltUsed: (state) => (state.haltCount || 0) > 0,
  /* 公開呼籲那一支作證過（actions.mjs） */
  testified: (state) => (state.testified || 0) > 0,
  /* 資金緊繃過至少一季（loop.mjs 每季記 qTight） */
  ranTight: (state) => (state.qTight || 0) > 0,
  /* 那批壞卡賣給了中間商（dead_cards 第三項） */
  soldCards: (state) => chose(state, 'dead_cards') === 2,
  /* 推過產品（行動選單「推出產品」按過） */
  deployed: (state) => actCount(state, 'deploy') > 0,
  /* 公開過事故報告（incidents.mjs 的公開那一支） */
  openedReport: (state) => (state.openReports || 0) > 0,
  /* 公開呼籲過（actions.mjs 的公開呼籲） */
  appealed: (state) => (state.appeals || 0) > 0,
  /* 做過資料來源稽核：那個 40PB 稽核過（gift_dataset 第二項），或替布魯塞爾做完整的資料溯源（eu_conformity 第一項） */
  sourceAudit: (state) => chose(state, 'gift_dataset') === 1 || chose(state, 'eu_conformity') === 0,
  /* 公開反對那個搭便車的地球工程（hist2_free_driver 第三項） */
  opposedFreeDriver: (state) => chose(state, 'hist2_free_driver') === 2,
});

/** 玩家做過 key 那件事沒有（DID 那一列）。查不到的鍵丟錯：打錯字要紅，安靜地回假的話那一句就再也印不出來 */
export function did(state, key) {
  const read = DID[key];
  if (!read) throw new Error('did() 沒有列這件事：' + key);
  return read(state);
}

/**
 * 結局要念出來的那幾次。
 * 不是挑最戲劇化的，是挑最像你的 —— 帶著你主要性格的那些選擇，
 * 而且刻意攤在整條時間軸上，讓它讀起來是一條線，不是三件擠在一起的事。
 */
export function recall(state, maxEntries) {
  const led = state.ledger || [];
  if (!led.length) return [];
  const top = leaning(state, 2).map((trait) => trait.key);
  let pool = led.filter((e) => e.m.some((k) => top.indexOf(k) >= 0));
  if (pool.length < maxEntries) pool = led;
  const picked = [];
  const step = pool.length / maxEntries;
  for (let i = 0; i < maxEntries && i * step < pool.length; i++) {
    const seg = pool.slice(Math.floor(i * step), Math.max(Math.floor((i + 1) * step), Math.floor(i * step) + 1));
    /* 同一段裡挑標記最多的那個 —— 標記越多代表那一次的代價越具體 */
    picked.push(seg.reduce((best, one) => (one.m.length > best.m.length ? one : best), seg[0]));
  }
  return picked;
}


/* ═══════════ 畫面：你做過的事 ═══════════ */
/** 「你做過的事」那一頁：上面是每一種側寫幾次，下面列出每一次選擇，新的在前、可以翻頁。玩家選「返回」才結束。 */
export async function memoryScreen(state) {
  syncW();
  const rows = (state.ledger || []).slice().reverse();
  const PAGE = Math.max(3, Math.floor((termRows() - 20) / 2));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  let page = 0;

  const render = () => {
    const lines = ['', titleRule('你做過的事　' + C.gray + '2026 Q1 — ' + gameDate(state) + C.reset), ''];
    const lean = leaning(state);
    if (!lean.length) {
      lines.push('   ' + C.gray + '還沒有任何選擇被記下來。' + C.reset);
    } else {
      const max = lean[0].v;
      lines.push('  ' + C.bold + C.Wht + '他們會記得你是哪一種人' + C.reset);
      lines.push('');
      for (const trait of lean) {
        lines.push('   ' + C.Cyn + pad(trait.n, 14) + C.reset + bar(trait.v, max, 16, C.Cyn) +
                   C.gray + '  ' + trait.v + ' 次' + C.reset);
      }
      lines.push('');
      lines.push(...bodyRows(['這不是你說的，是你每一次按下去的那個鍵加起來的。'], C.gray));
    }
    lines.push('');
    lines.push('  ' + C.bold + C.Wht + '具體是哪幾次' + C.reset);
    lines.push('');
    if (!rows.length) lines.push('   ' + C.gray + '（還沒有）' + C.reset);
    const tw = Math.max(16, Math.floor((screenW - 26) * 0.52));
    const lw = Math.max(12, screenW - 26 - tw);
    for (const e of rows.slice(page * PAGE, page * PAGE + PAGE)) {
      lines.push('   ' + C.gray + pad(e.y + ' Q' + e.q, 9) + C.reset + pad(fit(e.t, tw - 1), tw) +
                 C.Grn + fit(e.l, lw) + C.reset);
      if (e.m.length) {
        lines.push('              ' + C.gray + e.m.map((k) => TRAIT_N[k]).join(' · ') + C.reset);
      }
    }
    lines.push('');
    lines.push('  ' + C.gray + '第 ' + (page + 1) + ' / ' + pages + ' 頁　共 ' + rows.length +
               ' 個選擇　（新的在前）' + C.reset);
    return lines;
  };

  for (;;) {
    /* 兩個翻頁項固定佔第 1、2 項，用不到的那一個灰掉（理由空字串）：數字鍵 1 永遠是前面一點、2 永遠是更早以前 */
    const items = [
      { label: '前面一點', value: 'prev', disabled: page === 0, reason: '' },
      { label: '更早以前', value: 'next', disabled: page >= pages - 1, reason: '' },
      { label: '返回', value: 'back' },
    ];
    /* 游標停在「更早以前」，最後一頁停在返回（不然每翻一頁都要先按方向鍵再 Enter） */
    const picked = await select({ header: () => statusStrip(state).concat(render()), items, allowQuit: false,
      start: page < pages - 1 ? 'next' : 'back' });
    if (picked === 'prev') page--;
    else if (picked === 'next') page++;
    else return;
  }
}
