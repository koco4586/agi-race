import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, fixTerm, makeState, srcFiles } from '../helpers.mjs';

/*
 * 考據與本文對得上；同一件現實的事只有一句正本。
 *
 *   結合劑    L3 好版（胰臟癌）的考據是設計結合劑的那一篇（RFdiffusion），不是結構預測（AlphaFold）
 *   托卡馬克  L6 好版那一句不寫「點火」：Q=8 不是點火（點火是自持燃燒）
 *   說謊燈    安全研究第 1 階那一頁不寫「幻覺率」：特徵跟說謊有關，壓下去降的是編造
 *   弱監督強  第 5 階那一頁（標題與內文）不寫九個領域：論文是超過監督者、但離完整能力還遠
 *   自我報告  第 6 階最後兩行：演過近災（state.warned）的局回到「用完了一次僥倖」那一句，沒演過的局不提；兩支都不寫死年數
 *   結局頁    統計那幾組裡有安全債，印的是 state.debt
 *   RF        refs.mjs 的 FACTS 一題一句正本：每一題一個錨（ANCHORS），src/ 裡 refs.mjs 以外的字串字面值命中錨就紅
 *             （要寫這一題就用 fact('題目')）；每一題的正本命中自己的錨；每一題至少有一個 refs.mjs 以外的讀者，
 *             讀的題目都在 FACTS 裡；會變的事（CHANGING）的正本帶「至 20…」那一型的時點
 *
 * 研究鏈的頁是當場畫的（SAFETY_CHAIN 不匯出），所以照玩家看到的讀：停在第 lv 階、safetyGift 讓這一次直接走下一階，
 * NOPAUSE 下把 checkSafetyChain 畫的整頁收回來。不能 enableAuto()：AUTO 下 out() 是空操作，收不到行。
 * 100 欄終端內文照 90 欄折，這幾頁每一個元素都在 80 欄以內，一個元素一行，字串比對不會被折行切斷。
 * RF 掃字面值走 tools/classify.mjs（字串內容的位置），不用行比對；考據行對不對是查證員的事，這一條只檢查兩處不打架。
 */
fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { checkSafetyChain } = await import('../../src/safety.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');
const { collectEnding } = await import('../../src/audit.mjs');
const { FACTS } = await import('../../src/refs.mjs');

/* 停在第 lv 階走下一階，那一頁去色碼、一行一個字串接起來 */
async function chainPage(lv, over = {}) {
  const state = await makeState({ safetyTech: lv, safetyGift: true, ...over });
  const wasNoPause = T.NOPAUSE;
  T.setNoPause(true);
  const prev = T.capBegin();
  let lines;
  try { await checkSafetyChain(state); } finally { lines = T.capEnd(prev); T.setNoPause(wasNoPause); }
  assert.equal(state.safetyTech, lv + 1, `第 ${lv + 1} 階沒有演`);
  return lines.map((l) => U.strip(l)).join('\n');
}

const NEAR_MISS = '用完了一次僥倖';
const YEARS = /[0-9二三四五六七八九十兩]年/;

describe('考據與本文對得上', () => {
  test('結合劑、托卡馬克、說謊燈、弱監督強、自我報告的回聲、結局頁的安全債', async () => {
    const bio = MILESTONES.find((m) => m.key === 'bio');
    assert.ok(bio, '找不到 L3 那一格（key bio）');
    assert.ok(bio.good.ref.includes('RFdiffusion'), '結合劑那一格的考據沒有設計結合劑的那一篇');
    assert.ok(!/AlphaFold|structure prediction/.test(bio.good.ref), '結合劑那一格的考據還是結構預測那一篇');

    const mars = MILESTONES.find((m) => m.key === 'mars');
    assert.ok(mars, '找不到 L6 那一格（key mars）');
    const tokamak = mars.good.body.find((line) => line.includes('托卡馬克'));
    assert.ok(tokamak, 'L6 好版沒有托卡馬克那一句');
    assert.ok(!tokamak.includes('點火'), `托卡馬克那一句還寫「點火」：${tokamak}`);

    const lie = await chainPage(0);
    assert.ok(lie.includes('14,092'), '第 1 階那一頁沒抓到（找不到那個特徵的編號）');
    assert.ok(!lie.includes('幻覺率'), '說謊燈那一頁還寫「幻覺率」');

    const weak = await chainPage(4);
    assert.ok(weak.includes('監督者'), '第 5 階那一頁沒抓到');
    assert.ok(!weak.includes('九個'), '弱監督強那一頁還寫九個領域');

    const warned = await chainPage(5, { warned: true });
    const calm = await chainPage(5, { warned: false });
    assert.ok(warned.includes('十四個月') && calm.includes('十四個月'), '第 6 階那一頁沒抓到');
    assert.ok(warned.includes(NEAR_MISS), '演過近災的局，自我報告那一階沒有回到那一句');
    assert.ok(!calm.includes(NEAR_MISS), '沒演過近災的局，自我報告那一階提了那一句');
    for (const [page, which] of [[warned, '演過近災'], [calm, '沒演過近災']]) {
      const hit = page.split('\n').find((line) => YEARS.test(line));
      assert.ok(!hit, `${which}的局，自我報告那一頁寫死了年數：${hit}`);
    }

    const ending = (await collectEnding('UNITED', (probe) => Object.assign(probe, { debt: 37 }))).map((l) => U.strip(l));
    assert.ok(ending.some((l) => /安全債 37(?![0-9])/.test(l)), '結局頁的統計沒有安全債（或印的不是 state.debt）');
  });
});

