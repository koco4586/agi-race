import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 開源那一家（COMPANIES 第 0 格，key hangzhou）：這一格帶什麼、閘掉什麼，另外三格照舊（出口管制台北也灰掉，
 * 那兩條的「另外三格」只算車庫與國防部；台北那一格由 origin-gates.test.mjs 的 G16、G17 檢查）。
 *
 *   開局那一格      fx：算力 −2、人才 +8、信任 +5、錢 −18
 *   開源提案        openSourcePage：完整開源以外三項是灰項，說明是 OS_BARRED 那一行（一行、不超寬）；
 *                   內文之後、考據之前多一段 OS_EXTRA。openSourceEvent 畫的選單上，灰項的理由是那一句、不是資金不足；
 *                   上一代領先超過 OS_GATED_OPEN 的門檻時學術機構那一項不灰、說明換成 OS_GATED_TAG 那一句，錢不夠照舊灰
 *   出口管制        行動的 barred：灰項、兩行、照能力分層（跟通用那一條同一組切點）；unlockTick 不推、不記
 *   曙光第一份簡報  效果行不印閘掉的出口管制
 *   規則頁          不按開局換：這一格跟另外三格同一頁；連標題畫面那一份，都不提星際之門
 *   兩位傳奇        Asante（自己的算力 40）與 Halvorsen（完整開源選過兩次）在這一格讀 alt 的條件、標題、內文、錯過的理由；
 *                   考據行 alt 帶了就讀 alt 的（Asante），沒帶照原本；Halvorsen 錯過的理由不寫這一局沒有第二次
 *                   （完整開源一次、學術機構一次的局她也不來，那種局放過兩次）
 *   共用事件        weights_petition 第 2、3 項與 oss_catchup、open_weights_hearing 第 3 項是灰項；
 *                   一頁全部灰時只解開因為錢不夠而灰的
 *
 * 行內理由讀那一項自己的一句（行動與選項的 barredWhy、開源提案的 OS_BARRED_WHY；那幾句的形狀在
 * origin-hangzhou-fill.test.mjs 的 F6）。無人值守的兩件（星際之門、開源提案選哪一項）在
 * origin-hangzhou-auto.test.mjs。這一檔要收畫面，不能 enableAuto()：AUTO 下 out() 是空操作。
 */

fixTerm(100, 60);
const U = await import('../../src/core/util.mjs');
const { displayWidth, rand, seedRng, strip, syncW, unseedRng, wrap } = U;
syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { ACT_TAG_ROWS } = await import('../../src/actions.mjs');
const { actionItems, unlockTick } = await import('../../src/loop.mjs');
const { COMPANIES, COMPANY_BY_KEY } = await import('../../src/state.mjs');
const { optionItems } = await import('../../src/events.mjs');
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { OS_BARRED, OS_BARRED_WHY, OS_EXTRA, OS_GATED_OPEN, OS_GATED_TAG, openSourceEvent, openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { ACTION_EXPORT } = await import('../../src/storylines/takeoff.mjs');
const { ACTION_ACCORD } = await import('../../src/storylines/accord.mjs');
const { dawnReportPage } = await import('../../src/storylines/dawn.mjs');
const { rulesScreen } = await import('../../src/rules.mjs');
const { LEGENDS, checkOtherLegends, grantLegend } = await import('../../src/legends/legends.mjs');
const { missOf } = await import('../../src/missed.mjs');
const { STAGES } = await import('../../src/core/tables.mjs');

T.setNoPause(true);

const HZ = 'hangzhou';
/* 另外三格 */
const OTHERS = COMPANIES.map((co) => co.key).filter((key) => key !== HZ);
/* 出口管制沒有閘掉的那兩格（台北也灰掉） */
const EXPORT_OPEN = OTHERS.filter((key) => key !== 'taipei');
/* 行動說明的寬度上限，跟 origin-gates.test.mjs 的 TAG_W 同一個 */
const TAG_W = 66;
const ASANTE = LEGENDS.find((L) => L.id === 'asante');
const HALVORSEN = LEGENDS.find((L) => L.id === 'halvorsen');
const event = (id) => MINOR.find((e) => e.id === id);
const MENU_TITLE = '你要怎麼回應？';
const tick = () => new Promise((done) => setTimeout(done, 1));
const press = (key) => process.stdin.emit('keypress', key, { name: key });

/** 那個開局、中局、錢付得起每一項的狀態 */
const mid = (origin, over = {}) => makeState({ origin, cap: 50, money: 5e9, turn: 20, ...over });
/** 那個開局、曙光已揭露的中局 */
async function revealed(origin, over = {}) {
  const state = await mid(origin, over);
  state.dawn.revealed = true;
  return state;
}
/** 收 fn 畫的每一行（去色碼） */
async function draw(fn) {
  const prev = T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(prev); }
  return lines.map(strip);
}
/** 跑 fn；停在選單上就按 1（照 firstMenu 的按法），跑完 */
async function pressOne(fn) {
  let done = false;
  const run = Promise.resolve().then(fn).then(() => { done = true; });
  for (let k = 0; k < 400 && !done; k++) { press('1'); await tick(); }
  await run;
}
/** fn 跑完之後的下一個亂數，跟同一顆種子不跑 fn 的下一個亂數比：抽過亂數就不同 */
async function drewRandom(fn) {
  seedRng(17);
  const plain = rand();
  seedRng(17);
  let next = plain;
  try { await fn(); next = rand(); } finally { unseedRng(); }
  return next !== plain;
}

