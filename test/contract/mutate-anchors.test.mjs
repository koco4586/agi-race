/*
 * 突變測試的錨點都還在。
 *
 * tools/mutate.mjs 的每一筆是「在 file 裡找到 from、換成 to，跑一次整套測試」。
 * from 在現行的原始碼裡找不到，那一筆只印「略過」、不算進沒有測試失敗的 ——
 * 改了被它錨住的那一行，突變測試就安靜地少一筆，最後的「每一筆都有測試失敗」照樣印得出來。
 * 這一條讓那種鏽在 npm test 就紅：每一筆的 from 在它的 file 裡至少出現一次
 * （不是恰好一次：usd 那一筆的 from 在 util.mjs 本來就有好幾處）。
 *
 * 讀原始碼、不 import：mutate.mjs 沒有 export，頂層就是整支程式，
 * 一 import 就開始改寫 process.argv[2] 底下的檔案、每一筆跑一次整套測試。
 * 所以用正規式從原始碼讀每一筆的 name、file、from（單引號與雙引號兩種寫法都比對得到），
 * 再拿讀到的筆數對原始碼裡 name: 的個數 —— 有一筆的寫法正規式比對不到，筆數就對不上。
 *
 * 突變中跳過：mutate.mjs 跑測試的時候 from 已經被換成 to，這一條一定紅，
 * 每一筆都會多紅一條，只紅 1 條的那幾筆就量不出來。
 * mutate.mjs 跑測試時帶 AGI_MUTATING=1，這裡看到就 skip。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../helpers.mjs';

const DIR = fileURLToPath(ROOT);
const TOOL = fs.readFileSync(path.join(DIR, 'tools', 'mutate.mjs'), 'utf8');

/* 一個字串字面值：單引號或雙引號，裡面可以有跳脫（to 裡有 \n 與包在雙引號裡的單引號） */
const STR = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/.source;
const ENTRY = new RegExp('name: (' + STR + '),\\s*claim: (?:' + STR + '),\\s*file: (' + STR + '),'
  + '\\s*from: (' + STR + '),\\s*to: (?:' + STR + ')\\s*\\}', 'g');

/* 原始碼裡的字面值（含引號）→ 它的值；mutate.mjs 用到的跳脫只有 \n 與引號 */
function unquote(lit) {
  return lit.slice(1, -1).replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c));
}

const SKIP = process.env.AGI_MUTATING === '1' ? '突變中：from 已被換成 to' : false;

test('tools/mutate.mjs 每一筆的 from 在它的 file 裡找得到', { skip: SKIP }, () => {
  const found = [...TOOL.matchAll(ENTRY)]
    .map((m) => ({ name: unquote(m[1]), file: unquote(m[2]), from: unquote(m[3]) }));
  assert.ok(found.length > 0, 'tools/mutate.mjs 裡一筆突變都沒讀到');
  for (const m of found) {
    const txt = fs.readFileSync(path.join(DIR, m.file), 'utf8');
    assert.ok(txt.split(m.from).length - 1 >= 1, m.name + '：' + m.file + ' 裡找不到 from（' + m.from + '）');
  }
  assert.equal(found.length, (TOOL.match(/name:/g) || []).length, '讀到的筆數跟原始碼裡 name: 的個數對不上');
});
