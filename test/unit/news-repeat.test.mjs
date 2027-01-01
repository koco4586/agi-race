import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 業界動態的重播，與對手動態的分池。同一句話連印十幾次，它就不再是消息了。
 *
 * 各組檢查一種做法：
 *   起飛警告整場只印一次        一次性旗標
 *   監管那兩句不可以每一季都印  冷卻 + 門檻
 *   每季都會印的那幾句要有變體  變體輪替：自動研究、機櫃通電、起飛的週期句
 *   對手動態：每一家講自己的那一池
 *                               四家各抽自己的那一池；一池分四層，抽 state.rel 那一級的那一層，
 *                               那一層空了才往下退；抽過的不再抽，旗標逐層記
 *   對手解散的那一季            持有第三級、而且 RIVAL_GONE3 有它那一句的家推那一句，其餘推 GONE_NEWS；
 *                               長明不解散，普通一家會解散的那一季它兩句都不推，亂數照樣抽
 *
 * 輪替的索引一律是 state.turn / takeoffQ，**不是 pick()** —— 這幾句每一季
 * 都會挑一次，碰亂數流整場的種子就位移，平衡的十個數字會全部變。
 * 對手動態那一池同理：選層只讀 state.rel、篩子加在 pick() 前面，pick() 自己只准被呼叫一次；
 * 換哪一句解散句也只讀 state.rel。news-flavor.test.mjs 的「每呼叫一次只消耗一次亂數」檢查的是同一件事。
 */

const { strip, rand, seedRng, unseedRng } = await import('../../src/core/util.mjs');
const { publicTick } = await import('../../src/opinion.mjs');
const { GONE_NEWS, rivalNews, tickEconomy, tickRivals } = await import('../../src/economy.mjs');
const { RIVAL_GONE3, RIVAL_NEWS } = await import('../../src/events/rival-events.mjs');
const { newRivals } = await import('../../src/state.mjs');
const { takeoffTick } = await import('../../src/storylines/takeoff.mjs');

const REG_UP = '民意壓力推高了各國的監管力度';
const REG_DOWN = '大眾要求政府「別擋路」';
const isReg = (l) => l.includes(REG_UP) || l.includes(REG_DOWN);

/** 跑 n 季，每季把指定欄位壓回去，回傳這段期間推出來的每一則（已剝色碼）。 */
async function run(n, tick, over, each) {
  const state = await makeState(over);
  const out = [];
  seedRng(31337);
  for (let i = 0; i < n; i++) {
    state.turn = 20 + i;
    if (each) each(state);
    state.news = [];
    tick(state);
    for (const l of state.news) out.push(strip(l));
  }
  unseedRng();
  return out;
}

/*
 * rd 走的是 publicTick 更新過的 mood，而且 `lvl` 讀的是 worldCap ——
 * 對手的能力壓不下去，`Math.max(0, lvl - 5) * 0.45` 會把 rd 推回門檻底下，
 * 那時候量到的就不是冷卻的效果。所以這兩條把對手一起按住。
 */
const holdWorld = (mood) => (state) => {
  state.cap = 40; state.reg = 50; state.mood = mood(state);
  for (const r of state.rivals) r.cap = 20;
};

describe('監管那兩句不可以每一季都印', () => {
  test('方向一直不變的時候，十二季最多印四次', async () => {
    const lines = await run(12, publicTick, { cap: 40, mood: 100, reg: 50 }, holdWorld(() => 100));
    const hits = lines.filter(isReg);
    assert.ok(hits.length <= 4, `十二季印了 ${hits.length} 次：\n  ` + hits.join('\n  '));
    assert.ok(hits.length >= 2, `十二季只印 ${hits.length} 次，冷卻壓過頭了`);
  });

  test('風向反轉的時候立刻印 —— 冷卻期間只有同一個方向不印', async () => {
    const lines = await run(12, publicTick, { cap: 40, mood: 100, reg: 50 },
      holdWorld((state) => (state.turn % 2 ? 100 : 5)));
    const hits = lines.filter(isReg);
    assert.ok(hits.length >= 8, `方向每季都翻，卻只印了 ${hits.length} 次`);
  });
});

