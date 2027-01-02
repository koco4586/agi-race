/*
 * L7~L9 的內容：晚期金框、接到 L9 上緣的能力里程碑，以及散在 cap 70~88 的小事件。
 *
 * 這一層有四件事沒有別的測試檢查：
 *
 *   門檻    when 與 cond 都是手寫的條件式。把 cap 從 0 掃到 100，
 *           第一次翻真的那一點就是玩家實際跨過的門檻 —— 寫錯不會有人紅，
 *           只會變成「那一頁在錯的等級出現」。L7~L9 的內容尤其危險：
 *           門檻掉到 40 的話，那一頁會在一個它講不通的年代出現。
 *   後續    三個晚期金框各在 fx 裡排了一則後續。改成排另一則、或改了隔幾季，
 *           遊戲照跑，content-ids.test.mjs 也照樣通過：它只檢查排出去的 id
 *           在 CHAIN_FOLLOWUPS 查得到。
 *   完整    金框不給選項、里程碑的 good 與 bad 各要有一份考據。
 *           兩條都掃全部的池子，不是只掃新加的那幾個。
 *   label   選項的 label 超過 24 欄會被無聲截成 …，--audit 不會列出來
 *           （截斷之後不算超寬）。這一條掃全部的小事件。
 *
 * 另有兩件帳：抗藥株那一則（lastLine）年費剛好抵掉開發成本，資金不動、董事會照扣，效果行不提資金；
 * 帶事故的壞版里程碑同一頁不進帳（壞版的效果在探針上跑一次，incidents 加了的那幾則，錢不准變多）。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, report } from '../helpers.mjs';

await import('../../src/registry.mjs');                       // 擴充包要先併進 HISTORICS 與 MINOR
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');
const { displayWidth, strip } = await import('../../src/core/util.mjs');

/*
 * 晚期金框的門檻與它排的那一則後續。
 * 表上的 later 就是 historics-2.mjs 的 HIST2_FOLLOWUPS 的鍵。
 */
const LATE = [
  { id: 'theDimming', cap: 70, later: 'hist2_free_driver', in: 6 },
  { id: 'lastLine', cap: 80, later: 'hist2_last_dose', in: 7 },
  { id: 'deepTime', cap: 90, later: 'hist2_no_marker', in: 5 },
];

/* L7~L9 的小事件。門檻不逐筆釘死，釘的是「散在 70~88，而且沒有擠成一堆」。 */
const LATE_MINOR = ['forecast_tail', 'ai_premium', 'court_cites', 'crawler_toll', 'first_rung',
  'task_split', 'jevons_watt', 'screen_more', 'crumple_zone', 'trial_clock'];
const LATE_LO = 70;
const LATE_HI = 88;

const find = (id) => HISTORICS.find((h) => h.id === id);
const findMinor = (id) => MINOR.find((e) => e.id === id);

/** 條件第一次成立的那個 cap。其餘條件給到足，量的才是能力門檻本身。 */
async function firstCap(ok) {
  for (let cap = 0; cap <= 100; cap++) {
    const state = await makeState({ cap, turn: 40, stage: 4, trust: 80, compute: 400 });
    if (ok(state)) return cap;
  }
  return -1;
}

describe('晚期金框', () => {
  test('三個都在池子裡', () => {
    const missing = LATE.filter((x) => !find(x.id)).map((x) => x.id);
    assert.equal(missing.length, 0, report('這幾個金框不在 HISTORICS 裡', missing));
  });

  test('門檻正好是 cap 70 / 80 / 90', async () => {
    const bad = [];
    for (const x of LATE) {
      const at = await firstCap((state) => find(x.id).cond(state));
      if (at !== x.cap) bad.push(`${x.id} 第一次成立在 cap ${at}，應該是 ${x.cap}`);
    }
    assert.equal(bad.length, 0, report('晚期金框的門檻不是表上那一個', bad));
  });

  test('各排了一則後續，id 與延遲跟表上一致', async () => {
    const bad = [];
    for (const x of LATE) {
      const state = await makeState({ cap: x.cap, turn: 30 });
      state.pending = [];
      find(x.id).fx(state);
      const got = state.pending.map((p) => `${p.id}@+${p.at - state.turn}`);
      const want = [`${x.later}@+${x.in}`];
      if (got.join() !== want.join()) bad.push(`${x.id} 排了 ${got.join('、') || '（沒有）'}，應該是 ${want[0]}`);
    }
    assert.equal(bad.length, 0,
      report('後續的內文照這幾個 id 寫進 HIST2_FOLLOWUPS，對不上就永遠不會回來', bad));
  });

  test('排出去的那三則都查得到內文', () => {
    const bad = [];
    for (const x of LATE) {
      const f = CHAIN_FOLLOWUPS[x.later];
      if (!f) { bad.push(`${x.later} 在 CHAIN_FOLLOWUPS 裡查不到`); continue; }
      if (!f.t) bad.push(`${x.later} 沒有標題`);
      if (!f.b) bad.push(`${x.later} 沒有內文`);
      /* 自動結算的只有 fx；給了 opts 的那一則由 choiceEvent 走選項自己的 fx */
      if (typeof f.fx !== 'function' && !f.opts) bad.push(`${x.later} 既沒有 fx 也沒有 opts`);
      if (f.opts && !f.id) bad.push(`${x.later} 帶 opts 卻沒有 id —— remember() 記不下來`);
      if (!f.ref) bad.push(`${x.later} 沒有考據`);
    }
    assert.equal(bad.length, 0,
      report('runPending 對查不到的 id 是靜默跳過的 —— 排了也不會回來，畫面上沒有徵兆', bad));
  });

  test('抗藥株那一則年費剛好抵掉開發成本：資金不動、董事會照扣 9，效果行不提資金', async () => {
    const drug = find('lastLine');
    const ledger = await makeState();
    const money = ledger.money;
    const board = ledger.board;
    const out = drug.fx(ledger);
    assert.equal(ledger.money, money, '抗藥株那一則動了資金');
    assert.equal(ledger.board, board - 9, '抗藥株那一則董事會信心沒有照扣 9');
    assert.ok(!strip(out[0]).includes('資金'), '效果行還在寫資金：' + strip(out[0]));
  });
});

