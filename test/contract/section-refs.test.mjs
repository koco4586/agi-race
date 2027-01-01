/*
 * 註解與文件裡的引用，只拿這一個倉庫的人照著找得到：指文件的章節寫標題、不寫編號，引到的標題在，
 * 倉庫外面才查得到的出處一處都不准寫，用檔名指到的測試檔與代號都在。
 * 為什麼：引用壞掉是沒有聲音的 —— 文件重排、標題改名、測試檔改名或換了代號，指的地方就空了或指到別處，
 * 畫面照畫、測試照過；指到倉庫外面的，這個倉庫的人本來就查不到。
 *
 *   RF1  不准引用章節編號（鎖 0）：編號只是序號，中間插一節就指到別的地方去；寫成「見 MAINTENANCE 的『版面規則』」
 *   RF2  引到的章節標題在三份文件裡找得到（可以只寫前綴）：標題被改掉，這裡就紅
 *   RF3  倉庫外面才查得到的出處不准寫（鎖 0）：比對哪幾種寫法，列在同一個資料夾的 outside-refs.json，一列一種；有一處就紅，
 *        命中的每一處一行寫哪一支檔、第幾行、哪一種、哪幾個字；超過 10 處只列前 10 條，前面先寫歸成哪幾種、在哪幾支檔
 *   RF4  用檔名指到的測試檔都在；檔名後面接著代號的（「#代號」、空一格或「的」再接代號），那一支裡有以那個代號開頭的測試（鎖 0）
 *   RF5  outside-refs.json 每一列的例句：寫在「會中」的每一句，那一列都比對得到；寫在「不會中」的每一句，那一列都比對不到
 *
 * 規矩「註解與文件裡的引用照著找得到」：這一支是家，整支都檢查它。
 *
 * 這跟 module-headers.test.mjs 從模組檔頭拿掉的章節編號是同一件事的兩半：那一條清的是「我是第幾節」，RF1 清的是「去看第幾節」。
 *
 * 掃的是註解不是 src/ 的字串：src/ 裡有大量中文敘事，「公約第 41 條」「第 7 號報告」到處都是，
 * 有幾種字樣在遊戲的字裡是另一個意思。所以先用 tools/classify.mjs 逐字元分類，只在標成註解的字元上比對
 * （換行原位保留，行號對得上）；三份文件整份掃。RF3 另讀測試名（跟抽「哪一支在檢查」那一張表的是同一套，
 * tools/doc-blocks.mjs 的 testNames）與 test/ 底下每一支 .mjs 的字串（斷言的訊息、清單裡寫的理由）：
 * 正規表示式字面值不算字串；跟 src/ 裡某一個字串一字不差的，是測試引用來比的遊戲的字，不掃。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify } from '../../tools/classify.mjs';
import { testNames } from '../../tools/doc-blocks.mjs';
import { srcFiles, ROOT, report } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const ROOT_DIR = fileURLToPath(ROOT);
const MDS = ['MAINTENANCE.md', 'ADDING-CONTENT.md', 'AGENTS.md'];

/* 掃的每一份字：三個資料夾的 .mjs 與進入點只留註解（其餘換成空白、換行留著），三份文件整份 */
const SOURCES = [...['src', 'test', 'tools'].flatMap((dir) => srcFiles(path.join(ROOT_DIR, dir)).map((file) => dir + '/' + file)),
  'agi-race.mjs'];
const RAW = Object.create(null);
const KIND = Object.create(null);
const TEXTS = [];
for (const file of SOURCES) {
  RAW[file] = fs.readFileSync(path.join(ROOT_DIR, file), 'utf8');
  KIND[file] = classify(RAW[file]).kind;
  let out = '';
  for (let i = 0; i < RAW[file].length; i++) out += KIND[file][i] === 'm' || RAW[file][i] === LF ? RAW[file][i] : ' ';
  TEXTS.push({ file, text: out });
}
for (const doc of MDS) TEXTS.push({ file: doc, text: fs.readFileSync(path.join(ROOT_DIR, doc), 'utf8') });

/* 每一支測試檔的測試名（test( 與 describe( 都有） */
const TEST_FILES = SOURCES.filter((file) => file.startsWith('test/') && file.endsWith('.test.mjs'));
const NAMES = Object.create(null);
for (const file of TEST_FILES) NAMES[file] = testNames(RAW[file]);

