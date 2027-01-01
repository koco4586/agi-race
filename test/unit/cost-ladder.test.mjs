/*
 * 成本梯：「一點能力要花多少錢」＝ eraInflation(v) / gainDecay(v)。
 *
 * 這個數字不在任何一個常數裡 —— 它是遞減（gainDecay）與漲價（eraInflation）兩條曲線疊出來的，
 * 所以改其中一條就會動到它，而且 --sim 不會印出來。只讀其中一條會得到
 * 1.2 倍或 2.9 倍，兩個都不是玩家感覺到的那個數字。
 *
 * 「每級 N 倍」寫在兩個地方：MAINTENANCE 的『數值規則』與 derive.mjs 的註解。曲線改了兩處都要改，
 * 而下一個要調曲線的人讀的正是這兩處。玩家看不到這個數字（遊戲說明那一頁不寫錢的尺度）。
 *
 * 所以這裡量一次曲線本身，然後拿去對那兩份文件，文件漂移在這裡會變成紅字：
 *   每跨一級，一點能力貴多少 —— 量曲線本身
 *   derive.mjs 的註解引用的倍率要跟量到的一致 —— 對 derive.mjs 的註解
 *   MAINTENANCE 的『數值規則』寫的倍率要跟量到的一致 —— 對 MAINTENANCE
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, SRC_DIR } from '../helpers.mjs';

const { eraInflation, gainDecay } = await import('../../src/derive.mjs');
const SRC = fs.readFileSync(path.join(SRC_DIR, 'derive.mjs'), 'utf8');
const MD = fs.readFileSync(path.join(fileURLToPath(ROOT), 'MAINTENANCE.md'), 'utf8');

/* 一點能力的價碼。等級寬 10，所以量的是相隔十點的兩個位置。 */
const cost = (v) => eraInflation(v) / gainDecay(v);

/* 兩種取樣：等級中心（5、15、…）與等級邊界（10、20、…）。
   兩種量到的結果一致，都留著當交叉驗證。 */
const step = (v) => cost(v + 10) / cost(v);
const stepAt = (L) => cost((L + 1) * 10) / cost(L * 10);

/* 等級中心：L0 是 5、L9 是 95。eraInflation 在 100 封頂，所以 L9→L10 那一級
   量出來會是假的（2.21），不列入 —— 遊戲也不會有人停在那裡。 */
const CENTERS = [5, 15, 25, 35, 45, 55, 65, 75, 85];
const EARLY = step(5);      // 兩端都在 gainDecay 的轉折（50）之前
const LATE = step(65);      // 兩端都在轉折之後
const SPAN = step(45);      // 跨過轉折的那一級

describe('每跨一級，一點能力貴多少', () => {
  test('每一級都落在為了遊戲性定的 3 ~ 7 倍裡', () => {
    /* 每級 3 ~ 7 倍是為了遊戲性定的區間，為什麼這樣定寫在 MAINTENANCE『數值規則』與 derive.mjs 的註解。
       跌出這個區間就不是「貼在下緣」，是脫鉤。 */
    for (const v of CENTERS) {
      const r = step(v);
      assert.ok(r >= 3 && r <= 7, `L${Math.floor(v / 10)} → L${Math.floor(v / 10) + 1} 是 ${r.toFixed(2)} 倍`);
    }
  });

  test('後段比前段陡 —— 現實的減速發生在後段', () => {
    assert.ok(LATE > EARLY, `前段 ${EARLY.toFixed(2)}、後段 ${LATE.toFixed(2)}`);
    assert.ok(SPAN > EARLY && SPAN < LATE, `跨轉折那一級 ${SPAN.toFixed(2)} 應該落在兩者之間`);
  });

  test('前段與後段各自是穩定的一個數', () => {
    const front = [1, 2, 3, 4].map(stepAt);
    const back = [5, 6, 7, 8, 9].map(stepAt);
    for (const a of front) assert.ok(Math.abs(a - front[0]) < 0.01, `前段不齊：${front.join(' ')}`);
    for (const a of back) assert.ok(Math.abs(a - back[0]) < 0.01, `後段不齊：${back.join(' ')}`);
    assert.ok(back[0] > front[0] + 0.2,
      `後段應該比前段陡（gainDecay 在 50 以上每 26 點減半）：前 ${front[0]} 後 ${back[0]}`);
  });

  test('L0→L1 是邊界效果，不是曲線的性質', () => {
    /* gainDecay 的指數在 0 以下被夾住，所以第一級量起來比較平。
       寫文件的時候不要把它算進「每級幾倍」，那會把平均拉低。 */
    assert.ok(stepAt(0) < stepAt(1) - 0.5, `L0→L1 ${stepAt(0)} 沒有比後面平`);
  });

  test('那個倍率不在 gainDecay 身上 —— gainDecay 自己每級只有一點幾倍', () => {
    for (const v of CENTERS) {
      const d = gainDecay(v) / gainDecay(v + 10);
      assert.ok(d > 1 && d < 1.5, `gainDecay 在 L${Math.floor(v / 10)} 自己就跳了 ${d.toFixed(2)} 倍`);
    }
    assert.ok(eraInflation(15) / eraInflation(5) < 3, 'eraInflation 自己每級也不到 3 倍 —— 兩條疊起來才是成本梯');
  });
});

