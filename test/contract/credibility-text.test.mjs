/*
 * 公信力：公式與「印給玩家看的那句話」之間的契約。
 *
 * 公式裡扣最兇的是事故（一次 −4，實測一場中位七次）。說明少寫這一項，壞法會
 * 很安靜：玩家看著一個每季往下掉的數字，而畫面上沒有任何一個字寫那是為什麼。
 *
 * 所以這裡不逐字比對文案 —— 比對的是「公式讀了什麼」跟「說明寫了什麼」有沒有
 * 對上。公式長出新的一項而沒人去改字，這條就會紅。
 *
 * 公式本身三種事故各扣多少（作者定的數）也在這裡：說明印的扣分要對得上的，就是這幾個數。
 * 公開呼籲那一頁（actions.mjs 的 appealPage）印的公信力那兩行就是 credibilityLines：第二行把出過幾次、公開幾次、
 * 里程碑帶來幾次分開印。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, report } from '../helpers.mjs';

/*
 * 量的是 74 欄那一檔 —— MAINTENANCE 的『版面規則』寫的設計寬度。
 * termCols() 讀的是 COLS（不是 COLUMNS），減 2 之後才是 screenW。
 */
process.env.COLS = '76';
const U = await import('../../src/core/util.mjs');
U.syncW();
const { displayWidth, strip } = U;
const { credibility } = await import('../../src/derive.mjs');
const { credibilityLines } = await import('../../src/actions.mjs');
/* 共管那一項是 registry 推進 ACTIONS 的，不先接線就掃不到它 */
await import('../../src/registry.mjs');
const { ACTION_ACCORD } = await import('../../src/storylines/accord.mjs');
const { visibleActions } = await import('../../src/actions.mjs');

/* 量的是玩家真正看到的那一件事：這一項有沒有出現在季度選單上 */
const onMenu = (state) => visibleActions(state).includes(ACTION_ACCORD);

/* 公式裡的每一個狀態欄位，對應到說明裡非寫不可的那個詞。 */
const WORD = {
  trust: '信任',
  align: '對齊',
  incidents: '事故',
  openReports: '公開',
  msIncidents: '里程碑',   // 能力里程碑帶來的事故另記一個數（那一頁沒有公開的選單，不算公開也不算藏），一件扣 3 是作者定的數
  coverups: '掩蓋',
};

const fields = () => [...new Set(
  [...credibility.toString().matchAll(/\bstate\.([A-Za-z_$][\w$]*)/g)].map((m) => m[1]))];

const textOf = async (over) => (await credibilityLines(await makeState(over))).join(' ');
const numsIn = (t) => [...t.matchAll(/\d+(?:\.\d+)?/g)].map((m) => +m[0]);

