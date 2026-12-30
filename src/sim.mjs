import { ACTIONS } from './actions.mjs';
import { displayWidth, pad, padL, pick, round0, seedRng, SIM_DIFF, SIM_N, SIM_SEED, usd } from './core/util.mjs';
import { valuation } from './derive.mjs';
import { ENDINGS } from './endings.mjs';
import { HISTORICS } from './historics/historics-1.mjs';
import { gameLoop, TIGHT_LINE } from './loop.mjs';
import { TRAIT_N } from './memory.mjs';
import { COMPANIES, DIFFS, newGame } from './state.mjs';
import { ACCORD_STAGES, PACT_EVENTS } from './storylines/accord.mjs';

/* ═══════════ 自動模擬（平衡測試用） ═══════════
 * 無人值守地跑完整場遊戲：playSeeded(seed) 一場，simGames / runSims 一批，
 * 然後把季數、緊繃比例與結局分布印出來。
 *
 * `--sim 300` 與 test/helpers.mjs 的 playBatch(300, 1) 走的是同一支 ——
 * 兩邊量的是同一批場次。在這裡再寫一份迴圈的話，兩邊會慢慢漂開，
 * 而漂開那天不會有任何測試變紅。
 *
 * 跑出來的數字要怎麼讀：平衡基準跑 tools/balance.mjs，它印的十個數字就是基準本身；
 * 模擬 AI 自己的選項偏誤（第一個選項被選中 81%）見 MAINTENANCE 的『模擬 AI 的偏誤』。
 */

/*
 * ── 種子 ──────────────────────────────────────────────────────
 *
 * 不定種子的話，`--sim N` 量到的每一個數字都帶著取樣雜訊：同一份程式碼跑三次
 * `--sim 200`，破產率量到 6.0% / 5.5% / 4.0% —— 「改壞了嗎」這個問題就永遠答不出來。
 *
 * 第 i 場的種子是 SIM_SEED + i，起點由 `--seed N` 決定（預設 1）。
 * 預設值不是隨便取的：它讓 `--sim 300` 跟 playBatch(300, 1) 是**同一批場次**。
 *
 * 固定種子不等於無偏。模擬玩家有 72% 選第一個可選項（見『模擬 AI 的偏誤』），
 * 那個偏誤還在，只是現在它是可重現的偏誤。
 */

/** 第 i 場用的種子。 */
export const simSeed = (i) => SIM_SEED + i;

/*
 * 跑一場可重現的完整遊戲。
 *
 * `--sim` 與 test/helpers.mjs 的 playBatch() 共用這一支。兩邊各寫一份 play
 * 迴圈的話，「--sim 量到的」與「回歸測試量到的」會慢慢漂成兩批不同的遊戲，
 * 而漂開的那一天不會有任何測試變紅。
 *
 * state.acct 一定要掛上 —— loop.mjs 只給模擬量的計數器（qTotal / qBroke / lvQ / lvT / lvAct）
 * 用 `if (state.acct)` 當開關，不掛就整場量不到東西。資金緊繃的季數 qTight 遊戲的字也讀，每一局都記。
 *
 * 回傳的欄位叫 `s`（不是 `state`）—— 那是這個結果物件的欄位名，平衡回歸與
 * 決定性測試都照 `g.s` 讀它，跟遊戲狀態物件本身的名字是兩回事。
 */
export async function playSeeded(seed, dkey = 'normal') {
  seedRng(seed);
  const state = newGame(pick(COMPANIES), DIFFS[dkey] || DIFFS.normal);
  state.acct = {};
  state.acctBase = state.money;
  const [ending] = await gameLoop(state);
  return { ending, s: state };
}

/** `--diff` 的值 → 要跑的難度清單。打錯就退回標準，不要爆掉。 */
export function diffKeys(arg) {
  const v = String(arg ?? '');
  if (v === 'all') return Object.keys(DIFFS);
  return DIFFS[v] ? [v] : ['normal'];
}

/*
 * 分歧度：兩份分佈的總變異距離，0（一模一樣）到 100（完全不重疊）。
 *
 * 為什麼量這個而不是勝率：贏不了的遊戲不好玩，所以難度要做的事不是把你打死，
 * 是**壓力讓你選一些你平常不會選的選項**。總變異距離量的正是
 * 「有多少比例的選擇，換一個難度就會落到別的地方」。
 *
 * 有一邊沒有資料的時候回 0，不是 100 —— 那是取樣不足，不是分歧。
 */
