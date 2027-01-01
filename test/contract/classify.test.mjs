/*
 * 逐字元分類器自己的體檢。
 *
 * style.test.mjs 留在手寫的那幾條風格規則，以及 core-layer、section-refs、display-names、
 * dawn-names、milestone-list 的掃描，全部建立在 classify() 之上。它一旦分錯不會有
 * 人發現：規則掃的是挖空之後的骨架，分錯的結果是掃到一片空白然後**全部通過**，
 * 不是變紅。所以它需要自己的測試。
 *
 * 最重要的性質是等長：code 與 kind 跟輸入逐字元對齊，行號與欄位都還對得上原始碼。
 * 其他每一條規則報出來的位置都靠這件事。
 *
 * 第二重要的是「中文敘事字串裡的 W / r1 / C.r 是內容，不是識別字」——
 * src/ 有六千多行是內容字串，兩三個字元的識別字在裡面到處誤中；
 * 分錯一個字元，掃描就會掃進敘事裡，而報出來的位置看起來一樣合理。
 *
 * 訊息一律用字串相接寫，不用樣板字串：classify() 把樣板字串整段當內容處理，
 * 這個檔案自己也會被 style.test.mjs 的語料掃過。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { srcFiles, SRC_DIR } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const BT = String.fromCharCode(96);
const lines = (...l) => l.join(LF);

/* 某一段文字在分類結果裡拿到的標記。找不到就直接炸掉，而不是默默比對空字串。 */
function marks(src, needle) {
  const i = src.indexOf(needle);
  assert.notEqual(i, -1, '樣本裡找不到這一段：' + needle);
  return classify(src).kind.slice(i, i + needle.length);
}

/* 換行在第幾個位置 —— 用索引比，不用 split，才看得出有沒有移位。 */
function newlineAt(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) if (s[i] === LF) out.push(i);
  return out;
}

describe('classify() 逐字元分類器', () => {
  test('code 與 kind 跟輸入等長，換行留在原位', () => {
    const src = lines(
      '/* 兩行的',
      '   區塊註解 */',
      'const a = ' + BT + '第一行',
      '第二行' + BT + ';',
      '// 行尾註解',
      'const b = a;',
      '',
    );
    const { code, kind } = classify(src);
    assert.equal(code.length, src.length, 'code 長度變了，行號就全錯了');
    assert.equal(kind.length, src.length, 'kind 長度變了，行號就全錯了');
    assert.deepEqual(newlineAt(code), newlineAt(src), 'code 的換行移位了');
    assert.deepEqual(newlineAt(kind), newlineAt(src), 'kind 的換行移位了');
    /* 註解與字串都挖空了，但最後一行的程式碼還留在原來那一行 */
    assert.equal(code.split(LF)[5], 'const b = a;');
  });

  test('三種引號裡的內容標成 s，引號本身標成 c', () => {
    for (const q of ["'", '"', BT]) {
      const src = 'const a = ' + q + 'abc' + q + ';';
      const { code, kind } = classify(src);
      assert.equal(kind, 'cccccccccc' + 'c' + 'sss' + 'c' + 'c', '這種引號分錯了：' + q);
      assert.equal(code, 'const a = ' + q + '   ' + q + ';');
    }
  });

  test('字串裡的跳脫不會提早結束字串', () => {
    /* it\'s 的 \' 不是結尾；x\\ 的 \\ 是一個反斜線，結尾在它後面那個引號。 */
    const src = String.raw`const a = 'it\'s'; const b = 'x\\'; const c = 3;`;
    const { code, kind } = classify(src);
    assert.equal(marks(src, String.raw`it\'s`), 'sssss', '跳脫的引號提早結束了字串');
    assert.equal(marks(src, String.raw`x\\`), 'sss', '跳脫的反斜線後面那個引號，沒有算成字串的結尾');
    /* 分類沒走鐘的話，後面那一段還是程式碼 */
    assert.equal(kind.slice(-12), 'cccccccccccc');
    assert.ok(code.endsWith('const c = 3;'));
  });

  test('區塊註解與行尾註解標成 m', () => {
    const src = lines(
      '/* 區塊 */ const a = 1; // 行尾',
      'const b = 2;',
    );
    const { code } = classify(src);
    assert.equal(marks(src, '/* 區塊 */'), 'mmmmmmmm');
    assert.equal(marks(src, '// 行尾'), 'mmmmm');
    assert.equal(marks(src, 'const a = 1;'), 'cccccccccccc');
    assert.equal(marks(src, 'const b = 2;'), 'cccccccccccc');
    assert.ok(!code.includes('區塊'), '註解內容沒有被挖掉');
    assert.ok(!code.includes('行尾'), '註解內容沒有被挖掉');
  });

  test('正規表示式與除號分得開，字元類裡的 / 不會提早結束', () => {
    const src = lines(
      'const re = /[/]\\s+/g;',
      'const q = a / b / c;',
      'const t = 1;',
    );
    const { code } = classify(src);
    /*
     * 兩個 / 是分隔符（c），中間六個字元是內容（s），旗標 g 也算內容。
     * 第三個字元那個 / 在 [ ] 裡面 —— 它要是被當成結尾，這裡就會是 c。
     */
    assert.equal(marks(src, '/[/]\\s+/g'), 'csssssscs');
    /* 反過來：a / b 前面是識別字，除號不會被當成 regex 開頭、把後面整行都算進 regex */
    assert.equal(marks(src, 'a / b / c;'), 'cccccccccc');
    assert.ok(code.includes('const t = 1;'), 'regex 的範圍算過頭，把後面的程式碼一起挖掉了');
  });

  test('中文敘事字串裡的 W、r1、C.r 是內容，不是識別字', () => {
    /*
     * 這是本案真正要防的那一條。W → screenW、r1 → round1、C.r → C.reset
     * 都是這樣改的：這種兩三個字元的名字在六千多行中文內容裡到處都會誤中。
     *
     * 樣本刻意留著那三個舊名字 —— 它們現在只是敘事裡的幾串字，
     * 而「敘事裡的幾串字」正是這一條要分對的那一類。
     */
    const narrative = '外媒問 r1 的推論成本是 W 的幾倍；C.r 是什麼他也沒解釋';
    const src = "    s.news.push(C.yel + '" + narrative + "' + C.r);";
    const { code } = classify(src);
    const got = marks(src, narrative);
    assert.ok(/^s+$/.test(got), '敘事裡有字元沒被標成內容：' + got);
    /* 反過來，引號外面那兩個色碼還是程式碼 */
    assert.equal(marks(src, 'C.yel'), 'ccccc');
    assert.equal(marks(src, '+ C.r);'), 'ccccccc');
    /* 骨架裡不該再找得到敘事裡那些短名字 */
    assert.ok(!code.includes('r1'), '骨架裡殘留了敘事字串裡的 r1');
    assert.ok(!code.includes('幾倍'), '骨架裡殘留了敘事內容');
  });
});

