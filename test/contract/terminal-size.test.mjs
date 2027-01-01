import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ROOT, fixTerm } from '../helpers.mjs';

/*
 * 建議的終端大小：說明頁 terminal 那一段與 README 那一句寫的欄數與列數，
 * 是全遊戲不裁不折的最小值（rules.mjs 的 TERM_SIZE）。
 *
 *   Z1  兩句寫的就是 TERM_SIZE 那兩個數；欄數是版面寬度到頂（screenW 96）的那一個，少一欄就窄一欄；
 *       --audit 在那個欄數一行都不超寬；列數是全開 14 項的行動選單、最滿的儀表板一行都不丟的最小值，少一列就丟一行
 *
 * 量法：寬度看 syncW 的上限與 --audit；高度看 header 的預算。--audit 沒印到超寬的行數時，紅的那一行寫它停在哪裡。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { RULE_SECTIONS, TERM_SIZE } = await import('../../src/rules.mjs');
const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../../src/state.mjs');
const { header } = await import('../../src/dashboard.mjs');
const { clampAll } = await import('../../src/derive.mjs');
const { ACT_TAG_ROWS } = await import('../../src/actions.mjs');
const { actionItems } = await import('../../src/loop.mjs');
const { ROSTER } = await import('../../src/roster.mjs');
const README = fs.readFileSync(fileURLToPath(new URL('README.md', ROOT)), 'utf8');

/* 最滿的一份儀表板：起飛之後、四家都在、曙光揭露、共管推過、五位研究員、Dean 虹吸（近況五行）、磐石 */
function heaviest() {
  const s = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
  Object.assign(s, { cap: 76, align: 60, compute: 120, talent: 90, money: 4e5, lastRevenue: 3e4, revQ: 3e4, licQ: 3e4, trust: 62, mood: 48,
    reg: 66, stage: 5, turn: 40, debt: 30, incidents: 3, coverups: 1, alignSeen: true, riskSeen: true, accord: 74,
    takeoff: true, takeoffQ: 3, safetyTech: 4, deanSiphon: true, patron: true });
  s.dawn.revealed = true;
  s.dawn.cap = 70;
  s.staff = ROSTER.slice(0, 5).map((member) => ({ ...member }));
  s.deanQuip = { said: '先量，再改。', from: '週會' };
  clampAll(s);
  return s;
}

/* rows 列的終端，全開 14 項的行動選單：儀表板畫了幾行、整幀幾行 */
function menuAt(state, rows) {
  const items = actionItems(state);
  while (items.length < 14) items.splice(items.length - 1, 0, { label: '佔一格', value: 'pad' + items.length });
  process.env.ROWS = String(rows);
  U.syncW();
  try {
    const budget = T.menuBudget(items.length, true, ACT_TAG_ROWS);
    const head = header(state, budget).length;
    const frame = T.menuLines({ compact: true, titleOptional: true, header: () => header(state, budget), title: 'x', desc: ['y'] }, items, 0).length;
    return { head, frame };
  } finally {
    process.env.ROWS = '44';
    U.syncW();
  }
}

describe('建議的終端大小', () => {
  test('Z1 說明頁與 README 寫的欄數與列數，就是 TERM_SIZE 的那兩個數', () => {
    const { cols, rows } = TERM_SIZE;
    const section = RULE_SECTIONS.find((one) => one.id === 'terminal');
    assert.ok(section && section.when === null, '說明頁沒有 terminal 那一段（基底段）');
    for (const [where, text] of [['說明頁', section.text], ['README', README]]) {
      assert.ok(text.includes(cols + ' 欄') && text.includes(rows + ' 列'), where + '那一句沒有寫 ' + cols + ' 欄、' + rows + ' 列');
    }
  });

  test('Z1 建議的欄數是版面寬度到頂的最小值，少一欄就窄一欄', () => {
    const { cols } = TERM_SIZE;
    fixTerm(cols, 44);
    U.syncW();
    const wide = U.screenW;
    fixTerm(cols - 1, 44);
    U.syncW();
    const narrow = U.screenW;
    fixTerm(100, 44);
    U.syncW();
    assert.equal(wide, 96, cols + ' 欄的版面寬度應該到頂（96）');
    assert.equal(narrow, 95, cols - 1 + ' 欄的版面應該窄一欄（TERM_SIZE.cols 不是最小的那一個）');
  });

  test('Z1 --audit 在建議的欄數一行都不超寬', async () => {
    const { cols } = TERM_SIZE;
    const env = { ...process.env, COLS: String(cols) };
    delete env.ROWS;
    const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('agi-race.mjs', ROOT)), '--audit'],
      { env, maxBuffer: 1 << 24, timeout: 60000 });
    const m = U.strip(stdout).match(/超寬的行：(\d+)/);
    /* 沒印那一行時，寫 --audit 停在哪裡：中途丟錯印的那一行（AUDIT ERROR 開頭、exit code 照樣 0），
       沒丟錯就是最後一行有字的 */
    const said = U.strip(stdout).split('\n').filter((line) => line.trim());
    const stop = said.find((line) => line.startsWith('AUDIT ERROR')) || said.at(-1) || '（一行字都沒印）';
    assert.ok(m, '--audit 沒有印超寬的行數；--audit 印了 ' + said.length + ' 行字，停在「' + stop.trim() + '」');
    assert.equal(Number(m[1]), 0, cols + ' 欄的 --audit 有 ' + m[1] + ' 行超寬');
  });

  test('Z1 建議的列數是最滿的儀表板一行都不丟的最小值，少一列就丟一行', () => {
    const { rows } = TERM_SIZE;
    const state = heaviest();
    const full = header(state).length;
    const at = menuAt(state, rows);
    assert.equal(at.head, full, rows + ' 列時儀表板丟了 ' + (full - at.head) + ' 行（全開 14 項、最滿的儀表板 ' + full + ' 行）');
    assert.ok(at.frame <= rows - 1, rows + ' 列的整幀 ' + at.frame + ' 行，paint() 只留 ' + (rows - 1) + ' 行');
    const less = menuAt(state, rows - 1);
    assert.ok(less.head < full, rows - 1 + ' 列時儀表板還是一行都不丟（TERM_SIZE.rows 不是最小的那一個）');
  });
});
