import { ACTIONS } from './actions.mjs';
import { levelOf, LEVELS } from './core/levels.mjs';
import { bodyRows, C, displayWidth, fit, pad, padL, rule, screenW } from './core/util.mjs';
import { strip, syncW, titleRule, wrap, wrapRows } from './core/util.mjs';
import { GAIN_DECAY_KNEE, TEMPO_PTS } from './derive.mjs';
import { MARK_FLOOR } from './memory.mjs';
import { MILESTONES } from './milestones.mjs';
import { TAKEOFF } from './storylines/takeoff.mjs';

/* ═══════════ 能力軸的對照表（`node agi-race.mjs --levels`）═══════════
 *
 * cap 這根軸被七個系統各切了一次，切法全不一樣，而且**沒有任何一個檔案
 * import 另一個的切點**。要回答「L7 到底代表什麼」，得同時打開八個檔案 ——
 * 而在那八個檔案裡，它各自都說得通。坑就活在那個縫裡。
 *
 * **這個檔案不搬任何資料。** 那七份切點各自都待在正確的地方（里程碑就該放在
 * milestones.mjs，跟它的兩頁內容放在一起），搬過去只會讓每一個單獨的問題變貴。
 * 缺的從來不是結構，是視圖 —— 所以這裡只做一件事：把七份切點讀回來，
 * 排在同一根軸上。
 *
 * 讀回來，不是另寫一份。說明梯子的層是從 ACTIONS 自己存著的 tag.tiers 撈的，
 * 節奏曲線就是 TEMPO_PTS 本身，起飛就是 TAKEOFF。另寫一份的話這張表會在
 * 第一次有人改門檻的時候變成謊話，而那正是它要解決的病。
 *
 * 產表的邏輯與輸出格式是分開的：capMarks() / capLevels() / capIssues() 是資料，
 * capAxisLines() 只是它的一種輸出格式，test/contract/cap-axis.test.mjs 是另一種。
 */

/** 七套切法。`col` 是它在表上佔哪一欄（最後三套共用「其他」，跟里程碑印在同一欄）。 */
export const CAP_SYSTEMS = [
  { key: 'level',   name: '能力等級',     col: 'level' },
  { key: 'says',    name: '說明梯子',     col: 'says' },
  { key: 'tempo',   name: '節奏曲線',     col: 'tempo' },
  { key: 'ms',      name: '能力里程碑',   col: 'ms' },
  { key: 'takeoff', name: '起飛門檻',     col: 'other' },
  { key: 'dim',     name: '成本曲線轉折', col: 'other' },
  { key: 'mark',    name: '側寫地板',     col: 'other' },
];
const SYS = Object.fromEntries(CAP_SYSTEMS.map((system) => [system.key, system]));

/**
 * 能力軸上所有的切點，照 cap 排好。
 * 每一筆是 { at, key, name, col, from, text, title }，`from` 是它寫在哪一個檔案 ——
 * 那一欄就是「追蹤成本」這個問題的答案。只有里程碑有 title：text 是它的鍵，title 是好的那一版的標題。
 */
export function capMarks() {
  const rows = [];
  const add = (at, key, from, text, title = '') =>
    rows.push({ at, key, name: SYS[key].name, col: SYS[key].col, from, text, title, seq: rows.length });

  LEVELS.forEach((level, i) => add(i * 10, 'level', 'core/levels.mjs', level.n));

  /* 說明梯子：不另寫一份門檻，直接讀行動自己存著的那一份。says() 會在函式上留下
     axis 與 tiers；算力那一條的 tiers 是手掛的（四條旗標子梯子的聯集），
     saysOn() 掛的是別條進度條（不算）。 */
  const rungs = new Set();
  for (const action of ACTIONS) {
    if (typeof action.tag === 'function' && action.tag.axis === 'cap' && action.tag.tiers) {
      for (const tier of action.tag.tiers) rungs.add(tier);
    }
  }
  [...rungs].sort((left, right) => left - right)
    .forEach((at, i) => add(at, 'says', 'memory.mjs', '第 ' + (i + 1) + ' 層'));

  for (const [at, factor] of TEMPO_PTS) add(at, 'tempo', 'derive.mjs', factor.toFixed(2));

  for (const milestone of MILESTONES) add(milestone.at, 'ms', 'milestones.mjs', milestone.key, milestone.good.title);

  add(TAKEOFF, 'takeoff', 'takeoff.mjs', '起飛：安全債開始累，能力增益還幾乎是 0');
  add(GAIN_DECAY_KNEE, 'dim', 'derive.mjs', '成本曲線轉折：每 40 點減半 → 每 26 點');
  add(MARK_FLOOR, 'mark', 'memory.mjs', '側寫從這裡開始蓋得掉說明梯子');

  return rows.sort((left, right) => left.at - right.at || left.seq - right.seq);
}