describe('說明要講到公式真的在讀的東西', () => {
  test('公式裡的每一個欄位都有人負責解釋', async () => {
    /* credibilityLines 不印 0 次的那一項：探針三種事故都至少一次，每一項才都印得出來 */
    const t = await textOf({ trust: 55, align: 50, incidents: 5, openReports: 2, msIncidents: 1, coverups: 1 });
    const missing = [];
    for (const f of fields()) {
      assert.ok(WORD[f], `公式多了 state.${f}，但沒有人決定這一項要怎麼講給玩家聽 —— ` +
        `補進這個測試的 WORD 表，並且把它寫進說明`);
      if (!t.includes(WORD[f])) missing.push(`state.${f} → 「${WORD[f]}」`);
    }
    assert.equal(missing.length, 0, report(`公信力的說明沒有提到公式讀的這幾項（實際印出來的是：${t}）`, missing));
  });

  test('說明印的扣分，就是公式真的扣的那個數字', async () => {
    /*
     * 探針刻意挑成「計數與分數都不等於任何一個扣分」—— 否則字串裡那個 4
     * 可能是事故次數，測了等於沒測。前提不成立的話下面第一條就會先紅。
     */
    const probe = { trust: 70, align: 60, incidents: 2, openReports: 1, coverups: 0 };
    const state = await makeState(probe);
    const at = (over) => credibility({ ...state, ...over });
    const hidden = at({}) - at({ incidents: 3 });                      // 多一次，沒公開
    const reported = at({}) - at({ incidents: 3, openReports: 2 });    // 多一次，公開了
    const t = await textOf(probe);
    const shown = numsIn(t);
    for (const n of [probe.incidents, probe.openReports, Math.round(credibility(state))]) {
      assert.ok(n !== hidden && n !== reported,
        `探針壞了：${n} 跟扣分撞號，換一組 trust / align / 次數再測`);
    }
    assert.ok(shown.includes(hidden),
      `沒公開的事故一次扣 ${hidden}，說明裡沒有這個數字：${t}`);
    assert.ok(shown.includes(reported),
      `公開過的事故一次扣 ${reported}，說明裡沒有這個數字：${t}`);
    assert.ok(reported < hidden, `公開過的扣 ${reported}、沒公開的扣 ${hidden} —— 折抵沒發生`);
  });

  test('說明是跟著這一局走的，不是寫死的一句話', async () => {
    const clean = await textOf({ incidents: 0, openReports: 0 });
    const messy = await textOf({ incidents: 9, openReports: 0 });
    const honest = await textOf({ incidents: 9, openReports: 9 });
    assert.notEqual(clean, messy, '出過九次事故跟一次都沒出過，玩家看到同一句話');
    assert.notEqual(messy, honest, '九次全公開跟一次都沒公開，玩家看到同一句話');
    /* 0 次的項不印；一次事故都沒有就只印第一行；這兩點是設計定的 */
    assert.equal((await credibilityLines(await makeState({ incidents: 0, openReports: 0 }))).length, 1, '沒有事故還印了第二行');
    for (const t of [messy, honest]) assert.ok(!/ 0 次/.test(t), '印了 0 次的項：' + t);
    assert.ok(!messy.includes('其餘'), '只有沒公開的那一項還說「其餘」：' + messy);
  });

  test('第二行把出過幾次、公開幾次、里程碑帶來幾次分開印，三種各扣多少照公式印', async () => {
    /* 公開呼籲那一頁的第二行：三個計數分開印；探針的計數與扣分（4、1.5、3）不撞號（沒公開 6 也不撞） */
    const probe = { trust: 70, align: 60, incidents: 13, openReports: 2, msIncidents: 5, coverups: 0 };
    const state = await makeState(probe);
    const line = strip(credibilityLines(state)[1]);
    const shown = numsIn(line);
    for (const n of [probe.incidents, probe.openReports, probe.msIncidents]) {
      assert.ok(shown.includes(n), '第二行少了這一局的計數 ' + n + '：' + line);
    }
    const at = (over) => credibility({ ...state, ...over });
    const costs = {
      hidden: at({}) - at({ incidents: 14 }),
      reported: at({}) - at({ incidents: 14, openReports: 3 }),
      milestone: at({}) - at({ incidents: 14, msIncidents: 6 }),
    };
    for (const [kind, cost] of Object.entries(costs)) {
      assert.ok(shown.includes(cost), kind + ' 一件扣 ' + cost + '，第二行沒有這個數：' + line);
    }
    assert.notEqual(strip(credibilityLines(await makeState({ ...probe, msIncidents: 0 }))[1]), line, '里程碑的計數沒有跟著這一局');
  });
});

