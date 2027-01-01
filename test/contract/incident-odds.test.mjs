import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 玩家的事故機率（economy.mjs 的 rollPlayerIncident）的形狀。
 *
 * 機率沒有匯出、擲中就直接演事故，所以從結果讀：固定種子跑三百次，數擲中幾次
 * （回傳值不是 null，或 incidents 動了 —— fireIncident 一進去就 incidents++；近失與善意抵銷掉的也算擲中）。
 *
 *   零風險零事故    risk 0 一次都不出
 *   高風險會出事    risk 100 的出事率落在設計區間 0.25~0.6（量到 0.397）：不能零事故，也不能每季出事
 *   曲線是凸的      risk 100 的出事率至少是 risk 50 的 2.5 倍（量到 0.397 對 0.123；線性的話只有 2 倍）
 *   部署那一季更高  deployedThisQ 讓機率往上（risk 60 量到 0.203 對 0.163），而且擲完旗標歸零
 *   安全技術壓低    safetyTech 6 比 0 低（risk 100 量到 0.213 對 0.397）
 *
 * 上游改了 fireIncident 的亂數消耗，比例會在區間裡漂；漂出區間就是事故那一段真的變了。
 * 這一檔要 enableAuto()：fireIncident 會演一頁、問一次處理方式，無人值守下自己選。
 */
enableAuto();

await import('../../src/registry.mjs');
const { rollPlayerIncident } = await import('../../src/economy.mjs');
const { seedRng, unseedRng } = await import('../../src/core/util.mjs');

/* 固定種子 11 跑 n 次，回傳擲中的比例。 */
async function rate(over, n = 300) {
  let hit = 0;
  seedRng(11);
  try {
    for (let run = 0; run < n; run++) {
      const state = await makeState({ cap: 40, incidents: 0, coverups: 0, ...over });
      state.graceShield = false;
      state.warned = true;
      const before = state.incidents;
      const end = await rollPlayerIncident(state);
      if (end || state.incidents > before) hit++;
    }
  } finally { unseedRng(); }
  return hit / n;
}

describe('玩家事故機率', () => {
  test('risk 0 一次事故都不出', async () => {
    assert.equal(await rate({ risk: 0 }), 0);
  });

  test('risk 100 的出事率：不能零事故，也不能每一季都出事', async () => {
    const high = await rate({ risk: 100 });
    assert.ok(high >= 0.25 && high <= 0.6, `risk 100 的出事率是 ${high}，設計區間 0.25~0.6`);
  });

  test('risk 越高，事故機率加速往上：risk 100 至少是 risk 50 的 2.5 倍', async () => {
    const high = await rate({ risk: 100 });
    const mid = await rate({ risk: 50 });
    assert.ok(high >= mid * 2.5, `risk 100 是 ${high}、risk 50 是 ${mid}，不到 2.5 倍`);
  });

  test('部署那一季機率更高，擲完旗標歸零；安全技術壓低機率', async () => {
    const plain = await rate({ risk: 60 });
    const deployed = await rate({ risk: 60, deployedThisQ: true });
    assert.ok(deployed > plain, `部署 ${deployed} 沒有高過不部署 ${plain}`);
    const state = await makeState({ risk: 60, deployedThisQ: true });
    seedRng(11);
    try { await rollPlayerIncident(state); } finally { unseedRng(); }
    assert.equal(state.deployedThisQ, false, '擲完之後部署的旗標沒有歸零');
    const safe = await rate({ risk: 100, safetyTech: 6 });
    const raw = await rate({ risk: 100, safetyTech: 0 });
    assert.ok(safe < raw, `安全技術 6 的出事率 ${safe} 沒有低過 0 的 ${raw}`);
  });
});