describe('開局那一格', () => {
  test('N1 開局表的第 0 格是開源開局', () => {
    const co = COMPANIES[0];
    assert.equal(co.key, HZ, 'COMPANIES 第 0 格不是開源那一格');
    assert.equal(COMPANY_BY_KEY[HZ], co, 'COMPANY_BY_KEY 查 hangzhou 查到的不是第 0 格');
  });

  test('N1 開源開局的 fx 只動算力、人才、信任與錢四欄', () => {
    const co = COMPANIES[0];
    const probe = { compute: 0, talent: 0, trust: 0, money: 0, board: 0, cap: 0, align: 0, mood: 0, debt: 0 };
    co.fx(probe);
    assert.deepEqual(probe, { compute: -2, talent: 8, trust: 5, money: -18, board: 0, cap: 0, align: 0, mood: 0, debt: 0 },
      '開局的 fx 動到的欄位或數不對');
  });

  test('N1 退休的開局 key 查不到', () => {
    assert.equal(COMPANY_BY_KEY['exo' + 'dus'], undefined, '退休的開局 key 還查得到');
  });
});

describe('開源提案', () => {
  /** story 裡考據那一行的前一行（內文之後的空行）是第幾行 */
  const cutOf = (story) => story.findIndex((line) => strip(line).trim().startsWith('考據')) - 1;
  /** 這一格那一段畫出來的行：OS_EXTRA 的每一段照內文的寬度折行、同樣縮排 */
  const extraRows = (state, page, n) =>
    OS_EXTRA[HZ](state, page.fact, n).flatMap((para) => wrap(para, U.screenW - 6)).map((row) => '   ' + row);
  /** 學術機構那一項打開的門檻：上一代領先超過它才打開，正好等於還是灰的 */
  const LIMIT = OS_GATED_OPEN[HZ];
  /** 那個開局的中局，四家對手都停在上一代減 lead：這一頁上一代領先外面 lead 點（曙光沒揭露，不算） */
  async function atLead(origin, lead, over = {}) {
    const state = await mid(origin, over);
    for (const rival of state.rivals) rival.cap = state.cap - 11 - lead;
    return state;
  }

  test('N3 領先在門檻以內：開源開局三次提案都只有完整開源按得到，另外三項是灰項', async () => {
    const state = await atLead(HZ, LIMIT);
    for (const n of [1, 2, 3]) {
      const page = openSourcePage(state, n);
      const [full, ...rest] = page.items;
      assert.equal(full.value, 'full', '第 ' + n + ' 次：第一項不是完整開源');
      assert.ok(!full.disabled, '第 ' + n + ' 次：完整開源應該按得到');
      assert.deepEqual(rest.map((it) => it.value), ['gated', 'paper', 'refuse'], '第 ' + n + ' 次：另外三項不是學術機構、論文、拒絕');
      for (const it of rest) {
        const where = '第 ' + n + ' 次「' + it.label + '」';
        assert.equal(it.disabled, true, where + '應該是灰的');
      }
    }
  });

  test('N3 領先在門檻以內：開源提案的灰項印開源開局自己的理由與說明，說明是放得下的一行', async () => {
    assert.ok(OS_BARRED && typeof OS_BARRED[HZ] === 'function', 'OS_BARRED 沒有這一格');
    const state = await atLead(HZ, LIMIT);
    for (const n of [1, 2, 3]) {
      const page = openSourcePage(state, n);
      const [, ...rest] = page.items;
      for (const it of rest) {
        const where = '第 ' + n + ' 次「' + it.label + '」';
        assert.equal(it.reason, OS_BARRED_WHY[HZ][it.value], where + '的行內理由');
        assert.equal(typeof it.tag, 'string', where + '的說明要是一行');
        assert.equal(it.tag, OS_BARRED[HZ](state, n, it), where + '的說明不是 OS_BARRED 那一行');
        const w = displayWidth(strip(it.tag));
        assert.ok(w <= TAG_W, where + '的說明 ' + w + ' 欄');
      }
    }
  });

  test('N3 開源開局的提案頁在內文之後、考據之前多一段，其餘跟車庫開局相同', async () => {
    assert.ok(OS_EXTRA && typeof OS_EXTRA[HZ] === 'function', 'OS_EXTRA 沒有這一格');
    const state = await atLead(HZ, LIMIT);
    const plain = await atLead('garage', LIMIT);
    for (const n of [1, 2, 3]) {
      const page = openSourcePage(state, n);
      const other = openSourcePage(plain, n);
      const cut = cutOf(other.story);
      const extra = extraRows(state, page, n);
      assert.ok(extra.length > 0, '第 ' + n + ' 次：OS_EXTRA 是空的');
      assert.deepEqual(page.story.slice(0, cut), other.story.slice(0, cut), '第 ' + n + ' 次：內文之前不一樣');
      assert.deepEqual(page.story.slice(cut, cut + extra.length), extra, '第 ' + n + ' 次：內文之後不是那一段');
      assert.deepEqual(page.story.slice(cut + extra.length), other.story.slice(cut), '第 ' + n + ' 次：考據那一段不一樣');
    }
  });

  test('N3 另外三格：四項都按得到、說明是原本的，沒有那一段', async () => {
    const hz = await atLead(HZ, LIMIT);
    for (const key of OTHERS) {
      assert.equal(OS_EXTRA[key], undefined, key + ' 有 OS_EXTRA');
      assert.equal(OS_BARRED[key], undefined, key + ' 有 OS_BARRED');
      const state = await atLead(key, LIMIT);
      for (const n of [1, 2, 3]) {
        const page = openSourcePage(state, n);
        const barredPage = openSourcePage(hz, n);
        assert.ok(page.items.every((it) => !it.disabled), key + ' 第 ' + n + ' 次有灰項');
        page.items.slice(1).forEach((it, i) => {
          assert.notEqual(it.tag, barredPage.items[i + 1].tag, key + ' 第 ' + n + ' 次的說明被換掉了');
        });
        assert.equal(cutOf(page.story), cutOf(barredPage.story) - extraRows(hz, barredPage, n).length,
          key + ' 第 ' + n + ' 次的內文多了一段');
      }
    }
  });

  /** 真的跑一次 openSourceEvent，回傳選單第一次畫出來的那一幀（去色碼）；停在選單上就按 1 收尾 */
  async function firstMenu(state) {
    for (let i = 0; i < 300; i++) {
      state.osCd = 0;
      state.osCount = 0;
      T.capBegin();
      let done = false;
      const run = Promise.resolve().then(() => openSourceEvent(state)).then(() => { done = true; });
      for (let k = 0; k < 40 && !done; k++) await tick();
      const frame = T.capEnd(null).map(strip);
      if (done) { await run; continue; }
      T.capBegin();
      for (let k = 0; k < 40 && !done; k++) { press('1'); await tick(); }
      T.capEnd(null);
      await run;
      return frame.slice(frame.findIndex((line) => line.trim() === MENU_TITLE));
    }
    throw new Error('開源提案三百次都沒有停在選單上，探針壞了');
  }

  test('N3 領先在門檻以內的開源提案選單：開源開局三項灰、印自己的理由而不是資金不足，車庫開局四項都不灰', async () => {
    seedRng(3);
    try {
      const hz = await atLead(HZ, LIMIT);
      const items = openSourcePage(hz, 1).items;
      const labels = items.map((it) => it.label);
      const menu = await firstMenu(hz);
      const row = (label) => menu.find((line) => line.includes(label)) || '';
      assert.ok(!row(labels[0]).includes('✗'), '完整開源那一列是灰的：' + row(labels[0]));
      for (const it of items.slice(1)) {
        const label = it.label;
        assert.ok(row(label).includes('✗ ' + OS_BARRED_WHY[HZ][it.value]), label + ' 那一列：' + row(label));
        assert.ok(!row(label).includes('資金不足'), label + ' 那一列寫著資金不足：' + row(label));
      }
      const garage = await firstMenu(await mid('garage'));
      for (const label of labels) {
        const line = garage.find((l) => l.includes(label)) || '';
        assert.ok(line && !line.includes('✗'), '車庫那一格「' + label + '」：' + line);
      }
    } finally {
      unseedRng();
    }
  });

  test('N3 開源提案裡學術機構那一項打開的門檻是作者定的領先 4 點，只有開源開局有', () => {
    assert.ok(OS_GATED_OPEN && Object.getPrototypeOf(OS_GATED_OPEN) === null, 'OS_GATED_OPEN 不在或有原型');
    assert.deepEqual(Object.keys(OS_GATED_OPEN), [HZ], 'OS_GATED_OPEN 只有這一格');
    assert.equal(LIMIT, 4, '門檻不是作者定的數 4');
  });

  test('N3 開源提案裡學術機構那一項打開時的說明是作者定的那一句，最窄的畫面放得下，只有開源開局有', () => {
    assert.ok(OS_GATED_TAG && Object.getPrototypeOf(OS_GATED_TAG) === null, 'OS_GATED_TAG 不在或有原型');
    assert.deepEqual(Object.keys(OS_GATED_TAG), [HZ], 'OS_GATED_TAG 只有這一格');
    assert.equal(OS_GATED_TAG[HZ], '這一版太強，擴散風險得先有人審過。', '說明跟作者定的那一句不同');
    const tagW = displayWidth(OS_GATED_TAG[HZ]);
    assert.ok(tagW <= 36, '說明 ' + tagW + ' 欄，最窄的畫面放不下');
  });

  test('N3 領先超過門檻：開源開局的開源提案裡，學術機構那一項按得到，跟車庫開局只差說明那一句', async () => {
    const over = await atLead(HZ, LIMIT + 0.5);
    for (const n of [1, 2, 3]) {
      const page = openSourcePage(over, n);
      const plain = openSourcePage({ ...over, origin: 'garage' }, n);
      const [full, gated] = page.items;
      assert.equal(gated.value, 'gated', '第 ' + n + ' 次：第二項不是學術機構');
      assert.ok(!full.disabled && !gated.disabled, '第 ' + n + ' 次：完整開源與學術機構應該按得到');
      assert.deepEqual(gated, { ...plain.items[1], tag: OS_GATED_TAG[HZ] }, '第 ' + n + ' 次：學術機構那一項（說明以外）跟車庫那一格不一樣');
    }
  });

  test('N3 領先超過門檻：開源開局的開源提案裡，論文與拒絕兩項照舊是灰項，印自己的理由與說明', async () => {
    const over = await atLead(HZ, LIMIT + 0.5);
    for (const n of [1, 2, 3]) {
      const page = openSourcePage(over, n);
      const [, , ...rest] = page.items;
      assert.deepEqual(rest.map((it) => [it.value, it.disabled, it.reason, it.tag]),
        rest.map((it) => [it.value, true, OS_BARRED_WHY[HZ][it.value], OS_BARRED[HZ](over, n, it)]), '第 ' + n + ' 次：另外兩項');
    }
  });

  test('N3 領先超過門檻：別的開局的開源提案，四項都跟車庫開局相同', async () => {
    const over = await atLead(HZ, LIMIT + 0.5);
    for (const n of [1, 2, 3]) {
      const plain = openSourcePage({ ...over, origin: 'garage' }, n);
      for (const key of OTHERS) {
        assert.deepEqual(openSourcePage({ ...over, origin: key }, n).items, plain.items, key + ' 第 ' + n + ' 次的四項');
      }
    }
  });

  test('N3 領先超過門檻的開源提案選單：開源開局錢夠時學術機構那一列不灰，錢不夠才印資金不足', async () => {
    const over = await atLead(HZ, LIMIT + 0.5);
    seedRng(3);
    try {
      const label = openSourcePage(over, 1).items[1].label;
      const rowOf = async (state) => (await firstMenu(state)).find((line) => line.includes(label)) || '';
      const rich = await rowOf(await atLead(HZ, LIMIT + 0.5));
      assert.ok(rich && !rich.includes('✗'), '錢夠時學術機構那一列是灰的：' + rich);
      const poor = await rowOf(await atLead(HZ, LIMIT + 0.5, { money: 1 }));
      assert.ok(poor.includes('✗ 資金不足'), '錢不夠時學術機構那一列：' + poor);
    } finally {
      unseedRng();
    }
  });
});

