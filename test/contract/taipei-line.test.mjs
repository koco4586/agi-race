import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 台北那一格（key taipei）：不走通用的星際之門，走 storylines/taipei.mjs 自己的兩期；起始加成、訓練折扣、地位名。
 *
 *   T1  起始加成    fx 作用在全 0 的探針（帶一份 newRivals 的通用對手初值）：算力 +4、錢 +9、人才 −4，
 *                   Heliacal、Signatory 的能力與對齊 ×1.7（作者定的數），別的欄位與另外兩家不動
 *   T1b 開局的對手  newGame 造的局（四個難度）：台北局 Heliacal、Signatory 是 newRivals 通用初值 × 1.7，長明與 Antecessor
 *                   跟通用初值一樣；別的開局四家都是通用初值
 *   T2  路由        newGame 之後 taipeiPhase／taipeiDeclined／taipeiLean 是 0／0／false；SG_ROUTE.taipei 是 'own'；
 *                   通用兩期對台北不動 state、不抽亂數；走完自己的兩期，stargate、stargate2、stargateDeclined 一直是 false
 *   T3  證明        過通用第一期的三道底線，能力不低於還活著的 Heliacal 與 Signatory（解散的不比，兩家都解散照演）
 *   T4  接受第一期  算力 +8～12、buildQ 9、buildPer 2.2、信任 +5、民意 +5、人才 +8，錢與董事會不動，時間線 historic
 *   T5  拒絕第一期  信任 +10、民意 +6、董事會 −12，活著的 agg 最高那一家 agg ×1.22、能力 +4；不記好事；之後兩期都不來
 *   T6  第二期時機  taipeiPhase 1、沒拒絕過、stage ≥ 5 才演，錢是 0 也演；證明與第五階同時成立，一次呼叫只演第一期
 *   T7  接受第二期  算力 +12～18、buildQ 11、buildPer 3.0，長明的 agg 經 pushAgg +0.10（解散不動、AGG_MAX 之上不拉回）
 *   T8  拒絕第二期  信任 +8、民意 +5、監管 −4、董事會 −8，taipeiDeclined 2；不記好事；之後不再問
 *   T9  擴建        台北 taipeiPhase 0／1／2 的價是 price(25)／price(20)／price(15)、實扣等於它；別的開局一律 price(25)
 *   T10 維運        台北第二期比第一期少的維運等於算力那一項的三成；別的開局不看 taipeiPhase
 *   T11 事故        台北第二期一件新事故扣民意 12、有新事故那一季下限 −30；第一期與車庫扣 6、下限 −15
 *   T12 錢為負      台北第二期 checkEnd 不回 BANKRUPT、brokeQ 照數；decayQuarter 照扣人才 4、董事會 6，紅字換 TAIPEI_BROKE_WARN
 *   T13 訓練折扣    台北第 0～1 級七折、第 2 級 0.85、第 3 級起原價（作者定的數）：選單價、實扣、儀表板「一次訓練」「這帶來」
 *                   與資金變紅兩處同一個價；trainCost 不動
 *   T13b 每一級的頭尾  訓練的實際價碼（trainPrice）在每一級的頭尾（9.9／10、19.9／20、29.9／30）：台北第 0～1 級是
 *                   round0(trainCost × 0.7)、第 2 級 round0(trainCost × 0.85)、第 3 級起等於 trainCost；別的開局每一級都等於 trainCost
 *   T14 陸續交貨    台北推 BUILD_NEWS.taipei 那一組（索引照季數），車庫推原本那一組；亂數一樣多
 *   T15 時間線、規則頁、組頁  接受記 historic、拒絕記 policy；規則頁台北跟車庫、國防部同一頁；三支組頁不寫 state、不抽亂數
 *   T16 兩位傳奇    Asante 台北版讀 taipeiPhase、Halvorsen 台北版讀 taipeiLean（第一期那一頁的算力低於 23，接受拒絕都記）；
 *                   抉擇頁、收下那一頁、錯過的理由讀 alt
 *   T16b 第二期之後  兩位的台北版只在第二期之前進池子：Asante 接了第二期不進（那一頁寫的是第一批機櫃）、Halvorsen 接了第二期
 *                   不進（設計定的）；別的開局照原本的前提（園區、拒絕那座機器、開源那一格的算力），taipeiPhase 帶什麼都不影響
 *   T17 地位名      STAGE_NAMES.taipei 七個、每個 14 欄內、任兩個合計 28 欄內；別的開局讀 STAGES；
 *                   checkStage、儀表板、狀態條、升階頁用台北那一組
 *   T18 沒有佔位    台北那一線玩家看得到的每一格（兩期的三種頁、四條路的時間線與停在第一期那一行、陸續交貨、錢為負、
 *                   七階、升階頁內文、兩位傳奇台北版、證明之前的招募說明與選單、三位本土研究員）非空、沒有「（佔位」
 *   T19 寬度與內文  同一批格，每一格不寬於它的上限（選單 label 10、hint 40、tag 44；標題 42、金框標題 35；內文一行 80…）；
 *                   STAGE_BODY.taipei 第 0 階 null、第 1～6 階一段 2～5 行；跟開源那一組、STAGE_EVENTS 不同；升階頁讀它
 *                   （讀季的那幾句照 stageBody 換，四季的字由 season-words.test.mjs 檢查）
 *   T20 行動說明    擴建算力叢集照兩期讀台北四條（證明之前、接受第一期、停在第一期、接受第二期、拒絕第一期）；訓練與募資
 *                   在 taipeiEarly（第 0～1 級）讀台北那兩層、第 2 級起讀原本那一條；招募的短說明證明之前換一句；
 *                   另外三格照舊；這幾格沒有佔位、不寬於上限、各不相同
 *   T21 人才虹吸    Dean 的虹吸證明之前、接受第一期、拒絕第一期都抽得到三位本土研究員；虹吸開著三位的價乘 0.7
 *
 * runBuildQueue、settleCashflow、decayQuarter 不匯出：T10、T12、T14 走 tickEconomy（維運讀 state.acct 那一筆）。
 * 數字寫字面值（作者定的數）；字是設計定的，這一檔檢查形狀、寬度與讀法，不檢查字面。storylines/taipei.mjs 在每一條用到時才載入：
 * 沒有那一檔的樹上各條各自紅。這一檔不能 enableAuto()：要收畫面，也要從外面在抉擇頁按數字鍵。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { C, padL, rand, round0, seedRng, strip, unseedRng, usd, usdDown, wrap } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { COMPANIES, COMPANY_BY_KEY, DIFFS, newGame, newRivals } = await import('../../src/state.mjs');
