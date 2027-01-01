/*
 * 內容模組放在資料夾裡 —— 資料夾就是路標。
 *
 * ── 為什麼要有這些資料夾 ──
 *
 * 事件包有四個。打開 events/event-pack-1.mjs 看到 MINOR，這個檔案裡沒有任何一個字
 * 寫到還有第二、三、四包 —— 把它們併進 MINOR 的那三行 append 寫在 registry.mjs，
 * 而讀的人沒有理由知道 registry.mjs 存在。
 *
 * 資料夾解決的就是這件事：打開 events/event-pack-1.mjs，IDE 的檔案樹上旁邊就是
 * event-pack-2、-3 和 -4。不用讀註解，不用先知道組裝點在哪，不用全域搜尋。
 * 同一套用在金框（historics/）、故事線（storylines/）與傳奇（legends/）上。
 *
 * ── 這一條在什麼時候會失敗 ──
 *
 * 下一個人寫了第五包事件，把它存成 src/event-pack-5.mjs，再去 registry.mjs
 * 加一行 append。程式會跑，整批測試一條都不會紅，而路標從此斷在第四包。
 *
 * 所以這裡用兩種方式檢查同一件事：
 *   1. 一張「哪個檔屬於哪個資料夾」的表 —— 那些檔案真的在那裡，而且 src/ 的
 *      頂層沒有留下同名的一份。
 *   2. registry.mjs 組裝的每一個來源模組，不是放在這四個資料夾裡，就是那五個
 *      「容器本人的擁有者」之一（ACTIONS / ENDINGS / INCIDENTS / REFS / ROSTER
 *      是系統模組的資料，它們平放）。新的事件包丟在頂層，兩邊都會紅。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, srcFiles } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const FILES = srcFiles();

/** 內容模組 → 它該放的資料夾。 */
const HOME = {
  'events/': ['event-pack-1.mjs', 'event-pack-2.mjs', 'event-pack-3.mjs', 'event-pack-4.mjs',
    'followups.mjs', 'incidents-extra.mjs', 'rival-events.mjs',
    'rival-helion.mjs', 'rival-aurelian.mjs', 'rival-covenant.mjs', 'rival-changming.mjs'],
  'historics/': ['historics-1.mjs', 'historics-2.mjs'],
  'storylines/': ['accord.mjs', 'cancer.mjs', 'dawn.mjs', 'fate.mjs', 'opensource.mjs',
    'oracle.mjs', 'patron.mjs', 'reid.mjs', 'secret.mjs', 'stargate.mjs', 'taipei.mjs', 'takeoff.mjs'],
  'legends/': ['legends.mjs', 'legends-extra.mjs', 'real-people.mjs'],
};

/* registry.mjs 組裝的容器本人放在哪 —— 這五個是系統模組自己的資料，平放。 */
const CONTAINER_OWNERS = ['actions.mjs', 'endings.mjs', 'incidents.mjs', 'refs.mjs', 'roster.mjs'];

/* 這些匯出是內容池本身。它們出現在 src/ 的頂層就是有人把內容放回平層了。 */
const POOLS = ['MINOR', 'FLAVOR', 'CHAINS', 'MINOR_EXTRA2', 'MINOR_EXTRA3', 'MINOR_EXTRA4',
  'CHAIN_FOLLOWUPS', 'CHAIN_FOLLOWUPS_EXTRA', 'INCIDENTS_EXTRA',
  'HISTORICS', 'HISTORICS_EXTRA', 'HIST_FOLLOWUPS', 'HIST2_FOLLOWUPS',
  'LEGENDS', 'LEGENDS_EXTRA', 'REAL_LEGENDS', 'DEAN_FOLLOWUPS', 'REF_PEOPLE',
  'SECRETS', 'GIFT_CHAINS', 'GIFT_FOLLOWUPS', 'CANCER_EVENT', 'CANCER_FOLLOWUPS',
  'ACCORD_STAGES', 'TALK_EVENTS', 'PACT_EVENTS', 'RIVAL_EVENTS', 'RIVAL_VISITS', 'RIVAL_FOLLOWUPS', 'RIVAL_AFTERMATH',
  'RIVAL_NEWS', 'RIVAL_GONE3', 'RIVAL_OS_REPLY', 'RIVAL_WORDS'];

const TOP = FILES.filter((f) => !f.includes('/'));
const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');

describe('內容模組的位置', () => {
  test('表上的每一個檔案都在它該在的資料夾裡', () => {
    const missing = [];
    for (const [dir, names] of Object.entries(HOME)) {
      for (const n of names) if (!FILES.includes(dir + n)) missing.push(dir + n);
    }
    assert.deepEqual(missing, [],
      '這些內容模組不在表上寫的位置：' + LF + '  ' + missing.join(LF + '  '));
  });

  test('src/ 的頂層沒有留下同名的一份', () => {
    const strays = Object.values(HOME).flat().filter((n) => TOP.includes(n));
    assert.deepEqual(strays, [],
      'src/ 頂層還有這幾個檔案，跟資料夾裡的那份同名：' + strays.join('、'));
  });

  test('src/ 的頂層沒有人匯出內容池（鎖 0）', () => {
    const bad = [];
    for (const f of TOP) {
      for (const m of read(f).matchAll(/^export\s+(?:const|let|var)\s+(\w+)/gm)) {
        if (POOLS.includes(m[1])) bad.push(`${f} 匯出了 ${m[1]}`);
      }
    }
    assert.deepEqual(bad, [],
      '內容池要放在 events/ · historics/ · storylines/ · legends/ 其中一個資料夾裡：'
      + LF + '  ' + bad.join(LF + '  '));
  });

  test('每個資料夾都不只一個檔案 —— 只有一個鄰居的資料夾不是路標', () => {
    for (const dir of Object.keys(HOME)) {
      const n = FILES.filter((f) => f.startsWith(dir)).length;
      assert.ok(n >= 2, `src/${dir} 只有 ${n} 個 .mjs`);
    }
  });
});

describe('registry.mjs 的來源模組', () => {
  const targets = [...read('registry.mjs').matchAll(/^import\s[^;]*?'\.\/([\w./-]+\.mjs)';$/gm)]
    .map((m) => m[1]);

  test('掃得到 registry 的 import —— 空掃證明不了任何事', () => {
    assert.ok(targets.length >= 20,
      `registry.mjs 只掃到 ${targets.length} 行 import —— 掃描器讀漏了，下面那條會恆真`);
  });

  test('每一個來源都在內容資料夾裡，或者是容器本人的擁有者', () => {
    const bad = targets.filter((t) =>
      !Object.keys(HOME).some((d) => t.startsWith(d)) && !CONTAINER_OWNERS.includes(t));
    assert.deepEqual(bad, [],
      '這些模組被 registry.mjs 組裝，卻平放在 src/ 頂層：' + LF + '  ' + bad.join(LF + '  ')
      + LF + '內容要進資料夾，否則旁邊那幾包沒有人看得見。');
  });
});
