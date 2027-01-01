/*
 * 測試共用工具。
 *
 * 兩件事要小心，都是這個專案特有的：
 *
 * 1. util.mjs 的 ARGV / AUTO / SIM_N 是在「模組載入的那一刻」就算好的常數。
 *    所以任何需要無人值守模式的測試，都要先 enableAuto() 再 await import。
 *    這也是全部測試一律用動態 import 的原因。
 *
 * 2. 測試載入 src/ 的模組，寫明路徑：await import('../../src/core/util.mjs')。
 *    同一個檔不管從哪一支測試載入，拿到的都是同一份實例；在路徑後面接 ?x=1 這種字就會拿到第二份，
 *    seedRng() 設在其中一份、遊戲跑另一份。
 */
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = new URL('../', import.meta.url).href;
export const SRC = ROOT + 'src/';
export const SRC_DIR = path.join(fileURLToPath(ROOT), 'src');

/**
 * 載入一個 src 模組，給檔名是變數的地方用：一列一個檔名的表（下面的 FX_POOLS 那一種）、
 * 掃整個 src/ 的迴圈、在字串裡寫給子行程跑的程式。檔名寫得出來的，直接 import() 寫明路徑：
 * 看得出這一支測試用了哪一個模組，查哪些匯出沒有人用的工具也才讀得出來。
 *
 * 只給檔名就夠：這裡先把 src/ 整棵樹走過一次，建一張「檔名 → 相對 src/ 的路徑」的索引。
 * 名字裡有 / 就照寫的路徑走（core/util.mjs）。
 *
 * 兩種錯要自己報清楚，不能讓它們變成 import 丟出來的 ERR_MODULE_NOT_FOUND ——
 * 那個訊息在這裡一定是誤導的：
 *   查不到  →  寫「src/ 底下沒有這個檔名」，而不是寫某個拼出來的路徑不存在
 *   撞名    →  兩個資料夾放了同名的檔案，索引只留得下一個。這時候要呼叫端
 *             自己指定資料夾，不是安靜地挑一個回去
 */
const BY_NAME = new Map();
const DUP_NAME = new Set();
for (const rel of srcFiles()) {
  const base = rel.slice(rel.lastIndexOf('/') + 1);
  if (BY_NAME.has(base)) DUP_NAME.add(base);
  else BY_NAME.set(base, rel);
}

export function load(name) {
  if (name.includes('/')) return import(SRC + name);
  if (DUP_NAME.has(name)) {
    throw new Error(`src/ 底下有不只一個 ${name} —— load() 要指定資料夾，例如 core/${name}`);
  }
  const where = BY_NAME.get(name);
  if (!where) throw new Error(`src/ 底下（含子資料夾）找不到 ${name}`);
  return import(SRC + where);
}

/** src/ 底下全部的 .mjs，相對 src/ 的路徑（含子資料夾，一律用 /）。 */
export function srcFiles(dir = SRC_DIR, base = '') {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push(...srcFiles(full, base + name + '/'));
    else if (name.endsWith('.mjs')) out.push(base + name);
  }
  return out.sort();
}

/**
 * 打開無人值守模式。必須在第一次 import util.mjs 之前呼叫 ——
 * AUTO 是 util.mjs 載入時就凍結的常數。
 */
export function enableAuto(n = 1) {
  if (!process.argv.includes('--sim')) process.argv.push('--sim', String(n));
}

/**
 * 固定終端尺寸，讓版面測試不受執行環境影響。
 *
 * 欄數的環境變數叫 COLS，不是 COLUMNS —— util.mjs 的 termCols() 讀的是
 * `colsArg || +process.env.COLS || process.stdout.columns || 80`。
 * 寫錯那一半的時候這個函式只有高度有效，寬度會退回 fallback，
 * 而版面測試不會因此變紅：它只是改成量另一個寬度。
 *
 * 呼叫端在改完之後要自己 syncW() —— screenW 是 export let，
 * 只有 syncW() 會重新指派它。
 */
