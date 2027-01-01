import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR } from '../helpers.mjs';

/*
 * 結局頁的版面。
 *
 * 整頁除了 ENDINGS[k].body 那幾段敘事，還有評級、十一項統計、難度、評語、
 * 「他們會記得的你」與「你沒有走到的那些」六塊 —— 少檢查一塊，那一塊超寬就不會
 * 變紅。
 *
 * 它跟其他畫面有一個差別：**這是最後一頁**。別的地方版面壞了，
 * 下一季還會再畫一次；這裡壞了就是玩家對這個遊戲的最後一個印象。
 *
 * 掃法跟業界動態同一個形狀 —— 整頁是當場組出來的，走不了「跑一遍陣列」，
 * 所以把 showEnding() 整支跑起來收行。audit.mjs 的 collectEnding() 是
 * 稽核與這裡共用的那一支：同一段版面邏輯兩邊各寫一次，量到的就不是玩家看到的。
 */

const U = await import('../../src/core/util.mjs');
const { displayWidth, strip } = U;
await import('../../src/registry.mjs');
const { collectEnding } = await import('../../src/audit.mjs');
const { ENDINGS } = await import('../../src/endings.mjs');
const { LEGENDS } = await import('../../src/legends/legends.mjs');
const { REID } = await import('../../src/storylines/reid.mjs');
const { nameplateLines } = await import('../../src/missed.mjs');

/* 44 是 screenW 的下限、96 是上限 */
const WIDTHS = [46, 62, 74, 98];

async function atCols(cols, fn) {
  process.env.COLS = String(cols);
  U.syncW();
  try { return await fn(); } finally { delete process.env.COLS; U.syncW(); }
}

describe('結局頁沒有任何一行超過版面寬度', () => {
  test('每一個結局 × 四個終端寬度', async () => {
    const over = [];
    for (const cols of WIDTHS) await atCols(cols, async () => {
      for (const key of Object.keys(ENDINGS)) {
        for (const l of await collectEnding(key)) {
          const w = displayWidth(strip(l));
          if (w > U.screenW) over.push(`${cols} 欄　${key}　${w} 欄　${strip(l).slice(0, 44)}`);
        }
      }
    });
    assert.deepEqual(over.slice(0, 8), [], `${over.length} 行超寬`);
  });

  test('取樣真的把整頁跑出來了，不是只有敘事那幾段', async () => {
    const lines = (await collectEnding('UNITED')).map((l) => strip(l));
    for (const k of ['評級', '事故紀錄', '評語', '你沒有走到的那些']) {
      assert.ok(lines.some((l) => l.includes(k)), `結局頁的取樣裡沒有「${k}」那一塊`);
    }
  });
});

describe('傳奇的銘牌放得進最窄的終端', () => {
  test('十四位 × 四個終端寬度', async () => {
    const over = [];
    for (const cols of WIDTHS) await atCols(cols, () => {
      for (const L of [...LEGENDS, REID]) {
        for (const l of nameplateLines(L.m || L)) {
          const w = displayWidth(strip(l));
          if (w > U.screenW) over.push(`${cols} 欄　${(L.m || L).name}　${w} 欄`);
        }
      }
    });
    assert.deepEqual(over, [], over.join('\n  '));
  });

  test('折行不准把頭銜截掉 —— 那是最後一頁上唯一說明他是誰的一句', async () => {
    await atCols(46, () => {
      for (const L of [...LEGENDS, REID]) {
        const m = L.m || L;
        const text = nameplateLines(m).map((l) => strip(l)).join('');
        assert.ok(text.includes(m.name), `${m.name} 的名字被截斷了`);
        for (const w of m.honor.split(' · ')) {
          assert.ok(text.replace(/\s+/g, '').includes(w.replace(/\s+/g, '')),
            `${m.name} 的頭銜掉了「${w}」`);
        }
      }
    });
  });
});

describe('結局頁與稽核共用同一份渲染', () => {
  test('audit.mjs 不准自己再寫一份結局頁或銘牌的版面', () => {
    /*
     * refs.mjs 與 audit.mjs 那一對同功能的版面邏輯，有一次只改了一邊，
     * 於是量到的不是玩家看到的。結局頁不要再走同一條路。
     */
    const src = fs.readFileSync(path.join(SRC_DIR, 'audit.mjs'), 'utf8');
    assert.ok(/collectEnding\(/.test(src), '--audit 沒有掃結局頁的整頁渲染');
    assert.ok(/nameplateLines\(/.test(src), '傳奇銘牌的版面在 audit.mjs 裡又寫了一次');
  });
});
