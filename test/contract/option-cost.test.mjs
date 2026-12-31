import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, report } from '../helpers.mjs';
import { compare, draw, explain, readSnap } from '../../tools/snapshot.mjs';

/*
 * 「選單上的價碼，要跟結算上的價碼是同一個數字。」
 *
 * cost 從來不扣款 —— events.mjs 的 optionItems() 拿它做三件事：選換算的乘數
 * （有 cost 的走支出曲線：掛 wage: true 的走 wageInflation、其餘走 smallSpendInflation；
 * 沒有 cost 的走 giftInflation，見 optionK）、擋掉買不起的選項、寫「資金不足」的理由。
 * 真正扣款的是 fx 自己。所以 cost 唯一正確的值，就是「fx 實際扣的那個數字」（基準幣值）。
 *
 * hint / tag 一律換算，換不換不讀 cost；乘數的分岔跟結算那一側同一個：
 * choiceEvent 把 optionCurve(opt) 當 repriceRun 的第四個參數，這裡的探針也傳它。進帳型的選項
 * （hint 寫「$30M 進帳」那種）**不掛 cost**：cost 的語意是「你要先有這麼多餘裕」，
 * 掛上去等於說「錢不夠不能收禮」，擋掉的理由還會印成「資金不足」。
 *
 * 這裡不逐筆硬編期望值，而是把每個選項的 fx 跑在一個乾淨的狀態上，
 * 量 state.money 的差 —— 之後新加的選項會自動被這條守住。
 *
 * 各組守的事：
 *   選項的 cost 等於它真正要花的錢 —— 會扣錢的一律有 cost、等於扣的數字；hint / tag 的金額對得上 fx
 *   無條件換算是安全的 —— 沒寫金額的 hint / tag，換算前後一個字都不差
 *   選單的價碼與結算的價碼是同一個數字 —— 支出型與進帳型各掃過每一個寫了價碼的選項
 *   兩條支出曲線 —— repriceRun 的支出照 mild 選：true 走 smallSpendInflation、'wage' 走 wageInflation，
 *                   選項走的就是這兩條；沒帶 mild 的支出和所有進帳走 giftInflation；掛 wage: true 的選項照名單快照、
 *                   只掛在有 cost 的選項上；灰項門檻跟選單同一條曲線；挖角那一項的選單、結算與 gift_team 的回聲同一個數
 *   選項的基準 —— cost 只寫整數或 .5；BASES_37 那 37 個選項（頭兩個是獎金）cost 照那張表；SAME_PAGE_8 那 8 頁，基準小的選單價不比基準大的貴
 */

await import('../../src/registry.mjs');                      // 併完擴充包才是遊戲真正跑的那份
const { ACCORD_STAGES, PACT_EVENTS, TALK_EVENTS } = await import('../../src/storylines/accord.mjs');
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { giftInflation, repriceRun, smallSpendInflation, trainCost, wageInflation } =
  await import('../../src/derive.mjs');
const { optionCurve, optionItems } = await import('../../src/events.mjs');
const { bodyOf } = await import('../../src/screens.mjs');
const { usd, usdUp } = await import('../../src/core/util.mjs');

const OPTIONS = [];
const collect = (pool, key, e) => {
  if (!e || !Array.isArray(e.opts)) return;
  e.opts.forEach((o, i) => OPTIONS.push({
    where: `${pool} ${key} 第 ${i + 1} 個選項「${o.label}」`, key, at: i + 1, o,
  }));
};
MINOR.forEach((e, i) => collect('小事件', e.id || '#' + i, e));
CHAINS.forEach((e, i) => collect('連鎖', e.id || '#' + i, e));
for (const [k, f] of Object.entries(CHAIN_FOLLOWUPS)) collect('後續', k, f);
/* 談判、共管與對手的事件也走同一支 choiceEvent，所以受同一條規矩管 */
TALK_EVENTS.forEach((e, i) => collect('談判', e.id || '#' + i, e));
PACT_EVENTS.forEach((e, i) => collect('共管', e.id || '#' + i, e));
ACCORD_STAGES.forEach((e, i) => collect('共管階段', e.id || '#' + i, e));
RIVAL_EVENTS.forEach((e, i) => collect('對手', e.id || '#' + i, e));
RIVAL_VISITS.forEach((e, i) => collect('拜訪', e.id || '#' + i, e));

