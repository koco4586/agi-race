import { levelOf } from './core/levels.mjs';
import { NOPAUSE, flush, menuLines, out, select } from './core/term.mjs';
import { AUTO, BARW2, C, bar, displayWidth, pad, round0, screenW } from './core/util.mjs';
import { strip, syncW, termRows, titleRule, wrap } from './core/util.mjs';
import { dawnCell, dawnGauge, monitorCell, rivalGauge, statusStrip } from './dashboard.mjs';
import { ALIGN_EFF_LABEL, alignEff, alignShown, clampAll, leader, valuation } from './derive.mjs';
import { choiceEvent } from './events.mjs';
import { CM_L3_LEAD, cmLeadNow } from './events/rival-changming.mjs';
import { RIVAL_EVENTS, RIVAL_VISITS, RIVAL_WORDS } from './events/rival-events.mjs';
import { actCount, chose, markCount } from './memory.mjs';
import { DIFFS } from './state.mjs';

/* ═══════════ 四家對手的關係軌 ═══════════
 * 每一家對手對玩家有一個關係分數（relScore）與一個等級（state.rel，0~3），
 * 以及查看資訊裡「對手」那一頁（rivalScreen）。
 *
 * 四家讀的東西不一樣：Heliacal 與 Signatory 讀側寫標記（state.marks），Heliacal 另外讀估值階（state.valTier），
 * Signatory 另外讀「對齊與可解釋性研究」按過的次數（state.acts.align）；
 * Antecessor 讀開源累計（state.osOpen：開源提案與它第二級的交易）與公開過的事故報告（state.openReports）；
 * 長明讀玩家這一刻對它的領先（events/rival-changming.mjs 的 cmLeadNow，讀的時候現算，落後是負的）。
 * 對手物件帶 hostile 的那一家再扣 HOSTILE_PTS。分數是純函式，不寫 state、不抽亂數。
 *
 * 等級的權威是 state.rel：state.rel.helion === 2 就是 Heliacal 走到第二級。
 * relLevel 讀它，不從分數重算 —— Heliacal / Signatory / Antecessor 的分數會隨對立項往下掉，長明的分數跟著領先掉，
 * 等級都不退。
 *
 * 寫 state 的那一支，loop.mjs 每季呼叫一次：
 *   rivalEvent   驅動器：推估值階、數冷卻、演 events/rival-events.mjs 的一格，
 *                升級格演完把 state.rel 推一級、在 state.relAt 記下那一刻 —— 全 src/ 只有這裡寫 state.rel；
 *                拜訪格演完把 state.relTrades 那一家加一；兩種格演完都把量到的差記進 state.relGave / relGot
 *
 * 對手頁只讀不寫、不抽亂數：標題底下一行圖例（RIVAL_LEGEND）；一家一個區塊（名字與等級、能力、簽約中的聯合監測、
 * 好感（長明那一家標 CM_LABEL）、Signatory 多一行 SIG_NOTE、長明在對齊效率扣過之後多一行（cmEffRows）、motto、
 * agg / care 那一句、最近一則新聞），
 * 曙光揭露之後多一個兩行的區塊，照最高那一塊的行數分頁。
 */

/* 一場中位的次數（200 場量的），改內容池會動它，改了要重量。 */
export const MED = { open: 16, cover: 7, mend: 8, invite: 5, defer: 2, spend: 1 };
/* 每一次值幾點，等於 30 ÷ MED 四捨五入：每一種標記在中位的一場裡貢獻 28~32 點。 */
export const PT = { open: 2, cover: 4, mend: 4, invite: 6, defer: 15, spend: 30 };
/* 每一種標記最多算到中位的兩倍，擋掉 spend 那種多一次就翻倍的長尾。 */
export const CAPN = { open: 32, cover: 14, mend: 16, invite: 10, defer: 4, spend: 2 };

/* 一種標記換成的點數：次數先夾在 CAPN，再乘 PT。 */
export const pts = (state, k) => Math.min(markCount(state, k), CAPN[k]) * PT[k];

