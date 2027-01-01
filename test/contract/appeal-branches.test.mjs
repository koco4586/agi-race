import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 公開呼籲（actions.mjs 的 appealMenu）四條分支各自往哪裡動。
 *
 *   三條真的呼籲   監管都升、付了錢、呼籲次數 +1、時間線多一筆 policy、寫了 log
 *   到國會作證     董事會降、強硬呼籲 +1
 *   全面揭露       董事會降、強硬呼籲 +2、未爆彈歸零；活著的對手 agg 降而且 hostile 為真，解散的那一家不動
 *   算了           只寫一句 log：監管、資金、呼籲次數、冷卻與時間線都不動
 *
 * 只有這裡檢查得到：autoChoice 只在 REG=1 才按公開呼籲，而無人值守下 select() 多半挑第一項，
 * 作證與全面揭露在 --sim 裡是靠亂數撞到的。
 *
 * 這一檔不能 enableAuto()：要從外面按數字鍵挑分支。APPEAL.run(state) 呼叫的同一個同步段落裡
 * select() 就掛上 keypress 監聽，所以呼叫之後立刻按得到，不靠亂數、不靠種子。
 * 選單是 confirm: 'number'，只有數字鍵能選；按哪一個數字從畫出來的選單上照標籤找，不寫死位置。
 */

const U = await import('../../src/core/util.mjs');
const { strip } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');

T.setNoPause(true);
fixTerm(100, 44);
U.syncW();

const APPEAL = ACTIONS.find((one) => one.id === 'appeal');
const LABELS = { paper: '發表安全白皮書', testify: '到國會作證', blow: '全面揭露，包括自己', cancel: '算了' };

/* 中局：世界 L3、監管 44、兩件未爆彈；第四家已經解散 */
async function probe() {
  const state = await makeState({ reg: 44, worldLevel: 3, coverups: 2, money: 1e6, board: 60 });
  state.rivals[3].alive = false;
  state.log = [];
  return state;
}

/* 打開公開呼籲，照標籤按下那一項的數字鍵，等 run 跑完。 */
async function choose(state, label) {
  T.capBegin();
  const run = APPEAL.run(state);
  const opened = T.capEnd(null);
  const row = opened.map(strip).find((line) => line.includes(label));
  assert.ok(row, `選單上沒有「${label}」，探針壞了`);
  const key = row.match(/(\d+)\.\s/)[1];
  T.capBegin();
  let late;
  let timer;
  try {
    process.stdin.emit('keypress', key, { name: key });
    late = await Promise.race([run.then(() => ''),
      new Promise((done) => { timer = setTimeout(done, 2000, '兩秒還沒返回'); })]);
  } finally {
    clearTimeout(timer);
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  assert.equal(late, '', `按了 ${key}（${label}）之後 run 沒有返回`);
}

const snap = (state) => ({
  reg: state.reg, board: state.board, money: state.money, coverups: state.coverups,
  appeals: state.appeals, hardAppeals: state.hardAppeals, cooldown: state.appealCooldown,
  timeline: state.timeline.length, rivals: state.rivals.map((rival) => ({ agg: rival.agg, hostile: rival.hostile })),
});

describe('公開呼籲的三條呼籲', () => {
  for (const pick of ['paper', 'testify', 'blow']) {
    test(`${LABELS[pick]}：監管升、付了錢、呼籲次數 +1、時間線多一筆 policy、寫了 log`, async () => {
      const state = await probe();
      const before = snap(state);
      await choose(state, LABELS[pick]);
      assert.ok(state.reg > before.reg, `監管沒有升：${before.reg} → ${state.reg}`);
      assert.ok(state.money < before.money, '沒有付錢');
      assert.equal(state.appeals, before.appeals + 1);
      assert.equal(state.timeline.length, before.timeline + 1);
      assert.equal(state.timeline.at(-1).kind, 'policy');
      assert.ok(state.log.length > 0, '沒有寫 log');
    });
  }

  test('到國會作證：董事會降、強硬呼籲 +1', async () => {
    const state = await probe();
    const before = snap(state);
    await choose(state, LABELS.testify);
    assert.ok(state.board < before.board, `董事會沒有降：${before.board} → ${state.board}`);
    assert.equal(state.hardAppeals, before.hardAppeals + 1);
  });

  test('全面揭露：董事會降、強硬呼籲 +2、未爆彈歸零；活著的對手 agg 降、hostile 為真，解散的不動', async () => {
    const state = await probe();
    const before = snap(state);
    assert.ok(before.coverups > 0, '探針沒有未爆彈');
    await choose(state, LABELS.blow);
    assert.ok(state.board < before.board, `董事會沒有降：${before.board} → ${state.board}`);
    assert.equal(state.hardAppeals, before.hardAppeals + 2);
    assert.equal(state.coverups, 0);
    state.rivals.forEach((rival, at) => {
      if (rival.alive) {
        assert.ok(rival.agg < before.rivals[at].agg, `${rival.name} 的 agg 沒有降`);
        assert.equal(rival.hostile, true, `${rival.name} 沒有被標成 hostile`);
      } else {
        assert.deepEqual({ agg: rival.agg, hostile: rival.hostile }, before.rivals[at], `解散的 ${rival.name} 被動到了`);
      }
    });
  });
});

describe('公開呼籲的「算了」', () => {
  test('只寫一句 log：監管、資金、呼籲次數、冷卻與時間線都不動', async () => {
    const state = await probe();
    const before = snap(state);
    await choose(state, LABELS.cancel);
    assert.deepEqual(snap(state), before);
    assert.equal(state.log.length, 1);
  });
});
