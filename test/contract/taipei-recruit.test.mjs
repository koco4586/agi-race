import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 台北那一格（key taipei）證明之前的招募：第一期那一頁演完之前（taipeiPhase 與 taipeiDeclined 都是 0），
 * 招募研究員的說明、招募名單、大量招募與主動來信走台北自己的那一份；那一頁演完之後回到一般的。
 *
 *   H1 說明梯子      證明之前讀台北那一條（L0～L3 各一層、L4 讀 L3）；接受或拒絕過第一期、另外三格讀原本那一條；
 *                   tag.ladders 是 general 與 taipei
 *   H2 三位          TAIPEI_ROSTER 三人：第 1 級、地位 0、公信力 0，價碼與帶的那一項是作者定的數；不在 ROSTER 裡、id 不撞
 *   H3 名單          證明之前具名的只有三位（一般名單夠格的人不出現），證明成立、那一頁還沒演仍是三位；
 *                   那一頁演完（接受或拒絕）之後是一般名單
 *   H4 留著          證明之後還沒招的那幾位仍在名單上；車庫任何時候都沒有這三位
 *   H5 選單上的字    名單上方第一行（有人、沒人）與大量招募的說明：證明之前是台北那一份，之後與另外三格照舊；
 *                   第二行四種情況（台北證明前後、另外三格，有人、沒人）都是同一句、42 欄內，主動來信那一頁也是它
 *   H6 大量招募      證明之前人才 +6～11、不挖對手的人、少抽挖人那一顆亂數，付的是台北的價；證明之後與車庫 +9～15、照舊挖
 *   H7 主動來信      證明之前只來這三位（第 1 級也來）；證明之後這三位不來；turn 與 chance(0.86) 仍在最前面
 *   H8 版面          證明之前的行動選單（游標在招募，能力 0～30）與招募選單在 44、96 欄沒有超寬的行；
 *                   台北那一條四層的字各不相同，96 欄整句放得下
 *   H9 大量招募的價  選單上印的就是扣的：台北證明之前 wage 的基準是台北的價，接受或拒絕過第一期與另外三格是 16
 *
 * 數字寫字面值（作者定的數）。台北那一份裡，三位、選單上那三句與說明梯子（roster.mjs 的 TAIPEI_ROSTER、TAIPEI_HIRE，
 * actions.mjs 的 HIRE_TAIPEI）的字是作者定的，逐字等於快照，由 picked-words.test.mjs 的 PW1 檢查；這一檔檢查形狀與讀法。
 * TAIPEI_ROSTER 在每一條用到時才讀：沒有它的樹上各條各自紅。
 * 這一檔不能 enableAuto()：要收畫面，也要從外面在選單上按數字鍵。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { C, displayWidth, rand, seedRng, strip, unseedRng } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { COMPANIES } = await import('../../src/state.mjs');
