import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR } from '../helpers.mjs';

/*
 * 折行不把英數切開 —— 包括收尾標點的禁則往前退一個字的那一次。
 *
 * wrap() 本來就不從中間切英文單字或數字；但收尾標點（」）。等）剛好落在行界時，禁則會往前多斷一個字，
 * 那個字要是一段英數的最後一個字，英數就被切成兩行：「最好的 A｜I。」「（202｜3）」「（Car｜d）」。
 * 修法是退的那個字在英數裡就整段一起退；那一段寬過 0.45 行寬的照舊切（否則一行會空掉、下一行超寬）。
 *
 *   (a) 開源那一格的開局句，開場那一頁的折法（screenW − 6），screenW 44~96 每一種
 *   (b) 研究考據那一頁兩條簡介，照 refs.mjs 的折法（screenW − 8）：乳房攝影那一條在 44、語音神經義肢那一條在 94
 *   (c) 造出來的句子讓收尾標點剛好落在行界，寬度 36~90：不切開英數、收尾標點不落在行首、
 *       連著兩個收尾標點也不落行首、每一行不超寬；一段寬過 0.45 行寬的英數只量不超寬（照舊切開）
 *   (d) 帶色碼的同一句，去色碼之後跟不帶色碼的折法一樣
 */

const { C, NO_LINE_START, displayWidth, strip, wrap } = await import('../../src/core/util.mjs');
const { REFS } = await import('../../src/refs.mjs');

const ALNUM = /[A-Za-z0-9]/;
/* 開源那一格的開局句（定稿逐字；它是開局選單說明的第一行，W1 在 origin-hangzhou-text.test.mjs 檢查） */
const OPENING = '鎮上家教一小時，要她媽媽做半天工。你創業，是想讓她也用得起最好的 AI。';

/*
 * rows 是 wrap(text, …) 的結果。把每一行的字逐字對回原文：wrap 只會在斷點丟掉半形空白，
 * 所以一行對完之後，原文的下一個字緊接著它、而且斷點兩邊都是英數，就是把一段英數切開了。
 */
function alnumSplits(text, rows) {
  const src = Array.from(strip(text));
  const hits = [];
  let p = 0;
  rows.forEach((row, idx) => {
    for (const ch of Array.from(strip(row))) {
      while (p < src.length && src[p] !== ch && src[p] === ' ') p++;
      if (src[p] === ch) p++;
    }
    if (idx + 1 < rows.length && p > 0 && p < src.length && ALNUM.test(src[p - 1]) && ALNUM.test(src[p])) {
      hits.push('「…' + strip(row).slice(-6) + '｜' + strip(rows[idx + 1]).slice(0, 6) + '…」');
    }
  });
  return hits;
}

const refText = (title) => {
  const hit = REFS.flatMap((group) => group.items).find((it) => it.t === title);
  assert.ok(hit, '研究考據裡找不到「' + title + '」');
  return hit.d;
};

describe('折行不切開英數', () => {
  test('(a) 開局句在開場那一頁，screenW 44~96', () => {
    const bad = [];
    for (let sw = 44; sw <= 96; sw++) {
      const hits = alnumSplits(OPENING, wrap(OPENING, sw - 6));
      if (hits.length) bad.push('screenW ' + sw + ' ' + hits.join(''));
    }
    assert.deepEqual(bad, []);
  });

  test('(b) 研究考據那一頁：乳房攝影那一條在 screenW 44、語音神經義肢那一條在 screenW 94', () => {
    const src = fs.readFileSync(path.join(SRC_DIR, 'refs.mjs'), 'utf8');
    assert.ok(src.includes('wrapRows(it.d, screenW - 8, '), 'refs.mjs 的簡介不再照 screenW − 8 折，這一條要跟著改');
    const bad = [];
    for (const [title, sw] of [['Mammography Screening with Artificial Intelligence trial (MASAI)', 44], ['語音神經義肢', 94]]) {
      const text = refText(title);
      const hits = alnumSplits(text, wrap(text, sw - 8));
      if (hits.length) bad.push(title + ' screenW ' + sw + ' ' + hits.join(''));
    }
    assert.deepEqual(bad, []);
  });

  /* 造句：前面墊 lead 個全形字，讓後面那一段英數與收尾標點依序落在每一個可能的行界上。
     最後兩個尾巴是連著兩個收尾標點；英數接標點的那一個，英數的最後兩個字要都是英文或數字：
     alnumSplits 只比對兩邊都是英數的斷點，「GPT-4」切在「-」後面它看不到 */
  const TAILS = ['最好的 AI。', '（2023）', '（Card）', '的 GPT-4。', '到 v1.5」', '也沒簽）、', '的 GPT-4o」。'];
  const built = (width) => {
    const out = [];
    for (const tail of TAILS) for (let lead = 0; lead * 2 <= width; lead++) out.push('一'.repeat(lead) + tail + '二三四五');
    return out;
  };

  test('(c) 收尾標點剛好落在行界：寬度 36~90 不切開英數、收尾標點不落在行首、每一行不超寬', () => {
    const bad = [];
    for (let width = 36; width <= 90; width++) {
      for (const text of built(width)) {
        const rows = wrap(text, width);
        const hits = alnumSplits(text, rows);
        if (hits.length) bad.push(width + ' 欄 切開英數 ' + hits.join(''));
        rows.slice(1).forEach((row) => { if (NO_LINE_START.includes(row[0])) bad.push(width + ' 欄 行首是「' + row[0] + '」：' + text); });
        rows.forEach((row) => { if (displayWidth(row) > width) bad.push(width + ' 欄 超寬 ' + displayWidth(row) + '：' + row); });
      }
    }
    assert.deepEqual(bad.slice(0, 8), [], bad.length + ' 處');
  });

  test('(c) 一段寬過 0.45 行寬的英數後面接收尾標點：照舊切開，但每一行都不超寬、收尾標點不落在行首', () => {
    const bad = [];
    for (let width = 36; width <= 90; width++) {
      const text = 'Q'.repeat(width) + 'R'.repeat(width) + '。';
      const rows = wrap(text, width);
      if (rows.some((row) => displayWidth(row) > width)) bad.push(width + ' 欄 超寬：' + rows.map(displayWidth).join('／'));
      if (rows.some((row) => !row)) bad.push(width + ' 欄 有空行');
      if (rows.slice(1).some((row) => NO_LINE_START.includes(row[0]))) bad.push(width + ' 欄 收尾標點落在行首');
      if (rows.join('') !== text) bad.push(width + ' 欄 掉字或多字');
    }
    assert.deepEqual(bad.slice(0, 8), [], bad.length + ' 處');
  });

  test('(d) 帶色碼的同一句走 wrap，去色碼之後跟不帶色碼的一樣', () => {
    const bad = [];
    for (let width = 36; width <= 90; width += 3) {
      for (const text of built(width)) {
        const plain = wrap(text, width);
        const tinted = wrap(C.gray + text + C.reset, width).map(strip);
        if (JSON.stringify(plain) !== JSON.stringify(tinted)) bad.push(width + ' 欄：' + text);
      }
    }
    assert.deepEqual(bad.slice(0, 6), [], bad.length + ' 句');
  });
});