/** 把一個選項的 fx 跑在乾淨狀態上，回傳它實際動的錢（負數＝支出，基準幣值）。 */
async function moneyDelta(o, over) {
  const state = await makeState({ cap: 50, money: 1e7, ...over });
  state.log = [];
  const before = state.money;
  o.fx(state, {});
  return state.money - before;
}

/** hint 與 tag 上寫的金額（基準幣值的 $NNM，repriceTxt 認得的就是這個形狀）。 */
const amountsOf = (o) => [...[o.hint, o.tag]
  .filter((x) => typeof x === 'string').join(' ')
  .matchAll(/\$(\d+(?:\.\d+)?)M/g)].map((m) => Number(m[1]));

/** 一段文字裡所有顯示出來的金額（usd() 的輸出形狀）。 */
const shownIn = (t) => String(t ?? '').match(/\$[\d.]+[MBT]/g) || [];

describe('選項的 cost 等於它真正要花的錢', () => {
  test('fx 會扣錢的選項一律要有 cost，而且等於扣的那個數字', async () => {
    assert.ok(OPTIONS.length >= 380,
      `只掃到 ${OPTIONS.length} 個選項，內容池八成沒有接上 registry`);
    const bad = [];
    for (const { where, o } of OPTIONS) {
      const spend = Math.max(0, -(await moneyDelta(o)));
      if (spend !== (o.cost || 0)) {
        bad.push(`${where}：fx 扣 ${spend}，cost 是 ${o.cost ?? '（沒寫）'}`);
      }
    }
    assert.equal(bad.length, 0, report('cost 對不上 fx 扣的錢（對不上的話，選單的價碼與擋選的門檻都是錯的）', bad));
  });

  test('hint / tag 上寫的金額，要對得上 fx 實際動的那筆錢', async () => {
    /*
     * 兩份表述會漂開，而且漂開之後沒有任何錯誤訊息 ——
     * 玩家在選單上讀到一個數字，帳上動的是另一個。
     */
    const bad = [];
    let checked = 0;
    for (const { where, o } of OPTIONS) {
      const amounts = amountsOf(o);
      if (!amounts.length) continue;
      const d = await moneyDelta(o);
      for (const a of amounts) {
        checked++;
        if (a !== Math.abs(d)) bad.push(`${where}：寫 $${a}M，fx 動的是 ${d}`);
      }
    }
    assert.ok(checked >= 90, `只比對到 ${checked} 筆金額，探針八成壞了`);
    assert.equal(bad.length, 0, report('hint／tag 寫的金額對不上 fx 動的錢', bad));
  });
});

describe('無條件換算是安全的', () => {
  test('沒有寫金額的 hint / tag，換算前後一個字都不差', async () => {
    /*
     * 「一律 repriceTxt」成立的前提，就是它對不含 $NNM 的字串是 no-op。
     * 不成立的話，三百多個沒有價碼的選項會在這一次改動裡被靜靜地改寫。
     */
    const state = await makeState({ cap: 72, money: 1e7 });
    const bad = [];
    for (const { where, o } of OPTIONS) {
      if (amountsOf(o).length) continue;
      const it = optionItems(state, { opts: [o] })[0];
      if (it.hint !== o.hint) bad.push(`${where}：hint「${o.hint}」→「${it.hint}」`);
      if (it.tag !== o.tag) bad.push(`${where}：tag 被改寫了`);
    }
    assert.equal(bad.length, 0, report('沒寫金額的 hint／tag 換算之後變了', bad));
  });
});