describe('出口管制', () => {
  const gate = () => {
    assert.ok(ACTION_EXPORT.barred && typeof ACTION_EXPORT.barred[HZ] === 'function', '出口管制沒有這一格的閘門');
    return ACTION_EXPORT.barred[HZ];
  };

  test('N4 曙光揭露之後，出口管制在開源開局是灰項', async () => {
    const state = await revealed(HZ);
    const it = actionItems(state).find((x) => x.value === 'export');
    assert.ok(it, '選單上找不到出口管制');
    assert.equal(it.disabled, true, '出口管制在曙光揭露之後不是灰項');
  });

  test('N4 出口管制這個灰項印開源開局自己的理由與說明', async () => {
    const state = await revealed(HZ);
    const it = actionItems(state).find((x) => x.value === 'export');
    assert.ok(it, '選單上找不到出口管制');
    assert.equal(it.reason, ACTION_EXPORT.barredWhy[HZ], '出口管制的行內理由不是 barredWhy 那一句');
    assert.deepEqual(it.tag, gate()(state), '出口管制的說明不是閘門那兩行');
  });

  test('N4 出口管制這個灰項的說明照能力換層，切點跟通用那一條相同，不看地位', async () => {
    const state = await revealed(HZ);
    assert.equal(gate().axis, 'cap', '閘門說明不是照能力換層');
    assert.deepEqual(gate().tiers, ACTION_EXPORT.tag.tiers, '切點跟通用那一條不同');
    const layer = (cap) => gate()({ ...state, cap });
    const tiers = gate().tiers;
    tiers.forEach((cap) => {
      const lines = layer(cap);
      for (let stage = 0; stage < STAGES.length; stage++) assert.deepEqual(gate()({ ...state, cap, stage }), lines, '換層的不是能力');
    });
  });

  test('N4 出口管制這個灰項的說明每一層兩行、不超寬、跟前一層不同', async () => {
    const state = await revealed(HZ);
    const layer = (cap) => gate()({ ...state, cap });
    const tiers = gate().tiers;
    tiers.forEach((cap, i) => {
      const lines = layer(cap);
      assert.equal(lines.length, ACT_TAG_ROWS, `能力 ${cap} 不是 ${ACT_TAG_ROWS} 行`);
      for (const line of lines) {
        assert.ok(line.trim().length > 0, `能力 ${cap} 有空句子`);
        assert.ok(displayWidth(strip(line)) <= TAG_W, `能力 ${cap} 有一行超寬：${line}`);
      }
      if (i) assert.notDeepEqual(lines, layer(tiers[i - 1]), `能力 ${cap} 跟前一層是同一組字`);
    });
  });

  test('N4 unlockTick 不推出口管制、不記 unlocked.export、不寫 log；車庫與國防部照推', async () => {
    const state = await revealed(HZ);
    Object.assign(state, { news: [], log: [], unlocked: {} });
    unlockTick(state);
    assert.ok(!state.news.map(strip).some((line) => line.includes(ACTION_EXPORT.label)), '推了出口管制的通知');
    assert.ok(!state.unlocked.export, 'state.unlocked 記了出口管制');
    assert.deepEqual(state.log, [], 'unlockTick 在這一格寫了 log');
    for (const key of EXPORT_OPEN) {
      const other = await revealed(key);
      Object.assign(other, { news: [], unlocked: {} });
      unlockTick(other);
      assert.ok(other.news.map(strip).some((line) => line.includes(ACTION_EXPORT.label)), key + ' 沒有推出口管制');
      assert.equal(other.unlocked.export, true, key + ' 沒有記 unlocked.export');
    }
  });
});