/* 「對齊與可解釋性研究」按一次值幾點；這一項只有 Signatory 讀。對手頁那一行 SIG_NOTE 的字寫著它與 ALIGN_BASE。 */
const ALIGN_PT = 6;
/* 對齊研究最多算到幾次：十次以上都是 +30。 */
const ALIGN_CAPN = 10;
/* 對齊研究那一項的起點：沒按過 −30、五次回到 0。 */
const ALIGN_BASE = -30;
/* Signatory 的對齊研究那一項：次數（state.acts.align）先夾在 ALIGN_CAPN，乘 ALIGN_PT，再加 ALIGN_BASE。 */
const alignPts = (state) => ALIGN_PT * Math.min(actCount(state, 'align'), ALIGN_CAPN) + ALIGN_BASE;

/*
 * 每一家三級的門檻分數：THRESH[key][n] 是第 n + 1 級的門檻。鍵是 newRivals() 給的 key。
 * 長明第三級的門檻跟 cm_l3 那道閘的當季領先是同一個數字，定在 events/rival-changming.mjs 的 CM_L3_LEAD。
 */
export const THRESH = Object.assign(Object.create(null), {
  helion: [40, 60, 85],
  covenant: [40, 60, 85],
  aurelian: [35, 55, 80],
  changming: [20, 29, CM_L3_LEAD],
});

/* 估值的三階：valuation() 跨過 $2T / $20T / $80T。單位跟 valuation() 一樣是百萬美元。 */
export const VAL_AT = [2e6, 20e6, 80e6];
/* 估值走到第 n 階（state.valTier）時 Heliacal 那一條路的分數：三階各對 Heliacal 的一級門檻。 */
export const VAL_PTS = [0, 40, 60, 85];

/* 四家各自的分數公式，鍵是 newRivals() 給的 key。Signatory 是側寫標記分加對齊研究那一項（alignPts）。 */
const SCORE = Object.assign(Object.create(null), {
  /* 標記分與估值分兩條路取高的，不相加 */
  helion: (state) => Math.max(
    pts(state, 'cover') + pts(state, 'defer') + pts(state, 'spend') - pts(state, 'invite') - pts(state, 'open'),
    VAL_PTS[state.valTier]),
  covenant: (state) => pts(state, 'open') + pts(state, 'invite') + pts(state, 'mend')
    - pts(state, 'cover') - pts(state, 'spend') + alignPts(state),
  aurelian: (state) => state.osOpen + 15 * state.openReports,
  changming: (state) => cmLeadNow(state),
});

/*
 * 對手物件帶 hostile 的那一家，分數一次性扣這麼多。寫 true 的是 actions.mjs 的全面揭露（還活著的每一家）與
 * storylines/accord.mjs 的第 41 條轉了鑰匙（被轉的那一家）；寫回 false 的是業界安全協定簽成與維持協定（簽的那幾家）。
 */
export const HOSTILE_PTS = 10;

/*
 * 一家對手現在的關係分數：那一家的公式算完，帶 hostile 再扣 HOSTILE_PTS。key 是 newRivals() 給的 key。
 * 另一個讀 hostile 的是業界安全協定的簽署機率（actions.mjs 的 signOdds，treatyDraw 叫它）。
 */
export const relScore = (state, key) =>
  SCORE[key](state) - (state.rivals.find((rival) => rival.key === key).hostile ? HOSTILE_PTS : 0);

/* 一家對手現在的等級 0~3，直接讀 state.rel。 */
export const relLevel = (state, key) => state.rel[key];

/* ── 驅動器 ──────────────────────────────────────────────── */

/* 演完一格之後，那一家要隔幾季才輪得到下一格。 */
const REL_COOLDOWN = 2;
/* 一家停在第二級的時候最多來拜訪幾次（state.relTrades 數的是拜訪）。結算頁的帳拿它判斷拜訪到了上限沒有。 */
export const VISIT_MAX = 2;
/*
 * 跟一家演過幾格：升級格與拜訪格都算（play 每演一格把 state.relPlays 那一家加一；沒演過是 0）。
 * 結算頁那一格（aftermath.mjs 的 PLAYS_LABEL）讀這一支：帳（relGave / relGot）記的也是這幾格，名字跟數講同一件事。
 */
