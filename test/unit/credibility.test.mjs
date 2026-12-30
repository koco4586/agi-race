/*
 * 公信力公式的性質。
 *
 * 事故扣分不能是單向的（一發生就扣 4 分、扣定了）：遊戲另一邊用事件獎勵玩家
 * 「公開完整事故報告」，同一批事故被兩個系統各算一次、方向還相反，而畫面上
 * 沒有一個字告訴玩家它們共用同一個計數器。所以公開過的事故折抵大半。
 *
 * 這裡掃的是那個折抵的**性質**，不是某一組輸入的答案 —— 逐筆硬編的話，
 * 改一次係數就得重抄一次期望值，那種測試守不住東西。
 */
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

let credibility;
let BASE;

/* 掃描用的網格。刻意留在 0~100 的中段，這樣 clamp 不會把差異吃掉。 */
const TRUST = [20, 45, 62, 85];
const ALIGN = [20, 50, 80];
const INC = [0, 1, 3, 7, 12];
const COVER = [0, 1, 3];

const st = (over) => ({ ...BASE, incidents: 0, coverups: 0, openReports: 0, ...over });

before(async () => {
  ({ credibility } = await import('../../src/derive.mjs'));
  BASE = await makeState({ cap: 40, trust: 70, align: 60 });
});

describe('公信力的值域', () => {
  test('任何狀態都落在 0 ~ 100，而且不會是 NaN', () => {
    for (const trust of TRUST) for (const align of ALIGN) {
      for (const incidents of INC) for (const coverups of COVER) {
        for (let open = 0; open <= incidents + 2; open++) {
          const v = credibility(st({ trust, align, incidents, coverups, openReports: open }));
          assert.ok(Number.isFinite(v), `trust=${trust} align=${align} inc=${incidents} 得到 ${v}`);
          assert.ok(v >= 0 && v <= 100, `公信力跑出範圍：${v}`);
        }
      }
    }
  });

  test('openReports 還沒被初始化（舊存檔、手刻狀態）也算得出來', () => {
    const state = st({ incidents: 4 });
    delete state.openReports;
    assert.ok(Number.isFinite(credibility(state)));
  });
});

describe('事故與公開報告的方向', () => {
  test('多出一次沒公開的事故，公信力只會往下', () => {
    for (const trust of TRUST) for (const align of ALIGN) for (const coverups of COVER) {
      for (const incidents of INC) {
        for (let open = 0; open <= incidents; open++) {
          const a = credibility(st({ trust, align, coverups, incidents, openReports: open }));
          const b = credibility(st({ trust, align, coverups, incidents: incidents + 1, openReports: open }));
          assert.ok(b <= a, `事故從 ${incidents} 變 ${incidents + 1}（公開 ${open}）公信力反而從 ${a} 升到 ${b}`);
        }
      }
    }
  });

  test('公開一份報告永遠不會讓公信力變差', () => {
    for (const trust of TRUST) for (const align of ALIGN) for (const coverups of COVER) {
      for (const incidents of INC) {
        for (let open = 0; open < incidents + 2; open++) {
          const a = credibility(st({ trust, align, coverups, incidents, openReports: open }));
          const b = credibility(st({ trust, align, coverups, incidents, openReports: open + 1 }));
          assert.ok(b >= a, `公開報告從 ${open} 變 ${open + 1} 讓公信力從 ${a} 掉到 ${b}`);
        }
      }
    }
  });

  test('還有沒公開的事故時，公開一份就真的換到分數', () => {
    /* 這是整條線的重點：誠實要看得見。夾在 0 或 100 的狀態不算 —— 那是 clamp 的結果。 */
    for (const trust of TRUST) for (const align of ALIGN) {
      for (const incidents of [1, 3, 7, 12]) {
        for (let open = 0; open < incidents; open++) {
          const a = credibility(st({ trust, align, incidents, openReports: open }));
          const b = credibility(st({ trust, align, incidents, openReports: open + 1 }));
          if (a <= 0 || b >= 100) continue;
          assert.ok(b > a, `${incidents} 次事故公開第 ${open + 1} 份，公信力沒有動（${a} → ${b}）`);
        }
      }
    }
  });

  test('公開報告刷不了分 —— 超過事故次數的那幾份不再加分', () => {
    for (const incidents of INC) {
      const full = credibility(st({ incidents, openReports: incidents }));
      for (const extra of [1, 3, 9]) {
        assert.equal(credibility(st({ incidents, openReports: incidents + extra })), full,
          `事故 ${incidents} 次、公開 ${incidents + extra} 份，分數跟公開 ${incidents} 份不一樣`);
      }
    }
  });
});

describe('三種紀錄的輕重', () => {
  /* 量邊際扣分，不寫死係數：改係數的人不必回來改測試，改**順序**的人才要。 */
  const mark = (over) => credibility(st({ incidents: 2, openReports: 1 })) -
                         credibility(st(Object.assign({ incidents: 2, openReports: 1 }, over)));

  test('掩蓋比沒公開的事故重，沒公開的事故又比公開過的重', () => {
    const cover = mark({ coverups: 1 });
    const hidden = mark({ incidents: 3 });                     // 多一次事故，沒公開
    const opened = mark({ incidents: 3, openReports: 2 });     // 多一次事故，公開了
    assert.ok(cover > hidden, `掩蓋扣 ${cover}，沒公開的事故扣 ${hidden}`);
    assert.ok(hidden > opened, `沒公開的事故扣 ${hidden}，公開過的扣 ${opened}`);
    assert.ok(opened > 0, `公開過的事故扣 ${opened} —— 事故還是事故，折抵不該折到零`);
  });

  test('信任與對齊撐著它：兩者都高、事故都公開過，門就打得開', () => {
    /* 38 是「推動全球共管協議」的門檻（accord.mjs），低於它那個行動整個消失。 */
    const honest = credibility(st({ trust: 62, align: 55, incidents: 7, openReports: 7 }));
    const silent = credibility(st({ trust: 62, align: 55, incidents: 7, openReports: 0 }));
    assert.ok(honest >= 38, `每一次都公開，公信力還是只有 ${honest}`);
    assert.ok(silent < honest, `一份都沒公開反而不比全部公開差（${silent} vs ${honest}）`);
  });
});