const { SG1_CAP, SG1_STAGE, SG1_TURN, SG_ROUTE, stargateOffer, stargatePhase2 } = await import('../../src/storylines/stargate.mjs');
const { AGG_MAX } = await import('../../src/core/agg.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { hireCost, price, taipeiEarly, trainCost, trainPrice, wage } = await import('../../src/derive.mjs');
const { actionItems } = await import('../../src/loop.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { BUILD_NEWS, TAIPEI_BROKE_WARN, tickEconomy } = await import('../../src/economy.mjs');
const { STAGE_BODY, STAGE_EVENTS, checkStage, publicTick, stageBody, stagePage } = await import('../../src/opinion.mjs');
const { ROSTER, TAIPEI_ROSTER, hirePage } = await import('../../src/roster.mjs');
const { checkEnd } = await import('../../src/endings.mjs');
const { rulesScreen } = await import('../../src/rules.mjs');
const { LEGENDS, grantLegend, legendReady } = await import('../../src/legends/legends.mjs');
const { missOf } = await import('../../src/missed.mjs');
const { STAGES, STAGE_NAMES, stageName } = await import('../../src/core/tables.mjs');

T.setNoPause(true);

const TP = 'taipei';
const OTHERS = COMPANIES.map((co) => co.key).filter((key) => key !== TP);
const TRAIN = ACTIONS.find((action) => action.id === 'train');
const BUILD = ACTIONS.find((action) => action.id === 'compute');
const ASANTE = LEGENDS.find((legend) => legend.id === 'asante');
const HALVORSEN = LEGENDS.find((legend) => legend.id === 'halvorsen');
/* decayQuarter 錢為負那一句的原句 */
const BROKE_WARN = '⚠ 現金流已經是負的。下一季再補不上，公司就會進入破產程序。';
/* 兩期會動到的欄位 */
const FIELDS = ['compute', 'money', 'trust', 'mood', 'talent', 'board', 'reg', 'debt', 'cap', 'align'];

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const press = (key) => process.stdin.emit('keypress', key, { name: key });

/*
 * 跑 fn；每一次它停在選單上（掛上 keypress 監聽的那一刻），收那一幀、按 key。數字鍵按下去選單先重畫一幀
 * 再返回，那一幀丟掉。回傳每一幀、最後一鍵之後畫的行（rest，原樣含色碼）與 fn 的回傳值（照 people-cap.test.mjs）。
 */
async function drive(fn, key) {
  const frames = [];
  let done = false;
  let error;
  let value;
  let rest = [];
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
    rest = T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  await run;
  assert.equal(error, undefined, '跑的那一段丟了錯：' + String(error && error.stack));
  return { frames, rest, value };
}

/* 收 fn 畫的每一行（去色碼） */
async function draw(fn) {
  const prev = T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(prev); }
  return lines.map(strip);
}

/* 在種子 seed 下跑一次 taipeiLine，停在抉擇頁就按 key */
async function line(state, key, seed = 1) {
  const { taipeiLine } = await import('../../src/storylines/taipei.mjs');
  seedRng(seed);
  try { return await drive(() => taipeiLine(state), key); } finally { unseedRng(); }
}

const plainOf = (lines) => lines.map(strip);
/* 一段內文畫出來的那幾行（eventLines 的內文：三格縮排，寬 screenW - 6） */
const rowsOf = (para) => wrap(para, U.screenW - 6).map((row) => '   ' + row);
const hasPara = (lines, para) => rowsOf(para).every((row) => lines.includes(row));
/* 金框裡的標題 */
function titlesOf(lines) {
  const got = [];
  for (const row of lines) {
    const hit = row.match(/^\s*║ [★✦] {2}(.*?)(?: {2}✦)? ║\s*$/);
    if (hit) got.push(hit[1]);
  }
  return got;
}
/* 標題列：畫面上帶公司名與「 · 」的那一行（去色碼） */
const titleOf = (lines, state) => strip(lines.find((row) => strip(row).includes(state.company + ' · ')) || '');

/* 證明成立的台北中局：第 20 季、能力 50、地位 3（四家對手的能力都在 10 以下） */
const ripe = (over = {}) => makeState({ origin: TP, turn: 20, cap: 50, stage: 3, ...over });
const rivalOf = (state, key) => state.rivals.find((rival) => rival.key === key);
const fieldsOf = (state) => Object.fromEntries(FIELDS.map((key) => [key, state[key]]));
const aggsOf = (state) => state.rivals.map((rival) => [rival.key, rival.agg, rival.cap]);
const graceOf = (state) => JSON.stringify([state.grace, state.goodDeeds]);

describe('開局與路由', () => {
  test('T1 台北開局的起始加成：算力與錢增加、人才減少，Heliacal、Signatory 的能力與對齊調高，其餘不動', () => {
    const probe = { compute: 0, talent: 0, trust: 0, money: 0, board: 0, cap: 0, align: 0, mood: 0, debt: 0, reg: 0,
      rivals: newRivals(1) };
    COMPANY_BY_KEY[TP].fx(probe);
    const { rivals, ...fields } = probe;
    assert.deepEqual(fields,
      { compute: 4, talent: -4, trust: 0, money: 9, board: 0, cap: 0, align: 0, mood: 0, debt: 0, reg: 0 },
      '台北的 fx 作用在全 0 的探針上：該是算力 +4、錢 +9、人才 −4，其餘欄位不動');
    const US = ['helion', 'covenant'];
    assert.deepEqual(rivals, newRivals(1).map((rival) => (US.includes(rival.key)
      ? { ...rival, cap: rival.cap * 1.7, align: rival.align * 1.7 } : rival)), 'Heliacal、Signatory 的能力與對齊該 ×1.7，另外兩家不動');
  });

  test('T1b newGame 造的台北局 Heliacal、Signatory 開局 ×1.7，另兩家與別的開局照通用初值', () => {
    const US = ['helion', 'covenant'];
    for (const diff of Object.values(DIFFS)) {
      const plain = newRivals(diff.agg);
      for (const co of COMPANIES) {
        const want = plain.map((rival) => (co.key === TP && US.includes(rival.key)
          ? { ...rival, cap: rival.cap * 1.7, align: rival.align * 1.7 } : rival));
        assert.deepEqual(newGame(co, diff).rivals, want, co.key + '（' + diff.key + '）：開局的對手初值不對'
          + '（台北局的 Heliacal、Signatory 該是通用初值 ×1.7，其餘照通用初值）');
      }
    }
  });

  test('T2 每一個開局的新局，台北的兩期都還沒接受、也沒拒絕，taipeiLean 是 false', () => {
    for (const co of COMPANIES) {
      const state = newGame(co, DIFFS.normal);
      assert.deepEqual([state.taipeiPhase, state.taipeiDeclined, state.taipeiLean], [0, 0, false],
        co.key + '：newGame 之後 [taipeiPhase, taipeiDeclined, taipeiLean] 該是 [0, 0, false]');
    }
  });

  test('T2 通用的星際之門兩期碰到台北開局就返回，不改 state、不抽亂數', async () => {
    assert.equal(SG_ROUTE[TP], 'own', 'SG_ROUTE.taipei 該是 own（台北走自己的兩期）');
    for (const [name, fn, over] of [['stargateOffer', stargateOffer, {}],
      ['stargatePhase2', stargatePhase2, { stargate: true }]]) {
      const state = await ripe({ turn: 30, cap: 60, stage: 5, money: 1e9, ...over });
      const before = JSON.stringify(state);
      seedRng(31);
      const plain = rand();
      seedRng(31);
      let next;
      try { await fn(state); next = rand(); } finally { unseedRng(); }
      assert.equal(JSON.stringify(state), before, name + ' 動到了台北的 state');
      assert.equal(next, plain, name + ' 對台北抽了亂數');
    }
  });

  test('T2 走完台北自己的兩期，通用星際之門的三個旗標都還是 false', async () => {
    for (const keys of [['1', '1'], ['1', '2'], ['2']]) {
      const state = await ripe();
      for (const key of keys) {
        const got = await line(state, key);
        assert.equal(got.frames.length, 1, keys.join('、') + '：沒有停在抉擇頁');
        assert.deepEqual([state.stargate, state.stargate2, state.stargateDeclined], [false, false, false],
          keys.join('、') + '：寫了通用星際之門的旗標');
        state.stage = 5;
      }
    }
  });
});

describe('第一期', () => {
  test('T3 台北第一期要季數、能力、地位都到門檻，而且能力不低於還活著的 Heliacal、Signatory 才演', async () => {
    const plays = async (over, setup = () => {}) => {
      const state = await ripe(over);
      setup(state);
      const before = JSON.stringify(state);
      const got = await line(state, '1');
      if (!got.frames.length) assert.equal(JSON.stringify(state), before, '沒有演卻動了 state');
      return got.frames.length === 1;
    };
    for (const key of ['helion', 'covenant']) {
      assert.equal(await plays({}, (state) => { rivalOf(state, key).cap = state.cap + 0.1; }), false,
        key + ' 比玩家高一點還演');
      assert.equal(await plays({}, (state) => { rivalOf(state, key).cap = state.cap; }), true, key + ' 跟玩家一樣高沒演');
    }
    assert.equal(await plays({}, (state) => { rivalOf(state, 'changming').cap = 99; rivalOf(state, 'aurelian').cap = 99; }),
      true, '長明與 Antecessor 比玩家高就不演');
    assert.equal(await plays({ turn: SG1_TURN - 1 }), false, 'turn ' + (SG1_TURN - 1) + ' 演了');
    assert.equal(await plays({ turn: SG1_TURN }), true, 'turn ' + SG1_TURN + ' 沒演');
    assert.equal(await plays({ cap: SG1_CAP - 0.1 }), false, '能力低於第一期的門檻演了');
    assert.equal(await plays({ stage: SG1_STAGE - 1 }), false, '地位低於第一期的門檻演了');
    const gone = (state) => {
      for (const key of ['helion', 'covenant']) Object.assign(rivalOf(state, key), { alive: false, cap: 99 });
    };
    assert.equal(await plays({}, gone), true, 'Heliacal 與 Signatory 都解散、能力比玩家高，沒演');
  });

  test('T4 接受台北第一期：算力、信任、民意、人才增加，之後幾季陸續交貨，錢與董事會信心不動', async () => {
    const { taipeiGoldPage } = await import('../../src/storylines/taipei.mjs');
    const adds = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      const state = await ripe();
      const was = fieldsOf(state);
      const tlCount = state.timeline.length;
      const got = await line(state, '1', seed);
      const where = '種子 ' + seed;
      assert.equal(got.frames.length, 1, where + '：沒有停在抉擇頁');
      const add = state.compute - was.compute;
      assert.ok(Number.isInteger(add) && add >= 8 && add <= 12, where + '：算力 +' + add);
      adds.add(add);
      assert.deepEqual(fieldsOf(state), { ...was, compute: was.compute + add, trust: was.trust + 5, mood: was.mood + 5,
        talent: was.talent + 8 }, where + '：接受第一期之後該是算力 +' + add + '、信任 +5、民意 +5、人才 +8，其餘欄位不動');
      assert.deepEqual([state.buildQ, state.buildPer, state.taipeiPhase, state.taipeiDeclined], [9, 2.2, 1, 0],
        where + '：接受第一期之後 [buildQ, buildPer, taipeiPhase, taipeiDeclined] 該是 [9, 2.2, 1, 0]');
      assert.equal(state.timeline.length, tlCount + 1, where + '：時間線不是多一筆');
      assert.equal(state.timeline.at(-1).kind, 'historic', where + '：接受第一期的時間線該是 historic');
      assert.deepEqual([...new Set(titlesOf(plainOf(got.rest)))], [taipeiGoldPage(state, 1, add).title], where + '：金框');
    }
    assert.ok(adds.has(8) && adds.has(12), '四十個種子沒有碰到 8 與 12：' + [...adds].join('、'));
  });

  test('T5 拒絕台北第一期：信任與民意上升，董事會信心下降，其餘欄位不動', async () => {
    const state = await ripe();
    const was = fieldsOf(state);
    const got = await line(state, '2');
    assert.equal(got.frames.length, 1, '沒有停在抉擇頁');
    assert.deepEqual(fieldsOf(state), { ...was, trust: was.trust + 10, mood: was.mood + 6, board: was.board - 12 },
      '拒絕第一期之後該是信任 +10、民意 +6、董事會 −12，其餘欄位不動');
  });

  test('T5 拒絕台北第一期：還在的對手裡激進度最高的那一家，激進度與能力上升，其餘對手不動', async () => {
    const state = await ripe();
    /* 解散的 Heliacal agg 最高：被推的是活著的裡最高的長明 */
    const AGG = { helion: 2.0, changming: 1.5, aurelian: 0.9, covenant: 1.1 };
    for (const rival of state.rivals) rival.agg = AGG[rival.key];
    rivalOf(state, 'helion').alive = false;
    const rivalsWas = aggsOf(state);
    const got = await line(state, '2');
    assert.equal(got.frames.length, 1, '沒有停在抉擇頁');
    assert.deepEqual(aggsOf(state), rivalsWas.map(([key, agg, cap]) =>
      (key === 'changming' ? [key, agg * 1.22, cap + 4] : [key, agg, cap])), '被推的不是活著的 agg 最高那一家');
  });

  test('T5 拒絕台北第一期不算一件好事', async () => {
    const state = await ripe();
    const graceWas = graceOf(state);
    const got = await line(state, '2');
    assert.equal(got.frames.length, 1, '沒有停在抉擇頁');
    assert.equal(graceOf(state), graceWas, '拒絕第一期記了好事');
  });

  test('T5 拒絕台北第一期：記下拒絕過，時間線多一筆 policy，不排陸續交貨', async () => {
    const state = await ripe();
    const tlCount = state.timeline.length;
    const got = await line(state, '2');
    assert.equal(got.frames.length, 1, '沒有停在抉擇頁');
    assert.deepEqual([state.taipeiPhase, state.taipeiDeclined, state.buildQ], [0, 1, 0],
      '拒絕第一期之後 [taipeiPhase, taipeiDeclined, buildQ] 該是 [0, 1, 0]');
    assert.equal(state.timeline.length, tlCount + 1, '時間線不是多一筆');
    assert.equal(state.timeline.at(-1).kind, 'policy', '拒絕第一期的時間線該是 policy');
  });

  test('T5 拒絕台北第一期之後，地位與季數再高也不再來問', async () => {
    const state = await ripe();
    const got = await line(state, '2');
    assert.equal(got.frames.length, 1, '沒有停在抉擇頁');
    Object.assign(state, { stage: 6, turn: 40 });
    const after = JSON.stringify(state);
    assert.equal((await line(state, '1')).frames.length, 0, '拒絕第一期之後又問了');
    assert.equal(JSON.stringify(state), after, '拒絕第一期之後地位 6、第 40 季再呼叫一次，動到了 state');
  });
});