/** 同一個 cap 上的切點併成一列。 */
function capRows() {
  const rows = [];
  for (const mark of capMarks()) {
    const last = rows[rows.length - 1];
    if (last && last.at === mark.at) last.marks.push(mark);
    else rows.push({ at: mark.at, lv: levelOf(mark.at), marks: [mark] });
  }
  return rows;
}

/** 照等級分組。回歸測試從這一份讀「這一級上有什麼」。 */
export function capLevels() {
  const marks = capMarks();
  return LEVELS.map((level, i) => ({
    lv: i,
    lo: i * 10,
    hi: i === LEVELS.length - 1 ? 100 : i * 10 + 9,
    name: level.n,
    desc: level.d,
    marks: marks.filter((mark) => levelOf(mark.at) === i),
  }));
}

/**
 * 七種切法之間的對帳。
 *
 * 這裡**只報告，不修**。七份資料各自都說得通，所以「衝突」不是任何一份寫錯了，
 * 是它們湊在一起之後玩家會經歷到的東西 —— 那是下一階段的材料。
 */
export function capIssues() {
  const issues = [];
  const levels = capLevels();
  const marks = capMarks();
  const has = (level, k) => level.marks.some((mark) => mark.key === k);

  /* 1. 跨過去的時候什麼都沒發生的等級 */
  const noMs = levels.filter((level) => !has(level, 'ms'));
  const noSays = levels.filter((level) => !has(level, 'says'));
  if (noMs.length) {
    issues.push({ kind: 'empty',
      text: '沒有任何里程碑：' + noMs.map((level) => 'L' + level.lv).join(' ') });
  }
  if (noSays.length) {
    issues.push({ kind: 'empty',
      text: '沒有自己那一層說明：' + noSays.map((level) => 'L' + level.lv).join(' ') });
  }

  /* 2. 好幾套系統釘在同一個 cap。那多半是刻意的，但它是隱性的合約 ——
        沒有任何一個檔案 import 另一個的切點，所以只動一邊不會有人抗議。 */
  for (const row of capRows()) {
    const keys = [...new Set(row.marks.map((mark) => mark.key))];
    if (keys.length < 2) continue;
    issues.push({ kind: 'pinned',
      text: padL(String(row.at), 4) + '　' + keys.map((k) => SYS[k].name).join('·') });
  }

  /* 3. 差一點點就對齊的切點：玩家在同一季連看兩頁，而兩邊都沒有讀對方的切點 */
  for (const mark of marks) {
    if (mark.key === 'level' || mark.at > 100) continue;
    const lv = Math.round(mark.at / 10);
    const offset = mark.at - lv * 10;
    if (offset === 0 || Math.abs(offset) > 1) continue;
    issues.push({ kind: 'adjacent', text: padL(String(mark.at), 4) + '　' + mark.name +
      '（' + (mark.text + ' ' + mark.title).trim() + '）差 ' + Math.abs(offset) + ' 點就是 L' + lv });
  }

  /* 4. 節奏曲線的急轉彎，以及它落在哪一級 */
  for (let i = 1; i < TEMPO_PTS.length; i++) {
    const [a0, a1] = TEMPO_PTS[i - 1], [b0, b1] = TEMPO_PTS[i];
    const span = b0 - a0;
    if (!span || Math.abs(b1 - a1) / span < 0.05) continue;
    issues.push({ kind: 'tempo', text: padL(a0 + '→' + b0, 8) + '　' + a1.toFixed(2) +
      ' 變成 ' + b1.toFixed(2) + '（L' + levelOf(a0) + ' → L' + levelOf(b0) + '）' });
  }

  return issues;
}

/** 對帳的四種發現，各自一句話解釋為什麼它值得看。 */
export const CAP_ISSUE_KINDS = [
  ['empty',
    '跨進去什麼都不會發生的等級 —— 升級那一頁之外沒有任何內容，' +
    '而行動選單上印的還是上一級那兩句'],
  ['pinned',
    '釘在同一個能力值上的切點 —— 這是隱性合約：' +
    '沒有任何一個檔案 import 另一個的切點，所以只動一邊不會有人抗議'],
  ['adjacent',
    '差一點點就對齊的切點 —— 玩家會在同一季連看兩頁，而兩邊都沒有讀對方的切點'],
  ['tempo',
    '節奏曲線的急轉彎 —— 它決定「每一級停留多久」，轉彎落在哪一級要對得上'],
];

/* ── 輸出格式之一：印成一張表 ─────────────────────────────── */

