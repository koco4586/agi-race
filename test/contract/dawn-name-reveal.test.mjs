import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 曙光計畫的名字，等第一份簡報演過才出現在業界動態裡。
 *
 * 為什麼：那個計畫叫什麼、是誰在做，是第一份簡報才寫的。簡報之前業界動態就寫名字，玩家讀到的是一個沒人介紹過的名字。
 * 不印的只有字：那幾季照樣擲、照樣抽，效果與亂數跟演過簡報的那一局一樣。
 *
 * 規矩「曙光計畫的名字等第一份簡報演過才出現」：這一支是家，整支都檢查它。
 *
 *   名字    簡報還沒演的季，業界動態沒有一句帶名字（去掉「計畫」的那一段也算）；演過的一局照推、句句帶名字
 *   照擲    不印的那幾季：效果照算（atrocities 一樣多）、亂數抽的次數一樣、抽到的那一句照樣記成唸過
 *
 * 讀的是 tickDawn 推進 state.news 的字，不畫畫面。兩條共用同一份兩局（第一次跑完記住，唯讀）。
 */

const { rand, seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { tickDawn } = await import('../../src/storylines/dawn.mjs');

const NL = String.fromCharCode(10);

/* 曙光揭露了、reportLevel 照給的，連跑 60 季（固定種子）：回收推出來的業界動態、下一個 rand() 與 lineSeen 的鍵 */
async function dawnRun(reportLevel) {
  const state = await makeState({ cap: 70 });
  state.dawn.revealed = true;
  state.dawn.reportLevel = reportLevel;
  const news = [];
  let next;
  seedRng(47);
  try {
    for (let k = 0; k < 60; k++) {
      state.news = [];
      state.turn += 1;
      tickDawn(state);
      news.push(...state.news.map((line) => strip(line)));
    }
    next = rand();
  } finally { unseedRng(); }
  return { state, news, next, seen: Object.keys(state.lineSeen || {}).sort().join(NL) };
}
let memo;
/* 簡報沒演（hidden）與演過（shown）的兩局，同一串亂數 */
const twoRuns = () => (memo ||= Promise.all([dawnRun(0), dawnRun(1)]).then(([hidden, shown]) => ({ hidden, shown })));

test('第一份簡報演過之前，業界動態不帶曙光計畫的名字；演過之後帶', async () => {
  const { hidden, shown } = await twoRuns();
  const name = hidden.state.dawn.name;
  const bare = shown.news.filter((line) => !line.includes(name));
  assert.ok(shown.news.length >= 4 && bare.length === 0,
    `簡報演過的一局：60 季該推 4 則以上、每一則帶「${name}」，實際 ${shown.news.length} 則、${bare.length} 則沒帶：` + bare.join(' / '));
  /* 名字去掉「計畫」的那一段也算名字（儀表板擠成一行的那一處就只印那兩個字） */
  const short = name.replace(/計畫$/, '');
  const leak = hidden.news.filter((line) => line.includes(name) || line.includes(short));
  assert.deepEqual(leak, [], `簡報還沒演的一局：業界動態不該帶「${name}」或「${short}」，實際 ${leak.length} 則帶了：` + leak.join(' / '));
});

test('簡報還沒演的那幾季照樣擲：效果、亂數、唸過的記號跟演過的一局相同', async () => {
  const { hidden, shown } = await twoRuns();
  assert.ok(hidden.state.dawn.atrocities > 0, '簡報還沒演的一局 60 季裡一擲都沒中（atrocities 是 0），探針量不到東西');
  assert.equal(hidden.state.dawn.atrocities, shown.state.dawn.atrocities,
    `那一擲的效果該照算：演過簡報的一局 atrocities ${shown.state.dawn.atrocities}，沒演的 ${hidden.state.dawn.atrocities}`);
  assert.equal(hidden.next, shown.next, '不印名字的那幾季少抽或多抽了亂數：60 季之後的下一個亂數兩局不同');
  assert.equal(hidden.seen, shown.seen, '不印名字的那幾季，抽到的那一句該照樣記成唸過（lineSeen），兩局記下的鍵不同');
});
