import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, report, srcFiles } from '../helpers.mjs';

/*
 * 41 是彩蛋，只留在要緊的地方：第 41 條與提到它的每一頁、全員大會第四十一分鐘與它的回呼、第 41 輪、紅隊報告第 41 頁、
 * 第 41 條演練的四十一分鐘、「百分之四十一」那一則、評估套件第 41 項；考據頁的真實數照原文；叢集用掉全縣電的那一句寫 41 也放行，最多一處。
 * 其餘各頁自己的數換掉了，同一件事的幾處是同一個數。
 *
 *   FO1  換掉的同一件事：SAME 每一組的幾處是同一個數，不是 41 也不是 31；叢集用掉的電，通用與台北兩版同一個數，
 *        杭州那一版是同一個數或那一格的原字 41
 *   FO2  掃 src/ 每一個字串字面值（tools/classify.mjs 標成字串內容的那一段；註解與程式碼不算，網址那一段先挖掉）：
 *        「四十一」與獨立的 41（前不接數字或小數點、後不接數字或「.數字」：41.2 萬、417、1941 不算）每一處都落在
 *        KEEP 某一列的片段裡，每一列的處數在 [min, max] 之內
 *   FO3  重現計畫三個數加起來等於總數、「那 N 個裡面」的 N 等於沒重現的那一個數
 *   FO4  民調那一則（業界動態）等級是 [3, 4]
 *
 * KEEP 一列是 [檔（src/ 底下）, 片段, min, max]：一處 41 落在那一列的片段某一次出現的範圍裡，就算那一列的一處。
 * 列的順序照上面那一組的順序；工具頁（audit、preview、sim）只有第 41 條的標籤。
 */

const LF = String.fromCharCode(10);
const ANY = Infinity;

/* 「四十一」與獨立的 41 */
const FORTY_ONE = /四十一|(?<![0-9.])41(?![0-9]|[.][0-9])/g;
/* 網址：https:// 起、到第一個空白或非 ASCII 字元為止（[!-~] 是 0x21～0x7E 的整段，有意的範圍） */
const URL = /https?:[/][/][!-~]+/g;

const KEEP = [
  ['storylines/accord.mjs', '第 41 條', 1, ANY],
  ['events/rival-aurelian.mjs', '第 41 條', 1, ANY],
  ['events/rival-changming.mjs', '第 41 條', 1, ANY],
  ['events/rival-covenant.mjs', '第 41 條', 1, ANY],
  ['events/rival-helion.mjs', '第 41 條', 1, ANY],
  ['refs.mjs', '第 41 條', 1, ANY],
  ['audit.mjs', '第 41 條', 1, ANY],
  ['preview.mjs', '第 41 條', 1, ANY],
  ['sim.mjs', '第 41 條', 1, ANY],
  ['events/event-pack-2.mjs', '全員大會第四十一分鐘', 1, 1],
  ['events/event-pack-3.mjs', '第四十一分鐘站起來問問題', 1, 1],
  ['refs.mjs', '「全員大會第四十一分鐘的那個問題」', 1, 1],
  ['storylines/secret.mjs', '第 41 輪', 1, 1],
  ['storylines/secret.mjs', '第四十一輪', 1, 1],
  ['refs.mjs', '「第 41 輪，它說了一句沒有人教過它的話」', 1, 1],
  ['actions.mjs', '紅隊報告第 41 頁', 1, 1],
  ['storylines/accord.mjs', '紅隊報告第 41 頁', 1, ANY],
  ['storylines/accord.mjs', '紅隊報告的第 41 頁', 1, ANY],
  ['storylines/accord.mjs', '第九十五百分位：四十一分鐘', 1, 1],
  ['historics/historics-1.mjs', '百分之四十一', 1, ANY],
  ['historics/historics-1.mjs', '效率 +41%', 1, 1],
  ['refs.mjs', '「百分之四十一」', 1, 1],
  ['safety.mjs', '評估套件在第 41 項', 1, 1],
  ['refs.mjs', '58 個目標中的 41 個', 1, 1],
  ['events/event-pack-1.mjs', '你們的叢集用掉全縣 41% 的電，', 0, 1],
];

