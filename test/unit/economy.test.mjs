import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

const { eraInflation, gainDecay, spendInflation, revenueInflation, giftInflation,
        smallSpendInflation, wageInflation, valuation, trainCost, price, recomputeRisk } =
  await import('../../src/derive.mjs');
const { usd } = await import('../../src/core/util.mjs');
const { patronMcap, patronSign, patronQuarter } = await import('../../src/storylines/patron.mjs');

/* 一個固定的參照狀態，讓金額斷言可重現。compute/talent 會影響 spendInflation，
   所以這裡把它們釘死，不要用 makeState 的預設值。估值的營收那一塊讀授權收入的近四季平均（licQ），一起釘死。 */
const at = async (cap, compute, talent = 70) =>
  makeState({ cap, compute, talent, trust: 60, lastRevenue: 3000, revQ: 3000, licQ: 3000 });

describe('eraInflation：前沿的幣值', () => {
  test('eraInflation(5) 正好是 1 —— 整條曲線的定義原點', () => {
    assert.equal(eraInflation(5), 1);
  });

  test('cap 5 以下是平的 —— 開局物價不該低於 2023 的基準', () => {
    assert.equal(eraInflation(0), 1);
    assert.equal(eraInflation(3), 1);
    assert.equal(eraInflation(5), 1);
  });

  test('cap 5 以上嚴格遞增', () => {
    for (let c = 5; c < 100; c += 2) assert.ok(eraInflation(c + 2) > eraInflation(c), `eraInflation 在 ${c} 附近沒有上升`);
  });

  test('整條曲線單調不減', () => {
    for (let c = 0; c < 100; c += 1) assert.ok(eraInflation(c + 1) >= eraInflation(c), `eraInflation 在 ${c} 下降了`);
  });

  test('夾在 0~100，超出範圍不會爆走', () => {
    assert.equal(eraInflation(-50), eraInflation(0));
    assert.equal(eraInflation(500), eraInflation(100));
  });

  test('每十點能力大約貴一個數量級的三分之二（分母 9.5）', () => {
    const r = eraInflation(60) / eraInflation(50);
    assert.ok(r > 2.7 && r < 2.9, `十點能力的倍率是 ${r.toFixed(2)}`);
  });
});

describe('eraInflation 的現實錨點', () => {
  /* 這些數字在 derive.mjs 的註解裡逐條列著。註解會過期，測試不會。 */
  const cases = [
    ['L0  GPT-4 世代', 5, 12, 40, 60],
    ['L1  GPT-4 與 Gemini Ultra 之間', 16, 22, 120, 200],
    ['L5  Amodei 說的 2026 年前後一個模型 $10B', 55, 70, 8_000, 13_000],
    ['L7  一次訓練超過星際之門第一期 $120B', 78, 105, 110_000, 150_000],
  ];
  for (const [name, cap, compute, lo, hi] of cases) {
    test(`${name} → 一次訓練 ${usd(lo)} ~ ${usd(hi)}`, async () => {
      const c = trainCost(await at(cap, compute));
      assert.ok(c >= lo && c <= hi, `cap ${cap} 的訓練成本是 ${usd(c)}，超出 ${usd(lo)}~${usd(hi)}`);
    });
  }

  test('L9 一次擴建超過整個兆元級星際之門計畫', async () => {
    const build = price(await at(96, 145), 25);
    assert.ok(build > 1_000_000, `L9 一次擴建只有 ${usd(build)}，沒有超過 $1T`);
  });

  test('L6 一次擴建落在星際之門第一期（$120B）的量級上', async () => {
    const build = price(await at(68, 88), 25);
    assert.ok(build > 40_000 && build < 120_000, `L6 一次擴建是 ${usd(build)}`);
  });
});

describe('revenueCostRatio：營收對成本的比', () => {
  /* revenueCostRatio 沒有匯出，用 revenueInflation / (BASE*eraInflation) 反解 */
  const revenueCostRatioAt = async (cap) => {
    const state = await at(cap, 40);
    return revenueInflation(state) / (3 * eraInflation(cap));
  };

  test('新創有餘裕（中段最寬）', async () => {
    assert.ok(await revenueCostRatioAt(48) > 1.25, '中段的營收對成本的比應該比 1 大');
  });

  test('前沿很薄 —— 對得上 OpenAI 2025 的量級', async () => {
    const m = await revenueCostRatioAt(92);
    assert.ok(m > 0.45 && m < 0.65, `前沿的 revenueCostRatio 是 ${m.toFixed(2)}`);
  });

  test('從中段到前沿是單調變薄的', async () => {
    let prev = await revenueCostRatioAt(50);
    for (let c = 55; c <= 95; c += 5) {
      const m = await revenueCostRatioAt(c);
      assert.ok(m <= prev + 1e-9, `revenueCostRatio 在 ${c} 反而變寬了`);
      prev = m;
    }
  });
});