const { SG1_TURN } = await import('../../src/storylines/stargate.mjs');
const { ACTIONS, ACT_TAG_ROWS } = await import('../../src/actions.mjs');
const { gameDate, wage } = await import('../../src/derive.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { actionItems } = await import('../../src/loop.mjs');
const RS = await import('../../src/roster.mjs');
const { ROSTER, candidates, hireMenu, hirePage, recruitOffer } = RS;
const { taipeiLine } = await import('../../src/storylines/taipei.mjs');
const { moodWord, stageName, stageOpened } = await import('../../src/core/tables.mjs');

T.setNoPause(true);

const TP = 'taipei';
const OTHERS = COMPANIES.map((co) => co.key).filter((key) => key !== TP);
const HIRE = ACTIONS.find((action) => action.id === 'hire');
/* 三位本土研究員的 id，寫死在這裡當答案，哪三位是設計定的；TAIPEI_ROSTER 本身在用到時才讀 */
const LOCAL_IDS = ['taipei_1', 'taipei_2', 'taipei_3'];
const local = () => RS.TAIPEI_ROSTER;
/* 招募選單上原本的三句 */
const ORIGINAL = {
  some: '你的聲望決定了誰會回你的信。做過的事，也決定了誰不會。',
  none: '目前沒有頂尖人選願意考慮你們 —— 提高公司地位與公信力，名單才會打開。',
  bulk: '一次進十幾個人。沒有明星，但整體水準會往上抬。',
};
/* 招募研究員原本那一條的第一層第一句 */
const GENERAL_FIRST = '頂尖的人不缺工作。他們挑的是十年押在誰身上。（有子選單）';

const tick = () => new Promise((done) => setImmediate(done));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const press = (key) => process.stdin.emit('keypress', key, { name: key });

/*
 * 跑 fn；每一次它停在選單上（掛上 keypress 監聽的那一刻），收那一幀、按 key。數字鍵按下去選單先重畫一幀
 * 再返回，那一幀丟掉。回傳每一幀與 fn 的回傳值（照 people-cap.test.mjs）。
 */
async function drive(fn, key) {
  const frames = [];
  let done = false;
  let error;
  let value;
  T.capBegin();
  const run = Promise.resolve().then(fn).then((got) => { value = got; }).catch((err) => { error = err; })
    .finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 800 && !done; turn++) {
      await tick();
      if (done || !listening()) continue;
      frames.push(T.capEnd(null));
      T.capBegin();
      press(key);
      if (!listening()) { T.capEnd(null); T.capBegin(); }
    }
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  await run;
  assert.equal(error, undefined, String(error && error.stack));
  return { frames, value };
}

/*
 * 在種子 seed 下跑 fn（停在選單上就按 key），回傳 fn 跑完之後它用掉了幾顆亂數（同一顆種子先抽一串，
 * 跑完再抽一顆，看它落在那一串的第幾個）與收到的幀。
 */
async function draws(fn, key, seed) {
  seedRng(seed);
  const seq = Array.from({ length: 8 }, () => rand());
  seedRng(seed);
  let next;
  let got;
  try { got = await drive(fn, key); next = rand(); } finally { unseedRng(); }
  return { used: seq.indexOf(next), first: seq[0], frames: got.frames };
}

/* 在種子 seed 下跑一次 taipeiLine，停在抉擇頁就按 key */
async function line(state, key, seed = 1) {
  seedRng(seed);
  try { return await drive(() => taipeiLine(state), key); } finally { unseedRng(); }
}

/*
 * 台北的中局，還沒證明（第 SG1_TURN - 1 季；能力 40、地位 4，四家對手的能力都在 10 以下）；信任 90、錢夠多，
 * 一般名單上有第 2、3 級的人夠格。ripe 是同一局到了第 20 季：證明成立，第一期那一頁還沒演。
 */
const ready = (over = {}) => makeState({ origin: TP, turn: SG1_TURN - 1, stage: 4, trust: 90, money: 1e9, ...over });
const ripe = (over = {}) => ready({ turn: 20, ...over });
/* 同一份 state 換一個開局（hirePage、candidates 只讀不寫） */
const twin = (state, origin) => ({ ...state, origin });
/* 招募選單上具名的那幾位（不含大量招募與這季先不招人） */
const named = (page) => page.items.map((it) => it.value).filter((value) => value !== 'bulk' && value !== 'none');
const plainOf = (lines) => lines.map(strip);
/* 三位都招過的 state */
const allHired = (state) => ({ ...state, staff: local().map((member) => ({ ...member })) });
/* 一般名單上的人都走了的 state */
const noneLeft = (state) => ({ ...state, lostStaff: ROSTER.map((member) => ({ ...member })) });