const COLW = { says: 5, tempo: 6, ms: 12 };

/**
 * 一個 cap 值的那一列。里程碑（鍵、標題）與「其他」共用最後一欄，那一欄用掉剩下的寬度。
 *
 * 只有等級邊界本身的列不畫 —— 那件事等級的標題行已經印過了，
 * 留著會變成一排空欄，把真正有東西的那幾列淹掉。
 */
function rowLine(row) {
  const of = (k) => row.marks.filter((mark) => mark.col === k);
  const cells = [
    [C.Cyn,
      of('says').map((mark) => '梯' + mark.text.replace(/[^0-9]/g, '')).join(''),
      COLW.says],
    [C.gray,
      of('tempo').map((mark) => mark.text).join(''),
      COLW.tempo],
    [of('ms').length ? C.Grn : C.Yel,
      [...of('ms').map((mark) => pad(mark.text, COLW.ms) + mark.title),
        ...of('other').map((mark) => mark.text)].join('；'),
      0],
  ];
  if (cells.every(([, text]) => !text)) return null;
  let last = cells.length - 1;
  while (!cells[last][1]) last--;
  let line = padL(String(row.at), 4) + ' ';
  let used = 7;   // 數字那一欄 5 欄，加上印的時候縮排的兩格
  for (let i = 0; i <= last; i++) {
    const [col, txt, width] = cells[i];
    const room = width || Math.max(8, screenW - used);
    line += col + (i === last ? fit(txt, room) : pad(fit(txt, room), room)) + C.reset;
    used += room;
  }
  return line;
}

/* 一條發現印成幾行：帶標題的那幾條比窄的版面寬，折行。wrap() 丟掉行首的半形空白，所以先量下來、每一行補回去 */
function issueLines(text) {
  const lead = ' '.repeat(5 + text.length - text.trimStart().length);
  return wrapRows(text, screenW - lead.length, lead);
}

/** 整張對照表，一行一個字串（不含色碼就是純文字）。 */
export function capAxisLines() {
  syncW();
  const lines = [];
  const rows = capRows();
  lines.push('');
  lines.push(titleRule('能力軸對照表　能力 0 ~ 100 上所有的門檻'));
  lines.push('');
  lines.push(...bodyRows(['七個系統各自在這根軸上切過一刀，切法都不一樣，而且沒有任何一個檔案 ' +
    'import 另一個的切點。這張表是它們唯一的對照 —— 資料沒有搬家，只是被排到了一起。'], C.gray));
  lines.push('');
  lines.push(...bodyRows([CAP_SYSTEMS.map((system) => system.name).join(' · ')], C.gray));
  lines.push('');
  const head = '  ' + padL('能力', 4) + ' ' + pad('梯子', COLW.says) + pad('節奏', COLW.tempo);
  const gap = displayWidth(head);
  wrap('里程碑（鍵、好的那一版的標題）或其他', screenW - gap)
    .forEach((row, i) => lines.push((i ? ' '.repeat(gap) : head) + row));   // 窄的版面一行放不下，折到第二行
  for (const lv of capLevels()) {
    lines.push(rule('─'));
    lines.push(' ' + C.bold + C.Wht + lv.name + C.reset + C.gray + '　能力 ' + lv.lo + '~' + lv.hi + C.reset);
    lines.push(...wrapRows(lv.desc, screenW - 8, '    ', C.gray));
    const mine = rows.filter((row) => levelOf(row.at) === lv.lv).map(rowLine).filter(Boolean);
    if (!mine.length) lines.push('  ' + C.gray + '     這一級上沒有任何門檻' + C.reset);
    for (const line of mine) lines.push('  ' + line);
  }
  lines.push(rule('─'));
  lines.push('');
  lines.push(' ' + C.bold + '七種切法之間的對帳' + C.reset);
  lines.push(...bodyRows(['這裡只報告，不修。七份資料各自都說得通 —— ' +
    '衝突是它們湊在一起之後玩家會經歷到的東西。'], C.gray));
  const issues = capIssues();
  for (const [kind, why] of CAP_ISSUE_KINDS) {
    const mine = issues.filter((i) => i.kind === kind);
    if (!mine.length) continue;
    lines.push('');
    lines.push(...wrapRows(why, screenW - 6, '  ', C.Yel));
    for (const i of mine) lines.push(...issueLines(i.text));
  }
  lines.push('');
  return lines;
}

/** `--levels` 的進入點。 */
export function runLevels() {
  for (const line of capAxisLines()) console.log(line);
  const bad = capAxisLines().filter((line) => displayWidth(strip(line)) > screenW);
  if (bad.length) console.log('  ✗ 有 ' + bad.length + ' 行超出版面寬度 ' + screenW);
}