describe('曙光第一份簡報', () => {
  const pageOf = async (origin, over) => {
    const state = await revealed(origin, over);
    const before = JSON.stringify(state);
    let page;
    const drew = await drewRandom(() => { page = dawnReportPage(state, 1); });
    assert.equal(JSON.stringify(state), before, origin + '：dawnReportPage 動到了 state');
    assert.equal(drew, false, origin + '：dawnReportPage 抽了亂數');
    return { page, open: ACTION_ACCORD.unlock(state) };
  };
  const exportLine = '新的行動：' + ACTION_EXPORT.label;
  /* 公信力 37 與 38、能力 40（跟 info-pages.test.mjs 的探針同一種造法）：共管那一行一次推不動、一次推得動 */
  const zero = { cap: 40, accord: 99, trust: 0, incidents: 0, coverups: 0, openReports: 0 };

  test('N5 曙光第一份簡報在開源開局不印出口管制那一行，車庫與國防部開局照印，其餘效果行相同', async () => {
    for (const over of [{ ...zero, align: 74 }, { ...zero, align: 76 }]) {
      const { page } = await pageOf(HZ, over);
      assert.ok(!page.fx.includes(exportLine), '這一格印了出口管制那一行');
      for (const key of EXPORT_OPEN) {
        const other = await pageOf(key, over);
        assert.ok(other.page.fx.includes(exportLine), key + ' 沒有出口管制那一行');
        assert.deepEqual(other.page.fx.filter((line) => line !== exportLine), page.fx, key + ' 其餘的效果行不一樣');
      }
    }
  });

  test('N5 曙光第一份簡報把共管印成新的行動，只在共管的解鎖條件成立時', async () => {
    const seen = new Set();
    for (const over of [{ ...zero, align: 74 }, { ...zero, align: 76 }]) {
      const { page, open } = await pageOf(HZ, over);
      seen.add(open);
      assert.equal(page.fx.includes('新的行動：' + ACTION_ACCORD.label), open, '共管那一行跟 unlock 對不上');
    }
    assert.deepEqual([...seen].sort(), [false, true], '探針沒有同時探到共管開與不開');
  });

  test('N5 組曙光第一份簡報那一頁不改 state、不抽亂數', async () => {
    for (const over of [{ ...zero, align: 74 }, { ...zero, align: 76 }]) for (const origin of [HZ, ...EXPORT_OPEN]) {
      const state = await revealed(origin, over);
      const before = JSON.stringify(state);
      const drew = await drewRandom(() => dawnReportPage(state, 1));
      assert.equal(JSON.stringify(state), before, origin + '：dawnReportPage 動到了 state');
      assert.equal(drew, false, origin + '：dawnReportPage 抽了亂數');
    }
  });
});

