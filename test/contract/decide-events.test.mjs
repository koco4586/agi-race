import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, fixTerm, makeState } from '../helpers.mjs';

/*
 * 決定型抉擇（events.mjs 的 decideEvent）：
 * 舊廠來信、維也納那個機構、重現計畫、疫情第三十天那封信四則，內文到要你決定的那裡為止，
 * 選了演那一項的結果頁。
 *
 *   D1  無人值守走第一項：同一顆種子、同一個 state，走 decideEvent 的那一份跟拿掉 decide 的那一份（runPending、
 *       checkHistorics 原本那一支，就是改前的路）跑完之後，state（decided 以外）與之後的亂數逐位元相同；
 *       資金正常與剛好掉到緊急融資地板以下兩種錢各跑一次；decided 記 0
 *   D2  每一項的效果照下面 WANT 那張表：第一項跟原本那一支一樣，第二、三項照表上的數（其餘欄位不動）；疫苗那封信的回信
 *       是第一項那一份施加、另外扣收緊序列篩查的錢（vaccineReply）；結果頁的內文是那一項的 after、效果行是那一項的結算句；
 *       decided 記那一項；選單的項數與兩行說明（說明不跟抉擇頁內文同一句）；選單上錢那一欄是那一項真正扣的當期價碼
 *       （就是結果頁效果行那一筆；回信那一項量的是比第一項多花的那一筆），不扣錢的印「無成本」
 *   D3  開源那一格的維也納第一項說明讀 censusFirst／censusList（第二行接通用版同一個句尾）；這一格那張表普查那幾鍵
 *       逐字是下面 HZ_FIRST、HZ_LIST、HZ_PAGE 寫死的五句（說明兩句、第一項結果頁三句）；
 *       表上另外只有 ignition 那一則的 siteLine、ignitionTl，D3 只核這兩鍵在、是字串
 *       （origin-words 檢查這兩鍵的讀法與形狀，不檢查字面）；其餘三格讀自己的表、查不到讀通用版；
 *       那幾句搬出內文，抉擇頁的內文不再有
 *   VX  疫苗那封信：兩項；第一項的施加等於原本那一支（同一顆種子，state 與之後的亂數逐位元相同）；第一項的結果頁
 *       印抽屜那一句、第二項不印；回信那一段回聲搬出內文、只在第二項的結果頁（「唯一一家」不再出現）；
 *       五季後的連鎖 hist_biosec 的內文照 state.decided.thirtyDays 讀兩版（只差最後一行之前那一行；沒記的局讀抽屜那一版），
 *       回過信的那一版信任 -2、安全債 +2，其餘照原數；選了第二項之後，連鎖讀到的就是回信那一版
 *
 * 這一檔 enableAuto()：D1 量的是無人值守那一支（select 照 policy 挑、不抽亂數）。
 */

