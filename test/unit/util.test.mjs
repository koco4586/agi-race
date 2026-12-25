/*
 * core/util.mjs 那幾支工具函式照它們說的做：寬度照顯示的欄數算、折行不切半個字也不丟字、金額照量級印、
 * 夾值與亂數守在各自的範圍裡。
 * 為什麼：每一頁的版面、每一個金額、每一次抽籤都經過這幾支；它們錯一點，錯的是每一頁，而且多半不會當掉。
 *
 *   全形寬度          中文與全形標點算兩欄、ASCII 一欄，色碼與 OSC 8 超連結不算寬度
 *   strip             剝掉色碼與 OSC 8，只留看得見的字
 *   fit／wrap         fit 不超過欄數、不把全形字切成半個；wrap 每一行都在限制內、不丟字
 *   金額顯示          照量級換成 M／B／T、負數帶號、長度不撐爆狀態列
 *   數值工具          clamp、ramp、aff 夾在各自的範圍裡
 *   亂數              同一顆種子同一串、不同種子不同串、值在 [0, 1)、大致均勻；unseedRng 之後回到 Math.random
 *   四捨五入          round0 到整數、round1 到小數一位
 *   整數與浮點亂數    randInt 含兩端；randFloat 含下界不含上界、回的是浮點數
 *   版面常數          screenW 是合理的終端寬度
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers.mjs';

const U = await load('util.mjs');
const { displayWidth, strip, fit, wrap, usd, clamp, ramp, aff, seedRng, unseedRng, rand,
  round0, round1, randInt, randFloat } = U;

describe('全形寬度', () => {
  test('中文算兩欄、ASCII 算一欄', () => {
    assert.equal(displayWidth('abc'), 3);
    assert.equal(displayWidth('能力'), 4);
    assert.equal(displayWidth('能力 ++'), 7);
  });

  test('全形標點也是兩欄', () => {
    assert.equal(displayWidth('，。「」'), 8);
  });

  test('ANSI 色碼不算寬度', () => {
    assert.equal(displayWidth('[90m能力[0m'), 4);
  });

  test('OSC 8 超連結只算可見文字', () => {
    /* 沒剝乾淨的話整條 URL 都會被算進去 —— 這個錯誤出現過 */
    const link = ']8;;https://arxiv.org/abs/1706.03762Attention]8;;';
    assert.equal(displayWidth(link), 'Attention'.length);
  });
});

describe('strip', () => {
  test('剝掉 ANSI 與 OSC 8，只留可見字', () => {
    assert.equal(strip('[96m❯[0m 訓練'), '❯ 訓練');
    assert.equal(
      strip(']8;;https://example.com文字]8;;'),
      '文字',
    );
  });
});

describe('fit / wrap', () => {
  test('fit 不會超過指定欄數', () => {
    for (const w of [10, 20, 33, 66, 78]) {
      const s = fit('這是一段會超過限制的中文字串，用來測試截斷是否正確', w);
      assert.ok(displayWidth(strip(s)) <= w, `fit(${w}) 產生了 ${displayWidth(strip(s))} 欄`);
    }
  });

  test('fit 不會把一個全形字切成半個', () => {
    /* 奇數寬度是最容易出事的地方 */
    for (const w of [9, 11, 13, 15]) {
      const s = strip(fit('中文中文中文中文', w));
      assert.ok(displayWidth(s) <= w);
    }
  });

  test('wrap 的每一行都在限制內，而且不丟字', () => {
    const src = '前沿實驗室的每一次訓練都比上一次更貴，而評估只能在跑完之後做。';
    const lines = wrap(src, 20);
    for (const l of lines) assert.ok(displayWidth(l) <= 20, `「${l}」有 ${displayWidth(l)} 欄`);
    assert.equal(lines.join(''), src);
  });
});

describe('金額顯示', () => {
  test('依量級換算 M / B / T', () => {
    assert.equal(usd(740), '$740M');
    assert.equal(usd(1500), '$1.5B');
    assert.equal(usd(45000), '$45B');
    assert.equal(usd(2_500_000), '$2.50T');
    assert.equal(usd(130_000_000), '$130T');
  });

  test('負數帶號', () => {
    assert.equal(usd(-740), '-$740M');
  });

  test('顯示長度不會爆掉狀態列', () => {
    /* 狀態列有七個欄位要塞進 screenW-2，單一金額超過 8 欄就會開始擠 */
    for (const v of [1, 999, 1000, 9.9e5, 1e6, 1e8, 1e9]) {
      assert.ok(usd(v).length <= 8, `usd(${v}) = ${usd(v)}`);
    }
  });
});

