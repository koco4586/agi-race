/*
 * 註解與文件裡的引用，只拿這一個倉庫的人照著找得到：指文件的章節寫標題、不寫編號，引到的標題在，
 * 叫人去倉庫外面查的寫法一處都不准有，用檔名指到的測試檔與代號都在。
 * 為什麼：引用壞掉是沒有聲音的 —— 文件重排、標題改名、測試檔改名或換了代號，指的地方就空了或指到別處，
 * 畫面照畫、測試照過；指到倉庫外面的，這個倉庫的人本來就查不到。
 *
 *   RF1  不准引用章節編號（鎖 0）：編號只是序號，中間插一節就指到別的地方去；寫成「見 MAINTENANCE 的『版面規則』」
 *   RF2  引到的章節標題在三份文件裡找得到（可以只寫前綴）：標題被改掉，這裡就紅
 *   RF3  叫人去倉庫外查的寫法不准出現（鎖 0）：比對哪幾種寫法，列在下面的 OUTSIDE，一列一種、列首是它的名字；有一處就紅，
 *        命中的每一處一行寫哪一支檔、第幾行、哪一種；超過 10 處只列前 10 條，前面先寫歸成哪幾種、在哪幾支檔
 *   RF4  用檔名指到的測試檔都在；檔名後面接著代號的（「#代號」、空一格或「的」再接代號），那一支裡有以那個代號開頭的測試（鎖 0）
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
 * 叫人去倉庫外查的寫法，一列一種、列首是它的名字（那邊的表兩列同名）。字樣只寫在正規表示式裡，不寫進註解：
 * 寫了會被自己掃到；這一支的字串也掃，所以每一種的名字也不寫字樣裡的字。有幾種字別處另有用法，字樣收窄到
 * 倉庫外那一種寫法，例如：改動的段號只算兩位數以上，與一個小寫字母可再接數字的（一位數的「第幾段」是內文的段落）；
 * 拿使用者或他指作者的那一種，「使用者」只算後面接定、裁、挑、選、准或「給的」（命令列的使用者給的參數不算），
 * 「他」只算後面接定、裁、挑、選、准再接「的」「過」「定」（「其他」不算）。收窄之後仍分不出來的：src/ 的字串
 * （遊戲的字）不掃，可是註解、測試名與 test/ 底下自己寫的字串裡寫到遊戲裡的人，「他」接那幾個字會紅，改寫成那個人的名字
 */
const OUTSIDE = [
  ['裁定的列號', /第\s*\d+(?:\s*[、～~，,]\s*\d+)*\s*列|裁定\s*\d+/g],
  ['不帶列號的裁定', /照裁定|裁定[：:]|裁過的/g],
  ['改動的編號', /(?<![A-Za-z0-9])b\d+-\d+/g],
  ['改動的代稱', /刀號|刀名|(?:文案|字|修正|收尾)刀/g],
  ['改動的段號', /第\s*(?:\d{2,}|[a-z]\d*)\s*段/g],
  ['修正的代號', /修正\s*[A-Z](?![A-Za-z0-9])/g],
  ['那邊的表', /格位表/g],
  ['那邊的頁與紀錄', /挑字/g],
  ['那邊改檔的腳本', /補丁/g],
  ['派工的那一版', /派工 HEAD/g],
  ['文件倉庫的路徑', /(?:評估|工具|裁決紀錄|覆核紀錄|驗收紀錄|稽核紀錄|文案草稿|素材|分類器紀錄)\/|奇點競賽-[^\s]*\.md|交接(?:那一份|那份|文件)/g],
  ['那邊的表', /(?<![代發圖報時課外列年])表[一二三四五六七八九十](?![次下個些點致樣起律行列格欄筆條張份])/g],
  ['試玩的輪與組', /第\s*(?:\d+|[一二三四五六七八九十]+)\s*輪試玩(?:修正)?|試玩第\s*(?:\d+|[一二三四五六七八九十]+)\s*輪|試玩修正|(?:試玩|報告)[^，。；\n]{0,6}?[A-Z](?:[、，,]\s*[A-Z])*\s*組/g],
  ['那邊的人', /主持人|寫手|起草員|規格員|試玩員/g],
  ['拿使用者或他指作者', /使用者(?:[定裁挑選准]|給的(?!參數))|(?<!其)他[定裁挑選准](?:的|過|定)/g],
  ['問作者的題', /那一批題|第\s*\d+\s*題|題號/g],
  ['那邊的規格', /照規格|規格\s*[A-Z]+[0-9]+|規格的(?:鍵|字)|規格『|(?:段|母)規格/g],
  ['改之前的值', /原本(?:是|為)?\s*[≤≥<>＜＞=]?\s*[-−+]?[0-9][0-9.]*/g],
];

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

  test('RF3 叫人去倉庫外查的寫法不准出現（鎖 0）', (t) => {
    const hits = [];
    const seen = { 註解: 0, 文件: 0, 測試名: 0, 字串: 0 };
    const add = (file, text, where) => {
      seen[where]++;
      for (const [what, re] of OUTSIDE) {
        for (const m of text.matchAll(re)) hits.push({ file, line: lineOf(text, m.index), say: what + '：' + where + '裡「' + m[0] + '」' });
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
    assert.equal(bad.length, 0, report('RF3 叫人去倉庫外查的寫法（只讀這個倉庫的人照著找不到：拿掉，把為什麼用一句白話寫在原地；指作者的改寫成「作者」）', bad));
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
});
