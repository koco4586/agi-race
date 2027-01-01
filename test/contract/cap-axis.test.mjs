/*
 * 能力軸的單一對照表。
 *
 * cap 這根軸被七個系統各切了一次，切法全不一樣，而且**沒有任何一個檔案
 * import 另一個的切點**：等級每 10 點一級、說明梯子從登場那一級起一級一層、
 * 節奏曲線 13 個轉折、里程碑 20 個、起飛 70、成本曲線轉折 50、側寫地板 26。
 * 要回答「L7 到底代表什麼」得同時打開八個檔案，而在那八個檔案裡它各自都說得通。
 *
 * 那八份資料各自都待在正確的地方（里程碑就該放在 milestones.mjs），
 * 所以缺的不是結構，是視圖 —— cap-axis.mjs 不搬任何資料，只把切點讀回來
 * 排在同一根軸上。
 *
 * 這一檔檢查三件事：
 *   1. 七套切法一套都不能從表上掉下去（掉下去的話表會安靜地少一欄）
 *   2. 切點是**讀回來的**，不是另寫一份 —— 改了來源，表要跟著動
 *   3. 每一級的內容密度（棘輪）：目前有幾級是空的，不准再變多
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

await import('../../src/registry.mjs');          // ACTIONS 要併完，出口管制那一項的說明梯子才讀得到
const { CAP_SYSTEMS, capAxisLines, capIssues, capLevels, capMarks } = await import('../../src/cap-axis.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { LEVELS } = await import('../../src/core/levels.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');
const { TEMPO_PTS } = await import('../../src/derive.mjs');
const U = await import('../../src/core/util.mjs');

const marks = capMarks();
const rungs = marks.filter((m) => m.key === 'says').map((m) => m.at);

describe('七套切法都在表上', () => {
  test('每一個系統至少有一個切點', () => {
    const missing = CAP_SYSTEMS.filter((s) => !marks.some((m) => m.key === s.key));
    assert.deepEqual(missing.map((s) => s.name), [],
      '有系統從對照表上掉下去了 —— 表會少一整欄，而且不會有任何徵兆');
  });

  test('切點都落在 0 ~ 100 上，而且照 cap 排好', () => {
    for (const m of marks) {
      assert.ok(m.at >= 0 && m.at <= 100, `${m.name} 的切點在 cap ${m.at}`);
    }
    for (let i = 1; i < marks.length; i++) {
      assert.ok(marks[i].at >= marks[i - 1].at, '切點沒有排序');
    }
  });

  test('每一筆都說得出它住在哪一個檔案 —— 那一欄就是追蹤成本的答案', () => {
    for (const m of marks) {
      assert.ok(m.from && m.from.endsWith('.mjs'), `${m.name} @ ${m.at} 沒有來源檔`);
    }
  });
});

describe('切點是讀回來的，不是抄一份', () => {
  test('說明梯子的層數直接來自 ACTIONS 自己記著的 tiers', () => {
    const fromActions = new Set();
    for (const a of ACTIONS) {
      if (typeof a.tag === 'function' && a.tag.axis === 'cap' && a.tag.tiers) {
        for (const t of a.tag.tiers) fromActions.add(t);
      }
    }
    assert.ok(fromActions.size > 0, '一個行動的 cap 梯子都讀不到，探針壞了');
    assert.deepEqual(rungs, [...fromActions].sort((x, y) => x - y));
  });

  test('節奏曲線的轉折就是 TEMPO_PTS 本身', () => {
    assert.deepEqual(marks.filter((m) => m.key === 'tempo').map((m) => m.at),
      TEMPO_PTS.map(([at]) => at));
  });

  test('里程碑一個不少，而且全部指回 milestones.mjs', () => {
    const ms = marks.filter((m) => m.key === 'ms');
    assert.equal(ms.length, MILESTONES.length);
    assert.deepEqual([...new Set(ms.map((m) => m.from))], ['milestones.mjs'],
      '里程碑只住在一個檔案，這裡指到別的地方就是清單又被拆開了');
  });

  test('等級每 10 點一級，11 級都在', () => {
    assert.deepEqual(marks.filter((m) => m.key === 'level').map((m) => m.at),
      LEVELS.map((_, i) => i * 10));
  });
});

describe('每一級的內容密度（棘輪）', () => {
  const levels = capLevels();

  test('L1 ~ L8 每一級都至少有一個里程碑', () => {
    const empty = levels.filter((L) => L.lv >= 1 && L.lv <= 8 &&
      !L.marks.some((m) => m.key === 'ms'));
    assert.deepEqual(empty.map((L) => 'L' + L.lv), [],
      '這幾級跨過去的時候一頁內容都沒有');
  });

  test('沒有里程碑的等級不准變多（目前 L0 / L9 / L10 三級）', () => {
    /*
     * 這三級是現狀，不是設計：L9 平均停留 7.0 季，是全遊戲最長的一級，
     * 而它上面沒有任何一個里程碑。
     * 這條是棘輪 —— 補上去會讓它變綠，不會變紅。
     */
    const empty = levels.filter((L) => !L.marks.some((m) => m.key === 'ms'));
    assert.ok(empty.length <= 3,
      `沒有里程碑的等級變成 ${empty.length} 級：${empty.map((L) => 'L' + L.lv).join(' ')}`);
  });

  test('每一級都說得出它是什麼 —— 名字與一句話的描述', () => {
    for (const L of levels) {
      assert.ok(L.name && L.desc, `L${L.lv} 缺名字或描述`);
      assert.equal(L.marks.every((m) => m.at >= L.lo && m.at <= L.hi), true,
        `L${L.lv} 收到了不屬於它的切點`);
    }
  });
});

describe('印出來的那張表', () => {
  test('每一行都在版面寬度以內', () => {
    U.syncW();
    const bad = capAxisLines().filter((l) => U.displayWidth(U.strip(l)) > U.screenW);
    assert.deepEqual(bad.map((l) => U.strip(l)), [], '對照表有超寬的行');
  });

  test('表上找得到每一個等級，而且找得到對帳那一段', () => {
    /* 折行會把長句切開，所以比對的是「去掉所有空白之後的那一串」。 */
    const flat = capAxisLines().map((l) => U.strip(l)).join('').replace(/\s/g, '');
    for (const L of LEVELS) {
      assert.ok(flat.includes(L.n.replace(/\s/g, '')), `表上找不到 ${L.n}`);
    }
    assert.ok(capIssues().length > 0, '對帳一條都沒有跑');
    for (const i of capIssues()) {
      assert.ok(flat.includes(i.text.replace(/\s/g, '')), '對帳的發現沒有印在表上：' + i.text);
    }
  });

  test('四種對帳都說得出「為什麼這值得看」', async () => {
    const { CAP_ISSUE_KINDS } = await import('../../src/cap-axis.mjs');
    const kinds = new Set(capIssues().map((i) => i.kind));
    for (const k of kinds) {
      assert.ok(CAP_ISSUE_KINDS.some(([key]) => key === k), `${k} 沒有解釋`);
    }
  });
});