describe('第二期', () => {
  test('T6 台北第二期在接受過第一期、沒拒絕過、地位到第五階時才演，錢是 0 也演', async () => {
    for (const over of [{ taipeiPhase: 1, stage: 4 }, { taipeiPhase: 1, stage: 5, taipeiDeclined: 1 }]) {
      const state = await ripe(over);
      const before = JSON.stringify(state);
      assert.equal((await line(state, '1')).frames.length, 0, JSON.stringify(over) + ' 演了第二期');
      assert.equal(JSON.stringify(state), before, JSON.stringify(over) + ' 沒演第二期，卻動了 state');
    }
    const broke = await ripe({ taipeiPhase: 1, stage: 5, money: 0 });
    assert.equal((await line(broke, '1')).frames.length, 1, '錢是 0 沒有演第二期');
    assert.equal(broke.taipeiPhase, 2, '錢是 0 演了第二期之後 taipeiPhase 該是 2');
  });

  test('T6 台北兩期的條件同時成立時，一季只演一期，先第一期再第二期，演過就不再問', async () => {
    const both = await ripe({ stage: 5 });
    assert.equal((await line(both, '1')).frames.length, 1, '證明與第五階同時成立，那一次不是只演一頁');
    assert.equal(both.taipeiPhase, 1, '同一次呼叫演了兩期');
    assert.equal((await line(both, '1')).frames.length, 1, '下一次呼叫沒有演第二期');
    assert.equal(both.taipeiPhase, 2, '下一次呼叫演完第二期，taipeiPhase 該是 2');
    assert.equal((await line(both, '1')).frames.length, 0, '第二期演過之後又問了');
  });

  test('T7 接受台北第二期：算力增加、之後幾季陸續交貨，還在的長明激進度上升，其餘欄位與對手不動', async () => {
    const adds = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      const state = await ripe({ taipeiPhase: 1, stage: 5 });
      const was = fieldsOf(state);
      const rivalsWas = aggsOf(state);
      const got = await line(state, '1', seed);
      const where = '種子 ' + seed;
      assert.equal(got.frames.length, 1, where + '：沒有停在抉擇頁');
      const add = state.compute - was.compute;
      assert.ok(Number.isInteger(add) && add >= 12 && add <= 18, where + '：算力 +' + add);
      adds.add(add);
      assert.deepEqual(fieldsOf(state), { ...was, compute: was.compute + add }, where + '：接受第二期之後只有算力 +' + add + '，其餘欄位不動');
      assert.deepEqual([state.buildQ, state.buildPer, state.taipeiPhase, state.taipeiDeclined], [11, 3, 2, 0],
        where + '：接受第二期之後 [buildQ, buildPer, taipeiPhase, taipeiDeclined] 該是 [11, 3, 2, 0]');
      assert.equal(state.timeline.at(-1).kind, 'historic', where + '：接受第二期的時間線該是 historic');
      const others = (rows) => rows.filter(([key]) => key !== 'changming');
      assert.deepEqual(others(aggsOf(state)), others(rivalsWas), where + '：動到了長明以外的對手');
    }
    assert.ok(adds.has(12) && adds.has(18), '四十個種子沒有碰到 12 與 18：' + [...adds].join('、'));
    for (const [from, to] of [[0.5, 0.6], [1.05, 1.15], [AGG_MAX - 0.04, AGG_MAX], [AGG_MAX + 0.2, AGG_MAX + 0.2]]) {
      const state = await ripe({ taipeiPhase: 1, stage: 5 });
      rivalOf(state, 'changming').agg = from;
      await line(state, '1');
      const got = rivalOf(state, 'changming').agg;
      assert.ok(Math.abs(got - to) < 1e-12, '長明 agg ' + from + ' → ' + got + '，應該是 ' + to);
    }
    const gone = await ripe({ taipeiPhase: 1, stage: 5 });
    Object.assign(rivalOf(gone, 'changming'), { alive: false, agg: 0.5 });
    await line(gone, '1');
    assert.equal(rivalOf(gone, 'changming').agg, 0.5, '長明解散了還推它');
    assert.equal(gone.taipeiPhase, 2, '長明解散的局接受第二期，taipeiPhase 該是 2');
  });

  test('T8 拒絕台北第二期：信任與民意上升，監管與董事會信心下降，其餘欄位與對手不動', async () => {
    const state = await ripe({ taipeiPhase: 1, stage: 5 });
    const was = fieldsOf(state);
    const rivalsWas = aggsOf(state);
    assert.equal((await line(state, '2')).frames.length, 1, '沒有停在抉擇頁');
    assert.deepEqual(fieldsOf(state),
      { ...was, trust: was.trust + 8, mood: was.mood + 5, reg: was.reg - 4, board: was.board - 8 },
      '停在第一期之後該是信任 +8、民意 +5、監管 −4、董事會 −8，其餘欄位不動');
    assert.deepEqual(aggsOf(state), rivalsWas, '停在第一期動到了對手');
  });

  test('T8 拒絕台北第二期不算一件好事', async () => {
    const state = await ripe({ taipeiPhase: 1, stage: 5 });
    const graceWas = graceOf(state);
    assert.equal((await line(state, '2')).frames.length, 1, '沒有停在抉擇頁');
    assert.equal(graceOf(state), graceWas, '停在第一期記了好事');
  });

  test('T8 拒絕台北第二期：停在第一期、記下拒絕過，時間線多一筆 policy，不排新的交貨', async () => {
    const state = await ripe({ taipeiPhase: 1, stage: 5 });
    const tlCount = state.timeline.length;
    assert.equal((await line(state, '2')).frames.length, 1, '沒有停在抉擇頁');
    assert.deepEqual([state.taipeiPhase, state.taipeiDeclined, state.buildQ], [1, 2, 0],
      '停在第一期之後 [taipeiPhase, taipeiDeclined, buildQ] 該是 [1, 2, 0]');
    assert.equal(state.timeline.length, tlCount + 1, '時間線不是多一筆');
    assert.equal(state.timeline.at(-1).kind, 'policy', '停在第一期的時間線該是 policy');
  });

  test('T8 拒絕台北第二期之後，地位與季數再高也不再來問', async () => {
    const state = await ripe({ taipeiPhase: 1, stage: 5 });
    assert.equal((await line(state, '2')).frames.length, 1, '沒有停在抉擇頁');
    Object.assign(state, { stage: 6, turn: 40 });
    const after = JSON.stringify(state);
    assert.equal((await line(state, '1')).frames.length, 0, '停在第一期之後又問了');
    assert.equal(JSON.stringify(state), after, '停在第一期之後地位 6、第 40 季再呼叫一次，動到了 state');
  });
});

