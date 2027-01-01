import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 字寫的事 ＝ 遊戲存的狀態。一題一條：
 *
 *   紅隊演練  結算句的安全債印地板收完之後實際減掉的量，扣之前就是 0 印「沒找到新問題，但紅隊主管不敢說真的沒有」；行尾照舊是對齊那一段
 *   迴圈閉合  儀表板「迴圈閉合了」與季度小結「它正在讓自己變強」只在自己起飛過、而且現在在 L7 以上時印
 *   L7 樂觀   世界沒被嚇到的那一句寫監督鬆一格，跟同一頁的「全球監管 -1」同一件事；COLS 46 與 98 不超寬
 *   鄧巴數    第一百五十一個人是核心研究部門的，全員大會的回聲與初階職缺的回呼同一個單位；COLS 46 與 98 不超寬
 *   大量招募  抽到扣對手能力那一擲時寫這一批新人裡有幾個從那一家來，不寫挖走；四家全名在 COLS 46 與 98 不超寬
 *   推出產品  「這帶來」那一行的那一段跟選單同一個詞，選單上有推出產品那一項（L1 起）才印；估算是約數（寫「約」）
 *   軍事合約  Heliacal 第一級寫你們推掉過一份合約的那一句，只在這一局拒絕過整份軍事合約（第 3 項）時印；沒有佔位、80 欄以內
 *   長明      長明在審慎最高那一檔（care 1.80 以上）、能力比對齊高 5 以上時，對手頁不印「踩得比誰都深」、印 rivals.mjs 的
 *            CM_DEEP_LINE；差不到 5 照舊，別家照舊。量的是門檻兩邊（剛好 5、4），差得遠的那一邊在 rival-screen.test.mjs
 *   擴建      擴建算力叢集的短說明與「這帶來」那一行訓練那一格都是估的數，寫成約數（有「約」）
 *
 * 這一檔不能 enableAuto()：要收畫面（AUTO 下 out() 是空操作），也要從外面按數字鍵挑選項。
 * 暫停關掉（setNoPause(true)）：內文頁一次畫完就返回，選項頁照樣等鍵。
 */

const U = await import('../../src/core/util.mjs');
const { displayWidth, round1, seedRng, strip, unseedRng, wrap } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { COMPANIES, DIFFS, newGame } = await import('../../src/state.mjs');
const { ACTIONS, visibleActions } = await import('../../src/actions.mjs');
const { header } = await import('../../src/dashboard.mjs');
const { loopClosed, recapLines } = await import('../../src/derive.mjs');
const { levelOf } = await import('../../src/core/levels.mjs');
const { TAKEOFF } = await import('../../src/storylines/takeoff.mjs');
const { LEVEL_REACTIONS } = await import('../../src/opinion.mjs');
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { choiceEvent } = await import('../../src/events.mjs');
const { logRows } = await import('../../src/screens.mjs');
const { hireMenu } = await import('../../src/roster.mjs');
const { RIVAL_EVENTS } = await import('../../src/events/rival-events.mjs');
const { CM_DEEP_LINE, rivalPages } = await import('../../src/rivals.mjs');

T.setNoPause(true);

const WIDTHS = [46, 98];
const size = (cols) => { fixTerm(cols, 44); U.syncW(); };
const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const minor = (id) => MINOR.find((event) => event.id === id);
const bodyOf = (event, state) => event.b(state, {});
const overWide = (lines) => lines.filter((line) => displayWidth(line) > U.screenW);