describe('規則頁', () => {
  const rulesText = async (state) => (await draw(() => rulesScreen(state))).join('\n');

  /* 這一頁不按開局換；星際之門有自己的頁，在它出現時印，這一頁一份都不提 */
  test('N6 四個開局同一頁（同一個中局狀態畫出來逐字相同）；五份（含標題畫面，state 是 null）都不含星際之門', async () => {
    const hz = await rulesText(await mid(HZ));
    const all = [['state 是 null', await rulesText(null)], [HZ, hz]];
    for (const key of OTHERS) {
      const text = await rulesText(await mid(key));
      assert.equal(text, hz, key + ' 畫出來跟這一格不一樣');
      all.push([key, text]);
    }
    for (const [name, text] of all) assert.ok(!text.includes('星際之門'), name + ' 那一份提到星際之門');
  });
});

describe('兩位傳奇', () => {
  /** 只放 L 一位的傳奇池跑一次 checkOtherLegends：池子不空才會抽亂數；他來了就在抉擇頁按 1 */
  async function inPool(L, origin, over) {
    const saved = LEGENDS.splice(0, LEGENDS.length, L);
    try {
      const state = await makeState({ origin, turn: 30, trust: 62, ...over });
      let hit;
      await draw(async () => { hit = await drewRandom(() => pressOne(() => checkOtherLegends(state))); });
      /* 抽中了他才會來：來了就記在 legendMet、按 1 入隊；沒抽中兩樣都沒有 */
      if (hit) assert.equal(state.legendMet[L.id] !== undefined, !!state.legends[L.id], L.id + '：到來與入隊對不上');
      return hit;
    } finally {
      LEGENDS.splice(0, LEGENDS.length, ...saved);
    }
  }

  test('N8 傳奇 Halvorsen 在開源開局，要完整開源選過兩次才進候選的池子', async () => {
    assert.equal(await inPool(HALVORSEN, HZ, { osCount: 2, osPicks: ['full', 'full'] }), true, 'Halvorsen 完整開源兩次沒進池子');
    assert.equal(await inPool(HALVORSEN, HZ, { osCount: 1, osPicks: ['full'] }), false, 'Halvorsen 完整開源一次進了池子');
    assert.equal(await inPool(HALVORSEN, HZ, { osCount: 2, osPicks: ['full', 'gated'] }), false,
      'Halvorsen 一次完整開源、一次學術機構進了池子');
  });

  test('N8 傳奇 Asante 在開源開局，要自己的算力蓋到門檻才進候選的池子，不必有園區', async () => {
    assert.equal(await inPool(ASANTE, HZ, { compute: 40 }), true, 'Asante 算力 40 沒進池子');
    assert.equal(await inPool(ASANTE, HZ, { compute: 39 }), false, 'Asante 算力 39 進了池子');
  });

  test('N8 另外三格同樣的算力與次數：仍然要園區與拒絕過那座機器', async () => {
    for (const key of OTHERS) {
      assert.equal(await inPool(ASANTE, key, { compute: 40 }), false, key + '：沒有園區的 Asante 進了池子');
      assert.equal(await inPool(ASANTE, key, { compute: 40, stargate: true }), true, key + '：有園區的 Asante 沒進池子');
      assert.equal(await inPool(HALVORSEN, key, { osCount: 2 }), false, key + '：沒拒絕過的 Halvorsen 進了池子');
      assert.equal(await inPool(HALVORSEN, key, { osCount: 2, stargateDeclined: true }), true,
        key + '：拒絕過的 Halvorsen 沒進池子');
    }
  });

  test('N8 傳奇 Asante 與 Halvorsen 在開源開局，抉擇頁印 alt 的標題與內文，不印原本的', async () => {
    for (const L of [ASANTE, HALVORSEN]) {
      const alt = L.alt && L.alt[HZ];
      assert.ok(alt, L.id + ' 沒有這一格的 alt');
      const state = await mid(HZ, { compute: 40, osCount: 2 });
      const page = (await draw(() => pressOne(() => grantLegend(state, L)))).join('\n');
      assert.ok(page.split('\n').some((line) => line.trim() === '你要怎麼做？'), L.id + '：沒有畫抉擇頁的選單');
      assert.ok(page.includes(alt.title), L.id + '：標題不是 alt 的');
      assert.ok(!page.includes(L.title), L.id + '：還印著原本的標題');
      for (const para of alt.body) assert.ok(page.includes(para), L.id + '：少了 alt 的內文「' + para + '」');
      assert.ok(!page.includes(L.body[0]), L.id + '：還印著原本的內文');
    }
  });

  test('N8 傳奇 Asante 與 Halvorsen 在開源開局，抉擇頁的考據：alt 帶了就印 alt 的，沒帶就印原本的', async () => {
    assert.ok(ASANTE.alt[HZ].ref && ASANTE.alt[HZ].ref !== ASANTE.ref, 'Asante 這一格沒有自己的考據');
    for (const L of [ASANTE, HALVORSEN]) {
      const alt = L.alt && L.alt[HZ];
      assert.ok(alt, L.id + ' 沒有這一格的 alt');
      const state = await mid(HZ, { compute: 40, osCount: 2 });
      const page = (await draw(() => pressOne(() => grantLegend(state, L)))).join('\n');
      assert.ok(page.split('\n').some((line) => line.trim() === '你要怎麼做？'), L.id + '：沒有畫抉擇頁的選單');
      /* 考據：alt 帶了 ref 讀它、不再印原本那一行；沒帶照原本 */
      assert.ok(page.includes((alt.ref || L.ref).slice(0, 12)), L.id + '：考據不是這一格該讀的那一行');
      if (alt.ref) assert.ok(!page.includes(L.ref.slice(0, 12)), L.id + '：還印著原本的考據');
    }
  });

  test('N8 傳奇 Asante 與 Halvorsen 在開源開局，從 alt 的抉擇頁收下之後，入隊的還是原本那一位', async () => {
    for (const L of [ASANTE, HALVORSEN]) {
      const state = await mid(HZ, { compute: 40, osCount: 2 });
      await draw(() => pressOne(() => grantLegend(state, L)));
      assert.ok(state.legends[L.id] && state.staff.some((x) => x.id === L.m.id), L.id + '：入隊的不是原本那一位');
    }
  });

  test('N8 傳奇 Asante 與 Halvorsen 在車庫開局，抉擇頁照舊印原本的標題', async () => {
    for (const L of [ASANTE, HALVORSEN]) {
      const plain = await mid('garage', { stargate: true, stargateDeclined: true });
      const garage = (await draw(() => pressOne(() => grantLegend(plain, L)))).join('\n');
      assert.ok(garage.split('\n').some((line) => line.trim() === '你要怎麼做？'), L.id + '：車庫那一格沒有畫抉擇頁的選單');
      assert.ok(garage.includes(L.title), L.id + '：車庫那一格的標題被換掉了');
    }
  });

  test('N8 錯過傳奇的理由：開源開局的 alt 寫了就印 alt 的，沒寫的與車庫開局印原本那一句', async () => {
    const hz = await mid(HZ);
    assert.equal(missOf(hz, HALVORSEN), HALVORSEN.alt[HZ].miss, 'Halvorsen 這一格錯過的理由不是 alt 那一句');
    assert.equal(missOf(await mid('garage'), HALVORSEN), HALVORSEN.miss, 'Halvorsen 車庫那一格錯過的理由不是原本那一句');
    assert.equal(missOf(hz, ASANTE), ASANTE.miss, 'Asante 的 alt 沒有 miss，要照原本那一句');
  });

  test('N8 Asante 的效果第二行，沒有園區時換成不提園區的一句', async () => {
    const noPark = ASANTE.fx(await mid(HZ))[1];
    const park = ASANTE.fx(await mid('garage', { stargate: true }))[1];
    assert.equal(noPark, '從配電到冷卻，每個環節都重新設計過一次', '沒有園區時第二行：' + noPark);
    assert.notEqual(noPark, park, '沒有園區時第二行跟有園區那一句一樣');
    assert.equal(park, '園區的每一個環節都被重新設計過一次', '有園區時 Asante 的效果第二行不是原本那一句');
  });

  /* 完整開源一次、學術機構一次的局她也不來（第一條）：那種局放過兩次，錯過的理由不能寫這一局沒有第二次 */
  test('N8 這一格 Halvorsen 錯過的理由不說這一局沒有第二次', async () => {
    assert.equal(typeof HALVORSEN.alt[HZ].miss, 'string', 'Halvorsen 這一格沒有錯過的理由');
    const miss = missOf(await mid(HZ), HALVORSEN);
    assert.ok(!miss.includes('這一局沒有第二次'), 'Halvorsen 這一格錯過的理由說這一局沒有第二次：' + miss);
  });
});