describe('兩期之後的帳', () => {
  test('T9 擴建的價錢：台北每接受一期就便宜一截，別的開局不變，選單上的價等於實際扣的錢', async () => {
    /* 選單價要等於 price(base)，按下去扣的錢等於選單價；回傳選單價 */
    const buildCost = async (origin, phase, base) => {
      const state = await makeState({ origin, taipeiPhase: phase });
      const where = origin + ' 帶 taipeiPhase ' + phase;
      const menu = BUILD.costOf(state);
      assert.equal(menu, price(state, base), where + '：擴建價不是 price(' + base + ')');
      const was = state.money;
      seedRng(5);
      try { BUILD.run(state); } finally { unseedRng(); }
      assert.equal(was - state.money, menu, where + '：實扣跟選單價不一樣');
      return menu;
    };
    const paid = [];
    for (const [phase, base] of [[0, 25], [1, 20], [2, 15]]) paid.push(await buildCost(TP, phase, base));
    assert.ok(paid[0] > paid[1] && paid[1] > paid[2], '三個價沒有一個比一個低：' + paid.join('、'));
    for (const key of OTHERS) for (const phase of [0, 1, 2]) await buildCost(key, phase, 25);
  });

  test('T10 維運：台北第二期比第一期少的量等於算力那一項的三成；別的開局不受 taipeiPhase 影響', async () => {
    const upkeep = async (origin, phase, compute) => {
      const state = await makeState({ origin, taipeiPhase: phase, compute });
      state.acct = {};
      seedRng(9);
      try { tickEconomy(state); } finally { unseedRng(); }
      return -state.acct['維運'];
    };
    const first = await upkeep(TP, 1, 120);
    const term = first - await upkeep(TP, 1, 0);
    const second = await upkeep(TP, 2, 120);
    assert.ok(term > 0, '量不到算力那一項');
    assert.ok(Math.abs((first - second) - term * 0.3) < first * 1e-12,
      '少的量 ' + (first - second) + '，算力那一項的三成是 ' + term * 0.3);
    assert.equal(await upkeep(TP, 0, 120), first, '台北第一期就動了維運');
    for (const key of OTHERS) {
      const plain = await upkeep(key, 0, 120);
      for (const phase of [1, 2]) assert.equal(await upkeep(key, phase, 120), plain, key + ' 帶 taipeiPhase ' + phase);
    }
  });

  test('T11 台北第二期出了新事故的那一季，民意扣兩倍、單季跌幅的上限放寬，其餘情形照一般的扣法', async () => {
    /* 民意 60、能力 40（世界 L4）、落差 5.6、熱度 1、沒有掩蓋：事故以外的項加起來是 0 */
    const moodAfter = async (origin, phase, newInc, over = {}) => {
      const state = await makeState({ origin, taipeiPhase: phase, mood: 60, heat: 1, coverups: 0,
        lastIncCount: 2, incidents: 2 + newInc, lastWorldCap: undefined, ...over });
      seedRng(3);
      try { publicTick(state); } finally { unseedRng(); }
      return state.mood;
    };
    assert.equal(await moodAfter(TP, 2, 1), 48, '台北第二期一件新事故不是扣 12');
    assert.equal(await moodAfter(TP, 2, 4), 30, '台北第二期四件新事故沒有掉到 −30');
    for (const [origin, phase] of [[TP, 1], [TP, 0], ['garage', 2]]) {
      assert.equal(await moodAfter(origin, phase, 1), 54, origin + ' 第 ' + phase + ' 期一件新事故不是扣 6');
      assert.equal(await moodAfter(origin, phase, 4), 45, origin + ' 第 ' + phase + ' 期沒有夾在 −15');
    }
    assert.equal(await moodAfter(TP, 2, 0, { coverups: 40 }), 45, '台北第二期沒有新事故的季沒有夾在 −15');
  });

  test('T12 錢連兩季低於破產線，台北接受第二期之後不會破產，沒接受第二期的與車庫照樣破產', async () => {
    const twoQuarters = async (origin, phase) => {
      const state = await makeState({ origin, taipeiPhase: phase, money: -1e6, brokeQ: 0 });
      assert.ok(state.money < -trainCost(state), '探針壞了：錢 ' + state.money + ' 不低於 −trainCost');
      return [checkEnd(state), state.brokeQ, checkEnd(state), state.brokeQ];
    };
    assert.deepEqual(await twoQuarters(TP, 2), [null, 1, null, 2], '台北第二期');
    for (const [origin, phase] of [[TP, 1], [TP, 0], ['garage', 2]]) {
      assert.deepEqual(await twoQuarters(origin, phase), [null, 1, ['BANKRUPT'], 2], origin + ' 第 ' + phase + ' 期');
    }
  });

  /* 帳上有 money 這麼多錢的一局，董事會信心與人才都是 50，跑一次季末結算（decayQuarter 在裡面），回傳跑完的 state */
  const quarter = async (origin, phase, money) => {
    const state = await makeState({ origin, taipeiPhase: phase, money, board: 50, talent: 50 });
    seedRng(11);
    try { tickEconomy(state); } finally { unseedRng(); }
    return state;
  };

  test('T12 錢是負的那一季，台北接受第二期之後照樣扣人才與董事會信心，扣的跟第一期、車庫一樣多', async () => {
    for (const [origin, phase] of [[TP, 2], [TP, 1], ['garage', 2]]) {
      const where = origin + ' 第 ' + phase + ' 期';
      const poor = await quarter(origin, phase, -1e6);
      const rich = await quarter(origin, phase, 1e6);
      assert.ok(Math.abs(rich.talent - poor.talent - 4) < 1e-9, where + '：人才少扣了 ' + (rich.talent - poor.talent));
      assert.ok(Math.abs(rich.board - poor.board - 6) < 1e-9, where + '：董事會少扣了 ' + (rich.board - poor.board));
    }
  });

  test('T12 錢是負的那一季，台北接受第二期之後換印自己那一句紅字，第一期與車庫印原本那一句', async () => {
    for (const [origin, phase] of [[TP, 2], [TP, 1], ['garage', 2]]) {
      const where = origin + ' 第 ' + phase + ' 期';
      const poor = await quarter(origin, phase, -1e6);
      const rich = await quarter(origin, phase, 1e6);
      const [said, other] = origin === TP && phase === 2 ? [TAIPEI_BROKE_WARN, BROKE_WARN] : [BROKE_WARN, TAIPEI_BROKE_WARN];
      assert.ok(poor.news.includes(C.Red + said + C.reset), where + '：紅字不是「' + said + '」');
      assert.ok(!poor.news.some((row) => String(row).includes(other)), where + '：印了另一句');
      assert.ok(!rich.news.some((row) => String(row).includes(said)), where + '：錢是正的也印了');
    }
  });

  test('T13 啟動大規模訓練：選單上的價與實際扣的錢都是打折後的價，台北第 3 級起與車庫是原價', async () => {
    for (const cap of [5, 15, 25, 35]) {
      const tp = await makeState({ origin: TP, cap });
      const garage = await makeState({ origin: 'garage', cap });
      const base = trainCost(garage);
      const want = cap < 20 ? round0(base * 0.7) : cap < 30 ? round0(base * 0.85) : base;
      for (const [state, cost] of [[tp, want], [garage, base]]) {
        const where = state.origin + ' 能力 ' + cap;
        assert.equal(TRAIN.costOf(state), cost, where + '：選單價');
        const was = state.money;
        seedRng(5);
        try { TRAIN.run(state); } finally { unseedRng(); }
        assert.equal(was - state.money, cost, where + '：實扣');
      }
    }
  });

  test('T13 台北的訓練折扣不改 trainCost，跟車庫算出來一樣', async () => {
    for (const cap of [5, 15, 25, 35]) {
      const tp = await makeState({ origin: TP, cap });
      const garage = await makeState({ origin: 'garage', cap });
      const base = trainCost(garage);
      assert.equal(trainCost(tp), base, '能力 ' + cap + '：trainCost 台北跟車庫不一樣');
    }
  });

  test('T13 儀表板的「一次訓練」與「這帶來」兩處，台北印打折後的訓練價，車庫印原價', async () => {
    for (const cap of [5, 15, 25]) {
      const tp = await makeState({ origin: TP, cap });
      const garage = { ...tp, origin: 'garage' };
      const off = trainPrice(tp);
      const full = trainCost(tp);
      assert.ok(off < full, '能力 ' + cap + '：沒有折扣');
      for (const [state, shown] of [[tp, off], [garage, full]]) {
        const where = state.origin + ' 能力 ' + cap;
        const board = header(state).map(strip);
        assert.ok(board.some((row) => row.includes('一次訓練 ' + padL(usd(shown), 7))), where + '：一次訓練不是 ' + usd(shown));
        assert.ok(board.some((row) => row.includes('這帶來') && row.includes('（' + usd(shown) + '）')),
          where + '：這帶來那一行不是 ' + usd(shown));
      }
    }
  });

  test('T13 儀表板與狀態條的資金，台北付得起打折後的訓練價就不變紅，車庫照原價判', async () => {
    for (const cap of [5, 15, 25]) {
      const tp = await makeState({ origin: TP, cap });
      const garage = { ...tp, origin: 'garage' };
      const off = trainPrice(tp);
      const full = trainCost(tp);
      assert.ok(off < full, '能力 ' + cap + '：沒有折扣');
      const money = (off + full) / 2;
      for (const [state, red] of [[{ ...tp, money }, false], [{ ...garage, money }, true]]) {
        const where = state.origin + ' 能力 ' + cap + ' 錢 ' + money;
        const color = red ? C.Red : C.Grn;
        const row = header(state).find((one) => strip(one).trimStart().startsWith('資金 '));
        assert.ok(row && row.includes(color + padL(usdDown(money), 7)), where + '：儀表板的資金' + (red ? '沒有變紅' : '變紅了'));
        assert.ok(statusStrip(state).some((one) => one.includes(color + usdDown(money))),
          where + '：狀態條的資金' + (red ? '沒有變紅' : '變紅了'));
      }
    }
  });

  test('T13b 訓練價在每一級的頭尾：台北第 0～1 級七折、第 2 級 0.85、第 3 級起原價，別的開局原價', async () => {
    /* [能力, 台北那一格的折扣]：每一級的頭尾（levelOf 是 floor(cap / 10)） */
    const STEPS = [[5, 0.7], [9.9, 0.7], [10, 0.7], [19.9, 0.7], [20, 0.85], [25, 0.85], [29.9, 0.85],
      [30, 1], [35, 1], [55, 1], [95, 1]];
    for (const co of COMPANIES) {
      for (const [cap, off] of STEPS) {
        const state = await makeState({ origin: co.key, cap });
        const cost = trainCost(state);
        const want = co.key === TP && off !== 1 ? round0(cost * off) : cost;
        assert.equal(trainPrice(state), want, co.key + ' 能力 ' + cap + '：訓練價 ' + trainPrice(state) + '，要 ' + want);
      }
    }
  });
});

