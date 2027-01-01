/*
 * 解鎖通知。
 *
 * 掛了 unlock 的行動，條件不成立的時候整項不出現在選單上 —— 玩家看不到它，
 * 也讀不到它的 lockReason。那表示「它出現的那一刻」是玩家唯一會注意到的時機，
 * 而如果那一刻畫面上沒有印一句話，選單就只是自己長出了一項，
 * 像個 bug 而不像一件事情發生了。
 *
 * 但通知不准多花一個畫面。兩位試玩者的同一句抱怨是「一個決定要按四到八次
 * Enter」，所以這一條寫進 state.news，掛在季度結算那一頁上 ——
 * 那一頁每一季本來就會出現（行動自己一定 say 過東西）。
 * 只要 unlockTick 一行都不寫進 state.log，它就不可能讓任何一季多出一頁。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { enableAuto, makeState, SRC_DIR } from '../helpers.mjs';

enableAuto();                       // loop.mjs 會拉進整棵樹，必須早於任何 src 的 import

await import('../../src/registry.mjs');
const { ACTIONS, visibleActions } = await import('../../src/actions.mjs');
const { unlockTick } = await import('../../src/loop.mjs');
const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../../src/state.mjs');
const { strip } = await import('../../src/core/util.mjs');

const LOCKED = ACTIONS.filter((a) => a.unlock);

/** 一個什麼門檻都跨過去了的狀態 —— 全部的行動都該在選單上。 */
async function wideOpen() {
  const state = await makeState({ cap: 92, worldLevel: 9, reg: 80, accord: 40, trust: 78, openReports: 4 });
  state.dawn.revealed = true;
  return state;
}

describe('每一個會整項消失的行動，都寫了 lockReason 與 unlockNews', () => {
  test('有 unlock 就要有 lockReason —— 那個門檻唯一的文字說明', () => {
    const bad = LOCKED.filter((a) => typeof a.lockReason !== 'string' || !a.lockReason.trim());
    assert.deepEqual(bad.map((a) => a.id), [],
      '這些行動會整項消失，卻沒有寫為什麼：' + bad.map((a) => a.label).join('、'));
  });

  test('有 unlock 就要有 unlockNews —— 出現的那一刻畫面上要印一句', () => {
    const bad = LOCKED.filter((a) => typeof a.unlockNews !== 'string' || !a.unlockNews.trim());
    assert.deepEqual(bad.map((a) => a.id), [],
      '這些行動會自己長出來，畫面上卻一句都不會印：' + bad.map((a) => a.label).join('、'));
  });

  test('至少有兩個行動是會被鎖起來的 —— 不然上面兩條是空的', () => {
    assert.ok(LOCKED.length >= 2, `只有 ${LOCKED.length} 個行動掛了 unlock`);
  });
});

describe('unlockTick 的行為', () => {
  test('開局不通知任何東西 —— 第一季的選單就是它本來的樣子', () => {
    const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    unlockTick(state);
    assert.deepEqual(state.news, [], '開局就冒出解鎖通知：' + state.news.map(strip).join(' / '));
  });

  test('每一項解鎖通知一次，而且只有一次', async () => {
    const state = await wideOpen();
    const shut = LOCKED.filter((a) => !a.unlock(state));
    assert.deepEqual(shut.map((a) => a.id), [], '這個狀態應該什麼都解得開，卻還鎖著幾項');

    state.news = [];
    unlockTick(state);
    assert.equal(state.news.length, LOCKED.length,
      '第一次應該一項一條：' + state.news.map(strip).join(' / '));
    for (const a of LOCKED) {
      assert.ok(state.news.some((n) => strip(n).includes(a.label)),
        `「${a.label}」解鎖了，通知裡卻沒有它`);
    }

    state.news = [];
    unlockTick(state);
    assert.deepEqual(state.news, [], '同一項解鎖被通知了第二次：' + state.news.map(strip).join(' / '));
  });

  test('通知一行都不寫進 state.log —— 那一頁會在沒事的季度憑空多出來', async () => {
    const state = await wideOpen();
    state.log = []; state.news = [];
    unlockTick(state);
    assert.ok(state.news.length > 0, '這個狀態應該通知得出東西，不然下一條是空的');
    assert.deepEqual(state.log, [],
      'unlockTick 寫進了 state.log —— 那會讓「這一季的後續」在只有解鎖的季度多出一頁');
  });

  test('通知寫著那一項現在按得到了', async () => {
    const state = await wideOpen();
    state.news = [];
    unlockTick(state);
    const onMenu = visibleActions(state).map((a) => a.id);
    for (const a of LOCKED) {
      assert.ok(onMenu.includes(a.id), `通知了「${a.label}」，它卻不在選單上`);
    }
  });
});

describe('通知的位置', () => {
  const loop = fs.readFileSync(path.join(SRC_DIR, 'loop.mjs'), 'utf8');

  test('每一季都跑一次，而且只跑一次', () => {
    /* 定義那一行是 `unlockTick(state) {`，呼叫才有分號 —— 只數呼叫 */
    const n = (loop.match(/unlockTick\(state\);/g) || []).length;
    assert.equal(n, 1, `gameLoop 裡呼叫了 ${n} 次 unlockTick`);
  });

  test('跑在季度結算頁之前 —— 不然這一季的通知要等到下一季才讀得到', () => {
    const call = loop.indexOf('unlockTick(state);');
    const report = loop.indexOf('reportScreen(state)');
    assert.ok(call >= 0 && report >= 0, '找不到 unlockTick 或 reportScreen 的呼叫');
    assert.ok(call < report,
      'unlockTick 排在結算頁後面，那一頁已經把 state.news 清掉並印完了');
  });
});
