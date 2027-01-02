import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 跨進 L2 那一段的訓練效果是斜坡；律師費、和解金那一類人與法律的錢走人的曲線（wageInflation）。
 * 為什麼：律師費那一類買的是人的時間，人的價碼不像算力每年翻幾倍（MAINTENANCE『數值規則』「人跟機器要走不同的曲線」那一列）。
 *
 *   WL1  tempoAt 在能力 16～26 之間一個能力點一步：每一步都往下、掉不到一成五（跨進 L2 那一段不再一季掉一截）
 *   WL2  人與法律那一類的十一則（LEGAL_OPTS 的選項八則、LEGAL_FOLLOWUPS 的後續三則）掛 wage: true，扣的是基準 × wageInflation：
 *        選項看選單那一支（optionItems 印的價）與結算那一支（repriceRun，第四個參數是 optionCurve），
 *        後續看 runPending（它只在自動結算那一支讀 wage，所以那三則要是自動結算的）；同一句規矩落在這幾處，紅的訊息印出是哪一處
 *   WL3  帶 wage 的後續恰好是薪資那一則（salary_spiral）與律師費、和解那三則，都是自動結算的那一種
 *        （決定型、帶 opts 或 arrive 的不走 runPending 讀 wage 的那一支）；新加一則就加進那張表
 *   WL4  集體訴訟那一頁（lawsuit）和解與公開全部資料來源兩項掛同一條曲線，能力 5～95 都差同一個倍數（兩項基準價的比，1.5 倍），
 *        選單上和解比較貴
 *   WL5  名單以外、字裡寫了律師、和解、訴訟而且會扣錢的選項與自動結算的後續，掛不掛照 OTHERS 那張表（照舊，不默默多掛；
 *        新加一則帶這幾個字的就加進那張表）。沒有選項、直接結算的 storylines/fate.mjs 那一筆（gift_dataset_origin）不掛
 *
 * 基準是 fx 在沒換算之前扣的量，不寫死。選項的字是 label、hint、tag 與 fx 回的帳；後續的字是標題、內文與 fx 回的帳。
 * 這一檔不呼叫 enableAuto()：無人值守下 out() 是空操作，runPending 的結算頁要畫面。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
T.setNoPause(true);

const { ACCORD_STAGES, PACT_EVENTS, TALK_EVENTS } = await import('../../src/storylines/accord.mjs');
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { repriceRun, tempoAt, wageInflation } = await import('../../src/derive.mjs');
const { optionCurve, optionItems } = await import('../../src/events.mjs');
const { runPending } = await import('../../src/quarter-events.mjs');
const { bodyOf } = await import('../../src/screens.mjs');
const { usd } = U;

/* 人與法律那一類（律師費、和解金、違約金；lawsuit 的公開全部資料來源也在，跟和解同一條曲線）：選項是事件 id → 選項的 label，後續是 id */
const LEGAL_OPTS = {
  lawsuit: ['和解', '公開全部資料來源'],
  probe: ['請律師主張管轄權'],
  early_client: ['終止合約'],
  artist_suit: ['和解，並建立分潤機制', '主張合理使用，打到底', '個別和解，附保密條款'],
  books_optout: ['主張合理使用，走完訴訟'],
};
const LEGAL_FOLLOWUPS = ['lawsuit_verdict', 'report_backup', 'client_sues'];
/* 名單以外、字裡有那幾個字而且會扣錢的：值是掛不掛 wage（照現在的樣子；新加一則帶這幾個字的就加進這張表）。選項的鍵是「事件 id／label」 */
const OTHERS = {
  'jailbreak_bounty／發律師信': true,
  'catchphrase_meme／把這句話註冊成商標': true,
  probe_market_ban: false,
  gift_dataset_origin: false,
};
const WORDS = /律師|和解|訴訟/;

const OPTIONS = [];
const seen = new Set();
const pools = [MINOR, CHAINS, Object.entries(CHAIN_FOLLOWUPS).map(([id, f]) => ({ id, opts: f.opts })),
  TALK_EVENTS, PACT_EVENTS, ACCORD_STAGES, RIVAL_EVENTS, RIVAL_VISITS];