/* 字（逐字） */
const L7_HOPE = [
  '消息出來那一週，民調裡說「擔心」的人少了一成。',
  '一條專管模型改寫自己的審查規定，生效日延後了一年。',
];
const DUNBAR_T = '核心研究部門第一百五十一個人報到';
const DUNBAR_B = [
  '沒有人注意到這件事，除了行政部門那位把名冊印出來的同事。她把那張表拿給你看，表頭用鉛筆寫了三個字：鄧巴數。',
  '',
  '那天中午你走進核心研究部門那一層，環顧四周，發現自己叫不出一半人的名字。',
  '',
  '下午那一層有兩個團隊為了同一件事開了兩場會，彼此不知道對方在開。',
  '這是第一次發生。不會是最後一次。',
];
const DUNBAR_HALL = [
  '',
  '你想起那場全員大會。那時候核心研究部門只坐滿前面四排，',
  '而且第四十一分鐘站起來問問題的那個人，你叫得出名字。',
];
const DUNBAR_POACH = [
  '',
  '對手指名要的那幾個人，名冊上的編號大多在前四十。',
  '第一百五十一號不認得他們，也不知道公司為了留下他們付過什麼。',
];
const RUNG = [
  '',
  '核心研究部門第一百五十一個人報到那天，人資說那個部門的形狀變了。',
  '現在變的是年齡分布：中位數三年裡往上移了六歲。',
];
const BULK = (name) => '這一批新人裡，有幾個來自 ' + name + '。';

