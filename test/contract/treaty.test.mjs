/*
 * 推動業界安全協定（actions.mjs 的 treaty）的契約。
 *
 * autoChoice（loop.mjs 的決策樹）不走這個 id，--sim 按它 0 次：tools/balance.mjs 的十個數字
 * 與平衡回歸的九百場量不到這裡的任何一條規則，檢查它們的是這一檔，與 test/unit/agg.test.mjs 裡 AGG_FLOOR、CARE_MAX 那一組（底下的 T6）。每一條檢查一件：
 *
 *   T1   成功率：還在的對手每一家關係第二級以上 +0.08（只算還在的公司）、監管 reg / 150、公信力 ÷ 180（讀遊戲的
 *        credibility()，公信力的式子由 credibility-text.test.mjs 檢查）、上限 0.85
 *   T2   抽籤的亂數：關係第三級那一家必簽、不擲骰；其餘一家擲一次，照 state.rivals 的順序
 *   T3   簽約率：帶敵意的 35%（敵意的家不是必定不簽）、其餘照 care（actions.mjs 的 signOdds：0.4 + 0.3 × care，
 *        夾在 0.4～0.9；底 0.4、斜率 0.3 與上限 0.9 是作者定的數）。三條：兩千次量 Heliacal 帶不帶敵意的率；
 *        signOdds 本身逐點等於那一條式子、越在乎越常簽，開局四家照 care 排就是照機率排；四家都在時兩千次各落在自己的機率附近
 *   T4   保底：一家都沒簽時，還在的家裡最審慎（care 最高）的那一家簽
 *   T5   第一次簽成：agg ×0.88 走 pushAgg（最低推到 AGG_FLOOR）、care ×1.22 不超過 CARE_MAX、清掉敵意、
 *        算一件好事、寫時間線、簽成那三行（簽署那一句兩行：第一行簽了的家名；四家全名接成一句，結算句一行 66 欄放不下）；
 *        簽的家記成 state.treatyMembers、那一季的能力記成 state.treatyCap
 *   T7   維持協定：同一項換名字與說明、位置不變、不另推通知；agg ×0.95、care 不動、不算好事、不寫時間線；
 *        成員裡有家簽了印「續簽完成」：這一次之前的成員全部列出來，沒再簽的接 TREATY_SKIP（設計定的）；
 *        第一次簽的印「新加入」並記進成員，最後一行那份文件。另一條專門檢查續簽完成那一行：四家都是成員、這一次兩家沒簽，
 *        那一行列四家、沒簽的兩家接 TREATY_SKIP，而且 TREATY_SKIP 不是空的（空的話沒簽的看起來跟簽了一樣）
 *   T8   冷卻：第 N 季破局，第 N+3 季才能再談；兩種形狀的破局都一樣
 *   T9   退出的家：還在、關係不是第三級、agg 最高的那一家，短名進失敗句；簽成之後先從成員裡挑、退出的從成員拿掉，
 *        成員一家都挑不到才挑其餘的家、印「拒絕加入」
 *   T10  失敗句梯子：一整場一條，兩種形狀的破局都往下一格，超過格數停在最後一格
 *   T11  沒有家可以退出：印不寫名字的那一句，照樣加信任、加失敗次數、冷卻
 *   T12  第一種形狀的字（推過一次之後；還沒推過的局 20 那一層讀第一次那一版）、解鎖句、簽成那三行、
 *        好事與時間線那兩句
 *   T13  第二種形狀進了說明梯子的掃描（test/helpers.mjs 的 allTagRows）
 *   T14  協定的字：維持協定的名字、短說明、九層說明（20 那一層第二行讀 state.treatyCap），續簽、新加入、拒絕加入那幾句，
 *        失敗句八格、不寫名字那一句，破局冷卻的理由 —— 沒有「（佔位」、放得下（名字 24、短說明 32、理由 23、
 *        結算句一行 66 欄）、八格各不相同、四家都是成員又都簽的那一次續簽第一行是四家的家名
 * T6（AGG_FLOOR 與 CARE_MAX 本身）在 test/unit/agg.test.mjs。
 *
 * 亂數一律先下寫死的種子（core/util.mjs 的 seedRng），跑完 unseedRng。
 * 種子是照「前幾個 rand() 落在哪裡」挑的，每一顆上面寫著那幾個值。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { allTagRows, makeState } from '../helpers.mjs';

await import('../../src/registry.mjs');
const U = await import('../../src/core/util.mjs');
const { strip } = U;
const { ACTIONS, TREATY_BREAKS, TREATY_SKIP, signOdds, treatyDraw, treatyExit, treatyOdds } = await import('../../src/actions.mjs');
const { newRivals } = await import('../../src/state.mjs');
const { CARE_MAX } = await import('../../src/core/agg.mjs');
const { credibility } = await import('../../src/derive.mjs');
const { actionItems, unlockTick } = await import('../../src/loop.mjs');
const { tickEconomy } = await import('../../src/economy.mjs');

const TREATY = ACTIONS.find((a) => a.id === 'treaty');

/*
 * 第一個 rand() 是 0.0897：低於成功率的底 0.22，任何狀態都談成；接著 0.3764、0.6446、0.0107、0.3913 ——
 * 照開局的 care，Heliacal、Antecessor、Signatory 簽，長明沒簽（T10 簽成之後那兩次破局都還有成員可以挑）
 */