describe('classify() 對真實 src/ 的健全性', () => {
  const FILES = srcFiles();
  const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');

  test('每個 src 模組分類之後長度不變、換行不移位', () => {
    const bad = [];
    for (const f of FILES) {
      const src = read(f);
      const { code, kind } = classify(src);
      if (code.length !== src.length) bad.push(f + ' code ' + code.length + '/' + src.length);
      if (kind.length !== src.length) bad.push(f + ' kind ' + kind.length + '/' + src.length);
      if (code.split(LF).length !== src.split(LF).length) bad.push(f + ' 行數對不上');
    }
    assert.ok(FILES.length >= 50, '只讀到 ' + FILES.length + ' 個模組');
    assert.deepEqual(bad, [], '這些模組的分類結果對不上原始碼：' + bad.join('、'));
  });

  test('挖空之後的骨架裡沒有殘留的字串內容', () => {
    const bad = [];
    for (const f of FILES) {
      const { code } = classify(read(f));
      let i = 0;
      while (i < code.length) {
        const c = code[i];
        if (c !== "'" && c !== '"' && c !== BT) { i++; continue; }
        const j = code.indexOf(c, i + 1);
        if (j < 0) { bad.push(f + ' 引號落單'); break; }
        const inner = code.slice(i + 1, j);
        if (inner.trim()) bad.push(f + ' 殘留：' + inner.trim().slice(0, 40));
        i = j + 1;
      }
    }
    assert.deepEqual(bad.slice(0, 10), [],
      '骨架裡還有字串內容沒挖乾淨：\n  ' + bad.slice(0, 10).join('\n  '));
  });

  test('src 裡不准出現樣板字串的內插', () => {
    /*
     * classify() 把樣板字串整段當字串內容處理，所以內插裡的程式碼會被跳過 ——
     * 那是漏報不是誤報，但風格規則與改名不會掃到那一段。
     * 現在 src/ 一處都沒有；把這個前提從註解升級成測試，
     * 哪天有人寫了，紅的是這一條，而不是某條規則安靜地失效。
     */
    const marker = '$' + '{';
    const bad = [];
    for (const f of FILES) {
      const src = read(f);
      for (let i = src.indexOf(marker); i >= 0; i = src.indexOf(marker, i + 1)) {
        bad.push(f + ':' + src.slice(0, i).split(LF).length);
      }
    }
    assert.deepEqual(bad, [],
      '這些地方用了內插，classify() 會把整段樣板字串當成內容跳過：\n  ' + bad.join('\n  '));
  });
});
