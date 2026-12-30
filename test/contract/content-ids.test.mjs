import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

/*
 * 內容識別字的合約。
 *
 * 為什麼要有這一條：帶 opts 的內容每被選一次，events.mjs 的 choiceEvent 都會
 * remember(state, kind, e.id, idx, …)，而 memory.mjs 存的是 state.chose[e.id] = idx。
 * id 是 undefined 的時候，那一則就寫進 state.chose[undefined] ——
 * 所有缺 id 的內容共用同一格、互相覆蓋，而且 state.ledger 裡那幾筆的 id 也是 undefined。
 *
 * 真正的損害不是數值，是「沒有人能為那幾則寫回聲」：
 * chose(state, 'xxx') 永遠查不到它們，ADDING-CONTENT 的『讀得到玩家做過什麼』那套
 * after / echo 的寫法對它們完全失效。
 * 而且這件事不會有任何錯誤訊息。
 */

await import('../../src/registry.mjs');                       // 併完擴充包才是遊戲真正跑的那份
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');

const followups = Object.entries(CHAIN_FOLLOWUPS);

describe('帶選項的內容都要有 id', () => {
  test('小事件、連鎖事件、對手的升級格與拜訪格', () => {
    const bad = [...MINOR, ...CHAINS, ...RIVAL_EVENTS, ...RIVAL_VISITS].filter((e) => e.opts && !e.id);
    assert.deepEqual(bad.map((e) => e.t || '(無標題)'), [],
      '缺 id 的那幾則會共用 state.chose[undefined]，而且永遠查不到');
  });

  test('後續事件', () => {
    const bad = followups.filter(([, f]) => f.opts && !f.id).map(([k]) => k).sort();
    assert.deepEqual(bad, [],
      '帶了 opts 卻沒有 id 的後續事件：\n  ' + bad.join('\n  '));
  });

  test('後續事件的 id 要等於它在 CHAIN_FOLLOWUPS 裡的 key', () => {
    /*
     * runPending 是用 key 查表的（CHAIN_FOLLOWUPS[queued.id]），remember 存的卻是 f.id。
     * 兩者不一致的話，later(state, turns, 'a') 排的事件會記成 state.chose['b'] ——
     * 查得到、但查到的是別人。
     */
    const bad = followups.filter(([k, f]) => f.id && f.id !== k)
      .map(([k, f]) => `${k} 的 id 寫成 ${f.id}`);
    assert.deepEqual(bad, []);
  });
});

describe('id 是全域唯一的命名空間', () => {
  test('小事件 / 連鎖 / 後續 / 對手升級 / 對手拜訪五池之間沒有撞名', () => {
    /*
     * state.seen[id] 與 state.chose[id] 都不分池子。撞名的後果是一則事件
     * 讀到另一則的選擇紀錄，或是根本進不了池（被當成已經看過）。
     */
    const seen = new Map();
    const dup = [];
    const put = (pool, id) => {
      if (!id) return;
      if (seen.has(id)) dup.push(`${id}（${seen.get(id)} 與 ${pool}）`);
      else seen.set(id, pool);
    };
    for (const e of MINOR) put('MINOR', e.id);
    for (const e of CHAINS) put('CHAINS', e.id);
    for (const [k] of followups) put('CHAIN_FOLLOWUPS', k);
    for (const e of RIVAL_EVENTS) put('RIVAL_EVENTS', e.id);
    for (const e of RIVAL_VISITS) put('RIVAL_VISITS', e.id);
    assert.deepEqual(dup, []);
    assert.ok(seen.size >= 170, `只掃到 ${seen.size} 個 id，內容池可能沒有接上 registry`);
  });
});