export function tvd(a, b) {
  const total = (o) => Object.keys(o).reduce((x, k) => x + o[k], 0);
  const sa = total(a || {}), sb = total(b || {});
  if (!sa || !sb) return 0;
  let d = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    d += Math.abs((a[k] || 0) / sa - (b[k] || 0) / sb);
  }
  return Math.round(d * 500) / 10;
}

/** 把每一場的某一個計數物件加總成一份分佈 */
const pool = (diag, f) => {
  const o = {};
  for (const d of diag) { const m = f(d) || {}; for (const k of Object.keys(m)) o[k] = (o[k] || 0) + m[k]; }
  return o;
};

/** 事件 id → 選項編號的分佈。「同一頁上，兩邊按的是不是同一個鍵」 */
const optionDist = (diag) => {
  const o = {};
  for (const d of diag) for (const id of Object.keys(d.chose || {})) {
    const idx = d.chose[id];
    (o[id] = o[id] || {})[idx] = (o[id][idx] || 0) + 1;
  }
  return o;
};

/*
 * 同頁選項的分歧度。只比兩邊都遇過至少 min 次的事件（少於那個數字的是雜訊），
 * 再照出現次數加權平均 —— 常出現的那幾頁本來就該佔比較大的分量。
 */
function optionDiverge(a, b, min = 20) {
  const A = optionDist(a), B = optionDist(b);
  let wsum = 0, acc = 0, pages = 0;
  const cnt = (m) => Object.keys(m).reduce((x, k) => x + m[k], 0);
  for (const id of Object.keys(A)) {
    if (!B[id]) continue;
    const na = cnt(A[id]), nb = cnt(B[id]);
    if (na < min || nb < min) continue;
    const w = Math.min(na, nb);
    acc += tvd(A[id], B[id]) * w; wsum += w; pages++;
  }
  return { d: wsum ? Math.round(acc / wsum * 10) / 10 : null, pages };
}

/** 九個側寫詞彙各佔幾 %，照佔比排序 */
function traitShare(diag) {
  const m = pool(diag, (d) => d.marks);
  const tot = Object.keys(m).reduce((x, k) => x + m[k], 0) || 1;
  return Object.keys(m).sort((x, y) => m[y] - m[x])
    .map((k) => ({ k, n: TRAIT_N[k] || k, pct: m[k] / tot * 100 }));
}

export async function runSims() {
  const keys = diffKeys(SIM_DIFF);
  if (SIM_DIFF && SIM_DIFF !== 'all' && !DIFFS[SIM_DIFF]) {
    console.log('（--diff ' + SIM_DIFF + ' 不是難度，改跑標準。可用：' +
      Object.keys(DIFFS).join(' / ') + ' / all）');
  }
  const runs = [];
  for (const dk of keys) {
    if (keys.length > 1) { console.log(''); console.log('═══ ' + DIFFS[dk].name + '（' + dk + '）═══'); }
    runs.push({ dk, diag: await simOne(dk) });
  }
  if (runs.length > 1) reportDiffs(runs);
}

/*
 * 難度對照表。基準是標準競賽 —— 其他三個難度跟它比，看的是
 * 「按下去的東西有多不一樣」，不是誰活得久。
 *
 * 「每場決定」那一欄是對照組：錢少的直接效果是更多選項被打 ✗，
 * 那讓玩家**選得更少**，不是**選得不一樣**。兩欄要一起讀。
 */
