import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 風險組（風險／安全債／落差）的 L2 門檻。
 *
 * 事故率的斷崖在 L2：L0 0%、L1 3%、L2 67%。所以那三個數字在 L2 之前
 * 不上儀表板、累積只算一半，跨過去的那一季一次攤開。
 *
 * 這一檔檢查四件會安靜壞掉的事：
 *   1. 版面 —— 風險那一欄整欄拿掉，不可以把同一行的民意一起帶走；
 *             44 列以上的終端畫完整的對手清單，對手那幾行的落差跟著同一道閘（80×44、100×44 也量），
 *             對手頁每一家能力那一行也是；30 列擠成一行的對手清單，落差上畫面之前名字不帶落差的顏色
 *   2. 帳  —— 砍半只碰「增加」那一側，扣除（紅隊、安全鏈）照原樣算
 *   3. 單向 —— 攤開之後能力掉回 L2 以下，兩欄不可以又消失、帳不可以又砍半：
 *             那一頁寫的是「從今天起常駐」與「從現在起全額」
 *   4. 旗標 —— 攤開那一頁一場只出現一次，掉回去再爬回來也不行；那一頁寫儀表板多了什麼的那一句與小標不寫「數字」
 *             （安全債在儀表板上只印會變色的三個字）
 *
 * 這一檔不呼叫 enableAuto()：AUTO 下 term.mjs 的 out() 是空操作，
 * 畫面一行都收不到，測試會安靜地通過（見 screen-money.test.mjs 的同一段）。
 *
 * 沒有測試檢查的：行動選單的游標記憶（select 的 opts.start）。
 * 它只在互動模式下有效，而互動模式要真的鍵盤事件。
 */

