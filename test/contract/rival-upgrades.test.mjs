import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 真的升級格（events/rival-events.mjs 的 RIVAL_EVENTS）走過驅動器（rivals.mjs 的 rivalEvent）。
 *
 * 長明的分數是驅動器演格那一刻的領先（玩家能力減長明能力，落後是負的；events/rival-changming.mjs 的 cmLeadNow 現算），
 * 門檻照 THRESH.changming（第三級是 CM_L3_LEAD）；三格各多一道閘，寫在格子的 when：
 *   cm_l1   星際之門第一期本來會來的那一季：turn ≥ SG1_TURN、cap ≥ SG1_CAP、stage ≥ SG1_STAGE（四個開局同一道，不讀 state.stargate）
 *   cm_l2   第二期那一季：stage ≥ SG2_STAGE、turn ≥ SG2_TURN（四個開局同一道，不讀 state.stargate2）
 *   cm_l3   第 35 季以後，而且演格那一刻的領先至少 CM_L3_LEAD（跟分數讀同一個領先）
 * 閘的測試一律把領先擺到 99（長明的能力擺成玩家能力減 99，leadBy）：分數遠過門檻，演不演只看閘。
 * 領先掉回門檻下那一條一季一季改長明的能力，驅動器照它演格那一刻的領先判。
 *
 * 第三級只有按到 accept 那一項才升；按其他任何一項 rel 不動，那一格 seen 了、不再問。
 * 要按到指定的那一項，其餘選項掛上付不起的 cost（optionItems 會把它們灰掉），無人值守只按得到那一項。
 *
 * 演一格會走 choiceEvent 的 select()，所以 enableAuto() 要在任何模組載入之前。
 */
enableAuto();

const { RIVAL_EVENTS } = await import('../../src/events/rival-events.mjs');
const { THRESH, alliedTag, relScore, rivalEvent } = await import('../../src/rivals.mjs');
const { COMPANIES } = await import('../../src/state.mjs');
const { SG1_CAP, SG1_STAGE, SG1_TURN, SG2_STAGE, SG2_TURN } = await import('../../src/storylines/stargate.mjs');

const rel = (over) => ({ helion: 0, changming: 0, aurelian: 0, covenant: 0, ...over });
const CM_POOL = { events: RIVAL_EVENTS.filter((e) => e.co === 'changming'), visits: [] };

/* 只放長明三格的池子跑一季，回傳這一季演了哪一格（沒演是 -）。 */
async function quarter(state) {
  const before = state.ledger.length;
  await rivalEvent(state, CM_POOL);
  return state.ledger.slice(before).map((row) => row.id).join() || '-';
}

/* 把這一刻玩家領先長明多少擺成 lead：長明的能力擺成玩家能力減 lead（lead 大過玩家能力時是負的，只為了擺出分數）。 */
function leadBy(state, lead) {
  state.rivals.find((rival) => rival.key === 'changming').cap = state.cap - lead;
  return state;
}

/* 那一格的副本：第 pick 項以外的選項都掛上付不起的 cost。 */
const pressOnly = (cell, pick) =>
  ({ ...cell, opts: cell.opts.map((opt, idx) => (idx === pick ? opt : { ...opt, cost: 1e15 })) });

/*
 * key 那一家停在第二級、第三級那一格的閘都開著的一場：能力 90、四家各 30（玩家是世界第一、領先長明 60）、
 * 第 40 季；四家的分數都過第三級門檻（Heliacal 估值第三階 85、長明 60、Antecessor 99、Signatory 98）。
 */
async function readyForL3(key) {
  const state = await makeState({
    cap: 90, turn: 40, valTier: 3, osOpen: 99, marks: { open: 32, mend: 16 }, rel: rel({ [key]: 2 }),
  });
  for (const rival of state.rivals) rival.cap = 30;
  return state;
}