describe('選單的價碼與結算的價碼是同一個數字', () => {
  /** 能力 60 的時候掃一遍：選單上那個數字，跟結算上印出來的要一樣。 */
  async function sweep(want) {
    const bad = [];
    let checked = 0;
    for (const { where, o } of OPTIONS) {
      if (typeof o.hint !== 'string' || !/\$\d/.test(o.hint)) continue;
      const d = await moneyDelta(o, { cap: 60 });
      if (want === 'spend' ? d >= 0 : d <= 0) continue;
      const state = await makeState({ cap: 60, money: 1e7 });
      state.log = [];
      /* 選單那一側走玩家看到的那支渲染器，結算那一側走真正扣款的那支。 */
      const menu = optionItems(state, { opts: [o] })[0].hint;
      const settled = repriceRun(state, () => o.fx(state, {}), '選項', optionCurve(o));
      const priceOnMenu = shownIn(menu)[0];
      const priceOnBill = shownIn(settled);
      if (!priceOnMenu || !priceOnBill.length) continue;
      checked++;
      if (!priceOnBill.includes(priceOnMenu)) {
        bad.push(`${where}：選單寫 ${priceOnMenu}，結算寫 ${priceOnBill.join('、')}`);
      }
    }
    return { bad, checked };
  }

  test('支出型：掃過每一個寫了價碼的選項', async () => {
    const { bad, checked } = await sweep('spend');
    assert.ok(checked >= 50, `只比對到 ${checked} 個選項，探針八成壞了`);
    assert.equal(bad.length, 0, report('支出型：選單寫的價跟結算寫的價不一樣（多半是選單寫的是 2026 年的價、結算寫的是當期的價）', bad));
  });

  test('進帳型：掃過每一個寫了價碼的選項', async () => {
    /*
     * 進帳那一側也要換算：不換算的話 hint 寫「$30M 進帳」，能力 60 的時候
     * 實際入帳是 $4.5B —— 那是 cost 同時當換算旗標的後果。
     * 乘數要走 giftInflation 不是 smallSpendInflation ——
     * repriceRun 對收入用的就是 giftInflation。
     */
    const { bad, checked } = await sweep('gain');
    assert.ok(checked >= 25, `只比對到 ${checked} 個選項，探針八成壞了`);
    assert.equal(bad.length, 0, report('進帳型：選單寫的價跟結算寫的價不一樣（多半是選單寫的是 2026 年的價、結算寫的是當期的價）', bad));
  });
});

/*
 * 掛 wage 的選項是哪幾項，記在名單快照 test/snapshots/wage-places.tsv：一項一行，鍵是「事件 id 第 N 項」（選項在那一頁的位置，
 * 不是選項名：只改選項名不紅；同一頁換了順序會紅），哪一項在遊戲哪裡讀寫在同一個資料夾的 wage-places.cells.mjs。
 * 最後那幾則人與法律那一類（集體訴訟那一頁 lawsuit 和解與公開全部資料來源兩項都掛）另在 wage-legal.test.mjs 的 LEGAL_OPTS。
 * 買的是人的時間、少數幾個人、一件固定的東西，與人與法律的錢（律師費、和解金、違約金）才掛；算力、電力、罰款、禁令的損失、
 * 整間公司的薪資或營收不掛。新加一項要掛，掛完跑 node tools/snapshot.mjs --accept "<事件 id> 第 N 項" 把那一項收進名單；
 * 拿掉一項也一樣點名收下。名單跟遊戲不一樣，掛 wage 那一條就紅，講是哪一項少掛了、還是多掛了。
 */