export function fixTerm(cols = 100, rows = 44) {
  process.env.COLS = String(cols);
  process.env.ROWS = String(rows);
}

/**
 * 造一個「看起來像遊戲中途」的狀態。
 * 用 newGame 當底，而不是手刻物件 —— 手刻的會漏欄位，
 * 然後測試就會在 derive 裡炸掉，而那不是測試想測的東西。
 */
export async function makeState(over = {}) {
  const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../src/state.mjs');
  const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
  const cap = over.cap ?? 40;
  Object.assign(state, {
    cap,
    align: cap * 0.86,
    compute: 34 + cap,
    talent: 62 + cap / 3,
    money: 4e4,
    lastRevenue: 3e3,
    revQ: 3e3,
    trust: 62,
    mood: 48,
    reg: 44,
    stage: 3,
    turn: 20,
    debt: 30,
    incidents: 2,
  }, over);
  return state;
}

/**
 * 跑一場可重現的完整遊戲，回傳結局摘要。需要先 enableAuto()。
 *
 * 遊戲迴圈本身在 sim.mjs 的 playSeeded() —— `--sim` 走的是同一支，
 * 所以 playBatch(300, 1) 與 `node agi-race.mjs --sim 300` 跑的是同一批場次。
 * 這裡再寫一份的話，兩邊會慢慢漂開，而漂開那天不會有測試變紅。
 */
export async function playSeeded(seed) {
  /*
   * registry.mjs 一定要先載入，而且要在 gameLoop 之前。
   * 它是把全部內容接進遊戲的那一根線：事件池、傳奇人物、共管與出口管制
   * 這兩個放在別的模組的行動，都是它 push 進 ACTIONS 的。
   * 少了它遊戲照跑，但跑的是一個內容殘缺的版本 —— 結局分布會完全不一樣。
   * 這種錯誤不會讓測試爆掉，只會讓它安靜地測錯東西。
   */
  await import('../src/registry.mjs');
  const { playSeeded: play } = await import('../src/sim.mjs');
  return play(seed);
}

/** 跑一批連號種子，回傳彙總統計 —— 平衡回歸測試的共用入口。 */
export async function playBatch(n, from = 1) {
  const games = [];
  for (let seed = from; seed < from + n; seed++) games.push(await playSeeded(seed));
  const q = games.reduce((a, g) => a + (g.s.qTotal || 0), 0);
  const tally = {};
  for (const g of games) tally[g.ending] = (tally[g.ending] || 0) + 1;
  return {
    games,
    n: games.length,
    tally,
    pct: (k) => (tally[k] || 0) / games.length * 100,
    avg: (f) => games.reduce((a, g) => a + f(g.s), 0) / games.length,
    tightPct: games.reduce((a, g) => a + (g.s.qTight || 0), 0) / q * 100,
    brokePct: games.reduce((a, g) => a + (g.s.qBroke || 0), 0) / q * 100,
  };
}

/**
 * 平衡基準的十個數字：六項統計與四個結局的佔比，各取兩位。batch 是 playBatch(n, from) 回傳的那一批。
 * tools/balance.mjs 印的、balance.test.mjs 交給一鍵檢查寫進 MAINTENANCE.md 平衡基準那一塊的，都是這一支算的。
 * 傳奇的數量：state.legends 是一個物件，隱藏的那一位另外算。
 */
export function tenNumbers(batch, from) {
  const values = {
    季數: batch.avg((state) => state.qTotal || 0),
    '緊繃%': batch.tightPct,
    '付不出訓練%': batch.brokePct,
    終局能力: batch.avg((state) => state.cap),
    終局對齊: batch.avg((state) => state.align),
    傳奇: batch.avg((state) => Object.keys(state.legends || {}).length + (state.reid ? 1 : 0)),
  };
  for (const key of ['UNITED', 'RIVAL_DOOM', 'ALIGNED', 'BANKRUPT']) values[key] = batch.pct(key);
  const rounded = Object.entries(values).map(([name, value]) => [name, Number(value.toFixed(2))]);
  return { n: batch.n, seed: from, ...Object.fromEntries(rounded) };
}

