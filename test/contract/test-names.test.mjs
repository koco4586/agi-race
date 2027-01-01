/*
 * 測試的名字寫它檢查的那一件：檔名寫檢查哪一條規矩，一條測試的名字一句話寫一件、讀得完。
 * 為什麼：紅的時候讀的人先看到的是檔名與測試名；檔名掛著當初是哪一次改動加的、名字塞好幾件事或長到讀不完，
 * 只拿這一個倉庫的人看不出紅的是哪一件、該去哪一支改。
 *
 * 三條，每一條都是一處都不准有：
 *   測試檔的檔名不寫是哪一次改動加的
 *   測試的名字最多一個分號（兩個以上，多半是一條塞了好幾件）
 *   測試的名字在 60 字以內
 *
 * 規矩「測試的名字寫它檢查的那一件」：這一支是家，整支都檢查它。
 *
 * 名字照 tools/doc-blocks.mjs 的 testNames 讀（抽「哪一支在檢查」那一張表也用它）：test( 與 it( 第一個引數裡直接寫的字串照字面接起來，
 * 樣板字串的內插（「${」到「}」）不算字。名字放在常數裡、整個由變數組出來的，這裡讀不到。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testNames } from '../../tools/doc-blocks.mjs';
import { report, srcFiles, ROOT } from '../helpers.mjs';

const ROOT_DIR = fileURLToPath(ROOT);

const TEST_FILES = srcFiles(path.join(ROOT_DIR, 'test')).map((file) => 'test/' + file).filter((file) => file.endsWith('.test.mjs'));
/* 每一條 test( 與 it( 的名字（describe 是一組的標題，不算一條）；內插拿掉，只留寫死的字 */
const TESTS = TEST_FILES.flatMap((file) => testNames(fs.readFileSync(path.join(ROOT_DIR, file), 'utf8'))
  .filter((one) => one.call !== 'describe')
  .map((one) => ({ file, line: one.line, name: one.name.replace(/\$\{[^}]*\}/g, '') })));

test('測試檔的檔名不寫是哪一次改動加的（鎖 0）', () => {
  const KNIFE = /(?:^|-)(?:b[0-9]+[a-z]?|closeout|round[0-9]+|p[0-9]+)(?:-|$)|^rebase-/;
  const bad = TEST_FILES.filter((file) => KNIFE.test(path.basename(file, '.test.mjs')))
    .map((file) => file + '：檔名寫的是哪一次改動，不是檢查哪一條規矩');
  assert.equal(bad.length, 0, report('以哪一次改動命名的測試檔，檔名改成它檢查的那一條規矩', bad));
});

test('測試的名字最多一個分號（鎖 0）', () => {
  const bad = TESTS.filter(({ name }) => (name.match(/[；;]/g) || []).length >= 2)
    .map(({ file, line, name }) => file + ':' + line + '：兩個以上分號：' + name.slice(0, 50));
  assert.equal(bad.length, 0, report('名字裡有兩個以上分號的測試，一條檢查一件，不相干的拆開', bad));
});

test('測試的名字在 60 字以內（鎖 0）', () => {
  const bad = TESTS.filter(({ name }) => [...name].length > 60)
    .map(({ file, line, name }) => file + ':' + line + '：' + [...name].length + ' 字：' + name.slice(0, 50));
  assert.equal(bad.length, 0, report('名字超過 60 字的測試，縮到 60 字以內，寫它檢查的那一件', bad));
});
