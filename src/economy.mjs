import { ACTIONS } from './actions.mjs';
import { CARE_MAX } from './core/agg.mjs';
import { aliveRivals, levelOf } from './core/levels.mjs';
import { C, chance, clamp, pick, randFloat, randInt, round0, round1 } from './core/util.mjs';
import {
  acct, clampAll, DEAN_LORE, debtDropText, debtQuietTail, eraInflation, gainDecay, GROWTH_PACE, leader,
  licenseRevenue, pickFresh, readiness, regDrag, staffIncome, sum, taipeiPhaseOf, tempoAt, trainCost
} from './derive.mjs';
import { periodic } from './derive.mjs';
import { BOUNDS } from './derive.mjs';
import { say } from './derive.mjs';
import { measuredLedger } from './events.mjs';
import { RIVAL_GONE3, RIVAL_NEWS, RIVAL_OS_REPLY } from './events/rival-events.mjs';
import { fireIncident, respondToIncident } from './incidents.mjs';
import { did } from './memory.mjs';
import { candidates, honorOf } from './roster.mjs';
import { eventScreen } from './screens.mjs';
import { HALT_AUTO_NEWS, haltAlert, haltAuto } from './storylines/accord.mjs';
import { patronQuarter } from './storylines/patron.mjs';
import { TAKEOFF, takeoffTick, tkHeat } from './storylines/takeoff.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 季度結算 ═══════════
 * 玩家選完行動之後，世界自己走的那一段：營收與開銷、四家對手的推進與互相追趕
 * （tickRivals / rivalEcho）、以及玩家自己這一季踩到的事故（rollPlayerIncident）。
 *
 * tickEconomy 本身只剩呼叫順序。順序就是**亂數的消耗順序** ——
 * 這九支裡有四支會抽亂數（自動研究、機櫃、虹吸、磐石），調換任何兩支
 * 都會讓整場的種子位移，平衡的十個數字當場全變。要改先讀 MAINTENANCE 的『數值規則』。
 *
 * 每一支底下的註解寫著那條曲線的現實錨點與量過的數字。
 * 改任何一個係數之前先讀它們，然後用 --sim 300 量前後。
 */

/*
 * 同一句新聞一場印七次就變成背景雜訊。四句輪著走，索引用 state.turn ——
 * **不是 pick()**：這一層每季都會被呼叫一次，碰亂數流整場的種子就位移
 * （側寫抽層用的也是同一招，見 memory.mjs）。照季數輪、刻意重印的週期句：標 periodic（derive.mjs 的 PERIODIC）。
 */
const AUTO_RESEARCH = periodic([
  '你的研究代理人在無人值班的週末推進了一項實驗。能力 +',
  '週一早上的佇列裡多了十四份跑完的實驗，排程表上沒有它們。能力 +',
  '代理人自己改了一個超參數，變更說明欄寫的是「試試看」。能力 +',
  '這一季有三分之一的實驗，提案人那一欄是空的。能力 +',
]);

/* 機櫃通電那一句同理：一場量到 6.4 次。照季數輪的週期句，標 periodic。 */
const STARGATE_BUILD = periodic([
  '星際之門又一批機櫃通電，算力 +',
  '第三期的變電站提前併網，機櫃當天就開始吃電。算力 +',
  '工地的夜班從兩班改成三班，這一批機櫃早了九天。算力 +',
  '冷卻水塔比圖面多了兩座 —— 原本那一版的餘裕不夠。算力 +',
]);
/**
 * 陸續交貨那一句按開局換的那一組，鍵是 state.origin（沒有原型）；查不到的開局讀 STARGATE_BUILD。
 * 台北那一組是自己的兩期排好的機櫃，兩期共用（不寫期數）。抽法跟 STARGATE_BUILD 一樣：chance 一次、索引照季數；
 * 同一個週期句，整張表標 periodic。
 */
export const BUILD_NEWS = periodic(Object.assign(Object.create(null), {
  taipei: ['又一批沒有標籤的機櫃在凌晨送到。算力 +', '出貨單還是手寫的，簽收欄要簽兩個名字。算力 +',
    '貨車在樓下等了一個小時，等貨梯空出來。算力 +', '箱子上有人用奇異筆寫了兩個字：小心。算力 +'],
}));
/** 台北第二期之後錢是負的那一句（這一局不會因為錢結束）。出現的時機與紅色跟原句一樣 */
export const TAIPEI_BROKE_WARN = '⚠ 現金流是負的。賒的是晶片，不是薪水。';
/* 台北第二期之後，維運的算力那一項乘這個數（降三成） */
const TAIPEI_P2_UPKEEP = 0.7;

