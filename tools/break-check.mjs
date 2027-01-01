#!/usr/bin/env node
/*
 * 機械關： node tools/break-check.mjs <清單.json> [--work <資料夾>]
 *
 * 一條測試的名字寫它檢查哪一件事，就交一筆「把哪一處改壞、哪幾條該紅」。這一支真的改壞、只跑清單列的那幾支測試檔、
 * 核對該紅的紅了沒有，印紅的那一條訊息的第一行。清單寫會紅、其實沒紅的那一筆，exit code 1、點到是哪一筆。
 * 清單的寫法與怎麼讀它印的，在 MAINTENANCE 的『檢查與測試』測試那一段。
 *
 * 清單是一個 JSON 陣列，一筆一個物件：
 *   id     這一筆的名字，印的就是它
 *   break  要改壞的地方，[{ file, from, to }]：file 是樹根起的相對路徑，from 在那一支檔裡要恰好出現一次，換成 to
 *   red    該紅的測試，[{ file, name }]：file 是測試檔，name 是那一條的名字，或名字開頭的代號（名字以「代號 」開頭）
 *
 * 改壞的永遠是副本。這一棵（這一支所在的倉庫）一個位元組都不寫：
 *   每一筆另開一份這一棵的副本（不帶 .git、node_modules/ 與 .gitignore 整個忽略的頂層資料夾，修改時間照抄），
 *   改那一份、跑那一份、跑完刪掉；
 *   副本開在 --work 給的資料夾底下，沒給就是作業系統的暫存資料夾。那個資料夾在這一棵裡面，一筆都不跑、exit code 2：
 *   副本會被抄進自己，中途停下來的話改壞的檔就留在工作區；
 *   清單裡的路徑不准是絕對路徑、不准帶 ..，寫檔之前再核一次落點在副本裡；跑完核清單列出的檔在這一棵裡一個位元組都沒變。
 *
 * 跑法：先在一份沒改的副本把清單列的每一支測試檔跑一次，清單列的每一條都要恰好對到一條、而且是綠的
 * （改壞之前就紅的，改壞之後紅了也不算數）；再一筆一筆改壞、跑。清單沒列卻紅了的印條數，不算沒過。
 * 改壞之後那一支載不起來、清單列的那一條沒跑到，算沒紅：該紅的是那一條，不是整支檔。
 * 跑測試的子行程帶 AGI_MUTATING=1（跟 tools/mutate.mjs 一樣），不帶 GOOD、REG、SAFE、TGT、TRACE。帶著它跳過的只有一條：
 * mutate-anchors.test.mjs 檢查 tools/mutate.mjs 每一筆 from 的那一條。測試一個套件都不用，副本不必裝。
 * 清單列了被跳過的測試，那一筆改壞之前就算被跳過、不跑，算沒照清單。一支檔跑超過 RUN_TIMEOUT 判不出紅沒紅，算沒過。
 *
 * exit code：每一筆都照清單紅了是 0；有一筆沒照清單（沒紅、對不到那一條、改壞之前就紅、from 不是恰好一次、跑不完）是 1；
 * 參數、清單的形狀或副本的位置不對，一筆都不跑，是 2；跑到一半它自己出錯（抄檔、刪檔失敗這一類），判不出來，也是 2。零相依。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LF = String.fromCharCode(10);
/* 跑到一半它自己出錯（讀不到 .gitignore、抄檔或刪檔失敗）：不是哪一筆沒照清單，是判不出來，exit code 跟「沒照清單」分開 */
process.on('uncaughtException', (err) => {
  console.log('✗ 判不出來：它自己出錯了（' + String(err && err.message ? err.message : err).split(LF)[0] + '）；'
    + '這一次的結果不算，暫存資料夾裡 break-check- 開頭的副本若還在可以刪');
  process.exit(2);
});
const RUN_TIMEOUT = 300000;   // 一支測試檔最多跑幾毫秒：改壞之後卡住的不讓整個關跟著卡
/* 副本不抄的頂層資料夾：.git、node_modules，與 .gitignore 裡整個資料夾忽略的那幾行（只處理「名字/」這一種寫法，其餘照抄） */
const IGNORED = fs.existsSync(path.join(ROOT, '.gitignore'))
  ? fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8').split(LF).map((line) => line.trim())
    .filter((line) => /^[A-Za-z0-9_.$-]+[/]$/.test(line)).map((line) => line.slice(0, -1))
  : [];
