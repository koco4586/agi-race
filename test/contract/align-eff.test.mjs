import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, enableAuto, fixTerm, makeState, srcFiles } from '../helpers.mjs';

/*
 * 對齊效率：答應長明的交易是派人、給做法過去，扣的是對齊效率，不是對齊的面額。
 *
 *   AE1 掃描  src/ 的程式碼骨架（tools/classify.mjs 挖掉字串與註解）：gainDecay(state.align) 只准在 alignDecay 自己那一處
 *             （DECAY_KEPT）；直接寫 state.align 的每一處，右邊含 alignDecay(（或右邊是一個名字、它最近一次 const 宣告含
 *             alignDecay(），否則就在 FIXED 上（面額寫死的禮物、clampAll 的夾）。新寫一筆會遞減的對齊加法，
 *             寫成 alignDecay(state) 就過；寫成定值要加進 FIXED
 *   AE2 乘數  alignEff 是 1 減掉 state.alignCut、到 ALIGN_EFF_FLOOR 為止；對齊研究與 effect() 往上加、照遞減的那一種
 *             乘它，往下扣、decay: false、能力不乘
 *   AE3 長明  第二級兩項、兩次拜訪各兩項、第三級答應那一項扣 RULED 那一筆（半的那一項一半）：對齊一點不動，
 *             結算句最前面是「對齊效率 -N%」，hint 寫同一個 N；四筆全答應停在下限（RULED.L3 是 0 的時候第三級照付
 *             對齊的面額 -9、效率不動，三筆全答應停在下限）；魯莽版（第二級兩項、第三級、第一次拜訪兩項）付人才、
 *             效率不動；第二次拜訪沒有魯莽版，兩版都扣。對手頁長明那一塊：效率扣過才多一行「對齊效率 NN%」
 *             接 CM_EFF_NOTE，NN 是 alignEff；沒扣過、對齊的解說頁演過之前不印；46、98 欄都不超寬
 *
 * RULED 是作者定的數：events/rival-changming.mjs 的 CM_CUT、derive.mjs 的 ALIGN_EFF_FLOOR 跟它是同一組數，
 * 三處各寫一份，改的時候三處一起改。AE2 拿它直接比 ALIGN_EFF_FLOOR，AE3 拿它比長明每一項跑完實際扣的效率。
 */
enableAuto();

const RULED = { L2: 0.1, V1: 0.06, V2: 0.04, L3: 0.18, FLOOR: 0.62 };

const D = await import('../../src/derive.mjs');
const { ALIGN_EFF_FLOOR, ALIGN_EFF_FLOOR_WORD, ALIGN_EFF_LABEL, alignDecay, alignEff, gainDecay } = D;
const { effect } = await import('../../src/events.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { CHANGMING_EVENTS, CHANGMING_VISITS } = await import('../../src/events/rival-changming.mjs');
const { CM_EFF_NOTE, rivalPages } = await import('../../src/rivals.mjs');
const { displayWidth, round0, seedRng, strip, syncW, unseedRng } = await import('../../src/core/util.mjs');

const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1e-9, what + '：' + got + '，應該是 ' + want);
const cell = (id) => [...CHANGMING_EVENTS, ...CHANGMING_VISITS].find((one) => one.id === id);
const pctOf = (x) => Math.round(x * 100);

/* gainDecay(state.align) 還留著的地方：檔 → 次數 */
const DECAY_KEPT = Object.assign(Object.create(null), {
  'derive.mjs': 1,                  // alignDecay 自己
});
/* 直接寫 state.align、右邊不是 alignDecay 算的：檔 → 處數 */
const FIXED = Object.assign(Object.create(null), {
  'derive.mjs': 1,                  // clampAll 的 Math.max(0, state.align)
  'events/followups.mjs': 1,        // 面額 +2
  'legends/legends-extra.mjs': 4,   // 面額 7～11、6～10、6～10、9～14
  'legends/legends.mjs': 1,         // 面額 10～15
  'legends/real-people.mjs': 2,     // 面額 8～13、6～10
  'storylines/reid.mjs': 1,         // 面額 16～24
  'storylines/secret.mjs': 5,       // 面額 +5、+2、+3、+6、+4
});

