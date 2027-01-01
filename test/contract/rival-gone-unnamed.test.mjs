import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 解散的對手，結算句不再寫它的名字。
 *
 * 為什麼：那一家已經不在了，對齊研究或遊說的結算句還寫它「正在做什麼」，讀起來像沒人注意到它解散。
 * 不印的只有那一句：那一池照樣一次印一句、亂數抽的次數不變。
 *
 * 規矩「結算句不寫解散的對手的名字」：這一支是家，整支都檢查它。
 *
 *   每一項行動  Heliacal、Antecessor 任一家或兩家解散，按 60 次，結算句不寫解散的那一家的名字；兩家都在時只寫其中
 *              一家名字的那幾項，另一家解散的局照樣寫留下的那一家的名字。該走到的：兩家都在時，對齊研究、招募研究員、遊說、
 *              推動業界安全協定、取得對手的技術情報這五項都寫過名字
 *   對齊研究    有對手解散的局，印的句數與亂數次數不變
 *   遊說        Heliacal 解散的局，亂數次數不變
 *
 * 業界動態裡「兩家都還在才抽得到」的那四則在 news-flavor.test.mjs。
 */

const { rand, seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
T.setNoPause(true);
const { ACTIONS } = await import('../../src/actions.mjs');

const act = (id) => ACTIONS.find((one) => one.id === id);
const NAMES = { helion: 'Heliacal', aurelian: 'Antecessor' };
const GONE = [['helion'], ['aurelian'], ['helion', 'aurelian']];
const nameOf = (gone) => gone.map((key) => NAMES[key]).join('、');

/* 一項行動按 times 次（固定種子），gone 裡的對手先解散：回收結算句（去色碼）與下一個 rand() */
async function acted(id, gone, times) {
  const state = await makeState({ cap: 30, money: 1e9, alignSeen: true, riskSeen: true });
  for (const rival of state.rivals) if (gone.includes(rival.key)) rival.alive = false;
  state.log = [];
  let next;
  seedRng(29);
  try {
    for (let k = 0; k < times; k++) act(id).run(state);
    next = rand();
  } finally { unseedRng(); }
  return { log: state.log.map((line) => strip(line)), next };
}

/* 不等計時器：選單停下來之前不暫停（setNoPause） */
const soon = () => new Promise((done) => setImmediate(done));
/* 按一次行動；停在選單上（招募研究員那一種）就按 1 */
async function runOnce(one, state) {
  const out = one.run(state);
  if (!out || typeof out.then !== 'function') return;
  let done = false;
  let error;
  const going = out.catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let n = 0; n < 200 && !done; n++) {
      await soon();
      if (!done && process.stdin.listenerCount('keypress') > 0) process.stdin.emit('keypress', '1', { name: '1' });
    }
  } finally { process.stdin.removeAllListeners('keypress'); }
  assert.ok(done, one.label + '：按了 200 次還沒返回');
  await going;
  assert.equal(error, undefined, one.label + '：丟錯了\n' + String(error && error.stack));
}
/* 每一項行動按 60 次（固定種子），gone 裡的對手先解散：回收結算句（去色碼） */
async function pressed(one, gone) {
  const state = await makeState({ cap: 40, money: 1e9, alignSeen: true, riskSeen: true, reg: 60, trust: 60 });
  for (const rival of state.rivals) if (gone.includes(rival.key)) rival.alive = false;
  state.log = [];
  T.capBegin();
  seedRng(31);
  try { for (let k = 0; k < 60; k++) await runOnce(one, state); } finally { unseedRng(); T.capEnd(null); }
  return state.log.map((line) => strip(String(line)));
}
/* 兩家都在時該寫過名字的五項 */
const NAMING = ['align', 'hire', 'lobby', 'treaty', 'espionage'];

test('每一項行動：結算句不寫解散的對手的名字，照樣寫留下的那一家的名字', async () => {
  const bad = [];
  const named = new Set();
  for (const one of ACTIONS) {
    const both = await pressed(one, []);
    if (both.some((line) => line.includes(NAMES.helion) || line.includes(NAMES.aurelian))) named.add(one.id);
    for (const gone of GONE) {
      const log = await pressed(one, gone);
      for (const key of gone) {
        const leak = log.filter((line) => line.includes(NAMES[key]));
        if (leak.length) bad.push('「' + one.label + '」' + nameOf(gone) + ' 解散的局：結算句寫到 ' + NAMES[key] + ' ' + leak.length + ' 次，第一句：' + leak[0].trim());
      }
      /* 只有一家解散：兩家都在時只寫留下那一家名字的句子，這一局照樣出現 */
      if (gone.length !== 1) continue;
      const kept = Object.keys(NAMES).find((key) => key !== gone[0]);
      const alone = both.some((line) => line.includes(NAMES[kept]) && !line.includes(NAMES[gone[0]]));
      if (alone && !log.some((line) => line.includes(NAMES[kept]))) {
        bad.push('「' + one.label + '」只有 ' + NAMES[gone[0]] + ' 解散的局：兩家都在時有一句只寫 ' + NAMES[kept] + ' 的名字，這一局一句都沒有（不該拿掉的也拿掉了）');
      }
    }
  }
  for (const id of NAMING) {
    if (!named.has(id)) bad.push('「' + act(id).label + '」兩家都在的局按 60 次，結算句一次都沒寫到對手的名字：探針量不到東西');
  }
  assert.deepEqual(bad, [], '結算句寫了解散的對手的名字，或留下的那一家該寫的沒有寫（哪一項、哪一局、印了什麼）：\n  ' + bad.join('\n  '));
});

test('對齊研究：有對手解散的局，那一池照樣一次印一句、亂數次數不變', async () => {
  const both = await acted('align', [], 240);
  for (const gone of GONE) {
    const run = await acted('align', gone, 240);
    assert.equal(run.log.length, both.log.length,
      `${nameOf(gone)} 解散的局按 240 次，結算紀錄該跟兩家都在的局一樣 ${both.log.length} 行，實際 ${run.log.length} 行`);
    assert.equal(run.next, both.next, nameOf(gone) + ' 解散的局按 240 次之後，下一個亂數跟兩家都在的局不同：抽的次數變了');
  }
});

test('遊說：Heliacal 解散的局，亂數抽的次數不變', async () => {
  const lobby = await acted('lobby', [], 3);
  for (const gone of [['helion'], ['helion', 'aurelian']]) {
    const run = await acted('lobby', gone, 3);
    assert.equal(run.next, lobby.next, nameOf(gone) + ' 解散的局按 3 次遊說之後，下一個亂數跟兩家都在的局不同：抽的次數變了');
  }
});
