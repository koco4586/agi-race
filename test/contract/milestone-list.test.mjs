/*
 * 里程碑是一份完整的清單 —— 打開 milestones.mjs 就是全部的 20 條。
 *
 * 判準是「打開一個檔案、只讀文字，就能自己追到下一個檔案」。拆成兩半過不了：
 * 想改某一條的人從頭讀到尾，會得到一份看起來完整、實際上少一半的清單 ——
 * 而且清單照 at 排好，缺口不會表現成缺口，只會表現成「這個門檻沒有內容」。
 * 補一行「另外半份在那邊」的註解不算數：註解會過期，清單本身不會。
 *
 * 陣列字面值是照 at 由小到大交錯寫下來的，沒有 sort —— 讀的人看到的順序就是
 * 里程碑實際觸發的順序，不用在心裡再排一次。代價是新的一條要插在正確的位置，
 * 接在檔尾不會有 sort 在執行時幫忙補救，底下最後一條檢查的就是這件事。
 *
 * ── 底下四條各什麼時候會失敗 ──
 *
 *   完整   registry.mjs 再往 MILESTONES 裡 push 就紅。
 *   不改   src/ 裡任何檔案（milestones.mjs 以外）動這個陣列就紅 ——
 *          push 只是其中一種，splice / sort / 直接指派同樣掃得到。
 *   不分家 src/ 裡出現第二個里程碑清單的匯出就紅，換個名字也一樣。
 *   有序   at 不是嚴格遞增就紅。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { srcFiles, SRC_DIR } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const FILES = srcFiles();
const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
const lineOf = (src, i) => src.slice(0, i).split(LF).length;

/*
 * 順序有意義：先單獨載入 milestones.mjs 記下它自己那一份，再載入 registry.mjs。
 * registry 是就地改 MILESTONES 的（push 進同一個陣列實例），所以只要它還在加東西，
 * before 與 after 就不會一樣。
 */
const { MILESTONES } = await import('../../src/milestones.mjs');
const before = MILESTONES.map((m) => m.at + ':' + m.key);
await import('../../src/registry.mjs');
const after = MILESTONES.map((m) => m.at + ':' + m.key);

/** 會就地改掉陣列的方法。`sort` 也算 —— 順序是內容的一部分。 */
const MUTATORS = ['push', 'unshift', 'splice', 'sort', 'reverse', 'pop', 'shift', 'fill', 'copyWithin'];

/**
 * 一個檔案裡所有「對 MILESTONES 這個識別字做了什麼」的位置。
 *
 * 掃的是 classify() 挖空之後的骨架，所以中文敘事字串裡剛好寫到這個字不會誤中。
 * 只比對完整的識別字：MILESTONES_EXTRA 那種帶後綴的名字算另一份清單，
 * 由「不分家」那一條檢查。
 */
function touches(f) {
  const src = read(f);
  const { code, kind } = classify(src);
  const out = [];
  const IDENT = /[A-Za-z_$][A-Za-z0-9_$]*/g;
  let m;
  while ((m = IDENT.exec(code))) {
    if (kind[m.index] !== 'c' || m[0] !== 'MILESTONES') continue;
    const rest = code.slice(m.index + m[0].length);
    const call = /^\s*\.\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/.exec(rest);
    if (call && MUTATORS.includes(call[1])) {
      out.push(`${f}:${lineOf(src, m.index)} MILESTONES.${call[1]}(…)`);
      continue;
    }
    /* `MILESTONES[i] = …` 與 `MILESTONES.length = 0` 也是就地改。 */
    if (/^\s*(\[[^\]]*\]|\.\s*length)\s*=[^=]/.test(rest)) {
      out.push(`${f}:${lineOf(src, m.index)} 直接指派`);
    }
  }
  return out;
}

/** 一個檔案的頂層匯出名字。 */
function exportNames(f) {
  const { code } = classify(read(f));
  const out = [];
  const RE = /export\s+(?:const|let|var|function\*?|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
  let m;
  while ((m = RE.exec(code))) out.push(m[1]);
  for (const g of code.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of g[1].split(',')) {
      const n = part.trim().split(/\s+as\s+/).pop().trim();
      if (n) out.push(n);
    }
  }
  return out;
}

describe('里程碑是一份完整的清單', () => {
  test('單獨載入 milestones.mjs 就拿到全部，registry 不再往裡面加', () => {
    assert.deepEqual(after, before,
      'registry.mjs 載入之後 MILESTONES 變了 —— 有人又把一半的清單擺到別的檔案，'
      + '打開 milestones.mjs 的人讀不到這幾條：' + LF + '  '
      + after.filter((k) => !before.includes(k)).join(LF + '  '));
    assert.equal(before.length, 20, `里程碑應該有 20 條，milestones.mjs 只給了 ${before.length} 條`);
  });

  test('src/ 裡沒有別的檔案在改 MILESTONES', () => {
    const bad = FILES.filter((f) => f !== 'milestones.mjs').flatMap(touches);
    assert.deepEqual(bad, [],
      '這幾個地方在別的檔案裡改了里程碑清單，清單就不再是打開一個檔案讀得完的：'
      + LF + '  ' + bad.join(LF + '  '));
  });

  test('src/ 裡沒有第二份里程碑清單', () => {
    const bad = [];
    for (const f of FILES) {
      if (f === 'milestones.mjs') continue;
      for (const n of exportNames(f)) {
        if (/MILESTONE/i.test(n)) bad.push(`${f} 匯出了 ${n}`);
      }
    }
    assert.deepEqual(bad, [],
      '里程碑只住在 milestones.mjs。這幾份要併回去，不是接在 registry 裡：'
      + LF + '  ' + bad.join(LF + '  '));
  });

  test('陣列本身照 at 由小到大排好（所以不需要 sort）', () => {
    const out = [];
    for (let i = 1; i < MILESTONES.length; i++) {
      if (MILESTONES[i].at <= MILESTONES[i - 1].at) {
        out.push(`${MILESTONES[i - 1].key}(${MILESTONES[i - 1].at}) → ${MILESTONES[i].key}(${MILESTONES[i].at})`);
      }
    }
    assert.deepEqual(out, [],
      '這幾條沒有插在正確的位置上。陣列字面值的順序就是觸發順序，'
      + '沒有 sort 會在執行時補救：' + LF + '  ' + out.join(LF + '  '));
  });
});