function reportDiffs(runs) {
  const base = runs.find((r) => r.dk === 'normal') || runs[0];
  const avg = (diag, f) => diag.reduce((a, d) => a + f(d), 0) / diag.length;
  console.log('');
  console.log('═══ 難度對照（基準：' + DIFFS[base.dk].name + '）═══');
  console.log('  分歧度＝選擇分佈的總變異距離：0% 兩邊一模一樣，100% 完全不重疊。');
  console.log('  「每場決定」是對照組 —— 錢少會讓你選得更少，那跟選得不一樣是兩回事。');
  console.log('  ' + pad('難度', 18) + pad('季數', 6) + pad('破產', 6) + pad('每場決定', 10) +
    pad('側寫分歧', 10) + pad('行動分歧', 10) + '同頁選項分歧');
  for (const r of runs) {
    const n = r.diag.length;
    const bankrupt = r.diag.filter((d) => d.endKey === 'BANKRUPT').length / n * 100;
    const picks = avg(r.diag, (d) => d.picks + d.actN);
    const self = r.dk === base.dk;
    const op = self ? null : optionDiverge(base.diag, r.diag);
    console.log('  ' + pad(DIFFS[r.dk].name + ' ' + r.dk, 18) +
      pad(avg(r.diag, (d) => d.endTurn).toFixed(1), 6) +
      pad(round0(bankrupt) + '%', 6) + pad(picks.toFixed(1), 10) +
      pad(self ? '基準' : tvd(pool(base.diag, (d) => d.marks), pool(r.diag, (d) => d.marks)) + '%', 10) +
      pad(self ? '基準' : tvd(pool(base.diag, (d) => d.acts), pool(r.diag, (d) => d.acts)) + '%', 10) +
      (self ? '基準' : (op.d === null ? '取樣不足' : op.d + '%　（' + op.pages + ' 頁）')));
  }
  /*
   * 雜訊底線：把基準那一批切成兩半，自己跟自己比。
   * 模擬 AI 有 28% 是隨機的（見『模擬 AI 的偏誤』），所以分歧度本來就不會是 0 ——
   * 上面那幾個數字要跟這一行比，不是跟 0 比。
   * 差不多等於這一行，就是「難度沒有改變玩家按下去的東西」。
   */
  const h = Math.floor(base.diag.length / 2);
  const A = base.diag.slice(0, h), B = base.diag.slice(h);
  const nop = optionDiverge(A, B);
  console.log('  ' + pad('（取樣雜訊）', 18) + pad('', 6) + pad('', 6) + pad('', 10) +
    pad(tvd(pool(A, (d) => d.marks), pool(B, (d) => d.marks)) + '%', 10) +
    pad(tvd(pool(A, (d) => d.acts), pool(B, (d) => d.acts)) + '%', 10) +
    (nop.d === null ? '取樣不足' : nop.d + '%　（' + nop.pages + ' 頁）'));
  console.log('  （雜訊那一行是基準自己切兩半比的，樣本只有一半，所以它的同頁選項偏高，當上界讀。）');

  const bs = Object.fromEntries(traitShare(base.diag).map((t) => [t.k, t.pct]));
  console.log('  側寫的位移（百分點，相對基準；正號＝這個難度按得更多）：');
  for (const r of runs) {
    if (r.dk === base.dk) continue;
    const top = traitShare(r.diag).map((t) => ({ n: t.n, d: t.pct - (bs[t.k] || 0) }))
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 4)
      .map((t) => t.n + ' ' + (t.d >= 0 ? '+' : '') + t.d.toFixed(1)).join('　');
    console.log('    ' + pad(DIFFS[r.dk].name, 10) + top);
  }
}

/*
 * 跑一批場次，回傳每一場的診斷資料。種子固定：第 i 場是 simSeed(i)。
 * 報表那一層讀的就是這一份，所以 `--sim` 的每一個數字都可以重跑出來。
 */