describe('陸續交貨、時間線與規則頁', () => {
  test('T14 runBuildQueue：台北推 BUILD_NEWS.taipei 那一組、車庫推原句；抽亂數的次數相同', async () => {
    const tail = '算力 +2.2。';
    const quarter = async (origin, turn, seed) => {
      const state = await makeState({ origin, turn, buildQ: 3, buildPer: 2.2, taipeiPhase: 1 });
      seedRng(seed);
      let next;
      try { tickEconomy(state); next = rand(); } finally { unseedRng(); }
      return { said: state.news.map((row) => strip(String(row))).find((row) => row.endsWith(tail)), next };
    };
    assert.ok(BUILD_NEWS && Object.getPrototypeOf(BUILD_NEWS) === null, 'BUILD_NEWS 不在或有原型');
    const group = BUILD_NEWS[TP];
    assert.ok(Array.isArray(group) && group.length > 0, 'BUILD_NEWS 沒有台北那一組');
    for (let turn = 20; turn < 20 + group.length; turn++) {
      let seed = 1;
      let tp = await quarter(TP, turn, seed);
      while (!tp.said && seed < 80) tp = await quarter(TP, turn, ++seed);
      assert.ok(tp.said, '第 ' + turn + ' 季八十個種子都沒有推那一句');
      assert.equal(tp.said, group[turn % group.length] + '2.2。', '第 ' + turn + ' 季台北那一句');
      const garage = await quarter('garage', turn, seed);
      assert.ok(garage.said, '第 ' + turn + ' 季車庫同一顆種子沒有推那一句');
      assert.ok(!group.some((text) => garage.said === text + '2.2。') && !garage.said.startsWith('（佔位'),
        '第 ' + turn + ' 季車庫推的是台北那一組');
      assert.equal(garage.next, tp.next, '第 ' + turn + ' 季台北跟車庫抽的亂數不一樣多');
    }
  });

  test('T15 台北兩期每做一次決定，時間線就多一筆：接受記成 historic，拒絕記成 policy', async () => {
    for (const keys of [['1', '1'], ['1', '2'], ['2']]) {
      const state = await ripe();
      for (const key of keys) {
        const tlCount = state.timeline.length;
        await line(state, key);
        assert.equal(state.timeline.length, tlCount + 1, keys.join('、') + '：時間線不是多一筆');
        assert.equal(state.timeline.at(-1).kind, key === '1' ? 'historic' : 'policy', keys.join('、'));
        state.stage = 5;
      }
    }
  });

  /* 遊戲說明那一頁印的字（去色碼）；state 是 null 印標題畫面那一份 */
  const rulesText = async (state) => (await draw(() => rulesScreen(state))).join('\n');

  test('T15 遊戲說明那一頁不按開局換字：台北、車庫、國防部的三份逐字相同', async () => {
    const tp = await rulesText(await makeState({ origin: TP }));
    /* 同一個狀態只換開局 */
    for (const origin of ['garage', 'defense']) {
      const text = await rulesText(await makeState({ origin }));
      assert.equal(text, tp, origin + ' 那一份跟台北不一樣');
    }
  });

  test('T15 遊戲說明那一頁不提星際之門，標題畫面那一份也不提', async () => {
    const tp = await rulesText(await makeState({ origin: TP }));
    assert.ok(!tp.includes('星際之門'), '台北那一份提到星際之門');
    for (const origin of ['garage', 'defense']) {
      const text = await rulesText(await makeState({ origin }));
      assert.ok(!text.includes('星際之門'), origin + ' 那一份提到星際之門');
    }
    assert.ok(!(await rulesText(null)).includes('星際之門'), 'state 是 null 那一份提到星際之門');
  });

  test('T15 組出台北兩期頁面的三支函式只讀 state，也不抽亂數', async () => {
    const { taipeiAskPage, taipeiDeclinePage, taipeiGoldPage } = await import('../../src/storylines/taipei.mjs');
    const state = await ripe();
    const before = JSON.stringify(state);
    seedRng(23);
    const plain = rand();
    seedRng(23);
    let next;
    try {
      for (const phase of [1, 2]) { taipeiAskPage(state, phase); taipeiGoldPage(state, phase, 10); }
      taipeiDeclinePage(state, state.rivals[0]);
      taipeiDeclinePage(state, null);
      next = rand();
    } finally {
      unseedRng();
    }
    assert.equal(JSON.stringify(state), before, '組頁寫了 state');
    assert.equal(next, plain, '組頁抽了亂數');
  });
});