describe('兩條支出曲線', () => {
  /** 一支只動錢的合成 fx（扣或進 10），跑在 repriceRun 底下；回傳那個狀態。開局資金 0，所以 money 就是實際動的錢。 */
  async function moved(cap, sign, mild) {
    const state = await makeState({ cap, money: 0 });
    state.log = [];
    repriceRun(state, () => { state.money += sign * 10; return ''; }, '選項', mild);
    return state;
  }

  test('repriceRun 的支出看 mild：沒帶 mild 走 giftInflation、true 走 smallSpendInflation、「wage」走 wageInflation；進帳一律 giftInflation', async () => {
    for (const cap of [20, 50, 80]) {
      for (const [mild, curve] of [[undefined, giftInflation], [true, smallSpendInflation], ['wage', wageInflation]]) {
        const out = await moved(cap, -1, mild);
        assert.equal(out.money, -10 * curve(out), `cap ${cap}、mild ${mild}：支出`);
        const inc = await moved(cap, 1, mild);
        assert.equal(inc.money, 10 * giftInflation(inc), `cap ${cap}、mild ${mild}：進帳`);
      }
    }
  });

  test('掛 wage 的恰好是名單上那幾項：少掛、多掛就紅，只改選項名不紅', async () => {
    const drawn = await draw('wage-places');
    /* 先核名單的取字表收的池子跟這一支的 OPTIONS 同一批：取字表少收一池，下面那一比會把那幾項說成遊戲少掛了 */
    const seen = new Set();
    const missed = [];
    for (const { where, key, at, o } of OPTIONS) {
      if (seen.has(o)) continue;
      seen.add(o);
      if ('wage' in o && !drawn.has(key + ' 第 ' + at + ' 項')) missed.push(where + '：掛了 wage，名單的取字表沒收到');
    }
    assert.equal(missed.length, 0, report('名單的取字表少收了一池（test/snapshots/wage-places.cells.mjs）', missed));
    const diffs = compare(readSnap('wage-places'), drawn);
    assert.equal(diffs.length, 0, explain('wage-places', diffs).join('\n'));
  });

  test('wage 只掛在有 cost 的選項上，值是 true', () => {
    const bad = OPTIONS.filter(({ o }) => 'wage' in o && !(o.wage === true && o.cost > 0))
      .map(({ where, o }) => `${where}：wage ${o.wage}、cost ${o.cost ?? '（沒寫）'}`);
    assert.equal(bad.length, 0, report('wage 掛在沒有 cost 的選項上、或值不是 true', bad));
  });

  test('付不付得起也看人的曲線：灰項的門檻是 cost × wageInflation 加半次訓練', async () => {
    /* 第二項不花錢、永遠可選，免得整頁全灰時整批解開 */
    const page = { opts: [{ label: '合成', wage: true, cost: 12, hint: '$12M', fx: () => '' }, { label: '不付', hint: '', fx: () => '' }] };
    for (const cap of [50, 80]) {
      const probe = await makeState({ cap });
      const need = Math.round(12 * wageInflation(probe)) + trainCost(probe) * 0.5;
      const rich = optionItems(await makeState({ cap, money: need }), page)[0];
      const poor = optionItems(await makeState({ cap, money: need - 1 }), page)[0];
      assert.equal(rich.disabled, false, `cap ${cap}：手上剛好 ${usd(need)} 應該付得起`);
      assert.equal(poor.disabled, true, `cap ${cap}：少一點應該灰掉`);
      assert.equal(poor.reason, '資金不足（需 ' + usdUp(need) + '：選項加半次訓練的錢）', `cap ${cap}：灰項的理由不是照人的曲線算的門檻`);
    }
  });

  test('挖角那一格：選單、結算與 gift_team 的回聲印同一個數，都是 40 × wageInflation', async () => {
    const war = CHAINS.find((e) => e.id === 'poach_war');
    const team = CHAINS.find((e) => e.id === 'gift_team');
    assert.ok(war && team, '內容池裡找不到 poach_war 或 gift_team');
    const o = war.opts.find((x) => x.label === '反手挖對手的安全主管');
    for (const cap of [20, 50, 80]) {
      const state = await makeState({ cap, money: 1e7 });
      state.log = [];
      state.chose = { poach_war: war.opts.indexOf(o) };
      const want = usd(40 * wageInflation(state));
      assert.equal(shownIn(optionItems(state, { opts: [o] })[0].hint)[0], want, `cap ${cap}：選單`);
      assert.deepEqual(shownIn(bodyOf(team.b, state, {}).join('\n')), [want], `cap ${cap}：gift_team 的回聲`);
      assert.ok(shownIn(repriceRun(state, () => o.fx(state, {}), '選項', optionCurve(o))).includes(want), `cap ${cap}：結算`);
    }
  });
});

/*
 * 選項的基準（37 個選項；事件 id、選項的 label、基準）。獎金那兩個跟其餘 35 個一樣，基準都小（哪一個是幾照這張表）：
 * 獎金那兩個是一整年的官方獎金計畫那個量級，其餘 35 個是一封信、一個註腳、一份報告那種小東西。37 個都掛 wage，
 * 跟招募研究員走同一條 wageInflation；名單 ROSTER 上每一位研究員的 cost 都比這張表上的大得多。
 */