/* 數字：阿拉伯數字或一到九百九十九的國字 */
const NUM = '([0-9]+|[零一二三四五六七八九十百兩]+)';
const DIGIT = Object.assign(Object.create(null), { 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 });
function numberOf(text) {
  if (/^[0-9]+$/.test(text)) return Number(text);
  let n = 0;
  let cur = 0;
  for (const ch of text) {
    if (ch in DIGIT) cur = DIGIT[ch];
    else if (ch === '十') { n += (cur || 1) * 10; cur = 0; }
    else if (ch === '百') { n += (cur || 1) * 100; cur = 0; }
    else return NaN;
  }
  return n + cur;
}

/* SAME 一組是 [名字, [[檔, 正規式（第一個括號是那個數）, 幾處], …]]：每一處的數相同 */
const re = (pre, post) => new RegExp(pre + NUM + post, 'g');
const SAME = [
  ['記者的那一題', [['events/event-pack-1.mjs', re('第 ', ' 題附的文件編號是 EVAL-007'), 2]]],
  ['已知限制清單的條數', [['events/event-pack-2.mjs', re('已知限制清單有', '條'), 1],
    ['events/event-pack-2.mjs', re('已知限制那一頁，現在有', '條'), 1]]],
  ['合約沒讀到的那一頁', [['events/event-pack-3.mjs', re('那份合約的第', '頁它沒有讀'), 1],
    ['events/event-pack-3.mjs', re('在第', '頁，中間偏上'), 1], ['refs.mjs', re('「那份合約的第', '頁它沒有讀」'), 1]]],
  ['憲章的修改處數', [['events/rival-covenant.mjs', re('', '處修改'), 2]]],
  ['那份清單的完整版本', [['historics/historics-1.mjs', re('完整版本有', '件'), 1],
    ['historics/historics-1.mjs', re('那份', '件的清單。'), 1]]],
  ['重現計畫的實驗數', [['historics/historics-2.mjs', re('', '個實驗裡，'), 1],
    ['historics/historics-2.mjs', re('最關鍵的', '個實驗'), 1], ['historics/historics-2.mjs', re('再談', '個實驗'), 1],
    ['historics/historics-2.mjs', re('', '份預先登記文件'), 1]]],
];

/* 一個檔裡每一個字串字面值的內容（網址挖成空白）與它開頭的行號 */
function literalsOf(src) {
  const { kind } = classify(src);
  const out = [];
  let at = -1;
  for (let i = 0; i <= src.length; i++) {
    const inside = i < src.length && kind[i] === 's';
    if (inside && at < 0) at = i;
    if (!inside && at >= 0) {
      const text = src.slice(at, i).replace(URL, (m) => ' '.repeat(m.length));
      out.push({ text, line: src.slice(0, at).split(LF).length });
      at = -1;
    }
  }
  return out;
}

const LITERALS = Object.create(null);
for (const rel of srcFiles()) LITERALS[rel] = literalsOf(fs.readFileSync(path.join(SRC_DIR, rel), 'utf8'));

/* 一個檔裡照正規式讀到的每一個數 */
const numbersIn = (rel, pattern) => (LITERALS[rel] || []).flatMap(({ text }) => [...text.matchAll(pattern)].map((m) => numberOf(m[1])));

const { FLAVOR, PACK1_ORIGIN_WORDS } = await import('../../src/events/event-pack-1.mjs');

