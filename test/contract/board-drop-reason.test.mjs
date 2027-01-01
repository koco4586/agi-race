import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, report } from '../helpers.mjs';

/*
 * 董事會一季掉得多，結算頁印出是哪一種原因（economy.mjs 的 boardLine，tickEconomy 裡 settleBoard 加完之後）。
 * 為什麼：董事會每一季都會掉一點，掉得多的那一季玩家要知道是哪一件事讓它掉；每一季都印同一句就成了罐頭句，
 * 所以掉得多才印、寫的是掉得最多的那一種、同一種原因兩版輪著印。
 *
 * 規矩「董事會一季掉得多才說原因」：這一支是家，整支都檢查它。
 *
 *   門檻      從選單那一刻（state.boardAtMenu）掉不到 BOARD_SAY_DROP（作者定的數，6 點）不印，掉 6 點以上就印、沒有上限（探針量到 10 點）
 *   哪一種    四種原因各造一季（按的那件事自己扣的、落後領先的那一家、能力沒長、營收撐不起），寫的是掉得最多的那一種、
 *            恰好一句、那一種原因第一次印的是第一版
 *   短名      自己扣得最多的那一季，{行動} 填那一件事的短名（對齊研究、紅隊演練、募資、推動全球共管協議，跟同一頁那一件事的
 *            結算句同一個名字），不填選單上的全名；推動共管兩個名字一樣
 *   別的行動  別的行動（公開呼籲）自己扣得最多的那一季不印：它的結算句已經印了帳。八句照樣子比，{行動} 填什麼都算
 *   兩版      四種原因各兩版、八句各不相同；同一種原因連三次是第一版、第二版、第一版；一串季裡沒有一句連兩次一模一樣，
 *            而且每一種原因自己數：那一種第 1、3、5 次印第一版，第 2、4 次第二版（不是四種共用一個計數）
 *   不動遊戲  印不印那一句，之後的亂數與整份 state 都一樣（拿掉 log、news、那一句的計數與選單那一刻的董事會）
 *
 * 八句的字是設計定的，這一支不逐字比：讀遊戲匯出的 BOARD_WHY，核的是閘、哪一種與形狀。
 */