const SEED_WIN = 11;
/* 第一個 rand() 是 0.9321：高於成功率的上限 0.85，任何狀態都破局 */
const SEED_LOSE = 30;
/* 0.1432 談成；接著 0.346、0.1046（兩次都低於 0.35）、0.8154 */
const SEED_T5 = 112;
/* 0.1024 談成；接著 0.0935、0.9389、0.0448、0.9025 */
const SEED_T7 = 286;
/* 前四個 rand() 是 0.9567、0.7396、0.9144、0.9682：依序在四家的簽約機率（0.526、0.616、0.745、0.85）以上，一家都抽不中 */
const SEED_NONE = 113;
/* 0.1880 談成；接著 0.0688、0.0163、0.0883、0.3164：四家都在簽約機率的下限 0.4 以下 */
const SEED_ALL4 = 27;
/* T3 量簽約率的那一串 */
const SEED_RATE = 2027;

/* 四家的 agg 與 care 直接指定，順序照 newRivals()：helion、changming、aurelian、covenant */
const AGG = [1.16, 1.05, 0.80, 0.85];
const CARE = [0.42, 0.72, 1.15, 1.50];

/** 中局的狀態，四家的 agg / care 寫死，關係等級照 rel 給（沒給的是 0）。 */
async function table(over = {}, rel = {}) {
  const state = await makeState(over);
  state.rivals.forEach((rival, i) => Object.assign(rival, { agg: AGG[i], care: CARE[i], alive: true }));
  Object.assign(state.rel, rel);
  state.log = [];
  return state;
}
const byKey = (state, key) => state.rivals.find((rival) => rival.key === key);
const shortName = (rival) => rival.name.split(' ')[0];
const keysOf = (rivals) => rivals.map((rival) => rival.key);
const lastLine = (state) => strip(state.log[state.log.length - 1]);

/** 下種子跑一次協定，跑完還原亂數。 */
function runSeeded(state, seed) {
  U.seedRng(seed);
  try { TREATY.run(state); } finally { U.unseedRng(); }
}
/** 下種子抽一次籤，跑完還原亂數。 */
function drawSeeded(state, seed) {
  U.seedRng(seed);
  try { return keysOf(treatyDraw(state)); } finally { U.unseedRng(); }
}
const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1e-12, `${what}：${got}，應為 ${want}`);

describe('T1 成功率照關係、監管與公信力算，上限 0.85', () => {
  /*
   * 公信力那一項讀遊戲自己的 credibility()（÷180），不在這裡另寫一份式子：事故怎麼扣公信力是公信力自己的規矩，
   * 由 credibility-text.test.mjs 檢查；這一條檢查的是成功率怎麼讀它、讀關係與監管、夾在上限
   */
  test('業界安全協定的成功率照關係、監管與公信力相加、到上限為止，解散的與關係第一級的對手不加分', async () => {
    const calm = await table({ trust: 40, align: 20, incidents: 0, coverups: 0, reg: 15 });
    near(treatyOdds(calm), 0.22 + credibility(calm) / 180 + 15 / 150, '沒有關係的那一組');
    /* 關係第二級以上還在的只有 helion（2）與 covenant（3） */
    const warm = await table({ trust: 30, align: 10, incidents: 2, openReports: 1, coverups: 0, reg: 45 },
      { helion: 2, changming: 2, aurelian: 1, covenant: 3 });
    byKey(warm, 'changming').alive = false;
    near(treatyOdds(warm), 0.22 + credibility(warm) / 180 + 45 / 150 + 0.08 * 2, '關係那一組');
    /* 信任與對齊都 60、沒有事故：不夾的話 0.22 + 公信力 ÷ 180 + 0.4 超過上限 */
    const high = await table({ trust: 60, align: 60, incidents: 0, coverups: 0, reg: 60 });
    assert.equal(treatyOdds(high), 0.85, '推到上限的那一組，成功率該停在上限 0.85，實際是 ' + treatyOdds(high));
  });
});

describe('T2 抽籤：第三級那一家必簽，其餘一家擲一次亂數', () => {
  test('第三級那一家帶敵意也必簽；四家都在時恰好擲三次', async () => {
    const state = await table({}, { changming: 3 });
    byKey(state, 'changming').hostile = true;
    for (const seed of [SEED_NONE, SEED_LOSE, 7]) {
      U.seedRng(seed);
      const signed = keysOf(treatyDraw(state));
      const next = U.rand();
      U.seedRng(seed);
      for (let i = 0; i < 3; i++) U.rand();
      const fourth = U.rand();
      U.unseedRng();
      assert.ok(signed.includes('changming'), `種子 ${seed}：第三級那一家沒簽（${signed.join('、')}）`);
      assert.equal(next, fourth, `種子 ${seed}：treatyDraw 擲的不是三次`);
    }
  });
});