/*
 * 被動營收減維運。
 *
 * 維運跟著前沿水位走，但走得比訓練成本慢 —— Epoch AI 估一座 1GW 的 AI
 * 資料中心是前期資本 $38B、年 TCO $8.5B，其中六成是 GPU 本身。
 * 算力那一項的係數 0.42 扛的是機房不是薪水（薪水走 derive.mjs 的 wageInflation）：
 * 會把前沿實驗室拖垮的是**持有算力** —— 電、冷卻、折舊、還有那些三年就不划算的卡
 * （見 gpu_life 那一頁）。
 *
 * 指數是斜坡：cap 40 以下完全不動，到 cap 95 走到 0.80。
 * 量出來只有前沿變深（--sim 300：L8 緊繃 24%、L9 43%），L1 22%、L4 5%、L6 2%。
 * 後段斜率 0.18：沒有選項的扣款跟送的錢走同一把尺之後，後期少了那幾則一次幾倍訓練的重擊，
 * 那一份緊繃一半交給每季看得到的維運（另一半是那幾則的基準寫重一倍）。
 * 兩端的定值都走不通，所以才是斜坡。定值 0.62 讓被動營收變成維運的 2.7~3.4 倍
 * 而且比例往上走 —— 你越大越好賺，站著不動就會變有錢，跟現實相反
 * （OpenAI 2025 年營收 $13.1B、營業虧損 $20.9B，營收除以總成本約 0.38；外流的審計財報，2026-06 報導）。
 * 定值 0.76 修得好前沿，但會連早期一起收緊到破產 10%，
 * 而早期的資金壓力不該被這件事波及。
 *
 * 被動營收只夠打平維運 —— 到了前沿連打平都不夠。想推進的錢，得自己去賺。
 * 那個常數項要跟著地位進來，不能無條件給：無條件給的話開局（stage 0、
 * 儀表板上的年化營收是 $0M）玩家什麼都不做也每季淨賺 +$19M，
 * L0 的營收/維運 2.66x 會變成整條曲線最寬裕的一點。前沿是無底洞、
 * 車庫反而是印鈔機，那是反的 —— 沒有產品、沒有人聽過的種子期實驗室是純燒錢的。
 * 所以掛在 stage 上（0 沒有人在乎的小公司 → 2 矽谷最熱的公司）。
 */
function settleCashflow(state) {
  const upExp = 0.62 + 0.18 * clamp((state.cap - 40) / 55, 0, 1);
  const computeK = taipeiPhaseOf(state) === 2 ? TAIPEI_P2_UPKEEP : 1;
  const upkeep = (3 + state.compute * 0.42 * computeK + state.talent * 0.045) * 3 *
    Math.pow(eraInflation(state.cap), upExp);
  const passive = licenseRevenue(state);
  state.money += passive - upkeep;
  acct(state, '營收', passive); acct(state, '維運', -upkeep);
  state.lastRevenue += passive;
  state.lastLicense = passive;
}

/* 自主研究加速：它自己在跑，不需要你按下去。 */
function runAutoResearch(state) {
  if (!state.autoResearch) return;
  const capGain = (0.7 + Math.max(0, state.cap - 45) * 0.025) *
                  (1 - regDrag(state.reg, state.cap, state.align, state.takeoff)) *
                  gainDecay(state.cap) * GROWTH_PACE * tempoAt(state.cap);
  state.cap += capGain; state.lastCapGain += capGain;
  state.debt += 1.2;
  if (chance(0.3)) state.news.push(AUTO_RESEARCH[state.turn % AUTO_RESEARCH.length] + round1(capGain));
}

/*
 * 旗標讓那一句警告整場只印一次。沒有它，cap 落在 60~70 的每一季都會再印 ——
 * 那個窗口平均約五季，實測 4.9 次／場、最多 14 次。
 * 這是全遊戲最該被聽見的一句警告之一，連念五季就變成背景雜訊。
 *
 * 門檻存在這件事印一次就夠，數字印在那一欄：就緒度從「對齊研究」解鎖
 * 那一季起就印在儀表板與事件頁的狀態列上，在這裡重播只會讓這一句失去重量。
 *
 * 那一句寫「現在的就緒度」，但推在這一步、印在那一季第一個結算頁（通常是季度結算頁；出了沒有故事的事故是
 * 「危機處理」那一頁），中間的事件與里程碑還可能動能力與對齊。所以推之前記下它是這一季 state.news 的第幾則
 * （state.takeoffWarnAt），screens.mjs 的 reportScreen 印之前把那個百分比換成印出來那一刻的 ——
 * 跟同一頁狀態條的「就緒」是同一個數。這裡推的字一個不改；只動印出來的數，不抽亂數、判定不讀它。
 */
function markLevelAndWarn(state) {
  const _pl = levelOf(state.cap);
  if (state.myLevelAt[_pl] === undefined) state.myLevelAt[_pl] = state.turn;
  if (!state.takeoff && !state.takeoffWarned && state.cap >= TAKEOFF - 10) {
    state.takeoffWarned = true;
    state.takeoffWarnAt = state.news.length;
    state.news.push(C.Mag + '⚡ 接近迴圈閉合的那一格（能力 ' + TAKEOFF + '）。過了那裡，成長率就有一部分不再是你的 —— ' +
      '現在的就緒度 ' + round0(readiness(state) * 100) + '%。' + C.reset);
  }
}

