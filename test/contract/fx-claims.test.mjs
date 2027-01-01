import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { allFxSources, makeState, runFx, claimsOf } from '../helpers.mjs';

/*
 * 「結算那一行寫的，要等於實際發生的事。」
 *
 * 每一個效果都有兩份表述：一份是 fx 真正改的 state，一份是印在結算與時間線上
 * 的那句話。兩份會漂開，而且漂開之後不會有任何錯誤訊息 ——
 * 玩家看到「全球監管 +20」，帳上只動了 11。
 *
 * 所以這裡不逐筆硬編期望值，而是掃過每一個 fx：把它跑在一個乾淨的狀態上，
 * 比對「字串裡寫的數字」與「state 的實際差」。新增的內容會自動納入檢查。
 *
 * 只檢查「結算句寫到的欄位」。沒寫進字串的副作用（board、incidents、mood）
 * 是刻意不宣告的，不在這條的範圍裡 —— 那是編輯選擇，不是錯誤。
 *
 * 選單上那一行（hint）另有一條（FX5）：四家對手的交易選項，fx 動到信任、對齊、安全債、
 * 人才、資金的哪一欄，hint 都要提到那一欄的名字，不提的那一欄寫進那一項的 silent，當成明寫的編輯選擇；
 * silent 裡每一欄都要真的有動（死的也紅）。長明用 deal 的那七項，hint 逐字由 picked-words.test.mjs 的 PW1 檢查
 * （第三級那一項 PW1 只比灰字那一段，綠字的結盟字由 trades.test.mjs 比），沒提的照樣寫 silent。
 *
 * 走 gainDecay 的那一筆也一樣：寫的必須是玩家真的拿到的那個數字，
 * 不可以印名目值再用一句註記去補救。宣告式的 fx 天生如此（帳是量出來的），
 * 手寫的要自己算好再印（historics 那幾則的 round1(capGain) 就是）。
 *
 * 掃描的底座（池子表、harvest、runFx、claimsOf）在 test/helpers.mjs。
 */
const { sources: SOURCES, missing } = await allFxSources();

/* 容差：擲骰與 tempoAt 整形會讓實際值差個百分之幾。 */
const matches = (claim, actual) => Math.abs(actual - claim) <= Math.max(0.05, Math.abs(claim) * 0.05);