describe('招募研究員的說明', () => {
  test('H1 招募研究員的說明：台北第一期演完之前讀台北那一條，演完之後與別的開局讀一般那一條', async () => {
    const { ladders } = HIRE.tag;
    assert.deepEqual(Object.keys(ladders), ['general', 'taipei'],
      '招募研究員那一項的 tag.ladders 不是 general 與 taipei 兩條');
    assert.deepEqual(ladders.taipei.tiers, [0, 10, 20, 30], '台北那一條的層不是能力 0、10、20、30 四層');
    assert.deepEqual(ladders.general.tiers, [0, 10, 20, 30, 40, 50, 60, 70, 80, 90], '原本那一條不是十層');
    assert.equal(ladders.general.marks.length, 2, '原本那一條的側寫不是兩條');
    assert.equal(ladders.general({ cap: 0, marks: {} })[0], GENERAL_FIRST, '原本那一條的第一層換了字');
    const layer = (at) => ladders.taipei({ cap: at, marks: {} });
    for (const cap of [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 60]) {
      const want = layer(Math.min(30, Math.floor(cap / 10) * 10));
      const pre = await ready({ cap });
      assert.deepEqual(HIRE.tag(pre), want, '能力 ' + cap + '：證明之前讀的不是台北那一條的那一層');
      assert.notDeepEqual(HIRE.tag(pre), ladders.general(pre), '能力 ' + cap + '：證明之前跟原本那一條同一組字');
      for (const [where, state] of [['接受過第一期', await ready({ cap, taipeiPhase: 1 })],
        ['拒絕過第一期', await ready({ cap, taipeiDeclined: 1 })],
        ...await Promise.all(OTHERS.map(async (key) => [key, await ready({ cap, origin: key })]))]) {
        assert.deepEqual(HIRE.tag(state), ladders.general(state), '能力 ' + cap + '，' + where + '：沒有讀原本那一條');
      }
    }
  });
});

describe('台北那三位與名單', () => {
  test('H2 台北三位本土研究員的條件、價碼與能力等於測試裡寫死的表，而且不在一般名單裡', () => {
    const ABILITY = ['cap', 'align', 'money', 'debtCut', 'voice'];
    const shape = (member) => ({
      id: member.id, tier: member.tier, stage: member.stage, cred: member.cred, cost: member.cost,
      talent: member.talent, ethic: member.ethic,
      ...Object.fromEntries(ABILITY.filter((key) => member[key] !== undefined).map((key) => [key, member[key]])),
    });
    assert.deepEqual(local().map(shape), [
      { id: 'taipei_1', tier: 1, stage: 0, cred: 0, cost: 1, talent: 5, ethic: 1, cap: 0.06 },
      { id: 'taipei_2', tier: 1, stage: 0, cred: 0, cost: 1, talent: 5, ethic: 2, align: 0.05 },
      { id: 'taipei_3', tier: 1, stage: 0, cred: 0, cost: 1, talent: 3, ethic: 1, money: 6 },
    ], '三位的級別、地位、公信力、價碼、人才、道德敏感度或帶的那一項跟這一條寫死的表不一樣');
    for (const member of local()) {
      for (const key of ['name', 'honor', 'line']) {
        assert.ok(typeof member[key] === 'string' && member[key].length > 0, member.id + ' 沒有 ' + key);
      }
    }
    const general = new Set(ROSTER.map((member) => member.id));
    assert.deepEqual(LOCAL_IDS.filter((id) => general.has(id)), [], 'id 跟 ROSTER 撞了');
    assert.deepEqual(ROSTER.filter((member) => local().includes(member)), [], 'ROSTER 裡有那三位');
  });

  test('H3 台北第一期演完之前，招募名單上具名的只有三位本土研究員，演完之後換成一般名單', async () => {
    for (const [where, probe] of [['還沒證明（第 ' + (SG1_TURN - 1) + ' 季）', await ready()],
      ['證明成立、那一頁還沒演', await ripe()]]) {
      const general = named(hirePage(twin(probe, 'garage')));
      assert.ok(general.length && general.every((id) => !LOCAL_IDS.includes(id)),
        where + '：探針壞了，車庫那一份名單是空的');
      assert.deepEqual(named(hirePage(probe)), LOCAL_IDS, where);
    }
    for (const [key, where] of [['1', '接受'], ['2', '拒絕']]) {
      const played = await ripe();
      const got = await line(played, key);
      assert.equal(got.frames.length, 1, where + '：沒有停在第一期那一頁');
      assert.deepEqual(named(hirePage(played)), named(hirePage(twin(played, 'garage'))), where + '之後不是一般名單');
    }
  });

  test('H4 證明之前招了一位，證明之後另外兩位仍在名單上；車庫任何時候都沒有這三位', async () => {
    const state = await ready();
    await drive(() => hireMenu(state), '2');
    assert.deepEqual(state.staff.map((member) => member.id), ['taipei_1'], '招募選單第 2 項不是第一位本土研究員');
    for (const over of [{ taipeiPhase: 1 }, { taipeiPhase: 2 }, { taipeiDeclined: 1 }, { taipeiDeclined: 2 }]) {
      const after = { ...state, ...over };
      const where = JSON.stringify(over);
      const ids = candidates(after).map((member) => member.id);
      assert.deepEqual(ids.filter((id) => LOCAL_IDS.includes(id)), ['taipei_2', 'taipei_3'], where + '：候選人裡少了');
      assert.deepEqual(named(hirePage(noneLeft(after))), ['taipei_2', 'taipei_3'],
        where + '：一般的人都走了，名單上沒有他們');
    }
    for (let stage = 0; stage <= 6; stage++) {
      for (const over of [{}, { taipeiPhase: 1 }, { taipeiPhase: 2 }, { taipeiDeclined: 1 }]) {
        const garage = await makeState({ stage, trust: 90, money: 1e9, ...over });
        const where = '車庫地位 ' + stage + ' ' + JSON.stringify(over);
        assert.deepEqual(candidates(garage).filter((member) => LOCAL_IDS.includes(member.id)), [], where);
        assert.deepEqual(named(hirePage(noneLeft(garage))), [], where + '：一般的人都走了，名單上有人');
      }
    }
  });
});

