import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, enableAuto, load, makeState } from '../helpers.mjs';

/*
 * 開源那一格的社群回饋（storylines/opensource.mjs 的 COMMUNITY、communityPage、communityEvent）。
 *
 *   CM1 只有開源那一格、第一次開源提案之後、民意到門檻、這一季沒有三拍才演；不演的時候不寫 state、不抽亂數
 *   CM2 一場最多 RULED.MAX 次、演完 RULED.CD 季不演；第 n 次演第 n 頁、時間線記那一頁的標題、業界動態推那一頁的新聞版
 *   CM3 三樣都有、方向對、結算句是量到的差、第 n 次照 RULED.STEP 遞減；頁是沒有選項、沒有框的那一種；
 *       loop.mjs 在三拍之後、季度結算頁之前呼叫
 *
 * RULED 是作者定的數，跟 storylines/opensource.mjs 的 COMMUNITY_* 那幾個常數同一份：
 * 改了那裡就要改這一行，不讀 src/ 的常數 —— 讀的話常數被改掉這一檔照樣綠。
 * 無人值守（enableAuto）：只看機制，不收畫面；頁的內容直接看 communityPage 組出來的物件。
 */
const RULED = { MOOD: 84, READY: 0, MAX: 3, TIED: 0, CD: 4, P: 1, CAP: 3, DEBT: 8, ALIGN: 3, STEP: 1 };

enableAuto();
await load('registry.mjs');
const { displayWidth, rand, round1, seedRng, strip, unseedRng } = await load('util.mjs');
const { COMPANIES } = await load('state.mjs');
const { gainDecay, readiness } = await load('derive.mjs');
const { COMMUNITY, communityEvent, communityPage } = await load('opensource.mjs');

const HZ = 'hangzhou';
const OTHERS = COMPANIES.map((co) => co.key).filter((key) => key !== HZ);
/* 第一次開源提案之後的中局：L5、對齊與安全債都揭露了、就緒 0.86 */
const mid = (origin, over = {}) => makeState({ origin, cap: 50, alignSeen: true, riskSeen: true, osCount: 1,
  mood: 100, commCount: 0, commCd: 0, timeline: [], news: [], ...over });

/** fn 跑完之後的下一個亂數，跟同一顆種子不跑 fn 的下一個亂數比：抽過亂數就不同 */
async function drewRandom(fn, seed = 17) {
  seedRng(seed);
  const plain = rand();
  seedRng(seed);
  let next = plain;
  try { await fn(); next = rand(); } finally { unseedRng(); }
  return next !== plain;
}

/** 不該演的那一種：不寫 state、不抽亂數 */
async function quiet(state, busy, why) {
  const before = JSON.stringify(state);
  const drew = await drewRandom(() => communityEvent(state, busy));
  assert.equal(drew, false, why + '：抽了亂數');
  assert.equal(JSON.stringify(state), before, why + '：動到了 state');
}

/** 該演的那一種：確定性的一次就演；機率的換種子演到為止（每一次都只抽一個亂數） */
async function fire(state, busy = false) {
  for (let seed = 1; seed <= 400; seed++) {
    const was = state.commCount;
    const copy = JSON.parse(JSON.stringify(state));
    seedRng(seed);
    try { await communityEvent(copy, busy); } finally { unseedRng(); }
    if (copy.commCount > was) { Object.assign(state, copy); return seed; }
    if (RULED.P === 1) return 0;
  }
  return 0;
}

