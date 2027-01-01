import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, makeState, srcFiles } from '../helpers.mjs';

/*
 * 公約要你夠強才推得動、推不動的時候印出卡在哪一樣，以及玩家自己訓練曲線的中段加成。
 *
 * 檢查的是：
 *   R1 門檻    推動全球共管協議的 unlock 要能力等級 ≥ 4（能力 40）：揭露、公信力 38、共管 99 的局，能力 39.9 不開、
 *               40 開；公信力 37 的局能力 40 也不開。揭露頁第一份印「新的行動」那一行跟 unlock 一致
 *   R2 缺什麼  第一份簡報共管推不動時是一行，行動名接缺什麼：公信力不夠是「行動名：」、門檻一句、原來那一句收尾
 *               （不印數字；能力夠不夠都一樣）；公信力夠、能力沒到 L4 是另一句（不空、不是原句、不寫公信力、
 *               數字只有能力等級 L4）；能力到了、共管 100 推不動的局跟公信力不夠同一行。只讀 state、不抽亂數
 *   R3 加成    trainBoost 在能力 20～60 多一段梯形 +0.35（20～30 爬升、30～50 持平、50～60 收掉），其餘照舊；
 *               只讀 state.cap
 *   R4 誰讀    src/ 裡叫 trainBoost( 的只有 actions.mjs（啟動大規模訓練）與 derive.mjs（儀表板的估算 trainEst）各一次：
 *               自動研究、四家對手、曙光計畫不讀加成
 *   推動共管停滯那一季，情境句下面一行印 STALL_WHY 的一格：成功率四項（公信力、跟曙光計畫的接近程度、全球監管、
 *   公司地位）各自除以它的上限，最小的那一項。
 *   R5 挑格    四種局（四項各自最弱）各印它那一格；監管 30、公司地位 2、其餘拉滿的局印監管那一格（照原值比是公司地位
 *               最小，除以上限之後是監管離得最遠）
 *   R6 輪著印  監管那一格兩版：同一局連著停滯，第一次印第一版、第二次印第二版、第三次回到第一版
 *   R7 不抽亂數 同一個狀態跑兩次，印的一樣、亂數流停在同一個位置（領先太多那一支整季只抽擲骰那一顆，
 *               其餘幾支多 fail 池那一顆）
 *   R8 寬度    每一格的每一版都在 80 欄以內
 *   情境句本身（差距太大、你領先的那一支讀哪一句）由 narrator-neutral.test.mjs 的 Z2 檢查。
 *
 * R5～R7 的探針跑的時候把四格暫時換成各自的記號（跑完換回），所以四格的字一樣也分得出印的是哪一格、哪一版；
 * 四格的字不逐字檢查是設計定的。
 * 這幾條只讀 state.log、不畫畫面，這一支不設終端大小。
 *
 * 長明三級門檻與自己來的四位砍半（真人也砍）由既有測試照新值檢查：rival-upgrades.test.mjs 的門檻、people-cap.test.mjs 的
 * C1、C2。
 */