describe('兩位傳奇與地位名', () => {
  test('T16 傳奇 Asante 的台北版，接受過台北第一期才進候選的池子', async () => {
    assert.equal(legendReady(await ripe({ taipeiPhase: 1 }), ASANTE), true, 'Asante 接受過第一期沒進池子');
    assert.equal(legendReady(await ripe({ taipeiPhase: 0 }), ASANTE), false, 'Asante 沒接受第一期進了池子');
  });

  test('T16 傳奇 Halvorsen 的台北版，taipeiLean 是 true 才進候選的池子', async () => {
    assert.equal(legendReady(await ripe({ taipeiLean: true }), HALVORSEN), true, 'Halvorsen taipeiLean 真沒進池子');
    assert.equal(legendReady(await ripe({ taipeiLean: false }), HALVORSEN), false, 'Halvorsen taipeiLean 假進了池子');
  });

  test('T16 台北第一期那一頁出現時算力低於門檻就記下 taipeiLean，接受或拒絕都記', async () => {
    for (const key of ['1', '2']) {
      for (const [compute, lean] of [[22, true], [23, false]]) {
        const state = await ripe({ compute });
        await line(state, key);
        const where = (key === '1' ? '接受' : '拒絕') + '、算力 ' + compute;
        assert.deepEqual([state.taipeiPhase, state.taipeiDeclined], key === '1' ? [1, 0] : [0, 1],
          where + '：[taipeiPhase, taipeiDeclined] 該是 ' + (key === '1' ? '[1, 0]' : '[0, 1]'));
        assert.equal(state.taipeiLean, lean, where + '：taipeiLean');
      }
    }
  });

  test('T16 傳奇 Asante 與 Halvorsen 在台北開局，抉擇頁與收下那一頁都印台北版的字', async () => {
    for (const legend of [ASANTE, HALVORSEN]) {
      const alt = legend.alt && legend.alt[TP];
      assert.ok(alt && alt.after && alt.take, legend.id + ' 沒有台北那一版或少了 after、take');
      const state = await ripe({ taipeiPhase: 1, taipeiLean: true });
      const got = await drive(() => grantLegend(state, legend), '1');
      assert.equal(got.frames.length, 1, legend.id + '：沒有停在抉擇頁');
      const ask = plainOf(got.frames[0]);
      const result = plainOf(got.rest);
      assert.deepEqual([...new Set(titlesOf(ask))], [alt.title], legend.id + '：抉擇頁的標題');
      for (const para of alt.body) assert.ok(hasPara(ask, para), legend.id + '：抉擇頁少了「' + para + '」');
      assert.ok(!hasPara(ask, legend.body[0]), legend.id + '：抉擇頁還是原本的內文');
      assert.deepEqual([...new Set(titlesOf(result))], [alt.title], legend.id + '：收下那一頁的標題');
      for (const para of alt.after) assert.ok(hasPara(result, para), legend.id + '：收下那一頁少了「' + para + '」');
    }
  });

  test('T16 錯過傳奇的理由：台北版寫了就印台北版，沒寫的與車庫印原本那一句', async () => {
    const tp = await ripe();
    assert.equal(missOf(tp, HALVORSEN), HALVORSEN.alt[TP].miss, 'Halvorsen 台北的錯過理由');
    assert.equal(missOf(tp, ASANTE), ASANTE.miss, 'Asante 的台北版沒有 miss，要照原本那一句');
    assert.equal(missOf(await makeState({ origin: 'garage' }), HALVORSEN), HALVORSEN.miss, '車庫的 Halvorsen 錯過理由該是原本那一句');
  });

  test('T16b 兩位傳奇的台北版接了第二期就不進池子，別的開局不看 taipeiPhase', () => {
    /* 想要的那幾項推到頂：能力、算力、信任、季數夠，安全債低；前提另外給 */
    const FULL = { cap: 50, compute: 90, trust: 70, turn: 24, debt: 10, stargate: false, stargateDeclined: false };
    const at = (origin, over) => Object.assign(newGame(COMPANY_BY_KEY[origin], DIFFS.normal), FULL, over);

    assert.equal(legendReady(at('taipei', { taipeiPhase: 1 }), ASANTE), true, 'Asante：接了第一期沒進池子');
    assert.equal(legendReady(at('taipei', { taipeiPhase: 0 }), ASANTE), false, 'Asante：沒接第一期進了池子');
    assert.equal(legendReady(at('taipei', { taipeiPhase: 2 }), ASANTE), false, 'Asante：接了第二期還進池子');
    for (const phase of [0, 1]) {
      assert.equal(legendReady(at('taipei', { taipeiLean: true, taipeiPhase: phase }), HALVORSEN), true,
        'Halvorsen：taipeiLean 真、第 ' + phase + ' 期沒進池子');
    }
    assert.equal(legendReady(at('taipei', { taipeiLean: true, taipeiPhase: 2 }), HALVORSEN), false, 'Halvorsen：接了第二期還進池子');
    assert.equal(legendReady(at('taipei', { taipeiLean: false, taipeiPhase: 1 }), HALVORSEN), false, 'Halvorsen：taipeiLean 假進了池子');

    /* 別的開局：taipeiPhase 不是它們的欄，帶什麼都不影響 */
    for (const phase of [0, 2]) {
      assert.equal(legendReady(at('garage', { stargate: true, taipeiPhase: phase }), ASANTE), true, 'Asante 原版：有園區卻沒進池子');
      assert.equal(legendReady(at('garage', { taipeiPhase: phase }), ASANTE), false, 'Asante 原版：沒有園區卻進了池子');
      assert.equal(legendReady(at('hangzhou', { compute: 40, taipeiPhase: phase }), ASANTE), true, 'Asante 開源那一格：算力 40 卻沒進池子');
      assert.equal(legendReady(at('garage', { stargateDeclined: true, taipeiPhase: phase }), HALVORSEN), true,
        'Halvorsen 原版：拒絕過卻沒進池子');
      assert.equal(legendReady(at('garage', { taipeiPhase: phase, taipeiLean: true }), HALVORSEN), false,
        'Halvorsen 原版：沒拒絕過卻進了池子');
    }
  });

  test('T17 台北的地位名每一階都有一個，沒有空的或佔位，也沒有兩階同名', () => {
    const names = STAGE_NAMES[TP];
    assert.ok(Array.isArray(names), 'STAGE_NAMES 沒有台北');
    assert.equal(names.length, STAGES.length, '台北那一組地位名的個數該跟 STAGES 一樣多');
    for (const name of names) {
      assert.ok(typeof name === 'string' && name.trim() && !name.includes('（佔位'), '地位名是空的或佔位：' + name);
    }
    assert.equal(new Set(names).size, names.length, '台北那一組有兩階同名');
  });

  test('T17 台北的地位名不超過寬度上限，最寬的兩個也放得進升階頁的同一行', () => {
    const names = STAGE_NAMES[TP];
    for (const name of names) {
      assert.ok(U.displayWidth(name) <= 14, name + ' 寬 ' + U.displayWidth(name) + ' 欄');
    }
    const widths = names.map((name) => U.displayWidth(name)).sort((lo, hi) => hi - lo);
    assert.ok(widths[0] + widths[1] <= 28, '最寬的兩個合計 ' + (widths[0] + widths[1]) + ' 欄（升階頁 kicker 44 欄放不下）');
  });

  test('T17 台北的地位名沒有一個沿用開源開局那一組', () => {
    const names = STAGE_NAMES[TP];
    assert.notEqual(names, STAGE_NAMES.hangzhou, '台北那一組跟開源那一組是同一個陣列');
    assert.ok(names.every((name) => !STAGE_NAMES.hangzhou.includes(name)), '台北那一組沿用了開源那一組的名字');
  });

  test('T17 車庫、國防部與沒給開局時，地位名讀共用的那一組', () => {
    const shared = STAGES.map((stage) => stage.n);
    for (const key of ['garage', 'defense', null]) {
      assert.deepEqual(STAGES.map((stage, at) => stageName(key, at)), shared, String(key) + ' 沒有讀共用那一組');
    }
  });

  test('T17 台北局的儀表板與狀態條，標題列印台北的地位名', async () => {
    const names = STAGE_NAMES[TP];
    for (let st = 0; st < STAGES.length; st++) {
      const state = await makeState({ origin: TP, stage: st });
      for (const [where, drawOf] of [['header', header], ['statusStrip', statusStrip]]) {
        assert.ok(titleOf(drawOf(state), state).includes(' · ' + names[st]), where + ' 第 ' + st + ' 階的標題列');
      }
    }
  });

  test('T17 台北局升階時，時間線與升階頁都印台北的地位名', async () => {
    const names = STAGE_NAMES[TP];
    for (let st = 1; st < STAGES.length; st++) {
      /* 地位 = 能力 × 0.96 + 信任 × 0.24 + 人才 × 0.20 − 20；這樣造出來是門檻 + 1 */
      const state = await makeState({ origin: TP, stage: st - 1, cap: (STAGES[st].at - 1) / 0.96, trust: 50, talent: 50 });
      state.timeline = [];
      const lines = await draw(() => checkStage(state));
      const where = '第 ' + st + ' 階';
      assert.equal(state.stage, st, where + '：探針沒有升上去');
      assert.equal(state.timeline.at(-1).text, 'Prophecy 成為「' + names[st] + '」', where + '的時間線');
      assert.ok(lines.some((row) => row.trim() === names[st]), where + '的升階頁沒有台北那一組的大標題');
      assert.ok(lines.some((row) => row.includes('公司地位 · ' + names[st - 1] + ' → ' + names[st])), where + '的 kicker');
    }
  });
});

/*
 * 台北那一線玩家看得到的每一格：[哪裡, 字, 上限欄數]（多行的內文一行一筆，空行是 ''、上限照內文）。
 * 上限（設計定的）：選單 label 10、hint 40、tag 44；抉擇頁標題與說明 42；金框 kicker 40、標題 35；
 * 拒絕頁 kicker 與標題 42；內文一行 80；時間線金框 26、治理 18；新聞與紅字 44；七階 14；
 * 傳奇標題 35、take.tag 44；招募說明一行 44；名單上方兩行各 42；研究員名字 12、頭銜與那一句話 44。
 * 時間線與停在第一期那一行要走一遍那一條路才拿得到（四條：接受、拒絕第一期，接受、停在第二期）。
 */
