import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { allFxSources, fixTerm, makeState } from '../helpers.mjs';

/*
 * 對齊那一欄的兩個數字，什麼時候才第一次出現在畫面上。
 *
 * 一個數字該出現的時機，是玩家第一次有辦法動它、或第一次有故事撐住它的
 * 那一刻。兩格各有各的閘門：
 *
 *   就緒度  對齊除以能力，跟同一行的落差寫的是同一件事 —— 落差已經押到
 *           L2（risk-reveal），就緒度卻從第一季就印：藏了原始值，露了
 *           衍生值。所以它跟著「對齊研究」上選單的那一季一起出現。
 *   對齊    開局印「對齊 4」，沒有滿分也沒有比較的對象。解鎖那一頁演完
 *           之後這個數字才有東西撐住，所以它等那一頁 —— 連結算句上它的
 *           加減也一起等，那一頁揭開的才會是一個已經被推了好幾季的數字。
 *
 * 四件會安靜壞掉的事：
 *   門檻漂開  就緒度的閘門是照 actions.mjs 那個 unlock 另寫的一份。選單那邊改了
 *             門檻，這邊不會紅，結果是儀表板上有一個玩家這一季推不動的
 *             數字 —— 或者反過來。所以這裡拿兩邊對跑。
 *   接錯旗標  對齊那一格接的是解說頁自己的那一次。改成接等級或別的計數器
 *             也不會紅，只會讓那一格在那一頁之前或之後好幾季才冒出來，
 *             而那一頁的重點就是「這個數字你一直在推，只是沒人告訴你」。
 *   整行消失  藏的是一格。同一頁上的能力、民意、資金一個都不准被帶走。
 *             paint() 是從上面截斷的，儀表板少一行不會有人紅，只會在小
 *             終端上安靜地把別的東西擠出畫面。
 *   數值沒算  結算句那一條不印的只有字。連 state.align 也不加的話，平衡的十個數字
 *             會跟著動，而畫面上沒有任何徵兆 —— 所以整批內容池的宣告式
 *             效果都拿閘門開與關各跑一次，兩邊的 state 逐位元對過。
 *
 * 對手那幾行（儀表板 44 列以上的完整對手清單、對手頁每一家能力那一行）的對齊跟你自己那一格同一道閘：
 * 解說頁演過之前不印，100×44 與 80×44 各畫一次。
 *
 * 這一檔不呼叫 enableAuto()：它讀的是 header() / statusStrip() 的回傳值
 * 與 fx 的回傳字串，不靠 term.mjs 把畫面印出來。
 */