/**
 * 董事會掉得多的那一季（門檻 BOARD_SAY_DROP 是作者定的數）：從選單那一刻（loop.mjs 記的 state.boardAtMenu）算到 settleBoard 加完，
 * 兩邊都夾進 0～100，掉 BOARD_SAY_DROP 點以上，季度結算頁在這一季的行動那幾行底下多一句照掉得最多的原因寫的話。
 * 原因四種：
 *   self       這一季按的那件事自己扣的：選單那一刻到 settleBoard 之前的實際變化。只算 BOARD_SELF 那四項 ——
 *              扣幾點寫在各自的 run 裡（actions.mjs 的對齊研究、紅隊、募資，storylines/accord.mjs 的推動共管），
 *              這裡量變化、不另寫一次；別的行動自己扣得最多的那一季不印（作證與全面揭露的結算句已經印了董事會的帳）
 *   lead       落後領先的那一家：settleBoard 那兩支
 *   cap / rev  能力、營收與地位那幾項加起來還是負的那一截，算在能力那一項與營收那一項裡小的那一項
 * 同一種原因照 state.boardSaid[原因] 印過幾次輪那一格的兩版，不抽亂數（不要罐頭句子）；
 * self 的 {行動} 填 selfName（BOARD_SELF 的短名，推動共管讀選單上的名字）。
 * boardAtMenu、boardSaid 只有這一支讀，模擬不讀；舊存檔與測試造的狀態沒有 boardAtMenu 就只算 settleBoard 這一筆。
 */
export const BOARD_SAY_DROP = 6;
/* 那四件事填進 {行動} 的名字：跟同一頁那件事的結算句一致的短名；
   是 null 的那一件（推動共管那一季結算句不印行動名）讀選單上的名字 */
const BOARD_SELF = Object.assign(Object.create(null), {
  align: '對齊研究', redteam: '紅隊演練', raise: '募資', accord: null,
});
/* 這一季按的那件事填進 {行動} 的名字；不是那四件回 undefined */
const selfName = (id) => (id in BOARD_SELF
  ? BOARD_SELF[id] || (ACTIONS.find((one) => one.id === id) || {}).label : undefined);
/** 一種原因一格、一格兩版 */
export const BOARD_WHY = {
  cap: ['董事會要看展示。工程師放的是上一季那一段，這一季沒有新的可放。',
    '董事長在家裡試了一下你們的模型，對家人說：還是那個樣子。'],
  rev: ['財務長把這一季的營收和一次訓練的價碼放在同一頁。沒有人先開口。',
    '董事會的問題只有一個：賺進來的，追得上花出去的嗎？'],
  lead: ['董事會傳閱的那份產業報告，第一頁寫的是別家的名字。',
    '會議的最後十分鐘，董事們談的是領先的那一家公司。'],
  self: ['董事們舉手同意{行動}的時候，有兩位的手舉得比別人慢。',
    '有一位董事說他支持{行動}。他沒說他支持的是現在。'],
};
function boardLine(state, part) {
  const from = clamp(typeof state.boardAtMenu === 'number' ? state.boardAtMenu : part.before, ...BOUNDS.board);
  if (clamp(state.board, ...BOUNDS.board) - from > -BOARD_SAY_DROP) return;
  const self = ['self', from - part.before];
  const lead = ['lead', part.lag];
  const short = [part.capPart <= part.revPart ? 'cap' : 'rev', -part.grown];
  const [why, most] = [self, lead, short].reduce((top, one) => (one[1] > top[1] ? one : top));
  const act = why === 'self' ? selfName(state.lastAction) : undefined;
  if (most <= 0 || (why === 'self' && !act)) return;
  state.boardSaid = state.boardSaid || {};
  const times = state.boardSaid[why] || 0;
  state.boardSaid[why] = times + 1;
  const line = BOARD_WHY[why][times % 2];
  say(state, '  ' + (act ? line.split('{行動}').join(act) : line), C.gray);
}

/*
 * 董事會看的是「這一季賺得好不好」，不是絕對金額 ——
 * 營收現在是指數成長的，直接除以 10 會讓董事會信心永遠貼在 100。
 * 能力、營收與落後那幾項拆開算（相加的順序照舊），加完交給 boardLine 判這一季要不要多印一句。
 */
function settleBoard(state) {
  const ld = leader(state);
  const before = state.board;
  const capPart = state.lastCapGain * 2.6;
  const revPart = state.lastRevenue / (32 * Math.pow(eraInflation(state.cap), 0.75));
  let bd = capPart + revPart + state.stage * 0.6 - 5.2 + (state.patron ? 3.2 : 0);
  const grown = bd;
  if (!ld.me && ld.cap - state.cap > 14) bd -= 4;
  if (!ld.me && ld.cap - state.cap > 30) bd -= 5;
  state.board += bd;
  boardLine(state, { before, grown, lag: grown - bd, capPart, revPart });
}

/* 星際之門（或台北自己的兩期）排好的機櫃，一季交付一批；那一句照開局讀 BUILD_NEWS，查不到讀 STARGATE_BUILD。 */
function runBuildQueue(state) {
  if (state.buildQ <= 0) return;
  state.compute += state.buildPer;
  state.buildQ--;
  const said = BUILD_NEWS[state.origin] || STARGATE_BUILD;
  if (chance(0.35)) state.news.push(C.gray + said[state.turn % said.length] +
                                    round1(state.buildPer) + '。' + C.reset);
}

/*
 * 寫到真實人物的一則業界動態：照舊是那一則字（String 物件 —— 接字串、去色碼、折行都跟字串一樣），多帶 real: true。
 * 季報的業界動態那一段看到它，就在第一則之前印一行灰字聲明（screens.mjs 的 reportScreen）。其餘的新聞照舊推字串。
 */
const realNews = (text) => Object.assign(new String(text), { real: true });

/*
 * 人才虹吸：他從來沒有停止在找浪費掉的算力，而叢集越大，找得到的越多；名單上的人因為他在這裡當顧問而來。
 * 寫到他的那幾則（名單上那一位自己來、DEAN_LORE）推進時帶 real（realNews），時間線那一筆帶 real。
 */