describe('T3 簽約率：帶敵意的三成五，其餘照審慎度', () => {
  test('業界安全協定的簽約抽兩千次：Heliacal 帶敵意時約三成五會簽，不帶敵意時接近照審慎度（care）算的機率', async () => {
    /* 只留 helion 與 covenant：helion 的 care 較低，保底落在 covenant，helion 簽不簽只來自抽籤 */
    const state = await table();
    byKey(state, 'changming').alive = false;
    byKey(state, 'aurelian').alive = false;
    const helion = byKey(state, 'helion');
    const rate = (hostile) => {
      helion.hostile = hostile;
      U.seedRng(SEED_RATE);
      let hits = 0;
      try {
        for (let i = 0; i < 2000; i++) if (treatyDraw(state).includes(helion)) hits++;
      } finally { U.unseedRng(); }
      return hits / 2000;
    };
    const hostileRate = rate(true);
    const calmRate = rate(false);
    assert.ok(hostileRate >= 0.30 && hostileRate <= 0.40, `帶敵意的簽了 ${hostileRate}`);
    assert.ok(calmRate >= 0.476 && calmRate <= 0.576, `不帶敵意的簽了 ${calmRate}`);
  });

  test('signOdds：不帶敵意的照 0.4 + 0.3 × care 夾在 0.4～0.9，帶敵意的 0.35', () => {
    const odds = (care, hostile = false) => signOdds({ care, hostile });
    for (const care of [0, 0.2, 0.42, 0.72, 1, 1.15, 1.5, 1.66, 2, 3]) {
      near(odds(care), Math.min(0.9, Math.max(0.4, 0.4 + 0.3 * care)), '不帶敵意、care ' + care + ' 的簽約機率');
      assert.equal(odds(care, true), 0.35, '帶敵意的家簽約機率該是 0.35（care ' + care + '）');
    }
    for (let care = 0; care < 3; care += 0.05) {
      assert.ok(odds(care + 0.05) >= odds(care), 'care ' + care.toFixed(2) + ' → ' + (care + 0.05).toFixed(2) + ' 簽約機率變低了');
    }
    assert.equal(odds(0), 0.4, 'care 0 的簽約機率該是下限 0.4');
    assert.equal(odds(3), 0.9, 'care 3 的簽約機率該是上限 0.9');

    /* 開局四家：照 care 排與照簽約機率排同一個順序；Signatory（covenant）比 Heliacal（helion）常簽 */
    const rivals = newRivals(1);
    const byCare = [...rivals].sort((a, b) => a.care - b.care).map((rival) => rival.key);
    const byOdds = [...rivals].sort((a, b) => signOdds(a) - signOdds(b)).map((rival) => rival.key);
    assert.deepEqual(byOdds, byCare, '開局四家照簽約機率排的順序，該跟照 care 排的一樣（越在乎越常簽）');
    const key = (k) => rivals.find((rival) => rival.key === k);
    assert.ok(signOdds(key('covenant')) > signOdds(key('helion')), 'Signatory 要比 Heliacal 常簽');
  });

  test('四家都在、關係 0、不帶敵意：兩千次裡每一家簽的比例落在它自己的 signOdds ±0.05', async () => {
    /* 第三級與保底都不在這一組：四家都在、關係 0、不帶敵意；審慎度是開局的那一份 */
    const calm = await makeState({});
    calm.rivals.forEach((rival) => Object.assign(rival, { alive: true, hostile: false }));
    calm.rel = {};
    const hits = Object.fromEntries(calm.rivals.map((rival) => [rival.key, 0]));
    U.seedRng(SEED_RATE);
    try {
      for (let i = 0; i < 2000; i++) for (const rival of treatyDraw(calm)) hits[rival.key]++;
    } finally { U.unseedRng(); }
    for (const rival of calm.rivals) {
      const rate = hits[rival.key] / 2000;
      assert.ok(Math.abs(rate - signOdds(rival)) <= 0.05, rival.key + ' 兩千次簽了 ' + rate + '，signOdds 是 ' + signOdds(rival));
    }
  });
});

describe('T4 一家都沒抽中時，最審慎的那一家保底簽', () => {
  test('業界安全協定一家都沒抽中時，由還在的對手裡審慎度（care）最高的那一家簽，一樣高就取排前面的', async () => {
    const state = await table();
    assert.deepEqual(drawSeeded(state, SEED_NONE), ['covenant'], 'care 最高的是 covenant（agg 最高的是 helion）');
    byKey(state, 'aurelian').care = 1.5;
    assert.deepEqual(drawSeeded(state, SEED_NONE), ['aurelian'], '同值要取排前面的');
    byKey(state, 'aurelian').alive = false;
    assert.deepEqual(drawSeeded(state, SEED_NONE), ['covenant'], '解散的家不能保底');
    byKey(state, 'covenant').alive = false;
    assert.deepEqual(drawSeeded(state, SEED_NONE), ['changming'], '只剩 Heliacal 與長明時，保底該是 care 較高的長明');
  });
});

