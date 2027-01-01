import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 回聲照玩家真的做過的事。
 *
 *   E1  磐石來信三支：公開過事故報告的讀報告那一支；0 份而全面揭露過的（hardAppeals 比 testified 多）讀公開呼籲那一支；
 *       只作證過的讀第三支（兩行、不提事故報告也不提公開呼籲）。三支互不相同；46 欄與 98 欄內文每一行都在版面內
 *       （--audit 只量前兩支）
 *   E2  對齊研究「回頭補」那一層不寫次數（mend 是事件選項累積的側寫、不是按這一項的次數）：
 *       mend 7 與 9 讀到同一句、句子裡沒有數字，抽中的季相同；
 *       情報 cover 那一層：還沒按過情報讀第一句、按過一次起讀原句，抽中的季相同；
 *       says() 收函式的那一層：fn.marks 掛的是兩行字（門檻那一次），對照表照樣讀得到對齊研究的每一層
 *
 * 第三支的兩行與情報那一層還沒按過的第一句逐字等於快照，由 picked-words.test.mjs 的 PW1 檢查；
 * 回頭補那一層的字不逐字檢查是設計定的；第一支第一行、第二支兩行與情報那一層其餘的句子寫死在這一檔、逐字比。
 */

const U = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { capMarks } = await import('../../src/cap-axis.mjs');
const { patronStory } = await import('../../src/storylines/patron.mjs');

const LETTER = '她的助理寄來的信只有兩段。';
const SEASONS = 48;                       // 一場大約這麼多季（現在的平均季數在 MAINTENANCE『數值規則』的平衡基準那一塊）

/* 磐石那一頁的信：兩行，去掉縮排 */
const letterOf = (state) => {
  const rows = patronStory(state).map((row) => U.strip(row).trim());
  const at = rows.findIndex((row) => row.startsWith(LETTER));
  assert.ok(at >= 0, '磐石那一頁沒有信：' + rows.join('\n'));
  return rows.slice(at, at + 2);
};

/* 一條梯子走過一整場（cap 90）：每一季讀到的兩行接成一個字串 */
const walk = (fn, over) => Array.from({ length: SEASONS }, (_, i) => fn({ cap: 90, turn: i + 1, ...over }).join('|'));
/* 跟最高那一層不同的季（抽中側寫的季）的序號 */
const hitsOf = (seasons, rung) => seasons.map((one, i) => (one === rung ? -1 : i)).filter((i) => i >= 0);

describe('E1 磐石來信照你做過的事分三支', () => {
  test('公開過報告、全面揭露過、只作證過三種局各讀對的那一支', async () => {
    fixTerm(98, 44);
    U.syncW();
    const reports = await makeState({ openReports: 1, hardAppeals: 1, testified: 1 });
    const blown = await makeState({ openReports: 0, hardAppeals: 3, testified: 1 });
    const testified = await makeState({ openReports: 0, hardAppeals: 2, testified: 2 });

    const byReports = letterOf(reports);
    assert.equal(byReports[0], '她的助理寄來的信只有兩段。第一段說，她讀了你們公開的每一份事故報告 ——');
    const byAppeals = letterOf(blown);
    assert.deepEqual(byAppeals, ['她的助理寄來的信只有兩段。第一段說，她讀了你們每一次公開呼籲的全文 ——',
      '包括把你們自己也寫進去的那幾段。第二段說，她想見你，四十分鐘就好。']);
    const byTestimony = letterOf(testified);
    assert.ok(byTestimony[1].includes('第二段說'), '只作證過那一支不是兩行的信：' + byTestimony.join('｜'));
    assert.deepEqual(byTestimony.filter((row) => row.includes('事故報告') || row.includes('公開呼籲')), [],
      '只作證過的局讀到報告或公開呼籲那一支');
    assert.notDeepEqual(byTestimony, byReports);
    assert.notDeepEqual(byTestimony, byAppeals);

    /* 量內文（三格縮排的那幾行，同 --audit）；金框在 46 欄本來就比版面寬 */
    for (const cols of [46, 98]) {
      fixTerm(cols, 44);
      U.syncW();
      for (const state of [reports, blown, testified]) {
        const wide = patronStory(state).filter((row) => row.startsWith('   ')).map((row) => U.strip(row))
          .filter((row) => U.displayWidth(row) > U.screenW);
        assert.deepEqual(wide, [], cols + ' 欄：磐石那一頁的內文有超寬的行');
      }
    }
  });
});