describe('開源那一格的社群回饋', () => {
  test('CM1 只有開源那一格、第一次開源提案之後、民意到門檻、這一季沒有三拍才演；不演不寫 state、不抽亂數', async () => {
    assert.deepEqual(Object.keys(COMMUNITY), [HZ], 'COMMUNITY 的鍵不是只有開源那一格');
    for (const key of OTHERS) await quiet(await mid(key, { osCount: 3 }), false, key);
    await quiet(await mid(HZ, { osCount: 0 }), false, '開源提案一次都沒演過');
    await quiet(await mid(HZ, { mood: RULED.MOOD - 0.01 }), false, '民意差一點到門檻');
    await quiet(await mid(HZ), true, '這一季演了三拍');
    if (RULED.READY > 0) {
      const low = await mid(HZ, { align: 50 * (RULED.READY - 0.02) });
      assert.ok(readiness(low) < RULED.READY);
      await quiet(low, false, '就緒差一點到門檻');
    }
    const ok = await mid(HZ, { mood: RULED.MOOD });
    assert.ok(await fire(ok) > 0 || ok.commCount === 1, '民意正好到門檻、第一次開源提案之後沒有演');
    assert.equal(ok.commCount, 1);
    assert.equal(ok.commCd, RULED.CD);
    if (RULED.P === 1) {
      const again = await mid(HZ, { mood: RULED.MOOD });
      assert.equal(await drewRandom(() => communityEvent(again, false)), false, '確定性的那一版抽了亂數');
      assert.equal(again.commCount, 1);
    } else {
      const again = await mid(HZ, { mood: RULED.MOOD });
      seedRng(5);
      const before = rand();
      seedRng(5);
      try { await communityEvent(again, false); assert.equal(rand() !== before, true, '機率的那一版沒有抽亂數'); } finally { unseedRng(); }
    }
  });

  test('CM2 一場最多 RULED.MAX 次、演完 RULED.CD 季不演；第 n 次演第 n 頁、時間線記標題、業界動態推新聞版', async () => {
    assert.ok(COMMUNITY[HZ].length >= RULED.MAX, '頁數少於一場最多的次數');
    const state = await mid(HZ, { osCount: 3 });
    const at = [];
    for (let season = 0; season < 60; season++) {
      if (RULED.TIED) state.osCount = Math.min(3, 1 + Math.floor(season / 8));
      const was = state.commCount;
      if (RULED.P === 1) await communityEvent(state, false);
      else { seedRng(1000 + season); try { await communityEvent(state, false); } finally { unseedRng(); } }
      if (state.commCount > was) at.push(season);
    }
    assert.equal(at.length, RULED.MAX, '一場演了 ' + at.length + ' 次');
    for (let i = 1; i < at.length; i++) {
      const gap = at[i] - at[i - 1];
      if (RULED.P === 1 && !RULED.TIED) assert.equal(gap, RULED.CD + 1, '第 ' + i + ' 次與第 ' + (i + 1) + ' 次隔 ' + gap + ' 季');
      else assert.ok(gap >= RULED.CD + 1, '第 ' + i + ' 次與第 ' + (i + 1) + ' 次只隔 ' + gap + ' 季');
    }
    const titles = state.timeline.map((one) => one.text);
    assert.deepEqual(titles, COMMUNITY[HZ].slice(0, RULED.MAX).map((page) => page.title), '時間線的標題不是照次序的那幾頁');
    assert.deepEqual(state.news.map(strip), COMMUNITY[HZ].slice(0, RULED.MAX).map((page) => page.news), '新聞版不是照次序的那幾行');
    assert.ok(state.timeline.every((one) => one.kind === 'public'));
    if (RULED.TIED) {
      const tied = await mid(HZ, { osCount: 1, commCount: 1 });
      await quiet(tied, false, '開源提案只演過一次、社群回饋已經演過一次');
    }
  });

  test('CM3 三樣都有、方向對、結算句是量到的差、第 n 次照 RULED.STEP 遞減；頁沒有選項與框；loop.mjs 的位置', async () => {
    for (let n = 1; n <= RULED.MAX; n++) {
      const k = Math.pow(RULED.STEP, n - 1);
      const r = (x) => Math.round(x * k * 10) / 10;
      const state = await mid(HZ, { align: 40, debt: 30 });
      const was = { cap: state.cap, align: state.align, debt: state.debt };
      const txt = COMMUNITY[HZ][n - 1].fx(state);
      const got = { cap: state.cap - was.cap, align: state.align - was.align, debt: state.debt - was.debt };
      assert.ok(Math.abs(got.cap - r(RULED.CAP) * gainDecay(was.cap)) < 1e-9, '第 ' + n + ' 次的能力：' + got.cap);
      assert.ok(Math.abs(got.align - r(RULED.ALIGN) * gainDecay(was.align)) < 1e-9, '第 ' + n + ' 次的對齊：' + got.align);
      assert.ok(Math.abs(got.debt + r(RULED.DEBT)) < 1e-9, '第 ' + n + ' 次的安全債：' + got.debt);
      assert.ok(got.cap > 0 && got.align > 0 && got.debt < 0, '第 ' + n + ' 次的方向');
      const parts = txt.split('、');
      assert.equal(parts[0], '能力 +' + round1(got.cap), txt);
      assert.match(parts[1], /^安全債 -/, txt);
      assert.ok(parts[1].includes(String(round1(-got.debt))), txt);
      assert.equal(parts[2], '對齊 +' + round1(got.align), txt);
      const page = communityPage(state, n, txt);
      assert.ok(page.kicker.startsWith('社群 · ') && !page.kicker.includes('◆'), page.kicker);
      const news = COMMUNITY[HZ][n - 1].news;
      assert.ok(displayWidth(news) <= 84 && /[。」]$/.test(news) && !news.startsWith('你'), '第 ' + n + ' 則的新聞版：' + news);
      assert.ok(!page.gold && !page.rainbow && !page.crimson && !page.opts && !page.ref, '第 ' + n + ' 頁有框、選項或考據');
      assert.deepEqual(page.fx, [txt]);
    }
    assert.equal(communityPage(await mid('garage'), 1), null);
    assert.equal(COMMUNITY[HZ].length, RULED.MAX, '頁數跟一場最多的次數不同');
    assert.equal(communityPage(await mid(HZ), RULED.MAX + 1), null);
    const src = fs.readFileSync(path.join(SRC_DIR, 'loop.mjs'), 'utf8');
    const loop = src.slice(src.indexOf('export async function gameLoop'));
    const calls = ['const beat = await osBeatEvent(state);', 'await communityEvent(state, beat);', 'await reportScreen(state);',
      'await openSourceEvent(state);'];
    const pos = calls.map((call) => loop.indexOf(call));
    assert.ok(pos.every((p) => p > 0), '有一個呼叫不在 gameLoop 裡：' + calls.filter((call, i) => pos[i] <= 0).join('、'));
    assert.deepEqual([...pos].sort((a, b) => a - b), pos, '順序不對');
  });
});