describe('招募選單的字與大量招募', () => {
  /* 招募選單那一頁：名單上方那幾行、大量招募的說明、具名的有沒有人 */
  const words = (state) => {
    const page = hirePage(state);
    return { desc: page.desc, bulk: page.items[0].tag, someone: named(page).length > 0 };
  };

  test('H5 台北第一期演完之前，招募名單上方第一行與大量招募的說明印台北的字，名單上沒有人時第一行換另一句', async () => {
    const pre = words(await ready());
    const preNone = words(allHired(await ready()));
    assert.equal(pre.someone, true, '探針壞了：證明之前三位都在，名單是空的');
    assert.equal(preNone.someone, false, '探針壞了：三位都招過，名單上還有人');
    for (const [where, got] of [['有人', pre], ['沒人', preNone]]) {
      assert.ok(typeof got.desc[0] === 'string' && got.desc[0].length > 0, where + '：那一句是空的');
      assert.ok(!Object.values(ORIGINAL).includes(got.desc[0]), where + '：證明之前印原本那一句');
      assert.ok(typeof got.bulk === 'string' && got.bulk.length > 0 && got.bulk !== ORIGINAL.bulk,
        where + '：大量招募印原本那一句');
    }
    assert.notEqual(pre.desc[0], preNone.desc[0], '有人與沒人是同一句');
    assert.equal(pre.bulk, preNone.bulk, '證明之前大量招募的說明，名單上有人與沒人不是同一句');
  });

  test('H5 台北第一期演完之後與別的開局，招募名單上方第一行與大量招募的說明印原本的字', async () => {
    const pre = words(await ready());
    const note = pre.desc[1];
    const cases = [['接受過第一期', { taipeiPhase: 1 }], ['拒絕過第一期', { taipeiDeclined: 1 }],
      ...OTHERS.map((key) => [key, { origin: key }])];
    for (const [where, over] of cases) {
      const some = words(await ready(over));
      const none = words(allHired(noneLeft(await ready(over))));
      assert.deepEqual([some.someone, none.someone], [true, false], where + '：探針壞了');
      assert.deepEqual(some.desc, [ORIGINAL.some, note], where + '（有人）');
      assert.deepEqual(none.desc, [ORIGINAL.none, note], where + '（沒人）');
      assert.deepEqual([some.bulk, none.bulk], [ORIGINAL.bulk, ORIGINAL.bulk], where + '：大量招募');
    }
  });

  test('H5 招募名單上方的第二行，名單上有人與沒人都是同一句，而且放得下', async () => {
    const pre = words(await ready());
    const preNone = words(allHired(await ready()));
    assert.equal(pre.someone, true, '探針壞了：證明之前三位都在，名單是空的');
    assert.equal(preNone.someone, false, '探針壞了：三位都招過，名單上還有人');
    const note = pre.desc[1];
    assert.ok(typeof note === 'string' && note.trim().length > 0, '名單上方第二行是空的');
    assert.ok(displayWidth(note) <= 42, '名單上方第二行 ' + displayWidth(note) + ' 欄（上限 42）：' + note);
    for (const [where, got] of [['有人', pre], ['沒人', preNone]]) {
      assert.equal(got.desc.length, 2, where);
      assert.equal(got.desc[1], note, where + '：第二行不是同一句');
    }
    assert.ok(![pre.desc[0], preNone.desc[0], ...Object.values(ORIGINAL)].includes(note), '第二行跟第一行同一句');
  });

  test('H5 主動來信那一頁的第二行，跟招募名單上方的第二行是同一句', async () => {
    const pre = words(await ready());
    const note = pre.desc[1];
    /* 台北證明之前來的是三位，之後與另外三格來的是第 2 級以上 */
    const writer = ROSTER.find((member) => member.tier >= 2);
    for (const [where, over, member] of [['證明之前', {}, local()[0]], ['接受過第一期', { taipeiPhase: 1 }, writer],
      ...OTHERS.map((key) => [key, { origin: key }, writer])]) {
      const offer = RS.recruitPage(await ready(over), member);
      assert.equal(offer.desc.length, 2, where + '：主動來信那一頁不是兩行');
      assert.equal(offer.desc[1], note, where + '：主動來信那一頁的第二行不是同一句');
    }
  });

  test('H6 台北第一期演完之前，大量招募比較便宜、加的人才較少、不挖對手的人，演完之後跟車庫一樣', async () => {
    const bulkOf = async (over, seed) => {
      const state = await ready(over);
      const caps = state.rivals.map((rival) => rival.cap);
      const base = Object.keys(over).length ? 16 : 14;
      const [talent, money, fee] = [state.talent, state.money, wage(state, base)];
      const got = await draws(() => hireMenu(state), '1', seed);
      assert.equal(state.staff.length, 0, '按的不是大量招募');
      assert.equal(money - state.money, fee, '付的不是大量招募那一筆');
      const poached = state.rivals.some((rival, at) => rival.cap !== caps[at]);
      return { gain: state.talent - talent, used: got.used, poached };
    };
    const SEEDS = Array.from({ length: 60 }, (_, at) => at + 1);
    const pre = [];
    for (const seed of SEEDS) pre.push(await bulkOf({}, seed));
    const gains = pre.map((got) => got.gain);
    assert.ok(gains.every((gain) => gain >= 6 && gain <= 11), '證明之前人才不在 6～11：' + gains.join(' '));
    assert.deepEqual([Math.min(...gains), Math.max(...gains)], [6, 11],
      '證明之前六十局量到的人才沒有剛好碰到 6 與 11 兩端');
    assert.deepEqual(pre.filter((got) => got.poached), [], '證明之前挖了對手的人');
    assert.deepEqual([...new Set(pre.map((got) => got.used))], [1], '證明之前抽的亂數不是一顆');
    for (const [where, over] of [['接受過第一期', { taipeiPhase: 1 }], ['拒絕過第一期', { taipeiDeclined: 1 }],
      ['車庫', { origin: 'garage' }]]) {
      const after = [];
      for (const seed of SEEDS) after.push(await bulkOf(over, seed));
      const range = after.map((got) => got.gain);
      assert.ok(range.every((gain) => gain >= 9 && gain <= 15), where + '：人才不在 9～15：' + range.join(' '));
      assert.deepEqual([Math.min(...range), Math.max(...range)], [9, 15], where);
      assert.ok(after.some((got) => got.poached) && after.some((got) => !got.poached), where + '：挖人那一擲不見了');
      for (const got of after) assert.equal(got.used, got.poached ? 4 : 2, where + '：抽亂數的次數變了');
    }
  });

  test('H9 大量招募的價：選單上印的就是扣的；台北證明之前 wage 的基準是 14，接受或拒絕過第一期與另外三格是 16', async () => {
    const cases = [['證明之前', {}, 14], ['接受過第一期', { taipeiPhase: 1 }, 16], ['拒絕過第一期', { taipeiDeclined: 1 }, 16],
      ...OTHERS.map((key) => [key, { origin: key }, 16])];
    for (const [where, over, base] of cases) {
      for (const cap of [5, 16, 30]) {
        const state = await ready({ cap, ...over });
        const fee = wage(state, base);
        const shown = strip(hirePage(state).items[0].hint);
        assert.ok(shown.startsWith(U.usd(fee) + ' '), where + ' 能力 ' + cap + '：選單上印 ' + shown + '，該是 ' + U.usd(fee));
        const money = state.money;
        await drive(() => hireMenu(state), '1');
        assert.equal(money - state.money, fee, where + ' 能力 ' + cap + '：扣的不是選單上那個價');
      }
    }
    const pre = await ready({ cap: 16 });
    assert.ok(wage(pre, 14) < wage({ ...pre, taipeiPhase: 1 }, 16), '證明之前不比證明之後便宜');
  });
});