/* 台北那一格的四個世界（storylines/taipei.mjs 的兩期）：[探針名字的開頭, 蓋在中局狀態上的欄位] */
const TAIPEI_PROBES = [['taipei', {}], ['taipei-p1', { taipeiPhase: 1 }], ['taipei-p2', { taipeiPhase: 2 }],
  ['taipei-declined', { taipeiDeclined: 1 }]];

/** 全部 13 個行動每一層的說明，攤平成 { 行動, 層級, 兩行 }；有第二種形狀的那一項，它的每一層另外成一列。 */
export async function allTagRows() {
  await import('../src/registry.mjs');
  const { ACTIONS } = await import('../src/actions.mjs');
  const { LEVELS } = await import('../src/core/levels.mjs');
  /*
   * 探針就是等級邊界：L0~L9，cap 0..90 每 10 一格。梯子的層釘在同一條線上，
   * 所以讀回來就不會漂 —— 寫死一份的話，改了門檻這裡不會紅，
   * 只會安靜地改成掃別的地方。L10 是 cap 100 一個點，不當一層。
   */
  const CAPS = LEVELS.slice(0, -1).map((_, i) => i * 10);
  /*
   * 側寫那幾句不能用探針掃。says() 在側寫跟層都成立的時候抽一個
   * （拿梯子與 state.turn 雜湊，見 memory.mjs），所以一個固定的探針狀態
   * 只看得到兩份裡的一份 —— 另一份會安靜地從版面契約上掉下去。
   * 改成直接讀梯子掛出來的 marks。分派用的 tag 把子梯子（四條照旗標、開源那一條、台北那四條；
   * 訓練、募資、招募那三項是原本那一條與台北那一條；推出產品是原本那一條與沒推過那一層）放在 ladders 裡。
   */
  const markLines = (fn) => (fn.ladders ? Object.values(fn.ladders) : [fn])
    .flatMap((l) => l.marks || []);
  const rows = [];
  const seen = new Set();
  for (const a of ACTIONS) {
    if (typeof a.tag !== 'function') continue;
    const probes = [];
    /*
     * 梯子不一定掛在能力上。「推動全球共管協議」掛的是 state.accord ——
     * 它的說明本來就是一條談判的敘事弧，照能力掃會掃到七個一模一樣的答案。
     * says() / saysOn() 會在函式上留下 axis，照那一條掃。
     */
    const axis = a.tag.axis || 'cap';
    const rungs = a.tag.tiers || CAPS;
    if (axis !== 'cap') {
      for (const v of rungs.concat([100])) {
        probes.push([axis + ':' + v, await makeState({ cap: 55, [axis]: v, stargate: true, stargate2: true })]);
      }
    } else {
    for (const cap of CAPS) probes.push([String(cap), await makeState({ cap, stargate: true, stargate2: true })]);
    /* 第一期簽了、兆元級還沒來 —— 窗口涵蓋 cap 16~73 */
    for (const cap of CAPS) probes.push(['p1:' + cap, await makeState({ cap, stargate: true })]);
    /*
     * 什麼旗標都還沒有 —— 這是每個玩家的第一季，而且會持續十季。
     * 這一段要掃，不然「選單在星際之門出現之前就先寫星際之門」這種
     * 說明跟旗標對不上的文案，梯子測試會整段錯過。
     */
    for (const cap of CAPS) probes.push(['solo:' + cap, await makeState({ cap })]);
    /* 拒絕星際之門是 10% 的場次會走到的另一條梯子，也要掃 */
    for (const cap of CAPS) probes.push(['declined:' + cap, await makeState({ cap, stargateDeclined: true })]);
    /* 開源那一格：擴建算力叢集的說明照開局換成它自己那一條（不看旗標），別的探針都是車庫，掃不到 */
    for (const cap of CAPS) probes.push(['hangzhou:' + cap, await makeState({ cap, origin: 'hangzhou' })]);
    /* 台北那一格：算力說明照自己的兩期分四條，訓練與募資第 0～1 級、招募證明之前讀台北那一條；別的探針都掃不到 */
    for (const [key, over] of TAIPEI_PROBES) {
      for (const cap of CAPS) probes.push([key + ':' + cap, await makeState({ cap, origin: 'taipei', ...over })]);
    }
    /* 推出產品按過一次的局：那一項沒推過整條讀同一層（DEPLOY_NEVER），按過一次起才走能力梯子；別的探針都是沒推過 */
    for (const cap of CAPS) probes.push(['deployed:' + cap, await makeState({ cap, acts: { deploy: 1 } })]);
    }
    for (const [tier, st] of probes) {
      const tag = a.tag(st);
      const lines = Array.isArray(tag) ? tag : [tag];
      const key = a.id + '|' + lines.join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ action: a.id, label: a.label, tier, lines });
    }
    for (const [k, , lines] of markLines(a.tag)) {
      const key = a.id + '|' + lines.join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ action: a.id, label: a.label, tier: 'mark:' + k, lines });
    }
    /*
     * 同一個 id 的第二種形狀（second：when、label、hint、tag，選單走 actions.mjs 的 shapeOf）：
     * 它的說明只有 when 成立的狀態讀得到，上面那些探針一個都不成立，所以另外用 treatySigned 為真的探針
     * 每一級掃一次。列的 label 是 second.label、action 是那一項的 id、tier 以 second: 開頭。
     */
    if (!a.second) continue;
    for (const cap of CAPS) {
      const tag = a.second.tag(await makeState({ cap, treatySigned: true }));
      const lines = Array.isArray(tag) ? tag : [tag];
      const key = a.id + ':second|' + lines.join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ action: a.id, label: a.second.label, tier: 'second:' + cap, lines });
    }
  }
  return rows;
}