describe('spendInflation 與 revenueInflation 掛在同一條紀元曲線上', () => {
  test('兩者都隨能力上升', async () => {
    const lo = await at(20, 40), hi = await at(80, 100);
    assert.ok(spendInflation(hi) > spendInflation(lo));
    assert.ok(revenueInflation(hi) > revenueInflation(lo));
  });

  test('成本的漲幅比營收快 —— 站在前沿只會越來越難', async () => {
    const lo = await at(20, 40), hi = await at(92, 130);
    const costRatio = spendInflation(hi) / spendInflation(lo);
    const valueRatio = revenueInflation(hi) / revenueInflation(lo);
    assert.ok(costRatio > valueRatio, `成本 ×${costRatio.toFixed(0)}、營收 ×${valueRatio.toFixed(0)}`);
  });
});

describe('前沿是無底洞：被動營收到了 L8 就不夠付維運', () => {
  /* economy.mjs 的設計意圖寫在註解裡，這裡把它變成可以失敗的斷言。
     公式跟 tickEconomy 保持一致，改了那裡就要改這裡 —— 這是刻意的耦合。 */
  const ratio = async (cap, compute, talent, stage = 3, trust = 60) => {
    const state = await at(cap, compute, talent);
    state.stage = stage; state.trust = trust;
    const upExp = 0.62 + 0.18 * Math.min(1, Math.max(0, (cap - 40) / 55));
    const upkeep = (3 + compute * 0.42 + talent * 0.045) * 3 * Math.pow(eraInflation(cap), upExp);
    const known = Math.min(1, Math.max(0, stage / 2));
    const passive = (26 * known + 6 * revenueInflation(state)) * (0.5 + trust / 120) * (1 + stage * 0.13);
    return passive / upkeep;
  };

  test('種子期也在失血 —— 沒有產品、沒有人聽過，就不該有被動收入', async () => {
    /*
     * passive 的常數項掛在 stage 上 —— 沒有人在乎你的時候沒有這筆錢。
     * 無條件給的話，開局（stage 0、儀表板上年化營收 $0M）玩家什麼都不做
     * 也每季淨賺 +$19M，而 L0 的營收/維運是 2.66x —— 整條曲線最寬裕的一點。
     * 前沿是無底洞，車庫反而是印鈔機，那是反的。
     */
    assert.ok(await ratio(5, 5, 30, 0, 45) < 1,
      '開局應該是燒錢的');
  });

  test('有了產品與名氣之後才賺得到錢', async () => {
    assert.ok(await ratio(40, 52, 65, 3, 62) > 1.3, '中段應該有得賺');
    assert.ok(await ratio(55, 70, 75, 4, 66) > 1.5);
  });

  test('兩端失血、中段賺錢 —— 曲線是拱形的', async () => {
    const early = await ratio(5, 5, 30, 0, 45);
    const mid = await ratio(55, 70, 75, 4, 66);
    const late = await ratio(96, 145, 95, 6, 70);
    assert.ok(mid > early && mid > late,
      `營收/維運 開局 ${early.toFixed(2)} → 中段 ${mid.toFixed(2)} → 終局 ${late.toFixed(2)}`);
    assert.ok(early < 1 && late < 1, '兩端都應該在失血');
  });

  test('L8 越過 1.0 —— 開始失血', async () => {
    const r = await ratio(88, 125, 95);
    assert.ok(r < 1.05, `L8 的營收/維運是 ${r.toFixed(2)}，還沒開始失血`);
  });

  test('L9 失血更快', async () => {
    const r8 = await ratio(88, 125, 95), r9 = await ratio(96, 145, 95);
    assert.ok(r9 < r8, `L9 (${r9.toFixed(2)}) 應該比 L8 (${r8.toFixed(2)}) 更慘`);
    assert.ok(r9 < 0.85);
  });
});