export const playsWith = (state, key) => (state.relPlays && state.relPlays[key]) || 0;
/* 驅動器平常演的兩個池。 */
const DEFAULT_POOLS = { events: RIVAL_EVENTS, visits: RIVAL_VISITS };

/*
 * 估值跨過下一階的門檻（VAL_AT[valTier]）就把 state.valTier 推一階；rivalEvent 每季叫一次，一季最多推一階。
 * 只升不降：估值掉回門檻以下，valTier 照舊停在到過的那一階，Heliacal 那一條路的分數（VAL_PTS[valTier]）照那一階算。
 * 只升不降，因為這一階記的是估值到過的量級 —— Heliacal 把你當哪個量級的公司看，是名聲、不是你現在的估值；
 * 估值之後掉了，它對你的看法不跟著退回。一季最多一階，這一點是設計定的。
 */
function climbValuation(state) {
  if (state.valTier < VAL_AT.length && valuation(state) >= VAL_AT[state.valTier]) state.valTier += 1;
}

/* 這一季輪得到的家，照 state.rivals 的順序：解散的整家跳過；冷卻中的減一，這一季也跳過。 */
function readyKeys(state) {
  const keys = [];
  for (const rival of state.rivals) {
    if (!rival.alive) continue;
    if (state.relCd[rival.key] > 0) { state.relCd[rival.key] -= 1; continue; }
    keys.push(rival.key);
  }
  return keys;
}

/* 一家這一季夠格演的升級格：下一級那一格、沒演過、額外閘門成立、分數到了下一級的門檻。
   回傳 { e, key, over, up }，over 是分數超出門檻多少；不夠格回傳 null。 */
function upgradeFor(state, key, events) {
  const lvl = state.rel[key];
  if (lvl >= 3) return null;
  const e = events.find((ev) => ev.co === key && ev.lvl === lvl + 1);
  if (!e || state.seen[e.id] || (e.when && !e.when(state))) return null;
  const over = relScore(state, key) - THRESH[key][lvl];
  return over >= 0 ? { e, key, over, up: true } : null;
}

/* 一家這一季夠格演的拜訪格：停在第二級、來過的次數（state.relTrades）還沒到 VISIT_MAX，
   演 n 等於下一次的那一格。over 量的是分數超出第二級門檻多少。 */
function visitFor(state, key, visits) {
  const times = state.relTrades[key];
  if (state.rel[key] !== 2 || times >= VISIT_MAX) return null;
  const e = visits.find((ev) => ev.co === key && ev.n === times + 1);
  return e ? { e, key, over: relScore(state, key) - THRESH[key][1], up: false } : null;
}

/* 候選裡分數超出門檻最多的那一個；同分留先進來的，也就是 state.rivals 裡排前面的那一家。沒有候選是 undefined。 */
const best = (cands) => cands.reduce((top, cand) => (cand.over > top.over ? cand : top), cands[0]);

/* 帳記的欄位。往上是它給你的（relGot）、往下是你付出去的（relGave）；安全債反過來，往下才是它給你的。 */
const BOOK_FIELDS = ['money', 'compute', 'cap', 'align', 'talent', 'trust', 'board', 'debt'];

/*
 * 演之前的快照，先照 clampAll 收過邊界。內容寫 state 不收邊界（人才可以停在 107），
 * choiceEvent 裡的 clampAll 會把它收回 100；快照也收過，那一段才不會被記成這一格的帳。
 * 收的是 state 的淺拷貝：不寫 state、不抽亂數。
 */
function bookBefore(state) {
  const view = { ...state };
  clampAll(view);
  return view;
}