/*
 * ── fx 的對帳底座 ──────────────────────────────────────────────────────────
 *
 * 每一個效果都有兩份表述：一份是 fx 真正改的 state，一份是印在結算與時間線上
 * 的那句話。有兩條契約在比對這兩份（數字對不對、遞減的那一筆有沒有寫出來），
 * 所以「哪些池子、怎麼取出 fx、怎麼跑」放在這裡讓兩邊共用 ——
 * 池子表只有一份，新內容接上 registry 之後兩條契約同時檢查得到。
 */

/** 結算句裡的欄位名 → state 的欄位。金額寫成 $NNM，其餘是純數字。 */
export const FX_FIELDS = [
  ['資金', 'money', true],
  ['公眾信任', 'trust', false],
  ['全球監管', 'reg', false],
  ['安全債', 'debt', false],
  ['董事會信心', 'board', false],
  ['人才', 'talent', false],
  ['算力', 'compute', false],
  ['對齊', 'align', false],
  ['能力', 'cap', false],
  ['爭議決策', 'sins', false],
  ['未爆彈', 'coverups', false],
  ['事故紀錄', 'incidents', false],
];

/*
 * 內容池。registry.mjs 把七個 followup 池都 Object.assign 進 CHAIN_FOLLOWUPS，
 * 所以掃那一個就等於掃全部 —— 前提是 registry 已經載入（allFxSources 第一行）。
 *
 * shape 寫的是「這一筆的 fx 藏在哪」：
 *   flat      物件自己身上一個 fx
 *   opts      自己一個，外加 opts[] 每個選項一個
 *   milestone 自己沒有，good 與 bad 各一個
 *   origin    以開局為鍵的表：值是那一格的頁陣列，每一頁一個 fx（opensource.mjs 的 COMMUNITY）
 */