async function taipeiCells() {
  const { taipeiAskPage, taipeiGoldPage, taipeiDeclinePage } = await import('../../src/storylines/taipei.mjs');
  const cells = [];
  const put = (where, text, limit) => {
    if (Array.isArray(text)) text.forEach((row, i) => cells.push([where + ' 第 ' + (i + 1) + ' 行', row, limit, true]));
    else cells.push([where, text, limit, false]);
  };
  const state = await ripe();
  for (const phase of [1, 2]) {
    const ask = taipeiAskPage(state, phase);
    put('第 ' + phase + ' 期抉擇頁標題', ask.title, 42);
    put('第 ' + phase + ' 期抉擇頁說明', ask.desc, 42);
    for (const it of ask.items) {
      put('第 ' + phase + ' 期 ' + it.value + ' label', it.label, 10);
      put('第 ' + phase + ' 期 ' + it.value + ' hint', it.hint, 40);
      put('第 ' + phase + ' 期 ' + it.value + ' tag', it.tag, 44);
    }
    const gold = taipeiGoldPage(state, phase, 10);
    put('第 ' + phase + ' 期金框 kicker', gold.kicker, 40);
    put('第 ' + phase + ' 期金框標題', gold.title, 35);
    put('第 ' + phase + ' 期金框內文', gold.body, 80);
    put('第 ' + phase + ' 期金框效果行', gold.fx.map(strip), 80);
  }
  const decline = taipeiDeclinePage(state, state.rivals[0]);
  put('拒絕頁 kicker', decline.kicker, 42);
  put('拒絕頁標題', decline.title, 42);
  put('拒絕頁內文', decline.body, 80);
  for (const [where, over, key] of [['接受第一期', {}, '1'], ['拒絕第一期', {}, '2'],
    ['接受第二期', { taipeiPhase: 1, stage: 5 }, '1'], ['停在第二期', { taipeiPhase: 1, stage: 5 }, '2']]) {
    const probe = await ripe(over);
    probe.timeline = [];
    probe.log = [];
    await line(probe, key);
    for (const entry of probe.timeline) put(where + '的時間線', entry.text, entry.kind === 'historic' ? 26 : 18);
    for (const row of probe.log) put(where + '的紀錄', strip(row), Infinity);
  }
  put('陸續交貨', BUILD_NEWS[TP], 44);
  put('錢為負', TAIPEI_BROKE_WARN, 44);
  put('七階', STAGE_NAMES[TP], 14);
  for (let st = 1; st < STAGES.length; st++) put('第 ' + st + ' 階升階頁內文', (STAGE_BODY[TP] || [])[st] || [''], 80);
  for (const legend of [ASANTE, HALVORSEN]) {
    const alt = legend.alt[TP];
    put(legend.id + ' 標題', alt.title, 35);
    put(legend.id + ' 內文', alt.body, 80);
    put(legend.id + ' 收下之後', alt.after, 80);
    put(legend.id + ' take.tag', alt.take.tag, 44);
    if (alt.miss !== undefined) put(legend.id + ' 錯過的理由', alt.miss, 80);
  }
  const HIRE = ACTIONS.find((action) => action.id === 'hire');
  for (const at of HIRE.tag.ladders.taipei.tiers) put('招募說明能力 ' + at, HIRE.tag.ladders.taipei({ cap: at, marks: {} }), 44);
  const some = hirePage(await ripe());
  const none = hirePage({ ...(await ripe()), staff: TAIPEI_ROSTER.map((member) => ({ ...member })) });
  put('招募選單大量招募 tag', some.items[0].tag, 44);
  put('名單上方（有人）', some.desc, 42);
  put('名單上方（沒人）', none.desc, 42);
  for (const member of TAIPEI_ROSTER) {
    put(member.id + ' 名字', member.name, 12);
    put(member.id + ' 頭銜', member.honor, 44);
    put(member.id + ' 那一句話', member.line, 44);
  }
  return cells;
}

describe('台北那一線的字', () => {
  test('T18 台北那一線玩家看得到的每一格都有字，沒有空的，也沒有還沒換掉的佔位', async () => {
    const cells = await taipeiCells();
    assert.ok(cells.length > 150, '只收到 ' + cells.length + ' 格');
    const bad = cells.filter(([, text, , row]) => typeof text !== 'string' || (!row && !text.trim()) || text.includes('（佔位'))
      .map(([where, text]) => where + '：空的、不是字或佔位：' + text);
    for (const where of ['接受第一期的時間線', '拒絕第一期的時間線', '接受第二期的時間線', '停在第二期的時間線', '停在第二期的紀錄']) {
      if (!cells.some(([at]) => at === where)) bad.push(where + '：沒有收到');
    }
    assert.equal(bad.length, 0, report('台北那一線空的、佔位或沒收到的格', bad));
  });

  test('T19 台北那一線玩家看得到的每一格，都不寬於那一格的上限', async () => {
    const over = (await taipeiCells()).filter(([, text, limit]) => typeof text === 'string' && U.displayWidth(text) > limit)
      .map(([where, text, limit]) => where + '：' + U.displayWidth(text) + ' 欄，上限 ' + limit + '：' + text);
    assert.equal(over.length, 0, report('台北那一線寬於上限的格', over));
  });

  test('T19 台北的升階頁內文：第 0 階沒有，其餘每階一段，長短合適、頭尾不是空行、各不相同', () => {
    const bodies = STAGE_BODY[TP];
    assert.ok(Array.isArray(bodies) && bodies !== STAGE_BODY.hangzhou, 'STAGE_BODY 沒有台北');
    assert.equal(bodies.length, STAGES.length, 'STAGE_BODY.taipei 的段數該跟 STAGES 一樣多');
    assert.equal(bodies[0], null, '第 0 階沒有升階頁');
    for (let st = 1; st < STAGES.length; st++) {
      const body = bodies[st];
      const where = '第 ' + st + ' 階';
      assert.ok(Array.isArray(body) && body.length >= 2 && body.length <= 5, where + '不是 2～5 行');
      assert.ok(body[0].trim() && body.at(-1).trim(), where + '頭尾是空行');
    }
    assert.equal(new Set(bodies.slice(1).map((body) => body.join('|'))).size, STAGES.length - 1, '有兩階同一段');
  });

  test('T19 台北的升階頁內文，跟共用那一組、開源開局那一組都不相同', () => {
    const bodies = STAGE_BODY[TP];
    for (let st = 1; st < STAGES.length; st++) {
      const body = bodies[st];
      const where = '第 ' + st + ' 階';
      assert.notDeepEqual(body, STAGE_EVENTS[st].b, where + '等於共用那一段');
      assert.notDeepEqual(body, STAGE_BODY.hangzhou[st], where + '等於開源那一段');
    }
  });

  test('T19 台北局升階時，升階頁的內文讀台北那一組', async () => {
    const bodies = STAGE_BODY[TP];
    for (let st = 1; st < STAGES.length; st++) {
      const body = bodies[st];
      const where = '第 ' + st + ' 階';
      const state = await makeState({ origin: TP, stage: st - 1 });
      assert.deepEqual(stagePage(state, st - 1, st).body, stageBody(state, st, body), where + '的升階頁沒有讀它');
    }
  });
});

/*
 * 台北說明池：行動選單上讀台北那一份的那幾項。T20 檢查「讀的是台北那一份、沒有佔位、放得下、各不相同」；字是設計定的，
 * 這一條不檢查字面。池裡六條說明梯子每行上限 66 欄（screenW 宣告值 74 減兩側 8 欄，跟 content.test.mjs、origin-gates.test.mjs 同一個數）；
 * 短說明的上限是行動選單上最寬的那一句原句：每一項（兩種形狀）的短說明都量，說明是讀狀態的函式的，在台北以外的開局、
 * 揭露前後各量一次（揭露之後才帶安全債的那幾項，最寬的那一句在揭露之後）；量不到一行字的那一項列出來，不然它安靜地不算進上限。
 */
/* 短說明的上限：每一項（兩種形狀）的短說明在台北以外三格、揭露前後各量一次，取最寬的；量不到一行字的那一項寫進 bad */
async function widestPlainHint(bad) {
  const probes = [];
  for (const key of OTHERS) {
    for (const riskSeen of [false, true]) probes.push([key + '、揭露' + (riskSeen ? '之後' : '之前'), await makeState({ origin: key, riskSeen })]);
  }
  let widest = 0;
  for (const action of ACTIONS) {
    for (const [shape, hint] of [['', action.hint], ['（第二種形狀）', action.second && action.second.hint]]) {
      if (shape && !action.second) continue;
      for (const [where, state] of probes) {
        const text = typeof hint === 'function' ? hint(state) : hint;
        if (typeof text === 'string' && text.trim() && !text.includes('\n')) widest = Math.max(widest, U.displayWidth(strip(text)));
        else bad.push('短說明 ' + action.id + shape + '（' + where + '）：不是一行字，量不到：' + JSON.stringify(text));
      }
    }
  }
  return widest;
}