describe('T5 第一次簽成：簽的家收斂、算一件好事、寫時間線', () => {
  test('業界安全協定第一次簽成：簽的對手激進度下降、審慎度上升、消掉敵意，沒簽的不變，玩家加信任、算一件好事', async () => {
    /* helion 第三級必簽；changming、aurelian 帶敵意抽中；covenant 帶敵意沒抽中 */
    const state = await table({}, { helion: 3 });
    for (const rival of state.rivals) rival.hostile = true;
    Object.assign(byKey(state, 'helion'), { agg: 0.46, care: 1.0 });
    byKey(state, 'changming').care = 2.8;
    byKey(state, 'aurelian').care = 3.4;
    const before = Object.fromEntries(state.rivals.map((rival) => [rival.key, { ...rival }]));
    const trust = state.trust, grace = state.grace, rows = state.timeline.length;
    runSeeded(state, SEED_T5);
    assert.equal(byKey(state, 'helion').agg, 0.45, '0.46 × 0.88 要停在下限 0.45');
    near(byKey(state, 'changming').agg, before.changming.agg * 0.88, 'changming 的 agg');
    near(byKey(state, 'aurelian').agg, before.aurelian.agg * 0.88, 'aurelian 的 agg');
    near(byKey(state, 'helion').care, 1.22, '1.0 × 1.22');
    assert.equal(byKey(state, 'changming').care, CARE_MAX, '2.8 × 1.22 要停在 CARE_MAX');
    assert.equal(byKey(state, 'aurelian').care, 3.4, '已經高於 CARE_MAX 的不拉回');
    for (const key of ['helion', 'changming', 'aurelian']) assert.equal(byKey(state, key).hostile, false, key + ' 的敵意沒清');
    const covenant = byKey(state, 'covenant');
    assert.deepEqual([covenant.agg, covenant.care, covenant.hostile], [before.covenant.agg, before.covenant.care, true],
      'Signatory 沒簽，agg、care 該不動、敵意該還在');
    assert.equal(state.trust, trust + 6, '第一次簽成，公眾信任該 +6，實際 ' + (state.trust - trust));
    assert.equal(state.treatySigned, true, '第一次簽成之後 state.treatySigned 該是 true');
    assert.deepEqual(state.treatyMembers, ['helion', 'changming', 'aurelian'], '成員是簽的那三家');
    assert.equal(state.treatyCap, state.cap, '簽約那一季的能力');
    assert.equal(state.grace, grace + 1, '第一次簽成該算一件好事（grace +1）');
    assert.equal(state.timeline.length, rows + 1, '第一次簽成該寫一筆時間線');
    assert.deepEqual(state.log.map(strip), ['▸ 協定簽署：Heliacal、長明、Antecessor', '　　承諾部署前評估與能力門檻通報。',
      '  沒有強制力，但現在打破它是要上頭條的。'], '第一次簽成那三行（簽署、承諾、沒有強制力）不對');
  });
});

