/*
 * 彩虹級那一位（legends/real-people.mjs 的 jdean）在照片那一頁演過之後才來。
 *
 * 他那一頁的信第一句就是看到那張照片，照片在兒童腫瘤那封信選了無償之後第五季的那一頁
 * （storylines/cancer.mjs 的 CANCER_FOLLOWUPS.paed_onc_result 無償版）。
 * 那一頁演出那一刻記 state.cancerPhotoTurn，他的 cond 讀它：照片演在 turn T，他最早在 T + 2。
 *
 * 檢查三件事：
 *   N1  cond 的邊界：照片沒演（−1）不來、T 與 T + 1 不來、T + 2 起來、成本價那一版不來
 *   N2  照片那一頁記時點：無償那一支寫 turn、回傳的結算句不變；成本價那一支不寫
 *   N3  每季的傳奇檢查（legends.mjs 的 checkOtherLegends）真的讀它：T + 1 不給、T + 2 給
 *       （到來那一頁是抉擇，按 1 合作；到來那一季記在 state.legendMet）
 *
 * 整局的形狀（到來那一季等於照片 + 2、走得到那一季的局他都來過）由
 * test/regression/balance.test.mjs 在三段 900 場上檢查。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

const T = await import('../../src/core/term.mjs');
const { seedRng, unseedRng } = await import('../../src/core/util.mjs');
const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../../src/state.mjs');
await import('../../src/registry.mjs');
const { REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { CANCER_FOLLOWUPS } = await import('../../src/storylines/cancer.mjs');
const { checkOtherLegends } = await import('../../src/legends/legends.mjs');

T.setNoPause(true);

const jdean = REAL_LEGENDS.find((entry) => entry.id === 'jdean');

/** 無償（cancerGift 2）、照片演在 photo、現在是 turn 的狀態上，他的 cond 成不成立。 */
const ready = async (photo, turn, gift = 2) =>
  jdean.cond(await makeState({ cancerGift: gift, cancerPhotoTurn: photo, turn }));

describe('N1 他的條件讀照片那一頁的時點', () => {
  test('newGame 之後 cancerPhotoTurn 是 −1', () => {
    assert.equal(newGame(COMPANY_BY_KEY.garage, DIFFS.normal).cancerPhotoTurn, -1);
  });

  test('照片沒演：無償、turn 40 也不來', async () => {
    assert.equal(await ready(-1, 40), false);
  });

  test('照片演在 turn 20：20 與 21 不來，22 與 40 來', async () => {
    assert.equal(await ready(20, 20), false);
    assert.equal(await ready(20, 21), false);
    assert.equal(await ready(20, 22), true);
    assert.equal(await ready(20, 40), true);
  });

  test('照片演在 turn 16：turn 17 不來', async () => {
    assert.equal(await ready(16, 17), false);
  });

  test('成本價那一版：照片欄位有值、turn 40 也不來', async () => {
    assert.equal(await ready(20, 40, 1), false);
  });
});

describe('N2 照片那一頁演出那一刻記時點', () => {
  const { fx } = CANCER_FOLLOWUPS.paed_onc_result;

  test('無償那一版：記下這一季的 turn，結算句不變', async () => {
    const state = await makeState({ cancerGift: 2, turn: 21 });
    assert.equal(fx(state), '公眾信任 +14、民意 +10、人才 +6');
    assert.equal(state.cancerPhotoTurn, 21);
  });

  test('成本價那一版：不記', async () => {
    const state = await makeState({ cancerGift: 1, turn: 21 });
    fx(state);
    assert.equal(state.cancerPhotoTurn, -1);
  });
});

const tick = () => new Promise((done) => setTimeout(done, 1));

/* 跑 fn；停在抉擇頁（掛上 keypress 監聽）就按 1，跑完 */
async function pressOne(fn) {
  let done = false;
  let error;
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  for (let i = 0; i < 400 && !done; i++) {
    await tick();
    if (!done && process.stdin.listenerCount('keypress') > 0) process.stdin.emit('keypress', '1', { name: '1' });
  }
  await run;
  assert.equal(error, undefined, String(error && error.stack));
}

describe('N3 每季的傳奇檢查讀照片那一頁的時點', () => {
  test('照片演在 turn 20：turn 21 的檢查不給他，turn 22 的給（抉擇頁按 1），到來與到職那一季記 22', async () => {
    const state = await makeState({ cancerGift: 2, cancerPhotoTurn: 20, turn: 21 });
    assert.ok(!state.staff.some((x) => x.id === 'jdean'), '名冊一開始不該有他');
    seedRng(7);
    T.capBegin();
    try {
      await pressOne(() => checkOtherLegends(state));
      assert.ok(!state.legends.jdean, 'turn 21 他就來了');
      state.turn = 22;
      await pressOne(() => checkOtherLegends(state));
    } finally {
      T.capEnd(null);
      unseedRng();
      process.stdin.removeAllListeners('keypress');
    }
    assert.equal(state.legends.jdean, true, 'turn 22 他沒有來');
    assert.equal(state.deanJoinTurn, 22);
    assert.equal(state.legendMet.jdean, 22, '到來那一季沒有記在 legendMet');
  });
});