describe('41 只留在要緊的地方，換掉的幾處同一件事同一個數', () => {
  test('FO1 換掉的同一件事每一處同一個數、不是 41 也不是 31（叢集用掉的電三版也是）', () => {
    const bad = [];
    for (const [name, places] of SAME) {
      const got = places.flatMap(([rel, pattern, n]) => {
        const nums = numbersIn(rel, pattern);
        if (nums.length !== n) bad.push(name + '：' + rel + ' ' + pattern + ' 讀到 ' + nums.length + ' 處（要 ' + n + '）');
        return nums;
      });
      if (new Set(got).size !== 1) bad.push(name + '：幾處的數不同 ' + got.join('、'));
      else if (got[0] === 41 || got[0] === 31 || Number.isNaN(got[0])) bad.push(name + '：那個數是 ' + got[0]);
    }

    const power = (text) => numberOf(((typeof text === 'string' ? text : '').match(/([0-9]+)%/) || [])[1] || 'x');
    const plain = numbersIn('events/event-pack-1.mjs', re('你們的叢集用掉全郡 ', '% 的電'));
    const taipei = power(PACK1_ORIGIN_WORDS.taipei && PACK1_ORIGIN_WORDS.taipei.townPower);
    const hangzhou = power(PACK1_ORIGIN_WORDS.hangzhou && PACK1_ORIGIN_WORDS.hangzhou.townPower);
    if (plain.length !== 1) bad.push('叢集用掉的電：通用那一版讀到 ' + plain.length + ' 處（要 1）');
    else {
      if (plain[0] === 41 || plain[0] === 31) bad.push('叢集用掉的電：通用那一版是 ' + plain[0]);
      if (taipei !== plain[0]) bad.push('叢集用掉的電：台北那一版 ' + taipei + '、通用那一版 ' + plain[0]);
      if (hangzhou !== plain[0] && hangzhou !== 41) bad.push('叢集用掉的電：杭州那一版 ' + hangzhou + '、通用那一版 ' + plain[0]);
    }
    assert.equal(bad.length, 0, report('換掉的同一件事幾處的數不對（哪一件：哪裡不對）', bad));
  });

  test('FO2 src/ 的「四十一」與獨立的 41 只落在留著的那一組，每一列的處數在上下限內', () => {
    const hits = (text) => [...text.matchAll(FORTY_ONE)].length;
    assert.deepEqual(['第 41 條', '41.2 萬', '417 筆', '1941 年', '0.41', '兩百四十一頁', '41% 的人'].map(hits), [1, 0, 0, 0, 0, 1, 1],
      '掃描的正規式比對錯了');

    const bad = [];
    const used = KEEP.map(() => 0);
    for (const [rel, lits] of Object.entries(LITERALS)) {
      for (const { text, line } of lits) {
        for (const m of text.matchAll(FORTY_ONE)) {
          const from = m.index;
          const to = from + m[0].length;
          const k = KEEP.findIndex(([file, frag]) => {
            if (file !== rel) return false;
            for (let p = text.indexOf(frag); p >= 0; p = text.indexOf(frag, p + 1)) if (p <= from && to <= p + frag.length) return true;
            return false;
          });
          if (k < 0) bad.push(rel + ':' + line + '　' + text.trim().slice(0, 60));
          else used[k]++;
        }
      }
    }
    KEEP.forEach(([file, frag, min, max], k) => {
      if (used[k] < min || used[k] > max) bad.push('KEEP ' + file + ' 「' + frag + '」：' + used[k] + ' 處（要 ' + min + '～' + max + '）');
    });
    assert.equal(bad.length, 0, report('41 落在留著的那一組以外，或留著的那一列處數不對（檔:行 或 KEEP 那一列：哪裡不對）', bad));
  });

  test('FO3 重現計畫三個數加起來等於實驗總數，「那 N 個裡面」是沒重現的那一個數', () => {
    const bad = [];
    const result = new RegExp(NUM + '個實驗裡，' + NUM + '個重現了。' + NUM + '個部分重現。' + NUM + '個沒有。', 'g');
    const parts = (LITERALS['historics/historics-2.mjs'] || []).flatMap(({ text }) =>
      [...text.matchAll(result)].map((m) => m.slice(1, 5).map(numberOf)));
    const tail = numbersIn('historics/historics-2.mjs', re('那', '個裡面，有兩個是'));
    if (parts.length !== 1) bad.push('重現計畫的結果那一句讀到 ' + parts.length + ' 處（要 1）');
    else {
      const [total, ok, half, none] = parts[0];
      if (ok + half + none !== total) bad.push('重現計畫：' + ok + '＋' + half + '＋' + none + ' 不等於 ' + total);
      if (tail.length !== 1 || tail[0] !== none) bad.push('重現計畫：「那 N 個裡面」是 ' + tail.join('、') + '，沒重現的是 ' + none);
    }
    assert.equal(bad.length, 0, report('重現計畫的數對不上', bad));
  });

  test('FO4 民調那一則業界動態的等級是 L3 到 L4', () => {
    const poll = FLAVOR.filter((f) => typeof f.t === 'string' && f.t.includes('的人已經每天跟模型說話超過一小時'));
    assert.equal(poll.length, 1, '民調那一則：業界動態裡有 ' + poll.length + ' 則（要 1）');
    assert.equal(JSON.stringify(poll[0].lv), '[3,4]', '民調那一則：等級 ' + JSON.stringify(poll[0].lv) + '（要 [3,4]）');
  });
});