const { strip } = await import('../../src/core/util.mjs');
const T = await import('../../src/core/term.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { settleDebt } = await import('../../src/derive.mjs');
const { checkRiskReveal, riskRevealPage } = await import('../../src/safety.mjs');

/* 儀表板兩個尺寸的全文 —— 兩邊都要照同一條門檻走。
   alignSeen 開著：對齊那一格有自己的閘門（align-reveal），這裡量的不是它。
   size（[欄, 列]）給了就在那個終端尺寸畫、畫完還原：沒給的時候不到 42 列，對手那幾行擠成一行（不印落差） */
async function dash(cap, riskSeen = false, size = null) {
  const state = await makeState({ cap, alignSeen: true });
  state.riskSeen = riskSeen;
  const draw = () => [...header(state), ...statusStrip(state)].map(strip).join('\n');
  if (!size) return draw();
  const was = { COLS: process.env.COLS, ROWS: process.env.ROWS };
  fixTerm(...size);
  try { return draw(); } finally {
    for (const [key, value] of Object.entries(was)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

describe('風險與落差在 L2 之前不出現在儀表板上', () => {
  test('L0 / L1 兩個都看不到（預設終端與 80×44、100×44 的完整對手清單）', async () => {
    const bad = [];
    for (const size of [null, [80, 44], [100, 44]]) {
      for (const cap of [5, 12, 19.9]) {
        const text = await dash(cap, false, size);
        const where = size ? size.join('×') + ' ' : '';
        for (const k of ['風險', '落差']) if (text.includes(k)) bad.push(`${where}cap ${cap} 還看得到「${k}」`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('L2 起兩個都回來', async () => {
    const bad = [];
    for (const cap of [20, 40, 88]) {
      const text = await dash(cap);
      for (const k of ['風險', '落差']) if (!text.includes(k)) bad.push(`cap ${cap} 少了「${k}」`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('拿掉的是一欄，不是一整行 —— 同一行的民意照樣在', async () => {
    const bad = [];
    for (const cap of [5, 12, 19.9]) {
      const text = await dash(cap);
      for (const k of ['民意', '能力', '對齊']) if (!text.includes(k)) bad.push(`cap ${cap} 少了「${k}」`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

describe('安全債在 L2 之前只累積一半', () => {
  test('L1：淨增砍半，淨減照原樣', async () => {
    const up = await makeState({ cap: 15, debt: 10 });
    up.debt = 30;
    assert.equal(settleDebt(up, 10), 20, 'L1 的淨增 +20 應該只有 +10 進帳');

    const down = await makeState({ cap: 15, debt: 30 });
    down.debt = 12;
    assert.equal(settleDebt(down, 30), 12, '扣除不打折 —— 紅隊與安全鏈照原樣算');
  });

  test('L2 起原樣入帳', async () => {
    const state = await makeState({ cap: 20, debt: 10 });
    state.debt = 30;
    assert.equal(settleDebt(state, 10), 30, 'L2 的淨增 +20 該全額進帳（10 → 30）');
  });
});

describe('攤開是單向的 —— 能力掉回 L2 以下也收不回去', () => {
  test('兩欄留在儀表板上', async () => {
    const bad = [];
    for (const k of ['風險', '落差']) if (!(await dash(17.4, true)).includes(k)) bad.push('少了「' + k + '」');
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('帳不再砍半', async () => {
    const state = await makeState({ cap: 17.4, debt: 10 });
    state.riskSeen = true;
    state.debt = 30;
    assert.equal(settleDebt(state, 10), 30, '攤開過、能力掉回 17.4 的局，淨增 +20 該全額進帳（10 → 30），不再砍半');
  });
});

describe('攤開那一頁一場只出現一次', () => {
  test('L2 之前不畫、跨過去畫一次、之後不再畫', async () => {
    T.setNoPause(true);
    const state = await makeState({ cap: 15 });
    const draw = async () => { T.capBegin(); await checkRiskReveal(state); return T.capEnd(null); };

    assert.equal((await draw()).length, 0, 'L2 之前就攤開了');
    assert.equal(state.riskSeen, false, '能力 15（L2 之前）沒畫那一頁，riskSeen 該還是 false');

    state.cap = 24;
    const lines = await draw();
    assert.ok(lines.length > 0, '跨進 L2 那一季沒有攤開');
    const text = lines.map(strip).join('\n');
    for (const k of ['落差', '安全債', '風險']) {
      assert.ok(text.includes(k), `攤開的那一頁沒有寫到「${k}」：\n${text}`);
    }
    /* 寫儀表板多了什麼的那一句與那一頁的小標不寫「數字」：安全債在儀表板上是會變色的三個字，不是一個數 */
    for (const line of text.split('\n').filter((one) => one.includes('儀表板'))) {
      assert.ok(!line.includes('數字'), `那一頁寫儀表板的那一句還在寫數字：${line}`);
    }
    const kicker = riskRevealPage(state).kicker;
    assert.ok(text.includes(kicker), `那一頁沒有印小標：${kicker}`);
    assert.ok(!kicker.includes('數字'), `那一頁的小標還在寫數字：${kicker}`);
    assert.equal(state.riskSeen, true, '跨進 L2、畫了那一頁之後，riskSeen 該記成 true');

    assert.equal((await draw()).length, 0, '同一場攤開了第二次');
    state.cap = 19;
    assert.equal((await draw()).length, 0, '掉回 L2 以下又攤開了一次');
    state.cap = 20.4;
    assert.equal((await draw()).length, 0, '爬回 L2 又攤開了一次');
  });
});

/* ── 對手那幾行的落差 ── */

const { C, syncW } = await import('../../src/core/util.mjs');
const { rivalPages } = await import('../../src/rivals.mjs');
const RIVAL_NAMES = ['Heliacal Dynamics', '長明智算', 'Antecessor Labs', 'Signatory Research'];
const ESC = String.fromCharCode(27);
/* 在 cols × rows 的終端畫儀表板（含色碼）與對手頁；畫完還原終端大小 */
function drawAt(cols, rows, state) {
  const was = { COLS: process.env.COLS, ROWS: process.env.ROWS };
  fixTerm(cols, rows);
  syncW();
  try {
    return { dash: header(state), pages: rivalPages(state).flat() };
  } finally {
    for (const [key, value] of Object.entries(was)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    syncW();
  }
}
/* 色碼 → 顏色名（亮暗不分） */
const HUES = [['紅', C.Red, C.red], ['黃', C.Yel, C.yel], ['綠', C.Grn, C.grn]];
const hueOf = (code) => (HUES.find(([, ...codes]) => codes.includes(code)) || ['（沒有顏色）'])[0];
/* 那一段字前面最後一個色碼；沒有回空字串 */
function codeBefore(line, mark) {
  const at = line.indexOf(mark);
  const from = at < 0 ? -1 : line.lastIndexOf(ESC, at);
  return from < 0 ? '' : line.slice(from, line.indexOf('m', from) + 1);
}

test('能力到 L2 之前，對手那幾行與對手頁的能力那一行不印落差', async () => {
  for (const [cols, rows] of [[100, 44], [80, 44]]) {
    for (const [cap, alignSeen, riskSeen, wantGap] of [
      [12, false, false, false], [12, true, false, false], [25, true, false, true], [25, true, true, true], [17, true, true, true]]) {
      const { dash, pages } = drawAt(cols, rows, await makeState({ cap, alignSeen, riskSeen }));
      const where = `${cols}×${rows} 能力 ${cap}${alignSeen ? '・對齊頁演過' : ''}${riskSeen ? '・揭露頁演過' : ''}`;
      const shown = dash.map((line) => strip(line)).filter((line) => RIVAL_NAMES.some((one) => line.includes(one)) && !line.includes('已解散'));
      const ability = pages.map((line) => strip(line)).filter((line) => /^ {4}能力 /.test(line));
      assert.equal(shown.length, 4, where + '：儀表板完整的對手清單該是四家各一行，實際 ' + shown.length + ' 行，探針壞了');
      assert.equal(ability.length, 4, where + '：對手頁該有四家各一行「能力」，實際 ' + ability.length + ' 行，探針壞了');
      for (const row of [...shown, ...ability]) {
        assert.equal(row.includes('落差'), wantGap, where + '：' + (wantGap
          ? '落差已經上畫面，對手那一行該印落差，實際是「' : '能力還沒到 L2、揭露頁也沒演，對手那一行不該印落差，實際是「') + row.trim() + '」');
      }
    }
  }
});

test('30 列擠成一行的對手清單：落差上畫面之前，名字不帶落差的顏色', async () => {
  for (const [cap, riskSeen, tinted] of [[12, false, false], [25, false, true], [17, true, true]]) {
    const state = await makeState({ cap, alignSeen: true, riskSeen });
    const rival = state.rivals.find((one) => one.key === 'helion');
    [rival.cap, rival.align] = [40, 10];
    const line = drawAt(100, 30, state).dash.find((one) => strip(one).startsWith('  對手 '));
    assert.ok(line, `能力 ${cap}：30 列的儀表板該有一行「  對手 」開頭的清單，實際沒有，探針壞了`);
    const hue = hueOf(codeBefore(line, 'Heliacal'));
    assert.equal(hue !== '（沒有顏色）', tinted, `能力 ${cap}${riskSeen ? '・揭露頁演過' : ''}：` + (tinted
      ? `落差已經上畫面，擠成一行的 Heliacal（落差 30）該帶落差的顏色，實際「${hue}」`
      : `落差還沒上畫面，擠成一行的 Heliacal 不該帶落差的顏色，實際是「${hue}」`));
    if (tinted) assert.equal(hue, '紅', `能力 ${cap}：擠成一行的 Heliacal 落差 30，該是紅的，實際是「${hue}」`);
  }
});
