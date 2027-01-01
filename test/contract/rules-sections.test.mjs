import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, fixTerm, makeState, report } from '../helpers.mjs';

fixTerm(100, 44);

/*
 * 說明頁這幾段：選行動的鍵、推出產品是什麼、估值看什麼（value）、
 * 董事會與全球監管兩欄、就緒（columns）、爭議決策（sins）；目標那一段寫遊戲在哪一年結束。
 *
 * 規矩「風險揭露頁演過之前不印安全債」：家在 debt-before-reveal.test.mjs，這一支檢查它的是 R1（說明頁自己看揭露過了沒有，不經 debtShown）。
 *
 * 檢查的是：
 *   R1  安全債    riskSeen 之前（其餘條件全開）與標題畫面，說明頁畫出來的每一行（標題、段與等級表）都不寫安全債：
 *                 它在 L2 那一頁才介紹
 *   R2  幾段在    keys、product、value、board、columns、sins 都在 RULE_SECTIONS；goal 那一段寫的年份（從字裡讀）
 *                 就是時間到的那一年：那一年 checkEnd 回 TIMEOUT、前一年不結束；開場那一頁的目標行是它去掉「你的」
 *   R3  README    開頭那一塊每一行都是標題畫面上的字；「你的目標只有一個：」後面接的是 goal 那一段的同一句
 *   R4  條件      keys 局中一定印、標題畫面不印（標題畫面本文的行數上限在 layout.test 檢查）；board 跟 align 同一條條件；
 *                 columns 跟儀表板的就緒那一格同一道閘（readinessShown），緊接在 align 後面；sins 跟團隊頁那一欄一樣局中一定印、
 *                 標題畫面不印，緊接在 columns 後面；product 跟推出產品上選單一起開；value 跟 product 同一條條件、緊接在它後面
 *   R5  版面      每一段至多兩行；98 欄每一行一列；46 欄全開那一頁沒有一行超過 44 欄
 *
 * 量法跟 layout.test 的「遊戲說明」一樣：capBegin → rulesScreen → capEnd，NOPAUSE 讓分頁一頁接一頁畫完就返回。
 * 這一檔不能 enableAuto()：AUTO 下 out() 是空操作，畫面一行都收不到。
 */

const U = await import('../../src/core/util.mjs');
const { displayWidth, strip, syncW } = U;
const { capBegin, capEnd, setNoPause } = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { RULE_SECTIONS, rulesScreen, rulesSections } = await import('../../src/rules.mjs');
const { readinessShown } = await import('../../src/derive.mjs');
const { checkEnd } = await import('../../src/endings.mjs');
/* R2 造「那一年」與「前一年」的底：makeState 的預設局（董事會、錢、監管都在中段，不會因為別的理由結束） */
const plain = await makeState();

const NEW = ['keys', 'product', 'value', 'board', 'columns', 'sins'];
const byId = (id) => RULE_SECTIONS.find((section) => section.id === id);
const linesOf = (section) => [].concat(section.text);
const ids = (sections) => sections.map((section) => section.id);
const at = (id) => RULE_SECTIONS.findIndex((section) => section.id === id);

/* 中局探針（能力 50）；open 列的條件打開。全部打開但不碰 riskSeen 的那一組是 'all' */
const OPEN = {
  align: (state) => { state.alignSeen = true; },
  deploy: (state) => { state.unlocked = { ...state.unlocked, deploy: true }; },
  all: (state) => {
    state.alignSeen = true;
    state.unlocked = { ...state.unlocked, deploy: true, treaty: true, accord: true };
    state.timeline.push({ kind: 'historic', text: '探針', note: '' });
    state.osCount = 1;
    state.dawn.revealed = true;
    state.rel = { ...state.rel, changming: 2 };
  },
};
async function probe(open = []) {
  const state = await makeState({ cap: 50 });
  for (const key of open) OPEN[key](state);
  return state;
}