describe('主動來信', () => {
  /* 來信那一頁標題上的名字（名字互為字尾時取最長的那一個）；沒有人來信回 null */
  const whoOf = (frames) => {
    if (!frames.length) return null;
    const people = ROSTER.concat(local());
    const rows = plainOf(frames[0]);
    const hits = people.filter((member) => rows.some((row) => row.includes(member.name + ' 主動寫信給你')));
    assert.ok(hits.length, '來信那一頁找不到名字');
    return hits.reduce((best, member) => (member.name.length > best.name.length ? member : best));
  };

  test('H7 主動來信的人，台北第一期演完之前只有三位本土研究員，演完之後這三位與第 1 級的都不來', async () => {
    const SEEDS = Array.from({ length: 150 }, (_, at) => at + 1);
    const pre = await ready();
    const post = await ready({ taipeiPhase: 1 });
    const came = { pre: new Set(), post: new Set() };
    for (const seed of SEEDS) {
      for (const [where, state] of [['pre', pre], ['post', post]]) {
        const got = await draws(() => recruitOffer(state), '2', seed);
        const who = whoOf(got.frames);
        if (who) came[where].add(who);
      }
    }
    assert.deepEqual([...came.pre].map((member) => member.id).sort(), LOCAL_IDS, '證明之前來信的不是那三位');
    assert.ok(came.post.size > 0, '探針壞了：證明之後一封都沒有');
    assert.deepEqual([...came.post].filter((member) => LOCAL_IDS.includes(member.id) || member.tier < 2), [],
      '證明之後來了第 1 級或那三位');
  });

  test('H7 有沒有人主動來信由第一顆亂數決定，有人來才多抽一顆挑是誰', async () => {
    const SEEDS = Array.from({ length: 150 }, (_, at) => at + 1);
    const pre = await ready();
    const post = await ready({ taipeiPhase: 1 });
    for (const seed of SEEDS) {
      for (const [where, state] of [['pre', pre], ['post', post]]) {
        const got = await draws(() => recruitOffer(state), '2', seed);
        const who = whoOf(got.frames);
        assert.equal(!!who, got.first >= 0.86, where + ' 種子 ' + seed + '：有沒有來信不是第一顆亂數決定的');
        assert.equal(got.used, who ? 2 : 1, where + ' 種子 ' + seed + '：抽亂數的次數變了');
      }
    }
    const empty = allHired(await ready());
    for (const seed of SEEDS.slice(0, 40)) {
      const none = await draws(() => recruitOffer(empty), '2', seed);
      assert.deepEqual([none.frames.length, none.used], [0, 1], '三位都招過 種子 ' + seed);
    }
  });

  test('H7 開局頭幾季不會有人主動來信，也不抽亂數', async () => {
    const SEEDS = Array.from({ length: 150 }, (_, at) => at + 1);
    const early = await ready({ turn: 4 });
    for (const seed of SEEDS.slice(0, 40)) {
      const before = await draws(() => recruitOffer(early), '2', seed);
      assert.deepEqual([before.frames.length, before.used], [0, 0], '第 4 季 種子 ' + seed);
    }
  });
});

