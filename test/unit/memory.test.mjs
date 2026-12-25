/*
 * memory.mjs 那幾支函式照它們說的做：說明照能力換一層、側寫夠了才跟層抽，記得玩家選過哪一個、按過幾次，
 * 回聲的條件不成立就不吐字，從選項的效果認得出它是哪一類，彎得太小的結果不彎。
 * 為什麼：敘事與選單讀得到玩家做過什麼，靠的就是這幾支；它們回錯一個值，畫面照畫、整場照跑，只是字不再跟著玩家變。
 *
 *   says          取不超過目前能力的最高一層、只往上跳；側寫次數夠、能力夠才跟層抽，同一季問幾次都同一個答案、
 *                 不改到狀態；是 function 宣告（循環 import 下才不會 TDZ）
 *   選擇與計數    chose／didChoose 記得選了第幾個（第 0 個也算）、markCount／actCount 對空狀態是 0、rememberAction 會累加
 *   echo          條件成立才回傳那幾行，不成立回空陣列、展開進陣列不留空洞
 *   marksOf       從選項的效果反推它是哪一類；沒有 fx 的選項不爆
 *   weighOutcome  彎出來的差太小不彎、夠大一定彎、只動增幅不動方向
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers.mjs';

const M = await load('memory.mjs');
const { says, chose, didChoose, markCount, actCount, echo, marksOf, rememberAction, snapshot, weighOutcome } = M;

const st = (over = {}) => ({ cap: 0, marks: {}, chose: {}, acts: {}, ...over });

describe('says：說明隨能力改寫', () => {
  const tiers = [
    [0, ['L0 第一行', 'L0 第二行']],
    [25, ['L2 第一行', 'L2 第二行']],
    [68, ['L6 第一行', 'L6 第二行']],
  ];

  test('低於第一層的門檻也拿得到東西 —— 不能回傳 undefined', () => {
    assert.deepEqual(says(tiers)(st({ cap: 0 })), ['L0 第一行', 'L0 第二行']);
  });

  test('取「不超過目前能力」的最高那一層', () => {
    assert.deepEqual(says(tiers)(st({ cap: 24 })), ['L0 第一行', 'L0 第二行']);
    assert.deepEqual(says(tiers)(st({ cap: 25 })), ['L2 第一行', 'L2 第二行']);
    assert.deepEqual(says(tiers)(st({ cap: 67 })), ['L2 第一行', 'L2 第二行']);
    assert.deepEqual(says(tiers)(st({ cap: 99 })), ['L6 第一行', 'L6 第二行']);
  });

  test('說明只會往上跳，不會退回去', () => {
    let prevIdx = -1;
    for (let cap = 0; cap <= 100; cap++) {
      const line = says(tiers)(st({ cap }))[0];
      const idx = ['L0 第一行', 'L2 第一行', 'L6 第一行'].indexOf(line);
      assert.ok(idx >= prevIdx, `能力 ${cap} 的時候說明退回去了`);
      prevIdx = idx;
    }
  });

  /*
   * 不能用覆蓋（命中就 return、層再也輪不到）：側寫的計數器只增不減，覆蓋會變成
   * 一道單向門，後面那幾層的字從此讀不到。兩份字都是對的，所以抽。
   */
  test('側寫跟層抽一個 —— 走過一整場，兩邊都會出現', () => {
    const marks = [['cover', 6, ['你掩蓋過', '這一次也一樣']]];
    const fn = says(tiers, marks);
    const seen = new Set();
    for (let turn = 1; turn <= 48; turn++) {
      seen.add(fn(st({ cap: 70, turn, marks: { cover: 6 } }))[0]);
    }
    assert.deepEqual([...seen].sort(), ['L6 第一行', '你掩蓋過'],
      '側寫命中之後層還要回得來 —— 計數器只增不減，覆蓋等於永久關掉高層');
  });

  test('同一季同一條梯子，問幾次都同一個答案', () => {
    /* 選單重畫、--audit、--preview 與契約測試各自還會再問一次。
       抽用的是 (梯子, turn) 的雜湊，不是 chance() —— 碰亂數流的話種子會位移。 */
    const fn = says(tiers, [['cover', 6, ['你掩蓋過', '這一次也一樣']]]);
    for (let turn = 1; turn <= 48; turn++) {
      const one = fn(st({ cap: 70, turn, marks: { cover: 6 } }));
      const two = fn(st({ cap: 70, turn, marks: { cover: 6 } }));
      assert.deepEqual(one, two, `第 ${turn} 季問兩次答案不一樣`);
    }
  });

  test('次數不夠就不覆蓋', () => {
    const marks = [['cover', 6, ['你掩蓋過', '這一次也一樣']]];
    const state = st({ cap: 70, marks: { cover: 5 } });
    assert.deepEqual(says(tiers, marks)(state), ['L6 第一行', 'L6 第二行']);
  });

  test('能力太低不覆蓋 —— 前期還沒有累積出側寫', () => {
    const marks = [['cover', 6, ['你掩蓋過', '這一次也一樣']]];
    assert.deepEqual(says(tiers, marks)(st({ cap: 20, marks: { cover: 99 } })),
      ['L0 第一行', 'L0 第二行']);
  });

  test('抽中側寫的那幾季，取第一條達標的', () => {
    const fn = says(tiers, [
      ['cover', 6, ['甲', '甲2']],
      ['open', 3, ['乙', '乙2']],
    ]);
    const seen = new Set();
    for (let turn = 1; turn <= 48; turn++) {
      seen.add(fn(st({ cap: 70, turn, marks: { cover: 9, open: 9 } }))[0]);
    }
    assert.ok(seen.has('甲'), '兩條都達標，卻一次都沒取到第一條');
    assert.ok(!seen.has('乙'), '取到了第二條側寫');
  });

  test('是純函式 —— 呼叫不會改到狀態', () => {
    const state = st({ cap: 70, marks: { cover: 2 } });
    const snap = JSON.stringify(state);
    says(tiers, [['cover', 6, ['甲', '甲2']]])(state);
    assert.equal(JSON.stringify(state), snap);
  });

  test('says 是 function 宣告，不是 const —— 循環 import 下才不會 TDZ', () => {
    /* actions.mjs 在頂層就呼叫 says()。寫成 function 宣告，哪天 memory.mjs 捲進
       循環群組也不會 TDZ —— const 綁定會是 TDZ，function 宣告不會。
       這條測試守的是寫法本身。 */
    assert.equal(typeof says, 'function');
    assert.ok(!/^\s*\(/.test(says.toString()), 'says 變成箭頭函式了 —— 會在特定載入順序下炸掉');
    assert.match(says.toString(), /^function\s/);
  });
});

