import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 上一代模型（state.mjs 的 lastGenOf）是訓練之前的那一版，不比現在強；讀它的地方讀同一個數。
 * 為什麼：開源提案那一頁放出去的、Antecessor 第三級結盟拉近的，講的都是「你上一代的模型」；
 * 兩處各算一套，同一局兩頁的上一代就不是同一個數。
 *
 * 規矩「上一代是訓練之前的那一版」：這一支是家，整支都檢查它。
 *
 *   沒訓練過    能力減 11、至少 1（開局 lastGenCap 是 0）
 *   訓練過      每一次訓練之後，上一代是那一次訓練之前的能力
 *   夾住        訓練之後能力被扣回去、扣得比那一次長的多，上一代就是現在這一版；夾完照舊至少 1
 *   同一個數    開源提案那一頁的上一代、Antecessor 第三級結盟那一項（pull 1）拉到的能力，都是 lastGenOf 的回傳
 *
 * 數字寫字面值。亂數一律先下寫死的種子（core/util.mjs 的 seedRng），跑完 unseedRng。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { seedRng, unseedRng } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
T.setNoPause(true);

const { lastGenOf } = await import('../../src/state.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { AURELIAN_EVENTS } = await import('../../src/events/rival-aurelian.mjs');

const train = ACTIONS.find((a) => a.id === 'train');
const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1e-9, `${what}：${got}，應為 ${want}`);

test('上一代：沒訓練過是能力減 11、至少 1，訓練過是那一次之前的能力，不比現在強', async () => {
  /* 沒訓練過：能力減 11、至少 1 */
  for (const [cap, want] of [[40, 29], [11.5, 1], [5, 1], [95, 84]]) {
    const fresh = await makeState({ cap });
    assert.equal(fresh.lastGenCap, 0, '開局 lastGenCap 不是 0');
    near(lastGenOf(fresh), want, '沒訓練過、能力 ' + cap);
  }

  /* 訓練兩次：每一次之後 lastGenCap 是那一次訓練之前的能力 */
  const state = await makeState({ cap: 40, money: 1e7 });
  for (const seed of [5, 6]) {
    const was = state.cap;
    seedRng(seed);
    try { train.run(state); } finally { unseedRng(); }
    assert.ok(state.cap > was, '種子 ' + seed + '：訓練沒有長能力');
    assert.equal(state.lastGenCap, was, '種子 ' + seed + '：lastGenCap 不是這一次訓練之前的能力');
    assert.equal(lastGenOf(state), was, '種子 ' + seed + '：上一代（lastGenOf）該是這一次訓練之前的能力');
  }

  /* 夾到現在的能力：訓練之後能力被扣回去、扣的比那一次長的多，上一代就是現在這一版；夾完照舊至少 1 */
  for (const [cap, last, want] of [[40, 45, 40], [40, 38, 38], [0.5, 3, 1]]) {
    const back = await makeState({ cap, lastGenCap: last });
    near(lastGenOf(back), want, '能力 ' + cap + '、lastGenCap ' + last);
  }
});

test('開源提案那一頁的上一代與 Antecessor 結盟拉到的能力，讀的是同一個數', async () => {
  /* 訓練兩次的那一局（同上一條的種子）：上一代是第二次訓練之前的能力，不是能力減 11 */
  const state = await makeState({ cap: 40, money: 1e7 });
  for (const seed of [5, 6]) {
    seedRng(seed);
    try { train.run(state); } finally { unseedRng(); }
  }
  const gen = lastGenOf(state);
  assert.ok(Math.abs(gen - (state.cap - 11)) > 1e-6, '探針：這一局的上一代跟能力減 11 要分得開');
  near(openSourcePage(state, 1).gen.lastGen, gen, '開源提案那一頁的上一代');
  const ally = AURELIAN_EVENTS.find((e) => e.id === 'aur_l3').opts[0];
  const aurelian = state.rivals.find((rival) => rival.key === 'aurelian');
  Object.assign(aurelian, { alive: true, cap: 10 });
  ally.fx(state);
  near(aurelian.cap, gen, 'Antecessor 結盟那一項拉到的能力');
});