describe('數值工具', () => {
  test('clamp 夾在區間內', () => {
    assert.equal(clamp(5, 0, 3), 3);
    assert.equal(clamp(-5, 0, 3), 0);
    assert.equal(clamp(2, 0, 3), 2);
  });

  test('ramp 線性升到權重上限', () => {
    assert.equal(ramp(0, 0, 10, 1), 0);
    assert.equal(ramp(5, 0, 10, 1), 0.5);
    assert.equal(ramp(20, 0, 10, 1), 1);
  });

  test('aff 夾在 0 ~ 1.6，負分可以抵銷但不會變負權重', () => {
    assert.equal(aff(0.5, 0.5), 1);
    assert.equal(aff(1, 1, 1), 1.6);
    assert.equal(aff(0.5, -0.9), 0);
  });
});

describe('亂數', () => {
  test('同一顆種子產生同一串數字', () => {
    seedRng(42);
    const a = Array.from({ length: 20 }, () => rand());
    seedRng(42);
    const b = Array.from({ length: 20 }, () => rand());
    assert.deepEqual(a, b);
  });

  test('不同種子產生不同的串', () => {
    seedRng(1);
    const a = Array.from({ length: 20 }, () => rand());
    seedRng(2);
    const b = Array.from({ length: 20 }, () => rand());
    assert.notDeepEqual(a, b);
  });

  test('產生的值落在 [0, 1)', () => {
    seedRng(12345);
    for (let i = 0; i < 5000; i++) {
      const v = rand();
      assert.ok(v >= 0 && v < 1, `rand() 回傳 ${v}`);
    }
  });

  test('分布大致均勻（十個桶，每桶落在期望值的 ±25% 內）', () => {
    seedRng(999);
    const N = 100000, buckets = new Array(10).fill(0);
    for (let i = 0; i < N; i++) buckets[Math.floor(rand() * 10)]++;
    for (const [i, b] of buckets.entries()) {
      assert.ok(b > N / 10 * 0.75 && b < N / 10 * 1.25, `第 ${i} 桶 ${b} 個`);
    }
  });

  test('unseedRng 之後 rand() 回到 Math.random，不再走種子序列', () => {
    /* 做法同 determinism.test.mjs「seedRng 之後遊戲不再讀 Math.random」：把 Math.random 換成會計數的版本。
       unseedRng 是在呼叫的那一刻讀 Math.random，所以先換、再解除；還回去之後再解除一次。 */
    const real = Math.random;
    let calls = 0;
    Math.random = () => { calls++; return 0.25; };
    try {
      seedRng(7);
      rand();
      assert.equal(calls, 0, 'seedRng 之後 rand() 還在讀 Math.random');
      unseedRng();
      const got = rand();
      assert.equal(calls, 1, 'unseedRng 之後 rand() 沒有讀 Math.random —— 還在走種子序列');
      assert.equal(got, 0.25);
    } finally {
      Math.random = real;
      unseedRng();
    }
  });
});

describe('四捨五入', () => {
  test('round0 到整數、round1 到小數一位', () => {
    assert.equal(round0(2.5), 3);
    assert.equal(round0(2.4), 2);
    assert.equal(round1(2.449), 2.4);
    assert.equal(round1(2.45), 2.5);
  });
});

describe('整數與浮點亂數', () => {
  test('randInt 含兩端', () => {
    seedRng(1);
    const seen = new Set(Array.from({ length: 200 }, () => randInt(1, 3)));
    assert.deepEqual([...seen].sort(), [1, 2, 3]);
    unseedRng();
  });

  test('randFloat 含下界、不含上界，而且回的是浮點數', () => {
    seedRng(1);
    const vs = Array.from({ length: 200 }, () => randFloat(2, 5));
    assert.ok(vs.every((v) => v >= 2 && v < 5), '落在 [2, 5)');
    assert.ok(vs.some((v) => !Number.isInteger(v)), '不是整數');
    unseedRng();
  });
});

describe('版面常數', () => {
  test('screenW 是合理的終端寬度', () => {
    assert.ok(U.screenW >= 60 && U.screenW <= 120, `screenW = ${U.screenW}`);
  });
});