describe('T7 簽成之後換成維持協定，續簽與新加入', () => {
  test('簽成之後同一項換成第二種形狀：位置與 value 不變，label / hint / tag 是 second 的', async () => {
    const state = await table({ worldLevel: 2 });
    const before = actionItems(state);
    const at = before.findIndex((item) => item.value === 'treaty');
    assert.ok(at >= 0, '世界 L2 的選單上沒有協定');
    state.treatySigned = true;
    const after = actionItems(state);
    assert.equal(after.length, before.length, '簽成之後選單的項數變了');
    assert.equal(after.findIndex((item) => item.value === 'treaty'), at, '簽成之後協定那一項的位置變了');
    assert.equal(after[at].label, TREATY.second.label, '簽成之後那一項的名字該是維持協定（second.label），實際是「' + after[at].label + '」');
    assert.notEqual(after[at].label, before[at].label, '簽成前後那一項的名字一樣：沒換成第二種形狀');
    assert.ok(strip(after[at].hint).endsWith(TREATY.second.hint), '短說明沒換：' + strip(after[at].hint));
    assert.deepEqual(after[at].tag, TREATY.second.tag(state), '簽成之後那一項的說明該是 second.tag 那一層');
  });

  test('解鎖記過之後簽成：unlockTick 不另推通知、state.unlocked 不變', async () => {
    const state = await table({ worldLevel: 2 });
    state.news = [];
    unlockTick(state);
    assert.ok(state.news.some((line) => line.includes(TREATY.label)), '解鎖那一季沒有推協定的通知');
    state.treatySigned = true;
    state.news = [];
    const unlocked = { ...state.unlocked };
    unlockTick(state);
    assert.deepEqual(state.news, [], '簽成之後 unlockTick 又推了通知');
    assert.deepEqual(state.unlocked, unlocked, '簽成之後 state.unlocked 變了');
  });

  test('維持業界安全協定成功：簽的對手只降激進度、消掉敵意，玩家加信任、不算好事，第一次簽的對手記進成員', async () => {
    /* helion 帶敵意抽中、changming 沒中、aurelian 抽中、covenant 帶敵意沒中；成員是 helion 與 covenant */
    const state = await table({ treatySigned: true, treatyMembers: ['helion', 'covenant'] });
    byKey(state, 'helion').hostile = true;
    byKey(state, 'covenant').hostile = true;
    const before = Object.fromEntries(state.rivals.map((rival) => [rival.key, { ...rival }]));
    const trust = state.trust, grace = state.grace, rows = state.timeline.length;
    runSeeded(state, SEED_T7);
    for (const key of ['helion', 'aurelian']) {
      near(byKey(state, key).agg, before[key].agg * 0.95, key + ' 的 agg');
      assert.equal(byKey(state, key).care, before[key].care, key + ' 的 care 動了');
    }
    assert.equal(byKey(state, 'helion').hostile, false, 'Heliacal 簽了，敵意該清掉');
    for (const key of ['changming', 'covenant']) assert.equal(byKey(state, key).agg, before[key].agg, key + ' 沒簽卻動了');
    assert.equal(byKey(state, 'covenant').hostile, true, 'Signatory 沒簽，敵意該還在');
    assert.equal(state.trust, trust + 2, '維持協定成功一次，公眾信任該 +2，實際 ' + (state.trust - trust));
    assert.equal(state.grace, grace, '維持協定不算好事');
    assert.equal(state.timeline.length, rows, '維持協定不寫時間線');
    /* 續簽那一行列這一次之前的成員（Heliacal、Signatory）：Signatory 這一次沒簽，接 TREATY_SKIP */
    assert.deepEqual(state.log.map(strip), ['▸ 續簽完成：Heliacal、Signatory' + TREATY_SKIP, '▸ 新加入：Antecessor',
      '　　名字寫在那份沒有強制力的文件上。'],
      '續簽完成那一行該列這一次之前的成員、沒再簽的接標記，新加入另一行，實際是：' + state.log.map(strip).join(' / '));
    assert.deepEqual(state.treatyMembers, ['helion', 'aurelian', 'covenant'], '新加入的記進成員、沒抽中的成員留著，照 state.rivals 的順序');
  });

  test('續簽完成那一行列出這一次之前的每一家成員，沒再簽的接上標記', async () => {
    /* 照 makeState 預設的 care（不用上面的 table）：種子 27 四家都簽、成了成員；種子 286 只有 Heliacal、Antecessor 再簽，
       長明、Signatory 沒簽（menu-pages.test.mjs 的 M3 是同一組） */
    const fresh = async (over) => {
      const one = await makeState(over);
      one.rivals.forEach((rival) => Object.assign(rival, { alive: true, hostile: false }));
      one.log = [];
      return one;
    };
    const signed = await fresh({});
    runSeeded(signed, 27);
    assert.equal(signed.treatyMembers.length, 4, '探針設錯：第一次沒有四家都簽（成員是 ' + signed.treatyMembers.join('、') + '）');
    const kept = await fresh({ treatySigned: true, treatyMembers: signed.treatyMembers });
    runSeeded(kept, 286);
    const short = (rival) => (rival.name.includes(' ') ? rival.name.split(' ')[0] : rival.name.slice(0, 2));
    const did = new Set(['helion', 'aurelian']);
    const want = '▸ 續簽完成：' + kept.rivals.map((rival) => short(rival) + (did.has(rival.key) ? '' : TREATY_SKIP)).join('、');
    assert.ok(typeof TREATY_SKIP === 'string' && TREATY_SKIP.length > 0,
      'TREATY_SKIP 是空的：沒再簽的成員名字後面什麼都不接，看起來跟簽了一樣（實際是 ' + JSON.stringify(TREATY_SKIP) + '）');
    assert.equal(strip(kept.log[0]), want, '續簽完成那一行沒有列全部成員、或沒再簽的沒有標記，實際是「' + strip(kept.log[0]) + '」');
  });
});

describe('T8 破局之後冷卻，第三季才能再談', () => {
  test('業界安全協定破局之後，推過三季才能再談，第一次協定與維持協定都一樣', async () => {
    for (const signed of [false, true]) {
      const state = await table({ treatySigned: signed });
      runSeeded(state, SEED_LOSE);
      assert.equal(TREATY.can(state), false, '破局那一季還能按');
      U.seedRng(9);
      try {
        for (const turn of [1, 2]) {
          tickEconomy(state);
          assert.equal(TREATY.can(state), false, `破局之後第 ${turn} 次結算就能再談`);
        }
        tickEconomy(state);
      } finally { U.unseedRng(); }
      assert.equal(TREATY.can(state), true, '第 N+3 季還不能談');
    }
  });

  test('業界安全協定破局一次，信任加分、失敗次數加一，第一次協定與維持協定都一樣', async () => {
    for (const signed of [false, true]) {
      const state = await table({ treatySigned: signed });
      const trust = state.trust;
      runSeeded(state, SEED_LOSE);
      assert.equal(state.trust, trust + 1, (signed ? '維持協定' : '第一次協定') + '破局，公眾信任該 +1，實際 ' + (state.trust - trust));
      assert.equal(state.treatyFails, 1, (signed ? '維持協定' : '第一次協定') + '破局一次，失敗次數該是 1');
    }
  });
});