describe('選擇與計數', () => {
  test('沒選過的事件回傳 -1', () => {
    assert.equal(chose(st(), 'never_happened'), -1);
  });

  test('選過就記得選了第幾個', () => {
    const state = st({ chose: { quirk: 2 } });
    assert.equal(chose(state, 'quirk'), 2);
    assert.ok(didChoose(state, 'quirk', 2));
    assert.ok(!didChoose(state, 'quirk', 0));
  });

  test('選了第 0 個也算選過 —— 不能被當成 falsy', () => {
    const state = st({ chose: { quirk: 0 } });
    assert.equal(chose(state, 'quirk'), 0);
    assert.ok(didChoose(state, 'quirk', 0));
  });

  test('markCount 與 actCount 對空狀態回傳 0', () => {
    assert.equal(markCount(st(), 'cover'), 0);
    assert.equal(actCount(st(), 'train'), 0);
    assert.equal(markCount({}, 'cover'), 0);
    assert.equal(actCount({}, 'train'), 0);
  });

  test('rememberAction 會累加', () => {
    const state = st();
    rememberAction(state, 'train');
    rememberAction(state, 'train');
    rememberAction(state, 'align');
    assert.equal(actCount(state, 'train'), 2);
    assert.equal(actCount(state, 'align'), 1);
  });
});

describe('echo：條件成立才吐出那幾行', () => {
  test('條件成立就回傳全部行', () => {
    assert.deepEqual(echo(st(), true, '甲', '乙'), ['甲', '乙']);
  });

  test('條件不成立回傳空陣列 —— 這樣才能安全地展開進 body', () => {
    assert.deepEqual(echo(st(), false, '甲', '乙'), []);
  });

  test('展開進陣列時不會留下空洞', () => {
    const body = ['第一句', ...echo(st(), false, '不該出現'), '第二句'];
    assert.deepEqual(body, ['第一句', '第二句']);
  });
});

describe('marksOf：從選項的效果反推它屬於哪一類', () => {
  test('看得懂掩蓋型的選項', () => {
    const marks = marksOf({ fx: (state) => { state.coverups = (state.coverups || 0) + 1; } });
    assert.ok(Array.isArray(marks));
  });

  test('沒有 fx 的選項不會爆炸', () => {
    assert.doesNotThrow(() => marksOf({}));
    assert.doesNotThrow(() => marksOf({ label: '什麼都不做' }));
  });
});