const { displayWidth, rand, seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { ACTION_ACCORD, STALL_WHY } = await import('../../src/storylines/accord.mjs');
const { dawnReportPage } = await import('../../src/storylines/dawn.mjs');
const { clampAll, credibility, trainBoost } = await import('../../src/derive.mjs');

const ACCORD = '推動全球共管協議';
const OPEN = '新的行動：' + ACCORD;
const STALLED = '公信力還不夠，你的聲音不會被聽見。';

/* 國家計畫已經揭露的一局。信任 0、沒有事故，公信力剛好是對齊的一半（info-pages.test.mjs 的探針同一種造法） */
async function revealed(cap, align, accord = 99) {
  const state = await makeState({ cap, align, accord, trust: 0, incidents: 0, coverups: 0, openReports: 0 });
  state.dawn.revealed = true;
  state.dawn.cap = 21;
  clampAll(state);
  return state;
}

/* 第一份簡報的效果行，共管那一段：開著是一行 OPEN；推不動是行動名接缺什麼的一行 */
const accordRows = (state) => {
  const fx = dawnReportPage(state, 1).fx;
  const at = fx.findIndex((line) => line === OPEN || line.startsWith(ACCORD));
  return fx.slice(at);
};

describe('R1 共管協議要能力到 L4 才推得動', () => {
  test('推動全球共管協議，公信力夠而且能力到 L4 才解鎖', async () => {
    for (const [cap, align, open] of [[39.9, 76, false], [40, 76, true], [40, 74, false], [55, 76, true]]) {
      const state = await revealed(cap, align);
      const where = `能力 ${cap}、公信力 ${credibility(state)}`;
      assert.equal(ACTION_ACCORD.unlock(state), open, where + '：unlock 不對');
    }
  });

  test('曙光計畫第一份簡報，推得動全球共管協議時才印「新的行動」那一行', async () => {
    for (const [cap, align, open] of [[39.9, 76, false], [40, 76, true], [40, 74, false], [55, 76, true]]) {
      const state = await revealed(cap, align);
      const where = `能力 ${cap}、公信力 ${credibility(state)}`;
      assert.equal(accordRows(state)[0] === OPEN, open, where + '：揭露頁跟 unlock 對不上');
    }
  });
});

describe('R2 揭露頁共管推不動那一行寫缺什麼', () => {
  test('曙光計畫第一份簡報：全球共管協議推不動時只印一行，寫著缺的是公信力還是能力', async () => {
    const short = accordRows(await revealed(39, 74));
    assert.equal(short.length, 1, '公信力 37、能力 39：共管那一段不是一行：' + JSON.stringify(short));
    const gate = short[0].slice(ACCORD.length);
    assert.ok(gate.startsWith('：') && gate.endsWith(STALLED) && gate.length > 1 + STALLED.length,
      '缺公信力的局不是「行動名：門檻一句」接原句：' + short[0]);
    assert.ok(!/[0-9０-９]/.test(gate), '缺公信力的那一行印了數字：' + short[0]);
    assert.deepEqual(accordRows(await revealed(40, 74)), short, '公信力 37、能力 40：共管那一行跟公信力 37、能力 39 那一局不是同一行');
    assert.deepEqual(accordRows(await revealed(40, 76, 100)), short, '公信力 38、能力 40、共管 100：共管那一行跟公信力不夠那一局不是同一行');
    const weak = await revealed(39, 76);
    const rows = accordRows(weak);
    assert.equal(rows.length, 1, '公信力 38、能力 39：共管那一段不是一行：' + JSON.stringify(rows));
    const need = rows[0].slice(ACCORD.length);
    assert.ok(rows[0].startsWith(ACCORD) && need.length > 0, '缺能力的局沒有在行動名後面接缺什麼：' + rows[0]);
    assert.ok(!need.includes(STALLED), '缺能力的局印了原句：' + rows[0]);
    assert.ok(!need.includes('公信力'), '缺能力的那一句寫了公信力：' + rows[0]);
    assert.ok(!/[0-9０-９]/.test(need.split('L4').join('')), '缺能力的那一句印了能力等級以外的數字：' + rows[0]);
    for (const cap of [20, 30, 39.9]) {
      assert.deepEqual(accordRows(await revealed(cap, 76)), rows, `能力 ${cap}：同一種局印的不是同一句`);
    }
  });

  test('不寫 state、不抽亂數', async () => {
    for (const [cap, align] of [[39, 74], [39, 76], [40, 76]]) {
      const state = await revealed(cap, align);
      const before = JSON.stringify(state);
      seedRng(7);
      const expected = rand();
      seedRng(7);
      dawnReportPage(state, 1);
      const got = rand();
      unseedRng();
      assert.equal(got, expected, `能力 ${cap}、對齊 ${align}：抽了亂數`);
      assert.equal(JSON.stringify(state), before, `能力 ${cap}、對齊 ${align}：動到了 state`);
    }
  });
});

describe('R3 訓練曲線的中段加成', () => {
  test('能力 20～60 多一段梯形 +0.35，其餘照舊；只讀 state.cap', () => {
    const TABLE = [[0, 1.72], [10, 1.42], [20, 1.12], [22, 1.13], [24, 1.14], [25, 1.175], [30, 1.35], [40, 1.35],
      [50, 1.35], [55, 1.175], [59, 1.035], [60, 1], [70, 1], [100, 1]];
    for (const [cap, want] of TABLE) {
      assert.equal(Math.round(trainBoost({ cap }) * 1e6) / 1e6, want, `能力 ${cap}：訓練曲線（trainBoost）不是 ${want}`);
    }
  });
});

describe('R4 只有玩家的訓練讀加成', () => {
  test('src/ 裡叫 trainBoost( 的只有 actions.mjs 與 derive.mjs 各一次', () => {
    const hits = srcFiles().flatMap((f) => {
      const n = fs.readFileSync(path.join(SRC_DIR, f), 'utf8').split('trainBoost(').length - 1;
      return n ? [f + ' ' + n + ' 次'] : [];
    });
    assert.deepEqual(hits, ['actions.mjs 1 次', 'derive.mjs 1 次'],
      'src/ 裡叫 trainBoost( 的地方不是只有啟動大規模訓練與儀表板的估算各一次：' + hits.join('、'));
  });
});

/* ── 推動共管停滯那一季，情境句下面那一行（R5～R8）── */

/* 探針的狀態：那一場推一次共管要的錢、進度 30（框架草案）、沒有事故 */
async function probe(over, dawnCap) {
  const state = await makeState({ money: 1e9, accord: 30, turn: 30, incidents: 0, coverups: 0, ...over });
  state.dawn.revealed = true;
  state.dawn.cap = dawnCap;
  return state;
}

/* 在 state 上用 seed 那一顆種子推一次共管：那一季的 log（去色碼、去頭尾空白）、停滯那一行在第幾行、這一季抽了幾顆亂數 */
async function pushOnce(state, seed) {
  state.log = [];
  seedRng(seed);
  let next;
  try {
    await ACTION_ACCORD.run(state);
    next = rand();
  } finally { unseedRng(); }
  seedRng(seed);
  const stream = Array.from({ length: 12 }, () => rand());
  unseedRng();
  const rows = state.log.map((line) => strip(line).trim());
  return { rows, at: rows.findIndex((row) => row.includes('停滯')), drew: stream.indexOf(next) };
}

/* 四種局：[最弱的那一項, 狀態, 曙光的能力, 是不是領先太多那一支] */
const full = { trust: 100, align: 100, reg: 100, stage: 6 };
const probes = [
  ['cred', { ...full, cap: 60, trust: 0, align: 0 }, 60, false],
  ['parity', { ...full, cap: 80 }, 10, true],
  ['reg', { ...full, cap: 60, reg: 0 }, 60, false],
  ['stage', { ...full, cap: 60, stage: 0 }, 60, false],
];
/* 兩項都不夠的局：監管 30（30 / 450，是上限的 0.30）、公司地位 2（2 × 0.022，是上限的 0.33）。照原值比挑到公司地位 */
const mixed = ['reg', { ...full, cap: 60, reg: 30, stage: 2 }, 60, false];

/* 那一格第幾版的記號；跑 fn 的時候四格的字換成記號，跑完換回 */
const tag = (key, i) => '〔' + key + '-' + (i + 1) + '〕';
async function tagged(fn) {
  const words = STALL_WHY.map((one) => one.lines);
  STALL_WHY.forEach((one) => { one.lines = one.lines.map((_, i) => tag(one.key, i)); });
  try { return await fn(); } finally {
    STALL_WHY.forEach((one, i) => { one.lines = words[i]; });
  }
}

/* 那一種局第一顆推不動的種子（最多試兩百顆） */
async function stallSeed(key, over, dawnCap) {
  let seed = 1;
  while (seed <= 200 && (await pushOnce(await probe(over, dawnCap), seed)).at < 0) seed++;
  assert.ok(seed <= 200, key + '：兩百顆種子都推得動，探針沒有走到停滯那一支');
  return seed;
}

describe('推動共管停滯那一季：情境句下面一行印出卡在哪一樣', () => {
  test('R5 四項各自除以上限、離上限最遠的那一項印它那一格：四種局與兩項都不夠的局各印各的', async () => {
    assert.deepEqual(STALL_WHY.map((one) => one.key), ['cred', 'parity', 'reg', 'stage'], 'STALL_WHY 的四格不是成功率那四項的順序');
    await tagged(async () => {
      for (const [key, over, dawnCap] of probes) {
        const first = await pushOnce(await probe(over, dawnCap), await stallSeed(key, over, dawnCap));
        assert.equal(first.rows[first.at + 2], tag(key, 0), key + ' 最弱：情境句下面印的不是那一格：' + first.rows[first.at + 2]);
      }
      const [key, over, dawnCap] = mixed;
      const both = await pushOnce(await probe(over, dawnCap), await stallSeed('監管 30、公司地位 2', over, dawnCap));
      assert.equal(both.rows[both.at + 2], tag(key, 0),
        '監管 30、公司地位 2：除以上限之後監管離得最遠，情境句下面印的不是監管那一格：' + both.rows[both.at + 2]);
    });
  });

  test('R6 監管那一格兩版：同一局連著停滯三次，印第一版、第二版、再回到第一版', async () => {
    assert.deepEqual(STALL_WHY.map((one) => one.lines.length), [1, 1, 2, 1], '監管那一格不是兩版、其餘不是一版');
    /* 每一次之前把進度放回 30，免得推到 100 跳出簽署頁 */
    const said = await tagged(async () => {
      const game = await probe(probes[2][1], 60);
      const out = [];
      for (let seed = 1; seed <= 400 && out.length < 3; seed++) {
        game.accord = 30;
        const one = await pushOnce(game, seed);
        if (one.at >= 0) out.push(one.rows[one.at + 2]);
      }
      return out;
    });
    assert.equal(said[0], tag('reg', 0), '探針沒挑到監管那一格（挑格由 R5 檢查）：第一次印的是 ' + said[0]);
    assert.deepEqual(said, [tag('reg', 0), tag('reg', 1), tag('reg', 0)], '監管那一格同一局連著印，不是兩版輪著：' + said.join('、'));
  });

  test('R7 挑那一格不抽亂數：同一個狀態跑兩次，印的一樣、亂數流停在同一個位置', async () => {
    await tagged(async () => {
      for (const [key, over, dawnCap, lead] of probes) {
        const seed = await stallSeed(key, over, dawnCap);
        const first = await pushOnce(await probe(over, dawnCap), seed);
        const again = await pushOnce(await probe(over, dawnCap), seed);
        assert.deepEqual(again.rows, first.rows, key + '：同一個狀態跑兩次印的不一樣');
        assert.equal(again.drew, first.drew, key + '：同一個狀態跑兩次，亂數流停的位置不一樣');
        assert.equal(first.drew, lead ? 1 : 2, key + '：這一季抽了 ' + first.drew + ' 顆亂數，要 ' + (lead ? 1 : 2)
          + ' 顆（領先太多那一支 1 顆、其餘 2 顆）');
      }
    });
  });

  test('R8 每一格的每一版都在 80 欄以內', () => {
    for (const one of STALL_WHY) {
      one.lines.forEach((line, i) => {
        assert.ok(line && displayWidth(line) <= 80, one.key + ' 第 ' + (i + 1) + ' 版 ' + displayWidth(line || '') + ' 欄（上限 80）');
      });
    }
  });
});