describe('每季都會印的那幾句要有變體', () => {
  test('自動研究：二十四季裡至少三種寫法', async () => {
    const lines = await run(24, tickEconomy, { cap: 50, money: 9e5, autoResearch: true, buildQ: 0 },
      (state) => { state.cap = 50; });
    const hits = lines.filter((l) => l.includes('能力 +'));
    assert.ok(hits.length >= 4, `只印了 ${hits.length} 次，樣本太小`);
    const kinds = new Set(hits.map((l) => l.replace(/[0-9.]+$/, '')));
    assert.ok(kinds.size >= 3, `${hits.length} 次只有 ${kinds.size} 種寫法：\n  ` + [...kinds].join('\n  '));
  });

  test('機櫃通電：二十四季裡至少三種寫法', async () => {
    const lines = await run(24, tickEconomy, { cap: 50, money: 9e5, autoResearch: false,
                                               buildQ: 40, buildPer: 2.2 },
      (state) => { state.cap = 50; state.buildQ = 40; });
    const hits = lines.filter((l) => l.includes('算力 +'));
    assert.ok(hits.length >= 4, `只印了 ${hits.length} 次，樣本太小`);
    const kinds = new Set(hits.map((l) => l.replace(/算力 \+.*$/, '')));
    assert.ok(kinds.size >= 3, `${hits.length} 次只有 ${kinds.size} 種寫法：\n  ` + [...kinds].join('\n  '));
  });

  test('起飛的週期句：冷的那一側與熱的那一側各至少三種', async () => {
    const tail = (l) => (l.match(/（[^）]*）$/) || [''])[0];
    for (const [cap, name] of [[72, '冷'], [88, '熱']]) {
      const lines = await run(8, takeoffTick, { cap, takeoff: true, takeoffQ: 0 },
        (state) => { state.cap = cap; });
      const kinds = new Set(lines.filter((l) => l.includes('週期自我改進')).map(tail));
      assert.ok(kinds.size >= 3, `${name}的那一側只有 ${kinds.size} 種：\n  ` + [...kinds].join('\n  '));
    }
  });
});

describe('起飛警告整場只印一次', () => {
  test('窗口裡待六季，那一句只出現一次', async () => {
    const lines = await run(6, tickEconomy, { cap: 62, money: 9e5, autoResearch: false, buildQ: 0 },
      (state) => { state.cap = 62; });
    const hits = lines.filter((l) => l.includes('接近迴圈閉合的那一格'));
    assert.equal(hits.length, 1, `印了 ${hits.length} 次 —— 那個窗口平均五季，重播就變成背景雜訊`);
  });
});

/* 關係等級 0~3，四層的索引。 */
const LEVELS = [0, 1, 2, 3];

/* 「那一級的池」：第 lvl 層；那一層是空的就往下退到最近一個有句子的層。回傳 [實際抽的層, 那一層的句子]。 */
function levelPool(tiers, lvl) {
  let at = lvl;
  while (at > 0 && !(tiers[at] || []).length) at--;
  return [at, tiers[at]];
}

/* 一家對手真的池子在 lvl 那一級抽的那一層。 */
const poolAt = (key, lvl) => levelPool(RIVAL_NEWS[key], lvl)[1];

