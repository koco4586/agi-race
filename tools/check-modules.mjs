#!/usr/bin/env node
/*
 * 模組完整性檢查： node tools/check-modules.mjs
 *
 * 忘了 import、import 了來源沒有的名字，由型別檢查擋（tsconfig.json，一鍵檢查的型別檢查那一項）。
 * 型別檢查看不出來、要把全部模組擺在一起看的有兩種，這支腳本擋這兩種：
 *
 *   1. 兩個模組匯出了同一個名字：看的人分不出 import 進來的是哪一個，改的時候改錯一份不會有人發現
 *   2. 有模組從入口走不到 —— 它的內容永遠不會被註冊，而且不會有任何錯誤訊息
 *
 * 零相依。跟 --audit / --sim 一樣，改完程式碼就順手跑一次。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

const DECL = /^export\s+(?:const|let|var|function|async function|class)\s+([A-Za-z_$][\w$]*)/gm;
const IMP = /^import\s*\{([^}]*)\}\s*from\s*'(\.[\w./-]+)\.mjs';/gm;
const BARE = /^import\s*'(\.[\w./-]+)\.mjs';/gm;

/* src/ 底下全部的 .mjs。只掃平的那一層會讓 core/ 與其他子資料夾整個看不見 ——
   兩項照樣全 ✓，但它們沒有在守那些檔案。 */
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

/* 1. 擁有者表與重複宣告 */
const owner = {}; const dup = [];
for (const m of Object.keys(body).sort()) {
  for (const [, n] of all(DECL, body[m])) {
    if (owner[n]) dup.push(`${n}：${owner[n]}.mjs 與 ${m}.mjs`);
    owner[n] = m;
  }
}

/* 2. 從入口走得到嗎 */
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

const rows = [['重複宣告', dup], ['從入口到不了的模組', unreachable]];
console.log(`模組 ${files.length} 個，頂層匯出 ${Object.keys(owner).length} 個`);
let bad = 0;
for (const [label, list] of rows) {
  if (!list.length) { console.log(`  ✓ ${label}：無`); continue; }
  bad += list.length;
  console.log(`  ✗ ${label}：${list.length} 項`);
  for (const x of list) console.log(`      ${x}`);
}
process.exit(bad ? 1 : 0);