describe('對齊效率', () => {
  test('AE1 src/ 裡對齊的加法都走 alignDecay，沒走的只准是名單上那幾處', () => {
    const kept = Object.create(null);
    const fixed = Object.create(null);
    for (const rel of srcFiles()) {
      const { code } = classify(fs.readFileSync(path.join(SRC_DIR, rel), 'utf8'));
      const n = (code.match(/gainDecay\(\s*state\.align\s*\)/g) || []).length;
      if (n) kept[rel] = n;
      const re = /\bstate\.align\s*(\+=|-=|\*=|=(?!=))/g;
      let m;
      while ((m = re.exec(code))) {
        const rhs = code.slice(m.index + m[0].length, code.indexOf(';', m.index));
        let ok = rhs.includes('alignDecay(');
        const id = /^\s*([A-Za-z_$][\w$]*)\s*$/.exec(rhs);
        if (!ok && id) {
          const decl = new RegExp('\\b(?:const|let)\\s+' + id[1] + '\\s*=', 'g');
          let last = -1;
          let d;
          while ((d = decl.exec(code)) && d.index < m.index) last = d.index;
          ok = last >= 0 && code.slice(last, code.indexOf(';', last)).includes('alignDecay(');
        }
        if (!ok) fixed[rel] = (fixed[rel] || 0) + 1;
      }
    }
    assert.deepEqual({ ...kept }, { ...DECAY_KEPT }, 'gainDecay(state.align) 只准留在 DECAY_KEPT：會遞減的對齊加法寫 alignDecay(state)');
    assert.deepEqual({ ...fixed }, { ...FIXED }, '直接寫 state.align、右邊不是 alignDecay 的：要遞減就改寫 alignDecay(state)，定值才加進 FIXED');
    const src = fs.readFileSync(path.join(SRC_DIR, 'events.mjs'), 'utf8');
    assert.ok(src.includes("key === 'align' && add > 0 ? alignDecay(state)"), 'effect() 的 applyField 對齊往上加走 alignDecay');
  });

  test('AE2 乘數：1 減掉扣的合計、到下限為止；對齊研究與 effect() 往上加的乘它，往下扣、面額、能力不乘', async () => {
    assert.equal(ALIGN_EFF_FLOOR, RULED.FLOOR);
    const state = await makeState({ cap: 70, align: 60, alignSeen: true });
    assert.equal(alignEff(state), 1, '開局沒扣');
    near(alignDecay(state), gainDecay(60), '沒扣的時候等於 gainDecay');
    for (const cut of [0.03, 0.1, 0.2, 0.35, 0.9]) {
      state.alignCut = cut;
      near(alignEff(state), Math.max(RULED.FLOOR, 1 - cut), '扣 ' + cut);
      near(alignDecay(state), gainDecay(60) * Math.max(RULED.FLOOR, 1 - cut), '扣 ' + cut + ' 的 alignDecay');
    }
    const research = ACTIONS.find((one) => one.id === 'align');
    const gain = async (cut) => {
      const one = await makeState({ cap: 70, align: 60, alignSeen: true, money: 1e9, alignCut: cut });
      seedRng(11);
      try { research.run(one); } finally { unseedRng(); }
      return one.align - 60;
    };
    near(await gain(0.1) / await gain(0), 0.9, '對齊研究扣一成');
    near(await gain(0.9) / await gain(0), RULED.FLOOR, '對齊研究扣到下限');
    const run = async (decl, cut) => {
      const one = await makeState({ cap: 70, align: 60, alignSeen: true, alignCut: cut });
      effect(decl)(one);
      return { align: one.align - 60, cap: one.cap - 70 };
    };
    near((await run({ align: 3 }, 0.1)).align, 3 * gainDecay(60) * 0.9, 'effect() 往上加');
    near((await run({ align: -3 }, 0.1)).align, -3 * gainDecay(60), 'effect() 往下扣不乘');
    near((await run({ align: { add: 3, decay: false } }, 0.1)).align, 3, 'decay: false 不乘');
    near((await run({ cap: 3 }, 0.1)).cap, 3 * gainDecay(70), '能力不乘');
  });

  test('AE3 長明的每一項交易照作者定的數扣對齊效率，對齊的面額不動', async () => {
    const CUTS = [['cm_l2', 0, RULED.L2], ['cm_l2', 1, RULED.L2 / 2], ['cm_visit1', 0, RULED.V1], ['cm_visit1', 1, RULED.V1 / 2],
      ['cm_visit2', 0, RULED.V2], ['cm_visit2', 1, RULED.V2 / 2], ...(RULED.L3 > 0 ? [['cm_l3', 0, RULED.L3]] : [])];
    for (const [id, k, cut] of CUTS) {
      const state = await makeState({ cap: 70, align: 60, alignSeen: true });
      const opt = cell(id).opts[k];
      opt.fx(state);
      const what = id + ' 第 ' + (k + 1) + ' 項';
      near(1 - alignEff(state), cut, what + ' 扣的效率');
      near(state.align, 60, what + ' 的對齊');
    }
    if (RULED.L3 === 0) {
      const l3 = await makeState({ cap: 70, align: 60, alignSeen: true });
      cell('cm_l3').opts[0].fx(l3);
      near(l3.align, 51, '第三級照付對齊的面額 -9');
      assert.equal(alignEff(l3), 1, '第三級不扣效率');
    }
  });

  test('AE3 長明每一項的結算句與 hint，寫的是扣掉的那個百分比', async () => {
    const CUTS = [['cm_l2', 0, RULED.L2], ['cm_l2', 1, RULED.L2 / 2], ['cm_visit1', 0, RULED.V1], ['cm_visit1', 1, RULED.V1 / 2],
      ['cm_visit2', 0, RULED.V2], ['cm_visit2', 1, RULED.V2 / 2], ...(RULED.L3 > 0 ? [['cm_l3', 0, RULED.L3]] : [])];
    for (const [id, k, cut] of CUTS) {
      const state = await makeState({ cap: 70, align: 60, alignSeen: true });
      const opt = cell(id).opts[k];
      const line = strip(String(opt.fx(state)));
      const what = id + ' 第 ' + (k + 1) + ' 項';
      assert.ok(line.startsWith(ALIGN_EFF_LABEL + ' -' + pctOf(cut) + '%'), what + ' 的結算句：' + line);
      assert.ok(strip(opt.hint).includes(ALIGN_EFF_LABEL + ' −' + pctOf(cut) + '%'), what + ' 的 hint：' + opt.hint);
    }
  });

  test('AE3 對齊的解說頁演過之前，長明的結算句不印對齊效率，效率照扣', async () => {
    const CUTS = [['cm_l2', 0, RULED.L2], ['cm_l2', 1, RULED.L2 / 2], ['cm_visit1', 0, RULED.V1], ['cm_visit1', 1, RULED.V1 / 2],
      ['cm_visit2', 0, RULED.V2], ['cm_visit2', 1, RULED.V2 / 2], ...(RULED.L3 > 0 ? [['cm_l3', 0, RULED.L3]] : [])];
    for (const [id, k, cut] of CUTS) {
      const opt = cell(id).opts[k];
      const what = id + ' 第 ' + (k + 1) + ' 項';
      const early = await makeState({ cap: 70, align: 60, alignSeen: false });
      assert.ok(!strip(String(opt.fx(early) || '')).includes(ALIGN_EFF_LABEL), what + '：對齊的解說頁之前結算句不印效率');
      near(1 - alignEff(early), cut, what + '：解說頁之前照扣');
    }
  });

  test('AE3 長明的交易全部答應，對齊效率停在下限', async () => {
    const all = await makeState({ cap: 70, align: 60, alignSeen: true });
    const ids = ['cm_l2', 'cm_visit1', 'cm_visit2', ...(RULED.L3 > 0 ? ['cm_l3'] : [])];
    for (const id of ids) cell(id).opts[0].fx(all);
    near(alignEff(all), Math.max(RULED.FLOOR, 1 - RULED.L2 - RULED.V1 - RULED.V2 - RULED.L3), ids.length + ' 筆全答應');
  });

  test('AE3 對齊效率已經在下限時，長明的結算句寫已在下限', async () => {
    const deep = await makeState({ cap: 70, align: 60, alignSeen: true, alignCut: 0.9 });
    assert.ok(strip(String(cell('cm_l2').opts[0].fx(deep))).startsWith(ALIGN_EFF_LABEL + ' ' + ALIGN_EFF_FLOOR_WORD), '已在下限');
  });

  test('AE3 魯莽版答應長明的交易，不扣對齊效率', async () => {
    for (const [id, k] of [['cm_l2', 0], ['cm_l2', 1], ['cm_l3', 0], ['cm_visit1', 0], ['cm_visit1', 1]]) {
      const rash = await makeState({ cap: 70, align: 60, alignSeen: true, reckless: true });
      cell(id).opts[k].fx(rash);
      assert.equal(alignEff(rash), 1, id + ' 第 ' + (k + 1) + ' 項（魯莽版）不扣效率');
    }
  });

  test('AE3 長明第二次拜訪沒有魯莽版，兩版都扣對齊效率', async () => {
    for (const [k, cut] of [[0, RULED.V2], [1, RULED.V2 / 2]]) {
      const rash = await makeState({ cap: 70, align: 60, alignSeen: true, reckless: true });
      cell('cm_visit2').opts[k].fx(rash);
      near(1 - alignEff(rash), cut, 'cm_visit2 第 ' + (k + 1) + ' 項沒有魯莽版，兩版都扣');
    }
  });

  test('AE3 對手頁長明那一塊印的對齊效率，是 alignEff 那個數', async () => {
    const base = await makeState({ cap: 70, align: 60, alignSeen: true });
    base.rel = { ...base.rel, changming: 2 };
    for (const cols of [46, 98]) {
      fixTerm(cols, 60);
      syncW();
      const text = (state) => rivalPages(state).flat().map((line) => strip(line).trim()).join('');
      const want = (state) => ALIGN_EFF_LABEL + ' ' + round0(alignEff(state) * 100) + '%' + CM_EFF_NOTE;
      for (const cut of [0.05, 0.16]) {
        const state = { ...base, alignCut: cut };
        assert.ok(text(state).includes(want(state)), cols + ' 欄、扣 ' + cut + '：對手頁沒有「' + want(state) + '」');
      }
    }
    fixTerm(100, 44);
    syncW();
  });

  test('AE3 對齊效率沒扣過、或對齊的解說頁演過之前，對手頁不印對齊效率', async () => {
    const base = await makeState({ cap: 70, align: 60, alignSeen: true });
    base.rel = { ...base.rel, changming: 2 };
    for (const cols of [46, 98]) {
      fixTerm(cols, 60);
      syncW();
      const text = (state) => rivalPages(state).flat().map((line) => strip(line).trim()).join('');
      assert.ok(!text(base).includes(ALIGN_EFF_LABEL), cols + ' 欄、沒扣過：不印');
      assert.ok(!text({ ...base, alignCut: 0.1, alignSeen: false }).includes(ALIGN_EFF_LABEL), cols + ' 欄、解說頁之前：不印');
    }
    fixTerm(100, 44);
    syncW();
  });

  test('AE3 對手頁多了對齊效率那一行，46 與 98 欄都不超寬', async () => {
    const base = await makeState({ cap: 70, align: 60, alignSeen: true });
    base.rel = { ...base.rel, changming: 2 };
    for (const cols of [46, 98]) {
      fixTerm(cols, 60);
      syncW();
      for (const cut of [0.05, 0.16]) {
        const state = { ...base, alignCut: cut };
        for (const line of rivalPages(state).flat()) assert.ok(displayWidth(strip(line)) <= cols, cols + ' 欄超寬：' + strip(line));
      }
    }
    fixTerm(100, 44);
    syncW();
  });
});