const FX_POOLS = [
  ['event-pack-1.mjs', 'MINOR', 'opts'],
  ['event-pack-1.mjs', 'CHAINS', 'opts'],
  ['followups.mjs', 'CHAIN_FOLLOWUPS', 'opts'],
  ['event-pack-2.mjs', 'MINOR_EXTRA2', 'opts'],
  ['event-pack-3.mjs', 'MINOR_EXTRA3', 'opts'],
  ['event-pack-4.mjs', 'MINOR_EXTRA4', 'opts'],
  ['events/rival-events.mjs', 'RIVAL_EVENTS', 'opts'],
  ['events/rival-events.mjs', 'RIVAL_VISITS', 'opts'],
  ['historics-1.mjs', 'HISTORICS', 'flat'],
  ['historics-2.mjs', 'HISTORICS_EXTRA', 'flat'],
  ['fate.mjs', 'GIFT_CHAINS', 'opts'],
  ['legends.mjs', 'LEGENDS', 'flat'],
  ['legends-extra.mjs', 'LEGENDS_EXTRA', 'flat'],
  ['real-people.mjs', 'REAL_LEGENDS', 'flat'],
  ['secret.mjs', 'SECRETS', 'flat'],
  ['accord.mjs', 'PACT_EVENTS', 'opts'],
  ['accord.mjs', 'TALK_EVENTS', 'opts'],
  ['accord.mjs', 'ACCORD_STAGES', 'flat'],
  ['oracle.mjs', 'ORACLE', 'flat'],
  ['opensource.mjs', 'COMMUNITY', 'origin'],
  ['milestones.mjs', 'MILESTONES', 'milestone'],
  ['opinion.mjs', 'PUBLIC_EVENTS', 'flat'],
  ['opinion.mjs', 'STAGE_EVENTS', 'flat'],
];

/** 一筆內容 → 它身上所有的 { where, fx }。 */
function harvestFx(tag, key, item, shape) {
  const out = [];
  const at = (suffix, fx) => { if (typeof fx === 'function') out.push({ where: `${tag}#${key}${suffix}`, fx }); };
  if (!item || typeof item !== 'object') return out;
  at('', item.fx);
  if (shape === 'opts') for (const [j, o] of (item.opts || []).entries()) at(`.opts[${j}]`, o && o.fx);
  if (shape === 'milestone') for (const k of ['good', 'bad']) at(`.${k}`, item[k] && item[k].fx);
  if (shape === 'origin') for (const [j, page] of (Array.isArray(item) ? item : []).entries()) at(`[${j}]`, page && page.fx);
  return out;
}

/**
 * 全部內容池裡的 { where, fx }，外加「沒有匯出、因此被安靜跳過」的池子名單。
 * 掃描會跳過沒匯出的池子而且不報錯，所以 missing 要被斷言，不能只是印出來。
 */
export async function allFxSources() {
  await import('../src/registry.mjs');
  const sources = [];
  const missing = [];
  for (const [mod, name, shape] of FX_POOLS) {
    const pool = (await load(mod))[name];
    if (!pool) { missing.push(mod + ' 的 ' + name); continue; }
    for (const [key, item] of Array.isArray(pool) ? pool.entries() : Object.entries(pool)) {
      sources.push(...harvestFx(name, key, item, shape));
    }
  }
  return { sources, missing };
}

/**
 * 跑一次 fx，回傳 { txt, delta, before }。
 * fx 有兩種寫法：里程碑用 say() 寫進 state.log，其餘直接回傳字串。
 * 下固定種子 —— 有些效果會擲骰，不固定的話呼叫端的測試自己會閃。
 */
export async function runFx(fx) {
  const { strip, seedRng, unseedRng } = await import('../src/core/util.mjs');
  /*
   * alignSeen、riskSeen 開著：對齊與安全債的結算句各有自己的閘門（align-reveal、debt-before-reveal）。
   * 關著跑的話，這個底座上的每一條都會安靜地少掃結算句裡一百多個對齊的數字，安全債的數字也一樣。
   */
  const state = await makeState({
    cap: 50, money: 5e4, trust: 60, reg: 45, debt: 30, talent: 40, align: 45, alignSeen: true, riskSeen: true,
  });
  const keys = FX_FIELDS.map(([, k]) => k);
  const before = {};
  for (const k of keys) before[k] = state[k];
  state.log = [];
  seedRng(7);
  let ret;
  try { ret = fx(state, {}); } finally { unseedRng(); }
  const txt = strip([typeof ret === 'string' ? ret : '', ...state.log].join('\n'));
  const delta = {};
  for (const k of keys) delta[k] = state[k] - before[k];
  return { txt, delta, before };
}