describe('版面與梯子的形狀', () => {
  /** 在 cols 欄的終端下跑 fn，跑完還原成 100 欄 */
  async function atCols(cols, fn) {
    fixTerm(cols, 44);
    U.syncW();
    try { return await fn(); } finally { fixTerm(100, 44); U.syncW(); }
  }
  const wide = (lines) => lines.filter((row) => displayWidth(strip(row)) > U.screenW);
  /* 行動選單的那一幀，照 loop.mjs 的 actionMenu 組 */
  const actionLines = (state, items, at) => {
    const [mc, mw] = moodWord(state.mood);
    return T.menuLines({
      compact: true, titleOptional: true,
      header: () => header(state, T.menuBudget(items.length, true, ACT_TAG_ROWS)),
      title: gameDate(state) + '：這一季，你要做什麼？',
      desc: ['民意：' + mc + mw + C.reset + '　　你的地位：' + C.Blu +
        stageName(state.origin, state.stage, stageOpened(state)) + C.reset],
    }, items, at);
  };

  test('H8 台北第一期演完之前，行動選單與招募選單在寬窄兩種版面都沒有超寬的行', async () => {
    const { taipei } = HIRE.tag.ladders;
    const over = [];
    for (const [cols, width] of [[46, 44], [98, 96]]) {
      await atCols(cols, async () => {
        assert.equal(U.screenW, width, '探針壞了：終端開 ' + cols + ' 欄，畫面寬不是 ' + width + ' 欄');
        for (const cap of [0, 10, 20, 30]) {
          const state = await ready({ cap, stage: 1 });
          const items = actionItems(state);
          const at = items.findIndex((it) => it.value === 'hire');
          assert.ok(at >= 0, '行動選單上沒有招募研究員');
          assert.deepEqual(items[at].tag, taipei(state), '能力 ' + cap + '：選單上的說明不是台北那一條');
          for (const row of wide(actionLines(state, items, at))) {
            over.push(width + ' 欄 行動選單 能力 ' + cap + '：' + displayWidth(strip(row)) + ' 欄 ' + strip(row));
          }
        }
        for (const [who, probe] of [['三位都在', await ready()], ['三位都招過', allHired(await ready())]]) {
          const page = hirePage(probe);
          for (let i = 0; i < page.items.length; i++) {
            for (const row of wide(T.menuLines({ header: () => statusStrip(probe), ...page }, page.items, i))) {
              over.push(width + ' 欄 招募選單' + who + ' 游標 ' + i + '：' +
                displayWidth(strip(row)) + ' 欄 ' + strip(row));
            }
          }
        }
      });
    }
    assert.deepEqual(over, [], over.slice(0, 8).join('\n  '));
  });

  test('H8 招募研究員的說明，台北那一條的每一句在寬版面都整句放得下', async () => {
    const { taipei } = HIRE.tag.ladders;
    const over = [];
    const [cols, width] = [98, 96];
    await atCols(cols, async () => {
      assert.equal(U.screenW, width, '探針壞了：終端開 ' + cols + ' 欄，畫面寬不是 ' + width + ' 欄');
      for (const at of taipei.tiers) {
        for (const row of taipei({ cap: at, marks: {} })) {
          if (displayWidth(row) <= U.screenW - 8) continue;
          over.push('台北那一條 能力 ' + at + '：' + displayWidth(row) + ' 欄 ' + row);
        }
      }
    });
    assert.deepEqual(over, [], over.slice(0, 8).join('\n  '));
  });

  test('H8 招募研究員的說明，台北那一條的四層各不相同', () => {
    const { taipei } = HIRE.tag.ladders;
    const texts = taipei.tiers.map((at) => taipei({ cap: at, marks: {} }).join('|'));
    assert.equal(new Set(texts).size, 4, '台北那一條有兩層是同一組字');
  });
});