const SKIP_TOP = [...new Set(['.git', 'node_modules', ...IGNORED])];

/* 跟一鍵檢查同一份：子行程不帶模擬玩家的開關，帶 AGI_MUTATING */
const DROP = ['GOOD', 'REG', 'SAFE', 'TGT', 'TRACE', 'AGI_MUTATING'];
const ENV = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !DROP.includes(key.toUpperCase()))),
  AGI_MUTATING: '1' };

const refuse = (msg) => {
  console.log('✗ 不跑：' + msg);
  process.exit(2);
};
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const real = (dir) => fs.realpathSync.native(dir);
/* inner 在 outer 裡面（含同一個） */
const inside = (outer, inner) => {
  const rel = path.relative(outer, inner);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/* ── 參數與清單 ── */
const args = process.argv.slice(2);
let listPath = null;
let workArg = null;
let usage = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--work') {
    workArg = args[i + 1] || null;
    if (!workArg) usage = true;
    i++;
  } else if (args[i].startsWith('--') || listPath) usage = true;
  else listPath = args[i];
}
if (usage || !listPath) refuse('用法：node tools/break-check.mjs <清單.json> [--work <資料夾>]');
let list;
try {
  list = JSON.parse(fs.readFileSync(listPath, 'utf8'));
} catch (err) {
  refuse('清單 ' + listPath + ' 讀不成 JSON：' + String(err && err.message ? err.message : err).split(LF)[0]);
}

/* 樹根起的相對路徑：正斜線、不帶 ..、不是絕對路徑、檔在這一棵裡 */
function relPath(where, file) {
  if (typeof file !== 'string' || !file) return where + '的 file 要是字串';
  if (path.isAbsolute(file) || /^[A-Za-z]:/.test(file) || file.includes(String.fromCharCode(92))) return where + '的 file「' + file + '」要是樹根起的相對路徑、正斜線';
  if (file.split('/').some((part) => part === '..' || part === '.' || part === '')) return where + '的 file「' + file + '」不准帶 .. 或空的一段';
  if (SKIP_TOP.includes(file.split('/')[0])) return where + '的 file「' + file + '」在副本不抄的 ' + file.split('/')[0] + ' 裡';
  if (!fs.existsSync(path.join(ROOT, file)) || !fs.statSync(path.join(ROOT, file)).isFile()) return where + '的 file「' + file + '」在這一棵裡沒有這個檔';
  return '';
}
function shapeProblems() {
  if (!Array.isArray(list) || !list.length) return ['清單要是至少一筆的 JSON 陣列'];
  const bad = [];
  const ids = new Set();
  list.forEach((one, i) => {
    const at = '第 ' + (i + 1) + ' 筆';
    if (!one || typeof one !== 'object') return bad.push(at + '不是物件');
    if (typeof one.id !== 'string' || !one.id) bad.push(at + '的 id 要是字串');
    else if (ids.has(one.id)) bad.push(at + '的 id「' + one.id + '」重複');
    ids.add(one.id);
    const name = at + (one.id ? '（' + one.id + '）' : '');
    if (!Array.isArray(one.break) || !one.break.length) bad.push(name + '的 break 要是至少一處的陣列');
    else {
      one.break.forEach((spot, k) => {
        const where = name + ' break 第 ' + (k + 1) + ' 處';
        const why = relPath(where, spot && spot.file);
        if (why) bad.push(why);
        if (!spot || typeof spot.from !== 'string' || !spot.from) bad.push(where + '的 from 要是不空的字串');
        else if (typeof spot.to !== 'string' || spot.to === spot.from) bad.push(where + '的 to 要是字串、跟 from 不一樣');
      });
    }
    if (!Array.isArray(one.red) || !one.red.length) bad.push(name + '的 red 要是至少一條的陣列');
    else {
      one.red.forEach((want, k) => {
        const where = name + ' red 第 ' + (k + 1) + ' 條';
        const why = relPath(where, want && want.file);
        if (why) bad.push(why);
        else if (!/^test\/.+\.test\.mjs$/.test(want.file)) bad.push(where + '的 file「' + want.file + '」不是 test/ 底下的 .test.mjs');
        if (!want || typeof want.name !== 'string' || !want.name.trim()) bad.push(where + '的 name 要是不空的字串');
      });
    }
    return undefined;
  });
  return bad;
}
const problems = shapeProblems();
if (problems.length) refuse('清單的形狀不對：' + LF + '  ' + problems.join(LF + '  '));

