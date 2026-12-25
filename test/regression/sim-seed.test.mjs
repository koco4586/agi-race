/*
 * `--sim` 的固定種子。
 *
 * 各組守的事：
 *   --seed —— `--seed N` 決定起點、第 i 場用「起點 + i」，而且跟 AUTO / SIM_N 一樣是載入那一刻凍結的常數
 *   --sim 與 playBatch 是同一批場次 —— `--sim` 的第 i 場，就是 playBatch 的第 (種子 + i) 場，
 *      兩支工具看的是同一批遊戲，不是兩批長得很像的遊戲；先跑別批不會改變這一批
 *
 * 同一顆種子跑兩次一樣、換一顆種子是另一場，由 determinism.test.mjs 的「同一顆種子跑出同一場遊戲」守。
 *
 * 「--sim 與 playBatch 是同一批場次」是這一檔最重要的斷言。它守的不是數字，是「只有一支程式在跑遊戲」：
 * --sim 與回歸測試各寫一份 play 迴圈的話，兩邊量到的東西會慢慢漂開，
 * 而漂開的那一天沒有任何測試會紅。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, load } from '../helpers.mjs';

enableAuto(1);                      // 必須早於任何 src 的 import
process.argv.push('--seed', '7');   // SIM_SEED 也是那一刻凍結的

const U = await load('util.mjs');
await load('registry.mjs');         // 內容要先接線，否則跑的是殘缺版本
const { playSeeded, simGames, simSeed } = await load('sim.mjs');

/** 一場的指紋。只取跟亂數強相關的幾欄，夠分辨「是不是同一場」。 */
const sig = (d) => [d.endKey, d.endTurn, Math.round(d.cap * 1000),
                    Math.round(d.align * 1000), d.legends, d.inc].join('|');

describe('--seed', () => {
  test('起點是載入那一刻凍結的 --seed，第 i 場用的種子是「起點 + i」', () => {
    assert.equal(U.SIM_SEED, 7);
    assert.equal(simSeed(0), 7);
    assert.equal(simSeed(41), 48);
  });
});

describe('--sim 與 playBatch 是同一批場次', () => {
  test('第 i 場 = playSeeded(種子 + i)', async () => {
    const batch = await simGames('normal', 3);
    for (let i = 0; i < batch.length; i++) {
      const one = await playSeeded(simSeed(i));
      assert.equal(batch[i].endKey, one.ending, `第 ${i} 場的結局對不上`);
      assert.equal(batch[i].endTurn, one.s.turn, `第 ${i} 場的季數對不上`);
      assert.equal(Math.round(batch[i].cap * 1000), Math.round(one.s.cap * 1000),
        `第 ${i} 場的終局能力對不上`);
    }
  });

  test('場次之間沒有殘留 —— 先跑別批不會改變這一批', async () => {
    const alone = (await simGames('normal', 2)).map(sig);
    await simGames('hard', 3);
    assert.deepEqual((await simGames('normal', 2)).map(sig), alone);
  });
});