describe('wageInflation：人的價碼走另一條曲線', () => {
  test('漲得比算力慢很多 —— 人再貴也只是訓練的零頭', async () => {
    const lo = await at(5, 12), hi = await at(96, 145);
    const wageRatio = wageInflation(hi) / wageInflation(lo);
    const trainRatio = trainCost(hi) / trainCost(lo);
    assert.ok(trainRatio / wageRatio > 100,
      `訓練漲 ×${trainRatio.toFixed(0)}、薪水漲 ×${wageRatio.toFixed(0)}，差距不夠`);
  });

  test('終局一個人的年薪仍在人類看得懂的量級（< $100M）', async () => {
    const w = wageInflation(await at(96, 145));
    assert.ok(w < 100, `終局年薪 ${usd(w)}`);
  });

  test('一次訓練永遠買得起好幾個最貴的人', async () => {
    for (const [cap, comp] of [[25, 34], [55, 70], [96, 145]]) {
      const state = await at(cap, comp);
      assert.ok(trainCost(state) > wageInflation(state) * 5, `cap ${cap}：訓練 ${usd(trainCost(state))} vs 年薪 ${usd(wageInflation(state))}`);
    }
  });
});

describe('giftInflation 與 smallSpendInflation 跟漲但打折', () => {
  test('餽贈跟著漲 —— 否則後期整批內容會失去意義', async () => {
    const lo = await at(10, 20), hi = await at(90, 130);
    assert.ok(giftInflation(hi) > giftInflation(lo) * 50);
  });

  test('但漲得比物價慢 —— 你越大，同一筆禮物就越不算什麼', async () => {
    const lo = await at(10, 20), hi = await at(90, 130);
    assert.ok(giftInflation(hi) / giftInflation(lo) < spendInflation(hi) / spendInflation(lo));
  });

  test('零花錢也漲得比物價慢', async () => {
    /*
     * smallSpendInflation 與 giftInflation 誰比誰慢不是原則，只是指數取值的
     * 副產物 —— 兩者各自對應完全不同的東西（小事件選項的代價 vs 一次性餽贈的
     * 價值）。真正要守的是：兩個都得跟漲（後期內容才不會失去意義），
     * 但都得比物價慢（小事不能變成大事）。
     */
    const lo = await at(10, 20), hi = await at(90, 130);
    const petty = smallSpendInflation(hi) / smallSpendInflation(lo);
    const price = spendInflation(hi) / spendInflation(lo);
    assert.ok(petty > 20, `零花錢只漲了 ×${petty.toFixed(1)}，後期會變成零`);
    assert.ok(petty < price, `零花錢 ×${petty.toFixed(0)} 追上了物價 ×${price.toFixed(0)}`);
  });

  test('一個小事件選項在全程都還有份量，但永遠不到一次訓練', async () => {
    /*
     * 這是 smallSpendInflation 真正的工作。「$14M」那種選項換算之後：
     * 開局要你咬牙（九成的訓練錢），到 L9 是零頭但不是零。
     * 指數 0.79 撐的就是這條：0.55 的話 L9 只剩 0.9%，中期之後付錢完全不用想。
     */
    for (const [cap, comp, lo, hi] of [
      [5, 12, 0.6, 1.0], [40, 52, 0.2, 0.6], [96, 145, 0.05, 0.2],
    ]) {
      const state = await at(cap, comp);
      const r = (14 * smallSpendInflation(state)) / trainCost(state);
      assert.ok(r >= lo && r <= hi,
        `cap ${cap}：一個小事件是一次訓練的 ${(r * 100).toFixed(1)}%，期望 ${lo * 100}~${hi * 100}%`);
    }
  });
});

describe('gainDecay：邊際遞減', () => {
  test('永遠是正的、永遠小於等於 1', () => {
    for (let v = 0; v <= 120; v += 5) {
      assert.ok(gainDecay(v) > 0 && gainDecay(v) <= 1, `gainDecay(${v}) = ${gainDecay(v)}`);
    }
  });

  test('嚴格遞減', () => {
    for (let v = 0; v < 100; v += 5) assert.ok(gainDecay(v + 5) < gainDecay(v));
  });

  test('50 之後掉得更快（那一段是刻意加陡的）', () => {
    const before = gainDecay(40) / gainDecay(50);
    const after = gainDecay(60) / gainDecay(70);
    assert.ok(after > before, '50 之後的遞減沒有變陡');
  });
});

