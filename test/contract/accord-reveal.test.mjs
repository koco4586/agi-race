import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 共管協議的揭露閘、the_letter 撞名、熱浪那兩則的季。
 *
 *   J1  曙光揭露之前：談判桌的事件、三場階段事件、動能與倒退一下都不動（不改 state、不推新聞、不抽亂數）；
 *       揭露前加得到共管的四個來源（Bengio、Yoon、全球算力普查、凌晨一點十分那一通電話）照加，效果行不提共管協議
 *       （效果行其餘照印是 derive.mjs 的 accordPart 做的，J1 不核）；照加與不提共管協議這兩點是設計定的；揭露之後帶「共管協議 +n」
 *   J2  隱藏事件「一封用鉛筆寫的信」的 id 是 pencil_letter，跟小事件「它寫了一封信」（the_letter）不撞
 *   J3  熱浪那兩則（grid_curtail、curtailment）只在 Q2、Q3 進池子（熱浪，只在四到九月），Q1、Q4 不進；也核兩則第一句的開頭
 *
 * 這一檔 enableAuto()：還沒有揭露閘的樹上，談判桌的事件會演，select 要無人值守自己選，不停在選單上等鍵。
 */

enableAuto();                       // 必須早於任何 src 的 import
const U = await import('../../src/core/util.mjs');
const { rand, seedRng, unseedRng } = U;
await import('../../src/registry.mjs');
const { accordStageEvent, accordTick, talkEvent } = await import('../../src/storylines/accord.mjs');
const { REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { LEGENDS } = await import('../../src/legends/legends.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { MINOR_EXTRA3 } = await import('../../src/events/event-pack-3.mjs');
const { SECRETS } = await import('../../src/storylines/secret.mjs');

/* 跑一下 fn，回傳它之後亂數的下一個值；跟沒跑 fn 的下一個值相同就是沒有抽亂數 */
async function nextAfter(fn) {
  seedRng(7);
  try { await fn(); return rand(); } finally { unseedRng(); }
}

describe('共管協議的揭露閘', () => {
  /* 揭露前加得到共管的四個來源：[名字, 那一段的 fx, 加幾點]；效果行是 fx 回傳的第一行（那一通電話回傳一個字串） */
  const SOURCES = [
    ['Bengio', REAL_LEGENDS.find((one) => one.id === 'bengio').fx, 10],
    ['Yoon', LEGENDS.find((one) => one.id === 'yoon').fx, 10],
    ['全球算力普查', HISTORICS.find((one) => one.id === 'computeCensus').fx, 7],
    ['那一通電話', SECRETS.find((one) => one.id === 'rival_call').fx, 9],
  ];
  const lineOf = (out) => String(Array.isArray(out) ? out[0] : out);

  test('J1 曙光計畫揭露之前，談判桌的事件、三場階段事件、動能與倒退都不改 state，也不抽亂數', async () => {
    const untouched = await nextAfter(() => {});
    for (const accord of [20, 40, 60, 80]) {
      const state = await makeState({ accord, news: [], log: [] });
      state.dawn.revealed = false;
      const before = JSON.stringify(state);
      for (const [name, fn] of [['talkEvent', talkEvent], ['accordStageEvent', accordStageEvent], ['accordTick', accordTick]]) {
        assert.equal(await nextAfter(() => fn(state)), untouched, '揭露之前 ' + name + ' 抽了亂數（共管 ' + accord + '）');
      }
      assert.equal(JSON.stringify(state), before, '揭露之前共管 ' + accord + ' 的 state 被改了');
    }
  });

  test('J1 曙光計畫揭露之前，四個加共管進度的來源照樣加', async () => {
    for (const [who, fx, n] of SOURCES) {
      const early = await makeState({ accord: 0, mood: 50, reg: 40 });
      early.dawn.revealed = false;
      fx(early);
      assert.equal(early.accord, n, '揭露之前 ' + who + ' 的共管加分沒有加');
    }
  });

  test('J1 四個加共管進度的來源，效果行在曙光計畫揭露之前不提共管協議，揭露之後印加了幾點', async () => {
    for (const [who, fx, n] of SOURCES) {
      const early = await makeState({ accord: 0, mood: 50, reg: 40 });
      early.dawn.revealed = false;
      const line = lineOf(fx(early));
      assert.ok(!line.includes('共管協議'), '揭露之前 ' + who + ' 的效果行還寫共管協議：' + line);
      const late = await makeState({ accord: 0, mood: 50, reg: 40 });
      late.dawn.revealed = true;
      assert.ok(lineOf(fx(late)).includes('共管協議 +' + n), '揭露之後 ' + who + ' 的效果行沒有「共管協議 +' + n + '」');
    }
  });

  test('J2 鉛筆寫的信是 pencil_letter，跟小事件 the_letter 不撞', () => {
    assert.ok(SECRETS.some((one) => one.id === 'pencil_letter'), '隱藏事件裡沒有 pencil_letter');
    assert.ok(!SECRETS.some((one) => one.id === 'the_letter'), '隱藏事件還叫 the_letter');
    assert.ok(MINOR.some((one) => one.id === 'the_letter'), '小事件 the_letter 不見了');
  });

  test('J3 熱浪那兩則只在 Q2、Q3 進池子', async () => {
    const grid = MINOR.find((one) => one.id === 'grid_curtail');
    const curt = MINOR_EXTRA3.find((one) => one.id === 'curtailment');
    assert.ok(grid && curt, '找不到熱浪那兩則');
    for (const q of [1, 2, 3, 4]) {
      const state = await makeState({ q, turn: 20, compute: 40 });
      const summer = q === 2 || q === 3;
      assert.equal(Boolean(grid.when(state)), summer, 'grid_curtail Q' + q);
      assert.equal(Boolean(curt.when(state)), summer, 'curtailment Q' + q);
    }
    assert.ok(grid.b(await makeState({ q: 3 }))[0].startsWith('熱浪第九天'), 'grid_curtail 的第一句變了');
    assert.ok(curt.b(await makeState({ q: 3 }))[0].startsWith('熱浪第九天'), 'curtailment 的第一句變了');
  });
});