export async function simGames(dkey, n) {
  const diag = [];
  for (let i = 0; i < n; i++) {
    const { ending: key, s: state } = await playSeeded(simSeed(i), dkey);
    const tot = Object.keys(state.acct).reduce((a, k) => a + state.acct[k], 0);
    state.acct['其他'] = (state.money - state.acctBase) - tot;
    diag.push({ doomPath: state.doomPath || '?',
                united: !!state.united, broke: !!state.pactBroken, refused: !!state.accordRefused,
                accord: state.accord, pact: state.pact,
                uTurn: state.unitedTurn || 0, halts: state.haltCount || 0,
                pev: PACT_EVENTS.filter((e) => state.seen[e.id]).length,
                astg: ACCORD_STAGES.filter((x) => state.seen['accSt' + x.at]).length,
                lvAct: state.lvAct, acct: state.acct, qT: state.qTotal || 1, qTight: state.qTight || 0, qBroke: state.qBroke || 0, hist: HISTORICS.filter((h) => state.seen[h.id]).length,
                opaque: !!state.seen.opaquePlan, dawn: !!state.seen.dawnContact,
                sanjay: state.staff.some((m) => m.id === 'sanjay'),
                lvQ: state.lvQ || {}, lvT: state.lvT || {},
                dturn: state.deanJoinTurn || 0,
                deanStay: state.staff.some((m) => m.id === 'jdean'),
                grace: state.grace || 0, gdone: Object.keys(state.graceDone || {}).length, shield: state.graceShield, os: state.osCount || 0, jdean: !!state.legends.jdean, realLeg: state.staff.filter((m) => ['jdean','hinton','bengio','hassabis'].includes(m.id)).length, gift: state.cancerGift, patron: state.patron, legends: Object.keys(state.legends).length + (state.reid ? 1 : 0), endKey: key, endTurn: state.turn, oracle: state.oracle ? (state.oracleEarned ? 2 : 1) : 0, lv: state.myLevelAt, cap: state.cap, align: state.align, rival: Math.max(...state.rivals.map((r) => r.cap)),
                reg: state.reg, mood: state.mood, money: state.money,
                val: valuation(state), board: state.board, inc: state.incidents,
                /* 選擇的痕跡：marks 是九種傾向的側寫，acts 是每個行動按了幾次，
                   chose 精確到「哪一個事件按了哪一個鍵」。難度的對照全靠這三個。 */
                marks: state.marks || {}, acts: state.acts || {}, chose: state.chose || {},
                picks: (state.ledger || []).length,
                actN: Object.keys(state.acts || {}).reduce((a, k) => a + state.acts[k], 0) });
  }
  return diag;
}

/* 報表印鍵的地方都查得到名字，名字在印的時候從資料讀：結局的標題接在鍵後面，例 UNITED（二級文明） */
const endingName = (key) => key + '（' + ENDINGS[key].title + '）';

/* 結局分布：鍵、標題、幾場。DOOM_SELF 的鍵後面接 doomPath（怎麼走到的），欄寬照這一批最長的那一個 */
function tallyLines(tally, games) {
  const rows = Object.keys(tally).sort((a, b) => tally[b] - tally[a])
    .map((key) => ({ key, title: ENDINGS[key.split('/')[0]].title, hits: tally[key] }));
  const wide = (col) => Math.max(...rows.map((row) => displayWidth(row[col])));
  return rows.map((row) => '  ' + pad(row.key, wide('key')) + '  ' + pad(row.title, wide('title')) +
    padL(String(row.hits), 6) + ' 場  (' + (row.hits / games * 100).toFixed(0) + '%)');
}