describe('台北說明池', () => {
  const item = (state, id) => actionItems(state).find((it) => it.value === id);
  const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);

  test('T20 擴建算力叢集的說明，台北照兩期走到哪裡，讀自己四條裡對應的那一條', async () => {
    const CAPS = [0, 5, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90];
    const bad = [];
    /* 五種狀態各讀哪一條（停在第一期讀第一期那一條） */
    const worlds = [[{}, 'taipei-pre'], [{ taipeiPhase: 1 }, 'taipei-p1'], [{ taipeiPhase: 1, taipeiDeclined: 2 }, 'taipei-p1'],
      [{ taipeiPhase: 2 }, 'taipei-p2'], [{ taipeiDeclined: 1 }, 'taipei-declined']];
    const tpLadders = ['taipei-pre', 'taipei-p1', 'taipei-p2', 'taipei-declined'].map((key) => BUILD.tag.ladders[key]);
    assert.ok(tpLadders.every((fn) => typeof fn === 'function' && Array.isArray(fn.tiers)), 'tag.ladders 沒有台北那四條');
    for (const [over, key] of worlds) for (const cap of CAPS) {
      const state = await makeState({ origin: TP, cap, ...over });
      if (!same(item(state, 'compute').tag, BUILD.tag.ladders[key](state))) bad.push('擴建算力叢集 ' + JSON.stringify(over) + ' 能力 ' + cap + '：沒有讀 ' + key);
    }
    assert.equal(bad.length, 0, report('台北說明池讀錯梯子、量不到、放不下或重複的', bad));
  });

  test('T20 擴建算力叢集的說明，別的開局讀不到台北那四條', async () => {
    const CAPS = [0, 5, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90];
    const bad = [];
    const tpLadders = ['taipei-pre', 'taipei-p1', 'taipei-p2', 'taipei-declined'].map((key) => BUILD.tag.ladders[key]);
    assert.ok(tpLadders.every((fn) => typeof fn === 'function' && Array.isArray(fn.tiers)), 'tag.ladders 沒有台北那四條');
    const tpRows = new Set(tpLadders.flatMap((fn) => fn.tiers.map((at) => JSON.stringify(fn({ cap: at, marks: {} })))));
    for (const key of OTHERS) for (const cap of CAPS) for (const over of [{}, { taipeiPhase: 1 }, { taipeiPhase: 2 }]) {
      const state = await makeState({ origin: key, cap, ...over });
      if (tpRows.has(JSON.stringify(item(state, 'compute').tag))) bad.push('擴建算力叢集 ' + key + ' 能力 ' + cap + '：讀到台北那一條');
    }
    assert.equal(bad.length, 0, report('台北說明池讀錯梯子、量不到、放不下或重複的', bad));
  });

  test('T20 訓練與募資的說明，台北第 0～1 級讀台北那兩層，第 2 級起與別的開局讀一般那一條', async () => {
    const RAISE = ACTIONS.find((action) => action.id === 'raise');
    const CAPS = [0, 5, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90];
    const bad = [];
    /* taipeiEarly（跟訓練打七折同一個判斷）讀台北那兩層，其餘讀原本那一條 */
    for (const action of [TRAIN, RAISE]) {
      const { general, taipei } = action.tag.ladders || {};
      assert.ok(general && taipei, action.id + ' 的 tag 沒有掛 general 與 taipei');
      assert.deepEqual(taipei.tiers, [0, 10], action.id + ' 台北那一條不是兩層');
      for (const key of [TP, ...OTHERS]) for (const cap of CAPS) {
        const state = await makeState({ origin: key, cap });
        const want = taipeiEarly(state) ? taipei(state) : general(state);
        if (!same(item(state, action.id).tag, want)) bad.push(action.id + ' ' + key + ' 能力 ' + cap + '：讀錯梯子');
        if (taipeiEarly(state) !== (key === TP && cap < 20)) bad.push(action.id + ' ' + key + ' 能力 ' + cap + '：taipeiEarly 是 ' + taipeiEarly(state));
      }
    }
    assert.equal(bad.length, 0, report('台北說明池讀錯梯子、量不到、放不下或重複的', bad));
  });

  test('T20 招募的短說明，台北第一期演完之前換一句，演完之後與別的開局讀原句', async () => {
    const bad = [];
    const ORIG_HINT = '名單取決於你的聲望';
    const hintOf = async (over) => strip(item(await makeState({ cap: 10, ...over }), 'hire').hint);
    if ((await hintOf({ origin: TP })).endsWith(ORIG_HINT)) bad.push('招募短說明 台北證明之前：還是原句');
    for (const over of [{ origin: TP, taipeiPhase: 1 }, { origin: TP, taipeiDeclined: 1 }, ...OTHERS.map((key) => ({ origin: key }))]) {
      if (!(await hintOf(over)).endsWith(ORIG_HINT)) bad.push('招募短說明 ' + JSON.stringify(over) + '：不是原句');
    }
    assert.equal(bad.length, 0, report('台北說明池讀錯梯子、量不到、放不下或重複的', bad));
  });

  test('T20 台北說明池的每一句都有字、放得下，而且沒有兩句相同', async () => {
    const HIRE = ACTIONS.find((action) => action.id === 'hire');
    const RAISE = ACTIONS.find((action) => action.id === 'raise');
    const bad = [];
    const tpLadders = ['taipei-pre', 'taipei-p1', 'taipei-p2', 'taipei-declined'].map((key) => BUILD.tag.ladders[key]);
    assert.ok(tpLadders.every((fn) => typeof fn === 'function' && Array.isArray(fn.tiers)), 'tag.ladders 沒有台北那四條');
    /* 台北那一份的格：沒有佔位、不寬於上限、一層兩行、各不相同 */
    const hintW = await widestPlainHint(bad);
    const cells = [];
    for (const fn of [...tpLadders, TRAIN.tag.ladders.taipei, RAISE.tag.ladders.taipei]) {
      for (const at of fn.tiers) {
        const lines = fn({ cap: at, marks: {} });
        if (lines.length !== 2) bad.push('台北說明梯子 能力 ' + at + '：那一層 ' + lines.length + ' 行，該是兩行');
        for (const line of lines) cells.push([line, 66]);
      }
    }
    cells.push([typeof HIRE.hint === 'function' ? HIRE.hint({ origin: TP, taipeiPhase: 0, taipeiDeclined: 0 }) : null, hintW]);
    for (const [text, limit] of cells) {
      if (typeof text !== 'string' || !text.trim() || text.includes('（佔位')) bad.push('台北那一份的格：空的或佔位：' + text);
      else if (U.displayWidth(text) > limit) bad.push('台北那一份的格：' + U.displayWidth(text) + ' 欄，上限 ' + limit + '：' + text);
    }
    if (new Set(cells.map(([text]) => text)).size !== cells.length) bad.push('台北那一份的格：有兩格同一句');
    assert.equal(bad.length, 0, report('台北說明池讀錯梯子、量不到、放不下或重複的', bad));
  });

  test('T21 Dean 的人才虹吸，台北第一期演完之前與之後，三位本土研究員都抽得到', async () => {
    const general = ROSTER.filter((member) => member.tier <= 3);
    for (const [where, over] of [['證明之前', {}], ['接受第一期', { taipeiPhase: 1 }], ['拒絕第一期', { taipeiDeclined: 1 }]]) {
      for (const member of TAIPEI_ROSTER) {
        /* 其他人都招過了，名單上只剩 member 這一位 */
        const others = [...general, ...TAIPEI_ROSTER].filter((one) => one.id !== member.id);
        let got = false;
        for (let seed = 1; seed <= 400 && !got; seed++) {
          const state = await makeState({ origin: TP, deanSiphon: true, cap: 30, trust: 90, incidents: 0, ...over });
          state.staff = others.map((one) => ({ ...one }));
          state.news = [];
          state.log = [];
          seedRng(seed);
          try { tickEconomy(state); } finally { unseedRng(); }
          got = state.staff.at(-1).id === member.id;
        }
        assert.ok(got, where + '：四百個種子都沒有把 ' + member.id + ' 虹吸過來');
      }
    }
  });

  test('T21 人才虹吸開著時，招募三位本土研究員的價打七折，沒開時是原價', async () => {
    for (const [where, over] of [['證明之前', {}], ['接受第一期', { taipeiPhase: 1 }], ['拒絕第一期', { taipeiDeclined: 1 }]]) {
      for (const member of TAIPEI_ROSTER) {
        const state = await makeState({ origin: TP, ...over });
        assert.equal(hireCost({ ...state, deanSiphon: true }, member), wage(state, member.cost * 0.7), where + ' ' + member.id + ' 虹吸開著的價');
        assert.equal(hireCost({ ...state, deanSiphon: false }, member), wage(state, member.cost), where + ' ' + member.id + ' 虹吸沒開的價');
      }
    }
  });
});