/* ── RF：一題一句正本 ── */

/* RF 紅的時候印的那一句，這一句的字是設計定的；函式名照 refs.mjs 匯出的寫成 fact；帶半形單引號，所以用雙引號包 */
const RF_MSG = "這一題有正本：用 fact('鍵')，不要另寫一種說法";
/* 每一題一個錨：正本裡這一題專屬的片語（有長短兩版的，兩版的片語都列）。src/ 裡別處的字面值命中就是另寫了一種說法 */
const ANCHORS = {
  'bwc-2001': /2001 年(的|議定書)?談判|2001 年 7 月/,
  'sai-field-release': /SCoPEx/,
  'covid-vaccine-days': /三百二十六天|第 326 天/,
  'eo-14110': /生物序列篩查|核酸合成篩查/,
  'who-surgical-checklist': /手術安全查核表/,
  'pherc-1667': /斯多葛/,
  'osworld-2024': /14\.9%|72\.36%/,
  'clay-navier-stokes': /has apparently been settled|deliberately unhurried/,
  'rentosertib': /進入臨床三期/,
  'parasuraman-1997': /稱為「棄用」/,
  'lr-schedule': /學習率往上抬/,
};
/* 會變的事：正本要帶查證那一天（「至 2026-11-05 止」那一型） */
const CHANGING = ['bwc-2001', 'sai-field-release', 'eo-14110'];
const LF = String.fromCharCode(10);

/* 一個檔裡每一個字串字面值的內容與它開頭的行號（classify 標成字串內容的連續一段） */
function literalsOf(src) {
  const { kind } = classify(src);
  const out = [];
  let at = -1;
  for (let i = 0; i <= src.length; i++) {
    const inside = i < src.length && kind[i] === 's';
    if (inside && at < 0) at = i;
    if (!inside && at >= 0) {
      out.push({ text: src.slice(at, i), line: src.slice(0, at).split(LF).length });
      at = -1;
    }
  }
  return { out, kind };
}

/* 那一題正本的每一版 */
const versionsOf = (one) => (typeof one === 'string' ? [one] : Object.values(one));

describe('RF 現實的事一題一句正本', () => {
  test('RF FACTS 沒有原型，每一題在 ANCHORS 裡恰好有一個比對它的正規表示式', () => {
    assert.ok(FACTS && Object.getPrototypeOf(FACTS) === null, 'FACTS 不在或有原型');
    assert.deepEqual(Object.keys(FACTS).sort(), Object.keys(ANCHORS).sort(), 'FACTS 的題目跟錨的題目不同');
  });

  test('RF FACTS 每一題的正本都有字，而且 ANCHORS 裡那一題的正規表示式比對得到它', () => {
    const bad = [];
    for (const [key, one] of Object.entries(FACTS)) {
      const versions = versionsOf(one);
      if (!versions.length || !versions.every((v) => typeof v === 'string' && v.trim())) bad.push(key + '：正本不是非空的字');
      if (!versions.some((v) => ANCHORS[key].test(v))) bad.push(key + '：正本沒有命中自己的錨 ' + ANCHORS[key]);
    }
    assert.deepEqual(bad, []);
  });

  test('RF 會變的事，正本帶「至 20…」那一型的時點', () => {
    const bad = [];
    for (const [key, one] of Object.entries(FACTS)) {
      const versions = versionsOf(one);
      if (CHANGING.includes(key) && !versions.some((v) => v.includes('至 20'))) bad.push(key + '：會變的事沒有帶「至 20…」的時點');
    }
    assert.deepEqual(bad, []);
  });

  test('RF 現實的事只准寫在 refs.mjs：src/ 別處的字串不准另寫 FACTS 裡的任何一題', () => {
    const bad = [];
    let scanned = 0;
    for (const file of srcFiles()) {
      if (file === 'refs.mjs') continue;
      const src = fs.readFileSync(path.join(SRC_DIR, file), 'utf8');
      const { out } = literalsOf(src);
      scanned += out.length;
      for (const { text, line } of out) {
        for (const [key, anchor] of Object.entries(ANCHORS)) {
          const m = anchor.exec(text);
          if (m) bad.push(RF_MSG + '：' + file + ':' + line + ' ' + key + '「' + m[0] + '」');
        }
      }
    }
    assert.ok(scanned > 5000, '只掃到 ' + scanned + ' 個字面值');
    assert.deepEqual(bad, []);
  });

  test('RF 每一題在 refs.mjs 以外都有讀者，讀的題目都在 FACTS 裡', () => {
    const bad = [];
    const readers = Object.fromEntries(Object.keys(FACTS).map((key) => [key, 0]));
    for (const file of srcFiles()) {
      if (file === 'refs.mjs') continue;
      const src = fs.readFileSync(path.join(SRC_DIR, file), 'utf8');
      const { kind } = literalsOf(src);
      for (const m of src.matchAll(/\bfact\(\s*'([^']+)'/g)) {
        if (kind[m.index] !== 'c') continue;
        if (m[1] in readers) readers[m[1]]++;
        else bad.push(file + ' 讀了 FACTS 沒有的題目：' + m[1]);
      }
    }
    for (const [key, n] of Object.entries(readers)) if (!n) bad.push(key + '：refs.mjs 以外沒有讀者');
    assert.deepEqual(bad, []);
  });
});
