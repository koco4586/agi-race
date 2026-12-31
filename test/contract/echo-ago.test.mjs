import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 回聲裡的時間詞照那一次選擇實際離現在多久印。
 *
 *   M1  agoOf：讀 state.ledger 裡那一則（或那幾則）最近的一筆 —— 同一季「這一季稍早」、隔一到三季「上一季」「兩季前」「三季前」、
 *       再遠照曆年「去年」「兩年前」……；查不到回原字；agoIn 把一句裡的時間詞換掉、其餘一字不動
 *   M2  畫出來的回聲讀它：cot_unfaithful 念回 eval_saturated 那一句，隔兩季印「兩季前」、隔六季印「去年」、
 *       ledger 裡沒有那一筆印原字「上一季」
 */

await import('../../src/registry.mjs');
const { agoIn, agoOf } = await import('../../src/memory.mjs');
const { MINOR_EXTRA3 } = await import('../../src/events/event-pack-3.mjs');

const at = (year, q, ledger) => ({ year, q, ledger });
const ONE = [{ id: 'poach_war', y: 2030, q: 2 }];

describe('回聲的時間詞', () => {
  test('M1 agoOf 照季數與曆年算那一次選擇離現在多久', () => {
    const cases = [
      [2030, 2, '這一季稍早'], [2030, 3, '上一季'], [2030, 4, '兩季前'], [2031, 1, '三季前'],
      [2031, 2, '去年'], [2031, 4, '去年'], [2032, 1, '兩年前'], [2034, 3, '四年前'],
    ];
    for (const [year, q, want] of cases) assert.equal(agoOf(at(year, q, ONE), 'poach_war', '上一季'), want, year + ' Q' + q);
  });

  test('M1 agoOf 查不到那一筆，回呼叫端給的原字', () => {
    assert.equal(agoOf(at(2032, 1, ONE), 'bench_pr', '去年'), '去年', '查不到那一筆要回原字');
    assert.equal(agoOf(at(2032, 1, []), 'poach_war', '上一季'), '上一季', 'ledger 是空的要回原字');
  });

  test('M1 agoOf 一次查好幾則時，讀最近的那一筆', () => {
    const two = [{ id: 'anon_memo', y: 2029, q: 1 }, { id: 'all_hands_q', y: 2031, q: 3 }];
    assert.equal(agoOf(at(2031, 4, two), ['anon_memo', 'all_hands_q'], '去年'), '上一季', '幾則裡要讀最近的那一筆');
  });

  test('M1 agoIn 只換一句裡的時間詞，其餘的字不動', () => {
    assert.equal(agoIn(at(2033, 2, ONE), 'poach_war', '上一季你放走了那幾個人。', '上一季'), '三年前你放走了那幾個人。');
    assert.equal(agoIn(at(2031, 2, [{ id: 'slop_flood', y: 2030, q: 4 }]), 'slop_flood', '你去年說過。'), '你兩季前說過。');
  });

  test('M2 cot_unfaithful 念回 eval_saturated 那一句照實際間隔印', async () => {
    const event = MINOR_EXTRA3.find((one) => one.id === 'cot_unfaithful');
    assert.ok(event, '找不到 cot_unfaithful');
    const said = async (ledger, year, q) => {
      const state = await makeState({ year, q });
      state.chose = { eval_saturated: 0 };
      state.marks = {};
      state.ledger = ledger;
      return event.b(state).find((line) => String(line).startsWith('好消息是你們'));
    };
    const did = [{ id: 'eval_saturated', y: 2031, q: 1 }];
    assert.equal(await said(did, 2031, 3), '好消息是你們兩季前才把整套評估方法重建過。那九項裡有兩項就是在抓這個。');
    assert.equal(await said(did, 2032, 3), '好消息是你們去年才把整套評估方法重建過。那九項裡有兩項就是在抓這個。');
    assert.equal(await said([], 2031, 3), '好消息是你們上一季才把整套評估方法重建過。那九項裡有兩項就是在抓這個。');
  });
});
