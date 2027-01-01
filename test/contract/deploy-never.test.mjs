import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 產品定調：公司從第一季就有授權收入，推出產品是把它推向大眾；這個定調是設計定的。
 *
 *   P1  state.acts.deploy 是 0 的局，行動選單上推出產品的說明在 L1～L9 每一級都是沒推過那一層
 *       （tag.ladders.never：九級同兩行、不是能力梯子的任何一層，側寫的次數夠了也一樣）；按過一次就回能力梯子
 *       （等於 tag.ladders.general、九級至少六種）；對照表讀得到這一項的每一層（tag.tiers 是兩條的聯集）。
 *       early_client 的標題兩支，與 L1 里程碑、實習生那一則的另兩處字，逐字等於這一條寫死的四句；逐字檢查這四句是設計定的
 *   P2  儀表板營收那一欄印 REV_LABEL 接數字，數字跟著名字走：名字寫平均的印 revQ（最近四季的平均），
 *       否則印 revQ 乘四（近四季合計；估值不讀 revQ，讀授權收入的平均 licQ，在 valuation-license.test 檢查）；
 *       「年化營收」不在任何一行；98 欄那一行不截，46 欄（整行本來就從尾巴截）營收那一欄的名字與數字完整
 *
 * 沒推過那兩行與欄名逐字等於快照，由 picked-words.test.mjs 的 PW1 檢查；這一檔檢查畫面讀的就是那一層與那一個常數。
 */

const U = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { actionItems } = await import('../../src/loop.mjs');
const { capMarks } = await import('../../src/cap-axis.mjs');
const { REV_LABEL, header } = await import('../../src/dashboard.mjs');
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');

const deploy = ACTIONS.find((a) => a.id === 'deploy');
const LEVEL_CAPS = [10, 20, 30, 40, 50, 60, 70, 80, 90];   // L1～L9 的邊界：推出產品 L1 解鎖
const menuTag = (state) => {
  const item = actionItems(state).find((one) => one.value === 'deploy');
  assert.ok(item, '能力 ' + state.cap + '：選單上沒有推出產品');
  return item.tag;
};

describe('P1 推出產品的說明：沒推過那一層', () => {
  test('沒推過每一級讀同一層、按過一次回能力梯子；標題兩支與另兩處字逐字', async () => {
    fixTerm(98, 44);
    U.syncW();
    const { general, never } = deploy.tag.ladders || {};
    assert.ok(typeof general === 'function' && typeof never === 'function', 'tag.ladders 沒有 general 與 never');
    assert.equal(deploy.tag.axis, 'cap');
    assert.deepEqual(deploy.tag.tiers, [...new Set([...general.tiers, ...never.tiers])].sort((a, b) => a - b));
    const rungs = capMarks().filter((m) => m.key === 'says').map((m) => m.at);
    assert.deepEqual(general.tiers.filter((at) => !rungs.includes(at)), [], '對照表上少了推出產品的層');

    const fresh = never({ cap: 10, marks: {} });
    assert.equal(fresh.length, 2, '沒推過那一層不是兩行');
    const ladder = new Set(general.tiers.map((at) => general({ cap: at, marks: {} }).join('|')));
    assert.ok(!ladder.has(fresh.join('|')), '沒推過那一層跟能力梯子的某一層同字');

    const walked = new Set();
    for (const cap of LEVEL_CAPS) {
      for (const marks of [{}, { cover: 9, open: 9 }]) {
        const neverState = await makeState({ cap, marks, acts: { train: 3, align: 2 } });
        assert.deepEqual(menuTag(neverState), fresh, '能力 ' + cap + ' 沒推過：' + JSON.stringify(marks));
      }
      const once = await makeState({ cap, acts: { train: 3, deploy: 1 } });
      const got = menuTag(once);
      assert.deepEqual(got, general(once), '能力 ' + cap + ' 按過一次沒有回能力梯子');
      walked.add(got.join('|'));
    }
    assert.ok(walked.size >= 6, '按過一次之後九級只有 ' + walked.size + ' 種說明');

    const client = CHAINS.find((one) => one.id === 'early_client');
    assert.equal(client.t(await makeState({ acts: { deploy: 1 } }), {}), '你們的第一個大客戶今天上了新聞');
    assert.equal(client.t(await makeState({ acts: { train: 3 } }), {}), '你們最早的一個客戶今天上了新聞');
    const memory = MILESTONES.find((one) => one.key === 'memory');
    assert.equal(memory.good.body[0], '新的版本之後，它可以把兩年份的對話一次讀進來。');
    const intern = MINOR.find((one) => one.id === 'intern_exploit');
    assert.ok(intern.b(await makeState()).includes('你們的評估跑了兩季，沒找到這個。她花了三天，用的是研究預覽的測試帳號。'));
  });
});

describe('P2 儀表板營收那一欄的名字', () => {
  test('印 REV_LABEL 接跟著名字走的數；98 欄那一行不截，46 欄那一欄完整', async () => {
    assert.ok(typeof REV_LABEL === 'string' && REV_LABEL.length > 0, 'REV_LABEL 不是字串');
    const state = await makeState({ revQ: 2400 });
    const times = REV_LABEL.includes('平均') ? 1 : 4;
    const money = REV_LABEL + ' ' + U.padL(U.usd(state.revQ * times), 7);
    for (const cols of [98, 46]) {
      fixTerm(cols, 44);
      U.syncW();
      const rows = header(state).map((row) => U.strip(row));
      assert.deepEqual(rows.filter((row) => row.includes('年化營收')), [], cols + ' 欄：還有「年化營收」');
      const row = rows.find((one) => one.includes(money));
      assert.ok(row, cols + ' 欄：營收那一欄的名字與數字不完整：' + rows.find((one) => one.includes('估值')));
      assert.ok(U.displayWidth(row) <= U.screenW, cols + ' 欄：那一行 ' + U.displayWidth(row) + ' 欄');
      if (cols === 98) assert.ok(row.includes('一次訓練 ') && !row.endsWith('…'), '98 欄：那一行被截了：' + row);
    }
  });
});
