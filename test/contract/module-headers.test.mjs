/*
 * 模組檔頭的契約 —— 橫幅只留標題，不准帶章節編號。
 *
 * 章節編號在這裡什麼都不是：沒有任何程式、工具或文件照它排列或查找，而模組會
 * 合併、會拆開、會新增，號碼跟不上。一個不再成立的順序留在每個檔案的第一行，
 * 讀的人會以為它有意義，然後照它去推論載入順序或依賴方向 —— 兩個都推不出來。
 *
 * 真正的目錄在 MAINTENANCE 的『目錄』，照層分：底層、規則層、內容層、故事線、組裝與進入點。
 * 加一個模組是去那張表上決定它屬於哪一層，不是去找下一個沒被用掉的號碼。
 * 橫幅與標題都留著：橫幅是一眼認得出檔案開頭的視覺標記，標題是這個檔案的名字。
 *
 * ── 掃的是哪一段 ──
 *
 * 編號那一條掃**整個檔案**的橫幅，不只檔頭 —— 有些模組併了不只一個章節，
 * 第二個章節的橫幅就落在檔案中段。只清檔頭等於把同一套編號拆了一半，剩下的
 * 那幾個會更難解釋：讀的人看到 `═══ 40. 全球共管公約 ═══` 會去找 1 到 39，
 * 而它們一個都不存在。
 *
 * 檔案中段本來就有的無編號分隔線（events/event-pack-1.mjs 的「業界動態」、
 * util.mjs 的小節分隔）不受影響 —— 這一條只看「數字 + 點 + 空白」。
 *
 * 第二條仍然只數**檔頭**的橫幅，因為它檢查的是「有沒有連標題一起刪掉」，
 * 而檔頭橫幅的數量是固定的，中段的不是。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { srcFiles, SRC_DIR } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const FILES = srcFiles();

/* 橫幅：一行自己開頭的區塊註解，`/*` 之後就是一串 ═。 */
const BANNER = /^\/\*\s*═+\s*(.*?)\s*(?:═+\s*(?:\*\/)?\s*)?$/;
/* 同樣的東西，但寫在一個區塊註解的中間，所以開頭是 ` * ` 而不是 `/*`。 */
const INNER_BANNER = /^\*\s*═+\s*(.*?)\s*(?:═+\s*(?:\*\/)?\s*)?$/;
/* 章節編號：緊接在第一串 ═ 後面的「數字（可帶一個字母）+ 點 + 空白」。 */
const NUMBERED = /^\d+[a-z]?\.\s/;

/**
 * 一個檔案的檔頭註解行（含行號）。
 *
 * 從第一行往下走，跳過空行與 import，收集註解，遇到第一行可執行程式碼就停。
 * 停在那裡是重點：模組中段還有別的 `═══` 分隔線，那些是內部分節，不是檔頭。
 *
 * 一道 import 寫成幾行都整道跳過：從 import 開頭的那一行，到寫著模組路徑的那一行（骨架上的第一個引號）。
 */
function headerComments(src) {
  const raw = src.split(LF);
  const codeLines = classify(src).code.split(LF);
  const out = [];
  let inBlock = false;
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i].trim();
    if (inBlock) {
      out.push({ n: i + 1, t });
      if (t.includes('*/')) inBlock = false;
      continue;
    }
    if (!t) continue;
    if (/^import\s/.test(t)) {
      while (i < raw.length - 1 && !/['"]/.test(codeLines[i])) i++;
      continue;
    }
    if (t.startsWith('//')) { out.push({ n: i + 1, t }); continue; }
    if (t.startsWith('/*')) {
      out.push({ n: i + 1, t });
      if (!t.slice(2).includes('*/')) inBlock = true;
      continue;
    }
    break;
  }
  return out;
}

/** 檔頭裡的橫幅行，一個檔案可能有零到多個。 */
function headerBanners(f) {
  return headerComments(fs.readFileSync(path.join(SRC_DIR, f), 'utf8'))
    .map(({ n, t }) => ({ n, t, m: t.startsWith('/*') ? BANNER.exec(t) : null }))
    .filter(({ m }) => m)
    .map(({ n, t, m }) => ({ n, line: t, title: m[1] }));
}

/** 整個檔案裡的橫幅行 —— 檔頭的與檔案中段的都算。 */
function allBanners(f) {
  const raw = fs.readFileSync(path.join(SRC_DIR, f), 'utf8').split(LF);
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const t = raw[i].trim();
    const m = t.startsWith('/*') ? BANNER.exec(t) : t.startsWith('*') ? INNER_BANNER.exec(t) : null;
    if (m) out.push({ n: i + 1, line: t, title: m[1] });
  }
  return out;
}

describe('模組檔頭', () => {
  test('橫幅不准帶章節編號（鎖 0）', () => {
    const bad = [];
    for (const f of FILES) {
      for (const b of allBanners(f)) {
        const num = NUMBERED.exec(b.title);
        if (num) bad.push(`${f}:${b.n} ${num[0].trim()} ${b.title.slice(num[0].length)}`);
      }
    }
    assert.deepEqual(bad, [],
      '這些橫幅還帶著單檔時代的章節編號，把「數字 + 點 + 空白」拿掉就好，'
      + '標題與 ═ 原樣保留：' + LF + '  ' + bad.join(LF + '  '));
  });

  /* 編號拿掉了，橫幅與標題要還在 —— 這一條檢查的是有沒有連標題一起刪掉。 */
  test('每個檔頭橫幅都還有標題', () => {
    const empty = [];
    let n = 0;
    for (const f of FILES) {
      for (const b of headerBanners(f)) {
        n++;
        if (!b.title) empty.push(`${f}:${b.n} ${b.line}`);
      }
    }
    assert.deepEqual(empty, [], '這些橫幅只剩下 ═，沒有標題：' + LF + '  ' + empty.join(LF + '  '));
    assert.ok(n >= 48, `檔頭橫幅只剩 ${n} 個，少於下限 48 個（這一條只檢查有沒有整批被刪，不核確切的個數）—— 橫幅不該被刪掉`);
  });
});
