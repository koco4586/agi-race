import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

/*
 * 「這一局玩的是哪個難度」這件事，在遊戲裡只有一份存活紀錄。
 *
 * newGame(company, diff) 把 diff 當場消費掉：newRivals(diff.agg) 只留下乘完的
 * 係數，newDawn(diff) 只留下乘完的 base，起始資金直接變成 state.money。
 * 三個都沒有留副本，所以 state.diff 沒了就真的查不回來 —— 同樣的終局估值，在
 * 「穩健起步」和「最後六年」底下意思完全不同，少了它結局那一頁讀不出差別。
 *
 * 這裡檢查四件事：state.diff 存得回 DIFFS 的那一筆、結局頁讀得出來、--sim 分得開、
 * 開局選單上四句說明各是那個難度的顏色（穩健亮綠、標準終端預設、軍備亮黃、最後六年亮紅），這四個顏色是設計定的。
 */

const U = await import('../../src/core/util.mjs');
const { C, displayWidth, strip } = U;
await import('../../src/registry.mjs');
const { DIFFS, COMPANY_BY_KEY, newGame, newRivals } = await import('../../src/state.mjs');
const { showEnding } = await import('../../src/endings.mjs');
const { capBegin, capEnd, setNoPause } = await import('../../src/core/term.mjs');
const { diffKeys, tvd } = await import('../../src/sim.mjs');
const { difficultyItems } = await import('../../src/intro.mjs');

setNoPause(true);
const KEYS = Object.keys(DIFFS);
/* 不動錢的開局探針：車庫那一格拿掉起始加成，起始資金就是那個難度的 */
const PLAIN = { ...COMPANY_BY_KEY.garage, fx: () => {} };

function endState(dk) {
  const state = newGame(PLAIN, DIFFS[dk]);
  Object.assign(state, { cap: 88, align: 74, trust: 66, reg: 52, money: 4e4, turn: 47,
    year: 2038, q: 4, incidents: 3, coverups: 1, appeals: 2, stage: 5,
    revQ: 5e3, lastRevenue: 5e3, licQ: 5e3 });
  return state;
}

async function endingPage(dk, key, cols) {
  process.env.COLS = String(cols);
  U.syncW();
  const prev = capBegin();
  await showEnding(endState(dk), key, { rival: 'Heliacal Dynamics' });
  const lines = capEnd(prev);
  delete process.env.COLS;
  U.syncW();
  return lines;
}

describe('這一局玩的是哪個難度', () => {
  test('state.diff 存的是 key，而且查得回 DIFFS 的那一筆', () => {
    for (const k of KEYS) {
      const state = newGame(PLAIN, DIFFS[k]);
      assert.equal(typeof state.diff, 'string',
        'state.diff 存成物件的話，它會跟 DIFFS 分岔 —— 存 key，用 DIFFS[key] 查回來');
      assert.equal(state.diff, k);
      assert.ok(DIFFS[state.diff], `DIFFS 查不到 ${state.diff}`);
      assert.equal(state.money, DIFFS[k].money, '起始資金不是那個難度的');
    }
  });

  test('四個難度真的是四組不同的係數', () => {
    /* 難度只要退化成同一組數字，下面那些對照就全部沒有意義了 */
    const money = KEYS.map((k) => DIFFS[k].money);
    const agg = KEYS.map((k) => DIFFS[k].agg);
    assert.equal(new Set(money).size, KEYS.length, `起始資金有重複：${money}`);
    assert.equal(new Set(agg).size, KEYS.length, `侵略性有重複：${agg}`);
    for (const k of KEYS) {
      const r = newRivals(DIFFS[k].agg);
      assert.ok(r.every((x) => x.agg > 0), `${k} 的對手侵略性壞了`);
    }
  });

  test('結局頁讀得出這一局玩的是哪個難度', async () => {
    const pages = {};
    for (const k of KEYS) {
      const L = await endingPage(k, 'UNITED', 74);
      pages[k] = L.map(strip).join('\n');
      assert.ok(pages[k].includes(DIFFS[k].name),
        `結局頁沒有寫出「${DIFFS[k].name}」—— 那一頁讀不出這一局的難度`);
    }
    /* 不能是四個難度印出同一句話 */
    for (const a of KEYS) for (const b of KEYS) {
      if (a === b) continue;
      assert.ok(!pages[a].includes(DIFFS[b].name),
        `${a} 的結局頁上出現了「${DIFFS[b].name}」`);
    }
  });

  test('難度那一行在最窄的終端下也不超寬', async () => {
    /*
     * screenW 的下限是 44。這一條只檢查難度那一行；整頁與傳奇銘牌不超寬
     * 由 ending-layout.test.mjs 檢查。
     */
    const over = [];
    for (const cols of [46, 62, 74, 98]) {
      for (const k of KEYS) {
        process.env.COLS = String(cols); U.syncW();
        const w = U.screenW;
        delete process.env.COLS; U.syncW();
        for (const l of await endingPage(k, 'UNITED', cols)) {
          const t = strip(l);
          if (t.includes('難度') && displayWidth(t) > w) over.push(`${cols} 欄：${displayWidth(t)} 欄　${t}`);
        }
      }
    }
    assert.deepEqual(over.slice(0, 4), [], `${over.length} 行超寬`);
  });
});

