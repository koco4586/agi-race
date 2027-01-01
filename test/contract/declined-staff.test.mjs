import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 婉拒過的研究員不會自己進來：主動來信按了婉拒的那一位，Dean 在的時候的人才虹吸抽不到他。
 *
 * 為什麼：婉拒了就不該被別的路不經玩家同意帶進名冊；婉拒只影響自己進來的那一條路，玩家改變心意，招募選單與之後的來信
 * 照舊找得到他。
 *
 * 規矩「婉拒過的研究員不會自己進來」：這一支是家，整支都檢查它。
 *
 *   DS1  主動來信按 2 婉拒：名單上只剩一位 tier 2 的局，婉拒名單上先有另一位；婉拒之後兩位都在 state.declined，
 *        名冊與錢不動
 *   DS2  婉拒過之後：Dean 在的時候的人才虹吸四百個種子抽不到他（沒婉拒過的同一局抽得到；兩局的婉拒名單上都先有
 *        另一位）；招募選單照舊列他（不是灰項），主動來信照舊寫給他、按 1 收得進來
 *
 * 這一檔不能 enableAuto()：主動來信要停在選單上、從外面按鍵（照 info-screens.test.mjs 的 drive）。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { seedRng, unseedRng } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { candidates, hirePage, recruitOffer } = await import('../../src/roster.mjs');
const { tickEconomy } = await import('../../src/economy.mjs');

T.setNoPause(true);

const tick = () => new Promise((done) => setImmediate(done));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const press = (key) => process.stdin.emit('keypress', key, { name: key });

/* 跑 fn；每一次它停在 select() 上就按 key。回傳收到的幀數（照 info-screens.test.mjs） */
async function drive(fn, key) {
  let frames = 0;
  let done = false;
  let error;
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 800 && !done; turn++) {
      await tick();
      if (done || !listening()) continue;
      T.capEnd(null);
      T.capBegin();
      frames++;
      press(key);
      /* 這一鍵把選單按掉了：select() 按掉之前會再畫一次自己，那一次不是下一幀 */
      if (!listening()) {
        T.capEnd(null);
        T.capBegin();
      }
    }
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  if (done) await run;
  assert.equal(error, undefined, String(error && error.stack));
  return frames;
}

const copy = (member) => ({ ...member });
/* 地位、信任與錢都夠主動來信的局 */
const at = () => makeState({ turn: 10, stage: 4, trust: 90, money: 1e9 });
/* 名單上一位 tier 2 的研究員（主動來信 tier 2 起、虹吸 tier 3 以下都抽得到） */
const target = candidates(await at()).find((member) => member.tier === 2);
/* 先放進婉拒名單的另一位（名單上不是空的、也不只他一位） */
const other = candidates(await at()).find((member) => member !== target);
/* 名單上只剩他的局：其餘的候選人都已經在名冊上 */
async function only(over = {}) {
  const state = await at();
  state.staff = candidates(state).filter((member) => member.id !== target.id).map(copy);
  return Object.assign(state, over);
}
const has = (state) => state.staff.some((member) => member.id === target.id);

/* 掃種子跑主動來信、每一次停在選單上按 key，回傳第一個有人來信的局與來信之前的名冊人數與錢 */
async function firstOffer(over, key) {
  for (let seed = 1; seed <= 200; seed++) {
    const state = await only(over);
    const before = { staff: state.staff.length, money: state.money };
    seedRng(seed);
    try {
      if (await drive(() => recruitOffer(state), key)) return { state, before };
    } finally {
      unseedRng();
    }
  }
  return null;
}

describe('婉拒過的研究員不會自己進來', () => {
  test('DS1 主動來信按婉拒：那一位記進婉拒名單，名冊與錢都不動', async () => {
    assert.ok(target, '前提：名單上要有一位 tier 2 的研究員（主動來信 tier 2 起、虹吸 tier 3 以下都抽得到）');
    assert.deepEqual(candidates(await only()).map((member) => member.id), [target.id], '前提：名單上只剩他');
    assert.ok(other, '前提：要有另一位先放進婉拒名單');
    /* 婉拒名單先放另一位：婉拒之後兩位都在（只在名單空的時候記、或整份蓋掉，都會少一位） */
    const declined = await firstOffer({ declined: [other.id] }, '2');
    assert.ok(declined, '兩百個種子都沒有人來信');
    assert.deepEqual([...declined.state.declined].sort(), [other.id, target.id].sort(),
      '婉拒之後 state.declined 不是原來那一位加上他：' + JSON.stringify(declined.state.declined));
    assert.deepEqual({ staff: declined.state.staff.length, money: declined.state.money }, declined.before,
      '婉拒之後名冊的人數或錢動了（前後兩份：人數與錢）');
  });

  test('DS2 婉拒過的那一位：虹吸抽不到他，招募選單與主動來信照舊列得到他', async () => {
    assert.ok(target, '前提：名單上要有一位 tier 2 的研究員（主動來信 tier 2 起、虹吸 tier 3 以下都抽得到）');
    /* Dean 在的時候的人才虹吸：婉拒過的局四百個種子抽不到他，沒婉拒過的同一局抽得到；兩局的婉拒名單上都先有另一位 */
    let open = 0;
    let shut = 0;
    for (let seed = 1; seed <= 400; seed++) {
      for (const list of [[other.id], [other.id, target.id]]) {
        const state = await only({ deanSiphon: true, declined: list.slice(), news: [], log: [] });
        seedRng(seed);
        try { tickEconomy(state); } finally { unseedRng(); }
        if (!has(state)) continue;
        if (list.includes(target.id)) shut++;
        else open++;
      }
    }
    assert.ok(open > 0, '前提：沒婉拒過的局，四百個種子的虹吸都沒抽到他');
    assert.equal(shut, 0, '婉拒過的局，虹吸把他帶進名冊了（四百個種子裡的次數）');

    /* 招募選單照舊列他；主動來信照舊寫給他、按 1 收進來 */
    const item = hirePage(await only({ declined: [other.id, target.id] })).items.find((one) => one.value === target.id);
    assert.ok(item && !item.disabled, '婉拒過的那一位不在招募選單上（或是灰項）');
    const hired = await firstOffer({ declined: [other.id, target.id] }, '1');
    assert.ok(hired, '婉拒過之後兩百個種子都沒有人來信');
    assert.ok(has(hired.state), '婉拒過的那一位又來信、按 1 沒有收進名冊');
  });
});