describe('共用事件', () => {
  test('N9 三則共用事件在開源開局閘掉的只有跟開源牴觸的那幾項', async () => {
    const hz = await mid(HZ);
    const GREY = { weights_petition: [false, true, true], oss_catchup: [false, false, true],
      open_weights_hearing: [false, false, true] };
    for (const [id, want] of Object.entries(GREY)) {
      const e = event(id);
      const items = optionItems(hz, e);
      assert.deepEqual(items.map((it) => it.disabled), want, id + ' 哪幾項是灰的不對');
    }
  });

  test('N9 三則共用事件的灰項印開源開局自己的理由與說明，說明是一行', async () => {
    const hz = await mid(HZ);
    const GREY = { weights_petition: [false, true, true], oss_catchup: [false, false, true],
      open_weights_hearing: [false, false, true] };
    for (const [id, want] of Object.entries(GREY)) {
      const e = event(id);
      const items = optionItems(hz, e);
      items.forEach((it, i) => {
        if (!want[i]) return;
        const where = id + ' 第 ' + (i + 1) + ' 項';
        assert.equal(it.reason, e.opts[i].barredWhy[HZ], where + ' 的行內理由');
        assert.equal(typeof it.tag, 'string', where + ' 的說明要是一行');
        assert.equal(it.tag, e.opts[i].barred[HZ](hz), where + ' 的說明不是閘門那一行');
      });
    }
  });

  test('N9 api_distill 在開源開局沒有閘，跟車庫開局相同', async () => {
    const hz = await mid(HZ);
    assert.deepEqual(optionItems(hz, event('api_distill')), optionItems(await mid('garage'), event('api_distill')),
      'api_distill 在這一格跟車庫那一格不一樣');
  });

  test('N9 別的開局這四則共用事件都沒有灰項，說明照原本那一句', async () => {
    for (const key of OTHERS) {
      const state = await mid(key);
      for (const id of ['weights_petition', 'oss_catchup', 'open_weights_hearing', 'api_distill']) {
        optionItems(state, event(id)).forEach((it, i) => {
          assert.ok(!it.disabled, `${key} ${id} 第 ${i + 1} 項是灰的`);
          assert.equal(it.tag, event(id).opts[i].tag, `${key} ${id} 第 ${i + 1} 項的說明被換掉了`);
        });
      }
    }
  });

  test('N11 oss_catchup 前兩項都付不起：這一格只解開那兩項、第 3 項仍是灰的；另外三格照舊整批解開', async () => {
    const e = event('oss_catchup');
    assert.deepEqual(optionItems(await mid(HZ, { money: 0 }), e).map((it) => it.disabled), [false, false, true],
      '這一格前兩項付不起時，只該解開那兩項、第 3 項照舊灰');
    for (const key of OTHERS) {
      assert.deepEqual(optionItems(await mid(key, { money: 0 }), e).map((it) => it.disabled), [false, false, false], key + ' 前兩項付不起時三項都該解開');
    }
  });
});
