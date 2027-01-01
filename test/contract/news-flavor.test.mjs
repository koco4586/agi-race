import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 氛圍新聞的資料形狀與抽法。
 *
 * 這一層檢查兩件事：
 *   1. 池子抽得出東西 —— 每一個等級（L0~L10）都要有自己的一撮，
 *      否則 flavorNews() 會掉進「篩完是空的」那一條回退路徑，等級門檻就等於沒有。
 *   2. **每呼叫一次只消耗一次亂數。** 這條最硬：
 *      「抽到重複就重抽」會多消耗亂數，整場的種子位移，平衡的十個數字當場全變。
 *      所以寫法必須是「先濾掉看過的，再 pick 一次」。
 *
 * 文風那七條沒有測試檢查（見 ADDING-CONTENT 的『文風』），這裡只量得出來的部分：
 * 寬度、句號結尾、以「你」開頭的比例。
 *
 *   NF1  四家之間那四則（四家兩兩之間各一則）寫的是現在式：兩家都還在才抽得到，任一家解散就抽不到、
 *        另外兩家解散照抽；不讀開局；t 是字串、L2～L8；連在一起、接在台北那一組前面
 *
 * 規矩「結算句不寫解散的對手的名字」：家在 rival-gone-unnamed.test.mjs，這一支檢查它的是 NF1（那四則是氛圍新聞，跟池子的形狀與抽法放在一起）。
 */

const { FLAVOR, flavorNews } = await import('../../src/events/event-pack-1.mjs');
const { displayWidth, rand, seedRng, unseedRng } = await import('../../src/core/util.mjs');
const { levelOf } = await import('../../src/core/levels.mjs');
const { COMPANIES } = await import('../../src/state.mjs');

const LV_MAX = 10;
const textOf = (f, state) => (typeof f.t === 'function' ? f.t(state) : f.t);

describe('氛圍新聞的資料形狀', () => {
  test('每一則都有合法的等級區間與內文', () => {
    const bad = [];
    for (const [i, f] of FLAVOR.entries()) {
      if (!Array.isArray(f.lv) || f.lv.length !== 2) { bad.push(i + ' 沒有 lv'); continue; }
      const [a, b] = f.lv;
      if (!Number.isInteger(a) || !Number.isInteger(b)) bad.push(i + ' lv 不是整數');
      else if (a < 0 || b > LV_MAX || a > b) bad.push(i + ' lv 是 [' + a + ', ' + b + ']');
      if (typeof f.t !== 'string' && typeof f.t !== 'function') bad.push(i + ' 的 t 不是字串也不是函式');
      if (f.when !== undefined && typeof f.when !== 'function') bad.push(i + ' 的 when 不是函式');
    }
    assert.deepEqual(bad, [], '這幾則的形狀不對：\n  ' + bad.join('\n  '));
  });

  test('池子夠大，而且 L0~L10 每一級都抽得到', () => {
    assert.ok(FLAVOR.length >= 81, `只有 ${FLAVOR.length} 則`);
    const thin = [];
    for (let lv = 0; lv <= LV_MAX; lv++) {
      const n = FLAVOR.filter((f) => lv >= f.lv[0] && lv <= f.lv[1] && !f.when).length;
      if (n < 8) thin.push('L' + lv + ' 只有 ' + n + ' 則');
    }
    assert.deepEqual(thin, [], '這幾級的池子太薄，門檻會退化成沒有門檻：\n  ' + thin.join('\n  '));
  });

  test('至少八則讀得到玩家做過什麼', () => {
    const reads = FLAVOR.filter((f) => f.when);
    assert.ok(reads.length >= 8, `只有 ${reads.length} 則有 when`);
    /* 開源那一格第七對（官方紅隊）讀紅隊做過沒有（memory.mjs 的 rtDone），t 是函式；其餘有 when 的是字串 */
    const readsRt = FLAVOR.slice(-12, -10);
    for (const f of reads) {
      assert.equal(typeof f.t, readsRt.includes(f) ? 'function' : 'string', 'when 那幾則的 t 先寫成字串就好');
    }
  });
});

