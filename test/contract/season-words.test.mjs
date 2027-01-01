import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 季節字讀遊戲的季。
 * 遊戲只記到季：Q1 一到三月、Q2 四到六月、Q3 七到九月、Q4 十到十二月。
 *
 *   S1  台北升階頁：STAGE_SEASON 沒有原型；第 2 階第 2 句（謝師宴）、第 3 階第 1 句（颱風）各四季一句、80 欄內；
 *       原句那一季（謝師宴 Q2、颱風 Q3）逐字等於 STAGE_BODY 那一句，其餘三季不是原句；颱風只在 Q3（別季不寫錯季節）；
 *       stagePage 照 state.q 換那一句，其餘句子與別的開局照原段
 *   S2  業界動態共用池：颱風那一則讀季，Q3 是原句、其餘三季不寫颱風；寫成字串的那幾則不寫「颱風」「開學」
 *   S3  自動電話第一句照季換：開源那一格 Q1 是原句（除夕）、其餘三季不寫除夕；台北四季是 PACK3_SEASON 那四句
 *       （各不相同，第一季那一句也是 PACK3_ORIGIN_WORDS 那一句）；車庫照通用那一句
 * 新的字是設計定的，這一檔只檢查讀季的形狀與「原句那一季照舊、別季換掉」；颱風那兩句與除夕那一句另核別季不寫颱風、除夕。
 */

const U = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { STAGE_BODY, STAGE_SEASON, stagePage } = await import('../../src/opinion.mjs');
const { FLAVOR } = await import('../../src/events/event-pack-1.mjs');
const { MINOR_EXTRA3, PACK3_ORIGIN_WORDS, PACK3_SEASON } = await import('../../src/events/event-pack-3.mjs');

const Q = [1, 2, 3, 4];
/* 下面四句各在它那一季照印：台北第 3 階第 1 句（Q3）、第 2 階第 2 句（Q2）、業界動態颱風那一則（Q3）、開源那一格自動電話第一句（Q1） */
const TYPHOON_WAS = '你們的名字在晚間新聞排第三則，前兩則是颱風的路徑。';
const BANQUET_WAS = '那份錄取信上的年薪，是你開的兩倍多。他的同學在謝師宴上問他是不是想清楚了。';
const NEWS_WAS = '一場颱風讓某座資料中心離線十九小時，三大洲的客服同時變慢。';
const CNY_WAS = '除夕前四天，二十萬支電話同時響。接起來是一位大家都認得的主持人，叫他們點開連結領紅包。';

describe('季節字讀遊戲的季', () => {
  test('S1 台北升階頁的謝師宴與颱風照季換句，原句那一季照舊', async () => {
    assert.equal(Object.getPrototypeOf(STAGE_SEASON), null, 'STAGE_SEASON 有原型');
    const cases = [[2, 1, 2, BANQUET_WAS], [3, 0, 3, TYPHOON_WAS]];
    for (const [st, at, q0, was] of cases) {
      const four = STAGE_SEASON.taipei[st][at];
      const where = '第 ' + st + ' 階第 ' + (at + 1) + ' 句';
      assert.equal(STAGE_BODY.taipei[st][at], was, where + '的原句變了');
      assert.equal(four.length, 4, where + '不是四季');
      four.forEach((line, i) => {
        assert.ok(typeof line === 'string' && line.trim() && U.displayWidth(line) <= 80, where + ' Q' + (i + 1) + '：' + line);
        if (i + 1 === q0) assert.equal(line, was, where + ' Q' + q0 + ' 要是原句');
        else assert.notEqual(line, was, where + ' Q' + (i + 1) + ' 還是原句');
      });
      for (const q of Q) {
        const state = await makeState({ origin: 'taipei', stage: st - 1, q });
        const body = stagePage(state, st - 1, st).body;
        assert.equal(body[at], four[q - 1], where + ' Q' + q + ' 的升階頁沒有讀它');
        body.forEach((line, i) => { if (i !== at) assert.equal(line, STAGE_BODY.taipei[st][i], where + '以外的句子變了'); });
        const garage = await makeState({ origin: 'garage', stage: st - 1, q });
        assert.ok(!stagePage(garage, st - 1, st).body.includes(four[q - 1]), '車庫讀到台北的字');
      }
    }
    for (const q of [1, 2, 4]) assert.ok(!STAGE_SEASON.taipei[3][0][q - 1].includes('颱風'), '颱風那一句 Q' + q + ' 還寫颱風');
  });

  test('S2 業界動態的颱風那一則讀季；寫成字串的那幾則不寫颱風與開學', async () => {
    const typhoon = FLAVOR.filter((one) => typeof one.t === 'function' && Q.some((q) => String(one.t({ q })).includes('颱風')));
    assert.equal(typhoon.length, 1, '讀季的颱風那一則要恰好一則：' + typhoon.length);
    for (const q of Q) {
      const line = typhoon[0].t({ q });
      assert.ok(typeof line === 'string' && line.trim() && U.displayWidth(line) <= 84, 'Q' + q + '：' + line);
      if (q === 3) assert.equal(line, NEWS_WAS, 'Q3 要是原句');
      else assert.ok(!line.includes('颱風'), 'Q' + q + ' 還寫颱風：' + line);
    }
    const fixed = FLAVOR.filter((one) => typeof one.t === 'string' && /颱風|開學/.test(one.t)).map((one) => one.t);
    assert.deepEqual(fixed, [], '業界動態寫死了季節');
  });

  test('S3 自動電話第一句照季換：開源那一格 Q1 是原句、台北四季是 PACK3_SEASON 那四句；車庫照通用那一句', async () => {
    const robocall = MINOR_EXTRA3.find((one) => one.id === 'robocall');
    assert.ok(robocall, '找不到 robocall');
    assert.equal(Object.getPrototypeOf(PACK3_SEASON), null, 'PACK3_SEASON 有原型');
    const tp = PACK3_SEASON.taipei && PACK3_SEASON.taipei.robocallVoice;
    assert.ok(Array.isArray(tp) && tp.length === 4, '台北的自動電話不是四季');
    assert.equal(new Set(tp).size, 4, '台北四季有兩季同一句');
    assert.equal(PACK3_ORIGIN_WORDS.taipei.robocallVoice, tp[0], '台北 PACK3_ORIGIN_WORDS 那一句不是第一季那一版');
    for (const q of Q) {
      const first = robocall.b(await makeState({ origin: 'hangzhou', q }))[0];
      assert.ok(typeof first === 'string' && first.trim() && U.displayWidth(first) <= 90, 'Q' + q + '：' + first);
      if (q === 1) assert.equal(first, CNY_WAS, 'Q1 要是原句');
      else assert.ok(!first.includes('除夕'), 'Q' + q + ' 還寫除夕：' + first);
      const taipei = robocall.b(await makeState({ origin: 'taipei', q }))[0];
      assert.equal(taipei, tp[q - 1], '台北 Q' + q + ' 沒有讀那一季那一句：' + taipei);
      assert.ok(U.displayWidth(taipei) <= 80, '台北 Q' + q + ' 超過 80 欄：' + taipei);
      const garage = robocall.b(await makeState({ origin: 'garage', q }))[0];
      assert.ok(garage.startsWith('初選前四天'), '車庫 Q' + q + ' 不是通用那一句：' + garage);
    }
  });
});