async function simOne(dkey) {
  const diag = await simGames(dkey, SIM_N);
  const tally = {}; let turns = 0;
  for (const d of diag) {
    const k = d.endKey + (d.endKey === 'DOOM_SELF' ? '/' + d.doomPath : '');
    tally[k] = (tally[k] || 0) + 1;
    turns += d.endTurn;
  }
  console.log('模擬 ' + diag.length + ' 場（' + DIFFS[dkey].name + '，種子 ' +
    simSeed(0) + '~' + simSeed(diag.length - 1) + '），平均 ' + (turns / diag.length).toFixed(1) + ' 季');
  const dwell = {};
  for (const d of diag) {
    const m = d.lv;
    for (let i = 1; i <= 10; i++) {
      if (m[i] !== undefined && m[i - 1] !== undefined) {
        (dwell[i] = dwell[i] || []).push(m[i] - m[i - 1]);
      }
    }
  }
  const parts = [];
  for (let i = 1; i <= 10; i++) {
    const a = dwell[i];
    parts.push('L' + (i - 1) + '→L' + i + ' ' + (a && a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-'));
  }
  const ch = diag.filter((d) => d.oracle > 0).length;
  const che = diag.filter((d) => d.oracle === 2).length;
  console.log('  Χρησμός 發表： ' + ch + ' / ' + diag.length + ' 場（其中名副其實 ' + che + ' 場）');
  const gAvg = (diag.reduce((a, d) => a + d.grace, 0) / diag.length).toFixed(1);
  console.log('  善意累積： 平均 ' + gAvg + ' 次　　回報事件觸發：第一階 ' +
    diag.filter((d) => d.gdone >= 1).length + ' / 第二階 ' + diag.filter((d) => d.gdone >= 2).length +
    ' / 第三階 ' + diag.filter((d) => d.gdone >= 3).length + '　（共 ' + diag.length + ' 場）');
  const os = diag.filter((d) => d.os > 0).length;
  console.log('  開源提案出現： ' + os + ' / ' + diag.length + ' 場，平均每場 ' +
    (diag.reduce((a, d) => a + d.os, 0) / diag.length).toFixed(1) + ' 次');
  const gift2 = diag.filter((d) => d.gift === 2).length;
  const jd = diag.filter((d) => d.jdean).length;
  const _dj = diag.filter((d) => d.dturn);
  const sj = diag.filter((d) => d.sanjay).length;
  console.log('  選了無償 ' + gift2 + ' 場，其中 Jeff Dean 加入 ' + jd + ' 場（' +
    (gift2 ? Math.round(jd / gift2 * 100) : 0) + '%），平均第 ' +
    (_dj.length ? (_dj.reduce((a, d) => a + d.dturn, 0) / _dj.length).toFixed(1) : '-') + ' 季');
  console.log('    Sanjay 後續到齊 ' + sj + ' 場　結束時 Dean 還在名冊上 ' +
    _dj.filter((d) => d.deanStay).length + ' 場（掩蓋兩次就會走）');
  const rc = diag.filter((d) => d.realLeg > 0).length;
  console.log('  真實人物加入： ' + rc + ' / ' + diag.length + ' 場　　癌症公益選擇：' +
    diag.filter((d) => d.gift === 2).length + ' 全力 / ' + diag.filter((d) => d.gift === 1).length +
    ' 成本價 / ' + diag.filter((d) => d.gift === 0).length + ' 商業定價');
  console.log('  磐石集團資助： ' + diag.filter((d) => d.patron).length + ' / ' + diag.length +
    ' 場　　傳奇科學家平均 ' + (diag.reduce((a, d) => a + d.legends, 0) / diag.length).toFixed(2) + ' 位/場');
  const bk = diag.filter((d) => d.endKey === 'BANKRUPT');
  if (bk.length) console.log('  破產 ' + bk.length + ' 場，平均發生在第 ' +
    (bk.reduce((a, d) => a + d.endTurn, 0) / bk.length).toFixed(1) + ' 季');
  const AC = {};
  for (const d of diag) for (const k of Object.keys(d.acct || {})) AC[k] = (AC[k] || 0) + d.acct[k];
  const LA = {};
  for (const d of diag) for (const lv of Object.keys(d.lvAct || {}))
    for (const k of Object.keys(d.lvAct[lv])) {
      (LA[lv] = LA[lv] || {})[k] = (LA[lv][k] || 0) + d.lvAct[lv][k];
    }
  /* 每一級一行，只印 id；這一批按過的行動各叫什麼，在這一段開頭印一次 */
  console.log('    行動分佈的 id 是哪一個行動（這一批按過的）：');
  for (const one of ACTIONS.filter((act) => Object.values(LA).some((hits) => hits[act.id]))) {
    console.log('      ' + pad(one.id, 11) + one.label);
  }
  for (const lv of Object.keys(LA).sort((a, b) => Number(a) - Number(b))) {
    const t = Object.values(LA[lv]).reduce((a, b) => a + b, 0);
    const top = Object.keys(LA[lv]).sort((a, b) => LA[lv][b] - LA[lv][a]).slice(0, 5)
      .map((k) => k + ' ' + round0(LA[lv][k] / t * 100) + '%').join('  ');
    console.log('    L' + lv + ' 行動分佈：' + top);
  }
  const tq = diag.reduce((a, d) => a + d.qT, 0);
  const LQ = {}, LT = {};
  for (const d of diag) { for (const k of Object.keys(d.lvQ)) LQ[k] = (LQ[k] || 0) + d.lvQ[k];
                          for (const k of Object.keys(d.lvT)) LT[k] = (LT[k] || 0) + d.lvT[k]; }
  console.log('    各級緊繃比例：' + Object.keys(LQ).sort((a, b) => Number(a) - Number(b))
    .map((k) => 'L' + k + ' ' + round0((LT[k] || 0) / LQ[k] * 100) + '%').join('  '));
  console.log('  資金緊繃度： 有 ' + round0(diag.reduce((a, d) => a + d.qTight, 0) / tq * 100) +
    '% 的季度帳上的錢不到一次訓練的 ' + TIGHT_LINE + ' 倍，' +
    round0(diag.reduce((a, d) => a + d.qBroke, 0) / tq * 100) +
    '% 的季度連一次訓練都付不出來');
  console.log('  現金流（每場平均）： ' + Object.keys(AC).sort((a, b) => Math.abs(AC[b]) - Math.abs(AC[a]))
    .map((k) => k + ' ' + (AC[k] >= 0 ? '+' : '') + usd(AC[k] / diag.length)).join('　'));
  console.log('  歷史級金框（新）： 每場平均 ' +
    (diag.reduce((a, d) => a + d.hist, 0) / diag.length).toFixed(2) +
    ' 個（全部 ' + HISTORICS.length + ' 個）　不透明方案 ' + diag.filter((d) => d.opaque).length + ' 場　曙光接觸 ' +
    diag.filter((d) => d.dawn).length + ' 場（共 ' + diag.length + ' 場）');
  const SG = diag.filter((d) => d.united || d.broke);
  console.log('  全球共管： 簽成 ' + SG.length + ' / ' + diag.length + ' 場，平均第 ' +
    (SG.length ? (SG.reduce((a, d) => a + d.uTurn, 0) / SG.length).toFixed(1) : '-') +
    ' 季簽署、之後還有 ' +
    (SG.length ? (SG.reduce((a, d) => a + (d.endTurn - d.uTurn), 0) / SG.length).toFixed(1) : '-') +
    ' 季　　簽成後拿到 ' + endingName('UNITED') +
    SG.filter((d) => d.endKey === 'UNITED').length + ' 場　公約失效 ' +
    diag.filter((d) => d.broke).length + ' 場　不簽 ' + diag.filter((d) => d.refused).length +
    ' 場，其中 ' + endingName('RIVAL_DOOM') +
    diag.filter((d) => d.refused && d.endKey === 'RIVAL_DOOM').length + ' 場');
  console.log('  共管內容量： 談判階段戲每場平均 ' + (diag.reduce((a, d) => a + d.astg, 0) / diag.length).toFixed(2) +
    ' 段（全部 ' + ACCORD_STAGES.length + ' 段）　簽成的場次每場平均演簽後事件 ' +
    (SG.length ? (SG.reduce((a, d) => a + d.pev, 0) / SG.length).toFixed(2) : '-') +
    ' 則（全部 ' + PACT_EVENTS.length + ' 則）　第 41 條啟動 ' + diag.reduce((a, d) => a + d.halts, 0) +
    ' 次（' + diag.filter((d) => d.halts > 0).length + ' 場）　終局履約度 ' +
    (diag.filter((d) => d.united).length
      ? round0(diag.filter((d) => d.united).reduce((a, d) => a + d.pact, 0) / diag.filter((d) => d.united).length)
      : '-'));
  console.log('  每級停留季數： ' + parts.join('  '));
  const avg = (k) => (diag.reduce((a, d) => a + d[k], 0) / diag.length).toFixed(1);
  console.log('  平均終局 能力 ' + avg('cap') + ' / 對齊 ' + avg('align') + ' / 對手最強 ' + avg('rival') +
              ' / 監管 ' + avg('reg') + ' / 民意 ' + avg('mood') +
              ' / 資金 ' + usd(diag.reduce((a, d) => a + d.money, 0) / diag.length) +
              ' / 估值 ' + usd(diag.reduce((a, d) => a + d.val, 0) / diag.length) +
              ' / 董事會 ' + avg('board') + ' / 事故 ' + avg('inc'));
  /* 選擇側寫。它自己就有用（這一批玩家是哪一種人），也是難度對照的原料。 */
  const picks = diag.reduce((a, d) => a + d.picks, 0) / diag.length;
  const actN = diag.reduce((a, d) => a + d.actN, 0) / diag.length;
  console.log('  每場決定： ' + (picks + actN).toFixed(1) + ' 個（事件 ' + picks.toFixed(1) +
    ' / 行動 ' + actN.toFixed(1) + '）');
  console.log('  選擇側寫： ' + traitShare(diag).map((t) => t.n + ' ' + round0(t.pct) + '%').join('　'));
  for (const line of tallyLines(tally, diag.length)) console.log(line);
  return diag;
}
