/*
 * 公司地位階梯的節奏。
 *
 * balance.test.mjs 檢查的是「一整場的湧現結果」，但它看不到地位：
 * 七個階段的抵達季可以整條往前塌，結局分布仍然落在區間裡 ——
 * 而玩家感覺得到的正是那條節奏。一家還沒有產品的公司在第 8 季就被叫做
 * 「矽谷最熱的公司」，後面所有掛 state.stage >= N 的內容跟著一起提早，
 * 那一頁的字就全部講不通了。
 *
 * 抵達季從時間線讀（tl(state, 'stage', …) 記的是 y / q，turn 與它同步遞增）。那一項寫的是那一場開局
 * 那一組的名字（core/tables.mjs 的 stageName），還沒答過開源提案時某幾階是另一個名字（STAGE_NAMES_UNOPENED），
 * 所以每一場照自己的 origin、兩個名字都比對，對回階。
 * 區間寫的是設計意圖：中後期停在原來的位置，早期刻意往後推。
 */
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, playBatch } from '../helpers.mjs';

enableAuto();                       // 必須早於任何 src 的 import

const { STAGES, stageName } = await import('../../src/core/tables.mjs');
const N = 120;
let b;
let arrivals;                       // arrivals[階] = 各場的抵達季

/* 那一場的開局那一組名字（答過與還沒答過開源提案的兩個名字都比對）→ 階；對不回任何一階是 undefined */
function nameToStage(origin, name) {
  const i = STAGES.findIndex((x, k) => stageName(origin, k) === name || stageName(origin, k, false) === name);
  return i >= 0 ? i : undefined;
}

before(async () => {
  b = await playBatch(N, 1);
  arrivals = {};
  for (const g of b.games) {
    for (const e of g.s.timeline) {
      if (e.kind !== 'stage') continue;
      const m = /「(.+)」/.exec(e.text);
      const i = m ? nameToStage(g.s.origin, m[1]) : undefined;
      assert.ok(i !== undefined, `時間線上的地位項「${e.text}」對不回任何一階，探針壞了`);
      (arrivals[i] ||= []).push((e.y - 2026) * 4 + (e.q - 1));
    }
  }
}, { timeout: 120000 });

const median = (a) => { const x = [...a].sort((p, q) => p - q); return x[Math.floor(x.length / 2)]; };
const reached = (i, turn) =>
  b.games.filter((g) => g.s.timeline.some((e) => e.kind === 'stage'
    && nameToStage(g.s.origin, (/「(.+)」/.exec(e.text) || [])[1]) >= i
    && (e.y - 2026) * 4 + (e.q - 1) <= turn)).length / b.n * 100;

/* 階 → [中位抵達季的下限, 上限]。四階之後是原來的節奏，前面刻意變慢。 */
const BANDS = [
  null,
  [8, 14],     // 科技媒體開始寫你們
  [10, 17],    // 矽谷最熱的公司
  [12, 19],    // 矽谷的中心
  [14, 21],    // 國家級戰略資產
  [19, 27],    // 世界經濟的樞紐
  [26, 36],    // 人類文明的中心
];

describe('地位階梯的抵達季', () => {
  for (let i = 1; i < STAGES.length; i++) {
    const [lo, hi] = BANDS[i];
    test(`第 ${i} 階「${STAGES[i].n}」的中位抵達季落在 ${lo} ~ ${hi}`, () => {
      const a = arrivals[i] || [];
      assert.ok(a.length, `沒有任何一場走到第 ${i} 階`);
      const m = median(a);
      assert.ok(m >= lo && m <= hi, `中位抵達季是 ${m}，設計區間是 ${lo} ~ ${hi}`);
    });
  }

  test('抵達季一階比一階晚 —— 階梯不能擠成一團', () => {
    let prev = -1;
    for (let i = 1; i < STAGES.length; i++) {
      const m = median(arrivals[i] || []);
      assert.ok(m > prev, `第 ${i} 階的中位抵達季 ${m} 沒有比前一階的 ${prev} 晚`);
      prev = m;
    }
  });
});

describe('早期不能因為手上有錢就跳上去', () => {
  test('開場八季就被叫做「矽谷最熱的公司」的場次不到一成', () => {
    /*
     * 地位不看現金：一家什麼都還沒做出來、只是募到錢的公司，不該在第二年就升兩階。
     * 現實中前幾年的前沿實驗室都是純燒錢的，沒有人因為他們帳上有錢就覺得他們重要。
     */
    const pct = reached(2, 8);
    assert.ok(pct <= 8, `${pct.toFixed(1)}% 的場次在第 8 季前就到了第 2 階`);
  });

  test('第 12 季前走到「國家級戰略資產」的場次不到一成', () => {
    const pct = reached(4, 12);
    assert.ok(pct <= 10, `${pct.toFixed(1)}% 的場次在第 12 季前就到了第 4 階`);
  });
});

describe('階梯要走得完，而且每一階都要真的走過', () => {
  test('八成以上的場次走到最後一階', () => {
    const pct = (arrivals[STAGES.length - 1] || []).length / b.n * 100;
    assert.ok(pct >= 80, `只有 ${pct.toFixed(1)}% 的場次走到「${STAGES.at(-1).n}」`);
  });

  test('沒有任何一階是常態被跳過去的 —— 每一階至少六成的場次辦過那一場', () => {
    /*
     * checkStage 一次只取最高的那一階，中間被跨過去的階不會有畫面。
     * 某一階如果長期落在六成以下，那一頁的內容等於寫了沒人讀，
     * 而且不會有任何錯誤訊息 —— 跟回聲鏈漏補 after 是同一種壞法。
     */
    const bad = [];
    for (let i = 1; i < STAGES.length; i++) {
      const pct = (arrivals[i] || []).length / b.n * 100;
      if (pct < 60) bad.push(`第 ${i} 階「${STAGES[i].n}」只有 ${pct.toFixed(0)}% 的場次走過`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});