/* 一支檔裡的每一個字面值：open 是開頭那個字元（引號、反引號，或正規表示式的 /），from～to 是裡面那一段在原始碼的位置 */
function literals(file) {
  const out = [];
  let from = -1;
  for (let i = 0; i <= RAW[file].length; i++) {
    if (KIND[file][i] === 's' || (from >= 0 && KIND[file][i] === LF)) {
      if (from < 0) from = i;
    } else if (from >= 0) {
      out.push({ open: RAW[file][from - 1], from, to: i });
      from = -1;
    }
  }
  return out;
}

/* 測試名佔的字元：test( / it( / describe( 第一個參數裡最外層的字串字元（名字另外掃，字串那一份不重算） */
function nameChars(file) {
  const raw = RAW[file];
  const kind = KIND[file];
  let code = '';
  for (let i = 0; i < raw.length; i++) code += kind[i] === 'c' ? raw[i] : ' ';
  const out = new Set();
  for (const m of code.matchAll(/(?<![\w$.])(?:test|it|describe)\(/g)) {
    let depth = 0;
    for (let i = m.index + m[0].length; i < raw.length; i++) {
      if (kind[i] === 's') {
        if (!depth) out.add(i);
        continue;
      }
      if (kind[i] !== 'c') continue;
      if ('([{'.includes(raw[i])) depth++;
      else if (')]}'.includes(raw[i])) {
        if (!depth) break;
        depth--;
      } else if (raw[i] === ',' && !depth) break;
    }
  }
  return out;
}

/* RF3 掃的字串：test/ 底下每一支 .mjs 的字串，扣掉測試名、正規表示式字面值與跟 src/ 某一個字串一字不差的 */
const SRC_STRINGS = new Set(SOURCES.filter((file) => file.startsWith('src/'))
  .flatMap((file) => literals(file).filter((one) => one.open !== '/').map((one) => RAW[file].slice(one.from, one.to))));
const STRINGS = SOURCES.filter((file) => file.startsWith('test/')).map((file) => {
  const names = file.endsWith('.test.mjs') ? nameChars(file) : new Set();
  const text = RAW[file].split('').map((ch) => (ch === LF ? LF : ' '));
  for (const one of literals(file)) {
    if (one.open === '/' || SRC_STRINGS.has(RAW[file].slice(one.from, one.to))) continue;
    for (let i = one.from; i < one.to; i++) if (RAW[file][i] !== LF && !names.has(i)) text[i] = RAW[file][i];
  }
  return { file, text: text.join('') };
});

const lineOf = (text, idx) => text.slice(0, idx).split(LF).length;

/** 逐份掃一個樣式，回傳命中的位置。 */
function scan(re) {
  const hits = [];
  for (const { file, text } of TEXTS) {
    for (const m of text.matchAll(re)) hits.push({ f: file, n: lineOf(text, m.index), s: m[0], g: m[1] });
  }
  return hits;
}

/* 單一編號與並列編號都算，前面有沒有 MAINTENANCE 也都算 —— 少了那個字反而更糟，
   連指的是哪一份文件都要用猜的。（這裡不能寫出實際的例子，會被自己掃到。） */
const NUMBERED = /第\s*\d+(?:\s*[、，,]\s*\d+)*\s*節/g;
const TITLED = /『([^』]*)』/g;

/** 三份文件的章節標題，去掉 `` ` ``。 */
function headings() {
  return MDS.flatMap((f) => fs.readFileSync(path.join(ROOT_DIR, f), 'utf8').split(LF)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('## '))
    .map((l) => l.slice(3).split('`').join('').trim()));
}

/*
 * 倉庫外面才查得到的出處有哪幾種寫法，一列一種，連每一列的例句都寫在 OUTSIDE_FILE，每一欄怎麼讀寫在那一份的開頭。
 * 詞與例句不寫在這一支：RF3 連這一支的註解與字串也掃，寫了就掃到自己。
 * src/ 的字串（遊戲的字）不掃。註解、測試名與 test/ 底下自己寫的字串裡寫到遊戲裡的人，用代名詞寫他決定了什麼，RF3 也會失敗：
 * 改寫成那個人的名字。
 */