const BASES_37 = [
  ['intern_exploit', '公開致謝並設漏洞獎金', 1],
  ['jailbreak_bounty', '官方接手，開更高的獎金', 1.5],
  ['rival_podcast', '上同一個播客，講兩小時', 1],
  ['school_ban', '出一份給老師的使用指南', 2],
  ['backdoor_logs', '拒絕，並公開你的存取原則', 1],
  ['nda_clawback', '公開作廢，寫信給離職者', 2],
  ['eval_saturated', '把那個情境加成第二十八項', 1],
  ['publish_dangerous', '只給同業與監管機關', 1],
  ['neighbor_hum', '出錢幫那幾戶換氣密窗', 1],
  ['night_logs', '寫成案例發給業界', 1],
  ['model_refuses', '支持模型，改寫摘要', 2],
  ['model_refuses', '交給法遵重寫一個版本', 1],
  ['cable_cut', '報告交國安，公開摘要', 1],
  ['model_welfare', '先做內部評估，不動產品', 1],
  ['sleeper_check', '公開整份報告，不刪那一段', 2],
  ['cot_unfaithful', '公開實驗，含難堪的部分', 1],
  ['ai_premium', '照保費重寫風險報告', 2],
  ['crumple_zone', '把那十一秒寫進報告', 2],
  ['surveillance_deal', '拒絕，把文件交給記者', 1],
  ['foreign_dinner', '拒絕，並通報本國政府', 1],
  ['jailbreak_bounty', '發律師信', 1],
  ['journalist', '請法務發函', 2],
  ['deepfake_ceo', '走法律途徑下架', 1],
  ['catchphrase_meme', '把這句話註冊成商標', 1],
  ['mock_hearing', '準備一個技術上為真的說法', 1],
  ['eu_conformity', '如實寫「來源不明」', 2],
  ['mirage_debate', '兩張圖都放，並說明差異', 1],
  ['model_church', '公開說明它沒有意識', 1],
  ['city_dependency', '把變更通知寫進服務條款', 1],
  ['lost_middle', '在產品規格上明寫這條限制', 1],
  ['bench_pr', '把註腳搬到圖上，重發一次', 1],
  ['favorable_error', '要求更正，並自己發說明', 1],
  ['water_hearing', '主張營業秘密，照原案送件', 1],
  ['export_audit', '配合這次，制度不動', 1],
  ['public_redteam', '放進去，承諾公開全部', 1],
  ['public_redteam', '放進去，結果只給主辦單位', 1],
  ['jevons_watt', '把控制系統開源', 1],
];
/* SAME_PAGE_8 量價序的 8 頁（都有掛 wage 的選項，掛兩項以上的不只這幾頁）：同一頁買的是同一類東西，價序要跟基準一樣；量哪 8 頁是設計定的 */
const SAME_PAGE_8 = ['paed_onc', 'state_vs_fed', 'screen_more', 'resume_screen', 'oncall_rotation', 'support_queue', 'wiki_pause',
  'celeb_voice'];

describe('選項的基準', () => {
  const costOf = (id, label) => {
    const hit = OPTIONS.find(({ key, o }) => key === id && o.label === label);
    return hit ? hit.o.cost : '（找不到）';
  };

  test('選項的 cost 只寫整數或 .5：第一組拿 === 比 fx 扣的數字，二進位寫不準的小數會紅', () => {
    const bad = OPTIONS.filter(({ o }) => 'cost' in o && !Number.isInteger(o.cost * 2)).map(({ where, o }) => `${where}：cost ${o.cost}`);
    assert.equal(bad.length, 0, report('cost 寫了整數與 .5 以外的數', bad));
  });

  test('獎金兩個與 35 個小東西的 cost 等於 BASES_37 那張表寫的基準', () => {
    assert.equal(BASES_37.length, 37, `基準表 BASES_37 有 ${BASES_37.length} 列，不是 37 列`);
    assert.deepEqual(BASES_37.map(([id, label]) => costOf(id, label)), BASES_37.map(([, , base]) => base),
      '基準表 BASES_37 裡有選項的 cost 跟表上的基準不一樣（找不到的印「（找不到）」）');
  });

  test('SAME_PAGE_8 那 8 頁：能力 20／50／80 有 cost 的都印價，基準小的不比基準大的貴', async () => {
    const amount = (t) => {
      const m = (shownIn(t)[0] || '').match(/^\$([\d.]+)([MBT])$/);
      return m ? Number(m[1]) * { M: 1, B: 1e3, T: 1e6 }[m[2]] : NaN;
    };
    const bad = [];
    for (const id of SAME_PAGE_8) {
      const page = MINOR.concat(CHAINS).find((e) => e.id === id);
      assert.ok(page, `內容池裡找不到 ${id}`);
      for (const cap of [20, 50, 80]) {
        const items = optionItems(await makeState({ cap, money: 1e7 }), page);
        const priced = page.opts.map((o, i) => ({ o, hint: items[i].hint, price: amount(items[i].hint) })).filter(({ o }) => o.cost > 0);
        for (const a of priced) {
          if (Number.isNaN(a.price)) bad.push(`${id} cap ${cap}：「${a.o.label}」選單沒印價`);
          for (const b of priced) {
            if (a.o.cost < b.o.cost && a.price > b.price) {
              bad.push(`${id} cap ${cap}：「${a.o.label}」基準 ${a.o.cost} 印 ${shownIn(a.hint)[0]}，` +
                `比「${b.o.label}」基準 ${b.o.cost} 印的 ${shownIn(b.hint)[0]} 貴`);
            }
          }
        }
      }
    }
    assert.equal(bad.length, 0, report('同一頁基準小的選項印得比基準大的貴、或有 cost 的沒印價', bad));
  });
});