const U = await import('../../src/core/util.mjs');
const { strip } = U;
const T = await import('../../src/core/term.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { alignShown, readinessShown } = await import('../../src/derive.mjs');
const { effect } = await import('../../src/events.mjs');
const { checkAlignUnlock } = await import('../../src/safety.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { sources: SOURCES } = await allFxSources();

/* 兩個尺寸的儀表板全文 —— 一格藏起來要兩邊一起藏，不然事件頁還看得到。 */
const view = (state) => [...header(state), ...statusStrip(state)].map(strip).join('\n');
const dash = async (over) => view(await makeState(over));

describe('就緒度跟「對齊研究」同一季出現', () => {
  test('閘門的門檻跟選單的 unlock 是同一條', async () => {
    const act = ACTIONS.find((a) => a.id === 'align');
    assert.ok(act && act.unlock, 'actions.mjs 找不到 align 或它沒有 unlock');
    const bad = [];
    for (let cap = 0; cap <= 100; cap += 2) {
      const state = await makeState({ cap });
      const shown = readinessShown(state);
      const open = act.unlock(state);
      if (shown !== open) bad.push(`cap ${cap}：儀表板 ${shown}，選單 ${open}`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('解鎖之前，兩個尺寸都看不到「就緒」', async () => {
    const bad = [];
    for (const cap of [0, 4, 9.9]) {
      if ((await dash({ cap, alignSeen: true })).includes('就緒')) bad.push(`cap ${cap} 還看得到`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('解鎖起，兩個尺寸都看得到', async () => {
    const bad = [];
    for (const cap of [10, 40, 92]) {
      if (!(await dash({ cap, alignSeen: true })).includes('就緒')) bad.push(`cap ${cap} 少了`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

describe('對齊那一格等解說頁演完才出現', () => {
  test('那一頁演完的同一季，那一格就在了', async () => {
    T.setNoPause(true);
    const state = await makeState({ cap: 12 });
    assert.ok(!view(state).includes('對齊'), '那一頁還沒演，那一格就先畫了');
    T.capBegin();
    await checkAlignUnlock(state);
    const drew = T.capEnd(null);
    assert.ok(drew.length > 0, 'cap 12 應該要演那一頁 —— 下面那一條比對不到東西');
    assert.ok(view(state).includes('對齊'), '那一頁演完了，那一格還是空的');
  });

  test('接的是那一頁自己的那一次，不是等級', async () => {
    const bad = [];
    for (const cap of [4, 12, 40, 92]) {
      const state = await makeState({ cap });
      if (alignShown(state)) bad.push(`cap ${cap}：那一頁沒演過就畫了`);
      state.alignSeen = true;
      if (!alignShown(state)) bad.push(`cap ${cap}：那一頁演過了還是不畫`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('演完之後掉回低能力，那一格不會再消失', async () => {
    assert.ok((await dash({ cap: 4, alignSeen: true })).includes('對齊'), '那一頁演過、能力掉回 4，儀表板該還有對齊那一格，實際不見了');
  });
});

describe('藏的是一格，不是一整行', () => {
  test('兩個閘門都還沒開的季度，別的欄位一個都不少', async () => {
    const bad = [];
    for (const cap of [0, 4, 9.9]) {
      const text = await dash({ cap });
      for (const k of ['能力', '民意', '資金', '公眾信任']) {
        if (!text.includes(k)) bad.push(`cap ${cap} 少了「${k}」`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('兩個閘門各開各的 —— 一個開了不會把另一個帶出來', async () => {
    const ready = await dash({ cap: 12 });
    assert.ok(ready.includes('就緒'), '選單開了，就緒沒出現');
    assert.ok(!ready.includes('對齊'), '選單開了就順便把對齊帶出來了');

    const seen = await dash({ cap: 4, alignSeen: true });
    assert.ok(seen.includes('對齊'), '那一頁演完了，對齊沒出現');
    assert.ok(!seen.includes('就緒'), '那一頁演完了就順便把就緒帶出來了');
  });
});

/* 結算句裡「對齊 +1.1」那一段。字元類裡的 - 放第一個，不然那是一整段範圍。 */
const ALIGN_CLAIM = /對齊\s*[-+−]/;

/** 跑一支 fx，閘門由 seen 決定。固定種子，兩次跑的是同一串亂數。 */
async function runDecl(fx, seen) {
  const state = await makeState({ cap: 50, money: 5e4, trust: 60, reg: 45,
                                  debt: 30, talent: 40, align: 45, alignSeen: seen });
  state.log = [];
  U.seedRng(7);
  let ret;
  try { ret = fx(state, {}); } finally { U.unseedRng(); }
  return { state, txt: strip([typeof ret === 'string' ? ret : '', ...state.log].join('\n')) };
}

/* 拿來逐位元比的那一份：摘要與閘門本身不算 state。 */
function bare(state) {
  const copy = JSON.parse(JSON.stringify(state));
  delete copy.log;
  delete copy.alignSeen;
  return JSON.stringify(copy);
}

describe('那一頁之前，結算句不印對齊的加減', () => {
  const decl = { align: +2, trust: +5 };

  test('句子裡沒有對齊，state.align 照樣動', async () => {
    const state = await makeState({ cap: 12, align: 6 });
    const before = state.align;
    const txt = effect(decl)(state, {});
    assert.ok(state.align - before > 0.5, `對齊沒有動：${before} → ${state.align}`);
    assert.doesNotMatch(txt, ALIGN_CLAIM, `結算句還是印了對齊：${txt}`);
    assert.match(txt, /公眾信任 \+5/, `同一句裡別的欄位被一起吃掉了：${txt}`);
  });

  test('那一頁演完之後照原樣印', async () => {
    const state = await makeState({ cap: 12, align: 6, alignSeen: true });
    const txt = effect(decl)(state, {});
    assert.match(txt, ALIGN_CLAIM, `那一頁演完了，結算句還是不印：${txt}`);
  });

  test('不印的只有字，數值照算 —— 整批內容池兩邊逐位元相同', async () => {
    const bad = [];
    let checked = 0;
    for (const { where, fx } of SOURCES) {
      if (!fx.decl || !('align' in fx.decl)) continue;
      checked++;
      const off = await runDecl(fx, false);
      const on = await runDecl(fx, true);
      if (bare(off.state) !== bare(on.state)) bad.push(`${where}：閘門動到了 state`);
      else if (ALIGN_CLAIM.test(off.txt)) bad.push(`${where}：關著還是印了對齊`);
      else if (!off.txt.trim()) bad.push(`${where}：拿掉對齊之後整句是空的`);
      else if (!ALIGN_CLAIM.test(on.txt)) bad.push(`${where}：開著也沒印對齊`);
    }
    assert.ok(checked >= 90, `只掃到 ${checked} 則宣告式效果，探針八成壞了`);
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

/* ── 對手那幾行 ── */

const { rivalPages } = await import('../../src/rivals.mjs');
const RIVAL_NAMES = ['Heliacal Dynamics', '長明智算', 'Antecessor Labs', 'Signatory Research'];
/* 在 cols × rows 的終端畫：儀表板完整清單裡活著的對手那幾行、對手頁裡每一家能力那一行（縮排四格）。畫完還原終端大小 */
function rivalRowsAt(cols, rows, state) {
  const was = { COLS: process.env.COLS, ROWS: process.env.ROWS };
  fixTerm(cols, rows);
  U.syncW();
  try {
    const shown = header(state).map((line) => strip(line))
      .filter((line) => RIVAL_NAMES.some((one) => line.includes(one)) && !line.includes('已解散'));
    const ability = rivalPages(state).flat().map((line) => strip(line)).filter((line) => /^ {4}能力 /.test(line));
    return { shown, ability };
  } finally {
    for (const [key, value] of Object.entries(was)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    U.syncW();
  }
}

test('對齊的解說頁演過之前，對手那幾行與對手頁的能力那一行不印對齊', async () => {
  for (const [cols, rows] of [[100, 44], [80, 44]]) {
    for (const [cap, alignSeen, riskSeen] of [[12, false, false], [12, true, false], [25, true, false], [25, true, true], [17, true, true]]) {
      const { shown, ability } = rivalRowsAt(cols, rows, await makeState({ cap, alignSeen, riskSeen }));
      const where = `${cols}×${rows} 能力 ${cap}${alignSeen ? '・對齊頁演過' : ''}${riskSeen ? '・揭露頁演過' : ''}`;
      assert.equal(shown.length, 4, where + '：儀表板完整的對手清單該是四家各一行，實際 ' + shown.length + ' 行，探針壞了');
      assert.equal(ability.length, 4, where + '：對手頁該有四家各一行「能力」，實際 ' + ability.length + ' 行，探針壞了');
      for (const row of [...shown, ...ability]) {
        assert.equal(row.includes('對齊'), alignSeen, where + '：' + (alignSeen
          ? '對齊的解說頁演過了，對手那一行該印對齊，實際是「' : '對齊的解說頁還沒演，對手那一行不該印對齊，實際是「') + row.trim() + '」');
      }
    }
  }
});