describe('晚期小事件', () => {
  test('十則都在池子裡', () => {
    const missing = LATE_MINOR.filter((id) => !findMinor(id));
    assert.equal(missing.length, 0, report('這幾則不在 MINOR 裡（registry 沒接上？）', missing));
  });

  test('能力門檻散在 cap 70~88，而且沒有擠成一堆', async () => {
    const bad = [];
    const caps = [];
    for (const id of LATE_MINOR) {
      const e = findMinor(id);
      if (!e) continue;
      const at = await firstCap((state) => e.when(state));
      caps.push(at);
      if (at < LATE_LO || at > LATE_HI) bad.push(`${id} 的門檻在 cap ${at}`);
    }
    assert.equal(bad.length, 0, report(`L7~L9 的事件要落在 cap ${LATE_LO}~${LATE_HI}`, bad));
    assert.ok(new Set(caps).size >= 8,
      `十則只用了 ${new Set(caps).size} 個不同的門檻（${caps.join('、')}）—— 擠在同一級等於同一季全部解鎖`);
  });

  test('一律三個選項，每個選項都有 tag，每一則都有考據', () => {
    const bad = [];
    for (const id of LATE_MINOR) {
      const e = findMinor(id);
      if (!e) continue;
      if (!e.ref) bad.push(`${id} 沒有考據`);
      if (!e.opts || e.opts.length !== 3) bad.push(`${id} 有 ${e.opts ? e.opts.length : 0} 個選項`);
      for (const o of e.opts || []) if (!o.tag) bad.push(`${id}「${o.label}」沒有 tag`);
    }
    assert.equal(bad.length, 0, report('晚期小事件少了考據、tag，或選項不是三個', bad));
  });

  test('選項的 label 不超過 24 欄 —— 超過會被無聲截斷', () => {
    /*
     * labelWidth() 是 max(12, min(24, screenW - 38))，所以 24 欄是所有終端寬度
     * 共通的硬上限。超過的部分被 fit() 換成 …，而 --audit 量的是渲染之後的寬度，
     * 截斷完不算超寬 —— 玩家讀到的是半句話，沒有任何東西會紅。
     */
    const bad = [];
    for (const e of MINOR) {
      for (const o of e.opts || []) {
        const w = displayWidth(o.label || '');
        if (w > 24) bad.push(`${e.id}「${o.label}」是 ${w} 欄`);
      }
    }
    assert.ok(MINOR.length >= 100, `只掃到 ${MINOR.length} 則小事件，擴充包八成沒接上`);
    assert.equal(bad.length, 0, report('小事件選項的 label 超過 24 欄，會被無聲截斷', bad));
  });
});

describe('金框與里程碑的形狀', () => {
  test('金框一律不給選項 —— 它是一頁結果，不是一頁抉擇', () => {
    const bad = HISTORICS.filter((h) => h.opts).map((h) => h.id);
    assert.equal(bad.length, 0,
      report('有選項的金框要寫成獨立的抉擇型事件（見 historics-1.mjs 的兩個）', bad));
  });

  test('能力里程碑接到了 L9 的上緣', () => {
    const at = MILESTONES.map((m) => m.at);
    for (const want of [92, 95, 98]) {
      assert.ok(at.includes(want), `cap ${want} 沒有里程碑，L9 停 6.6 季而裡面什麼都不會發生`);
    }
  });

  test('每一個里程碑的 good 與 bad 都有考據、內文與效果', () => {
    const bad = [];
    for (const m of MILESTONES) for (const kind of ['good', 'bad']) {
      const e = m[kind];
      if (!e) { bad.push(`${m.key} 少了 ${kind}`); continue; }
      if (!e.ref) bad.push(`${m.key}/${kind} 沒有 ref`);
      if (!Array.isArray(e.body) || !e.body.length) bad.push(`${m.key}/${kind} 沒有內文`);
      if (typeof e.fx !== 'function') bad.push(`${m.key}/${kind} 沒有 fx`);
    }
    assert.equal(bad.length, 0, report('里程碑的 good 或 bad 少了考據、內文或效果', bad));
  });

  test('帶事故的壞版里程碑同一頁不進帳', async () => {
    /* 壞版的效果宣告在探針上跑一次：incidents 加了的那幾則，錢不准變多 */
    const hurt = [];
    const bad = [];
    for (const m of MILESTONES) {
      const state = await makeState({ cap: m.at, money: 1000 });
      const m0 = state.money;
      const i0 = state.incidents;
      m.bad.fx(state);
      if (state.incidents <= i0) continue;
      hurt.push(m.key);
      if (state.money > m0) bad.push(m.key + ' 壞的那一版：同一頁出了事故還進帳：資金 +' + (state.money - m0));
    }
    assert.equal(bad.length, 0, report('帶事故的壞版里程碑還進帳', bad));
    for (const k of ['computer', 'codeagent', 'persuasion', 'silicon', 'bargain']) {
      assert.ok(hurt.includes(k), k + ' 的壞版應該帶事故（探針壞了）');
    }
  });
});