/**
 * 從結算句裡讀出每一個「欄位 ±數字」。`end` 是數字後面那一格 ——
 * 註記就接在那裡，所以呼叫端要看註記在不在，從這裡切下去。
 *
 * 排掉「每季安全債 -4」這種**每季的被動**：它描述的是之後每一季會發生的事，
 * 不是這一刻的差額，拿去跟當下的 delta 比一定對不上。
 */
export function claimsOf(txt) {
  const out = [];
  for (const [label, key, money] of FX_FIELDS) {
    const re = new RegExp(label + '\\s*([+-])\\s*' + (money ? '\\$' : '') + '(\\d+(?:\\.\\d+)?)', 'g');
    for (const m of txt.matchAll(re)) {
      if (/每季|每回合|每一季/.test(txt.slice(Math.max(0, m.index - 4), m.index))) continue;
      out.push({ label, key, value: (m[1] === '-' ? -1 : 1) * Number(m[2]), end: m.index + m[0].length });
    }
  }
  return out;
}

/*
 * 逐檔記帳的棘輪。記帳是 test/contract/ratchet-counts.json，一條棘輪一份「檔 → 幾處」，鍵是那一條棘輪的名字
 * （棘輪不編號，名字寫的就是它數什麼，例如「名字超過 60 字的測試」）；hits 是實測的每一處 { file, line, what }。
 * 每一支的實測要恰好等於記的：多了列那一支的每一處，少了印出那一支要收到幾 ——
 * 只記一個總數的話，一處從這一支搬到那一支照樣是綠的，多了的時候也點不到是哪一支。
 * 鍵不對的兩種也寫出來：記帳最上層沒有這個名字（名字寫錯了，或棘輪改了名字、記帳沒跟著改），那一份整份當 0；
 * 記帳底下的檔路徑指到已經不在的檔（搬走、改名、刪掉，或路徑寫錯了），而實測多出一支記帳沒有的 ——
 * 多半是搬了檔、鍵沒跟著換，訊息寫把哪一個舊鍵改成哪一個新路徑。
 * 印一行「棘輪「名字」上限 N 實測 N」（各支加起來）；回傳不一樣的地方寫成的訊息，都一樣回空字串。
 */
