/*
 * 可重現性是整個回歸測試的地基。
 * 這個檔案如果紅了，balance.test.mjs 的任何結論都不值得相信。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, playSeeded } from '../helpers.mjs';

enableAuto();                       // 必須早於任何 src 的 import

const fingerprint = ({ ending, s: state }) => [
  ending, state.turn, Math.round(state.cap * 1000), Math.round(state.align * 1000),
  Math.round(state.money), state.incidents, Math.round(state.compute * 1000),
  Object.keys(state.legends || {}).length, state.coverups || 0,
].join('|');

describe('同一顆種子跑出同一場遊戲', () => {
  for (const seed of [1, 42, 7777]) {
    test(`seed ${seed} 連跑三次完全一致`, async () => {
      const a = fingerprint(await playSeeded(seed));
      const b = fingerprint(await playSeeded(seed));
      const c = fingerprint(await playSeeded(seed));
      assert.equal(a, b);
      assert.equal(b, c);
    });
  }

  test('不同種子跑出不同的遊戲', async () => {
    const seen = new Set();
    for (const seed of [1, 2, 3, 4, 5]) seen.add(fingerprint(await playSeeded(seed)));
    assert.ok(seen.size >= 4, `五顆種子只產生 ${seen.size} 種結果`);
  });

  test('前面跑過幾場不會影響後面 —— 場次之間沒有全域狀態殘留', async () => {
    const alone = fingerprint(await playSeeded(7));
    for (let i = 100; i < 110; i++) await playSeeded(i);
    const afterWarmup = fingerprint(await playSeeded(7));
    assert.equal(alone, afterWarmup,
      '跑過別場之後同一顆種子結果就變了 —— 有模組層級的可變狀態沒有被重置');
  });
});

describe('每一場都會正常結束', () => {
  test('三十顆種子都跑得完，而且不產生 NaN', async () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { ending, s: state } = await playSeeded(seed);
      assert.ok(typeof ending === 'string' && ending.length > 0, `seed ${seed} 沒有結局`);
      assert.ok(state.turn > 0 && state.turn < 200, `seed ${seed} 的季數是 ${state.turn}`);
      for (const k of ['cap', 'align', 'money', 'compute', 'talent', 'trust', 'reg', 'mood']) {
        assert.ok(Number.isFinite(state[k]), `seed ${seed} 的 state.${k} 是 ${state[k]}`);
      }
    }
  });

  test('狀態值沒有跑到不合法的範圍', async () => {
    /*
     * 能力允許稍微超過 AGI（100）：遊戲是在「跨過門檻」的那一季結束的，
     * 而那一次訓練的增益會一起結算，所以會溢出一點。
     * 實測 120 場最高 102.03、有 50 場落在 100 以上 —— 那是正常的。
     * 這裡檢查的是「不會失控」，不是「不超過 100」。
     */
    for (let seed = 1; seed <= 20; seed++) {
      const { s: state } = await playSeeded(seed);
      assert.ok(state.cap >= 0 && state.cap < 110, `能力 ${state.cap} 失控了`);
      assert.ok(state.align >= 0, `對齊 ${state.align}`);
      for (const k of ['trust', 'reg', 'mood', 'board', 'talent']) {
        assert.ok(state[k] >= 0 && state[k] <= 100, `${k} = ${state[k]} 超出 0~100`);
      }
      assert.ok(state.debt >= 0, `安全債 ${state.debt}`);
      assert.ok(state.compute >= 1, `算力 ${state.compute}`);
    }
  });
});

describe('亂數插座', () => {
  test('seedRng 之後遊戲不再讀 Math.random', async () => {
    /* 只要還有人直接呼叫 Math.random，可重現性就是假的。
       這裡把 Math.random 換成會計數的版本，跑完整一場之後斷言次數是 0。 */
    const { seedRng } = await import('../../src/core/util.mjs');
    const real = Math.random;
    let leaked = 0;
    Math.random = () => { leaked++; return real(); };
    try {
      seedRng(123);
      await playSeeded(123);
    } finally {
      Math.random = real;
    }
    assert.equal(leaked, 0, `有 ${leaked} 次呼叫繞過了 rand() 直接用 Math.random`);
  });
});