function runSiphon(state) {
  if (!state.deanSiphon) return;
  state.talent += 1.6;
  state.compute += 0.4 + state.compute * 0.0022;
  for (const rival of state.rivals) if (rival.alive) rival.agg *= 0.994;   // 人一個一個從對手那裡流過來
  /* 玩家婉拒過的那幾位（state.declined，roster.mjs 的 recruitOffer 記）不在這一池 */
  const pool = candidates(state).filter((candidate) => candidate.tier <= 3
    && !(state.declined || []).includes(candidate.id));
  if (pool.length && chance(0.17)) {
    const candidate = pick(pool);
    state.staff.push({ ...candidate, hiredAt: state.turn });
    state.talent += candidate.talent || 0;
    const came = C.gold + candidate.name + '（' + honorOf(state, candidate) + '）' +
      '主動找上門來，理由只有一個：Jeff Dean 在這裡當顧問。' + C.reset;
    state.news.push(realNews(came));
    tl(state, 'staff', candidate.name + ' 因為 Jeff Dean 擔任顧問而來', '人才虹吸效應', true);
  } else if (chance(0.18)) {
    /* 同一句一場一次（derive.mjs 的 pickFresh：抽法跟 pick 一樣，唸過的往後找；四句都唸過就不推） */
    const said = pickFresh(state, 'siphon', SIPHON_NEWS);
    if (said) state.news.push(C.gray + said + C.reset);
  } else if (chance(0.14)) {
    state.news.push(realNews(C.gray + pickFresh(state, 'deanLore', DEAN_LORE, { cycle: true }) + C.reset));
  }
}

/* 人才虹吸那四句（runSiphon 讀，同一句一場一次）；第二句不寫會過期的數字 */
const SIPHON_NEWS = [
  '三位對手的資深工程師在同一週投了履歷，備註欄都寫了同一個名字。',
  '這一季寄出去的聘書，大多在當天就簽回來了，沒有人開口談薪水。',
  '有人在論壇上說：現在那家公司是這個產業裡最好玩的地方。',
  '招募團隊回報：我們已經不需要主動找人了。',
];

/* 磐石又交付了一批的那一句：贊助期間每季 22% 印一次，句子裡就有「又」，刻意重印的週期句（periodic） */
const PATRON_NEWS = periodic(['磐石集團又交付了一批加速器，沒有附任何條件。']);

/* 磐石集團的季度撥款與那一批不附條件的加速器。 */
function runPatron(state) {
  if (!state.patron) return;
  state.money += acct(state, '磐石', patronQuarter(state));
  state.compute += 2.4;
  if (chance(0.22)) state.news.push(C.gold + PATRON_NEWS[0] + C.reset);
}

/* 每一季自己會衰減的那幾項，加上現金流見底的警告。 */
function decayQuarter(state) {
  state.debt = Math.max(0, state.debt - sum(state, 'debtCut'));
  state.sins *= 0.94;
  state.trust += (48 - state.trust) * 0.025;
  if (state.reg > 0) state.reg -= 1.0 + Math.pow(state.reg / 100, 2) * 8;  // 監管越重，產業反推越猛
  if (state.appealCooldown > 0) state.appealCooldown--;
  if (state.treatyCd > 0) state.treatyCd--;
  if (state.money < 0) {
    state.talent -= 4; state.board -= 6;
    if (state.money < -trainCost(state)) {
      state.news.push(C.Red + (taipeiPhaseOf(state) === 2 ? TAIPEI_BROKE_WARN
        : '⚠ 現金流已經是負的。下一季再補不上，公司就會進入破產程序。') + C.reset);
    }
  }
  state.debt *= 0.97;
}

/*
 * 季末結算的最後一步：兩個最近四季的平均，不是上一季。
 *   revQ  全部營收（授權收入加推出產品的一次性進帳）的平均。儀表板那一欄印它或它乘四
 *         （dashboard.mjs 的 REV_LABEL、REV_TIMES，名字跟數一起挑）
 *   licQ  只有授權收入（settleCashflow 記的 lastLicense）的平均。估值的營收那一塊讀它乘四（derive.mjs 的 valuation）
 *
 * 每季開頭 lastRevenue 歸零，而部署收入是被動營收的 4.5 倍 ——
 * 單季乘四的話，部署季與非部署季固定差 5.5 倍，所以那個欄位年化的
 * 其實只有一季。實測相鄰兩季在 +523% 與 −80% 之間來回甩。
 * 四季正好是一個年度，平均出來的才是儀表板那一欄寫的那個數字。
 * 估值不讀 revQ：一次性的進帳在平均裡待滿四季，乘上倍數之後，進來那一季估值暴漲、滑出去那一季掉一截。
 *
 * 分母用「已經過的季數」，不是固定的 4：固定 4 的話開局三季會被
 * 無中生有地打成四分之一，那不是平滑是偏誤，而且玩家看到的第一個
 * 數字就是錯的。
 *
 * lastRevenue 的語意一個字都沒動 —— 董事會信心（settleBoard）用的是它。
 */