for (const pool of pools) {
  for (const e of pool) {
    if (!e || !Array.isArray(e.opts)) continue;
    for (const o of e.opts) {
      if (seen.has(o)) continue;
      seen.add(o);
      OPTIONS.push({ id: e.id, key: e.id + '／' + o.label, o });
    }
  }
}
/* 名單上的選項（WL2 量它們，WL5 跳過它們）；事件 id 拿來查 LEGAL_OPTS 先呼叫 Object.hasOwn，查不到原型上的東西 */
const LISTED = new Set(OPTIONS.filter((one) => Object.hasOwn(LEGAL_OPTS, one.id) && LEGAL_OPTS[one.id].includes(one.o.label))
  .map((one) => one.o));

/** fx 跑在乾淨的探針上：回 { spend（基準幣值扣的錢）, said（fx 回的帳）, state } */
async function rawRun(fx) {
  const state = await makeState({ cap: 50, money: 1e7 });
  state.log = [];
  const said = fx(state, {});
  return { spend: 1e7 - state.money, said: String(said || ''), state };
}
/* 跑 fn，畫出來的東西收掉 */
async function draw(fn) {
  T.capBegin();
  try { await fn(); } finally { T.capEnd(null); }
}
const shownIn = (text) => String(text ?? '').match(/[$][0-9.]+[MBT]/g) || [];
const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1e-6, `${what}：${got}，應為 ${want}`);
const CAPS = [30, 70, 95];

test('WL1 tempoAt 在能力 16～26 一個能力點一步：每一步都往下，一步掉不到一成五', () => {
  /* 跨進 L2 那一段：一個能力點一步，每一步都往下、掉不到一成五 */
  for (let v = 16; v < 26; v++) {
    const a = tempoAt(v);
    const b = tempoAt(v + 1);
    assert.ok(b < a, `能力 ${v} → ${v + 1}：tempoAt ${a.toFixed(3)} → ${b.toFixed(3)}，沒有往下`);
    assert.ok(b >= a * 0.85, `能力 ${v} → ${v + 1}：tempoAt ${a.toFixed(3)} → ${b.toFixed(3)}，一步掉超過一成五`);
  }
});

test('WL2 律師費、和解金那一類的選項與後續，選單的價、結算扣的、到期扣的都是基準 × wageInflation', async () => {
  /* 名單上的選項：掛 wage: true；選單的價與結算扣的都是基準 × wageInflation */
  for (const [id, labels] of Object.entries(LEGAL_OPTS)) {
    for (const label of labels) {
      const hit = OPTIONS.filter((one) => one.id === id && one.o.label === label);
      assert.equal(hit.length, 1, id + '／' + label + '：內容池裡要恰好一個');
      const { o } = hit[0];
      assert.equal(o.wage, true, id + '／' + label + '：沒掛 wage: true');
      assert.equal(optionCurve(o), 'wage', id + '／' + label + '：結算那一支不是人的曲線');
      const { spend: base } = await rawRun(o.fx);
      assert.ok(base > 0 && base === o.cost, id + '／' + label + '：應該是扣錢的選項、cost 等於扣的量（扣 ' + base + '）');
      for (const cap of CAPS) {
        const state = await makeState({ cap, compute: 30 + cap, money: 1e7 });
        state.log = [];
        const want = base * wageInflation(state);
        assert.equal(shownIn(optionItems(state, { opts: [o] })[0].hint)[0], usd(want),
          id + '／' + label + ' 能力 ' + cap + '：選單的價該是基準 ' + base + ' × wageInflation（' + usd(want) + '）');
        repriceRun(state, () => o.fx(state, {}), '選項', optionCurve(o));
        near(1e7 - state.money, want, id + '／' + label + ' 能力 ' + cap + '：結算扣的是基準 ' + base + ' × wageInflation');
      }
    }
  }

  /* 名單上的後續：自動結算的那一種、掛 wage: true；到期扣的是基準 × wageInflation */
  for (const id of LEGAL_FOLLOWUPS) {
    const f = CHAIN_FOLLOWUPS[id];
    assert.ok(f, '後續裡找不到 ' + id);
    assert.equal(f.wage, true, id + '：沒掛 wage: true');
    assert.ok(!f.decide && !f.opts && !f.arrive, id + '：要是自動結算的那一種（runPending 只在那一支讀 wage）');
    const { spend: base } = await rawRun(f.fx);
    assert.ok(base > 0, id + ' 應該是扣錢的後續');
    for (const cap of CAPS) {
      const state = await makeState({ cap, compute: 30 + cap, money: 1e7 });
      state.pending = [{ at: state.turn, id, data: {} }];
      await draw(() => runPending(state));
      near(1e7 - state.money, base * wageInflation(state), id + ' 能力 ' + cap + '：扣的是基準 ' + base + ' × wageInflation');
    }
  }
});