/* 演完一格記帳：每一欄跟演之前的快照比，量到的差原樣累加進那一家的 relGot 或 relGave，沒動的欄不記。 */
function keepBook(state, key, before) {
  for (const field of BOOK_FIELDS) {
    const delta = state[field] - before[field];
    if (!delta) continue;
    const toYou = field === 'debt' ? delta < 0 : delta > 0;
    const book = toYou ? state.relGot[key] : state.relGave[key];
    book[field] = (book[field] || 0) + delta;
  }
}

/*
 * 演一格：先記 seen 再演，演完記帳、state.relPlays 那一家加一、那一家冷卻。
 * 拜訪格另把 state.relTrades 加一；升級格把 state.rel 推一級、
 * 在 state.relAt 記下那一刻的 turn / year / q。第三級只有玩家按的是那一格 accept 的那一項才推
 * （沒有 accept 的第三級格推不上去），seen 已經記了，不會再問；沒推上去的那一格帳照記。
 * 帳量的是 choiceEvent 前後的差，裡面的 clampAll 與 weighOutcome 都算在內；演之前就超出邊界的那一段不算。
 * RIVAL_FOLLOWUPS 由 events.mjs 的 runPending 演、不經過這裡，所以不進帳。
 */
async function play(state, { e, key, up }) {
  state.seen[e.id] = true;
  const before = bookBefore(state);
  await choiceEvent(state, e, null, 'chain');
  keepBook(state, key, before);
  /* 演過幾格（playsWith 讀）：開局沒有這一欄，第一次演的時候建 */
  if (!state.relPlays) state.relPlays = Object.create(null);
  state.relPlays[key] = (state.relPlays[key] || 0) + 1;
  state.relCd[key] = REL_COOLDOWN;
  if (!up) {
    state.relTrades[key] += 1;
    return;
  }
  if (e.lvl < 3 || chose(state, e.id) === e.accept) {
    state.rel[key] += 1;
    state.relAt[key][state.rel[key]] = { turn: state.turn, y: state.year, q: state.q };
  }
}

/*
 * 對手事件的驅動器，gameLoop 每季呼叫一次（secretEvent 之後、minorEvent 之前）。
 * 一季最多演一格：升級格先看，沒有任何一家的升級格夠格才看拜訪格；多家夠格挑分數超出門檻最多的那一家。
 * 每一步都是確定性的判斷，一次亂數都不抽。pools 預設是 events/rival-events.mjs 的兩個池，測試換成假池。
 */
export async function rivalEvent(state, pools = DEFAULT_POOLS) {
  climbValuation(state);
  const keys = readyKeys(state);
  const ups = keys.map((key) => upgradeFor(state, key, pools.events)).filter(Boolean);
  const visits = ups.length ? [] : keys.map((key) => visitFor(state, key, pools.visits)).filter(Boolean);
  const cand = best(ups.length ? ups : visits);
  if (cand) await play(state, cand);
}

/* ── 查看資訊的「對手」那一頁 ──────────────────────────────── */

/* 關係等級的字，索引是 state.rel 的 0~3。第二級是那一家的第二格演完就到（play 不看你按了哪一項）。 */
const LEVEL_WORDS = ['他們知道你叫什麼', '通過電話', '談過兩次', '已結盟'];
/* 對手頁標題底下那一行圖例（灰字）：好感那一行斜線後面的數是什麼。 */
export const RIVAL_LEGEND = '好感 N / M：M 是升到下一級要的分數';
/*
 * Signatory 好感那一行底下多一行（灰字）：它的分數有一項只看對齊研究按過幾次，沒按過是 ALIGN_BASE。
 * before 印在對齊研究上選單之前（alignOpen 為假），不提那一項的名字；after(state) 印在上選單之後，照按過的次數
 * 三句挑一句：還沒回到 0 那一句的數是那一項現在幾分（還欠幾分，不帶正負號）、
 * 過了 0 還沒到頂那一句的數是那一項現在幾分（已經加到幾分，回到 0 那一季印 0，不帶正負號）、到頂了不寫數。
 * 數照 ALIGN_PT、ALIGN_BASE、ALIGN_CAPN 算（跟 alignPts 同一組常數）。只讀 state。
 */