describe('E2 回頭補不寫次數、情報第一次、says() 收函式的那一層', () => {
  test('對齊研究「回頭補」那一層不寫次數，mend 7 與 9 讀到同一句', () => {
    const align = ACTIONS.find((one) => one.id === 'align');
    const rung = align.tag({ cap: 90, turn: 1, marks: {} }).join('|');
    const seven = walk(align.tag, { marks: { mend: 7 } });
    const nine = walk(align.tag, { marks: { mend: 9 } });
    const hits = hitsOf(seven, rung);
    assert.ok(hits.length * 3 >= SEASONS, SEASONS + ' 季裡只有 ' + hits.length + ' 季讀到回頭補那一層');
    assert.deepEqual(hitsOf(nine, rung), hits, '次數不同，抽中的季也跟著變了');
    for (const i of hits) {
      assert.equal(nine[i], seven[i], '7 次與 9 次讀到的不是同一句');
      const [first7] = seven[i].split('|');
      assert.ok(!/[0-9]/.test(first7) && !first7.includes('第七次'), '回頭補那一層寫了次數：' + first7);
    }
  });

  test('對齊研究「回頭補」那一層在 fn.marks 裡是兩行字，跟 mend 剛到門檻那一次玩家讀到的相同', () => {
    const align = ACTIONS.find((one) => one.id === 'align');
    const rung = align.tag({ cap: 90, turn: 1, marks: {} }).join('|');
    const seven = walk(align.tag, { marks: { mend: 7 } });
    const hits = hitsOf(seven, rung);
    const mend = align.tag.marks.find((one) => one[0] === 'mend');
    assert.deepEqual(mend[2], seven[hits[0]].split('|'), 'fn.marks 掛的不是門檻那一次的兩行');
  });

  test('情報那一層，還沒按過情報讀第一次的那一句，按過才讀原句', () => {
    const spy = ACTIONS.find((one) => one.id === 'espionage');
    const spyRung = spy.tag({ cap: 90, turn: 1, marks: {} }).join('|');
    const fresh = walk(spy.tag, { marks: { cover: 4 }, acts: {} });
    const again = walk(spy.tag, { marks: { cover: 4 }, acts: { espionage: 1 } });
    const spyHits = hitsOf(fresh, spyRung);
    assert.ok(spyHits.length * 3 >= SEASONS, SEASONS + ' 季裡只有 ' + spyHits.length + ' 季讀到情報那一層');
    assert.deepEqual(hitsOf(again, spyRung), spyHits, '按過一次之後，抽中的季跟著變了');
    for (const i of spyHits) {
      assert.deepEqual(again[i].split('|'), ['這不是第一次。', '那份紀錄在某個人的抽屜裡，而他還沒有離職。']);
      const [first, second] = fresh[i].split('|');
      assert.notEqual(first, '這不是第一次。', '還沒按過情報就說不是第一次');
      assert.equal(second, '那份紀錄在某個人的抽屜裡，而他還沒有離職。');
    }
  });

  test('每一項行動的說明梯子，fn.marks 掛出來的都是字', () => {
    for (const action of ACTIONS.filter((one) => typeof one.tag === 'function')) {
      const ladders = action.tag.ladders ? Object.values(action.tag.ladders) : [action.tag];
      for (const mark of ladders.flatMap((one) => one.marks || [])) {
        assert.ok(Array.isArray(mark[2]) && mark[2].every((line) => typeof line === 'string'),
          action.id + ' 的側寫 ' + mark[0] + ' 掛出來的不是字');
      }
    }
  });

  test('對照表讀得到對齊研究說明梯子的每一層', () => {
    const align = ACTIONS.find((one) => one.id === 'align');
    const rungs = capMarks().filter((one) => one.key === 'says').map((one) => one.at);
    assert.ok(align.tag.tiers.length > 0);
    assert.deepEqual(align.tag.tiers.filter((at) => !rungs.includes(at)), [], '對照表上少了對齊研究的層');
  });
});