/* 副本的位置：在這一棵裡面就不跑 */
const workDir = path.resolve(workArg || os.tmpdir());
if (!fs.existsSync(workDir) || !fs.statSync(workDir).isDirectory()) refuse('副本要開在 ' + workDir + '，那裡不是一個在的資料夾');
if (inside(real(ROOT), real(workDir))) {
  refuse('副本的資料夾 ' + workDir + ' 在這一棵（' + ROOT + '）裡面：副本會被抄進自己，中途停下來的話改壞的檔會留在工作區。'
    + '給 --work 一個這一棵外面的資料夾，或不帶 --work 用暫存資料夾');
}

/* ── 副本 ── */
function copyTree() {
  const dest = fs.mkdtempSync(path.join(workDir, 'break-check-'));
  if (inside(real(ROOT), real(dest))) refuse('開出來的副本 ' + dest + ' 在這一棵裡面');
  fs.cpSync(ROOT, dest, {
    recursive: true,
    preserveTimestamps: true,
    filter: (from) => !SKIP_TOP.includes(path.relative(ROOT, from).split(path.sep)[0]),
  });
  return dest;
}
/* 寫副本裡的一個檔：落點要在副本裡、不在這一棵裡 */
function writeIn(dest, file, text) {
  const to = path.resolve(dest, file);
  if (!inside(dest, to) || inside(ROOT, to)) throw new Error('要寫的 ' + to + ' 不在副本 ' + dest + ' 裡');
  fs.writeFileSync(to, text);
}
/* 刪副本：只刪 copyTree 開的那一個 */
function dropTree(dest) {
  if (path.basename(dest).startsWith('break-check-') && inside(workDir, dest) && !inside(ROOT, dest)) {
    fs.rmSync(dest, { recursive: true, force: true, maxRetries: 3 });
  }
}