describe('對手動態：每一家講自己的那一池', () => {
  test('四家的 key 互不重複，恰好是 helion / changming / aurelian / covenant', () => {
    /* key 跟 RIVAL_NEWS 一起改名的時候別條都不會紅，只有這條鎖住 key 本身。 */
    assert.deepEqual(newRivals(1).map((r) => r.key), ['helion', 'changming', 'aurelian', 'covenant']);
  });

  test('四家都查得到自己的池子，也沒有多出來的池子', () => {
    /* 查不到的那家掉到退路上，印的是別家的句子；多出來的那池沒有一家會印，只會混進退路。 */
    const keys = newRivals(1).map((r) => r.key).sort();
    assert.deepEqual(Object.keys(RIVAL_NEWS).sort(), keys, 'RIVAL_NEWS 的鍵跟四家的 key 對不上');
  });

  test('沒有一則是四家都能講的（四層攤平了比）', () => {
    /* 一則四家都能講，等於池子其實只有一個。
       一家的池是四層的陣列，不攤平的話拿來當 Map 鍵的是陣列本身，這條恆真。 */
    const keys = newRivals(1).map((r) => r.key);
    const owners = new Map();
    for (const key of keys) {
      for (const said of new Set(RIVAL_NEWS[key].flat())) owners.set(said, (owners.get(said) || 0) + 1);
    }
    const shared = [...owners].filter(([, count]) => count >= keys.length).map(([said]) => said);
    assert.deepEqual(shared, [], `${shared.length} 則四家都在講：\n  ` + shared.join('\n  '));
  });

  test('每呼叫一次只消耗一次亂數，第零到第三級都是', async () => {
    /* 比的是亂數流本身 —— 抽 40 次之後的下一個數，要等於空轉 40 次之後的下一個數。
       多消耗一次，整場的種子就位移，平衡的十個數字當場全變。 */
    const bad = [];
    for (const lvl of LEVELS) {
      const state = await makeState();
      const rival = state.rivals[0];
      state.rel[rival.key] = lvl;
      seedRng(4242);
      for (let i = 0; i < 40; i++) rivalNews(state, rival);
      const after = rand();
      seedRng(4242);
      for (let i = 0; i < 40; i++) rand();
      const plain = rand();
      unseedRng();
      if (after !== plain) bad.push('第 ' + lvl + ' 級');
    }
    assert.deepEqual(bad, [], '每次呼叫消耗的亂數不是剛好一次：' + bad.join('、'));
  });

  test('抽過的不再抽，直到那一級的池見底', async () => {
    const bad = [];
    for (const lvl of LEVELS) {
      const state = await makeState();
      seedRng(7);
      for (const rival of state.rivals) {
        state.rel[rival.key] = lvl;
        const count = poolAt(rival.key, lvl).length;
        assert.ok(count >= 2, `${rival.name} 第 ${lvl} 級的池只有 ${count} 則，這條測不出東西`);
        const seen = [];
        for (let i = 0; i < count; i++) seen.push(rivalNews(state, rival));
        const kinds = new Set(seen).size;
        if (kinds !== count) bad.push(`${rival.name} 第 ${lvl} 級連抽 ${count} 次只有 ${kinds} 種`);
      }
      unseedRng();
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('一家抽過的不會讓另一家跟著跳過，第零到第三級都是', async () => {
    const bad = [];
    for (const lvl of LEVELS) {
      const state = await makeState();
      const [first, second] = state.rivals;
      state.rel[first.key] = lvl;
      state.rel[second.key] = lvl;
      seedRng(13);
      for (let i = 0; i < poolAt(first.key, lvl).length * 3; i++) rivalNews(state, first);
      const count = poolAt(second.key, lvl).length;
      const seen = [];
      for (let i = 0; i < count; i++) seen.push(rivalNews(state, second));
      unseedRng();
      if (new Set(seen).size !== count) bad.push('第 ' + lvl + ' 級');
    }
    assert.deepEqual(bad, [], '旗標沒有分家 —— 一家抽完，另一家的池子就跟著空了：' + bad.join('、'));
  });

  test('那一級的池見底之後還是抽得出東西，不會回傳 undefined', async () => {
    for (const lvl of LEVELS) {
      const state = await makeState();
      seedRng(9);
      for (const rival of state.rivals) {
        state.rel[rival.key] = lvl;
        for (let i = 0; i < poolAt(rival.key, lvl).length * 4; i++) {
          const txt = rivalNews(state, rival);
          assert.ok(typeof txt === 'string' && txt.length, `${rival.name} 第 ${lvl} 級抽出了空的`);
        }
      }
      unseedRng();
    }
  });

  test('四層各抽得到：四家 × 第零到第三級，每一次都落在那一級的池裡，那一層的每一句都抽得到', async () => {
    const bad = [];
    for (const lvl of LEVELS) {
      const state = await makeState();
      seedRng(17 + lvl);
      for (const rival of state.rivals) {
        state.rel[rival.key] = lvl;
        const pool = poolAt(rival.key, lvl);
        const got = new Set();
        for (let i = 0; i < pool.length * 3; i++) {
          const said = rivalNews(state, rival);
          if (!pool.includes(said)) bad.push(`${rival.name} 第 ${lvl} 級抽到那一級以外的：${said}`);
          got.add(said);
        }
        for (const said of pool) if (!got.has(said)) bad.push(`${rival.name} 第 ${lvl} 級抽不到：${said}`);
      }
      unseedRng();
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('假池：那一層是空的，往下退到最近一個有句子的層，旗標記在實際抽的那一層', async () => {
    /* Heliacal 停在第三級，第三、二層都是空的：退到第一層，不是第零層。查不到 key 的長明拿退路當唯一的一層。 */
    const pools = { helion: [['零甲', '零乙'], ['一甲', '一乙'], [], []] };
    const state = await makeState({ rel: { helion: 3, changming: 2, aurelian: 0, covenant: 0 } });
    const [helion, changming] = state.rivals;
    seedRng(3);
    const got = [rivalNews(state, helion, pools), rivalNews(state, helion, pools)];
    const stray = rivalNews(state, changming, pools);
    unseedRng();
    assert.deepEqual(got.sort(), ['一乙', '一甲'], '第三級空了，抽的不是第一層那兩句');
    assert.deepEqual(Object.keys(state.rivalNewsSeen.helion).sort(), ['L1:0', 'L1:1'], '旗標沒記在實際抽的那一層');
    assert.ok(Object.values(RIVAL_NEWS).flat(2).includes(stray), `查不到 key 的家抽到退路以外的：${stray}`);
    assert.deepEqual(Object.keys(state.rivalNewsSeen.changming).map((flag) => flag.split(':')[0]), ['L0'],
      '退路只有第零層');
  });

  test('去重逐層：第一級那一池抽完，升到第二級，連抽的正好是第二層每一句各一次', async () => {
    const state = await makeState();
    const bad = [];
    seedRng(21);
    for (const rival of state.rivals) {
      state.rel[rival.key] = 1;
      for (let i = 0; i < poolAt(rival.key, 1).length; i++) rivalNews(state, rival);
      state.rel[rival.key] = 2;
      const pool = poolAt(rival.key, 2);
      const got = [];
      for (let i = 0; i < pool.length; i++) got.push(rivalNews(state, rival));
      if (JSON.stringify([...got].sort()) !== JSON.stringify([...pool].sort())) {
        bad.push(`${rival.name} 第二級抽到：\n    ` + got.join('\n    '));
      }
    }
    unseedRng();
    assert.deepEqual(bad, [], '第一級抽過的旗標影響了第二層，第二級沒有每一句各抽一次：\n  ' + bad.join('\n  '));
  });

  test('季度結算推出來的每一則，都在那一家那一級的池裡', async () => {
    /* 池子接錯線的症狀是「還是有新聞，只是印錯家、印錯級」—— 沒有任何東西會當掉。
       四家停在四個不同的等級：tickRivals 沒把 state.rel 接到 rivalNews 的話，至少三家印錯級。 */
    const all = new Set(newRivals(1).flatMap((r) => RIVAL_NEWS[r.key].flat()));
    const rel = { helion: 3, changming: 2, aurelian: 1, covenant: 0 };
    const state = await makeState({ cap: 40, rel: { ...rel } });
    const bad = [];
    let hits = 0;
    seedRng(2026);
    for (let i = 0; i < 60; i++) {
      state.turn = 12 + i;
      state.news = [];
      tickRivals(state);
      for (const line of state.news.map(strip)) {
        const rival = state.rivals.find((each) => line.startsWith(each.name + ' '));
        if (!rival) continue;
        const said = line.slice(rival.name.length + 1);
        if (!all.has(said)) continue;
        hits++;
        if (!poolAt(rival.key, rel[rival.key]).includes(said)) bad.push(line);
      }
    }
    unseedRng();
    assert.ok(hits >= 20, `六十季只推出 ${hits} 則對手動態，這條測不出東西`);
    assert.deepEqual(bad, [], `${bad.length} 則寫到別家或別級池子裡的話：\n  ` + bad.join('\n  '));
  });
});

describe('對手解散的那一季', () => {
  test('RIVAL_GONE3 查表沒有原型，鍵正好是 helion、aurelian、covenant', () => {
    for (const name of ['constructor', 'toString', 'hasOwnProperty']) {
      assert.equal(RIVAL_GONE3[name], undefined, `RIVAL_GONE3.${name} 查到了 Object.prototype 上的東西`);
    }
    assert.deepEqual(Object.keys(RIVAL_GONE3).sort(), ['aurelian', 'covenant', 'helion']);
  });

  /*
   * 只留 key 那一家活著、風險頂到 100、能力壓在解散門檻底下，跑一季 tickRivals；回傳那一季之後的下一個亂數。
   * plain 給了就把那一家的 key 換成它，那一家就走普通一家的路。
   */
  async function dissolve(key, lvl, seed, plain) {
    const state = await makeState({ rel: { helion: 0, changming: 0, aurelian: 0, covenant: 0, [key]: lvl } });
    const rival = state.rivals.find((each) => each.key === key);
    for (const each of state.rivals) each.alive = each === rival;
    Object.assign(rival, { cap: 45, align: 0, debt: 100 });
    if (plain) rival.key = plain;
    state.news = [];
    seedRng(seed);
    tickRivals(state);
    const next = rand();
    unseedRng();
    return { state, rival, next };
  }

  /* 第一個讓 key 那一家停在第二級時解散的種子；plain 同 dissolve。 */
  async function seedFor(key, plain) {
    for (let seed = 1; seed <= 2000; seed++) if (!(await dissolve(key, 2, seed, plain)).rival.alive) return seed;
    return assert.fail(`${key} 兩千個種子都沒有解散，這條測不出東西`);
  }

  test('對手解散的那一季，關係第三級的推它自己那一句，第二級的推 GONE_NEWS', async () => {
    const want = { helion: RIVAL_GONE3.helion, aurelian: RIVAL_GONE3.aurelian, covenant: RIVAL_GONE3.covenant };
    for (const [key, gone3] of Object.entries(want)) {
      assert.ok(typeof gone3 === 'string' && gone3.length, `${key} 第三級解散那一句是空的`);
      const seed = await seedFor(key);
      for (const [lvl, text] of [[2, GONE_NEWS], [3, gone3]]) {
        const { state, rival } = await dissolve(key, lvl, seed);
        assert.equal(rival.alive, false, `${key} 第 ${lvl} 級、種子 ${seed} 沒有解散`);
        assert.equal(strip(state.news.at(-1)), rival.name + ' ' + text, `${key} 第 ${lvl} 級解散推錯了句子`);
        assert.equal(state.rivalLast[key].text, text, `${key} 第 ${lvl} 級解散記進 rivalLast 的不對`);
      }
    }
  });

  test('關係第三級的對手解散那一季，亂數抽得跟第二級解散一樣多', async () => {
    for (const key of ['helion', 'aurelian', 'covenant']) {
      const seed = await seedFor(key);
      const [atTwo, atThree] = [await dissolve(key, 2, seed), await dissolve(key, 3, seed)];
      assert.equal(atThree.next, atTwo.next, `${key}：第三級解散那一季多抽或少抽了亂數`);
    }
  });

  test('長明在關係第三級不解散，兩種解散句都不推', async () => {
    const cmSeed = await seedFor('changming', 'plain');
    const steady = await dissolve('changming', 3, cmSeed);
    assert.equal(steady.rival.alive, true, `長明第三級、種子 ${cmSeed} 解散了`);
    const said = steady.state.news.map(strip);
    for (const text of [GONE_NEWS, ...Object.values(RIVAL_GONE3)]) {
      assert.ok(!said.some((line) => line.endsWith(text)), `長明第三級推了解散句：${text}`);
    }
  });

  test('長明不解散的那一季，亂數抽得跟普通一家解散一樣多', async () => {
    const cmSeed = await seedFor('changming', 'plain');
    const [steady, plain] = [await dissolve('changming', 3, cmSeed), await dissolve('changming', 3, cmSeed, 'plain')];
    assert.equal(steady.next, plain.next, '長明：普通一家會解散的那一季，長明多抽或少抽了亂數');
  });
});