describe('T9 破局時退出的那一家怎麼挑', () => {
  test('業界安全協定破局時，退出的是還在、關係沒到第三級的對手裡激進度最高的，一樣高就取排前面的', async () => {
    const state = await table();
    assert.equal(treatyExit(state).key, 'helion', 'agg 最高、還在、不是第三級的是 Heliacal，該由它退出');
    state.rel.helion = 3;
    assert.equal(treatyExit(state).key, 'changming', '第三級那一家不退出');
    byKey(state, 'changming').alive = false;
    assert.equal(treatyExit(state).key, 'covenant', '解散的家不退出');
    byKey(state, 'aurelian').agg = 0.85;
    assert.equal(treatyExit(state).key, 'aurelian', '同值要取排前面的');
  });

  test('業界安全協定破局的那一句，寫出退出那一家的短名', async () => {
    const state = await table();
    state.rel.helion = 3;
    byKey(state, 'changming').alive = false;
    byKey(state, 'aurelian').agg = 0.85;
    runSeeded(state, SEED_LOSE);
    assert.ok(lastLine(state).includes(shortName(byKey(state, 'aurelian'))), '破局句沒有短名：' + lastLine(state));
  });

  test('業界安全協定簽成之後破局，由成員裡激進度最高的那一家退出，並從成員拿掉', async () => {
    /* 簽成之後：成員是 aurelian 與 covenant，agg 最高的 helion 不是成員 —— 退出的是成員裡 agg 最高的 covenant，
       走失敗句梯子、從成員拿掉 */
    const signed = await table({ treatySigned: true, treatyMembers: ['aurelian', 'covenant'] });
    assert.equal(treatyExit(signed).key, 'covenant', '簽成之後要先從成員裡挑');
    runSeeded(signed, SEED_LOSE);
    assert.equal(lastLine(signed), TREATY_BREAKS[0](shortName(byKey(signed, 'covenant'))),
      '簽成之後第一次破局，該印失敗句梯子第一格、帶 Signatory 的短名，實際是「' + lastLine(signed) + '」');
    assert.deepEqual(signed.treatyMembers, ['aurelian'], '退出的成員沒有拿掉');
  });

  test('業界安全協定簽成之後破局，沒有成員可以退出時，改印別家拒絕加入，照樣算一次破局', async () => {
    /* 唯一的成員是第三級（不退出）：挑其餘的家裡 agg 最高的 helion，它沒簽過，印拒絕加入；失敗次數照加 */
    const outside = await table({ treatySigned: true, treatyMembers: ['aurelian'] }, { aurelian: 3 });
    assert.equal(treatyExit(outside).key, 'helion', '唯一的成員是第三級時，該挑其餘的家裡 agg 最高的 Heliacal');
    runSeeded(outside, SEED_LOSE);
    assert.equal(lastLine(outside), '▸ 協商破局：' + shortName(byKey(outside, 'helion')) + ' 拒絕加入。',
      '挑到的家不是成員，該印拒絕加入那一句，實際是「' + lastLine(outside) + '」');
    assert.equal(outside.treatyFails, 1, '拒絕加入也算一次破局');
  });
});

describe('T10 每破局一次，失敗句往下一格', () => {
  test('第一次協定破局兩次、簽成、維持協定再破局：第 k 次破局是第 k 格；超過格數停在最後一格', async () => {
    const state = await table();
    const breakOnce = () => {
      const quitter = shortName(treatyExit(state));
      runSeeded(state, SEED_LOSE);
      return quitter;
    };
    for (const k of [1, 2]) {
      const quitter = breakOnce();
      assert.equal(state.treatyFails, k, '第 ' + k + ' 次破局，失敗次數該是 ' + k + '，實際 ' + state.treatyFails);
      assert.equal(lastLine(state), TREATY_BREAKS[k - 1](quitter), '第 ' + k + ' 次破局該印梯子第 ' + k + ' 格，實際是「' + lastLine(state) + '」');
    }
    runSeeded(state, SEED_WIN);
    assert.equal(state.treatySigned, true, '探針設錯：種子 11 該談成');
    assert.equal(state.treatyFails, 2, '簽成不算破局');
    const quitter = breakOnce();
    assert.equal(state.treatyFails, 3, '維持協定的破局沒有算進梯子');
    assert.equal(lastLine(state), TREATY_BREAKS[2](quitter), '簽成之後再破局（第 3 次）該印梯子第 3 格，實際是「' + lastLine(state) + '」');
    state.treatyFails = TREATY_BREAKS.length;
    const last = breakOnce();
    assert.equal(lastLine(state), TREATY_BREAKS[TREATY_BREAKS.length - 1](last), '超過格數該停在最後一格，實際是「' + lastLine(state) + '」');
  });
});

describe('T11 沒有家可以退出', () => {
  test('只剩第三級那一家、或四家都解散：照樣信任 +1、失敗 +1、冷卻，印不寫名字的那一句', async () => {
    const heads = TREATY_BREAKS.map((grid) => grid('＠').split('＠')[0]);
    for (const alive of [['helion'], []]) {
      const state = await table({}, { helion: 3 });
      for (const rival of state.rivals) rival.alive = alive.includes(rival.key);
      const trust = state.trust;
      runSeeded(state, SEED_LOSE);
      const who = '還在的：' + (alive.join('、') || '一家都沒有');
      assert.equal(state.trust, trust + 1, '沒有家可以退出也照樣信任 +1（' + who + '），實際 ' + (state.trust - trust));
      assert.equal(state.treatyFails, 1, '沒有家可以退出也照樣算一次破局（' + who + '）');
      assert.equal(TREATY.can(state), false, '沒有家可以退出也照樣冷卻（' + who + '）');
      const line = lastLine(state);
      for (const rival of state.rivals) {
        assert.ok(!line.includes(rival.name) && !line.includes(shortName(rival)), '寫了對手的名字：' + line);
      }
      assert.ok(!heads.some((head) => line.startsWith(head)), '沒有家可以退出卻印了梯子那一格：' + line);
    }
  });
});