export const COUNTS = 'test/contract/ratchet-counts.json';
export function countsByFile(t, name, hits) {
  const LF = String.fromCharCode(10);
  const rootDir = fileURLToPath(ROOT);
  const all = JSON.parse(fs.readFileSync(path.join(rootDir, COUNTS), 'utf8'));
  const named = Object.hasOwn(all, name);
  const kept = Object.assign(Object.create(null), named ? all[name] : {});
  const got = Object.create(null);
  for (const hit of hits) got[hit.file] = (got[hit.file] || 0) + 1;
  t.diagnostic('棘輪「' + name + '」上限 ' + Object.values(kept).reduce((a, b) => a + b, 0) + ' 實測 ' + hits.length);
  /* 記帳裡指到已經不在的檔的鍵，與實測有、記帳沒有的檔：兩邊各一支、數一樣，多半是同一支搬了 */
  const gone = Object.keys(kept).filter((file) => !fs.existsSync(path.join(rootDir, file))).sort();
  const fresh = Object.keys(got).filter((file) => !Object.hasOwn(kept, file)).sort();
  const pairOf = (file, pool, count) => {
    const same = pool.filter((one) => one !== file && count(one) === count(file));
    return same.length === 1 ? same[0] : '';
  };
  const heads = [];
  const lines = [];
  for (const file of [...new Set([...Object.keys(kept), ...Object.keys(got)])].sort()) {
    const was = kept[file] || 0;
    const now = got[file] || 0;
    if (now === was && now) continue;
    heads.push(file + ' 記 ' + was + ' 處、實測 ' + now + ' 處');
    if (now > was) {
      lines.push('多了 ' + file + '：記 ' + was + ' 處、實測 ' + now + ' 處，那一支的每一處：');
      for (const hit of hits.filter((one) => one.file === file).sort((a, b) => a.line - b.line)) {
        lines.push('  ' + hit.file + ':' + hit.line + '  ' + hit.what);
      }
      if (named && !was && gone.length) {
        const old = pairOf(file, gone, (one) => (one === file ? now : kept[one]));
        lines.push('  記帳沒有這一支。要是它是從別處搬來或改名來的，把記帳「' + name + '」底下舊路徑的鍵改成「' + file + '」、數照實測'
          + (old ? '：記的數一樣、檔已經不在的是「' + old + '」' : '；記帳裡指到不在的檔的鍵有 ' + gone.map((one) => '「' + one + '」').join('、')));
      }
    } else if (gone.includes(file)) {
      const moved = pairOf(file, fresh, (one) => (one === file ? was : got[one]));
      lines.push('少了 ' + file + '：這一支已經不在（記 ' + was + ' 處），記帳的鍵是舊路徑或寫錯了。'
        + (moved ? '搬成了「' + moved + '」的話，把鍵改成它；' : '搬了或改名的話，把鍵改成新路徑；')
        + '真的刪掉了，把記帳「' + name + '」底下的「' + file + '」那一列刪掉');
    } else lines.push('少了 ' + file + '：記 ' + was + ' 處、實測 ' + now + ' 處。把記帳「' + name + '」底下的「' + file + '」' + (now ? '收到 ' + now : '那一列刪掉'));
  }
  if (!heads.length) return '';
  const key = !named ? '；記帳最上層沒有「' + name + '」這一份，整份當 0（鍵寫錯了，或棘輪改了名字、記帳沒跟著改）'
    : gone.length && fresh.length ? '；記帳有 ' + gone.length + ' 個鍵指到已經不在的檔，多半是搬了檔、鍵沒跟著換' : '';
  return name + '（每一支只准變少）跟記帳不一樣：' + heads.slice(0, 3).join('、') + (heads.length > 3 ? ' 等 ' + heads.length + ' 支' : '') + key
    + LF + '（記帳在 ' + COUNTS + ' 的「' + name + '」底下：多了的改掉；少了的把那一支記的收下來，不收，修掉的那幾處會在餘裕裡悄悄長回來）'
    + (named ? '' : LF + '  記帳最上層現在有：' + Object.keys(all).map((one) => '「' + one + '」').join('、')
      + '。名字跟這一條交給 countsByFile 的「' + name + '」一字不差才找得到')
    + LF + '  ' + lines.join(LF + '  ');
}

/*
 * ── 掃很多處、把違規列成清單的測試，紅的時候怎麼印 ─────────────────────────
 *
 * 呼叫端寫 assert.equal(bad.length, 0, report(標題, bad))：bad 是只往裡面加的陣列（const bad = []; 之後只 push），
 * 空的才過，跟比整個陣列等價；比長度、不比陣列，node 就不會在訊息後面把整張清單再印一次。
 * 為什麼：同一處壞了，整場掃的清單會列出幾十、幾百條長得一樣的；先看歸成哪幾種，才分得出是一處壞了還是到處都壞。
 * 印出來的：第一行「標題（N 條）：」，十條以內接著一條一行；超過十條先印「哪裡不對：」「在哪裡：」兩行
 * （各寫歸成哪幾種、各幾條；在哪裡那一行的數字是那幾條實際的數，一個就印它、幾個印最小～最大），
 * 再列前十條與「…另 N 條」。
 */