const OUTSIDE_FILE = 'test/contract/outside-refs.json';
const OUTSIDE = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, OUTSIDE_FILE), 'utf8')).表;
const NEAR = '中間隔六個字以內也算';
const BEFORE = '前面緊接這些字的不算';
const AFTER = '後面緊接這些字的不算';
const COLUMNS = ['名字', '正規表示式', '詞', NEAR, '不算', BEFORE, AFTER, '會中', '不會中'];

/* 從 at 起略過空白（換行也算空白），回傳下一個不是空白的位置 */
function pastBlank(text, at) {
  let end = at;
  while (end < text.length && !text[end].trim()) end++;
  return end;
}

/* at 那裡是不是 mark 代表的字：「#」是一個數（前面可以帶比較的記號與正負號），「A」是一個大寫英文字母。
   是就回傳那幾個字後面的位置，不是就回傳 -1 */
function pastMark(text, at, mark) {
  if (at >= text.length) return -1;
  if (mark === 'A') return text[at] >= 'A' && text[at] <= 'Z' ? at + 1 : -1;
  let start = '≤≥<>＜＞='.includes(text[at]) ? pastBlank(text, at + 1) : at;
  if (start < text.length && '-−+'.includes(text[start])) start++;
  let end = start;
  while (end < text.length && text[end] >= '0' && text[end] <= '9') end++;
  return end > start ? end : -1;
}

/* text 從 at 起是不是 word 這一個詞：是就回傳詞後面的位置，不是就回傳 -1 */
function pastWord(text, at, word) {
  let end = at;
  for (let i = 0; i < word.length; i++) {
    if (word[i] === ' ') end = pastBlank(text, end);
    else if (word[i] !== '#' && word[i] !== 'A') {
      if (text[end] !== word[i]) return -1;
      end++;
    } else {
      end = pastMark(text, end, word[i]);
      if (end < 0) return -1;
      if (word[i + 1] !== '、' || word[i + 2] !== word[i]) continue;
      /* 「#、#」「A、A」：隔開寫的兩個以上，一路比到沒有下一個為止 */
      let count = 1;
      for (let gap = pastBlank(text, end); gap < text.length && '、，,～~'.includes(text[gap]); gap = pastBlank(text, end)) {
        const next = pastMark(text, pastBlank(text, gap + 1), word[i]);
        if (next < 0) break;
        end = next;
        count++;
      }
      if (count < 2) return -1;
      i += 2;
    }
  }
  return end;
}

/* 一個詞在 text 裡的每一處，寫成 [從哪裡, 到哪裡]。先找詞的第一個字，所以第一個字要是照字面的字 */
function spotsOf(text, word) {
  const spots = [];
  for (let at = text.indexOf(word[0]); at >= 0; at = text.indexOf(word[0], at + 1)) {
    const end = pastWord(text, at, word);
    if (end >= 0) spots.push([at, end]);
  }
  return spots;
}

/* 一組兩個詞，中間隔六個字以內的每一處；隔著的字裡有全形的逗號、句號或分號就不算 */
function nearSpots(text, [first, second]) {
  const spots = [];
  for (const [from, to] of spotsOf(text, first)) {
    for (let at = to; at <= to + 6; at++) {
      const end = pastWord(text, at, second);
      if (end >= 0) spots.push([from, end]);
      if (end >= 0 || at >= text.length || '，。；'.includes(text[at])) break;
    }
  }
  return spots;
}

