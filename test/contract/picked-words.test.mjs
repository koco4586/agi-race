import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { report } from '../helpers.mjs';
import { check, explain, readSnap, SNAPS, snapsOf } from '../../tools/snapshot.mjs';

/*
 * 作者挑定的字，遊戲畫出來的要逐字等於快照（test/snapshots/<名字>.tsv）：改一個字就紅，紅的時候並排印快照的與畫出來的。
 * 為什麼：這幾格是作者一格一格挑定的字，換字要有人打出那一格的鍵收下（node tools/snapshot.mjs --accept "<鍵>"），
 * 不能順手改掉，也不能順手一跑工具就整份收下。
 *
 *   PW1  每一份由這一支比的快照：取字表的每一格畫得到字、逐字等於快照，取字表與快照的格一一對上；
 *        取字表不寫死字（快照裡每一格的字加上引號，不出現在那一份取字表的原始碼裡；空的那一格不核）
 *
 * 哪幾份由這一支比，看 tools/snapshot.mjs 的 SNAPS（home 是 picked-words 的那幾份），這裡不寫死有幾份。
 * 每一格在遊戲哪裡取字，在那一份的取字表（test/snapshots/<名字>.cells.mjs）。取字表一格回的是寫死的字，
 * 遊戲那一句改了也比不出來，所以另核字有沒有寫進取字表；拆成兩段字串相接這一類刻意的寫法檢查不到，靠讀取字表的差異。
 * 規矩「作者挑定的字逐字不變」：這一支是家，整支都檢查它。
 */

test('PW1 作者挑定的字逐字等於快照，取字表與快照的格一一對上', async () => {
  const names = snapsOf('picked-words');
  assert.ok(names.length > 0, 'tools/snapshot.mjs 的 SNAPS 沒有一份由這一支比（home 是 picked-words 的）');
  const lines = [];
  for (const name of names) {
    const diffs = await check(name);
    if (diffs.length) lines.push(...explain(name, diffs));
  }
  assert.equal(lines.length, 0, lines.join('\n'));
  const fixed = [];
  for (const name of names) {
    const source = fs.readFileSync(new URL('../../' + SNAPS[name].stem + '.cells.mjs', import.meta.url), 'utf8');
    for (const [key, text] of readSnap(name)) {
      if (text && ["'", '"', '`'].some((quote) => source.includes(quote + text + quote))) {
        fixed.push(name + ' ' + key + '：取字表把這一格的字寫死了，字要從遊戲取：' + text);
      }
    }
  }
  assert.equal(fixed.length, 0, report('取字表把字寫死了的格（字要從遊戲取）', fixed));
});
