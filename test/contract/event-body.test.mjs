/*
 * 「這一頁的 body 可不可以寫成 (state) => [...]？」
 *
 * 可以，而且不必看它是從哪一個渲染點進來的：渲染那一層自己解開它
 * （screens.mjs 的 bodyOf），每一個渲染點行為一致。
 *
 * 呼叫端各自解就不是這樣 —— 直傳的那幾個點會丟
 * TypeError: e.body is not iterable，而且是**只有那一則事件剛好被抽中才炸**的
 * 機率性崩潰：測試跑不到、--audit 掃不到、寫的人當下也不會知道。
 *
 * 這一檔檢查的是「只有一套做法」：
 *   1. 傳函式給渲染層也畫得出來（eventLines 與一個真的渲染點各驗一次）
 *   2. 沒有任何呼叫端自己解 —— 掃原始碼，bodyOf 是全專案唯一的那一處
 *   3. 走資料表的渲染點，body 都是原封不動傳下去的欄位
 *
 * 注意：這一檔不能呼叫 enableAuto()。term.mjs 的 out() 在 AUTO 下是空操作。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, makeState, srcFiles } from '../helpers.mjs';

const FILES = srcFiles();
const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');

const { C, strip } = await import('../../src/core/util.mjs');
const T = await import('../../src/core/term.mjs');
const { eventLines } = await import('../../src/screens.mjs');
T.setNoPause(true);

const render = async (fn) => {
  T.capBegin();
  await fn();
  return T.capEnd(null).map(strip).join('\n');
};

/*
 * 每一個把 body 交給渲染層的呼叫點，以及它傳下去的那個運算式。
 * 呼叫點與 body 不一定在同一行（incidents.mjs 先組 story 再傳），所以看一個窗口。
 */
function renderPoints() {
  const pts = [];
  for (const f of FILES) {
    if (f === 'screens.mjs') continue;          // 渲染層自己
    const lines = read(f).split('\n');
    lines.forEach((l, i) => {
      if (!/\beventScreen\(/.test(l)) return;
      const win = lines.slice(Math.max(0, i - 14), i + 16).join('\n');
      const m = /(?:^|[\s{,])body[:,]\s*([^,\n}]*)/m.exec(win);
      pts.push({ at: f + ':' + (i + 1), body: m ? m[1].trim() : '（窗口裡找不到 body）' });
    });
  }
  return pts;
}

describe('body 寫成函式，渲染層也畫得出來', () => {
  test('eventLines：陣列與函式走同一條路', () => {
    const base = { kicker: '測試', title: '標題', color: C.reset };
    const state = { turn: 7 };
    const fromArray = eventLines({ ...base, body: ['第 7 季'] }, state).map(strip).join('\n');
    const fromFn = eventLines({ ...base, body: (st) => ['第 ' + st.turn + ' 季'] }, state)
      .map(strip).join('\n');
    assert.equal(fromFn, fromArray, '函式形式的 body 渲染出來要跟陣列一模一樣');
  });

  test('eventLines：沒有 body 也不炸', () => {
    assert.ok(eventLines({ kicker: 'k', title: 't', color: C.reset }, {}).length > 0);
  });

  test('一個真的渲染點：里程碑的 body 寫成函式也印得出來', async () => {
    await import('../../src/registry.mjs');
    const { MILESTONES, checkMilestones } = await import('../../src/milestones.mjs');
    const m = MILESTONES[0];
    const keep = { good: m.good.body, bad: m.bad.body };
    m.good.body = (st) => ['能力 ' + Math.round(st.cap) + ' 的那一頁'];
    m.bad.body = m.good.body;
    try {
      const state = await makeState({ cap: m.at + 1, money: 1e6 });
      for (const x of MILESTONES) state.milestones[x.key] = true;
      delete state.milestones[m.key];
      const text = await render(() => checkMilestones(state));
      assert.ok(text.includes('能力 ' + (m.at + 1) + ' 的那一頁'),
        '函式形式的 body 沒有被渲染出來：\n' + text.slice(0, 400));
    } finally {
      m.good.body = keep.good;
      m.bad.body = keep.bad;
    }
  });

  test('小事件的 b 也走同一支 —— 兩種欄位名，一個解法', async () => {
    const { bodyOf } = await import('../../src/screens.mjs');
    assert.deepEqual(bodyOf(['一'], {}, {}), ['一']);
    assert.deepEqual(bodyOf((state, d) => [state.turn + '/' + d.k], { turn: 3 }, { k: 'x' }), ['3/x']);
    assert.deepEqual(bodyOf(undefined, {}, {}), []);
  });
});

describe('只有一套做法', () => {
  test('bodyOf 是全專案唯一解開函式 body 的地方', () => {
    const RE = /typeof\s+(?:body|[A-Za-z_$][\w$]*\.(?:body|b))\s*===\s*'function'/;
    const offenders = [];
    for (const f of FILES) {
      read(f).split('\n').forEach((l, i) => {
        if (RE.test(l) && f !== 'screens.mjs') offenders.push(`${f}:${i + 1}  ${l.trim()}`);
      });
    }
    assert.deepEqual(offenders, [],
      '這些地方自己解了 body —— 兩套做法就是那條不成文規則又長回來了：\n  ' +
      offenders.join('\n  '));
  });

  test('沒有任何呼叫端先把函式呼叫掉再傳下去', () => {
    const pts = renderPoints();
    assert.ok(pts.length >= 30, `只掃到 ${pts.length} 個 eventScreen 呼叫點，掃描壞了`);
    const guarded = pts.filter((p) => /typeof/.test(p.body));
    assert.deepEqual(guarded.map((p) => p.at + ' → ' + p.body), []);
  });

  test('走資料表的渲染點，body 是原封不動的欄位', () => {
    const pass = renderPoints().filter((p) => /^[A-Za-z_$][\w$]*\.[\w$]+$/.test(p.body));
    assert.ok(pass.length >= 11,
      `只有 ${pass.length} 個渲染點直傳資料表的欄位：\n  ` +
      pass.map((p) => p.at + ' → ' + p.body).join('\n  '));
  });
});