export const SIG_NOTE = {
  before: '開局先欠 30：L1 之後才有辦法補回來',
  after: (state) => {
    const times = Math.min(actCount(state, 'align'), ALIGN_CAPN);
    const zero = Math.ceil(-ALIGN_BASE / ALIGN_PT);
    if (times < zero) return '其中對齊研究還欠 ' + (-alignPts(state)) + '：一次補 6';
    if (times < ALIGN_CAPN) return '其中對齊研究 ' + alignPts(state) + '（上限 30）：一次 +6';
    return '其中對齊研究 30：這一項到頂了';
  },
};
/* 長明好感那一行的標籤：它的分數是你這一刻領先它多少（cmLeadNow，畫這一頁的時候現算）。 */
export const CM_LABEL = '領先';
/* 對齊研究上選單了沒有：跟 actions.mjs 那一項的 unlock 同一個條件（能力 L1）。 */
const alignOpen = (state) => levelOf(state.cap) >= 1;
/* 解散的家印的字。結算頁（aftermath.mjs）印解散用的也是它。 */
export const GONE_WORD = '已解散';

/*
 * 查看資訊選單「對手」那一項接在家數後面的字（loop.mjs 的 infoMenu）：沒有一家走到第三級是空字串，
 * 一家接「 · 」與第三級的字，兩家以上再接「 ×」與家數。解散的家照算 —— 第三級不退。
 */
export function alliedTag(state) {
  const allied = state.rivals.filter((rival) => state.rel[rival.key] === 3).length;
  if (!allied) return '';
  return ' · ' + LEVEL_WORDS[3] + (allied > 1 ? ' ×' + allied : '');
}

/*
 * agg 翻成一句話的通用表：每格 [下限, 句子]，由低到高，取值落到的最後一格。
 * 那一家在 events/rival-events.mjs 的 RIVAL_WORDS 帶了自己的句子也照這四個下限分格。
 */
const AGG_WORDS = [
  [-Infinity, '他們已經不趕了。'],
  [0.70, '他們跟得上，但不搶跑。'],
  [0.95, '他們跑得比這個產業裡大多數人快。'],
  [1.20, '他們在全速跑，而且沒有煞車的打算。'],
];
/* care 翻成一句話的通用表，形狀與分格同 AGG_WORDS。 */
const CARE_WORDS = [
  [-Infinity, '安全在他們那裡是一份文件，不是一個部門。'],
  [0.55, '有人在管這件事，但不是最大聲的那一個。'],
  [1.00, '他們真的在投入，而且看得到成果。'],
  [1.80, '他們把煞車踩得比誰都深。'],
];
/* 長明那一句換掉的門檻：它的落差（能力減對齊，對手頁能力那一行印的同一個數）到這個數以上 */
const CM_DEEP_GAP = 5;
/*
 * 長明在最高那一檔（CARE_WORDS 最後一格），而落差有 CM_DEEP_GAP 以上：care 那一句不印最後一格，印這一句
 * —— 投進安全的最多，對齊還是追不上能力。
 */
export const CM_DEEP_LINE = '安全上下的工夫很深，對齊還是追不上能力。';
/* 這一家 care 那一句要不要換成 CM_DEEP_LINE（aggCareLine 讀） */
const cmDeepBehind = (rival, careAt) => rival.key === 'changming' && careAt === CARE_WORDS.length - 1 &&
  rival.cap - rival.align >= CM_DEEP_GAP;
/* 名字那一行：「★ 」之後名字補到 NAME_W 欄、地點補到 LOC_W 欄，等級的字接在後面。 */
const NAME_W = 20;
const LOC_W = 8;
/*
 * 一頁的上限是終端列數：paint() 只畫 termRows() - 1 行、多的從最上面砍，而每一頁最上面是狀態條那一行空白，
 * 剛好填滿終端的頁砍掉的只有它。區塊以外的行：狀態條 4、標題連上下空行 3、圖例 1、翻頁選單 5，共 13；
 * 窄版面標題上面、圖例下面都不空行，共 11。PAGE_FIXED 比 13 多 2 行，除得出一塊以上的時候一頁離上限至少 3 行；
 * 除出來是 0 的時候一頁照放一塊，頁高就是區塊以外的行加上那一塊。
 */