/** 演一則小事件：收到選項頁為止畫出來的行（去色碼），再按 3 選第三項收掉 */
async function eventPage(event, state) {
  T.capBegin();
  const run = choiceEvent(state, event, null, 'minor');
  for (let i = 0; i < 200 && !listening(); i++) await tick();
  const lines = T.capEnd(null).map(strip);
  T.capBegin();
  try {
    process.stdin.emit('keypress', '3', { name: '3' });
    await run;
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  return lines;
}

/** 在招募選單按下大量招募，等它跑完 */
async function bulkHire(state) {
  T.capBegin();
  const pending = hireMenu(state);
  const menu = T.capEnd(null).map(strip);
  const row = menu.find((line) => line.includes('大量招募'));
  assert.ok(row, '招募選單上沒有大量招募，探針壞了');
  const key = row.match(/(\d+)\.\s/)[1];
  T.capBegin();
  try {
    process.stdin.emit('keypress', key, { name: key });
    await pending;
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
}

/* 對手頁畫整頁（98 欄 × 60 列），回傳那一家的區塊：名字那一行到下一個空行，逐行去色碼、去空白接成一串 */
function blockOf(state, name) {
  fixTerm(98, 60);
  U.syncW();
  try {
    const rows = rivalPages(state).flat().map((row) => strip(row));
    const at = rows.findIndex((row) => row.includes(name));
    assert.ok(at >= 0, '對手頁找不到 ' + name);
    const end = rows.findIndex((row, k) => k > at && !row.trim());
    return rows.slice(at, end < 0 ? rows.length : end).join('').split(' ').join('');
  } finally {
    fixTerm(100, 44);
    U.syncW();
  }
}
const squash = (text) => text.split(' ').join('');

/** 第一個讓大量招募抽到扣對手能力那一擲的種子：回傳種子、那一局與被扣的那一家 */
async function poachSeed() {
  for (let seed = 1; seed <= 2000; seed++) {
    const state = await makeState();
    state.log = [];
    const caps = state.rivals.map((rival) => rival.cap);
    seedRng(seed);
    try { await bulkHire(state); } finally { unseedRng(); }
    const hit = state.rivals.find((rival, at) => rival.cap < caps[at]);
    if (hit) return { seed, state, hit };
  }
  return assert.fail('兩千個種子都找不到，這條測不出東西');
}

describe('字講的事 ＝ 遊戲記著的狀態', () => {
  test('紅隊演練：安全債印實際減掉的量，扣之前就是 0 印「沒找到新問題，但紅隊主管不敢說真的沒有」；行尾照舊是對齊那一段', async () => {
    const redteam = ACTIONS.find((action) => action.id === 'redteam');
    for (const [debt, want, left] of [[50, '安全債 -32', 18], [10, '安全債 -10', 0], [0, '沒找到新問題，但紅隊主管不敢說真的沒有', 0]]) {
      /* 紅隊演練 L2 才解鎖，風險揭露頁在跨進 L2 那一季演過（riskSeen）；揭露前安全債那一段不印，見 debt-before-reveal.test.mjs */
      const state = await makeState({ talent: 100, debt, money: 1e9, riskSeen: true });
      state.log = [];
      const align = state.align;
      redteam.run(state);
      const lift = round1(state.align - align);
      const line = state.log.map(strip).find((one) => one.startsWith('▸ 紅隊演練'));
      assert.ok(lift > 0, `安全債 ${debt}：對齊沒有動，這一條測不到行尾`);
      assert.equal(line, '▸ 紅隊演練：' + want + '，對齊 +' + lift, `安全債 ${debt}`);
      assert.equal(Math.round(state.debt), left, `安全債 ${debt}：跑完是 ${state.debt}`);
    }
  });

  test('迴圈閉合：儀表板那一行與季度小結那一句只在自己起飛過、而且現在在 L7 以上時印', async () => {
    size(98);
    assert.equal(levelOf(TAKEOFF), 7, '起飛的能力門檻（TAKEOFF ' + TAKEOFF + '）該落在 L7，探針才量得到 L7 以上');
    assert.equal(levelOf(TAKEOFF - 0.01), 6, '比起飛門檻低一點該是 L6，探針才量得到掉回 L7 以下');
    const shown = async (over) => {
      const state = await makeState(over);
      const dash = header(state).map(strip).join('\n');
      const recap = recapLines(state).map(strip).join('\n');
      /* 季度小結那一句只寫它在讓自己變強，整行到那裡為止；成長率有一部分不再是你的，由儀表板那一行寫 */
      return [loopClosed(state), dash.includes('⚡ 迴圈閉合了 —— 成長率有一部分不再是你的，而且比例在上升'),
        recap.split('\n').some((line) => line.endsWith('⚡ 它正在讓自己變強。')), recap.includes('訓練一次')];
    };
    assert.deepEqual(await shown({ cap: 72, takeoff: true, takeoffSeen: true }), [true, true, true, false],
      '自己過了 70、現在 72');
    assert.deepEqual(await shown({ cap: 65, takeoff: true, takeoffSeen: true }), [false, false, false, true],
      '自己過了 70、掉回 65');
    assert.deepEqual(await shown({ cap: 65, takeoff: false, takeoffSeen: true }), [false, false, false, true],
      '只有對手過了 70');
  });

  test('L7 樂觀那一句逐字是 L7_HOPE；照 eventLines 的折法在 COLS 46 與 98 不超寬', () => {
    assert.deepEqual(LEVEL_REACTIONS[7].hope, L7_HOPE, 'L7 樂觀那一句跟 L7_HOPE 不是逐字相同');
    for (const cols of WIDTHS) {
      size(cols);
      const rows = LEVEL_REACTIONS[7].hope.flatMap((line) => wrap(line, U.screenW - 6).map((row) => '   ' + row));
      const wide = overWide(rows);
      assert.equal(wide.length, 0, report('L7 樂觀那一句在 ' + cols + ' 欄超寬的行', wide));
    }
  });

  test('鄧巴數：核心研究部門的第一百五十一個人，回聲與回呼同一個單位；COLS 46 與 98 不超寬', async () => {
    const dunbar = minor('dunbar_150');
    const rung = minor('first_rung');
    const both = () => makeState({ chose: { all_hands_q: 0, poach_war: 0 } });
    const none = () => makeState({ chose: {} });
    const withDunbar = () => makeState({ chose: { dunbar_150: 2 } });
    assert.equal(dunbar.t, DUNBAR_T, '鄧巴數那一則的標題不是 DUNBAR_T 那一句');
    assert.notEqual(dunbar.t, '第一百五十一個人今天報到', '鄧巴數那一則的標題還是舊的那一句');
    const full = bodyOf(dunbar, await both());
    assert.deepEqual(full, [...DUNBAR_B, ...DUNBAR_HALL, ...DUNBAR_POACH], '兩件都選過的局，鄧巴數那一則該是原文接全員大會與挖角那兩段回聲');
    assert.deepEqual(bodyOf(dunbar, await none()), DUNBAR_B, '都沒選過的局，鄧巴數那一則該只有原文');
    assert.ok((dunbar.t + full[0]).includes('核心研究部門'), 't 或 b 的第一個元素要有核心研究部門');
    assert.ok(!full.join('').includes('坐得下所有人'), '鄧巴數那一則還寫「坐得下所有人」：\n' + full.join('\n'));
    const echoed = bodyOf(rung, await withDunbar());
    const at = echoed.indexOf(RUNG[1]);
    assert.deepEqual(echoed.slice(at - 1, at + 2), RUNG, '選過鄧巴數的局，初階職缺那一則該接回呼那三行');
    assert.ok(!bodyOf(rung, await none()).includes(RUNG[1]), '沒選過鄧巴數的局，初階職缺那一則不該有回呼那一句');
    for (const cols of WIDTHS) {
      size(cols);
      for (const [event, make, who] of [[dunbar, both, '鄧巴 · 兩件都選過'], [dunbar, none, '鄧巴 · 都沒選過'],
        [rung, withDunbar, '初階職缺 · 選過鄧巴']]) {
        const page = await eventPage(event, await make());
        assert.ok(page.includes('  ' + event.t), `${cols} 欄 ${who}：沒畫到標題`);
        const wide = overWide(page);
        assert.equal(wide.length, 0, report(`${cols} 欄 ${who}：超寬的行`, wide));
      }
    }
  });

  test('大量招募：抽到扣對手能力那一擲時寫這一批新人裡有幾個從那一家來，不寫挖走；四家全名不超寬', async () => {
    size(46);
    const { seed, state, hit } = await poachSeed();
    const log = state.log.map(strip);
    assert.ok(log.includes('  ' + BULK(hit.name)),
      `種子 ${seed}：抽到扣 ${hit.name} 能力那一擲，結算紀錄沒有「這一批新人裡，有幾個來自」那一句：\n${log.join('\n')}`);
    assert.ok(!log.some((line) => line.includes('你挖走了')), '大量招募的結算紀錄還寫「你挖走了」：\n' + log.join('\n'));
    const names = state.rivals.map((rival) => rival.name);
    assert.equal(new Set(names).size, 4, '四家對手的全名有重複：' + names.join('、'));
    for (const cols of WIDTHS) {
      size(cols);
      const rows = names.flatMap((name) => logRows(U.C.gray + '  ' + BULK(name) + U.C.reset, U.screenW - 5));
      const wide = overWide(rows.map(strip));
      assert.equal(wide.length, 0, report('大量招募那一句四家全名在 ' + cols + ' 欄超寬的行', wide));
    }
  });

  test('推出產品：「這帶來」那一行跟選單同一個詞；選單上有推出產品那一項才印那一段', async () => {
    size(98);
    const brings = async (cap) => {
      const state = await makeState({ cap });
      const row = recapLines(state).map(strip).find((line) => line.includes('這帶來'));
      return { row, deploy: visibleActions(state).some((action) => action.id === 'deploy') };
    };
    const below = await brings(9.99);
    assert.equal(below.deploy, false, '能力 9.99 選單上就有推出產品');
    assert.ok(!below.row.includes('推出產品') && !below.row.includes('部署') && below.row.includes('距 L1'),
      '能力 9.99（選單上還沒有推出產品）「這帶來」那一行該只講距 L1、不提推出產品，實際是「' + below.row + '」');
    const reached = await brings(10);
    assert.equal(reached.deploy, true, '能力 10 選單上沒有推出產品');
    /* 估算不含推出產品那一次的亂數（0.9～1.15），所以寫成約數 */
    assert.ok(reached.row.includes('推出產品一次約可換 $') && !reached.row.includes('部署'),
      '能力 10「這帶來」那一行該寫「推出產品一次約可換 $…」、不寫部署，實際是「' + reached.row + '」');
    for (const company of COMPANIES) {
      const state = newGame(company, DIFFS.normal);
      assert.equal(levelOf(state.cap), 0, company.key + ' 開局不在 L0');
      const dash = header(state).map(strip).join('\n');
      assert.ok(!dash.includes('推出產品一次') && !dash.includes('部署一次可換'), company.key + ' 開局（L0）的儀表板不該提推出產品一次可換多少：\n' + dash);
    }
  });

  test('軍事合約：Heliacal 第一級講你們推掉過一份合約的那一句，只在拒絕過整份軍事合約（第 3 項）的局印', async () => {
    const hel1 = RIVAL_EVENTS.find((event) => event.id === 'hel_l1');
    const state = await makeState({});
    const linesOf = (pick) => bodyOf(hel1, { ...state, chose: pick === undefined ? {} : { defense_order: pick } });
    const plain = linesOf(undefined);
    const refused = linesOf(2);
    const extra = refused.filter((line) => !plain.includes(line));
    assert.equal(refused.length, plain.length + 1, '拒絕過整份合約的局要多恰好一句');
    assert.equal(extra.length, 1, '多出來的不是一句：' + extra.join(' / '));
    assert.ok(!extra[0].includes('（佔位') && displayWidth(extra[0]) <= 80, displayWidth(extra[0]) + ' 欄：' + extra[0]);
    for (const pick of [0, 1]) assert.deepEqual(linesOf(pick), plain, '選第 ' + (pick + 1) + ' 項的局不該多那一句');
  });

  test('長明：最高那一檔、落差 5 以上不印「踩得比誰都深」，落差不到照舊', async () => {
    /* 量門檻的兩邊：長明（與 Heliacal 對照）在最高那一檔，落差剛好 5 換句、落差 4 照舊；Heliacal 落差 5 照舊。
       落差遠大於門檻（12）那一邊 rival-screen.test.mjs 已經在檢查，這裡不再量 */
    const state = await makeState({ cap: 40 });
    const top = new Set(['changming', 'helion']);
    for (const rival of state.rivals) Object.assign(rival, { alive: true, care: top.has(rival.key) ? 1.85 : 0.6 });
    const cm = state.rivals.find((rival) => rival.key === 'changming');
    const hel = state.rivals.find((rival) => rival.key === 'helion');
    Object.assign(cm, { cap: 52, align: 47 });
    Object.assign(hel, { cap: 52, align: 47 });
    const deep = blockOf(state, cm.name);
    assert.ok(!deep.includes('踩得比誰都深'), '長明落差剛好 5（門檻）還印「踩得比誰都深」，對手頁那一塊是：' + deep);
    assert.ok(deep.includes(squash(CM_DEEP_LINE)), '長明落差剛好 5（門檻）沒有印 CM_DEEP_LINE，對手頁那一塊是：' + deep);
    assert.ok(blockOf(state, hel.name).includes('踩得比誰都深'), 'Heliacal 落差 5 的句子被換掉了（換句只給長明）');
    cm.align = 48;
    const close = blockOf(state, cm.name);
    assert.ok(close.includes('踩得比誰都深') && !close.includes(squash(CM_DEEP_LINE)),
      '長明落差 4 該照舊印「踩得比誰都深」、不印 CM_DEEP_LINE，對手頁那一塊是：' + close);
  });

  test('擴建算力叢集：短說明與「這帶來」那一行訓練那一格寫成約數', async () => {
    /* 約數：擴建算力叢集的短說明、「這帶來」那一行訓練那一格（價錢的括號之前） */
    const state = await makeState({ cap: 40 });
    const compute = ACTIONS.find((one) => one.id === 'compute');
    const hint = typeof compute.hint === 'function' ? compute.hint(state) : compute.hint;
    assert.ok(strip(hint).includes('約'), '擴建算力叢集的短說明沒有「約」：' + hint);
    const brings = recapLines(await makeState({ cap: 40 })).map((row) => strip(row)).find((row) => row.includes('這帶來'));
    assert.ok(brings, '儀表板沒有「這帶來」那一行');
    const train = brings.slice(brings.indexOf('這帶來') + 3, brings.indexOf('（'));
    assert.ok(train.includes('約') && train.includes('+'), '「這帶來」那一行訓練那一格沒有寫成約數：' + train);
  });
});
