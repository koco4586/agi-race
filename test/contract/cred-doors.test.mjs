import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 公信力把共管關在門外的那一頁（storylines/dawn.mjs 的 credDoorsEvent 與 credDoorsPage，loop.mjs 季末叫）。
 *
 *   D1 條件與一次   共管協議的其餘條件都成立（曙光揭露了、能力 L4 以上、沒拒簽、共管還沒滿）而公信力 < 38：演那一頁、
 *                  記 state.seen.cred_doors。那個狀態下共管不在選單上；同一個狀態把公信力推到 38 以上，共管回到選單上、
 *                  那一頁不演。四個條件拿掉任何一個都不演；演過一次不再演。只寫 seen.cred_doors、不抽亂數。
 *                  那一頁有 kicker、標題與內文
 *   D2 接上了       固定種子跑完整場（sim.mjs 的 playSeeded，跟 tools/balance.mjs 同一支）：前二十個種子裡至少一場
 *                  記了 seen.cred_doors —— 季末那一行真的在叫它
 *
 * 這一頁不進任何抽籤的池：進池會多消耗亂數、整場位移。D1 的「不抽亂數」守這一件。
 * 這一檔要跑完整場，所以 enableAuto() 要在任何模組載入之前。
 */
enableAuto();

const { rand, seedRng, unseedRng } = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { ACTION_ACCORD } = await import('../../src/storylines/accord.mjs');
const { credDoorsEvent, credDoorsPage } = await import('../../src/storylines/dawn.mjs');
const { clampAll, credibility } = await import('../../src/derive.mjs');
const { playSeeded } = await import('../../src/sim.mjs');

/* 共管只差公信力的一局：揭露了、能力 45（L4）、共管 50、沒拒簽；信任 0、沒有事故，公信力是對齊的一半（25） */
async function shut(over = {}) {
  const state = await makeState({ cap: 45, align: 50, accord: 50, trust: 0, incidents: 0, coverups: 0, openReports: 0, ...over });
  state.dawn.revealed = true;
  state.dawn.cap = 21;
  clampAll(state);
  return state;
}

/* 叫一次掛鉤：回傳 { shown: 演了沒有（掛鉤的回傳值）, drew: 有沒有抽亂數 } */
async function once(state) {
  seedRng(77);
  const shown = await credDoorsEvent(state);
  const after = rand();
  seedRng(77);
  const plain = rand();
  unseedRng();
  return { shown, drew: after !== plain };
}

describe('D1 條件與一次', () => {
  test('只差公信力的第一季演一頁、記 seen.cred_doors；公信力夠了不演；四個條件少一個不演；演過不再演；不抽亂數', async () => {
    const state = await shut();
    assert.ok(credibility(state) < 38, '探針壞了：公信力 ' + credibility(state));
    assert.equal(ACTION_ACCORD.unlock(state), false, '那個狀態下共管不該在選單上');
    const open = await shut({ trust: 40 });
    assert.ok(credibility(open) >= 38, '探針壞了：公信力 ' + credibility(open));
    assert.equal(ACTION_ACCORD.unlock(open), true, '同一個狀態公信力到 38 以上，共管要回到選單上');

    const want = JSON.stringify({ ...state, seen: { ...state.seen, cred_doors: true } });
    const first = await once(state);
    assert.deepEqual(first, { shown: true, drew: false }, '只差公信力的那一季：要演、不抽亂數');
    assert.equal(state.seen.cred_doors, true, '只差公信力的那一季沒有記');
    assert.equal(JSON.stringify(state), want, '除了 seen.cred_doors 還動了別的');
    const again = JSON.stringify(state);
    assert.deepEqual(await once(state), { shown: false, drew: false }, '演過一次又演了');
    assert.equal(JSON.stringify(state), again);

    const hidden = await shut();
    hidden.dawn.revealed = false;
    const quiet = [
      ['公信力夠了', open],
      ['曙光還沒揭露', hidden],
      ['能力還沒到 L4', await shut({ cap: 39 })],
      ['拒簽過共管', await shut({ accordRefused: true })],
      ['共管已經滿了', await shut({ accord: 100 })],
    ];
    for (const [why, probe] of quiet) {
      const before = JSON.stringify(probe);
      assert.deepEqual(await once(probe), { shown: false, drew: false }, why + '：不該演、不抽亂數');
      assert.equal(JSON.stringify(probe), before, why + '：動了 state');
    }

    const page = credDoorsPage();
    for (const key of ['kicker', 'title']) assert.ok(typeof page[key] === 'string' && page[key].trim(), '那一頁沒有 ' + key);
    assert.ok(Array.isArray(page.body) && page.body.some((line) => typeof line === 'string' && line.trim()), '那一頁沒有內文');
  });
});

describe('D2 接上了', () => {
  test('固定種子跑完整場：前二十個種子至少一場記了 seen.cred_doors', async () => {
    const hit = [];
    for (let seed = 1; seed <= 20; seed++) {
      const { s } = await playSeeded(seed);
      if (s.seen.cred_doors) hit.push(seed);
    }
    assert.ok(hit.length >= 1, '二十場一場都沒有演：季末那一行沒有叫 credDoorsEvent');
  });
});
