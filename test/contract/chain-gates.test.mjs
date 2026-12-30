/*
 * 小事件與連鎖事件的進池條件。
 *
 * minorEvent 與 chainEvent 照 events.mjs 的 inPool 濾池：這一場沒演過、when 成立、能力還沒到 until。
 *
 *   when    內文預設了一個世界狀態；金框把那個狀態改掉之後，那一則不再進池。
 *           datacenter_town 讀 ignition：小鎮那一則講的是園區吃郡裡電網的電，
 *           融合電廠併網的金框演過之後，園區有自己的電源，那一頁講不通
 *   until   能力的上限，掛在小公司規模的故事上：能力到了那個數字的那一季起不進池。
 *           掛的名單與門檻釘在 GATE、UNTIL；同一批手挑、沒掛的八則在 KEEP，照 when 出。
 *           名單或門檻要動，先量閘之後每一則在 900 場裡還出現幾次：窗口窄的掛上去會讀不到
 *
 * 抽籤那一條跑真的 minorEvent／chainEvent（無人值守、固定種子）：池子裡只留一則，
 * 看它在能力 until − 1 抽得到、到 until 抽不到 —— 守的是兩個池子真的讀 inPool，不只是 inPool 自己對。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

enableAuto();                                     // 抽到的那一則由 select() 自己選；要在任何東西載入 util.mjs 之前
await import('../../src/registry.mjs');                       // 擴充包要先併進 MINOR、CHAINS、HISTORICS 與 CHAIN_FOLLOWUPS
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { chainEvent, inPool, minorEvent } = await import('../../src/events.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { PACT_EVENTS, TALK_EVENTS } = await import('../../src/storylines/accord.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { seedRng, unseedRng } = await import('../../src/core/util.mjs');

const find = (id) => CHAINS.find((e) => e.id === id);
const findAny = (id) => [...MINOR, ...CHAINS].find((e) => e.id === id);

/* 能力到 40 的那一季起不再進池的 17 則 */
const UNTIL = 40;
const GATE = ['intern_exploit', 'jailbreak_bounty', 'rival_podcast', 'bench_pr', 'favorable_error', 'lost_middle',
  'nda_clawback', 'deepfake_ceo', 'mirage_debate', 'neighbor_hum', 'backdoor_logs', 'public_redteam', 'four_day',
  'town_water', 'water_hearing', 'dunbar_150', 'oncall_rotation'];
/* 同一批手挑、沒掛的八則：照 when 出，能力沒有上限 */
const KEEP = ['exit_book', 'wiki_pause', 'catchphrase_meme', 'school_ban', 'documentary', 'claims_denial',
  'two_teams_blame', 'maintainer_slop'];
/* 能力以外的條件給足：名單上每一則的 when 在能力 16 以上都成立（mirage_debate 要能力 16 起） */
const FULL = { turn: 40, stage: 4, compute: 400, talent: 100, debt: 20 };

test('datacenter_town：融合電廠併網的金框演過就不進池，沒演過照舊', async () => {
  const town = find('datacenter_town');
  assert.ok(town, 'datacenter_town 不在 CHAINS 裡');

  const state = await makeState({ turn: 9, compute: 17 });
  assert.equal(town.when(state), true, '第 9 季、算力 17、金框沒演過，應該進池');

  state.seen.ignition = true;
  assert.equal(town.when(state), false, '金框演過還進池');

  assert.equal(town.when(await makeState({ turn: 8, compute: 17 })), false, '第 8 季就進池');
  assert.equal(town.when(await makeState({ turn: 9, compute: 16 })), false, '算力 16 就進池');
});

test('掛 until 的恰好是名單上那 17 則、值都是 40；別的池子沒有 until', () => {
  const got = [...MINOR, ...CHAINS].filter((e) => 'until' in e).map((e) => e.id + ' ' + e.until).sort();
  assert.deepEqual(got, GATE.map((id) => id + ' ' + UNTIL).sort());
  /* until 只有 minorEvent 與 chainEvent 讀；掛在別的池子不會生效 */
  const pools = [Object.values(CHAIN_FOLLOWUPS), HISTORICS, PACT_EVENTS, TALK_EVENTS, RIVAL_EVENTS, RIVAL_VISITS];
  const elsewhere = pools.flat().filter((e) => e && typeof e === 'object' && 'until' in e).map((e) => e.id || e.t);
  assert.deepEqual(elsewhere, []);
});

test('inPool：能力 until − 1 進池、到 until 不進池、演過的不進池；沒掛的照 when，能力沒有上限', async () => {
  const bad = [];
  for (const id of GATE) {
    const e = findAny(id);
    if (!e) { bad.push(id + ' 不在小事件與連鎖的池子裡'); continue; }
    const lo = e.until - 1;
    if (!inPool(await makeState({ ...FULL, cap: lo }), e)) bad.push(id + ' 能力 ' + lo + ' 沒進池');
    if (inPool(await makeState({ ...FULL, cap: e.until }), e)) bad.push(id + ' 能力 ' + e.until + ' 還進池');
    const seen = await makeState({ ...FULL, cap: lo });
    seen.seen[id] = true;
    if (inPool(seen, e)) bad.push(id + ' 演過還進池');
  }
  for (const id of KEEP) {
    const e = findAny(id);
    if (!e) { bad.push(id + ' 不在小事件與連鎖的池子裡'); continue; }
    for (const cap of [UNTIL - 1, UNTIL, 95]) {
      if (!inPool(await makeState({ ...FULL, cap }), e)) bad.push(id + ' 能力 ' + cap + ' 沒進池');
    }
    const early = await makeState({ ...FULL, cap: UNTIL, turn: 0, stage: 0 });
    if (inPool(early, e)) bad.push(id + ' when 不成立還進池');
  }
  assert.deepEqual(bad, []);
});

/* 池子裡只留 e 一則（其餘標成演過），能力 cap，跑 run 最多四十次、每次把冷卻歸零；回傳 e 有沒有被抽到 */
async function drawn(run, pool, cd, e, cap) {
  const state = await makeState({ ...FULL, cap });
  for (const x of pool) if (x.id !== e.id) state.seen[x.id] = true;
  for (let i = 0; i < 40 && !state.seen[e.id]; i++) {
    state[cd] = 0;
    await run(state);
  }
  return Boolean(state.seen[e.id]);
}

test('minorEvent 與 chainEvent 照 inPool 抽：能力 until − 1 抽得到、到 until 抽不到', async () => {
  /* 連鎖池沒有掛 until 的那一則；借 datacenter_town 掛一下，跑完拿掉 */
  const town = find('datacenter_town');
  assert.ok(town, 'datacenter_town 不在 CHAINS 裡');
  const cases = [[minorEvent, MINOR, 'minorCd', findAny(GATE[0])], [chainEvent, CHAINS, 'chainCd', town]];
  seedRng(7);
  town.until = UNTIL;
  try {
    for (const [run, pool, cd, e] of cases) {
      assert.equal(await drawn(run, pool, cd, e, UNTIL - 1), true, e.id + '：能力 ' + (UNTIL - 1) + ' 抽不到');
      assert.equal(await drawn(run, pool, cd, e, UNTIL), false, e.id + '：能力 ' + UNTIL + ' 還抽得到');
    }
  } finally {
    delete town.until;
    unseedRng();
  }
});