/* cols 欄、44 列畫一次，回去色碼的每一行 */
async function draw(cols, state) {
  fixTerm(cols, 44);
  syncW();
  setNoPause(true);
  try {
    capBegin();
    await rulesScreen(state);
    return capEnd(null).map(strip);
  } finally {
    setNoPause(false);
    fixTerm(100, 44);
    syncW();
  }
}

/* goal 那一段與開場那一頁的原始碼（R2、R3 都讀） */
const goalText = () => byId('goal').text;
const introSource = () => fs.readFileSync(path.join(SRC_DIR, 'intro.mjs'), 'utf8');

describe('說明頁的段', () => {
  test('R1 標題畫面與 riskSeen 之前全開的局，說明頁畫出來的每一行都不寫安全債', async () => {
    const bad = [];
    for (const [name, state] of [['標題畫面', null], ['riskSeen 之前全開', await probe(['all'])]]) {
      (await draw(98, state)).forEach((row, i) => {
        if (row.includes('安全債')) bad.push(name + '：第 ' + (i + 1) + ' 行寫了安全債：' + row.trim());
      });
    }
    assert.equal(bad.length, 0, report('揭露之前的說明頁寫了安全債（哪一局：第幾行：印了什麼）', bad));
  });

  test('R2 鍵、產品、估值、董事會、就緒、爭議決策幾段都在，目標寫的那一年就是時間到的那一年、開場目標行跟它同一句', () => {
    for (const id of NEW) assert.ok(byId(id), '說明頁沒有 ' + id + ' 那一段');
    const goal = goalText();
    const year = Number((goal.match(/([0-9]{4}) ?年/) || [])[1]);
    assert.ok(year, 'goal 那一段沒寫遊戲在哪一年結束：' + goal);
    /* 那一年與前一年各造一局（其餘照 makeState 的預設，不會因為別的理由結束），叫一次 checkEnd */
    const endAt = (y) => checkEnd({ ...plain, year: y, united: false });
    assert.deepEqual(endAt(year), ['TIMEOUT'], 'goal 那一段寫 ' + year + ' 年，那一年 checkEnd 沒有時間到：' + JSON.stringify(endAt(year)));
    assert.equal(endAt(year - 1), null, 'goal 那一段寫 ' + year + ' 年，前一年 checkEnd 就結束了：' + JSON.stringify(endAt(year - 1)));
    assert.ok(goal.startsWith('你的目標：'), 'goal 那一段不是「你的目標：」開頭');
    const intro = introSource();
    assert.ok(intro.includes("fx: ['" + goal.slice(2) + "']"), '開場那一頁的目標行跟 goal 那一段（去掉「你的」）不一樣');
  });

  test('R3 README 開頭那一塊是標題畫面上的字，目標那一句跟 goal 那一段同一句', () => {
    const goal = goalText();
    const intro = introSource();
    const readme = fs.readFileSync(path.join(SRC_DIR, '..', 'README.md'), 'utf8');
    assert.ok(readme.includes('你的目標只有一個：' + goal.slice('你的目標：'.length)), 'README 的目標那一句跟 goal 那一段不一樣');
    const block = readme.split('```text')[1].split('```')[0].split('\n').map((line) => line.trim()).filter(Boolean);
    assert.ok(block.length >= 5, 'README 開頭那一塊沒讀到');
    for (const line of block) assert.ok(intro.includes("'" + line + "'"), 'README 開頭那一塊有一行不是標題畫面上的字：' + line);
  });

  test('R4 每一段出現的條件與順序：鍵、董事會、就緒、爭議決策、產品、估值', async () => {
    const none = await probe();
    const aligned = await probe(['align']);
    const deployed = await probe(['deploy']);
    assert.ok(!ids(rulesSections(null)).includes('keys'), '標題畫面印了 keys');
    assert.ok(ids(rulesSections(none)).includes('keys'), '局中什麼都沒打開時沒有 keys');
    assert.equal(byId('keys').when, null, 'keys 不是基底段');

    assert.equal(at('columns'), at('align') + 1, 'columns 沒有緊接在 align 後面');
    assert.equal(at('sins'), at('columns') + 1, 'sins 沒有緊接在 columns 後面');
    const all = await probe(['all']);
    /* 四局：什麼都沒打開、只有 alignSeen、只有推出產品上選單、riskSeen 之前全開 */
    const named = [['什麼都沒打開的局', none], ['只有 alignSeen 的局', aligned], ['只有推出產品上選單的局', deployed],
      ['riskSeen 之前全開的局', all]];
    for (const id of ['board']) {
      for (const [name, state] of named) {
        assert.equal(byId(id).when(state), byId('align').when(state), name + '：' + id + ' 跟 align 的條件不同');
      }
      assert.ok(!ids(rulesSections(null)).includes(id), '標題畫面印了 ' + id);
      assert.ok(ids(rulesSections(aligned)).includes(id), 'alignSeen 了還沒印 ' + id);
    }
    /* 就緒那一段跟儀表板的就緒那一格同一道閘：L0 不印、L1 起印，不看 alignSeen */
    const early = await makeState({ cap: 5 });
    for (const [name, state] of [['L0（能力 5）的局', early], ...named]) {
      assert.equal(byId('columns').when(state), readinessShown(state), name + '：columns 跟 readinessShown 的條件不同');
    }
    assert.ok(!ids(rulesSections(early)).includes('columns') && ids(rulesSections(none)).includes('columns'),
      '就緒那一段不是跟就緒那一格一起出現');
    assert.ok(!ids(rulesSections(null)).includes('columns'), '標題畫面印了 columns');
    /* 爭議決策那一段：團隊頁那一欄局中一定在，這一段也局中一定印（L0 就印）；標題畫面不印 */
    assert.equal(byId('sins').when, null, 'sins 不是基底段');
    assert.ok(ids(rulesSections(early)).includes('sins'), '局中 L0 沒有 sins');
    assert.ok(!ids(rulesSections(null)).includes('sins'), '標題畫面印了 sins');
    assert.ok(!ids(rulesSections(none)).includes('product') && !ids(rulesSections(aligned)).includes('product'),
      '推出產品還沒上選單就印了 product');
    assert.ok(ids(rulesSections(deployed)).includes('product'), '推出產品上選單了還沒印 product');
    /* 估值那一段：跟 product 同一條條件（推出產品上選單那一季起印），緊接在 product 後面 */
    assert.equal(at('value'), at('product') + 1, 'value 沒有緊接在 product 後面');
    for (const [name, state] of named) {
      assert.equal(byId('value').when(state), byId('product').when(state), name + '：value 跟 product 的條件不同');
    }
    assert.ok(!ids(rulesSections(null)).includes('value'), '標題畫面印了 value');
  });

  test('R5 版面：每一段至多兩行、98 欄一行一列、46 欄全開那一頁沒有一行超過 44 欄', async () => {
    const all = await probe(['all']);
    all.riskSeen = true;
    const wide = await draw(98, all);
    for (const section of RULE_SECTIONS) {
      assert.ok(linesOf(section).length <= 2, section.id + ' 那一段超過兩行');
      for (const line of linesOf(section)) {
        assert.ok(wide.some((row) => row.trim() === line), '98 欄：' + section.id + ' 那一行沒有印成一列：' + line);
      }
    }
    const narrow = await draw(46, all);
    const over = narrow.flatMap((row, i) => (displayWidth(row) > 44
      ? ['第 ' + (i + 1) + ' 行：' + displayWidth(row) + ' 欄（上限 44）：' + row.trim()] : []));
    assert.equal(over.length, 0, report('46 欄全開那一頁：說明頁超過版面寬的行', over));
  });
});