describe('結算句寫的數字，要等於 fx 實際改的量', () => {
  test('內容池都找得到', () => {
    assert.deepEqual(missing, [],
      '這些池子沒有匯出，掃描會安靜地跳過它們：\n  ' + missing.join('\n  '));
  });

  test('掃過每一個 fx', async () => {
    const bad = [];
    let checked = 0;
    for (const src of SOURCES) {
      const { txt, delta } = await runFx(src.fx);
      for (const c of claimsOf(txt)) {
        checked++;
        if (!matches(c.value, delta[c.key])) {
          bad.push(`${src.where}：寫「${c.label} ${c.value > 0 ? '+' : ''}${c.value}」，`
            + `實際 ${Number(delta[c.key].toFixed(4))}`);
        }
      }
    }
    assert.ok(checked >= 2300, `只掃到 ${checked} 個「欄位 ±數字」，探針八成壞了`);
    assert.deepEqual(bad, [],
      '結算那一行是玩家唯一看得到的帳：\n  ' + bad.join('\n  '));
  });

  test('每一個 fx 的結算句都至少寫了一個欄位加減多少', async () => {
    const { MILESTONES } = await import('../../src/milestones.mjs');
    const { PUBLIC_EVENTS, STAGE_EVENTS } = await import('../../src/opinion.mjs');
    const core = [
      ...MILESTONES.flatMap((m) => ['good', 'bad'].map((k) => ({ where: `里程碑 ${m.key}/${k}`, fx: m[k].fx }))),
      ...PUBLIC_EVENTS.map((e, i) => ({ where: `輿論事件 #${i}「${e.t}」`, fx: e.fx })),
      ...STAGE_EVENTS.map((e, i) => (e ? { where: `公司地位 #${i}「${e.t}」`, fx: e.fx } : null)).filter(Boolean),
    ];
    const silent = [];
    for (const src of core) {
      const { txt } = await runFx(src.fx);
      if (!claimsOf(txt).length) silent.push(src.where);
    }
    assert.deepEqual(silent, [], silent.join('、'));
  });

  test('會翻旗標的里程碑，good 與 bad 的結算句都要寫「解鎖」', async () => {
    /*
     * checkMilestones 的 `if (milestone.flag) state[milestone.flag] = true` 不分好壞無條件執行。
     * 只有 good 那條寫「並解鎖……」的話，走到壞結局的玩家會在接下來幾十季
     * 被一個他不知道存在的常駐效果影響。
     */
    const { MILESTONES } = await import('../../src/milestones.mjs');
    const bad = [];
    for (const m of MILESTONES.filter((x) => x.flag)) {
      for (const k of ['good', 'bad']) {
        const { txt } = await runFx(m[k].fx);
        if (!/解鎖/.test(txt)) bad.push(`里程碑 ${m.key}/${k} 翻了 ${m.flag}，結算句卻沒有寫「解鎖」`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

describe('交易選項的說明寫出它動到的欄位', () => {
  test('FX5 四家對手的交易：fx 動到的信任、對齊、安全債、人才、資金，hint 都提到，或那一項的 silent 列了它', async () => {
    const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
    const { FIELDS } = await import('../../src/events.mjs');
    const { strip } = await import('../../src/core/util.mjs');
    const FIVE = ['trust', 'align', 'debt', 'talent', 'money'];
    /* 那一欄在 hint 上的名字：FIELDS 的 label；選單那一行地方小，信任寫「信任」、資金寫金額（$） */
    const NAMES = Object.assign(Object.create(null), {
      trust: [FIELDS.trust.label, '信任'], align: [FIELDS.align.label], debt: [FIELDS.debt.label],
      talent: [FIELDS.talent.label], money: [FIELDS.money.label, '$'],
    });
    /* 跟 trades.test.mjs 同一個探針：四家的 agg、care、能力放在同一個起點 */
    const probe = async (over) => {
      const state = await makeState({ cap: 40, alignSeen: true, ...over });
      for (const rival of state.rivals) { rival.agg = 1.0; rival.care = 0.8; rival.cap = 20; }
      return state;
    };
    const bad = [];
    let moved = 0;
    for (const cell of [...RIVAL_EVENTS, ...RIVAL_VISITS]) {
      for (const [k, opt] of cell.opts.entries()) {
        const where = cell.id + ' 第 ' + (k + 1) + ' 項';
        const hint = strip(opt.hint || '');
        const silent = opt.silent || [];
        /* 長明有魯莽版（state.reckless 那一局換另一組）：兩版動到的欄都算 */
        const touched = new Set();
        for (const over of cell.co === 'changming' ? [{}, { reckless: true }] : [{}]) {
          const state = await probe(over);
          const before = Object.fromEntries(FIVE.map((field) => [field, state[field]]));
          opt.fx(state);
          for (const field of FIVE) if (Math.abs(state[field] - before[field]) > 1e-9) touched.add(field);
        }
        moved += touched.size;
        const said = (field) => NAMES[field].some((name) => hint.includes(name));
        for (const field of touched) {
          if (!said(field) && !silent.includes(field)) bad.push(where + '：動了' + FIELDS[field].label + '，hint 沒提、silent 也沒列（' + hint + '）');
        }
        for (const field of silent) {
          if (!FIVE.includes(field)) bad.push(where + '：silent 裡的 ' + field + ' 不是這五欄之一');
          else if (!touched.has(field)) bad.push(where + '：silent 列了' + FIELDS[field].label + '，fx 沒有動它');
          else if (said(field)) bad.push(where + '：silent 列了' + FIELDS[field].label + '，hint 卻提了');
        }
      }
    }
    assert.ok(moved >= 50, '只量到 ' + moved + ' 欄有動，探針八成壞了');
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});