await import('../../src/registry.mjs');
const { rand, seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { BOARD_SAY_DROP, BOARD_WHY, tickEconomy } = await import('../../src/economy.mjs');

const labelOf = (id) => ACTIONS.find((one) => one.id === id).label;
/* {行動} 該填的短名：跟同一頁那一件事的結算句用同一個名字 */
const SHORT = { align: '對齊研究', redteam: '紅隊演練', raise: '募資', accord: '推動全球共管協議' };
/* 八句（self 的 {行動} 換成那一件事的短名，預設募資） */
const versions = (act = 'raise') => Object.keys(BOARD_WHY)
  .flatMap((why) => BOARD_WHY[why].map((line, i) => ({ why, i, line: line.split('{行動}').join(SHORT[act]) })));
const ALL = versions();
/* 八句的樣子：[{行動} 前面那一段, 後面那一段]；沒有 {行動} 的那幾句後面那一段是 undefined */
const ALL_SHAPES = Object.values(BOARD_WHY).flat().map((line) => line.split('{行動}'));
/* 這一季結算頁上董事會那一句：log 裡去色碼、去頭尾空白之後等於某一格某一版的那幾行 */
const boardRows = (state, act) => state.log.map((row) => strip(row).trim())
  .map((text) => versions(act).find((one) => one.line === text)).filter(Boolean);

/*
 * 一季的探針：能力 12、信任 0、董事會 60、地位 0、沒有磐石、這一季能力沒長、營收從 0 起算（只剩 settleCashflow 那一筆
 * 被動營收，折成董事會那一項約 0.4 點），對手都在你後面；每季的基本盤沒撐住的那一截約 4.8 點。over 改這一季：
 *   menu   選單那一刻的董事會（減掉 60 就是這一季按的那件事自己扣了幾點）
 *   act    這一季按的行動 id
 *   gain   這一季的能力增加（settleBoard 的能力那一項）
 *   ahead  領先的那一家贏你幾點（> 14 扣 4、> 30 再扣 5）
 */
async function quarter(over, state) {
  const one = state || await makeState({ cap: 12, stage: 0, trust: 0, patron: false, money: 4e4 });
  Object.assign(one, { board: 60, lastCapGain: over.gain || 0, lastRevenue: 0, log: [], news: [], lastAction: over.act });
  if (over.menu === undefined) delete one.boardAtMenu;
  else one.boardAtMenu = over.menu;
  one.rivals.forEach((rival, i) => Object.assign(rival, { alive: true, cap: one.cap - 5 - i }));
  if (over.ahead) one.rivals[0].cap = one.cap + over.ahead;
  tickEconomy(one);
  return one;
}

/* 四種原因各一季：[探針, 該印的那一種] */
const PROBES = [
  [{ menu: 72, act: 'raise' }, 'self'],                       // 募資自己扣了 12，比沒撐住的基本盤大
  [{ menu: 60, act: 'train', ahead: 35 }, 'lead'],             // 落後 35：扣 9
  [{ menu: 64, act: 'align', ahead: 20 }, 'cap'],              // 能力沒長：基本盤沒撐住約 4.8，大過對齊研究的 4 與落後的 4
  [{ menu: 63, act: 'redteam', ahead: 20, gain: 0.2 }, 'rev'], // 能力長了一點、營收更少：約 4.3，大過紅隊的 3 與落後的 4
];

test('董事會從選單那一刻掉不到 6 點不說原因，掉 6 到 10 點就說', async () => {
  assert.equal(BOARD_SAY_DROP, 6, '門檻是作者定的數，該是 6 點，實際是 ' + BOARD_SAY_DROP);
  /* 掉不到門檻：這一季只剩每季的基本盤沒撐住（約 4.8 點）；對齊研究再扣 2，掉到約 6.8：要印，是能力那一格 */
  const calm = await quarter({ menu: 60, act: 'train' });
  assert.ok(60 - calm.board < BOARD_SAY_DROP, '探針設錯：這一季掉了 ' + (60 - calm.board));
  assert.deepEqual(boardRows(calm), [], '掉不到 ' + BOARD_SAY_DROP + ' 點也印了');
  const edge = await quarter({ menu: 62, act: 'align' });
  assert.ok(62 - edge.board >= BOARD_SAY_DROP && 62 - edge.board < 10, '探針設錯：這一季掉了 ' + (62 - edge.board));
  assert.deepEqual(boardRows(edge).map((one) => one.why), ['cap'], '掉 6 到 10 之間沒有印能力那一格');
});

test('董事會那一句寫的是這一季掉得最多的那一種原因，恰好一句', async () => {
  for (const [over, want] of PROBES) {
    const state = await quarter(over);
    const where = JSON.stringify(over);
    assert.ok(over.menu - Math.min(100, Math.max(0, state.board)) >= BOARD_SAY_DROP, where + '：探針設錯，這一季沒掉到門檻');
    const rows = boardRows(state);
    assert.equal(rows.length, 1, where + '：董事會那一句印了 ' + rows.length + ' 句');
    assert.equal(rows[0].why, want, where + '：印的是 ' + rows[0].why + ' 那一格，應該是 ' + want);
    assert.equal(rows[0].i, 0, where + '：這一種原因第一次印，不是第一版');
  }
});

test('自己扣得最多的那一季，董事會那一句填那件事的短名，不填全名', async () => {
  for (const line of BOARD_WHY.self) assert.equal(line.split('{行動}').length - 1, 1, 'self 那一格每一版要恰好一個 {行動}：' + line);
  /* 四件事各自扣得最多的那一季：{行動} 填那一件的短名，不是選單上的全名（推動共管兩個一樣） */
  for (const act of Object.keys(SHORT)) {
    const rows = boardRows(await quarter({ menu: 72, act }), act);
    assert.deepEqual(rows.map((one) => one.why), ['self'], act + '：自己扣得最多的那一季沒有印 self 那一格');
    const line = rows[0].line;
    assert.ok(line.includes(SHORT[act]) && !line.includes('{行動}'), act + '：{行動} 沒有換成短名：' + line);
    if (labelOf(act) !== SHORT[act]) assert.ok(!line.includes(labelOf(act)), act + '：填的是選單上的全名：' + line);
  }
});

test('別的行動自己扣得最多的那一季，董事會那一句不印：它的結算句已經印了帳', async () => {
  assert.deepEqual(boardRows(await quarter({ menu: 72, act: 'appeal' })), [], '別的行動（公開呼籲）自己扣得最多的那一季也印了');
  /* {行動} 填的不是那四件的短名時 boardRows 讀不出來：照八句的樣子比，{行動} 那一段填什麼都算 */
  const said = (await quarter({ menu: 72, act: 'appeal' })).log.map((row) => strip(row).trim()).filter((text) => ALL_SHAPES
    .some(([head, tail]) => (tail === undefined ? text === head : text.startsWith(head) && text.endsWith(tail))));
  assert.deepEqual(said, [], '別的行動（公開呼籲）自己扣得最多的那一季，董事會那一句一句都不該印，實際印了：' + said.join(' / '));
});

test('董事會那一句同一種原因兩版輪著印，一串季裡沒有一句連兩次一樣', async () => {
  for (const why of ['self', 'lead', 'cap', 'rev']) {
    assert.ok(Array.isArray(BOARD_WHY[why]) && BOARD_WHY[why].length === 2, why + ' 那一格不是兩版');
    assert.notEqual(BOARD_WHY[why][0], BOARD_WHY[why][1], why + ' 那一格兩版一樣（罐頭句子）');
  }
  assert.equal(new Set(ALL.map((one) => one.line)).size, 8, '四種原因各兩版的八句裡有重複的');
  /* 同一種原因連三次：第一版、第二版、第一版 */
  const state = await quarter({ menu: 60, act: 'train', ahead: 35 });
  const said = [boardRows(state)[0]];
  for (const [over] of [[{ menu: 60, act: 'train', ahead: 35 }], [{ menu: 60, act: 'train', ahead: 35 }]]) {
    said.push(boardRows(await quarter(over, state))[0]);
  }
  assert.deepEqual(said.map((one) => one.why + one.i), ['lead0', 'lead1', 'lead0'], '同一種原因沒有兩版輪著');
  /* 一串季裡沒有一句連兩次一模一樣 */
  const order = ['cap', 'cap', 'self', 'self', 'self', 'lead', 'rev', 'rev', 'cap', 'lead', 'lead', 'self', 'cap'];
  const byWhy = Object.fromEntries(PROBES.map(([over, why]) => [why, over]));
  const run = [];
  const seq = [...said];
  for (const why of order) {
    const rows = boardRows(await quarter(byWhy[why], state));
    assert.equal(rows.length, 1, why + '：那一季沒有恰好一句');
    run.push(rows[0].line);
    seq.push(rows[0]);
  }
  run.forEach((line, k) => assert.ok(k === 0 || line !== run[k - 1], '第 ' + (k + 1) + ' 季跟前一季印同一句：' + line));
  /* 每一種原因自己數：那一種原因第 1、3、5 次印第一版，第 2、4 次印第二版（不是四種原因共用一個計數） */
  const turns = Object.create(null);
  const off = [];
  seq.forEach((one, at) => {
    const k = turns[one.why] || 0;
    turns[one.why] = k + 1;
    if (one.i !== k % 2) off.push('第 ' + (at + 1) + ' 季 ' + one.why + '：這一種原因第 ' + (k + 1) + ' 次印，該是第 ' + (k % 2 + 1) + ' 版，實際第 ' + (one.i + 1) + ' 版');
  });
  assert.equal(off.length, 0, report('每一種原因沒有自己輪著印（哪一季、哪一種、第幾次）', off));
});

test('董事會那一句印不印，之後的亂數與整份狀態都一樣', async () => {
  /* 同一季拿掉 boardAtMenu（只算 settleBoard 那一筆，掉不到門檻）；比的是整份 state，拿掉只給畫面用的 log、news、
     那一句自己的計數 boardSaid，與兩季本來就不一樣的 boardAtMenu */
  const bare = (one) => {
    const copy = JSON.parse(JSON.stringify(one));
    for (const key of ['log', 'news', 'boardSaid', 'boardAtMenu']) delete copy[key];
    return copy;
  };
  const take = async (menu) => {
    seedRng(41);
    try {
      const one = await quarter({ menu, act: 'raise' });
      return { next: rand(), state: bare(one), rows: boardRows(one).length };
    } finally { unseedRng(); }
  };
  const loud = await take(72);
  const quiet = await take(undefined);
  assert.equal(loud.rows, 1, '探針設錯：印的那一季沒印');
  assert.equal(quiet.rows, 0, '探針設錯：不印的那一季印了');
  const keys = [...new Set([...Object.keys(loud.state), ...Object.keys(quiet.state)])];
  const differ = keys.filter((key) => JSON.stringify(loud.state[key]) !== JSON.stringify(quiet.state[key]));
  if (loud.next !== quiet.next) differ.unshift('下一個亂數');
  assert.deepEqual({ ...loud, rows: 0 }, { ...quiet, rows: 0 }, '印了那一句之後，跟不印的那一季不一樣的：' + differ.join('、'));
});