enableAuto();                       // 必須早於任何 src 的 import
fixTerm(200, 60);
const U = await import('../../src/core/util.mjs');
const { rand, seedRng, strip, syncW, unseedRng, usd } = U;
syncW();
await import('../../src/registry.mjs');
const { decideApply, decideItems, decideStory } = await import('../../src/events.mjs');
const { runPending } = await import('../../src/quarter-events.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { HISTORICS, HISTORIC_ORIGIN_WORDS, checkHistorics } = await import('../../src/historics/historics-1.mjs');
const { bodyOf, eventLines } = await import('../../src/screens.mjs');
const { giftInflation, trainCost } = await import('../../src/derive.mjs');

/* 開源那一格那張表普查那五句都是作者定的：兩句是第一項的說明，三句在第一項的結果頁裡。
   這五句不在快照裡：逐字寫死在這裡，由 D3 逐字比 */
const HZ_FIRST = '申報要填的那幾欄，你們每一份技術報告的附錄裡都寫過。';
const HZ_LIST = '第一份名單上要是一家開源的都沒有，';
const HZ_PAGE = {
  censusTop: '　　另有一套模型不在任何一座機房裡，它跑在數不清的個人電腦上。',
  censusYou: '那是你們放出去的。',
  censusWatch: '查核員有權讀機櫃層級的紀錄。那些個人電腦，沒有機櫃。',
};

/* 四則：[id, 入口, 選項數]；入口是 '後續'（runPending）或 '金框'（checkHistorics） */
const CENSUS = HISTORICS.find((one) => one.id === 'computeCensus');
const VACCINE = HISTORICS.find((one) => one.id === 'thirtyDays');
const GOLD = new Set(['computeCensus', 'thirtyDays']);
const EVENTS = [['hist2_old_plants', '後續', 2], ['computeCensus', '金框', 2], ['hist2_rebuild', '後續', 3],
  ['thirtyDays', '金框', 2]];
const eventOf = (id) => (GOLD.has(id) ? HISTORICS.find((one) => one.id === id) : CHAIN_FOLLOWUPS[id]);

/*
 * 第二、三項各欄的差，這些數是作者定的數；'same' 是跟第一項同一個量（重現計畫掛名：資金照付、對齊照加）。
 * EXTRA 是疫苗那封信的回信：每一欄跟第一項同一份施加，另外扣那一項的錢（cost 照金框的 giftInflation 換算）
 */
const EXTRA = 'first-plus-cost';
const WANT = {
  hist2_old_plants: [null, { trust: -4, mood: -3, board: 3, reg: 3 }],
  computeCensus: [null, { trust: -4, reg: 6, board: 3 }],
  hist2_rebuild: [null, { trust: 5, talent: 7, mood: 2, money: 'same', align: 'same' }, { talent: -3, trust: -3 }],
  thirtyDays: [null, EXTRA],
};
const FIELDS = ['money', 'trust', 'mood', 'board', 'reg', 'talent', 'align', 'cap', 'compute', 'debt', 'accord', 'pact'];

/* 那一則會被演出來的狀態：數值都在中段，夾不到；維也納那一則的條件成立、名單上只有它 */
async function stateFor(id, over = {}) {
  const state = await makeState({ cap: 50, money: 1e6, trust: 50, mood: 50, board: 50, reg: 60, talent: 50, align: 40,
    accord: 40, stage: 3, turn: 20, ...over });
  state.seen.histRoster = '|' + (GOLD.has(id) ? id : 'computeCensus') + '|';
  if (!GOLD.has(id)) state.pending = [{ at: state.turn, id, data: {} }];
  return state;
}

/*
 * 跑那一則的入口（後續 runPending、金框 checkHistorics），decide 為假時換成拿掉 decide 的同一則（改前的路）。
 * 金框那一則的機率暫時換成 1（兩份各抽一次 chance，一樣多）。回傳跑完的 state 與之後的下一個亂數。
 */
async function play(id, state, decide, seed) {
  const was = eventOf(id);
  const at = HISTORICS.indexOf(was);
  const swap = { ...was, decide: decide ? was.decide : undefined, ...(GOLD.has(id) ? { p: 1 } : {}) };
  if (GOLD.has(id)) HISTORICS[at] = swap;
  else CHAIN_FOLLOWUPS[id] = swap;
  seedRng(seed);
  try {
    if (GOLD.has(id)) await checkHistorics(state);
    else await runPending(state);
    return { state, next: rand() };
  } finally {
    unseedRng();
    if (GOLD.has(id)) HISTORICS[at] = was;
    else CHAIN_FOLLOWUPS[id] = was;
  }
}

/* 拿掉 decided 的整份 state（逐位元比） */
const bare = (state) => { const copy = JSON.parse(JSON.stringify(state)); delete copy.decided; return copy; };

describe('D1 無人值守走第一項', () => {
  test('D1 無人值守時，事件有沒有帶 decide 跑完都一樣：state 只差 decided 記下第一項，之後的亂數相同', async () => {
    let runs = 0;
    for (const [id] of EVENTS) {
      for (const seed of [1, 301]) {
        for (const rescue of [false, true]) {
          const probe = await stateFor(id);
          const over = rescue ? { money: -trainCost(probe) + 1 } : {};
          const now = await play(id, await stateFor(id, over), true, seed);
          const old = await play(id, await stateFor(id, over), false, seed);
          assert.deepEqual(bare(now.state), bare(old.state), id + ' 種子 ' + seed + (rescue ? '（緊急融資）' : ''));
          assert.equal(now.next, old.next, id + ' 多抽或少抽了亂數');
          assert.equal(now.state.decided[id], 0, id + ' 沒記第一項');
          assert.equal(old.state.decided[id], undefined);
          assert.ok(now.state.seen[id] || now.state.timeline.length > 0, id + ' 沒有演出來');
          runs++;
        }
      }
    }
    /* 緊急融資那一份真的補過（舊廠來信那一則在地板邊上） */
    const edge = await stateFor('hist2_old_plants');
    edge.money = -trainCost(edge) + 1;
    const { state } = await play('hist2_old_plants', edge, true, 1);
    assert.equal(state.money, -trainCost(state), '緊急融資沒有補到地板');
    assert.equal(runs, 16);
  });
});

describe('D2 每一項的效果與結果頁', () => {
  test('D2 每一項的選單、效果、結果頁與 decided：第一項十二個欄位同拿掉 decide 的那一份，其餘照 WANT', async () => {
    for (const [id, how, count] of EVENTS) {
      const e = eventOf(id);
      const items = decideItems(await stateFor(id), e, how);
      assert.equal(items.length, count, id + ' 的選項數');
      const choice = bodyOf(how === '金框' ? e.body : e.b, await stateFor(id), {}).join('');
      for (const item of items) {
        assert.ok(item.label && Array.isArray(item.tag) && item.tag.length === 2 && item.tag.every(Boolean), id + ' 的選項');
        for (const row of item.tag) assert.ok(!choice.includes(row), id + ' 的說明跟抉擇頁內文同一句：' + row);
      }
      assert.ok(decideStory(await stateFor(id), e, {}, how).length > 6, id + ' 的抉擇頁');
      const base = await stateFor(id);
      const first = await stateFor(id);
      decideApply(first, e, {}, how, 0);
      const old = (await play(id, await stateFor(id), false, 1)).state;
      for (const key of FIELDS) assert.equal(first[key], old[key],
        id + ' 第一項的 ' + key + ' 跟拿掉 decide 的那一份不同');
      for (let i = 0; i < count; i++) {
        const state = await stateFor(id);
        const page = decideApply(state, e, {}, how, i);
        assert.equal(state.decided[id], i, id + ' 第 ' + (i + 1) + ' 項沒記');
        /* 回信那一項（EXTRA）：好處同第一項，錢那一欄是比第一項多花的那一筆，就是 cost 照 giftInflation 換算 */
        const extra = WANT[id][i] === EXTRA;
        const spent = extra ? first.money - state.money : base.money - state.money;
        if (extra) {
          assert.ok(Math.abs(spent - e.decide[i].cost * giftInflation(base)) < 1e-6,
            id + ' 第 ' + (i + 1) + ' 項多花的不是 cost × giftInflation：' + spent);
        }
        assert.equal(items[i].hint, spent > 0 ? usd(spent) : '無成本', id + ' 第 ' + (i + 1) + ' 項選單上的錢');
        if (spent > 0) assert.ok(page.fx.join('').includes('資金 -' + usd(spent)), id + ' 結果頁的資金不是選單上那一筆');
        if (i > 0) {
          for (const key of FIELDS) {
            const plan = WANT[id][i];
            const want = plan === EXTRA ? first[key] - base[key] - (key === 'money' ? spent : 0)
              : plan[key] === 'same' ? first[key] - base[key] : (plan[key] || 0);
            assert.ok(Math.abs((state[key] - base[key]) - want) < 1e-9,
              id + ' 第 ' + (i + 1) + ' 項的 ' + key + '：差 ' + (state[key] - base[key]) + '，該是 ' + want);
          }
        }
        const after = bodyOf(e.decide[i].after, state, {});
        assert.deepEqual(bodyOf(page.body, state, {}), after, id + ' 第 ' + (i + 1) + ' 項結果頁的內文不是它的 after');
        const lines = eventLines(page, state, {}, true).map(strip);
        for (const row of after.filter(Boolean)) assert.ok(lines.includes('   ' + row), id + ' 結果頁少了：' + row);
        assert.ok(page.fx.length > 0 && page.fx.every((row) => lines.includes('   ' + strip(row))), id + ' 結果頁少了效果行');
        if (i > 0) assert.ok(page.fx.join('').includes('公眾信任'), id + ' 第 ' + (i + 1) + ' 項的結算句沒有信任那一段');
      }
    }
  });
});

describe('D3 維也納第一項的說明照開局讀', () => {
  test('D3 開源開局那張歷史事件換字表只有普查五句與 ignition 兩句，普查五句逐字等於定稿', () => {
    /* 那張表另外只有 ignition 那一則的兩鍵：兩鍵都在、是字，其餘的鍵恰好是普查那五句 */
    const { siteLine, ignitionTl, ...census } = HISTORIC_ORIGIN_WORDS.hangzhou;
    assert.ok(typeof siteLine === 'string' && typeof ignitionTl === 'string', '開源那一格沒有 ignition 那兩鍵');
    assert.deepEqual(census, { censusFirst: HZ_FIRST, censusList: HZ_LIST, ...HZ_PAGE });
  });

  test('D3 維也納第一項的說明，每個開局讀自己的表，查不到就讀通用版', async () => {
    const garage = decideItems(await makeState({ origin: 'garage' }), CENSUS, '金框')[0].tag;
    const tail = garage[1].slice(garage[1].lastIndexOf('，') + 1);
    assert.ok(garage[1].includes('，') && tail.length > 0, '通用版第二行沒有句尾');
    assert.deepEqual(decideItems(await makeState({ origin: 'hangzhou' }), CENSUS, '金框')[0].tag, [HZ_FIRST, HZ_LIST + tail]);
    for (const origin of ['garage', 'defense', 'taipei', 'hangzhou']) {
      const state = await makeState({ origin });
      const words = HISTORIC_ORIGIN_WORDS[origin] || {};
      const want = [words.censusFirst || garage[0], words.censusList ? words.censusList + tail : garage[1]];
      assert.deepEqual(decideItems(state, CENSUS, '金框')[0].tag, want, origin);
    }
  });

  test('D3 維也納抉擇頁的內文，不再有第一項說明的那幾句', async () => {
    const garage = decideItems(await makeState({ origin: 'garage' }), CENSUS, '金框')[0].tag;
    for (const origin of ['garage', 'defense', 'taipei', 'hangzhou']) {
      const state = await makeState({ origin });
      const body = bodyOf(CENSUS.body, state, {}).join('');
      for (const line of [HZ_FIRST, HZ_LIST, ...garage]) assert.ok(!body.includes(line), origin + ' 的內文還有：' + line);
    }
  });
});

describe('VX 疫苗那封信', () => {
  /* 原本那一支 fx 結算句第二行的字（第一項照舊印它）、搬出內文的那一段回聲的第一句 */
  const DRAWER = '那封信你讀了三次，然後放進抽屜，沒有回。';
  const ASKED = '你回信問了一件事：為什麼是我們。';
  const CHAIN = CHAIN_FOLLOWUPS.hist_biosec;
  const textOf = (rows) => rows.map((row) => strip(row)).join('\n');

  test('VX 疫苗那封信有兩項可以選', () => {
    assert.equal(VACCINE.decide.length, 2, '疫苗那一則不是兩項');
  });

  test('VX 疫苗那封信選第一項，效果跟這一則沒有選項時一樣：同一顆種子，state 與之後的亂數都相同', async () => {
    assert.equal(VACCINE.decide[0].fx, undefined, '第一項帶了自己的 fx（它應該就是那一則的 fx）');

    /* 第一項的施加：走 decideEvent 跟拿掉 decide 的那一支，同一顆種子跑完 state 與之後的亂數逐位元相同 */
    for (const seed of [1, 301]) {
      const now = await play('thirtyDays', await stateFor('thirtyDays'), true, seed);
      const old = await play('thirtyDays', await stateFor('thirtyDays'), false, seed);
      assert.deepEqual(bare(now.state), bare(old.state), '種子 ' + seed);
      assert.equal(now.next, old.next, '種子 ' + seed + '：多抽或少抽了亂數');
      assert.equal(now.state.decided.thirtyDays, 0);
    }
  });

  test('VX 抉擇頁的內文沒有回信那一段回聲，側寫 open 九次也沒有', async () => {
    /* 抉擇頁的內文：回信那一段回聲不在了（側寫 open 九次也不在） */
    const open = await stateFor('thirtyDays', {});
    open.marks = { ...open.marks, open: 9 };
    const choice = textOf(bodyOf(VACCINE.body, open, {}));
    assert.ok(!choice.includes(ASKED) && !choice.includes('唯一一家'), '抉擇頁的內文還有回信那一段回聲');
  });

  test('VX 放進抽屜那一句只在第一項的結算句', async () => {
    const pages = [];
    for (const i of [0, 1]) {
      const state = await stateFor('thirtyDays');
      state.marks = { ...state.marks, open: 9 };
      const page = decideApply(state, VACCINE, null, '金框', i);
      pages.push({ fx: textOf(page.fx), body: textOf(bodyOf(page.body, state, {})), state });
    }
    assert.ok(pages[0].fx.includes(DRAWER), '第一項的結算句沒有抽屜那一句');
    assert.ok(!pages[1].fx.includes(DRAWER), '第二項的結算句還印抽屜那一句');
  });

  test('VX 回信那一段回聲只在第二項的結果頁', async () => {
    const pages = [];
    for (const i of [0, 1]) {
      const state = await stateFor('thirtyDays');
      state.marks = { ...state.marks, open: 9 };
      const page = decideApply(state, VACCINE, null, '金框', i);
      pages.push({ fx: textOf(page.fx), body: textOf(bodyOf(page.body, state, {})), state });
    }
    assert.ok(!pages[0].body.includes(ASKED) && pages[1].body.includes(ASKED), '回信那一段回聲不是只在第二項');
    for (const page of pages) assert.ok(!page.body.includes('唯一一家') && !page.fx.includes('唯一一家'), '還有「唯一一家」');
  });

  test('VX 第二項的結果頁，對方回答那一句只在側寫 open 八次以上的局', async () => {
    const pages = [];
    for (const i of [0, 1]) {
      const state = await stateFor('thirtyDays');
      state.marks = { ...state.marks, open: 9 };
      const page = decideApply(state, VACCINE, null, '金框', i);
      pages.push({ fx: textOf(page.fx), body: textOf(bodyOf(page.body, state, {})), state });
    }
    assert.ok(pages[1].body.split('\n').length === 3, '第二項（側寫 open 九次）的結果頁不是三行：' + pages[1].body);
    const quiet = await stateFor('thirtyDays');
    assert.equal(textOf(bodyOf(decideApply(quiet, VACCINE, null, '金框', 1).body, quiet, {})).split('\n').length, 2,
      '側寫 open 不到八次的局，回答那一句還在');
  });

  test('VX 五季後的連鎖照你選的那一項讀兩版，只差最後一行之前那一行', async () => {
    const pages = [];
    for (const i of [0, 1]) {
      const state = await stateFor('thirtyDays');
      state.marks = { ...state.marks, open: 9 };
      const page = decideApply(state, VACCINE, null, '金框', i);
      pages.push({ fx: textOf(page.fx), body: textOf(bodyOf(page.body, state, {})), state });
    }
    const drawer = bodyOf(CHAIN.b, pages[0].state, {});
    const replied = bodyOf(CHAIN.b, pages[1].state, {});
    assert.equal(drawer.length, replied.length);
    const differ = drawer.map((row, i) => (row === replied[i] ? -1 : i)).filter((i) => i >= 0);
    assert.deepEqual(differ, [drawer.length - 2], '兩版不是只差最後一行之前那一行');
  });

  test('VX 沒有記下選了哪一項的局，連鎖讀放進抽屜那一版', async () => {
    const pages = [];
    for (const i of [0, 1]) {
      const state = await stateFor('thirtyDays');
      state.marks = { ...state.marks, open: 9 };
      const page = decideApply(state, VACCINE, null, '金框', i);
      pages.push({ fx: textOf(page.fx), body: textOf(bodyOf(page.body, state, {})), state });
    }
    const drawer = bodyOf(CHAIN.b, pages[0].state, {});
    assert.deepEqual(bodyOf(CHAIN.b, await makeState(), {}), drawer, '沒記 decided 的局不是讀抽屜那一版');
  });

  test('VX 回過信的局，連鎖扣的信任與加的安全債都比較少，其餘照原數', async () => {
    /* 連鎖的效果：回過信的信任 -2、安全債 +2，其餘照原數；放進抽屜的照原數 */
    const BASE = { reg: 4, mood: -5 };
    for (const [i, want] of [[0, { ...BASE, trust: -5, debt: 5 }], [1, { ...BASE, trust: -2, debt: 2 }]]) {
      const state = await makeState({ trust: 50, mood: 50, reg: 50, debt: 20 });
      state.decided.thirtyDays = i;
      const was = { trust: state.trust, mood: state.mood, reg: state.reg, debt: state.debt };
      CHAIN.fx(state, {});
      for (const key of Object.keys(want)) assert.ok(Math.abs(state[key] - was[key] - want[key]) < 1e-9, '第 ' + (i + 1) + ' 項之後的連鎖 ' + key);
    }
  });
});