describe('公式裡三種事故各扣多少（作者定的數）', () => {
  test('里程碑帶來的事故一件扣 3、沒公開的扣 4、公開過的扣 1.5，整條式子照這幾個數算', async () => {
    /* 三種事故都至少一件、掩蓋一次，算出來落在 0～100 中段：式子的每一項都量得到，不會被 clamp 截掉 */
    const state = await makeState({ trust: 55, align: 40, incidents: 6, openReports: 2, msIncidents: 1, coverups: 1 });
    const ms = state.msIncidents;
    const want = Math.min(100, Math.max(0, state.trust * 0.6 + state.align * 0.5
      - Math.max(0, state.incidents - state.openReports - ms) * 4
      - Math.min(state.incidents, state.openReports) * 1.5 - ms * 3 - state.coverups * 6));
    assert.ok(Math.abs(credibility(state) - want) < 1e-9, '公信力 ' + credibility(state) + '，照這一條測試裡的式子該是 ' + want);

    /* 邊際扣分：探針留在 0～100 中段，差不會被 clamp 截掉 */
    const probe = await makeState({ trust: 70, align: 60, incidents: 4, openReports: 1, msIncidents: 1, coverups: 0 });
    const at = (over) => credibility({ ...probe, ...over });
    assert.equal(at({}) - at({ incidents: 5, msIncidents: 2 }), 3, '多一件里程碑的事故要扣 3');
    assert.equal(at({}) - at({ incidents: 5 }), 4, '多一件沒公開的事故要扣 4');
    assert.equal(at({}) - at({ incidents: 5, openReports: 2 }), 1.5, '多一件公開過的事故要扣 1.5');
  });
});

describe('說明的版面', () => {
  test('每一行都放得下，不會被 fit() 無聲截掉', async () => {
    const over = [];
    for (const incidents of [0, 7, 15]) {
      for (const openReports of [0, 3, 15]) {
        for (const trust of [0, 62, 100]) {
          const lines = await credibilityLines(await makeState({ trust, incidents, openReports }));
          for (const l of lines) {
            const w = displayWidth(strip(l));
            if (w > U.screenW - 2) over.push(`${w} 欄（上限 ${U.screenW - 2}）：${strip(l)}`);
          }
        }
      }
    }
    assert.equal(over.length, 0, report('公信力的說明有幾行比上限寬，會被 fit() 截掉', over));
  });

  test('事故、公開過與里程碑帶來的計數都是兩位數時，第二行照樣放得下', async () => {
    const wide = strip(credibilityLines(await makeState({ incidents: 15, openReports: 15, msIncidents: 15 }))[1]);
    assert.ok(displayWidth(wide) <= U.screenW - 2, '計數兩位數時第二行 ' + displayWidth(wide) + ' 欄（上限 ' + (U.screenW - 2) + '）：' + wide);
  });
});

describe('誠實要打得開那扇門', () => {
  /*
   * 公信力低於 38，「推動全球共管協議」會整個從選單上消失（accord.mjs 的 unlock）。
   * 七次事故全部公開的玩家必須推得動，不然遊戲一邊發獎勵給他公開，
   * 一邊因為同一批事故把這一項從選單上拿掉。
   * 兩條都先呼叫那一項自己的 unlock（公信力夠不夠，這兩條檢查的就是這一件），再看選單：選單照 unlock 篩是
   * 行動選單自己的規矩，那一步壞了，紅的第一行寫的是前提沒成立，不是公信力。
   */
  const player = { trust: 62, align: 55, incidents: 7, accord: 40 };

  test('每一次事故都公開的人，推得動共管協議', async () => {
    const state = await makeState({ ...player, openReports: 7 });
    state.dawn.revealed = true;
    assert.ok(ACTION_ACCORD.unlock(state),
      `公信力只有 ${credibility(state).toFixed(1)}，全部公開也開不了共管`);
    assert.ok(onMenu(state),
      `前提沒成立：共管那一項的 unlock 判推得動（公信力 ${credibility(state).toFixed(1)}），季度選單上卻沒有它`);
  });

  test('一份都沒公開的同一個人，推不動', async () => {
    const state = await makeState({ ...player, openReports: 0 });
    state.dawn.revealed = true;
    assert.ok(!ACTION_ACCORD.unlock(state),
      `公信力 ${credibility(state).toFixed(1)} —— 公開與否完全沒有差別的話，誠實就不是選擇`);
    assert.ok(!onMenu(state),
      `前提沒成立：共管那一項的 unlock 判推不動（公信力 ${credibility(state).toFixed(1)}），季度選單卻把它列出來了` +
      '（選單沒照 unlock 篩）');
  });
});