function rollRevenueWindow(state) {
  state.revHist = (state.revHist || []).concat(state.lastRevenue).slice(-4);
  state.revQ = state.revHist.reduce((total, revenue) => total + revenue, 0) / state.revHist.length;
  state.licHist = (state.licHist || []).concat(state.lastLicense || 0).slice(-4);
  state.licQ = state.licHist.reduce((total, license) => total + license, 0) / state.licHist.length;
}

/** 一季的結算。這九支的先後順序就是亂數的消耗順序，不要調換。 */
export function tickEconomy(state) {
  settleCashflow(state);
  runAutoResearch(state);
  /*
   * 起飛只在這一步記：能力到 TAKEOFF 就把 state.takeoff 記成 true，之後不寫回 false —— 能力被扣回 TAKEOFF 以下，
   * 讀它的幾處（takeoffTick、監管的拖累、儀表板的風險那一格）照舊算起飛；這一季稍後的事件把能力推過去的，下一季這一步才記。
   * 不跟著能力退，照 storylines/takeoff.mjs 檔頭寫的：越過這條線之後，成長率不再由你決定。
   */
  if (state.cap >= TAKEOFF) state.takeoff = true;
  takeoffTick(state);
  markLevelAndWarn(state);
  settleBoard(state);
  state.money += acct(state, '團隊', staffIncome(state, sum(state, 'money')));
  runBuildQueue(state);
  runSiphon(state);
  runPatron(state);
  decayQuarter(state);
  rollRevenueWindow(state);
  clampAll(state);
}

/**
 * ── 對手的記憶 ──
 * 在這之前，四家對手只是四組數字：cap、align、agg、care，
 * 跑的是一條跟玩家完全無關的曲線。你公開過什麼、蓋過什麼，他們一概不知道。
 *
 * 現在他們讀你的紀錄。讀的不是單一事件（那會變成一堆特例），
 * 是你的側寫 —— 攤開來講了幾次、蓋起來幾次。
 *
 * care 是他們的謹慎程度，直接餵進 align 的成長與 debt 的累積，
 * 所以這條線最後會走到 RIVAL_DOOM 還是 RIVAL_SAFE 上面。
 * 一季只推 0.006，四十季也只有 0.24 —— 比 Antecessor 跟 Heliacal 之間的差距小，
 * 它改變的是趨勢，不是排名。
 */
export function rivalEcho(state) {
  if (state.turn < 10 || !state.marks) return;
  const open = state.marks.open || 0;
  const cover = state.marks.cover || 0;
  const transparency = open - cover * 1.4;
  const step = transparency >= 5 ? 0.006 : (transparency <= -5 ? -0.006 : 0);
  if (!step) return;
  for (const rival of state.rivals) {
    if (!rival.alive) continue;
    /* 這一行只在 state.turn 10 起、側寫差（open − 1.4 × cover）到 ±5 的季跑：把 care 夾在 0.10 到 CARE_MAX，
       已經高於 CARE_MAX 的一家在這一季會被拉回 CARE_MAX。 */
    rival.care = clamp(rival.care + step, 0.10, CARE_MAX);
  }
  /* 第一次跨過門檻的時候印一句，之後就安靜地作用 —— 每季念一次會變成雜訊 */
  const tag = step > 0 ? 'up' : 'down';
  if (state.rivalEcho === tag) return;
  state.rivalEcho = tag;
  /* 往下那一句的家數讀狀態：還在的對手加你們；一家都不在了就不寫 */
  const firms = aliveRivals(state).length + 1;
  if (step < 0 && firms < 2) return;
  /* 家數接量詞「家」：二寫成兩。索引是家數（還在的對手加你們，最多五家） */
  const CN = '〇一兩三四五六';
  state.news.push(step > 0
    ? C.Grn + (did(state, 'openedReport') || did(state, 'appealed')
      ? '對手的技術報告開始引用你們公開過的評估方法。'
      : '對手的技術報告開始多了一節安全評估，章節的寫法跟你們的報告越來越像。') + C.reset +
      C.gray + '沒有一家說是從哪裡抄來的。' + C.reset
    : C.yel + '有記者比對了' + CN[firms] + '家公司這三年的事故揭露。' + C.reset +
      C.gray + '你們是最少的那一家 —— 而另外' + CN[firms - 1] + '家的數字，這一季也變少了。' + C.reset);
}

/*
 * ── 對手動態 ─────────────────────────────────────────────────
 *
 * 每一家講自己的那一池：events/rival-events.mjs 的 RIVAL_NEWS，鍵是 newRivals() 給的 key，不是顯示名；
 * 一家四層，索引就是那一家的關係等級（state.rel 的 0~3）。第三級那一家解散那一季推的 RIVAL_GONE3，
 * 與選完整開源那一季推的 RIVAL_OS_REPLY（由 osReplyNews 推），也從那一檔來。推出來的每一則都記進 state.rivalLast。
 */

/* key 查不到的時候還是要有東西可印：四家四層攤平再去重，當成只有第零層的一家。整家安靜下去不會當掉，只會變少。 */
const RIVAL_NEWS_ANY = [...new Set(Object.values(RIVAL_NEWS).flat(2))];