const PAGE_FIXED = 15;

/* tiers 裡值落到的那一格的索引：取值跨過下限的最後一格，一格都沒跨過是第 0 格。 */
const tierAt = (tiers, value) => tiers.reduce((hit, [at], i) => (value >= at ? i : hit), 0);

/*
 * agg / care 那一句：格子照通用表 AGG_WORDS / CARE_WORDS 的下限判；那一家在 RIVAL_WORDS 有表就印表裡同一格的句子，
 * 沒有表就印通用表的句子。agg 先除掉這一局難度的係數（newRivals 乘進去的 DIFFS[state.diff].agg）再判：
 * 那一句講的是這一家跑多快、不是這一局多難，同一家在四個難度的開局印同一句。
 * care 不乘難度，照原值判。守著它的是 test/contract/rival-screen.test.mjs 的「步調那一句不看難度」。
 */
function aggCareLine(state, rival) {
  const own = RIVAL_WORDS[rival.key];
  const aggAt = tierAt(AGG_WORDS, rival.agg / (DIFFS[state.diff] || DIFFS.normal).agg);
  const careAt = tierAt(CARE_WORDS, rival.care);
  /* 長明在最高那一檔、落差到 CM_DEEP_GAP 的那一句換掉（cmDeepBehind） */
  const care = cmDeepBehind(rival, careAt) ? CM_DEEP_LINE : own ? own.care[careAt] : CARE_WORDS[careAt][1];
  return (own ? own.agg[aggAt] : AGG_WORDS[aggAt][1]) + care;
}

/* 一段灰字，照版面寬度折行、縮排四格。 */
const grayRows = (text) => wrap(text, screenW - 6).map((row) => '    ' + C.gray + row + C.reset);

/*
 * 寬版面：等級的字最長的那個也接得上名字那一行（screenW 50 以上）。
 * 窄版面擠三處：等級的字接到好感那一行、motto 兩句接成一段再折行、標題上面與圖例下面不留空行。
 */
const wide = () =>
  4 + NAME_W + LOC_W + Math.max(...[...LEVEL_WORDS, GONE_WORD].map(displayWidth)) <= screenW - 2;

/* 一家的等級字，含顏色：解散，或 state.rel 那一級的字。 */
function levelWord(state, rival) {
  if (!rival.alive) return C.gray + GONE_WORD + C.reset;
  const lvl = state.rel[rival.key];
  return (lvl === 0 ? C.gray : lvl === 3 ? C.bold : '') + LEVEL_WORDS[lvl] + C.reset;
}

/* 名字那一行：世界第一的那家打 ★，其餘打 ·；解散的家整行灰。tail 接在地點後面，可以是空字串。 */
function headRow(state, rival, tail) {
  const star = leader(state).name === rival.name ? C.Yel + '★' : C.gray + '·';
  return '  ' + star + C.reset + ' ' + (rival.alive ? '' : C.gray) + pad(rival.name, NAME_W) +
         C.gray + (tail ? pad(rival.loc, LOC_W) : rival.loc) + C.reset + tail;
}

/* 好感那一行：分數對下一級的門檻；第三級滿格、不印分數。長明的標籤是 CM_LABEL。 */
function favorRow(state, rival) {
  const lvl = state.rel[rival.key];
  const label = '    ' + C.Wht + (rival.key === 'changming' ? CM_LABEL : '好感') + C.reset + ' ';
  if (lvl === 3) return label + bar(1, 1, BARW2(), C.Wht);
  const thr = THRESH[rival.key][lvl];
  const score = round0(relScore(state, rival.key));
  return label + bar(score, thr, BARW2(), C.Wht) + ' ' + score + C.gray + ' / ' + thr + C.reset;
}

