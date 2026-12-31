import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 能力里程碑判好壞的那一刻（milestones.mjs 的 checkMilestones）：判好壞那一行的落差地板（MILESTONE_GAP_FLOOR），
 * 與壞的那一版自帶的事故記到哪裡。
 *
 *   F1 地板的值      7：作者定的數（開局第一擊 memory 那一格的好壞大約各半）；改它要改這一條，也要換平衡基準
 *   F2 管得到的格    at × 0.30 比地板小的恰好是 memory、assistant、multimodal（milestones.mjs 那一段說明寫的三格）；
 *                    這三格的落差剛好低於「地板加那一次的亂數」判好、剛好高於判壞 —— 那一行讀的是這個常數
 *   F3 管不到的格    地板管不到的第一格是 computer，照能力 × 0.30 判：落差在「能力 × 0.30 加那一次的亂數」
 *                    兩邊各差一點，一好一壞 —— 地板沒有把能力 × 0.30 那一半蓋掉
 *   F4 壞版的事故    壞的那一版自帶的事故（incidents 多的那一件）同時記進 state.msIncidents，openReports 不動：
 *                    那一頁沒有公開的選單可選，公信力照里程碑的權重扣（權重由 credibility-text.test.mjs 守）
 *
 * 探針：只剩那一格沒過，能力等於那一格的 at、對齊等於能力減落差，風險與安全債是 0（另外兩條判壞的條件不成立）。
 * 「那一次的亂數」：同一顆種子先抽一次 randFloat(-2, 4) 讀出來，再用同一顆種子跑 checkMilestones ——
 * 它在判好壞之前不抽別的亂數。好壞讀 state.goodMilestones 有沒有加一（判好壞那一行底下只在好的時候加）。
 * F4 的探針風險 80：風險 > 58 就是壞的那一版，不看亂數。
 * checkMilestones 會畫那一頁，無人值守模式下直接返回，所以 enableAuto() 要在任何模組載入之前。
 */
enableAuto();

const { randFloat, seedRng, unseedRng } = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { MILESTONES, MILESTONE_GAP_FLOOR, checkMilestones } = await import('../../src/milestones.mjs');

const SEEDS = [3, 17, 29];      // 三顆種子：那一次的亂數各落在不同的地方
const EDGE = 0.25;              // 落差離門檻多遠

/* 這顆種子在 checkMilestones 裡抽到的那一次 randFloat(-2, 4) */
function drawOf(seed) {
  seedRng(seed);
  try {
    return randFloat(-2, 4);
  } finally {
    unseedRng();
  }
}

/* 只剩 key 這一格沒過、落差是 gap 的狀態，用這顆種子判一次：回傳 'good' 或 'bad' */
async function judge(key, gap, seed) {
  const stone = MILESTONES.find((one) => one.key === key);
  const state = await makeState({ cap: stone.at, align: stone.at - gap, risk: 0, debt: 0 });
  for (const one of MILESTONES) state.milestones[one.key] = true;
  delete state.milestones[key];
  const before = state.goodMilestones || 0;
  seedRng(seed);
  try {
    await checkMilestones(state);
  } finally {
    unseedRng();
  }
  return (state.goodMilestones || 0) > before ? 'good' : 'bad';
}

describe('F1 落差地板的值是作者定的 7', () => {
  test('MILESTONE_GAP_FLOOR 是 7（作者定的數）', () => {
    assert.equal(MILESTONE_GAP_FLOOR, 7, '地板該是作者定的數 7；改它要換平衡基準');
  });
});

describe('F2 地板管得到的三格照地板判好壞', () => {
  test('落差地板只管得到 memory、assistant、multimodal 三格里程碑', () => {
    const under = MILESTONES.filter((one) => one.at * 0.30 < MILESTONE_GAP_FLOOR).map((one) => one.key);
    assert.deepEqual(under, ['memory', 'assistant', 'multimodal'], '地板管得到的格變了：milestones.mjs 那一段說明要跟著改');
  });

  test('地板管得到的三格，落差剛好低於地板加那一次的亂數判好，剛好高於判壞', async () => {
    const under = MILESTONES.filter((one) => one.at * 0.30 < MILESTONE_GAP_FLOOR).map((one) => one.key);
    for (const key of under) {
      for (const seed of SEEDS) {
        const draw = drawOf(seed);
        assert.equal(await judge(key, MILESTONE_GAP_FLOOR + draw - EDGE, seed), 'good',
          key + ' 種子 ' + seed + '：落差剛好低於地板加亂數，該是好的那一版');
        assert.equal(await judge(key, MILESTONE_GAP_FLOOR + draw + EDGE, seed), 'bad',
          key + ' 種子 ' + seed + '：落差剛好高於地板加亂數，該是壞的那一版');
      }
    }
  });
});

describe('F3 地板管不到的格照能力 × 0.30 判好壞', () => {
  test('地板管不到的第一格是 computer，照能力 × 0.30 判：落差在能力 × 0.30 加亂數之下判好、之上判壞', async () => {
    const next = MILESTONES.find((one) => one.at * 0.30 >= MILESTONE_GAP_FLOOR);
    assert.equal(next.key, 'computer', '地板管不到的第一格變了');
    for (const seed of SEEDS) {
      const draw = drawOf(seed);
      const bar = next.at * 0.30;
      assert.equal(await judge(next.key, bar + draw - EDGE, seed), 'good',
        next.key + ' 種子 ' + seed + '：落差剛好低於能力 × 0.30 加亂數，該是好的那一版');
      assert.equal(await judge(next.key, bar + draw + EDGE, seed), 'bad',
        next.key + ' 種子 ' + seed + '：落差剛好高於能力 × 0.30 加亂數，該是壞的那一版');
    }
  });
});

describe('F4 壞的那一版自帶的事故另記一個數', () => {
  test('checkMilestones 跑壞的那一版：多的那一件事故記進 msIncidents，openReports 不動', async () => {
    /* 第一格壞的那一版帶事故的是 multimodal；風險 > 58 就是壞的那一版，不看亂數 */
    const stone = MILESTONES.find((one) => one.key === 'multimodal');
    const state = await makeState({ cap: stone.at, align: stone.at - 2, risk: 80, debt: 0, incidents: 2, openReports: 1, coverups: 0 });
    for (const one of MILESTONES) state.milestones[one.key] = true;
    delete state.milestones.multimodal;
    const before = { incidents: state.incidents, openReports: state.openReports, ms: state.msIncidents };
    await checkMilestones(state);
    assert.ok(state.incidents > before.incidents, '探針壞了：壞的那一版沒有帶事故');
    assert.equal(before.ms, 0, '探針壞了：開局的 msIncidents 要是 0');
    assert.equal(state.msIncidents, state.incidents - before.incidents, '里程碑帶來的事故沒有另記：msIncidents 該是這一頁多出來的事故數');
    assert.equal(state.openReports, before.openReports, 'openReports 被里程碑動到了：那一頁沒有公開的選單，公開過的事故數該不變');
  });
});