describe('flavorNews 的抽法', () => {
  test('每呼叫一次只消耗一次亂數', async () => {
    /*
     * 比的是亂數流本身：抽 40 次之後的下一個數，要等於空轉 40 次之後的下一個數。
     * 多消耗一次就對不上 —— 那正是「抽到重複就重抽」會犯的錯。
     */
    const state = await makeState({ cap: 55 });
    seedRng(4242);
    for (let i = 0; i < 40; i++) flavorNews(state, 5);
    const after = rand();
    seedRng(4242);
    for (let i = 0; i < 40; i++) rand();
    const plain = rand();
    unseedRng();
    assert.equal(after, plain, '每次呼叫消耗的亂數不是剛好一次');
  });

  test('抽到的一定落在玩家的等級區間裡', async () => {
    const out = [];
    for (let lv = 0; lv <= LV_MAX; lv++) {
      const state = await makeState({ cap: lv * 10 + 3 });
      seedRng(11 + lv);
      for (let i = 0; i < 40; i++) {
        const txt = flavorNews(state, lv);
        const hit = FLAVOR.find((f) => textOf(f, state) === txt);
        if (hit && !(lv >= hit.lv[0] && lv <= hit.lv[1])) {
          out.push('L' + lv + ' 抽到 [' + hit.lv.join(', ') + ']：' + txt.slice(0, 24));
        }
      }
      unseedRng();
    }
    assert.deepEqual(out.slice(0, 5), [], `${out.length} 次抽到不該出現在那一級的`);
  });

  test('抽過的不再抽，直到那一級見底', async () => {
    const state = await makeState({ cap: 33 });
    const lv = levelOf(33);
    const pool = FLAVOR.filter((f) => lv >= f.lv[0] && lv <= f.lv[1] && !f.when).length;
    assert.ok(pool >= 8, 'L' + lv + ' 的池子只有 ' + pool + ' 則，這條測不出東西');
    seedRng(7);
    const seen = [];
    for (let i = 0; i < pool; i++) seen.push(flavorNews(state, lv));
    unseedRng();
    const dup = seen.length - new Set(seen).size;
    assert.equal(dup, 0, `連抽 ${pool} 次出現 ${dup} 次重複`);
  });

  test('池子見底之後還是抽得出東西，不會回傳 undefined', async () => {
    const state = await makeState({ cap: 95 });
    seedRng(9);
    for (let i = 0; i < FLAVOR.length * 2; i++) {
      const txt = flavorNews(state, 9);
      assert.equal(typeof txt, 'string', '第 ' + (i + 1) + ' 次抽：L9 的池子見底之後回的不是字串，是 ' + typeof txt);
      assert.ok(txt.length > 0, '第 ' + (i + 1) + ' 次抽：L9 的池子見底之後回了空字串');
    }
    unseedRng();
  });
});

describe('氛圍新聞的體例', () => {
  test('每一則都在一行的寬度裡，而且以句號收尾', async () => {
    const state = await makeState({ cap: 60, marks: { open: 99, cover: 99, invite: 99, spend: 99, defer: 99 },
                                    acts: { redteam: 99, deploy: 99 }, chose: { grid_curtail: 0 } });
    const bad = [];
    for (const f of FLAVOR) {
      const t = textOf(f, state);
      if (displayWidth(t) > 84) bad.push(displayWidth(t) + ' 欄　' + t.slice(0, 20));
      if (!/[。」]$/.test(t)) bad.push('沒有以句號收尾：' + t.slice(-12));
    }
    assert.deepEqual(bad.slice(0, 6), [], `${bad.length} 則不合體例`);
  });

  test('鏡頭不在玩家臉上 —— 以「你」開頭的不超過一成', async () => {
    const state = await makeState({ cap: 60 });
    const mine = FLAVOR.filter((f) => textOf(f, state).startsWith('你'));
    assert.ok(mine.length / FLAVOR.length <= 0.10,
      `${mine.length}/${FLAVOR.length} 則以「你」開頭：\n  ` +
      mine.map((f) => textOf(f, state).slice(0, 20)).join('\n  '));
  });
});

describe('四家之間的業界動態', () => {
  /* 那四則各寫哪兩家，照它們在 FLAVOR 裡的先後 */
  const PAIRS = [['aurelian', 'changming'], ['covenant', 'helion'], ['helion', 'aurelian'], ['changming', 'covenant']];

  test('NF1 四家之間那四則：兩家都還在才抽得到、任一家解散就抽不到，不讀開局、L2～L8、接在台北那一組前面', async () => {
    const state = await makeState({ cap: 50 });
    const keys = state.rivals.map((rival) => rival.key);
    const without = (...dead) => ({ ...state, rivals: state.rivals.map((rival) => ({ ...rival, alive: !dead.includes(rival.key) })) });
    const pairNews = FLAVOR.filter((f) => f.when && f.when(state) && keys.some((key) => !f.when(without(key))));
    assert.equal(pairNews.length, PAIRS.length, '讀兩家還在不在的業界動態不是四則');
    for (const [i, [a, b]] of PAIRS.entries()) {
      const f = pairNews[i];
      const where = '第 ' + (i + 1) + ' 則（' + a + '、' + b + '）';
      assert.equal(f.when(without(a)), false, where + '：' + a + ' 解散了還抽得到');
      assert.equal(f.when(without(b)), false, where + '：' + b + ' 解散了還抽得到');
      assert.equal(f.when(without(...keys.filter((key) => key !== a && key !== b))), true, where + '：另外兩家解散就抽不到');
      for (const co of COMPANIES) assert.equal(f.when({ ...state, origin: co.key }), true, where + '：' + co.key + ' 開局抽不到');
      assert.equal(typeof f.t, 'string', where + '：t 要是字串');
      assert.deepEqual(f.lv, [2, 8], where + '：等級區間');
    }
    const at = pairNews.map((f) => FLAVOR.indexOf(f));
    assert.deepEqual(at, at.map((_, k) => at[0] + k), '四則不是連在一起的');
    const taipei = FLAVOR.findIndex((f) => f.when && f.when({ ...state, origin: 'taipei' }) && !f.when(state));
    assert.equal(at[at.length - 1] + 1, taipei, '四則沒有緊接在台北那一組前面');
  });
});
