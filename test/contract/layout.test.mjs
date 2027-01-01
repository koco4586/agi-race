import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ROOT, makeState, fixTerm, report } from '../helpers.mjs';

/*
 * 版面：每一頁都要符合的寬度、行數與顏色，照頁聚在這一支、照頁列在底下（這一種性質沒有「規矩」那一行）。
 * 寬度量的是 fixTerm 指定的那一個終端寬度：先核 fixTerm 之後 syncW() 的 screenW 就是那一個，不然底下每一條
 * 「不超寬」都綠在沒有人選過的寬度上。
 *
 *   哪一頁                 檢查哪幾種性質
 *   行動選單               通用、開源那一格、台北那一格（含灰項）：每一個游標位置、每一個等級邊界、46／62／76／100 欄，
 *                          沒有一行超寬
 *   狀態條、金框           同四個寬度，沒有一行超寬
 *   選單的說明行           照版面寬度折行、一個字都不截（46 與 100 欄）
 *   遊戲說明那一頁         解鎖段只在自己的條件成立時印；標題畫面與局中各印哪幾段、照表的順序；24 列的分頁、
 *                          46 欄不超寬、每段不超過它的行數上限、沒有金額
 *   儀表板                 七種終端高度都留著資金、能力、對齊（paint() 從上面截）；只印公眾信任，
 *                          不印公信力（三行狀態條也不印）
 *   公開呼籲那一頁         LY1，見下
 *   --audit 的核心狀態     44 與 96 欄，六個終端高度都是「✓ 核心狀態完整」；--audit 沒印到那一段時，
 *                          紅的那一行寫它停在哪裡
 *   選項說明兩行           同一個灰；翻轉那一行加粗、不換顏色；單行的說明灰、不加粗
 *
 *   LY1  公開呼籲選單說明最長的時候（曙光揭露過、沒簽約、事故三種都有），46 × 24 四個開局、每一個游標位置，
 *        行動選單那一項真的開出來的那一頁不超過 paint() 留的 termRows() − 1 行：這一頁在最窄最矮的終端剛好塞滿，
 *        多一行，paint() 從上面截掉的就是儀表板（MAINTENANCE『版面規則』）
 */

fixTerm(100, 44);

/*
 * screenW 是 export let —— syncW() 會依終端寬度重新指派它。
 * 所以這裡必須留著整個 namespace 讀 U.screenW，不能解構：
 * const { screenW } = await import(...) 會把當下的值複製成快照，
 * 之後 syncW() 改了 screenW，測試還抱著舊的 74，於是每一條分隔線都「超寬」。
 */