describe('開局的難度選單', () => {
  test('四句說明的顏色：穩健亮綠、標準終端預設、軍備亮黃、最後六年亮紅', () => {
    /*
     * 終端預設色是 C.reset 開頭，不是不帶碼 —— 不帶碼的話，select() 會用外層的
     * C.gray（未選中）或 C.Cyn（選中）把它染掉。
     */
    const want = [['easy', C.Grn, 'C.Grn'], ['normal', C.reset, 'C.reset'],
      ['hard', C.Yel, 'C.Yel'], ['brutal', C.Red, 'C.Red']];
    const items = difficultyItems();
    assert.deepEqual(items.map((it) => it.value), want.map(([k]) => k), '選單的順序或 value 變了');
    items.forEach((it, i) => {
      const [k, head, name] = want[i];
      assert.ok(it.hint.startsWith(head), `${k} 的說明不是 ${name} 開頭`);
      assert.ok(it.hint.endsWith(C.reset), `${k} 的說明結尾沒有 C.reset`);
      assert.equal(it.hint.slice(head.length, it.hint.length - C.reset.length), DIFFS[k].hint,
        `${k} 的說明中間多了或少了東西`);
    });
  });

  test('tone 只准是 C 表的鍵或空字串', () => {
    for (const k of KEYS) {
      const t = DIFFS[k].tone;
      assert.equal(typeof t, 'string', `${k} 的 tone 不是字串`);
      assert.ok(t === '' || Object.hasOwn(C, t), `${k} 的 tone「${t}」不是 C 表的鍵`);
    }
  });
});

describe('--sim 分難度', () => {
  test('diffKeys 解析 --diff 的值', () => {
    assert.deepEqual(diffKeys('all'), KEYS, '--diff all 要四個都跑');
    for (const k of KEYS) assert.deepEqual(diffKeys(k), [k]);
    assert.deepEqual(diffKeys(''), ['normal'], '不給就跑標準');
    assert.deepEqual(diffKeys(undefined), ['normal']);
    assert.deepEqual(diffKeys('沒有這個難度'), ['normal'], '打錯要退回標準，不是爆掉');
  });

  test('分歧度：兩份分佈的總變異距離', () => {
    /*
     * 難度的驗收指標不是勝率，是選擇分佈的分歧度 ——
     * brutal 的玩家跟 normal 的玩家，按下去的東西有多不一樣。
     * 0% 是兩邊一模一樣，100% 是完全不重疊。
     */
    assert.equal(tvd({ a: 3, b: 7 }, { a: 3, b: 7 }), 0, '一樣的分佈要是 0');
    assert.equal(tvd({ a: 30, b: 70 }, { a: 3, b: 7 }), 0, '要先正規化，不看絕對次數');
    assert.equal(tvd({ a: 1 }, { b: 1 }), 100, '完全不重疊要是 100');
    assert.equal(tvd({ a: 1, b: 1 }, { a: 1, c: 1 }), 50);
    assert.equal(tvd({}, { a: 1 }), 0, '空的那一邊沒有資訊，不要報成 100');
    assert.ok(tvd({ a: 5, b: 5 }, { a: 6, b: 4 }) > 0);
  });
});