test('WL3 帶 wage 的後續恰好是薪資那一則與律師費、和解那三則，都是自動結算的那一種', () => {
  const waged = Object.keys(CHAIN_FOLLOWUPS).filter((id) => CHAIN_FOLLOWUPS[id].wage);
  /* 新加一則就加進這張表 */
  assert.deepEqual(waged, ['lawsuit_verdict', 'report_backup', 'salary_spiral', 'client_sues'],
    '帶 wage: true 的後續該是薪資那一則與律師費、和解那三則（新加一則就加進這張表）');
  for (const id of waged) {
    const f = CHAIN_FOLLOWUPS[id];
    assert.ok(!f.decide && !f.opts && !f.arrive, id + '：帶 wage 的要是自動結算的那一種（runPending 只在那一支讀 wage）');
  }
});

test('WL4 集體訴訟那一頁和解扣的是公開全部資料來源的 1.5 倍，選單上和解比較貴', async () => {
  /* 和解與公開全部資料來源同一條曲線，每一個能力和解扣的都是公開的 1.5 倍 */
  const page = CHAINS.find((e) => e.id === 'lawsuit');
  const settle = page.opts.find((o) => o.label === '和解');
  const disclose = page.opts.find((o) => o.label === '公開全部資料來源');
  for (let cap = 5; cap <= 95; cap += 5) {
    const spent = async (o) => {
      const state = await makeState({ cap, compute: 30 + cap, money: 1e7 });
      state.log = [];
      repriceRun(state, () => o.fx(state, {}), '選項', optionCurve(o));
      return 1e7 - state.money;
    };
    const ratio = (await spent(settle)) / (await spent(disclose));
    assert.ok(Math.abs(ratio - 1.5) < 1e-9, '能力 ' + cap + '：和解扣的是公開全部資料來源的 ' + ratio + ' 倍，應為 1.5');
    const items = optionItems(await makeState({ cap, money: 1e7 }), page);
    const [a, b] = [settle, disclose].map((o) => shownIn(items[page.opts.indexOf(o)].hint)[0]);
    const amount = (text) => Number(text.slice(1, -1)) * { M: 1, B: 1e3, T: 1e6 }[text.slice(-1)];
    assert.ok(amount(a) > amount(b), '能力 ' + cap + '：選單上和解 ' + a + ' 沒有比公開全部資料來源 ' + b + ' 貴');
  }
});

test('WL5 名單以外、字裡帶律師、和解、訴訟而且會扣錢的，掛不掛 wage 照舊', async () => {
  const found = {};
  for (const { key, o } of OPTIONS) {
    if (LISTED.has(o)) continue;
    const { spend, said } = await rawRun(o.fx);
    const tag = typeof o.tag === 'string' ? o.tag : '';
    if (spend > 0 && WORDS.test([o.label, o.hint, tag, said].join(' '))) found[key] = o.wage === true;
  }
  for (const [id, f] of Object.entries(CHAIN_FOLLOWUPS)) {
    if (LEGAL_FOLLOWUPS.includes(id) || !f.fx || f.decide || f.opts || f.arrive) continue;
    const { spend, said, state } = await rawRun(f.fx);
    const title = typeof f.t === 'function' ? f.t(state, {}) : f.t || '';
    const body = [].concat(bodyOf(f.b, state, {})).join(' ');
    if (spend > 0 && WORDS.test([title, body, said].join(' '))) found[id] = f.wage === true;
  }
  assert.deepEqual(found, OTHERS, '名單以外帶律師、和解、訴訟字樣的扣款：掛不掛要照舊（新加一則就加進 OTHERS）');
});