describe('derive.mjs 的註解引用的倍率要跟量到的一致', () => {
  /*
   * 註解可以改寫，但改寫的時候要連這裡的樣式一起改 —— 這幾條檢查的正是
   * 「數字留在原地、世界卻變了」那種壞法，它不會讓任何測試變紅，
   * 也不會讓任何畫面變醜，只會讓下一個人算錯。
   */
  const quoted = (re, what) => {
    const m = SRC.match(re);
    assert.ok(m, `derive.mjs 的註解裡找不到${what}那一句（樣式：${re}）—— ` +
      '改寫沒關係，把這個測試的樣式一起改');
    return m.slice(1).map(Number);
  };
  const same = (got, want, label) =>
    assert.ok(Math.abs(got - want) <= 0.02,
      `註解寫${label} ${got}，量到的是 ${want.toFixed(2)}`);

  test('「遊戲實際是每級 N ~ M 倍」', () => {
    const [lo, hi] = quoted(/遊戲實際是每級 ([\d.]+) ?~ ?([\d.]+) 倍/, '遊戲實際的每級倍率');
    same(lo, EARLY, '前段');
    same(hi, LATE, '後段');
  });

  test('「前段 N 倍、後段 M 倍」', () => {
    const [lo, hi] = quoted(/前段 ([\d.]+) 倍、後段 ([\d.]+) 倍/, '現在這組分母的前後段倍率');
    same(lo, EARLY, '前段');
    same(hi, LATE, '後段');
  });

  test('「gainDecay 自己每級只有 N ~ M 倍」與「eraInflation 自己每級 N 倍」', () => {
    const [lo, hi] = quoted(/gainDecay 自己每級只有 ([\d.]+) ?~ ?([\d.]+) 倍/, 'gainDecay 自己的每級倍率');
    same(lo, gainDecay(5) / gainDecay(15), 'gainDecay 前段');
    same(hi, gainDecay(65) / gainDecay(75), 'gainDecay 後段');
    const [era] = quoted(/eraInflation 自己每級 ([\d.]+) 倍/, 'eraInflation 自己的每級倍率');
    same(era, eraInflation(15) / eraInflation(5), 'eraInflation');
  });
});

describe('MAINTENANCE 的『數值規則』寫的倍率要跟量到的一致', () => {
  const TITLE = '數值規則';
  /* 從標題切到下一個 ## —— 標題改掉這裡就紅，而編號改掉不會。 */
  const section = () => {
    const a = MD.indexOf('\n## ' + TITLE);
    assert.ok(a >= 0, `MAINTENANCE.md 裡找不到『${TITLE}』這一節`);
    const b = MD.indexOf('\n## ', a + 1);
    const sec = MD.slice(a, b < 0 ? MD.length : b);
    assert.ok(sec.length > 500, `『${TITLE}』短得不像那一節`);
    return sec;
  };

  test('『數值規則』寫的前段／後段跟量到的一樣', () => {
    const sec = section();
    const m = /前段\s*([\d.]+)[^\n]*?後段\s*([\d.]+)/.exec(sec);
    assert.ok(m, '『數值規則』沒有寫出前段／後段的逐級比 —— 這個數字沒有常數可以查，只能寫在文件上');
    const [, front, back] = m.map(Number);
    assert.ok(Math.abs(front - stepAt(1)) < 0.06,
      `文件寫前段 ${front}，實測 ${stepAt(1).toFixed(2)}`);
    assert.ok(Math.abs(back - stepAt(6)) < 0.06,
      `文件寫後段 ${back}，實測 ${stepAt(6).toFixed(2)}`);
  });

  test('提到舊倍率的時候要講明那是舊的', () => {
    /*
     * 2.3 倍是 eraInflation 的分母還是 16 的年代算的。當成歷史寫出來有用（下一個調曲線
     * 的人會知道為什麼看到的數字對不上），當成現值留著就會被照著回推。
     */
    const stale = section().split('\n')
      .filter((l) => /2\.3\s*倍/.test(l) && !/舊|寫過|年代|以前/.test(l));
    assert.deepEqual(stale, [], '這幾行把 2.3 倍當成現在的值：\n  ' + stale.join('\n  '));
  });
});