/* ── 跑一支測試檔、讀 tap ── */
const unescape = (text) => text.replace(/\\(.)/g, '$1');
/* tap 裡每一條（describe 不算）：{ name, ok, skipped, error }；error 是訊息的第一行 */
function runFile(dest, file) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', file],
    { cwd: dest, env: ENV, encoding: 'utf8', timeout: RUN_TIMEOUT, maxBuffer: 256 * 1024 * 1024 });
  const sec = (Date.now() - t0) / 1000;
  if (r.error) return { sec, error: '跑超過 ' + RUN_TIMEOUT / 1000 + ' 秒沒結束（' + r.error.message + '）：判不出紅沒紅', tests: [] };
  const lines = String(r.stdout || '').split(LF);
  const tests = [];
  for (let i = 0; i < lines.length; i++) {
    const head = /^(\s*)(not ok|ok) \d+ - (.*)$/.exec(lines[i]);
    if (!head) continue;
    let title = head[3];
    const skipped = / # (?:SKIP|TODO)\b/.test(title);
    title = unescape(title.replace(/ # (?:SKIP|TODO)\b.*$/, ''));
    const pad = head[1] + '  ';
    let type = '';
    let error = '';
    for (let j = i + 1; j < lines.length && lines[j].startsWith(pad); j++) {
      const one = lines[j].slice(pad.length);
      if (one === '...') break;
      if (one.startsWith('type: ')) type = one.slice(6).replace(/^'|'$/g, '');
      else if (one.startsWith('error: ')) {
        error = one.slice(7) === '|-' ? String(lines[j + 1] || '').trim() : one.slice(7).replace(/^'|'$/g, '');
      }
    }
    if (type === 'suite') continue;
    tests.push({ name: title, ok: head[2] === 'ok', skipped, error });
  }
  /* 整支載不起來：tap 裡只有一條以檔名為名的 not ok，原因在它前面那幾行 # 開頭的診斷裡 */
  const whole = tests.findIndex((one) => !one.ok && one.name.split(String.fromCharCode(92)).join('/') === file);
  if (whole >= 0 || (r.status !== 0 && !tests.length)) {
    if (whole >= 0) tests.splice(whole, 1);
    const why = lines.map((line) => line.replace(/^#\s?/, '')).find((line) => /Error\b/.test(line))
      || String(r.stderr || '').trim().split(LF).find(Boolean) || 'exit code ' + r.status;
    return { sec, tests, error: '這一支載不起來：' + why.trim() };
  }
  return { sec, tests, error: '' };
}
/* 清單列的一條對到 tap 裡的哪幾條：名字一樣，或以「代號 」開頭 */
const matches = (tests, name) => tests.filter((one) => one.name === name || one.name.startsWith(name + ' '));

/* ── 主流程 ── */
const files = [...new Set(list.flatMap((one) => one.red.map((want) => want.file)))].sort();
const before = Object.fromEntries([...new Set(list.flatMap((one) => one.break.map((spot) => spot.file)))].map((file) => [file, sha(path.join(ROOT, file))]));
console.log('機械關：' + list.length + ' 筆（' + listPath + '）；副本開在 ' + workDir);

const base = copyTree();
const baseline = Object.create(null);
let t0 = Date.now();
try {
  for (const file of files) baseline[file] = runFile(base, file);
} finally {
  dropTree(base);
}
const unusable = Object.create(null);   // id → 改壞之前就不成立的原因
for (const one of list) {
  const why = [];
  for (const want of one.red) {
    const run = baseline[want.file];
    if (run.error) { why.push(want.file + ' 改壞之前就' + run.error); continue; }
    const hit = matches(run.tests, want.name);
    if (hit.length !== 1) why.push(want.file + '「' + want.name + '」改壞之前對到 ' + hit.length + ' 條（要恰好一條）');
    else if (!hit[0].ok || hit[0].skipped) why.push(want.file + '「' + want.name + '」改壞之前就' + (hit[0].skipped ? '被跳過' : '紅了：' + hit[0].error));
  }
  if (why.length) unusable[one.id] = why;
}
console.log('改壞之前：' + files.length + ' 支測試檔跑過（' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒）'
  + (Object.keys(unusable).length ? '，' + Object.keys(unusable).length + ' 筆列的那幾條測試不成立' : '，清單列的每一條都在、都是綠的'));

const failed = [];
for (const one of list) {
  if (unusable[one.id]) {
    failed.push(one.id);
    console.log('✗ ' + one.id + '  沒跑：' + unusable[one.id].join('；'));
    continue;
  }
  t0 = Date.now();
  const dest = copyTree();
  const why = [];
  const shown = [];
  let extra = 0;
  try {
    for (const spot of one.break) {
      const text = fs.readFileSync(path.join(dest, spot.file), 'utf8');
      const n = text.split(spot.from).length - 1;
      if (n !== 1) why.push(spot.file + ' 的 from 出現 ' + n + ' 次（要恰好一次）');
      else writeIn(dest, spot.file, text.replace(spot.from, () => spot.to));
    }
    if (!why.length) {
      const runs = Object.fromEntries([...new Set(one.red.map((want) => want.file))].map((file) => [file, runFile(dest, file)]));
      for (const want of one.red) {
        const run = runs[want.file];
        const hit = matches(run.tests, want.name);
        if (!hit.length) why.push('清單寫會紅、改壞之後沒跑到：' + want.file + '「' + want.name + '」' + (run.error ? '（' + run.error + '）' : ''));
        else if (hit[0].ok) why.push('清單寫會紅、其實沒紅：' + want.file + '「' + want.name + '」');
        else shown.push(hit[0].name + '：' + (hit[0].error || '（沒有訊息）'));
      }
      for (const [file, run] of Object.entries(runs)) {
        extra += run.tests.filter((test) => !test.ok && !one.red.some((want) => want.file === file
          && (test.name === want.name || test.name.startsWith(want.name + ' ')))).length;
      }
    }
  } finally {
    dropTree(dest);
  }
  const sec = ((Date.now() - t0) / 1000).toFixed(1) + ' 秒';
  if (why.length) {
    failed.push(one.id);
    console.log('✗ ' + one.id + '  ' + why.join('；') + '（' + sec + '）');
  } else {
    console.log('✓ ' + one.id + '  該紅的 ' + one.red.length + ' 條都紅了' + (extra ? '，清單沒列卻紅的 ' + extra + ' 條' : '') + '（' + sec + '）');
  }
  for (const line of shown) console.log('    ' + line);
}

const changed = Object.entries(before).filter(([file, sum]) => sha(path.join(ROOT, file)) !== sum).map(([file]) => file);
if (changed.length) {
  console.log('✗ 這一棵裡被列出的檔變了：' + changed.join('、') + '（這一支不寫這一棵；是跑的時候有別的東西在改它）');
  process.exitCode = 1;
} else if (failed.length) {
  console.log('✗ 沒照清單 ' + failed.length + ' 筆：' + failed.join('、'));
  process.exitCode = 1;
} else {
  console.log('✓ ' + list.length + ' 筆都照清單紅了');
}