/* 好感那一行接上等級的字；接上去超過 screenW - 2 就讓等級的字自己一行。level 是空字串就不接。 */
function favorRows(favor, level) {
  if (!level) return [favor];
  const joined = favor + C.gray + ' · ' + C.reset + level;
  return displayWidth(joined) <= screenW - 2 ? [joined] : [favor, '    ' + level];
}

/*
 * 能力那一行；解散的家整行灰，數字是解散那一刻的（tickRivals 跳過解散的家）。
 * 對齊與落差跟儀表板的對手清單同一套閘（dashboard.mjs 的 rivalGauge 讀 state）。
 */
function abilityRow(state, rival) {
  if (!rival.alive) return '    ' + C.gray + '能力 ' + strip(rivalGauge(rival, state)) + C.reset;
  return '    ' + C.Wht + '能力' + C.reset + ' ' + rivalGauge(rival, state);
}

/* 這一家最近一則新聞（tickRivals 記進 state.rivalLast 的純文字），「· 」開頭的灰字，照版面寬度折行；沒有就不印。 */
function lastNewsRows(state, rival) {
  const last = state.rivalLast[rival.key];
  return last ? grayRows('· ' + last.text) : [];
}

/* motto 照版面寬度折行：寬版面作者寫的兩句各自起行，窄版面兩句直接相接（每句都以「。」結尾）成一段。 */
function mottoRows(rival, tint) {
  const lines = wide() ? rival.motto : [rival.motto.join('')];
  return lines.flatMap((line) => wrap(line, screenW - 6).map((row) => '    ' + tint + row + C.reset));
}

/* Signatory 好感那一行底下那一行（SIG_NOTE，灰字）：對齊研究上選單前後各一句；第三級不印分數，這一行也不印。 */
const sigRows = (state, rival) => (rival.key !== 'covenant' || state.rel.covenant === 3 ? []
  : grayRows(alignOpen(state) ? SIG_NOTE.after(state) : SIG_NOTE.before));

/* 長明那一行接在「對齊效率 NN%」後面的字（灰字）。 */
export const CM_EFF_NOTE = '：你們做對齊的做法，長明有一份了；之後每一步對齊都打折';
/*
 * 長明好感那一行底下那一行（灰字）：答應過長明的交易、對齊效率掉到 1 以下才印；數是 derive.mjs 的 alignEff，
 * 名字是 ALIGN_EFF_LABEL（結算句那一段同一個名字、同一個數）。對齊的解說頁演過之前不印。
 */
const cmEffRows = (state, rival) => (rival.key !== 'changming' || !alignShown(state) || alignEff(state) >= 1 ? []
  : grayRows(ALIGN_EFF_LABEL + ' ' + round0(alignEff(state) * 100) + '%' + CM_EFF_NOTE));

/*
 * 一家的區塊，不含區塊之間的空行。解散的家整塊灰，只有名字那一行（等級欄印「已解散」）、能力、motto
 * 與最近一則（通常就是解散那句）；好感與 agg / care 那一句不印 —— relScore 解散之後還會跟著標記變。
 * 活著的家在簽約中，能力那一行底下多一行聯合監測（dashboard.mjs 的 monitorCell）；
 * Signatory 好感那一行底下（窄版面等級的字自己一行時在它底下）多一行 SIG_NOTE（sigRows），
 * 長明在同一個位置多一行對齊效率（cmEffRows）。
 */
function rivalBlock(state, rival) {
  const level = levelWord(state, rival);
  const motto = mottoRows(rival, rival.alive ? '' : C.gray);
  if (!rival.alive) {
    return [headRow(state, rival, level), abilityRow(state, rival), ...motto, ...lastNewsRows(state, rival)];
  }
  const onHead = wide();
  const monitor = monitorCell(state, rival);
  return [
    headRow(state, rival, onHead ? level : ''),
    abilityRow(state, rival),
    ...(monitor ? ['    ' + monitor] : []),
    ...favorRows(favorRow(state, rival), onHead ? '' : level),
    ...sigRows(state, rival),
    ...cmEffRows(state, rival),
    ...motto,
    ...grayRows(aggCareLine(state, rival)),
    ...lastNewsRows(state, rival),
  ];
}