/* 表上的一列在 text 裡中的每一處：從哪裡起、中的是哪幾個字。重疊的幾處併成一處 */
function hitsOf(row, text) {
  if (row.正規表示式) {
    return [...text.matchAll(new RegExp(row.正規表示式, 'g'))].map((m) => ({ index: m.index, say: m[0] }));
  }
  const skip = (row.不算 || []).flatMap((word) => spotsOf(text, word));
  const touches = (chars, at) => at >= 0 && at < text.length && (chars || '').includes(text[at]);
  const spots = [
    ...(row.詞 || []).flatMap((word) => spotsOf(text, word)),
    ...(row[NEAR] || []).flatMap((pair) => nearSpots(text, pair)),
  ]
    .filter(([from, to]) => !skip.some(([start, end]) => start < to && from < end))
    .filter(([from, to]) => !touches(row[BEFORE], from - 1) && !touches(row[AFTER], to))
    .sort((one, other) => one[0] - other[0]);
  const merged = [];
  for (const [from, to] of spots) {
    const last = merged.at(-1);
    if (last && from < last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged.map(([from, to]) => ({ index: from, say: text.slice(from, to) }));
}

/* 檔名後面的代號：「#代號」，或空一格、「的」再接代號（一串用「、」接，一段寫成 DR1～DR6） */
const CODE = '[A-Z]+[0-9]+[a-z]?';
const POINTER = new RegExp('((?:[A-Za-z0-9_.-]+/)*)([A-Za-z0-9_-]+)[.]test[.]mjs(?:#([A-Za-z]+[0-9]+[a-z]*)|`?[ \\t]*(?:的[ \\t]*)?('
  + CODE + '(?:[ \\t]*[、～][ \\t]*' + CODE + ')*)(?![A-Za-z0-9_]))?', 'g');
const TAG = /^([A-Z]+)([0-9]+)([a-z]?)$/;
/* 「G16、G17」「DR1～DR6」攤成代號；一段的頭尾字頭不同或倒過來，就只核頭尾兩個 */
function codesOf(list) {
  const out = [];
  for (const part of list.split('、').map((one) => one.trim())) {
    const ends = part.split('～').map((one) => one.trim());
    const [a, b] = ends.map((one) => TAG.exec(one));
    if (ends.length === 2 && a && b && a[1] === b[1] && !a[3] && !b[3] && +a[2] < +b[2]) {
      for (let n = +a[2]; n <= +b[2]; n++) out.push(a[1] + n);
    } else out.push(...ends);
  }
  return out;
}

describe('註解與文件互相引用', () => {
  test('RF1 不准引用章節編號（鎖 0）', () => {
    const bad = scan(NUMBERED).map((h) => `${h.f}:${h.n} ${h.s}`);
    assert.deepEqual(bad, [],
      '這些地方指的是章節編號，文件重排一次就指到別的東西去了，而且不會有任何測試變紅。'
      + LF + '改成引用章節標題，例如「見 MAINTENANCE 的『版面規則』」——'
      + ' grep 得到，改標題會紅，重新編號不會讓它失效：'
      + LF + '  ' + bad.join(LF + '  '));
  });

  test('RF2 引到的章節標題在文件裡找得到', () => {
    const HEADS = headings();
    const bad = [];
    for (const h of scan(TITLED)) {
      /* 允許只寫前綴：『模擬 AI 的偏誤』的標題帶著「（很重要）」，引用不必抄進去。 */
      if (!HEADS.some((t) => t === h.g || t.startsWith(h.g))) bad.push(`${h.f}:${h.n} 『${h.g}』`);
    }
    assert.deepEqual(bad, [],
      '這些引用的章節標題在 ' + MDS.join(' / ') + ' 裡沒有 —— 標題被改過，或是引用抄錯了。'
      + LF + '現有的標題：' + HEADS.join('、')
      + LF + '  ' + bad.join(LF + '  '));
  });

  test('RF3 倉庫外面才查得到的出處不准寫（鎖 0）', (t) => {
    const hits = [];
    const seen = { 註解: 0, 文件: 0, 測試名: 0, 字串: 0 };
    const add = (file, text, where) => {
      seen[where]++;
      for (const row of OUTSIDE) {
        for (const { index, say } of hitsOf(row, text)) {
          hits.push({ file, line: lineOf(text, index), say: row.名字 + '：' + where + '裡「' + say + '」' });
        }
      }
    };
    for (const { file, text } of TEXTS) add(file, text, MDS.includes(file) ? '文件' : '註解');
    for (const file of TEST_FILES) for (const one of NAMES[file]) add(file, LF.repeat(one.line - 1) + one.name, '測試名');
    for (const { file, text } of STRINGS) add(file, text, '字串');
    t.diagnostic('RF3 掃了註解 ' + seen.註解 + ' 支、文件 ' + seen.文件 + ' 份、測試名 ' + seen.測試名 + ' 條、字串 ' + seen.字串
      + ' 支，命中 ' + hits.length + ' 處');
    assert.ok(Object.values(seen).every((n) => n > 0), 'RF3 有一種地方一份都沒掃到（註解 ' + seen.註解 + '、文件 ' + seen.文件
      + '、測試名 ' + seen.測試名 + '、字串 ' + seen.字串 + '）：掃的範圍壞了');
    hits.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
    const bad = hits.map((one) => one.file + ':' + one.line + '：' + one.say);
    assert.equal(bad.length, 0, report('RF3 倉庫外面才查得到的出處（只讀這個倉庫的人照著找不到：拿掉，把為什麼用一句白話寫在原地；指作者的改寫成「作者」）', bad));
  });

  test('RF4 用檔名指到的測試檔與代號都在', (t) => {
    const byBase = Object.create(null);
    for (const file of TEST_FILES) (byBase[path.basename(file, '.test.mjs')] = byBase[path.basename(file, '.test.mjs')] || []).push(file);
    const seen = Object.assign(Object.create(null), { src: 0, test: 0, tools: 0, docs: 0 });
    let codes = 0;
    const broken = [];
    for (const { file, text } of TEXTS) {
      for (const m of text.matchAll(POINTER)) {
        seen[MDS.includes(file) ? 'docs' : file.split('/')[0]]++;
        const dir = m[1].replace(/^test\//, '').replace(/\/$/, '');
        const hit = (byBase[m[2]] || []).filter((one) => !dir || one === 'test/' + dir + '/' + m[2] + '.test.mjs');
        const where = file + ':' + lineOf(text, m.index) + ' 「' + m[0] + '」：';
        if (hit.length !== 1) {
          broken.push(where + (hit.length ? '對到 ' + hit.length + ' 支同名的檔，寫上層' : '沒有這一支測試檔'));
          continue;
        }
        const want = m[3] ? [m[3]] : m[4] ? codesOf(m[4]) : [];
        codes += want.length;
        const gone = want.filter((tag) => !NAMES[hit[0]].some(({ name }) => name === tag || name.startsWith(tag + ' ')));
        if (gone.length) broken.push(where + hit[0] + ' 裡沒有以「' + gone.join(' 」「') + ' 」開頭的測試');
      }
    }
    const total = Object.values(seen).reduce((a, b) => a + b, 0);
    t.diagnostic('RF4 指到測試檔的 ' + total + ' 處（帶代號的 ' + codes + ' 個），指不到的 ' + broken.length + ' 處');
    assert.ok(Object.values(seen).every((n) => n > 0), 'RF4 有一類一處指到測試檔的都沒掃到（src ' + seen.src + '、test ' + seen.test
      + '、tools ' + seen.tools + '、三份文件 ' + seen.docs + '）：掃的範圍或樣式壞了');
    assert.deepEqual(broken, [], 'RF4 這些地方指到的測試檔或代號不在（檔改了名、那一條換了代號，或寫錯了）：'
      + LF + '  ' + broken.join(LF + '  '));
  });

  test('RF5 outside-refs.json 的例句：「會中」的都比對得到，「不會中」的都比對不到', () => {
    const bad = [];
    for (const [at, row] of OUTSIDE.entries()) {
      const where = OUTSIDE_FILE + ' 的「' + row.名字 + '」：';
      const words = [...(row.詞 || []), ...(row.不算 || []), ...(row[NEAR] || []).map(([first]) => first)];
      const unknown = Object.keys(row).filter((key) => !COLUMNS.includes(key));
      if (unknown.length) bad.push(where + '沒有這一欄：' + unknown.join('、'));
      if (!row.正規表示式 === !row.詞) bad.push(where + '「詞」與「正規表示式」要恰好寫一欄');
      if (OUTSIDE.findIndex((one) => one.名字 === row.名字) !== at) bad.push(where + '跟前面的一列同名，紅的時候分不出是哪一列');
      for (const word of words.filter((one) => ' #A'.includes(one[0]))) {
        bad.push(where + '詞的第一個字要照字面，不能是空白或記號：' + word);
      }
      for (const [key, want] of [['會中', true], ['不會中', false]]) {
        const lines = row[key] || [];
        if (lines.length < 2) bad.push(where + '「' + key + '」的例句不到兩句');
        for (const line of lines) {
          const got = hitsOf(row, line).map(({ say }) => '「' + say + '」');
          if (want && !got.length) bad.push(where + '會中的例句比對不到：' + line);
          if (!want && got.length) bad.push(where + '不會中的例句中了' + got.join('、') + '：' + line);
        }
      }
    }
    assert.equal(bad.length, 0, report('RF5 表上有一列跟它的例句對不上，或欄位寫錯了', bad));
  });
});
