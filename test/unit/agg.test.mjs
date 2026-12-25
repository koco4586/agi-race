import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers.mjs';

/*
 * core/agg.mjs 的 pushAgg：對手 agg 加減一筆。
 *
 * 推高的上限是 max(AGG_MAX, 現值)：難度係數與 agg *= 的寫入會把 agg 推過 AGG_MAX，
 * 那樣的一家再推高一筆，不會被拉回 AGG_MAX。往下推停在 AGG_FLOOR，已經低於它的一家不拉回。
 * CARE_MAX 是對手 care 的上界，夾的人是 economy.mjs 的 rivalEcho 與業界安全協定的第一次簽成。
 */
const { AGG_FLOOR, AGG_MAX, CARE_MAX, pushAgg } = await load('agg.mjs');

describe('pushAgg：推高不會把已經超過上限的拉回來', () => {
  test('1.7 推 +0.05 還是 1.7；1.7 推 −0.05 是 1.65；1.0 推 +2 停在 AGG_MAX', () => {
    const high = { agg: 1.7 };
    pushAgg(high, 0.05);
    assert.equal(high.agg, 1.7, '推高一筆把 1.7 拉成了 ' + high.agg);
    const down = { agg: 1.7 };
    pushAgg(down, -0.05);
    assert.equal(down.agg, 1.7 - 0.05, '往下推一筆變成了 ' + down.agg);
    const low = { agg: 1.0 };
    pushAgg(low, 2);
    assert.equal(low.agg, AGG_MAX);
    assert.equal(AGG_MAX, 1.6);
  });
});

describe('pushAgg：往下推停在 AGG_FLOOR；care 的上界是 CARE_MAX', () => {
  test('0.50 推 −0.2 是 0.45；0.40 推 −0.1 還是 0.40；0.40 推 +0.1 是 0.50', () => {
    assert.equal(AGG_FLOOR, 0.45);
    assert.equal(CARE_MAX, 3.0);
    const mid = { agg: 0.5 };
    pushAgg(mid, -0.2);
    assert.equal(mid.agg, AGG_FLOOR, '推過下限沒有停在 AGG_FLOOR');
    const under = { agg: 0.4 };
    pushAgg(under, -0.1);
    assert.equal(under.agg, 0.4, '已經低於下限的一家被拉回或推得更低：' + under.agg);
    const up = { agg: 0.4 };
    pushAgg(up, 0.1);
    assert.equal(up.agg, 0.5, '推高那一半被下限擋了：' + up.agg);
  });
});