describe('T12 第一種形狀的字', () => {
  const LADDER = [
    [10, ['把四家公司的執行長關在同一個房間兩天。有時候有用。',
      '有用的那幾次，都是因為剛好有人剛出過事。']],
    [20, ['這一次有三家派了法務來，不是技術長。',
      '法務不會答應任何事，但他們會記錄每一句話。']],
    [30, ['議程多了一項：誰家的模型可以自己按下確認。',
      '四家都說自己的不行。散會前沒有人示範一次。']],
    [40, ['草案第三條：任何一方領先超過六個月就要通報。',
      '四家都點頭了。四家都沒有交出量測領先的方法。']],
    [50, ['房間裡每個人都知道，跑最快的那一個不在這個房間裡。',
      '沒有人說出來。說出來就得處理它。']],
    [60, ['有人提議把「不准做的事」列成清單。開了兩天。',
      '清單上每一條，都有人說自己的模型已經做得到了。']],
    [70, ['有人提議停六個月。表決前，一家的法務出去接了通電話。',
      '他回來投了反對。沒有人問那通電話是誰打的。']],
    [80, ['你們談的東西，速度已經比談判本身快了。',
      '散會那天，議程第一項已經過時了。沒有人提議重排。']],
    [90, ['四家公司的談判代表，有三家派的是模型。',
      '它們在四十分鐘內談完了人類兩年沒談完的那一條。']],
  ];
  /* 協定還沒推過（state.acts.treaty 是 0）的局，20 那一層讀的那兩行：不寫「這一次」、不寫家數 */
  const FIRST = ['坐到桌邊的多半是法務，不是技術長。', '第一次見面，他們不答應任何事，只把每一句話記下來。'];

  test('第一種形狀的名字、短說明、九層說明（推過一次之後；還沒推過的局 20 那一層讀第一次那一版）、鎖住的理由與解鎖句', () => {
    assert.equal(TREATY.label, '推動業界安全協定', '協定的名字不是原本那一句，實際是「' + TREATY.label + '」');
    assert.equal(TREATY.hint, '降低對手的魯莽程度', '協定的短說明不是原本那一句，實際是「' + TREATY.hint + '」');
    assert.equal(TREATY.lockReason, '沒有人會為了一個玩具坐下來談', '協定鎖住的理由不是原本那一句，實際是「' + TREATY.lockReason + '」');
    assert.equal(TREATY.unlockNews, '四家公司終於承認彼此在做同一件事。願意坐下來的人，現在找得到了。',
      '協定的解鎖句不是原本那一句，實際是「' + TREATY.unlockNews + '」');
    for (const [cap, lines] of LADDER) {
      assert.deepEqual(TREATY.tag({ cap, marks: {}, acts: { treaty: 1 } }), lines, '推過一次之後，能力 ' + cap + ' 那一層說明不是原本那兩行');
    }
    for (const [cap, lines] of LADDER) {
      assert.deepEqual(TREATY.tag({ cap, marks: {} }), cap === 20 ? FIRST : lines, '還沒推過、cap ' + cap);
    }
  });

  test('簽成那三行、好事那一句、時間線那一句', async () => {
    const state = await table();
    runSeeded(state, SEED_ALL4);
    assert.deepEqual(state.log.map(strip), ['▸ 協定簽署：Heliacal、長明、Antecessor、Signatory', '　　承諾部署前評估與能力門檻通報。',
      '  沒有強制力，但現在打破它是要上頭條的。'], '四家都簽的那一次，簽成那三行不對');
    assert.equal(state.goodDeeds[state.goodDeeds.length - 1].deed, '把願意來的對手關進同一個房間，簽下了業界安全協定',
      '簽成記的那一件好事不是原本那一句');
    const row = state.timeline[state.timeline.length - 1];
    assert.deepEqual([row.kind, row.text], ['policy', '業界安全協定簽署'], '簽成那一筆時間線該是 policy、「業界安全協定簽署」');
  });
});

describe('T13 第二種形狀進了說明梯子的掃描', () => {
  test('allTagRows() 裡 label 是 second.label 的列有九種說明，每一列兩行', async () => {
    const rows = (await allTagRows()).filter((row) => row.label === TREATY.second.label);
    assert.equal(new Set(rows.map((row) => row.lines.join('|'))).size, 9, '掃描裡維持協定的說明該有九種（九層），實際 '
      + new Set(rows.map((row) => row.lines.join('|'))).size + ' 種');
    assert.ok(rows.every((row) => row.lines.length === 2), '掃描裡維持協定的說明有一層不是兩行');
    assert.ok(rows.every((row) => row.action === 'treaty' && row.tier.startsWith('second:')), '維持協定那幾列該掛在 treaty、層名以 second: 開頭');
  });
});

