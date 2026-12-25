#!/usr/bin/env node
/*
 * 模組完整性檢查： node tools/check-modules.mjs
 *
 * 這個專案沒有型別系統；ESLint（npm run lint）一次只看一個檔，看不到別的模組匯出了什麼。
 * 模組一多，最容易犯、而且 node --check 抓不到的錯有四種，這支腳本就是在擋這四種
 * （第 2 種 ESLint 的 no-undef 也擋，其餘三種要同時看到別的模組才判得出來）：
 *
 *   1. 兩個模組宣告了同一個名字（誰蓋掉誰是看載入順序的，非常難查）
 *   2. 用了某個頂層名字，但忘了 import 它
 *   3. import 了某個名字，但來源模組根本沒有匯出它
 *   4. 有模組從入口走不到 —— 它的內容永遠不會被註冊，而且不會有任何錯誤訊息
 *
 * 零相依。跟 --audit / --sim 一樣，改完程式碼就順手跑一次。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

/* 把註解與字串挖掉，只留真正的程式碼。
   註解裡順口提到的名字如果被當成依賴，會得出一堆假警報。 */
function stripNoise(s) {
  let out = '';
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '*') {
      const j = s.indexOf('*/', i + 2);
      i = j < 0 ? s.length : j + 2; out += ' ';
    } else if (c === '/' && s[i + 1] === '/') {
      const j = s.indexOf('\n', i);
      i = j < 0 ? s.length : j; out += ' ';
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < s.length && s[j] !== c) j += s[j] === '\\' ? 2 : 1;
      i = j + 1; out += '""';
    } else { out += c; i++; }
  }
  // 展開運算子長得跟屬性存取一樣（...NAME vs a.NAME），換掉才掃得到
  out = out.split('...').join(' ');
  // 物件的屬性名不是對誰的引用：內容模組裡的 { tl: [...] } 只是一個欄位，
  // 不代表這個模組用了 timeline.mjs 的 tl()。只挖掉真正在鍵位置的那些
  //（行首、{ 之後、, 之後），三元運算子的 ? x : y 不在這三種位置，不會被誤挖。
  return out.replace(/(^|[{,])(\s*)[A-Za-z_$][\w$]*(\s*):/gm, '$1$2$3:');
}

const DECL = /^export\s+(?:const|let|var|function|async function|class)\s+([A-Za-z_$][\w$]*)/gm;
const IMP = /^import\s*\{([^}]*)\}\s*from\s*'(\.[\w./-]+)\.mjs';/gm;
const BARE = /^import\s*'(\.[\w./-]+)\.mjs';/gm;

/* src/ 底下全部的 .mjs。只掃平的那一層會讓 core/ 與其他子資料夾整個看不見 ——
   四項照樣全 ✓，但它們沒有在守那些檔案。 */
function walk(dir, base = '') {
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push(...walk(full, base + name + '/'));
    else if (name.endsWith('.mjs')) out.push(base + name);
  }
  return out;
}

/* import 目標 → 模組鍵（相對 src/、不含副檔名）。目標是相對於**寫下它的那個檔案**
   解析的：core/term.mjs 的 './util.mjs' 與 dashboard.mjs 的 './core/util.mjs'
   指的是同一個模組。進入點 agi-race.mjs 寫的是 './src/xxx.mjs'。 */
