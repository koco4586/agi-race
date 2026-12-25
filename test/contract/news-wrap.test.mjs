import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers.mjs';

/*
 * 季度結算的「業界動態」那一層。
 *
 * state.news 的每一則都把色碼包在字串裡（accord / economy / takeoff 都是
 * C.Grn + '…' + C.reset + '…' 這種寫法），所以折行必須認得半途才生效的顏色。
 * 「只認得完整 SGR 序列」的那種折行會從色碼中間切開。這件事由 wrap() 本體
 * 負責，所以下面這些斷言對著 wrap() —— 整個遊戲的呼叫端都吃得到同一份保護。
 *
 * 渲染一律走 screens.mjs 的 newsRows()：前綴 5 欄（'   · '），續行縮 5 格，
 * 折寬 screenW - 8。不折就是 69 欄以上直接溢出終端。
 * 逐位元組證明 wrap() 對純文字是 no-op 的那一份在 wrap-ansi.test.mjs。
 */

const ESC = String.fromCharCode(27);
const U = await load('util.mjs');
const { C, strip, displayWidth, wrap } = U;

/** 這一行裡的每一個 ESC，後面都必須接著一段完整的 SGR */
const escIntact = (line) => {
  for (let i = line.indexOf(ESC); i >= 0; i = line.indexOf(ESC, i + 1)) {
    if (!/^\x1b\[[0-9;]*m/.test(line.slice(i))) return false;
  }
  return true;
};

/* 幾則長得像真的新聞：色碼在開頭、在中間、在結尾都有 */
const SAMPLES = [
  C.Grn + '共管協議 +7' + C.reset + '　三個代表團在日內瓦多留了一個晚上，最後沒有人對外說明談了什麼。',
  C.gray + '星際之門又一批機櫃通電，算力 +2.4。整座園區的用電量已經超過一座中型城市。' + C.reset,
  C.Mag + '⚡ 接近迴圈閉合的那一格（能力 70）。過了那裡，成長率就有一部分不再是你的，' +
    '而監督的人數不會跟著一起長。' + C.reset,
  C.Red + '⚠ 三個締約方連續兩季沒有提交申報。公約正在變回一張紙，秘書處說現在還救得回來。' + C.reset,
  '你的研究代理人在無人值班的週末推進了一項實驗。能力 +0.8',
];

describe('業界動態要折行，而且不能折壞色碼', () => {
  test('處理色碼的那個函式只有一份', async () => {
    /*
     * 這個專案被咬過的傷：refs.mjs 與 audit.mjs 那一對同功能的版面邏輯，
     * 有一次只改了一邊。而且兩份裡看起來像預設選項的那個名字（wrap）才是壞的那個。
     * 現在 screens.mjs 不准再長出第二個折行函式。
     */
    const screens = await load('screens.mjs');
    assert.equal(screens.wrapTinted, undefined,
      'screens.mjs 又有一個自己的折行函式了 —— 色碼的處理要留在 wrap() 裡');
  });

  test('不帶色碼的字串，折出來還是不帶色碼', () => {
    /*
     * 走純文字那條路的呼叫端（全遊戲的敘事都是）不能因為這件事多出一個結尾的
     * reset —— 那會讓 --audit 量到的寬度跟玩家看到的差開。
     * 斷行規則本身沒變的逐位元組證明在 wrap-ansi.test.mjs。
     */
    const t = '一句沒有任何色碼的長句子，裡面有 GPT-4 這種不能從中間切開的字，' +
              '而且收尾標點不可以掉到下一行開頭。';
    for (const w of [30, 46, 66, 69]) {
      const ls = wrap(t, w);
      assert.ok(ls.every((l) => l.indexOf(ESC) < 0), `width=${w} 憑空多了色碼`);
      assert.ok(ls.some((l) => /GPT-4/.test(l)), `width=${w} 把 GPT-4 切開了`);
      for (const l of ls) assert.ok(displayWidth(l) <= w, `width=${w}：${displayWidth(l)} 欄`);
    }
  });

  test('每一行都在指定寬度以內', () => {
    for (const n of SAMPLES) {
      for (const w of [24, 40, 55, 66, 69]) {
        for (const l of wrap(n, w)) {
          assert.ok(displayWidth(l) <= w, `${displayWidth(l)} 欄 > ${w}：${JSON.stringify(strip(l))}`);
        }
      }
    }
  });

  test('色碼不會被切成兩半', () => {
    /*
     * 逐格掃：把色碼推到每一個可能的折行點上。
     * 切開的後果是行尾留下半截 ESC[，終端把下一行的開頭當成參數吃掉。
     */
    const bad = [];
    for (let n = 1; n <= 60; n++) {
      const txt = '甲'.repeat(n) + C.Red + '乙'.repeat(30) + C.reset;
      for (let w = 20; w <= 69; w++) {
        for (const l of wrap(txt, w)) {
          if (!escIntact(l)) bad.push(`n=${n} w=${w}`);
        }
      }
    }
    assert.deepEqual(bad.slice(0, 8), [], `${bad.length} 組把 ESC 序列切成兩行`);
  });

  test('內容一個字都不能掉', () => {
    for (const n of SAMPLES) {
      for (const w of [24, 40, 66]) {
        const got = wrap(n, w).map(strip).join('');
        const want = wrap(strip(n), w).join('');
        assert.equal(got, want, `width=${w}`);
      }
    }
  });

  test('顏色要跨行 —— 續行不會變回沒有顏色', () => {
    const t = C.Red + '這是一整句都應該是紅色的長句子，長到一定會被折成三行以上，' +
              '第二行與第三行也要是紅的。' + C.reset;
    const ls = wrap(t, 26);
    assert.ok(ls.length >= 3, `只折出 ${ls.length} 行`);
    for (const [i, l] of ls.entries()) {
      assert.ok(l.startsWith(C.Red), `第 ${i + 1} 行沒有帶著上一行還生效的顏色`);
    }
  });

  test('69 欄以上的新聞真的被折開了', () => {
    const long = C.gray + '記者會開了四十分鐘，'.repeat(6) + C.reset;
    assert.ok(displayWidth(strip(long)) > 69);
    const ls = wrap(long, U.screenW - 8);
    assert.ok(ls.length >= 2, '超過一行的新聞沒有被折開');
  });
});