describe('T14 協定的字沒有佔位、放得下、各不相同', () => {
  /* 名字欄、短說明（價碼之後）、灰項理由在 74 欄的選單上整句看得到的寬；結算句一行 */
  const LIMIT = { label: 24, hint: 32, reason: 23, said: 66 };
  const wide = (text) => U.displayWidth(strip(text));
  const noPlaceholder = (text, what) => assert.ok(!text.includes('（佔位'), what + '還是佔位：' + text);

  test('沒有佔位、放得下、八格各不相同、四家都是成員又都簽的那一次續簽第一行是四家的家名', async () => {
    const { label, hint } = TREATY.second;
    for (const [text, limit, what] of [[label, LIMIT.label, '維持協定的名字'], [hint, LIMIT.hint, '維持協定的短說明'],
      [TREATY.reason, LIMIT.reason, '破局冷卻的理由']]) {
      noPlaceholder(text, what);
      assert.ok(wide(text) <= limit, what + ' ' + wide(text) + ' 欄（上限 ' + limit + '）：' + text);
    }
    const rows = (await allTagRows()).filter((row) => row.label === label);
    assert.equal(rows.length > 0, true, '探針壞了：掃不到維持協定那一列');
    for (const row of rows) for (const line of row.lines) noPlaceholder(line, '維持協定的說明 ' + row.tier + ' ');
    /* 20 那一層第二行：能力比簽約那一季（state.treatyCap）高出 5 以上才印「你們自己已經過了」，不然換一句；第一行兩支一樣 */
    const twenty = (cap) => TREATY.second.tag({ cap, marks: {}, treatyCap: 20 });
    assert.ok(twenty(26)[1].includes('你們自己已經過了'), '能力高出簽約那一季 6：' + twenty(26)[1]);
    assert.ok(!twenty(25)[1].includes('你們自己已經過了'), '能力只高出 5 還印「已經過了」：' + twenty(25)[1]);
    assert.equal(twenty(25)[0], twenty(26)[0], '20 那一層第一行兩支該一樣（只有第二行看 treatyCap）');
    noPlaceholder(twenty(25)[1], '續簽說明 20 那一層');
    assert.ok(wide(twenty(25)[1]) <= 66, '續簽說明 20 那一層 ' + wide(twenty(25)[1]) + ' 欄');

    const breaks = TREATY_BREAKS.map((grid) => grid('Antecessor'));
    assert.equal(new Set(breaks).size, TREATY_BREAKS.length, '失敗句梯子有兩格同一句');
    for (const line of breaks) {
      noPlaceholder(line, '失敗句');
      assert.ok(line.startsWith('▸ ') && line.includes('Antecessor'), '失敗句的形狀不對：' + line);
      assert.ok(wide(line) <= LIMIT.said, '失敗句 ' + wide(line) + ' 欄：' + line);
    }

    const alone = await table({}, { helion: 3 });
    for (const rival of alone.rivals) rival.alive = rival.key === 'helion';
    runSeeded(alone, SEED_LOSE);
    const nobody = lastLine(alone);
    noPlaceholder(nobody, '不寫名字的破局句');
    assert.ok(wide(nobody) <= LIMIT.said && !breaks.includes(nobody), '不寫名字的破局句：' + nobody);

    const kept = await table({ treatySigned: true, treatyMembers: ['helion', 'changming', 'aurelian', 'covenant'] });
    runSeeded(kept, SEED_ALL4);
    const [said, rest] = kept.log.slice(-2).map(strip);
    assert.equal(kept.log.length, 2, '成員都續簽的那一句不是兩行');
    for (const line of [said, rest]) {
      noPlaceholder(line, '續簽那一句');
      assert.ok(wide(line) <= LIMIT.said, '續簽那一句 ' + wide(line) + ' 欄：' + line);
    }
    assert.equal(said, '▸ 續簽完成：Heliacal、長明、Antecessor、Signatory', '續簽第一行不是四家的家名（四家都是成員、都簽）');

    /* 成員一家都沒有的那一次：四家都是第一次簽，印新加入、四家都記進成員 */
    const joined = await table({ treatySigned: true });
    runSeeded(joined, SEED_ALL4);
    const fresh = strip(joined.log[0]);
    noPlaceholder(fresh, '新加入那一句');
    assert.ok(fresh.startsWith('▸ 新加入：') && wide(fresh) <= LIMIT.said, '新加入那一句：' + fresh);
    assert.deepEqual(joined.treatyMembers, ['helion', 'changming', 'aurelian', 'covenant'], '四家都是第一次簽，四家都該記進成員（照 state.rivals 的順序）');

    /* 簽成之後破局、挑到的家不是成員：印拒絕加入，不走失敗句梯子 */
    const outside = await table({ treatySigned: true });
    runSeeded(outside, SEED_LOSE);
    const refused = lastLine(outside);
    noPlaceholder(refused, '拒絕加入那一句');
    assert.ok(refused.includes('拒絕加入') && wide(refused) <= LIMIT.said && !breaks.includes(refused), '拒絕加入那一句：' + refused);
  });
});