const resolveDep = (from, spec) => {
  if (from === null) return spec.replace(/^\.\/src\//, '');
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
  return path.posix.normalize(dir + spec).replace(/^\.\//, '');
};

const files = walk(SRC);
const body = {};
for (const f of files) body[f.slice(0, -4)] = fs.readFileSync(path.join(SRC, f), 'utf8');
const entry = fs.readFileSync(path.join(ROOT, 'agi-race.mjs'), 'utf8');

const all = (re, s) => [...s.matchAll(new RegExp(re.source, re.flags))];
const names = (blob) => blob.split(',').map((x) => x.trim()).filter(Boolean);

/* 1. 擁有者表與重複宣告 */
const owner = {}; const dup = [];
for (const m of Object.keys(body).sort()) {
  for (const [, n] of all(DECL, body[m])) {
    if (owner[n]) dup.push(`${n}：${owner[n]}.mjs 與 ${m}.mjs`);
    owner[n] = m;
  }
}

/* 2. import 的名字，來源真的有匯出嗎 */
const ghost = [];
const checkImports = (label, text, from) => {
  for (const [, blob, spec] of all(IMP, text)) {
    const src = resolveDep(from, spec);
    for (const n of names(blob)) {
      if (!body[src]) ghost.push(`${label} → 沒有這個模組：${src}.mjs`);
      else if (owner[n] !== src) ghost.push(`${label} 從 ${src}.mjs import 了 ${n}，但它不在那裡`);
    }
  }
};
for (const m of Object.keys(body).sort()) checkImports(`${m}.mjs`, body[m], m);
checkImports('agi-race.mjs', entry, null);

/* 3. 用了卻沒 import */
const GLOBALS = new Set(('Math JSON Object Array String Number Boolean Promise Map Set Date RegExp ' +
  'Error TypeError RangeError Symbol BigInt parseInt parseFloat isNaN isFinite console process ' +
  'undefined null true false this arguments globalThis Intl WeakMap WeakSet Infinity NaN readline ' +
  'fs path structuredClone').split(' '));
/* 檔案裡任何一層的宣告。這支腳本看不出作用域，所以只要這個名字在這個檔案裡
   被宣告過，它在這裡就是區域名字，不是「忘了 import 的那個匯出」。
   （反過來的情況 —— 區域名字正好蓋掉 import 進來的匯出 —— 由
   ESLint 的 no-shadow 擋（規則在 eslint.config.mjs），一處都不准有。） */
const BIND = /\b(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/g;
const missing = [];
for (const m of Object.keys(body).sort()) {
  const imported = new Set();
  for (const [, blob] of all(IMP, body[m])) for (const n of names(blob)) imported.add(n);
  for (const [, n] of all(/^import\s+([\w$]+)\s+from\s*'[^']+';/gm, body[m])) imported.add(n);
  const code = stripNoise(body[m].replace(/^import[^\n]*\n/gm, ''));
  const local = new Set(all(BIND, code).map(([, n]) => n));
  for (const n of Object.keys(owner)) {
    if (local.has(n) || imported.has(n) || GLOBALS.has(n)) continue;
    if (new RegExp(`(?<![.\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`).test(code)) {
      missing.push(`${m}.mjs 用了 ${n}，但沒有從 ${owner[n]}.mjs import`);
    }
  }
}

/* 4. 從入口走得到嗎 */
const edges = {};
for (const m of Object.keys(body)) {
  edges[m] = new Set([...all(IMP, body[m]).map(([, , s]) => resolveDep(m, s)),
                      ...all(BARE, body[m]).map(([, s]) => resolveDep(m, s))]);
}
const seen = new Set();
const stack = [...all(IMP, entry).map(([, , s]) => resolveDep(null, s)),
               ...all(BARE, entry).map(([, s]) => resolveDep(null, s))];
while (stack.length) {
  const m = stack.pop();
  if (seen.has(m) || !edges[m]) continue;
  seen.add(m);
  stack.push(...edges[m]);
}
const unreachable = Object.keys(body).filter((m) => !seen.has(m)).sort();

const rows = [['重複宣告', dup], ['幽靈 import', ghost], ['缺少的 import', missing],
              ['從入口到不了的模組', unreachable]];
console.log(`模組 ${files.length} 個，頂層匯出 ${Object.keys(owner).length} 個`);
let bad = 0;
for (const [label, list] of rows) {
  if (!list.length) { console.log(`  ✓ ${label}：無`); continue; }
  bad += list.length;
  console.log(`  ✗ ${label}：${list.length} 項`);
  for (const x of list) console.log(`      ${x}`);
}
process.exit(bad ? 1 : 0);