const U = await import('../../src/core/util.mjs');
const { displayWidth, strip, syncW } = U;
const { capBegin, capEnd, flush, goldBox, menuBudget, menuLines, setNoPause } = await import('../../src/core/term.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { actionHint } = await import('../../src/derive.mjs');
await import('../../src/registry.mjs');
const { ACTIONS, ACT_TAG_ROWS, visibleActions } = await import('../../src/actions.mjs');
const { LEVELS, levelOf } = await import('../../src/core/levels.mjs');
const { actionItems } = await import('../../src/loop.mjs');
const { RULE_SECTIONS, RULE_TITLE_HINT, rulesScreen, rulesSections } = await import('../../src/rules.mjs');
const { COMPANIES } = await import('../../src/state.mjs');

/* 說明梯子的層釘在等級邊界上，所以掃邊界就是掃每一段會被讀到的文案。
   L10 是 cap 100 一個點，選單那一輪不掃它。 */
const LEVEL_CAPS = LEVELS.slice(0, -1).map((_, i) => i * 10);

const wide = (lines) => lines.filter((l) => displayWidth(strip(l)) > U.screenW);

/*
 * 這個檔案量到的寬度必須是 fixTerm 指定的那一個。
 * 不成立的話，底下每一條「沒有超過版面寬度」都還是綠的 ——
 * 只是綠在一個沒有人選過的寬度上，而那正是最貴的一種假綠。
 */
describe('版面測試跑在它以為的寬度上', () => {
  test('fixTerm 指定的欄數，syncW() 之後就是 screenW', () => {
    for (const [cols, w] of [[100, 96], [76, 74], [48, 46], [40, 44]]) {
      fixTerm(cols, 44);
      syncW();
      assert.equal(U.screenW, w, `fixTerm(${cols}) 之後 screenW 應該是 ${w}`);
    }
    fixTerm(100, 44);
    syncW();
  });
});

/** 在指定的終端寬度下跑一段，跑完還原成 100 欄。 */
async function atCols(cols, fn) {
  fixTerm(cols, 44);
  syncW();
  try { return await fn(); } finally { fixTerm(100, 44); syncW(); }
}

/* 44 是 screenW 的下限、96 是上限，中間兩個是常見的終端 */
const WIDTHS = [46, 62, 76, 100];

async function actionMenu(cap, idx) {
  const d = await makeState({ cap, stargate: true, stargate2: true });
  const items = visibleActions(d)
    .map((a) => ({
      label: a.label,
      hint: actionHint(a, d),
      tag: typeof a.tag === 'function' ? a.tag(d) : a.tag,
      value: a.id,
    }));
  /* 跟 loop.mjs 的真實呼叫一致：compact，header 傳進 menuBudget 算的行數。
     不照抄的話測的就不是玩家會看到的那個選單。 */
  const opts = {
    compact: true, titleOptional: true,
    header: () => header(d, menuBudget(items.length, true, ACT_TAG_ROWS)),
    title: '這一季，你要做什麼？',
    desc: ['民意：焦慮'],
  };
  return { d, items, lines: menuLines(opts, items, idx) };
}

/*
 * 四個寬度各掃一次，不是只掃一個。
 * 只釘一個寬度的話，掃到的是「在那一台終端上沒事」——
 * 而 screenW 的合法範圍是 44~96，玩家的終端分佈在整段區間上。
 */
describe('沒有任何一行超過版面寬度', () => {
  test('行動選單：每一個游標位置、每一個等級邊界、四個終端寬度', async () => {
    const over = [];
    for (const cols of WIDTHS) await atCols(cols, async () => {
      for (const cap of LEVEL_CAPS) {
        const { items } = await actionMenu(cap, 0);
        for (let i = 0; i < items.length; i++) {
          const { lines } = await actionMenu(cap, i);
          for (const l of wide(lines)) {
            over.push(`${cols} 欄 cap ${cap} 游標 ${i}：${displayWidth(strip(l))} 欄 ${strip(l).slice(0, 40)}`);
          }
        }
      }
    });
    assert.deepEqual(over, [], over.slice(0, 8).join('\n  '));
  });

  test('開源那一家的行動選單（玩家看到的那一份，含灰項）：每一個游標位置、每一個等級邊界、四個終端寬度', async () => {
    /* 這一格整場沒有星際之門；曙光揭露了，出口管制那一項才在選單上 */
    const over = [];
    for (const cols of WIDTHS) await atCols(cols, async () => {
      for (const cap of LEVEL_CAPS) {
        const d = await makeState({ cap, origin: 'hangzhou', stargate: false, stargate2: false, stargateDeclined: false });
        d.dawn.revealed = true;
        const items = actionItems(d);
        const opts = {
          compact: true, titleOptional: true,
          header: () => header(d, menuBudget(items.length, true, ACT_TAG_ROWS)),
          title: '這一季，你要做什麼？',
          desc: ['民意：焦慮'],
        };
        for (let i = 0; i < items.length; i++) {
          for (const l of wide(menuLines(opts, items, i))) {
            over.push(`${cols} 欄 cap ${cap} 游標 ${i}：${displayWidth(strip(l))} 欄 ${strip(l).slice(0, 40)}`);
          }
        }
      }
    });
    assert.deepEqual(over, [], over.slice(0, 8).join('\n  '));
  });

  test('台北那一格的行動選單（玩家看到的那一份，含灰項）：自己的兩期四個世界、每一個游標位置、每一個等級邊界、四個終端寬度', async () => {
    /* 台北走自己的兩期（不寫星際之門的旗標）：證明之前、接受第一期、接受第二期、拒絕第一期，算力說明各讀一條；
       能力 0、10 那兩級訓練與募資讀台北那兩層，證明之前招募的短說明換一句；偷情報是灰項，地位 0 與 3 各是閘門的一層 */
    const worlds = [{}, { taipeiPhase: 1 }, { taipeiPhase: 2 }, { taipeiDeclined: 1 }];
    const over = [];
    let seen = 0;
    for (const cols of WIDTHS) await atCols(cols, async () => {
      for (const world of worlds) for (const cap of LEVEL_CAPS) for (const stage of [0, 3]) {
        const d = await makeState({ cap, stage, origin: 'taipei', ...world });
        const items = actionItems(d);
        const opts = {
          compact: true, titleOptional: true,
          header: () => header(d, menuBudget(items.length, true, ACT_TAG_ROWS)),
          title: '這一季，你要做什麼？',
          desc: ['民意：焦慮'],
        };
        const where = `${cols} 欄 ${JSON.stringify(world)} cap ${cap} 地位 ${stage}`;
        for (let i = 0; i < items.length; i++) {
          seen++;
          for (const l of wide(menuLines(opts, items, i))) {
            over.push(`${where} 游標 ${i}：${displayWidth(strip(l))} 欄 ${strip(l).slice(0, 40)}`);
          }
        }
      }
    });
    assert.ok(seen >= 4 * 4 * 10 * 2 * 5, '只畫了 ' + seen + ' 次');
    assert.deepEqual(over, [], over.slice(0, 8).join('\n  '));
  });

  test('狀態條：從開局到滿能力、四個終端寬度', async () => {
    const over = [];
    for (const cols of WIDTHS) await atCols(cols, async () => {
      for (const cap of [0, 20, 40, 60, 80, 96, 100]) {
        const state = await makeState({ cap, money: cap > 80 ? 3.3e6 : 4e4, lastRevenue: cap * 5e2, revQ: cap * 5e2, licQ: cap * 5e2 });
        for (const l of wide(statusStrip(state))) over.push(`${cols} 欄 cap ${cap}：${displayWidth(strip(l))} 欄`);
      }
    });
    assert.deepEqual(over, [], report('狀態條有幾行比版面寬（終端欄數、能力、那一行多寬）', over));
  });

  test('金框：最長的標題也放得下', async () => {
    const over = [];
    for (const cols of WIDTHS) await atCols(cols, () => {
      for (const l of wide(goldBox([
        '2033 年 Q3　★ 星際之門推進至兆元級',
        '四個大陸、十一座園區　算力 +18',
      ]))) over.push(`${cols} 欄：${displayWidth(strip(l))} 欄`);
    });
    assert.deepEqual(over, [], report('金框最長的標題比版面寬（終端欄數、那一行多寬）', over));
  });
});

describe('選單的說明行', () => {
  test('照版面寬度折行、一個字都不截：46 與 100 欄，88 欄那一行（星際之門第一期的長度）', async () => {
    const long = '第一期 1,200 億美元。他們說，如果第一期成了，十年內會推到兆元級；再多一句，把這一行撐到八十八欄上下。';
    for (const cols of [46, 100]) {
      await atCols(cols, () => {
        const lines = menuLines({ title: '一份沒有人簽過的合約', desc: [long], allowQuit: false },
          [{ label: '簽下去', value: 'yes', tag: 'x' }, { label: '拒絕', value: 'no', tag: 'y' }], 0).map((l) => strip(l));
        const at = lines.findIndex((l) => l.trim() === '一份沒有人簽過的合約');
        const desc = [];
        for (let i = at + 1; lines[i] && lines[i].trim(); i++) desc.push(lines[i].trim());
        assert.equal(desc.join(''), long, cols + ' 欄：說明行被截了或少了字：' + JSON.stringify(desc));
        assert.deepEqual(wide(lines), [], cols + ' 欄：說明行超寬');
        if (cols === 46) assert.ok(desc.length >= 2, '46 欄：這一行應該折成兩行以上');
      });
    }
  });
});

/*
 * 遊戲說明那一頁（rules.mjs）：本文是 RULE_SECTIONS 的段，基底段（when 是 null）局中一定印，其餘照條件印、順序照表；
 * 標題畫面（state 是 null）印基底段（onTitle 是 false 的不印），之後多一行 RULE_TITLE_HINT，局中不印那一行。
 * 一段的 text 是一行的字串或兩行的陣列，每一行各自折。
 * 量法跟 --audit 一樣：capBegin → rulesScreen → capEnd；要 NOPAUSE 分頁才會一頁接一頁畫完就返回
 * （不能 enableAuto：AUTO 底下 out() 什麼都不收）。NOPAUSE 下 paged() 每一頁先印標頭 '' 再印 PER 行，
 * PER 跟 paged() 算的同一條式子：列數 − 1（標頭）− 4。
 * ON 是每一個解鎖段的條件在探針狀態上怎麼打開，一段一列；同一條條件的段寫同一支（打開它就那幾段一起開）。
 * 探針的能力在 L0：就緒那一段（columns）跟儀表板的就緒那一格同一道閘（readinessShown，L1 起），打開它是把能力推到 L5。
 * RULE_SECTIONS 的解鎖段跟它對不上，第一條就紅。
 */
describe('遊戲說明', () => {
  const ROWS = 24;
  const PER = ROWS - 1 - 4;
  const seeAlign = (state) => { state.alignSeen = true; };
  const openDeploy = (state) => { state.unlocked = { ...state.unlocked, deploy: true }; };
  const ON = {
    align: seeAlign,
    columns: (state) => { state.cap = 50; },
    board: seeAlign,
    aligneff: (state) => { state.rel = { ...state.rel, changming: 2 }; },
    product: openDeploy,
    value: openDeploy,
    treaty: (state) => { state.unlocked = { ...state.unlocked, treaty: true }; },
    risk: (state) => { state.riskSeen = true; },
    historic: (state) => { state.timeline.push({ kind: 'historic', text: '探針', note: '' }); },
    opensource: (state) => { state.osCount = 1; },
    dawn: (state) => { state.dawn.revealed = true; },
    accord: (state) => { state.unlocked = { ...state.unlocked, accord: true }; },
  };
  const unlockIds = () => RULE_SECTIONS.filter((section) => section.when).map((section) => section.id);
  const baseIds = () => RULE_SECTIONS.filter((section) => !section.when).map((section) => section.id);
  const titleIds = () => RULE_SECTIONS.filter((section) => !section.when && section.onTitle !== false).map((section) => section.id);
  /** 兩段的條件是不是同一條（條件表寫的是同一支） */
  const same = (one, other) => ON[one] === ON[other];
  /** 探針（能力 5，L0：就緒那一格還沒上畫面）；open 列的條件打開 */
  async function probe(open = [], origin = 'garage') {
    const state = await makeState({ origin, cap: 5 });
    for (const id of open) ON[id](state);
    return state;
  }
  /** cols 欄、24 列畫一次，回 { lines（去色碼）, rowsOf（那一欄寬的折行） } */
  async function draw(cols, state) {
    fixTerm(cols, ROWS);
    syncW();
    setNoPause(true);
    try {
      capBegin();
      await rulesScreen(state);
      const lines = capEnd(null).map(strip);
      const width = U.screenW - 6;
      return { lines, rowsOf: (text) => [].concat(text).flatMap((line) => U.wrap(line, width).map((row) => strip(row).trim())) };
    } finally {
      setNoPause(false);
      fixTerm(100, 44);
      syncW();
    }
  }
  /** 那一段的每一行都畫出來了沒有 */
  const shown = ({ lines, rowsOf }, section) => rowsOf(section.text).every((row) => lines.some((l) => l.trim() === row));

  test('解鎖條件：每一段只在自己的條件成立時印，打開一條條件只多那一條條件的段；條件表跟解鎖段一一對上', async () => {
    assert.deepEqual(Object.keys(ON).sort(), unlockIds().sort(), 'ON 跟 RULE_SECTIONS 的解鎖段對不上');
    assert.deepEqual(rulesSections(await probe()).map((section) => section.id), baseIds(), '什麼都沒打開時不只基底段');
    for (const id of unlockIds()) {
      const state = await probe([id]);
      assert.deepEqual(rulesSections(state).map((section) => section.id), RULE_SECTIONS
        .filter((section) => !section.when || same(section.id, id)).map((section) => section.id), id + '：打開它的條件不是只多同一條條件的段');
      const page = await draw(46, state);
      const closed = await draw(46, await probe(unlockIds().filter((other) => !same(other, id))));
      const section = RULE_SECTIONS.find((one) => one.id === id);
      assert.ok(shown(page, section), id + '：條件成立了卻沒印');
      assert.ok(!shown(closed, section), id + '：只有它的條件沒成立，卻印了');
    }
  });

  test('標題畫面的遊戲說明只印基底段與提示行，不印解鎖段', async () => {
    assert.deepEqual(rulesSections(null).map((section) => section.id), titleIds().concat(RULE_TITLE_HINT.id), '標題畫面的段不對');
    const title = await draw(46, null);
    for (const section of RULE_SECTIONS) {
      assert.equal(shown(title, section), titleIds().includes(section.id), section.id + (section.when ? '：標題畫面印了解鎖段'
        : section.onTitle === false ? '：標題畫面印了局中才印的段' : '：標題畫面少了基底段'));
    }
    assert.ok(shown(title, RULE_TITLE_HINT), '標題畫面沒有提示行');
  });

  test('局中的遊戲說明不印標題畫面那一行提示', async () => {
    for (const co of COMPANIES) {
      const page = await draw(46, await probe(unlockIds(), co.key));
      assert.ok(!shown(page, RULE_TITLE_HINT), co.key + '：局中印了標題畫面的提示行');
    }
  });

  test('解鎖段全部打開時，四個開局的遊戲說明是同一頁', async () => {
    let first = null;
    for (const co of COMPANIES) {
      const page = await draw(46, await probe(unlockIds(), co.key));
      if (first === null) first = page.lines.join('\n');
      assert.equal(page.lines.join('\n'), first, co.key + ' 畫出來跟第一個開局不一樣');
    }
  });

  test('解鎖段全部打開時，遊戲說明的每一段照 RULE_SECTIONS 的順序印', async () => {
    for (const co of COMPANIES) {
      const page = await draw(46, await probe(unlockIds(), co.key));
      const at = RULE_SECTIONS.map((section) => page.lines.findIndex((l) => l.trim() === page.rowsOf(section.text)[0]));
      assert.ok(at.every((n, i) => n > 0 && (i === 0 || n > at[i - 1])), co.key + '：有段沒印，或順序不是照表');
    }
  });

  test('遊戲說明在 46 欄的終端沒有一行超寬', async () => {
    for (const [name, state] of [['標題畫面', null], ['全部打開', await probe(unlockIds())]]) {
      const page = await draw(46, state);
      const over = page.lines.filter((l) => displayWidth(l) > 44);
      assert.deepEqual(over, [], name + '：超寬');
    }
  });

  test('遊戲說明的等級表從一頁的開頭開始印', async () => {
    for (const [name, state] of [['標題畫面', null], ['全部打開', await probe(unlockIds())]]) {
      const page = await draw(46, state);
      const at = page.lines.findIndex((l) => l.trim() === '能力等級');
      assert.ok(at > 0 && at % (PER + 1) === 1, name + '：等級表不是從某一頁的開頭開始（第 ' + at + ' 行）');
    }
  });

  test('遊戲說明的等級表只印等級的名字，不印描述', async () => {
    for (const [name, state] of [['標題畫面', null], ['全部打開', await probe(unlockIds())]]) {
      const page = await draw(46, state);
      const text = page.lines.join('\n');
      for (const level of LEVELS) {
        assert.ok(text.includes(level.n), name + '：等級表少了 ' + level.n);
        assert.ok(!text.includes(level.d), name + '：等級表印了描述');
      }
    }
  });

  test('遊戲說明的等級表在局中標出現在那一級，標題畫面不標', async () => {
    for (const [name, state] of [['標題畫面', null], ['全部打開', await probe(unlockIds())]]) {
      const page = await draw(46, state);
      const marked = page.lines.filter((l) => l.includes('❯')).map((l) => l.trim());
      assert.deepEqual(marked, state ? ['❯ ' + LEVELS[levelOf(state.cap)].n] : [], name + '：標的那一級不對');
    }
  });

  test('遊戲說明那一頁上沒有金額', async () => {
    for (const [name, state] of [['標題畫面', null], ['全部打開', await probe(unlockIds())]]) {
      const page = await draw(46, state);
      const text = page.lines.join('\n');
      assert.ok(!/[$][0-9]/.test(text), name + '：頁上有金額');
    }
  });

  test('遊戲說明的每一段，折行之後不超過自己的行數上限', async () => {
    for (const [, state] of [['標題畫面', null], ['全部打開', await probe(unlockIds())]]) {
      const page = await draw(46, state);
      for (const section of RULE_SECTIONS.concat(RULE_TITLE_HINT)) {
        assert.ok(page.rowsOf(section.text).length <= section.rows, section.id + '：44 欄超過 ' + section.rows + ' 行');
      }
    }
  });

  test('標題畫面的遊戲說明，本文在 12 行以內', async () => {
    const page = await draw(46, null);
    const body = page.lines.slice(3, PER + 1);
    while (body.length && !body[0].trim()) body.shift();
    while (body.length && !body.at(-1).trim()) body.pop();
    assert.ok(body.length <= 12, '標題畫面本文 ' + body.length + ' 行（要 12 行以內）');
  });
});

describe('儀表板在小終端不會被砍掉核心狀態', () => {
  /*
   * paint() 是從**上面**砍的 —— 超出畫面時消失的是最上面幾行，
   * 而最上面幾行正好是資金、能力、對齊。這個專案最陰險的失敗模式。
   */
  const CORE = ['資金', '能力', '對齊'];

  for (const rows of [22, 24, 26, 30, 36, 44, 60]) {
    test(`${rows} 列：資金／能力／對齊都還在`, async () => {
      process.env.ROWS = String(rows);
      syncW();
      /* alignSeen：對齊那一格的閘門（align-reveal）。cap 62 的局面它早就開了。 */
      const d = await makeState({ cap: 62, alignSeen: true });
      const text = header(d).map((l) => strip(l)).join('\n');
      for (const k of CORE) {
        assert.ok(text.includes(k), `${rows} 列時「${k}」被砍掉了`);
      }
      process.env.ROWS = '44';
      syncW();
    });
  }

  test('LY1 公開呼籲選單說明最長的時候，最矮的終端也整頁放得下', async () => {
    /*
     * 說明最長的那一種：曙光揭露過、沒簽約（警告那一行寫名字），事故三種都有（公信力那兩行都印）。
     * 量的是行動選單那一項真的開的那一頁：跑那一項的 run，選單每畫一幀就收那一幀（數的就是 paint() 收到的行），
     * ↓ 一格一格走到游標繞回第一項為止，再按最後一項的數字鍵離開。頁首、說明、選項怎麼組都照遊戲自己的，這裡不另寫。
     */
    const APPEAL = ACTIONS.find((action) => action.id === 'appeal');
    assert.ok(APPEAL, '行動表裡找不到公開呼籲那一項（id 是 appeal）');
    const tick = () => new Promise((done) => setImmediate(done));
    const listening = () => process.stdin.listenerCount('keypress') > 0;
    const cursorOf = (frame) => (frame.map(strip).find((line) => line.includes('❯')) || '')
      .replace(/^\s*❯\s*/, '').replace(/\s+/g, ' ').trim();
    const over = [];
    const lost = [];
    fixTerm(46, 24);
    syncW();
    try {
      const limit = U.termRows() - 1;
      for (const co of COMPANIES) {
        const state = await makeState({ cap: 40, origin: co.key, united: false, incidents: 5, openReports: 2, msIncidents: 1 });
        state.dawn.revealed = true;
        capBegin(); flush(); capEnd(null);   // 前面留在緩衝裡、還沒畫出去的行不算進這一頁
        capBegin();
        let done = false;
        let error;
        const run = Promise.resolve().then(() => APPEAL.run(state)).catch((err) => { error = err; }).finally(() => { done = true; });
        for (let turn = 0; turn < 50 && !done && !listening(); turn++) await tick();
        const frames = [capEnd(null)];
        let wrapped = false;
        for (let k = 0; k < 12 && listening(); k++) {
          capBegin();
          process.stdin.emit('keypress', undefined, { name: 'down' });
          await tick();
          const frame = capEnd(null);
          if (cursorOf(frame) === cursorOf(frames[0])) { wrapped = true; break; }
          frames.push(frame);
        }
        capBegin();
        for (let turn = 0; turn < 50 && !done; turn++) {
          if (listening()) process.stdin.emit('keypress', String(frames.length), { name: String(frames.length) });
          await tick();
        }
        flush();
        capEnd(null);
        process.stdin.removeAllListeners('keypress');
        await run;
        if (error) lost.push(`${co.key}：公開呼籲那一頁跑到一半丟錯：${error.message}`);
        else if (!cursorOf(frames[0])) lost.push(`${co.key}：按了公開呼籲，沒有停在畫出游標的選單上`);
        else if (!wrapped || frames.length < 2) lost.push(`${co.key}：↓ 走了 ${frames.length} 格，游標沒有繞回第一項，沒走完每一個游標位置`);
        for (const frame of frames) {
          if (frame.length > limit) {
            over.push(`${co.key} 游標停在「${cursorOf(frame)}」：畫出來 ${frame.length} 行，paint() 只留 ${limit} 行，` +
              `儀表板最上面 ${frame.length - limit} 行會被截掉`);
          }
        }
      }
    } finally {
      process.stdin.removeAllListeners('keypress');
      fixTerm(100, 44);
      syncW();
    }
    assert.deepEqual(lost, [], '46 × 24 公開呼籲那一頁沒有每一個游標位置都畫到：\n  ' + lost.join('\n  '));
    assert.deepEqual(over, [], '46 × 24 公開呼籲那一頁比 termRows() − 1 高：\n  ' + over.join('\n  '));
  });
});

/*
 * --audit 的「核心狀態在各終端高度下的完整性」量的是 runAudit 自己捏的探針，
 * 而儀表板的對齊那一行要等 state.alignSeen 才畫 —— 探針沒開它，六列就全是「✗ 缺少 對齊」。
 * 跑子行程：runAudit 會改 ROWS、關掉暫停、清畫面，不能在測試行程裡直接叫。
 */
describe('--audit 的核心狀態完整性', () => {
  const run = promisify(execFile);
  const entry = fileURLToPath(new URL('agi-race.mjs', ROOT));
  /* --audit 沒印到那一段時它停在哪裡：中途丟錯印的那一行（AUDIT ERROR 開頭、exit code 照樣 0），沒丟錯就是最後一行有字的 */
  const stopAt = (lines) => {
    const said = lines.filter((line) => line.trim());
    const last = said.find((line) => line.startsWith('AUDIT ERROR')) || said.at(-1) || '（一行字都沒印）';
    return '--audit 印了 ' + said.length + ' 行字，停在「' + last.trim() + '」';
  };
  test('44 與 96 欄：六個終端高度都是「✓ 核心狀態完整」，一個 ✗ 都沒有', async () => {
    for (const cols of [46, 98]) {
      const env = { ...process.env, COLS: String(cols) };
      delete env.ROWS;
      const { stdout } = await run(process.execPath, [entry, '--audit'],
        { env, maxBuffer: 1 << 24, timeout: 60000 });
      const lines = strip(stdout).split('\n');
      const at = lines.findIndex((line) => line.includes('核心狀態在各終端高度下的完整性'));
      assert.ok(at >= 0, `COLS=${cols}：--audit 沒有印核心狀態那一段；` + stopAt(lines));
      const rows = lines.slice(at + 1, at + 7);
      assert.equal(rows.filter((line) => / 列：儀表板 /.test(line)).length, 6,
        `COLS=${cols}：核心狀態那一段底下該是六個終端高度各一行，實際：\n` + rows.join('\n'));
      const bad = rows.filter((line) => !line.includes('✓ 核心狀態完整') || line.includes('✗'));
      assert.deepEqual(bad, [], `COLS=${cols}：\n  ` + bad.join('\n  '));
    }
  });
});

/*
 * 「公眾信任」是 state.trust，事件直接加減它；「公信力」是 credibility() 當場
 * 算出來的，沒有欄位。兩個詞在中文裡幾乎同義，併在同一行印的時候，玩家沒有
 * 辦法知道事件寫的「公眾信任 +7」會動哪一個 —— 而會動的是左邊那個。
 *
 * 常駐儀表板只留玩家推得動的那一個。credibility() 本身沒有動，解釋它的
 * credibilityLines() 也還在公開呼籲那一頁；它只是不再當計數器印。
 *
 * 掃的是畫出來的行，不是原始碼 —— 招募頁與共管的 lockReason 還會提到這個詞，
 * 那些是敘述，不是計數器。
 */
describe('常駐儀表板上只有一個信任類的數字', () => {
  test('每一種終端高度下，儀表板印公眾信任、不印公信力', async () => {
    const d = await makeState({ cap: 62, incidents: 2 });
    for (const rows of [22, 24, 26, 30, 36, 44, 60]) {
      process.env.ROWS = String(rows);
      syncW();
      const text = header(d).map((l) => strip(l)).join('\n');
      assert.ok(text.includes('公眾信任'), `${rows} 列時儀表板上沒有「公眾信任」`);
      assert.ok(!text.includes('公信力'), `${rows} 列時儀表板又印了「公信力」`);
    }
    process.env.ROWS = '44';
    syncW();
  });

  test('三行狀態條也不印公信力', async () => {
    const d = await makeState({ cap: 62, incidents: 2 });
    const text = statusStrip(d).map((l) => strip(l)).join('\n');
    assert.ok(!text.includes('公信力'), '狀態條印了「公信力」');
  });
});

describe('兩行說明的視覺層次', () => {
  /*
   * 這兩行是選項的註解，整段都待在灰的那一層 —— 不跟選項本身搶顏色。
   * 翻轉那一行只用字重跟鋪陳分開：同色、不同重量。
   *
   * 註：ESC 一律用 String.fromCharCode(27) 取得（util.mjs 的 C.gold 就是這樣寫的），
   * 原始碼不放生的 ESC 位元組 —— 肉眼完全看不出來。
   */
  const ESC = String.fromCharCode(27);   // 不要在原始碼裡放生的 ESC 位元組
  const has = (line, code) => line.includes(`${ESC}[${code}m`);

  const tagLines = async () => {
    const { lines } = await actionMenu(88, 0);
    const i = lines.findIndex((l) => /❯/.test(strip(l)));
    assert.ok(i >= 0, '找不到被選中的那一行');
    return [lines[i + 1], lines[i + 2]];
  };

  test('兩行同一個灰 —— 註解層不跟選項搶顏色', async () => {
    const [setup, turn] = await tagLines();
    assert.ok(has(setup, 90), '鋪陳應該是灰的');
    assert.ok(has(turn, 90), '翻轉也應該是灰的 —— 只有重量不同，顏色要一樣');
  });

  test('翻轉那一行加粗，鋪陳不加', async () => {
    const [setup, turn] = await tagLines();
    assert.ok(has(turn, 1), '翻轉要粗體，否則兩行完全一樣，等於沒有強調');
    assert.ok(!has(setup, 1), '鋪陳不該加粗 —— 兩行都粗就沒有層次了');
  });

  test('翻轉那一行不准改顏色 —— 白、gold、統計色都不行', async () => {
    /*
     * 逐一鎖起來，省得下次又從頭試一遍：
     *   C.Wht 是欄位名與標題（「能力」「對齊」「風險」「民意」、日期、段落標題）
     *   預設前景是選項標籤，用了註解就跟選項平起平坐
     *   C.gold 是金框的簽名色，每季都出現會把它用爛
     *   Mag/Cyn/Yel/Grn/Blu/Red 各自綁著一個統計
     */
    const [, turn] = await tagLines();
    for (const [code, what] of [
      ['97', '白色（欄位名與標題）'],
      ['95', 'Mag（能力）'], ['96', 'Cyn（對齊／選中列）'],
      ['93', 'Yel（警告）'], ['92', 'Grn（資金）'],
      ['94', 'Blu（估值）'], ['91', 'Red（危險）'],
    ]) {
      assert.ok(!has(turn, code), `翻轉那一行用了 ${what}`);
    }
    assert.ok(!turn.includes('38;5;220'), '翻轉那一行用了 gold —— 那是金框的簽名色');
  });

  test('單行的說明（子選單、小事件選項）是灰的，而且不加粗', () => {
    const lines = menuLines({ title: '你要怎麼做？' }, [
      { label: '和解', hint: '$45M', tag: '對方要的不只是錢。', value: 0 },
      { label: '打到底', hint: '省錢', tag: '它會回來。', value: 1 },
    ], 0);
    const i = lines.findIndex((l) => /❯/.test(strip(l)));
    assert.ok(has(lines[i + 1], 90), '單行的說明（子選單、小事件選項）應該是灰的');
    assert.ok(!has(lines[i + 1], 1), '單行只是提示，沒有要強調的東西');
  });
});
