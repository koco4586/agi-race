/*
 * 診斷腳本跑幾場。
 *
 * tools/check-echoes.mjs 與 tools/check-legends.mjs 不帶數字時跑的場數，要等於 MAINTENANCE 那兩列寫的預設；
 * 帶數字就照數字跑。兩支都在載入遊戲之前往 process.argv 推 --sim 1（讓 select() 走模擬決策），場數要在推之前讀：
 * 推進去的那個 1 被當成場數的時候，不帶數字只跑一場（三種玩法各一場），✓ 照樣印，沒有人看得出來。
 *
 * 量法：子行程跑它到結束，讀第一行印的場數（check-echoes 預設那一次約五秒、check-legends 三種玩法各 120 場約十秒）。
 * exit code 不看：場數少的時候那幾項有可能不過，那不是這一條要檢查的。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const DIR = fileURLToPath(ROOT);
const MD = fs.readFileSync(path.join(DIR, 'MAINTENANCE.md'), 'utf8');

/* 子行程跑那一支診斷腳本到結束；回傳它印的第一行 */
function firstLine(tool, args) {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, [path.join(DIR, 'tools', tool), ...args], { cwd: DIR });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.on('error', fail);
    child.on('close', () => ok(out.split(LF)[0]));
  });
}

test('check-echoes：不帶數字跑 MAINTENANCE 寫的預設場數，帶數字照數字跑', { timeout: 120000 }, async () => {
  const doc = MD.match(/`node tools\/check-echoes\.mjs`（預設 ([0-9]+) 場/);
  assert.ok(doc, 'MAINTENANCE.md 裡找不到 check-echoes 那一列的「預設 N 場」');
  const runs = async (args) => ((await firstLine('check-echoes.mjs', args)).match(/模擬 ([0-9]+) 場$/) || [])[1];
  assert.equal(await runs([]), doc[1]);
  assert.equal(await runs(['7']), '7');
});

test('check-legends：不帶數字每種玩法跑 MAINTENANCE 寫的預設場數，帶數字照數字跑', { timeout: 120000 }, async () => {
  const doc = MD.match(/`node tools\/check-legends\.mjs`（預設每種玩法 ([0-9]+) 場/);
  assert.ok(doc, 'MAINTENANCE.md 裡找不到 check-legends 那一列的「預設每種玩法 N 場」');
  const runs = async (args) => ((await firstLine('check-legends.mjs', args)).match(/每種玩法 ([0-9]+) 場$/) || [])[1];
  assert.equal(await runs([]), doc[1]);
  assert.equal(await runs(['2']), '2');
});
