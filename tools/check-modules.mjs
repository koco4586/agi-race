#!/usr/bin/env node
/*
 * 模組完整性檢查： node tools/check-modules.mjs
 *
 * 擋的是兩個模組匯出了同一個名字：看的人分不出 import 進來的是哪一個，改的時候改錯一份不會有人發現。
 * 兩邊各有人用的時候，型別檢查、ESLint 與 knip 都不報，只有把全部模組的匯出擺在一起才看得出來。
 *
 * 忘了 import、import 了來源沒有的名字，由型別檢查擋；沒有人載入的模組與沒有人用的匯出，由 knip 擋
 * （都在一鍵檢查 tools/check.mjs 裡）。
 *
 * 零相依。跟 --audit / --sim 一樣，改完程式碼就順手跑一次。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

const DECL = /^export\s+(?:const|let|var|function|async function|class)\s+([A-Za-z_$][\w$]*)/gm;

/* src/ 底下全部的 .mjs。只掃平的那一層會讓 core/ 與其他子資料夾整個看不見 ——
   照樣印 ✓，但它沒有在守那些檔案。 */
function walk(dir, base = '') {
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push(...walk(full, base + name + '/'));
    else if (name.endsWith('.mjs')) out.push(base + name);
  }
  return out;
}

const files = walk(SRC);
const body = {};
for (const f of files) body[f.slice(0, -4)] = fs.readFileSync(path.join(SRC, f), 'utf8');

/* 擁有者表：名字 → 第一個匯出它的模組 */
const owner = {}; const dup = [];
for (const m of Object.keys(body).sort()) {
  for (const [, n] of body[m].matchAll(DECL)) {
    if (owner[n]) dup.push(`${n}：${owner[n]}.mjs 與 ${m}.mjs`);
    owner[n] = m;
  }
}

console.log(`模組 ${files.length} 個，頂層匯出 ${Object.keys(owner).length} 個`);
if (dup.length) {
  console.log(`  ✗ 兩個模組匯出同一個名字：${dup.length} 項`);
  for (const one of dup) console.log(`      ${one}`);
} else console.log('  ✓ 兩個模組匯出同一個名字：無');
process.exit(dup.length ? 1 : 0);