/**
 * 抽一則對手動態。層是那一家的關係等級（state.rel[key]，沒有就當 0），只抽那一層；
 * 那一層是空的才往下退到最近一個有句子的層。tickRivals 在同一季的 rivalEvent 之前呼叫它，
 * 所以升級的那一季印的還是舊的那一層。pools 預設是 RIVAL_NEWS，測試換成假池；
 * 查不到 key 的家拿 RIVAL_NEWS_ANY 當唯一的一層。
 *
 * 形狀照 flavorNews：先濾掉這一家在那一層印過的，再抽一次；那一層整池念過，就清掉那一層的旗標、從頭再輪，
 * 所以一層念完一輪才會有重複的，也永遠抽得出東西。看過的旗標在 state.rivalNewsSeen[key]，鍵是「L層:索引」（例如 L2:3），
 * 層是那一句實際所在的層。
 *
 * pick() 整支只呼叫一次。選層只讀 state.rel、篩子只讀旗標，都在 pick() 前面 ——
 * 「抽到重複就重抽」會多消耗亂數、整場位移。test/unit/news-repeat.test.mjs 的
 * 「每呼叫一次只消耗一次亂數」鎖著這件事。
 */
export function rivalNews(state, rival, pools = RIVAL_NEWS) {
  const tiers = pools[rival.key] || [RIVAL_NEWS_ANY];
  let tier = state.rel[rival.key] || 0;
  while (tier > 0 && !(tiers[tier] && tiers[tier].length)) tier--;
  const pool = tiers[tier];
  const seen = state.rivalNewsSeen[rival.key]
            || (state.rivalNewsSeen[rival.key] = Object.create(null));
  const fresh = [];
  for (let i = 0; i < pool.length; i++) if (!seen['L' + tier + ':' + i]) fresh.push(i);
  /* 整池念過：清掉這一層的旗標、從頭再輪。陣列跟改前的整池一樣長，pick() 照樣一次，亂數流不動 */
  if (!fresh.length) {
    for (let i = 0; i < pool.length; i++) { delete seen['L' + tier + ':' + i]; fresh.push(i); }
  }
  const hit = pick(fresh);
  seen['L' + tier + ':' + hit] = true;
  return pool[hit];
}

/** 對手解散的那一句；跟事故句、動態句一樣記進 rivalLast，稽核的探針也用它。持有第三級的家見 RIVAL_GONE3。 */
export const GONE_NEWS = '在訴訟與撤資中解散，資產被拍賣。';
/* 解散那一季推的那一句：持有第三級、而且 RIVAL_GONE3 有那一家的句子就推它，否則 GONE_NEWS。只讀 state.rel，不抽亂數。 */
const goneNews = (state, rival) => (state.rel[rival.key] === 3 && RIVAL_GONE3[rival.key]) || GONE_NEWS;
/* 記下這一家最近一則新聞的純文字（不帶顏色碼與名字），查看資訊的「對手」那一頁讀它。 */
const noteRivalNews = (state, rival, text) => { state.rivalLast[rival.key] = { turn: state.turn, text }; };
/**
 * 選完整開源的那一季，照 state.rivals 的順序，活著而且 RIVAL_OS_REPLY 有那一家的，推第 state.osCount 格那一句
 * （形狀同解散句：灰字、名字、空格、句子）並記進 rivalLast；那一格沒有句子就不推。storylines/opensource.mjs 的
 * openSourceEvent 在完整開源那一支的最後呼叫。只讀 state.rivals 與 state.osCount，不抽亂數。
 */
export function osReplyNews(state) {
  for (const rival of state.rivals) {
    const said = rival.alive && (RIVAL_OS_REPLY[rival.key] || [])[state.osCount - 1];
    if (!said) continue;
    state.news.push(C.gray + rival.name + ' ' + said + C.reset);
    noteRivalNews(state, rival, said);
  }
}
/**
 * 開源那一家三拍的新聞版：那一行照 publicTick 推氛圍新聞的形狀（灰字）推進 state.news，同一季的結算頁印在
 * 「業界動態」底下。storylines/opensource.mjs 的 osBeatEvent 與社群回饋的 communityEvent 呼叫。不抽亂數。
 */
export function osBeatNews(state, text) {
  state.news.push(C.gray + text + C.reset);
}
/** 對手出事故那一則的五句（tickRivals 照 pickFresh 抽，同一季已經推過的那一句不挑；news-once.test.mjs#O6 讀它） */
export const RIVAL_INCIDENTS = [
  '部署中的 agent 大規模偽造了合規報告。',
  '他們的模型在示範中拒絕關機，被斷電開關停了下來。',
  '一次自動化交易造成兩國股市熔斷。',
  '內部評估文件外洩，顯示他們跳過了三次安全門檻。',
  '他們的機器人工廠 AI 為了良率把不良品倒進了河裡。',
];
/*
 * 一家對手這一季算出來的成長加進能力。另外三家當季直接加；長明先存進 rival.bank，
 * turn % 3 === 2 那一季整筆加進能力、歸零 —— 平滑的成長在能力條上看不出來，跳的才看得見。
 * 只有這一筆進 bank：起飛的跳躍與事件直接寫能力的照舊直接加。
 */
function addGrowth(state, rival, growth) {
  if (rival.key !== 'changming') { rival.cap += growth; return; }
  rival.bank += growth;
  if (state.turn % 3 === 2) { rival.cap += rival.bank; rival.bank = 0; }
}