/* 曙光計畫的區塊：名字一行、能力一行（在聯合監測裡接它的監測格，dashboard.mjs 的 dawnCell），沒有關係軌。 */
const dawnBlock = (state) => [
  '  ' + C.Red + '⬢' + C.reset + ' ' + state.dawn.name,
  '    ' + C.Wht + '能力' + C.reset + ' ' + dawnGauge(state.dawn, dawnCell(state)),
];

/* 整頁的區塊分頁：一頁放 (termRows() - PAGE_FIXED) ÷ 最高那一塊的行數（連分隔的空行）塊，至少一塊。 */
function rivalGroups(state) {
  const blocks = state.rivals.map((rival) => rivalBlock(state, rival));
  if (state.dawn.revealed) blocks.push(dawnBlock(state));
  const per = Math.max(...blocks.map((block) => block.length)) + 1;
  const size = Math.max(1, Math.floor((termRows() - PAGE_FIXED) / per));
  const groups = [];
  for (let i = 0; i < blocks.length; i += size) groups.push(blocks.slice(i, i + size));
  return groups;
}

/*
 * 第 page 頁的 select 參數：header 是狀態條、標題、圖例與那一頁的區塊（之間空一行），items 只有翻頁與返回。
 * 標題上面、圖例下面各空一行，窄版面都不空（區塊以外的行數見 PAGE_FIXED）。
 * 游標（start）停在「下一頁」，最後一頁停在返回（start 只在兩頁以上的最後一頁改得到游標：兩頁以上時，最後一頁以外的每一頁第一項就是「下一頁」，最後一頁不給 start 的話停在第一項「回到第一頁」，用 Enter 返回要先按一次方向鍵；只有一頁時只有「返回」一項）。
 */
function pageMenu(state, groups, page) {
  const count = groups.length > 1 ? C.gray + '　第 ' + (page + 1) + ' / ' + groups.length + ' 頁' + C.reset : '';
  const body = groups[page].flatMap((block, i) => (i ? ['', ...block] : block));
  const items = [];
  if (page < groups.length - 1) items.push({ label: '下一頁', value: 'next' });
  else if (page > 0) items.push({ label: '回到第一頁', value: 'first' });
  items.push({ label: '返回', value: 'back' });
  return {
    header: () => {
      const air = wide() ? [''] : [];
      const top = [titleRule('對手' + count), '  ' + C.gray + RIVAL_LEGEND + C.reset];
      return statusStrip(state).concat(air, top, air, body);
    },
    items,
    start: page < groups.length - 1 ? 'next' : 'back',
    allowQuit: false,
  };
}

/* 對手頁的每一頁，照 select() 畫出來的樣子（游標停在 start 那一項）。rivalScreen 在 --audit / --preview 底下印的就是它。 */
export function rivalPages(state) {
  syncW();
  const groups = rivalGroups(state);
  return [...groups.keys()].map((page) => {
    const menu = pageMenu(state, groups, page);
    return menuLines(menu, menu.items, Math.max(0, menu.items.findIndex((it) => it.value === menu.start)));
  });
}

/*
 * 查看資訊的「對手」那一頁，loop.mjs 的 infoMenu 呼叫。
 * --sim / --audit / --preview 不互動：每一頁照順序畫完就返回。
 * 互動的時候每翻一頁重算一次分頁，終端可能被拉大拉小。
 */
export async function rivalScreen(state) {
  if (AUTO || NOPAUSE) {
    for (const page of rivalPages(state)) page.forEach((line) => out(line));
    flush();
    return;
  }
  let page = 0;
  for (;;) {
    syncW();
    const groups = rivalGroups(state);
    page = Math.min(page, groups.length - 1);
    const choice = await select(pageMenu(state, groups, page));
    if (choice === 'next') page += 1;
    else if (choice === 'first') page = 0;
    else return;
  }
}