/*
 * 風險是衍生值：recomputeRisk 讀能力、對齊與安全債，只寫 state.risk。
 * 量級的區間是設計意圖，開在現值的一半到兩倍（每一點安全債現值 0.90、每一點落差現值 1.35）。
 */
describe('recomputeRisk：風險是落差與安全債算出來的', () => {
  const risk = async (cap, align, debt) => recomputeRisk(await makeState({ cap, align, debt }));

  test('只寫 state.risk，回傳的就是它', async () => {
    const state = await makeState({ cap: 50, align: 38, debt: 25 });
    const rest = () => JSON.stringify({ ...state, risk: null });
    const keep = rest();
    const got = recomputeRisk(state);
    assert.equal(got, state.risk);
    assert.equal(rest(), keep, 'recomputeRisk 動了 risk 以外的欄位');
  });

  test('安全債越多風險越高；落差越大風險越高（沒頂到 100 的那一段嚴格上升）', async () => {
    let prev = -Infinity;
    for (let debt = 0; debt <= 60; debt += 10) {
      const got = await risk(40, 34, debt);
      assert.ok(got > prev, `安全債 ${debt} 的風險 ${got} 沒有比少 10 點的 ${prev} 高`);
      prev = got;
    }
    prev = -Infinity;
    for (let gap = -5; gap <= 40; gap += 5) {
      const got = await risk(50, 50 - gap, 10);
      assert.ok(got > prev, `落差 ${gap} 的風險 ${got} 沒有比小 5 點的 ${prev} 高`);
      prev = got;
    }
  });

  test('量級：每一點安全債 0.45~1.8、每一點落差 0.67~2.7（設計意圖：兩個都是決定出不出事的主項；現值 0.90 / 1.35）', async () => {
    const perDebt = ((await risk(40, 34, 30)) - (await risk(40, 34, 20))) / 10;
    const perGap = ((await risk(50, 30, 10)) - (await risk(50, 40, 10))) / 10;
    assert.ok(perDebt >= 0.45 && perDebt <= 1.8, `每一點安全債讓風險動了 ${perDebt}`);
    assert.ok(perGap >= 0.67 && perGap <= 2.7, `每一點落差讓風險動了 ${perGap}`);
  });

  test('夾在 0~100；對齊超前得再多，也不會一路往下扣', async () => {
    assert.equal(await risk(100, 0, 200), 100);
    assert.equal(await risk(0, 60, 0), 0);
    const [ahead30, ahead60] = [await risk(40, 70, 60), await risk(40, 100, 60)];
    assert.ok(ahead30 > 0, '對齊超前 30 就把風險扣到 0 了，量不出有沒有一路往下扣');
    assert.equal(ahead60, ahead30, '對齊超前 60 比超前 30 的風險低');
  });
});

describe('估值', () => {
  test('隨能力單調上升', async () => {
    let prev = 0;
    for (const cap of [10, 30, 50, 70, 90, 100]) {
      const v = valuation(await at(cap, 40 + cap));
      assert.ok(v > prev, `估值在 cap ${cap} 沒有上升`);
      prev = v;
    }
  });

  test('零營收也有估值 —— 手上那個東西本身值錢', async () => {
    /* 開局那一季窗還空著時估值先算這一季的授權收入，帳上零營收的狀態也帶著營收那一塊；量的是模型本身那一塊：
       營收那一塊跟授權收入的平均成正比，平均加倍多出來的就是它，扣掉之後剩下的是模型本身 */
    const once = valuation(await makeState({ cap: 60, lastRevenue: 0, revQ: 0, licQ: 1e3 }));
    const twice = valuation(await makeState({ cap: 60, lastRevenue: 0, revQ: 0, licQ: 2e3 }));
    assert.ok(once - (twice - once) > 0, '模型本身那一塊不是正的');
  });

  test('倍數隨能力加速上升，不是線性', async () => {
    const v = async (c) => valuation(await at(c, 40 + c));
    const lowSlope = (await v(40)) - (await v(20));
    const highSlope = (await v(90)) - (await v(70));
    assert.ok(highSlope > lowSlope * 5, '高能力段的估值成長沒有加速');
  });
});


/*
 * 磐石集團。
 *
 * 她的市值、簽約金、每季後盾都跟著紀元走，而且全部從同一組函式算出來，
 * 所以畫面上的數字就是帳上的數字。
 */