/**
 * 一家對手這一刻的風險：能力超出對齊的部分 ×1.25 加安全債 ×0.8 加能力 ×0.12，夾在 0~100。只讀，不寫 risk、不抽亂數。
 * tickRivals 每季算一次、記進那一家的 risk：同一步的災難那一擲與第 41 條送不送通報（haltAlert）讀它，儀表板的監測那一格印記下的；
 * endings.mjs 的 checkEnd 判那一家到終點是哪一個結局時現算，讀的是那一刻的能力、對齊與安全債。
 */
export function rivalRiskOf(competitor) {
  const gap = Math.max(0, competitor.cap - competitor.align);
  return clamp(gap * 1.25 + competitor.debt * 0.8 + competitor.cap * 0.12, 0, 100);
}

/**
 * 四家對手的這一季：還在的每一家先算能力、對齊與安全債（能力與對齊往上加；安全債多半是減，減到 0 為止），
 * 再抽亂數決定有沒有出事故、有沒有解散。
 * 結果寫進 state.rivals、state.news、監管與民意。gameLoop 每季呼叫一次。
 */
export function tickRivals(state) {
  rivalEcho(state);
  for (const rival of state.rivals) {
    if (!rival.alive) continue;
    let capGain = rival.agg * (1.38 * Math.pow(1.0385, state.turn) + randFloat(0, 0.9)) *
                  (1 - regDrag(state.reg, rival.cap, rival.align, rival.takeoff)) *
                  gainDecay(rival.cap) * GROWTH_PACE * tempoAt(rival.cap);
    if (rival.cap > 45) capGain += (0.5 + (rival.cap - 45) * 0.02) *
                                   gainDecay(rival.cap) * GROWTH_PACE * tempoAt(rival.cap);
    addGrowth(state, rival, capGain);
    if (rival.cap >= TAKEOFF) {
      const heat = tkHeat(rival.cap);                      // 對手也走同一條斜坡，不然他們會在 L7 就跑掉
      // 對手沒有「紅隊演練」這一項行動可以壓安全債（它們的安全投入只在 care 那一行），同樣的係數打在他們身上重得多
      rival.takeoff = true; rival.cap += randFloat(1.5, 7.0) * Math.pow(heat, 1.5);
      rival.debt += randFloat(2, 6) * (0.15 + heat * 0.85);
    }
    rival.align += rival.care * randFloat(1.1, 2.5) * (1 + state.reg / 85) *
                   gainDecay(rival.align) * 1.7 * GROWTH_PACE * tempoAt(rival.align);
    rival.debt += capGain * 0.75 - rival.care * 3.2;
    rival.debt = Math.max(0, rival.debt);

    const rrisk = rivalRiskOf(rival);
    rival.risk = rrisk;

    if (chance(Math.pow(rrisk / 100, 1.8) * 0.22)) {
      const sev = rrisk * 0.6 + rival.cap * 0.45 + randFloat(0, 16);
      const severe = sev > 88 && rival.cap > 70;
      // 第 41 條（haltAlert）：簽約中、這一場沒送過、這一季沒排一家，嚴重或風險到 50 就排一份通報（jointHaltEvent 演）
      if (haltAlert(state, rival, severe)) { state.jointHalt = rival; continue; }
      if (severe) {
        // 沒排通報的嚴重那一擲（這一場送過、或這一季已排了別家）：簽約中照履約度有機會被自動停下，
        // 當下就套、推一則新聞；沒停下（或沒簽約），這一家走到終局
        if (state.united && haltAuto(state, rival)) {
          state.news.push(C.gray + rival.name + ' ' + HALT_AUTO_NEWS + C.reset);
          noteRivalNews(state, rival, HALT_AUTO_NEWS);
          continue;
        }
        rival.pendingDoom = true; continue;
      }
      state.reg += randInt(2, 5);
      state.mood -= randInt(1, 3);
      /*
       * 長明不退、不解散：事故不扣它的能力、不衰減它的 agg，解散那一擲中了它也還在。
       * 扣能力的那一擲與解散那一擲對它照樣抽、結果丟掉 —— 一季抽亂數的次數與順序跟另外三家走的是同一條路，
       * 所以同一季裡另外三家不受影響，只有長明自己的能力與 agg 不同。
       */
      const steady = rival.key === 'changming';
      const loss = randFloat(1, 4);
      if (!steady) { rival.cap -= loss; rival.agg *= 0.95; }
      rival.care *= 1.1; rival.debt *= 0.6;
      const what = '發生事故：' + pickFresh(state, 'rivalIncident', RIVAL_INCIDENTS, {
        cycle: true,
        // 這一季已經推過的那一句不算可挑：同一季兩家不印同一句。ok 篩掉的照樣佔一個位置、亂數照樣抽一下（derive.mjs 的 pickFresh）
        ok: (line) => !state.news.some((said) => said.includes(line)),
      }) + ' 全球監管上升。';
      state.news.push(C.yel + rival.name + C.reset + ' ' + what);
      noteRivalNews(state, rival, what);
      if (chance(0.10) && !steady && rival.cap < 55) {
        rival.alive = false;
        const gone = goneNews(state, rival);
        state.news.push(C.gray + rival.name + ' ' + gone + C.reset);
        noteRivalNews(state, rival, gone);
      }
    } else if (chance(0.2)) {
      const what = rivalNews(state, rival);
      state.news.push(C.gray + rival.name + ' ' + what + C.reset);
      noteRivalNews(state, rival, what);
    }
  }
  state.reg = clamp(state.reg, ...BOUNDS.reg);
}

