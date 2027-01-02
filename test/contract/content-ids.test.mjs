import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, report, srcFiles } from '../helpers.mjs';

/*
 * 內容的 id。遊戲照 id 查一則內容、存玩家選過什麼；id 漏寫、寫錯或撞名，遊戲都不報錯。
 *
 *   帶選項的內容都要有 id
 *     帶 opts 的內容每被選一次，events.mjs 的 choiceEvent 都會 remember(state, kind, e.id, idx, …)，
 *     memory.mjs 存成 state.chose[e.id] = idx。id 是 undefined 的那幾則都寫進 state.chose[undefined]、
 *     互相覆蓋，state.ledger 裡那幾筆的 id 也是 undefined。數值不受影響，但是 chose(state, 'xxx') 查不到那幾則：
 *     ADDING-CONTENT 的『讀得到玩家做過什麼』那套 after / echo 的寫法，對那幾則完全失效。
 *   排出去的後續都要有內文
 *     內容用 later() 把一則後續排到幾季之後，到期時 quarter-events.mjs 的 runPending 用那個 id 查 CHAIN_FOLLOWUPS。
 *     查不到就跳過：那一則不會演，畫面上沒有徵兆。
 *   id 不撞名
 *     state.seen 與 state.chose 都不分池子，兩個池子用了同一個 id，讀到的是另一則的紀錄。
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

/*
 * ── 排出去的後續 ──
 *
 * 排一則後續有兩種寫法，兩種都要列出來：
 *   直接呼叫      later(state, 6, 'followup_id', data)，id 是第三個參數
 *   寫在宣告裡    effect({ …, later: { in: 6, id: 'followup_id' } })；一次排好幾則的寫成陣列，一個物件一則
 * 列的是 src/ 原始碼裡的每一處，不是把 fx 跑一次：擲骰才排的後續，跑一次不一定排得到。
 * 原始碼先經過 tools/classify.mjs，字串與註解裡的括號、逗號不算數。
 */

/* open 是一個開括號的位置：它跟它的收括號之間照最外層的逗號切開，回傳每一格的 [開頭, 結尾]。 */
function cellsIn(code, open) {
  const cells = [];
  let depth = 0;
  let from = open + 1;
  for (let i = open; i < code.length; i++) {
    if ('([{'.includes(code[i])) depth++;
    if (')]}'.includes(code[i])) depth--;
    if (depth === 0 || (depth === 1 && code[i] === ',')) {
      if (code.slice(from, i).trim()) cells.push([from, i]);
      from = i + 1;
    }
    if (depth === 0) break;
  }
  return cells;
}

/* 一支檔裡排後續的每一處：where 是檔與行號，how 是哪一種寫法，id 是 id 那一格照原始碼寫的字（字串帶引號）。 */
function scheduledIn(rel) {
  const src = fs.readFileSync(path.join(SRC_DIR, rel), 'utf8');
  const { code, kind } = classify(src);
  const noComments = src.split('').map((ch, i) => (kind[i] === 'm' ? ' ' : ch)).join('');
  const textOf = ([from, to]) => noComments.slice(from, to).trim();
  const whereOf = (at) => 'src/' + rel + ':' + src.slice(0, at).split('\n').length;
  const nextChar = (at) => at + code.slice(at).search(/\S/);
  const rows = [];

  for (const found of code.matchAll(/(?<![\w$])later\s*\(/g)) {
    if (code.slice(0, found.index).trimEnd().endsWith('function')) continue;      // later 自己的宣告
    const third = cellsIn(code, found.index + found[0].length - 1)[2];
    rows.push({ where: whereOf(found.index), how: 'later()', id: third ? textOf(third) : '（沒有第三個參數）' });
  }

  for (const found of code.matchAll(/(?<![\w$.])later\s*:/g)) {
    const value = nextChar(found.index + found[0].length);
    const objects = code[value] === '[' ? cellsIn(code, value).map(([from]) => nextChar(from)) : [value];
    for (const at of objects) {
      const fields = code[at] === '{' ? cellsIn(code, at).map(textOf) : [];
      const id = fields.find((one) => one.startsWith('id:'));
      rows.push({ where: whereOf(at), how: 'later: 欄位', id: id ? id.slice('id:'.length).trim() : '（不是帶 id: 的物件）' });
    }
  }
  return rows;
}

/* events.mjs 的 runVerbs 把 later: 欄位的 id 轉給 later()：那些 id 在寫 later: 的地方已經各列一處，這一處不另外查。 */
const passesOn = ({ where, id }) => where.startsWith('src/events.mjs:') && id === 'one.id';

describe('排出去的後續都要有內文', () => {
  test('later() 排出去的每一個 id，在 CHAIN_FOLLOWUPS 都查得到那一則後續', () => {
    const rows = srcFiles().flatMap(scheduledIn).filter((one) => !passesOn(one));
    for (const how of ['later()', 'later: 欄位']) {
      assert.ok(rows.some((one) => one.how === how), '前提沒成立：src/ 裡一處「' + how + '」都沒列到，列的方法壞了');
    }
    const bad = [];
    for (const { where, id } of rows) {
      const literal = /^['"]([^'"]+)['"]$/.exec(id);
      if (!literal) bad.push(where + '：id 要照字面寫成一個字串，才查得到是哪一則後續：' + id);
      else if (!CHAIN_FOLLOWUPS[literal[1]]) bad.push(where + '：CHAIN_FOLLOWUPS 沒有這個 id：' + literal[1]);
    }
    assert.equal(bad.length, 0, report('排出去的後續查不到內文，到期時不會演，遊戲也不報錯', bad));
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