describe('長明的門檻與三道閘', () => {
  test('門檻是 20 / 29 / 31', () => {
    assert.deepEqual(THRESH.changming, [20, 29, 31]);
  });

  test('第一級的閘是星際之門第一期那一季：還沒到 SG1_TURN 不演，到了就演（stargate 是假的）', async () => {
    const state = leadBy(await makeState({ turn: SG1_TURN - 1 }), 99);
    assert.equal(await quarter(state), '-', '還沒到第一期那一季（SG1_TURN），不該演');
    state.turn = SG1_TURN;
    assert.equal(await quarter(state), 'cm_l1', '到了第一期那一季，該演第一級那一格');
    assert.equal(state.rel.changming, 1, '演了第一級那一格，等級應該到 1');
    assert.equal(state.stargate, false, '探針壞了：這一條要在沒有星際之門的局裡演');
  });

  test('第二級的閘是第二期那一季：公司地位差一階不演，到了 SG2_STAGE 就演（stargate2 是假的）', async () => {
    const state = leadBy(await makeState({ stage: SG2_STAGE - 1, turn: SG2_TURN, rel: rel({ changming: 1 }) }), 99);
    assert.equal(await quarter(state), '-', '公司地位還差一階，不該演');
    state.stage = SG2_STAGE;
    assert.equal(await quarter(state), 'cm_l2', '公司地位到了 SG2_STAGE，該演第二級那一格');
    assert.equal(state.rel.changming, 2, '演了第二級那一格，等級應該到 2');
    assert.equal(state.stargate2, false, '探針壞了：這一條要在沒有第二期的局裡演');
  });

  test('第一、二級比的是演格那一刻的領先：同一季稍早的領先不算，掉回門檻下不演、爬回來才演；等級不退', async () => {
    const state = await makeState({ cap: 60, turn: SG1_TURN - 1 });
    const changming = state.rivals.find((rival) => rival.key === 'changming');
    /*
     * 一季：季末結算推完對手那一刻領先 early（長明的能力擺成你的能力減 early），同一季後面的事把你的能力推到領先 lead
     * （長明的能力不動），驅動器再演格。回傳演了哪一格；你的能力演完照原樣擺回 60。
     */
    const season = async (lead, early = lead) => {
      state.cap = 60;
      changming.cap = state.cap - early;
      state.cap += lead - early;
      const got = await quarter(state);
      state.cap = 60;
      return got;
    };
    assert.equal(await season(35), '-', '領先 35，還沒到第一期那一季');
    state.turn = SG1_TURN;
    assert.equal(await season(10, 35), '-', '閘開了，季末結算那一刻領先 35，後面你的能力掉了、演格那一刻 10，不到第一級的 20');
    assert.equal(await season(20, 5), 'cm_l1', '季末結算那一刻領先 5，後面你的能力推上來、演格那一刻 20，當季就演');
    assert.equal(state.rel.changming, 1, '演了第一級那一格，等級應該到 1');
    state.stage = SG2_STAGE;
    state.turn = SG2_TURN;
    assert.equal(await season(-15), '-', '演完冷卻第一季');
    assert.equal(relScore(state, 'changming'), -15, '落後長明 15，長明的分數應該是 -15');
    assert.equal(await season(-15), '-', '冷卻第二季');
    assert.equal(state.relCd.changming, 0, '冷卻兩季之後應該是 0');
    assert.equal(await season(-15), '-', '冷卻過了、第二期的閘也開了，落後 15 不到第二級的 29');
    assert.equal(state.rel.changming, 1, '落後了，等級不退');
    assert.equal(await season(30), 'cm_l2', '領先 30 過第二級的 29，演第二級那一格');
  });

  test('四個開局同一道閘：星際之門兩期都是假的，turn / cap / stage 任一項差一格不演，三項都到了就演', async () => {
    const L1 = { turn: SG1_TURN, cap: SG1_CAP, stage: SG1_STAGE };
    const L2 = { stage: SG2_STAGE, turn: SG2_TURN };
    const bad = [];
    for (const { key } of COMPANIES) {
      for (const [gate, lvl, want] of [[L1, 0, 'cm_l1'], [L2, 1, 'cm_l2']]) {
        const probe = async (over) => leadBy(await makeState({ origin: key, stargate: false, stargate2: false,
          stargateDeclined: false, rel: rel({ changming: lvl }), ...gate, ...over }), 99);
        const got = await quarter(await probe({}));
        if (got !== want) bad.push(`${key} ${want} 三項都到了：${got}`);
        for (const field of Object.keys(gate)) {
          const short = await quarter(await probe({ [field]: gate[field] - 1 }));
          if (short !== '-') bad.push(`${key} ${want} 的 ${field} 差一格還是演了：${short}`);
        }
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('第三級讀季數與演格那一刻的領先：第 34 季不演，第 35 季領先 30 不演，領先 31 就演', async () => {
    const state = await makeState({ cap: 80, turn: 34, stargate: true, stargate2: true, rel: rel({ changming: 2 }) });
    const changming = state.rivals.find((rival) => rival.key === 'changming');
    changming.cap = 49;
    assert.equal(await quarter(state), '-', '第 34 季、領先 31：還沒到第 35 季，不該演');
    state.turn = 35;
    changming.cap = 50;
    assert.equal(await quarter(state), '-', '第 35 季、演格那一刻領先 30：不到 31，不該演');
    changming.cap = 49;
    assert.equal(await quarter(state), 'cm_l3', '第 35 季、演格那一刻領先 31：該演第三級那一格');
  });
});

describe('第三級要玩家按「答應」', () => {
  test('四家第三級那一格：按 accept 升到第三級、算已結盟；按其他任何一項 rel 不動、不算已結盟、那一格 seen 了', async () => {
    const bad = [];
    for (const cell of RIVAL_EVENTS.filter((e) => e.lvl === 3)) {
      for (let pick = 0; pick < cell.opts.length; pick++) {
        const state = await readyForL3(cell.co);
        await rivalEvent(state, { events: [pressOnly(cell, pick)], visits: [] });
        const got = [state.rel[cell.co], alliedTag(state), state.seen[cell.id]].map(String).join(' ');
        const want = (pick === cell.accept ? [3, ' · 已結盟', true] : [2, '', true]).map(String).join(' ');
        if (got !== want) bad.push(`${cell.id} 按第 ${pick} 項：${got}，應為 ${want}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  /* 四家都停在第二級、第三級那一格的閘都開著；每一季只演得到一格，先演的那一家升上去之後別家照樣輪得到 */
  test('四家第三級那一格：先走到第三級的那一家不擋別家', async () => {
    const state = await readyForL3('helion');
    state.rel = rel({ helion: 2, changming: 2, aurelian: 2, covenant: 2 });
    const cells = RIVAL_EVENTS.filter((e) => e.lvl === 3);
    const pools = { events: cells.map((cell) => pressOnly(cell, cell.accept)), visits: [] };
    const log = [];
    for (let season = 0; season < 4; season++) {
      const before = state.ledger.length;
      await rivalEvent(state, pools);
      log.push(state.ledger.slice(before).map((row) => row.id).join() || '-');
    }
    assert.deepEqual([...log].sort(), cells.map((cell) => cell.id).sort(), `每一季演一家的第三級格、四家各一次：${log}`);
    assert.deepEqual(state.rel, rel({ helion: 3, changming: 3, aurelian: 3, covenant: 3 }));
    assert.equal(alliedTag(state), ' · 已結盟 ×4');
  });
});