/* 一張清單最多列幾條；歸類的時候最多印幾種 */
const LIST_MAX = 10;
const KIND_MAX = 5;
/* 數字換成 N、連著的空白收成一格：只差在數字與對齊的算同一種。接在英文名字後面的數字是名字的一部分，不換 */
const NUM = /(?<![A-Za-z_0-9])[0-9]+(?:[.][0-9]+)?/g;
const shapeOf = (text, as = 'N') => text.replace(NUM, as).replace(/ {2,}/g, ' ');
/* 一批字歸成幾種、各幾條，多的排前面；細的分法超過 KIND_MAX 種就改用粗的，還是超過只寫前幾種 */
function tally(fine, coarse) {
  const kinds = new Set(fine).size <= KIND_MAX ? fine : coarse;
  const seen = new Map();
  for (const kind of kinds) seen.set(kind, (seen.get(kind) || 0) + 1);
  const most = [...seen].sort((one, other) => other[1] - one[1]);
  return most.slice(0, KIND_MAX).map(([kind, times]) => kind + '（' + times + ' 條）').join('、')
    + (most.length > KIND_MAX ? '、另 ' + (most.length - KIND_MAX) + ' 種' : '');
}
/* 在哪裡那一行先把數字換成這個記號（位置裡不會有這個字元），印的時候再把那幾條實際的數填回去 */
const MARK = String.fromCharCode(1);
/* 同一個記號底下那幾條實際的數：只有一個就印它，不只一個印最小到最大 */
function span(values) {
  const nums = [...new Set(values.map(Number))].sort((one, other) => one - other);
  return nums.length === 1 ? String(nums[0]) : nums[0] + '～' + nums[nums.length - 1];
}
/* 位置的第一個詞：切在第一個空白或第一個開括號（全形、半形）之前，括號裡的不算另一個詞；切出來是空的就用整個位置 */
const firstWord = (place) => place.split(/[ （(]/)[0] || place;
/*
 * 在哪裡：先看整個位置，種類太多就只看第一個詞；最多印 KIND_MAX 個，其餘的寫還有幾個位置、共幾條。
 * 歸類照樣把數字當成一樣，印的時候填回那幾條實際的數、不印 N：行號、欄數、種子要印出來才看得出是哪幾個。
 */
function placesOf(places) {
  const fine = places.map((place) => shapeOf(place, MARK));
  const kinds = new Set(fine).size <= KIND_MAX ? fine : fine.map(firstWord);
  const seen = new Map();
  kinds.forEach((kind, at) => {
    const one = seen.get(kind) || { times: 0, nums: [] };
    one.times++;
    one.nums.push(places[at].match(NUM) || []);
    seen.set(kind, one);
  });
  const most = [...seen].sort((one, other) => other[1].times - one[1].times);
  const shown = most.slice(0, KIND_MAX);
  const rest = most.slice(KIND_MAX);
  const fill = (kind, nums) => kind.split(MARK)
    .map((piece, i) => (i ? span(nums.map((one) => one[i - 1])) : '') + piece).join('');
  const restTimes = rest.reduce((sum, [, one]) => sum + one.times, 0);
  return '在哪裡：' + shown.map(([kind, one]) => fill(kind, one.nums) + '（' + one.times + ' 條）').join('、')
    + (rest.length ? '、另 ' + rest.length + ' 個位置（' + restTimes + ' 條）' : '');
}
/*
 * 失敗訊息：違規的每一條一行，最多列 LIST_MAX 條；列不完的時候，清單前面先寫這一批歸成哪幾種。
 * 一條的樣子是「位置：哪裡不對：印了什麼」，第一個全形冒號之前是位置；只差在數字與對齊的算同一種。
 * 哪裡不對：先連印了什麼一起分，種類太多就只看「哪裡不對」那一段，數字印成 N。在哪裡那一行見 placesOf。
 */
export function report(title, bad) {
  const head = title + '（' + bad.length + ' 條）：';
  if (bad.length <= LIST_MAX) return head + '\n  ' + bad.join('\n  ');
  const cut = bad.map((line) => shapeOf(String(line)).split('：'));
  const wrong = tally(cut.map((part) => part.slice(1).join('：') || part[0]), cut.map((part) => part[1] || part[0]));
  return head + '\n  哪裡不對：' + wrong + '\n  ' + placesOf(bad.map((line) => String(line).split('：')[0]))
    + '\n  前 ' + LIST_MAX + ' 條：\n  ' + bad.slice(0, LIST_MAX).join('\n  ')
    + '\n  …另 ' + (bad.length - LIST_MAX) + ' 條';
}