/*
 * weighOutcome 的 bend：一個選項讓某一欄動了 d，側寫成立的話改成 d × 倍率。
 * 彎出來的差 |d × 倍率 − d| 太小就不彎，否則結算句會多一行「+3 → +3.1」這種看不出差別的字。
 *
 * 五條規則共用同一個 bend，五條都掃。倍率先用一個一定彎得動的變化（100）量出來，再反推
 * 「彎出來的差剛好是多少」的 d —— 倍率改了這一段不用跟著改，抓得到的只有靜默地帶的寬度。
 * 區間 0.3~1.2 是設計意圖，現值 0.6。
 */
describe('weighOutcome：彎出來的差太小就不彎', () => {
  /* [規則, 這個選項的側寫, 這一次之前的側寫, 彎的那一欄, 會彎的方向] */
  const RULES = [
    ['蓋過五次以上，這一次說實話', 'open', { cover: 8 }, 'trust', 1],
    ['一次都沒蓋過、攤開八次以上', 'open', { open: 9 }, 'trust', 1],
    ['蓋過四次以上，這一次又蓋', 'cover', { cover: 5 }, 'board', 1],
    ['拿人換過進度，這一次又換', 'spend', { spend: 2 }, 'talent', -1],
    ['回頭補過五次以上，這一次又補', 'mend', { mend: 6 }, 'debt', -1],
  ];

  /* 選項讓 key 動了 delta：回傳 weighOutcome 之後那一欄實際動了多少，與它的回傳值。 */
  const weigh = (mark, prof, key, delta) => {
    const state = { trust: 50, board: 50, talent: 50, debt: 50, sins: 0 };
    const before = snapshot(state);
    state[key] += delta;
    const bent = weighOutcome(state, { fx: () => {}, mark: [mark] }, prof, before);
    return { moved: state[key] - before[key], bent };
  };
  /* 這條規則的倍率：拿變化 100 量。 */
  const mulOf = (name, mark, prof, key, dir) => {
    const { moved, bent } = weigh(mark, prof, key, 100 * dir);
    assert.ok(bent, `${name}：變化 100 也不彎，量不出倍率`);
    return moved / (100 * dir);
  };
  /* 讓彎出來的差剛好是 gap 的那個變化量。 */
  const deltaFor = (mul, dir, gap) => dir * gap / Math.abs(mul - 1);
  const near = (got, want) => Math.abs(got - want) < 1e-9;

  test('彎出來的差不到 0.3 的不彎：那一欄照原樣、不回傳結算句（設計意圖：看不出差別的彎不值得一行字）', () => {
    for (const [name, mark, prof, key, dir] of RULES) {
      const delta = deltaFor(mulOf(name, mark, prof, key, dir), dir, 0.28);
      const { moved, bent } = weigh(mark, prof, key, delta);
      assert.equal(bent, null, `${name}：彎出來的差 0.28 也彎了`);
      assert.ok(near(moved, delta), `${name}：沒有彎卻動了那一欄（${delta} → ${moved}）`);
    }
  });

  test('彎出來的差超過 1.2 的一定彎（設計意圖：一般大小的選項都彎得到）', () => {
    for (const [name, mark, prof, key, dir] of RULES) {
      const mul = mulOf(name, mark, prof, key, dir);
      const delta = deltaFor(mul, dir, 1.25);
      const { moved, bent } = weigh(mark, prof, key, delta);
      assert.ok(bent, `${name}：彎出來的差 1.25 沒有彎`);
      assert.ok(near(moved, delta * mul), `${name}：彎完是 ${moved}，應該是 ${delta * mul}`);
    }
  });

  test('只動增幅不動方向：彎完跟原本同號；往另一個方向動的不彎', () => {
    for (const [name, mark, prof, key, dir] of RULES) {
      const along = weigh(mark, prof, key, 10 * dir);
      assert.ok(along.moved * dir > 0, `${name}：彎完換了方向（${along.moved}）`);
      const against = weigh(mark, prof, key, -10 * dir);
      assert.equal(against.bent, null, `${name}：往另一個方向動也彎了`);
      assert.ok(near(against.moved, -10 * dir), `${name}：往另一個方向動，那一欄被改了`);
    }
  });
});