describe('磐石集團：她的規模要跟著紀元走', () => {
  /* 有真實營收的參照狀態 —— 估值要拿來跟她比，不能用釘死的 $3B 營收。估值讀的是授權收入的平均（licQ）。 */
  const rich = async (cap) => {
    const state = await at(cap, 34 + cap);
    state.lastRevenue = state.revQ = state.licQ = 26 + 6 * revenueInflation(state);
    return state;
  };

  test('市值隨能力單調上升', async () => {
    let prev = 0;
    for (let cap = 40; cap <= 100; cap += 5) {
      const m = patronMcap(await at(cap, 34 + cap));
      assert.ok(m > prev, `市值在 cap ${cap} 沒有上升`);
      prev = m;
    }
  });

  test('第一次可能見到她的時候，正好是四兆 —— 那是這條曲線的錨', async () => {
    const m = patronMcap(await at(40, 74));
    assert.ok(Math.abs(m - 4e6) < 1, `cap 40 的市值是 ${usd(m)}`);
  });

  test('她漲得比前沿慢得多 —— 她賣的是實體，不是算力', async () => {
    const lo = await at(40, 74), hi = await at(96, 130);
    const her = patronMcap(hi) / patronMcap(lo);
    const era = eraInflation(96) / eraInflation(40);
    assert.ok(her > 4 && her < 12, `她只漲了 ${her.toFixed(1)} 倍`);
    assert.ok(era / her > 20, `她跟前沿的差距只有 ${(era / her).toFixed(0)} 倍`);
  });

  test('一開始她遠大於你，到了前沿你已經大過她', async () => {
    const early = await rich(40), late = await rich(96);
    assert.ok(patronMcap(early) > valuation(early) * 10,
      `第一次見面她只有你的 ${(patronMcap(early) / valuation(early)).toFixed(1)} 倍`);
    assert.ok(patronMcap(late) < valuation(late),
      `到了 cap 96 她還是比你大（${usd(patronMcap(late))} vs ${usd(valuation(late))}）`);
  });
});

describe('磐石集團：簽約金在任何紀元都是真的跑道', () => {
  test('全程都還有一次半以上完整訓練的份量', async () => {
    for (let cap = 40; cap <= 100; cap += 4) {
      const state = await at(cap, 34 + cap);
      const runs = patronSign(state) / trainCost(state);
      assert.ok(runs >= 1.5, `cap ${cap} 的簽約金只剩 ${runs.toFixed(2)} 次訓練`);
      assert.ok(runs <= 5.5, `cap ${cap} 的簽約金是 ${runs.toFixed(2)} 次訓練，太多了`);
    }
  });

  /* 量的狀態：能力 40、算力 74（at 的第二個參數）是 4.85 次；同一個能力、算力 5 是 5.67 次（storylines/patron.mjs 簽約金那一段註解寫的那一種） */
  test('第一次觸發的那一段（cap 40）約五次完整訓練', async () => {
    const state = await at(40, 74);
    const runs = patronSign(state) / trainCost(state);
    assert.ok(runs > 4.6 && runs < 5.1, `cap 40 的簽約金是 ${runs.toFixed(2)} 次訓練`);
  });

  test('簽約金與每季後盾走同一條曲線 —— 一個後盾，一條線', async () => {
    for (const cap of [40, 60, 80, 100]) {
      const state = await at(cap, 34 + cap);
      const r = patronSign(state) / patronQuarter(state);
      assert.ok(Math.abs(r - 65 / 38) < 0.01, `cap ${cap} 的比是 ${r.toFixed(3)}`);
    }
  });

  test('每季那一筆到最後還是超過一季的維運 —— 不然「後盾」是假的', async () => {
    for (const cap of [40, 70, 100]) {
      const state = await at(cap, 34 + cap);
      const upExp = 0.62 + 0.18 * Math.min(1, Math.max(0, (cap - 40) / 55));
      const upkeep = (3 + state.compute * 0.42 + state.talent * 0.045) * 3 * Math.pow(eraInflation(cap), upExp);
      assert.ok(patronQuarter(state) > upkeep * 1.5,
        `cap ${cap} 的季度後盾只有維運的 ${(patronQuarter(state) / upkeep).toFixed(2)} 倍`);
    }
  });
});
