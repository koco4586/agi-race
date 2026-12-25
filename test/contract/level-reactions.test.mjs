import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers.mjs';

/*
 * 跨能力等級那一頁，同時印三段字：LEVELS[lvl].n、LEVELS[lvl].d，
 * 以及 LEVEL_REACTIONS[lvl] 的標題與 hope / fear。tl() 還會把前兩者
 * 並排寫進時間線，玩家整局都回得去看。
 *
 * 兩份資料各自手寫、沒有任何程式把它們綁在一起，所以它們會漂開 ——
 * 漂開之後玩家在同一頁上讀到兩句互相矛盾的話，而且不會有任何錯誤訊息。
 */
const { LEVEL_REACTIONS } = await load('opinion.mjs');
const { LEVELS } = await load('levels.mjs');

describe('等級反應要跟能力分級對得上', () => {
  /*
   * checkLevelUp 把 LEVELS[lvl].n 與 LEVEL_REACTIONS[lvl].t 印在同一頁、
   * 上下相鄰，而且 tl() 讓它們在時間線上永久並排。
   * 兩邊錯開一格，玩家會在同一個畫面上連續讀到兩句互相矛盾的話。
   */
  test('每一格都有反應，長度跟 LEVELS 一樣', () => {
    assert.equal(LEVEL_REACTIONS.length, LEVELS.length);
    for (let i = 1; i < LEVELS.length; i++) {
      assert.ok(LEVEL_REACTIONS[i] && LEVEL_REACTIONS[i].t, `L${i} 沒有反應`);
    }
  });

  test('標題裡寫死的級數，要等於它所在的那一格', () => {
    const bad = [];
    for (let i = 1; i < LEVEL_REACTIONS.length; i++) {
      const m = /^L(\d+)/.exec(LEVEL_REACTIONS[i].t);
      if (!m) continue;                       // 索引 1 刻意沒有前綴
      if (Number(m[1]) !== i) {
        bad.push(`LEVEL_REACTIONS[${i}] 寫的是「${LEVEL_REACTIONS[i].t}」，` +
                 `而 LEVELS[${i}] 是「${LEVELS[i].n.trim()}」`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('只有索引 1 沒有級數前綴 —— 那是刻意的', () => {
    const noPrefix = [];
    for (let i = 1; i < LEVEL_REACTIONS.length; i++) {
      if (!/^L\d+/.test(LEVEL_REACTIONS[i].t)) noPrefix.push(i);
    }
    assert.deepEqual(noPrefix, [1], '「沒有人真的在意」是唯一不掛級數的一句');
  });

  /*
   * 前綴對得上不代表內容對得上 —— 整組輪轉的時候前綴會一起被搬走，
   * 所以還要守「這一格講的是不是這一級的那件事」。
   *
   * 頂上那四級在 2026-09 重排過（舊順序是 科學引擎 → 長程策略體 → 遞迴改進），
   * 這張表是那次重排的結論：每一級的反應必須講到自己這一級的軸。
   * LEVELS 那一側由 content.test.mjs 的「L7 是遞迴自我改進」守著。
   */
  const AXIS = [
    [6, /最聰明|比任何人|人類已經不是/, '人類不再是最強的那個'],
    [7, /自己|自我|遞迴|變強/, '它開始改進自己'],
    [8, /科學|醫學|研究/, '迴圈轉出實驗室，科學被壓縮'],
    [9, /跨年度|長期|佈局|策略/, '跨年度的真實世界目標'],
  ];
  test('重排過的那四級，反應講的是自己這一級的事', () => {
    const bad = [];
    for (const [i, re, what] of AXIS) {
      const R = LEVEL_REACTIONS[i];
      const all = [R.t, ...R.hope, ...R.fear].join('\n');
      if (!re.test(all)) {
        bad.push(`LEVELS[${i}] 是「${LEVELS[i].n.trim()}」（${what}），` +
                 `但那一格的反應是「${R.t}」`);
      }
    }
    assert.deepEqual(bad, [], '跨級那一頁把 LEVELS[i].n 與 R.t 印在上下兩行：\n  ' + bad.join('\n  '));
  });

  test('hope 與 fear 都有字，而且不重複', () => {
    const seen = new Map();
    for (let i = 1; i < LEVEL_REACTIONS.length - 1; i++) {   // L10 是空殼，不走這條路
      const R = LEVEL_REACTIONS[i];
      assert.ok(R.hope.length && R.hope.every((l) => l.trim()), `L${i} 的 hope 是空的`);
      assert.ok(R.fear.length && R.fear.every((l) => l.trim()), `L${i} 的 fear 是空的`);
      for (const l of [...R.hope, ...R.fear]) {
        assert.ok(!seen.has(l), `L${i} 跟 L${seen.get(l)} 用了同一句：${l}`);
        seen.set(l, i);
      }
    }
  });
});