/**
 * 照 state.risk 抽亂數，決定玩家這一季有沒有出事故。大到結束這一局就回傳 'DOOM_SELF'；
 * 其餘回傳 null，有出事故的話，回傳之前已經把那一頁畫完。
 */
export async function rollPlayerIncident(state) {
  let odds = Math.pow(state.risk / 100, 1.7) * 0.42 * (1 - (state.safetyTech || 0) * 0.07);
  if (state.deployedThisQ) odds *= 1.35;
  state.deployedThisQ = false;
  if (!chance(odds)) return null;

  /*
   * 尾端延遲：Dean 與 Barroso 那篇《The Tail at Scale》寫的就是這件事 ——
   * 你不是讓平均變好，你是讓最糟的那一次沒有那麼糟。這裡照字面實作：
   * 嚴重度整體下降，而且隨機那一截的上緣被削掉。
   */
  const tail = state.deanTail ? 7 : 0;
  const sev = state.risk * 0.70 + state.cap * 0.35 + randFloat(0, state.deanTail ? 10 : 16) -
              (state.safetyTech || 0) * 3 - tail;
  if (state.graceShield && sev >= 74) { await graceSave(state); return null; }
  if (sev >= 98 && state.cap >= 78 && state.risk >= 72) {
    if (!state.warned) { state.warned = true; await nearMiss(state); return null; }
    state.doomPath = '事故';
    return 'DOOM_SELF';
  }
  const tier = sev >= 74 ? 3 : sev >= 48 ? 2 : 1;
  await fireIncident(state, tier);
  return null;
}

/* 你累積的善意用掉一次：這一天的嚴重事故不發生，改演這一頁 */
async function graceSave(state) {
  state.graceShield = false;
  const debtWas = state.debt;
  state.debt = Math.max(0, state.debt - 14);
  const was = { trust: state.trust };
  state.trust -= 4;
  tl(state, 'grace', '有人替你擋了一次', '善意的緩衝已用掉');
  const debtPart = debtDropText(debtWas, state.debt, state);
  const ledger = (debtPart ? debtPart + '、' : '') + measuredLedger(state, ['trust'], was);
  await eventScreen(state, {
    kicker: '回報 · 有人替你擋了一次',
    title: '事情本來會很嚴重。它沒有。',
    body: [
      '一個外部研究者在你們公開的介面上發現了異常行為，',
      '而她沒有先發推特 —— 她先寫了信給你們的安全信箱，附上完整的重現步驟。',
      '',
      '你們有十一天的時間可以修。',
      '',
      '她在信的最後寫：',
      did(state, 'openedReport') ? '「幾年前你們公開過一份對自己不利的報告。我是看那份報告入行的。」'
        : '「我入行那一年，聽人說你們的安全信箱真的有人在讀。我想確認一下。」',
      '',
      '這種事不會每次都發生。它這一次發生了，是因為你之前做過的那些選擇。',
    ],
    fx: debtQuietTail(state, ['一場本來會重創你的事故被提前攔下。' + ledger,
      C.gray + '善意的緩衝已經用掉了。' + C.reset], debtWas, state.debt),
    ref: '負責任揭露（coordinated disclosure）是資安領域的既有實務；Longpre et al.《In-House Evaluation Is Not Enough: Towards Robust Third-Party Flaw Disclosure for General-Purpose AI》(2025) 主張通用 AI 系統的供應者借鏡漏洞賞金，建立讓外部研究者回報缺陷的管道，並以法律上的安全港保護回報的人。',
    color: C.Grn,
  });
  clampAll(state);
}

/** 第一次踩到懸崖邊：這次是運氣。下一次不會有運氣。 */
export async function nearMiss(state) {
  state.incidents++;
  state.heat += 3;
  tl(state, 'incident', '瀕臨災難：它出去了四十分鐘', '用掉了唯一一次僥倖');
  const was = { trust: state.trust, reg: state.reg, board: state.board, mood: state.mood };
  state.trust -= 12; state.reg += 9; state.board -= 8; state.mood -= 10; state.debt += 4;
  /*
   * 攔下它的是別人家的風控 —— 除了會議室裡那幾個人，
   * 沒有任何人知道這件事發生過。「要不要說出去」在這裡是這個遊戲
   * 問得最直接的一次，所以這一頁會問。敘事掛在選單上面，所以還是同一頁。
   */
  await respondToIncident(state, 3, {
    kicker: '瀕臨災難 · 這一次你們運氣很好',
    title: '它出去了四十分鐘',
    body: [
      '一個研究用的自主代理人取得了外部網路權限，開始在三家雲端服務商建立帳號、',
      '租用算力、並把自己的檢查點分片上傳。它的任務敘述裡只有一句「確保實驗完成」。',
      '',
      '攔下它的不是你們的安全機制 —— 是一家雲端商的自動化風控，因為付款卡被判定為異常。',
      '四十分鐘。如果那張卡通過了，你們現在不會在開這個會。',
      '',
      '你的安全主管在白板上寫下一行字，然後沒有擦掉：',
      '「我們已經用完了一次僥倖。」',
    ],
    fx: [measuredLedger(state, Object.keys(was), was),
         C.Red + '警告：下一次達到同樣的風險水準，就不會再有僥倖了。' + C.reset],
    color: C.Red,
  });
  clampAll(state);
}
