import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, report } from '../helpers.mjs';

/*
 * 「畫面上印的那個金額，要等於程式真的做的那件事。」
 *
 * 這個專案的幣值會隨紀元長大（eraInflation / spendInflation / revenueInflation /
 * smallSpendInflation / giftInflation / wageInflation），
 * 所以任何一個寫死的絕對金額都會在幾十季之內變成謊話 ——
 * 而且不會有任何錯誤訊息，只會讓玩家照著一個假的數字做決定。
 *
 * 「掃描式：畫面上的金額一律走 usd()」那一組把畫面渲染出來，看有沒有人印出
 * usd() 根本產不出來的金額 —— 同一類錯誤不用先想到是哪一個畫面，就檢查得到。
 *
 * 其餘各組是**列舉式**的，檢查列出來的那幾個畫面（出口管制、開源提案、星際之門、
 * Χρησμός、隱藏事件、研究員的季度貢獻、傳奇人物的每季津貼），三種漂移：
 *   選單顯示的價碼，跟 run() 實際扣的不是同一個數字
 *   結算字串寫死金額，而實際入帳的是 base × giftInflation(state)
 *   同一件事在兩個畫面上被算成兩個數字，兩個都不是帳上那一筆
 *
 * 「一點能力的價碼」那一組只量曲線本身：前段與後段各自是平的、後段更陡（倍率寫進文件的那一半由
 * cost-ladder.test.mjs 對）。
 *
 * 「團隊道德壓力」那一組檢查一件不是錢的事：名冊上那個說明，要跟 strainOf()
 * 真正讀的東西一樣多。少列一項跟印錯金額是同一種病。
 *
 * 注意：這一檔不能呼叫 enableAuto()。term.mjs 的 out() 在 AUTO 下是空操作，
 * 開了無人值守模式就什麼都收集不到，測試會安靜地通過。
 */

const { eraInflation, gainDecay } = await import('../../src/derive.mjs');
const { strip, usd, usdUp } = await import('../../src/core/util.mjs');
const T = await import('../../src/core/term.mjs');
const { rulesScreen } = await import('../../src/rules.mjs');

T.setNoPause(true);

/** 把一個畫面渲染出來，回傳去掉色碼的行 —— 跟 audit.mjs 走同一條路。 */
async function render(fn) {
  T.capBegin();
  await fn();
  return capturedText(T.capEnd(null));
}
const capturedText = (lines) => lines.map(strip).join('\n');

/**
 * 驅動一個會停在 select() 的畫面，按下第 n 個選項，回傳渲染出來的整頁文字。
 *
 * select() 只有在 AUTO 下才會自己選，而 AUTO 會讓 out() 變成空操作 ——
 * 兩件事不能同時要。所以這裡走互動那條路：NOPAUSE 讓分頁與 pause 不等按鍵，
 * 再從外面補鍵盤事件（選單九項以內可以數字直選）。
 */
async function drive(fn, keys) {
  T.capBegin();
  let done = false;
  const p = Promise.resolve().then(fn).then((v) => { done = true; return v; });
  const seq = keys.map(String);
  for (let i = 0; i < 300 && !done; i++) {
    await new Promise((r) => setTimeout(r, 1));
    if (done) break;
    const k = seq.length > 1 ? seq.shift() : seq[0];
    process.stdin.emit('keypress', k, { name: k });
  }
  const value = await p;
  return { value, text: capturedText(T.capEnd(null)) };
}
const choose = (fn, n) => drive(fn, [n]);

/* ═══════════ 掃描式：任何畫面都不准印出 usd() 產不出來的金額 ═══════════ */

/*
 * usd() 的 M 只到三位數的整數 —— 740 → `$740M`，而 3616 → `$3.6B`、815411 → `$815B`。
 * 所以畫面上只要出現四位數的 `$NNNNM`，或是帶小數的 `$N.NM`，那個數字一定沒有
 * 走 usd()：有人把內部的百萬單位直接串上了一個 M。
 * （內容裡寫死的 `$12M` 是基準幣值，`repriceTxt` 會在渲染前換掉，到不了畫面上。）
 *
 * 這條規則不需要先列出是哪一個畫面壞了 —— 那正是它跟下面那幾條列舉式守則的差別。
 * 加會印金額的畫面時，把它接進 screens() 就好。
 */
const RAW_MILLIONS = /\$\s?(?:\d{4,}|\d+\.\d+)\s?M/;

/** 掃描的畫面清單。新增會印金額的畫面時加進來。 */
async function screens() {
  await import('../../src/registry.mjs');
  const { ACT_TAG_ROWS } = await import('../../src/actions.mjs');
  const { actionItems } = await import('../../src/loop.mjs');
  const { header, statusStrip } = await import('../../src/dashboard.mjs');
  const { menuBudget, menuLines } = await import('../../src/core/term.mjs');
  const { optionItems } = await import('../../src/events.mjs');
  const { MINOR } = await import('../../src/events/event-pack-1.mjs');
  const { collectEnding, collectNews } = await import('../../src/audit.mjs');
  const { newsRows } = await import('../../src/screens.mjs');
  const { ENDINGS } = await import('../../src/endings.mjs');
  const { rosterScreen } = await import('../../src/roster.mjs');
  const U = await import('../../src/core/util.mjs');

  const out = [];
  const add = (name, lines) => out.push({ name, text: lines.map(strip).join('\n') });

  /*
   * 行動選單，有錢與沒錢各掃一次。
   *
   * 沒錢的那一份是重點：「✗ 資金不足（需 …）」只有在付不起的時候才會被畫出來。
   */
  for (const cap of [20, 45, 75, 95]) {
    for (const [how, money] of [['有錢', 9e9], ['沒錢', 0]]) {
      const state = await makeState({ cap, compute: 30 + cap, money });
      state.dawn.revealed = true;
      const items = actionItems(state);
      for (let i = 0; i < items.length; i++) {
        add(`行動選單 cap${cap} ${how} [${i}]`, menuLines({
          compact: true, titleOptional: true,
          header: () => header(state, menuBudget(items.length, true, ACT_TAG_ROWS)),
          title: '這一季，你要做什麼？', desc: [''],
        }, items, i));
      }
      add(`儀表板 cap${cap} ${how}`, header(state));
      add(`狀態列 cap${cap} ${how}`, statusStrip(state));
    }
  }

  for (const cap of [20, 60, 95]) {
    const state = await makeState({ cap, compute: 30 + cap, money: 4e5 });
    add('團隊名冊 cap' + cap, await capture(() => rosterScreen(state)));
    add('規則說明 cap' + cap, await capture(() => rulesScreen(state)));
    for (const e of MINOR) {
      add('事件選項 ' + e.id + ' cap' + cap,
        menuLines({ title: '你要怎麼做？' }, optionItems(state, e), 0));
    }
  }

  for (const key of Object.keys(ENDINGS)) add('結局頁 ' + key, await collectEnding(key));
  for (const n of collectNews(120)) add('業界動態 ' + n.from, newsRows(n.text, U.screenW - 8));

  return out;
}

const capture = async (fn) => {
  T.capBegin();
  await fn();
  return T.capEnd(null);
};

describe('掃描式：畫面上的金額一律走 usd()', () => {
  test('沒有任何畫面印出 usd() 產不出來的 $NNNNM', async () => {
    const list = await screens();
    assert.ok(list.length >= 400, `只掃到 ${list.length} 個畫面，取樣壞了`);
    const bad = [];
    for (const sc of list) {
      for (const line of sc.text.split('\n')) {
        const m = RAW_MILLIONS.exec(line);
        if (m) bad.push(`${sc.name}：${m[0]}　—— ${line.trim()}`);
      }
    }
    assert.deepEqual([...new Set(bad)].slice(0, 12), [],
      'usd() 印不出這種金額 —— 那是內部的百萬單位被直接串上了一個 M：');
  });

  /*
   * 季度結算頁：行動 run() 寫進 state.log 的那幾句（季度結算那一頁印的就是它們）。上面那一條掃不到這一層 ——
   * L5 之後部署那一句印成「資金 +$358949M」就是從這裡漏出去的。不開選單的那幾個行動、四個能力各跑幾顆種子。
   * 另外 usd() 換單位的邊界：999.5～999.99 印 $1.0B、999,500～999,999 印 $1.00T，不是 $1000M、$1000B。
   */
  test('季度結算頁：行動的結算句一律走 usd()；usd() 換單位的邊界照四捨五入之後判', async () => {
    await import('../../src/registry.mjs');
    const { ACTIONS } = await import('../../src/actions.mjs');
    const { seedRng, unseedRng } = await import('../../src/core/util.mjs');
    const IDS = ['train', 'compute', 'align', 'redteam', 'deploy', 'raise', 'lobby', 'treaty', 'espionage'];
    const bad = [];
    /* 一項跑到一半丟錯，各自接住、記下是哪一項，其餘照跑：結算句收不到的那一項是前提沒成立，
       不讓整條停在丟出來的那一句 */
    const broken = [];
    let lines = 0;
    for (const cap of [20, 45, 75, 95]) {
      for (const id of IDS) {
        const action = ACTIONS.find((one) => one.id === id);
        assert.ok(action, '找不到行動 ' + id);
        for (const seed of [3, 17]) {
          const state = await makeState({ cap, compute: 30 + cap, money: 9e9, trust: 70 });
          state.dawn.revealed = true;
          state.log = [];
          seedRng(seed);
          try {
            await action.run(state);
          } catch (err) {
            const said = String(err && err.message ? err.message : err).split('\n')[0];
            broken.push(id + '（cap ' + cap + '、種子 ' + seed + '）：' + said);
          } finally { unseedRng(); }
          for (const line of state.log.map(strip)) {
            lines++;
            const m = RAW_MILLIONS.exec(line);
            if (m) bad.push('cap ' + cap + ' ' + id + '：' + m[0] + '　—— ' + line.trim());
          }
        }
      }
    }
    assert.equal(broken.length, 0,
      report('季度結算頁：有行動跑到一半丟錯，那一項的結算句收不到（行動、能力、種子、丟出來的那一句）', broken));
    assert.ok(lines >= 60, '只收到 ' + lines + ' 行結算句，探針壞了');
    assert.deepEqual([...new Set(bad)].slice(0, 12), [], '季度結算頁印出了 usd() 產不出來的金額：');
    for (const [value, want] of [[999.4, '$999M'], [999.5, '$1.0B'], [999.99, '$1.0B'], [-999.6, '-$1.0B'],
      [999499, '$999B'], [999500, '$1.00T'], [999999, '$1.00T']]) {
      assert.equal(usd(value), want, 'usd(' + value + ')');
    }
  });

  test('行動選單的「資金不足」印的是換算後的金額', async () => {
    await import('../../src/registry.mjs');
    const { ACTIONS } = await import('../../src/actions.mjs');
    const { actionItems } = await import('../../src/loop.mjs');
    const { costOf } = await import('../../src/derive.mjs');
    const bad = [];
    let seen = 0;
    for (const cap of [20, 45, 75, 95]) {
      const state = await makeState({ cap, compute: 30 + cap, money: 0 });
      state.dawn.revealed = true;
      for (const it of actionItems(state)) {
        if (!/資金不足/.test(it.reason || '')) continue;
        seen++;
        const a = ACTIONS.find((x) => x.id === it.value);
        const want = usdUp(costOf(state, a));
        if (!it.reason.includes(want)) bad.push(`cap ${cap} ${it.label}：寫「${it.reason}」，應該是 ${want}`);
      }
    }
    assert.ok(seen >= 4, `只有 ${seen} 個行動被標成資金不足，探針壞了`);
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

/* ═══════════ 一點能力的價碼：曲線本身 ═══════════ */

describe('一點能力的價碼：前段與後段', () => {
  /*
   * 「一點能力的價碼」的定義在 MAINTENANCE 的『數值規則』：eraInflation(v) / gainDecay(v)。
   * 東西越貴（eraInflation）與同樣的投入換到越少（gainDecay），兩條疊起來才是那個倍率。
   */
  const unit = (v) => eraInflation(v) / gainDecay(v);
  const step = (v) => unit(v + 10) / unit(v);
  /* gainDecay 的轉折在 50，所以前段與後段各自是一個常數 */
  const FRONT = step(20);
  const BACK = step(60);

  test('曲線本身：前段與後段各自是平的，而且後段更陡', () => {
    for (const v of [10, 20, 30, 40]) {
      assert.ok(Math.abs(step(v) - FRONT) < 0.01, `前段在 ${v} 不平：${step(v).toFixed(3)}`);
    }
    for (const v of [50, 60, 70, 80, 90]) {
      assert.ok(Math.abs(step(v) - BACK) < 0.01, `後段在 ${v} 不平：${step(v).toFixed(3)}`);
    }
    assert.ok(BACK > FRONT, '後段應該比前段陡');
  });
});

/* ═══════════ 行動：選單上的價碼 = run() 真的扣掉的錢 ═══════════ */

describe('出口管制：選單顯示的價碼就是實扣的金額', () => {
  /*
   * costOf() 決定兩件事：選單上印的那個金額，以及「資金不足」要不要把它
   * 反白掉。run() 直接寫 state.money 的話，兩邊會各走各的曲線 ——
   * 玩家看到一個買不起的價錢，付掉的卻是另一個。
   */
  const at = async (cap) => {
    const state = await makeState({ cap, compute: 30 + cap, money: 5e9 });
    state.dawn.revealed = true;
    return state;
  };

  test('每一個能力水位上，costOf 與實扣一致', async () => {
    const { ACTION_EXPORT } = await import('../../src/storylines/takeoff.mjs');
    const bad = [];
    for (const cap of [20, 40, 60, 80, 95]) {
      const state = await at(cap);
      const shown = ACTION_EXPORT.costOf(state);
      const before = state.money;
      ACTION_EXPORT.run(state);
      const paid = before - state.money;
      if (Math.abs(paid - shown) > 1e-9) {
        bad.push(`cap ${cap}：選單寫 ${usd(shown)}，實扣 ${usd(paid)}`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('實扣跟著紀元長大 —— 不是一個寫死的絕對金額', async () => {
    const { ACTION_EXPORT } = await import('../../src/storylines/takeoff.mjs');
    const paidAt = async (cap) => {
      const state = await at(cap);
      const before = state.money;
      ACTION_EXPORT.run(state);
      return before - state.money;
    };
    const lo = await paidAt(20), hi = await paidAt(80);
    assert.ok(hi > lo * 100,
      `cap 20 扣 ${usd(lo)}、cap 80 扣 ${usd(hi)} —— 這個行動沒有跟著紀元漲`);
  });
});

/* ═══════════ 事件：hint、能不能選的門檻、實扣、結算句要是同一個數字 ═══════════ */

describe('開源提案：選項上的金額、能不能選的門檻與實扣是同一條曲線', () => {
  const GATED = '開放給通過審查的學術機構';

  /** 反覆觸發開源提案直到它真的跑起來（它有冷卻與 40% 的出場機率）。 */
  async function fire(cap, money) {
    const { openSourceEvent } = await import('../../src/storylines/opensource.mjs');
    const state = await makeState({ cap, compute: 30 + cap, money, turn: 20 });
    for (let i = 0; i < 200; i++) {
      state.osCd = 0;
      state.log = [];
      const before = state.money;
      const { text } = await choose(() => openSourceEvent(state), 2);
      if (state.osCount) return { s: state, text, paid: before - state.money };
    }
    throw new Error('開源提案兩百次都沒有觸發，探針壞了');
  }

  test('選項印的金額 = 實際扣掉的金額 = 結算句寫的金額，而且跟著紀元長大', async () => {
    const bad = [];
    const paidBy = {};
    for (const cap of [30, 50, 75]) {
      const { s: state, text, paid } = await fire(cap, 5e9);
      const line = text.split('\n').find((l) => l.includes(GATED) && /\$/.test(l));
      assert.ok(line, `cap ${cap}：選單上找不到「${GATED}」那一行的金額`);
      paidBy[cap] = paid;
      if (!line.includes(usd(paid))) bad.push(`cap ${cap}：選項那一行沒有 ${usd(paid)} —— ${line.trim()}`);
      const settle = state.log.join('');
      if (!settle.includes('資金 -' + usd(paid))) {
        bad.push(`cap ${cap}：結算句沒有「資金 -${usd(paid)}」—— ${settle.trim()}`);
      }
    }
    /*
     * 三個數字一致還不夠 —— 三個一起寫死也會一致。
     * 這一條把它釘在曲線上：cap 30 到 cap 75 之間幣值差了兩個數量級以上。
     */
    if (!(paidBy[75] > paidBy[30] * 50)) {
      bad.push(`cap 30 扣 ${usd(paidBy[30])}、cap 75 扣 ${usd(paidBy[75])} —— 這個選項沒有跟著紀元漲`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('能不能選的門檻跟選項上的金額一致 —— 付得起就不該被標成資金不足', async () => {
    const { openSourceEvent } = await import('../../src/storylines/opensource.mjs');
    const { price } = await import('../../src/derive.mjs');
    const bad = [];
    for (const cap of [30, 50, 75]) {
      /* 手上的錢正好等於選項印的價碼：應該選得到 */
      const probe = await makeState({ cap, compute: 30 + cap });
      const cost = price(probe, 18);
      const state = await makeState({ cap, compute: 30 + cap, money: cost, turn: 20 });
      let text = '';
      for (let i = 0; i < 200 && !state.osCount; i++) {
        state.osCd = 0;
        text = (await choose(() => openSourceEvent(state), 1)).text;
      }
      assert.ok(state.osCount, '開源提案沒有觸發，探針壞了');
      const line = text.split('\n').find((l) => l.includes(GATED));
      if (line && line.includes('資金不足')) bad.push(`cap ${cap}：手上有 ${usd(cost)}，卻被標成資金不足`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

/* ═══════════ 金框：結算行寫的餽贈，要等於真的入帳的那一筆 ═══════════ */

/**
 * 把整頁接回一條字串再讀金額 —— wrap() 會把結算行折斷。
 *
 * 回傳的是 usd() 印出來的那個字串本身，不是反解回來的數字：
 * usd() 在 B 與 T 兩段只留一位有效數字，反解最多會差 5%，
 * 那個誤差比真正要檢查的漂移還大。
 */
const moneyClaimedIn = (text) => {
  const flat = text.split('\n').map((l) => l.trim()).join('');
  const m = /資金\s*\+\s*(\$[\d.]+[MBT])/.exec(flat);
  return m ? m[1] : undefined;
};

/** 跑一個金框，回傳「實際入帳」與「金框上寫的那個數字」。 */
async function goldGift(state, fn, n) {
  const before = state.money;
  const { text } = await choose(fn, n);
  return { got: state.money - before, claimed: moneyClaimedIn(text), text };
}

describe('星際之門：金框上的資金 = 真的入帳的資金', () => {
  test('第一期與第二期，兩個 cap 各量一次', async () => {
    const SG = await import('../../src/storylines/stargate.mjs');
    const bad = [];
    const firstBy = {};
    for (const cap of [20, 55]) {
      const state = await makeState({ cap, compute: 30 + cap, money: 5e8, stage: 4, turn: 30 });
      const first = await goldGift(state, () => SG.stargateOffer(state), 1);
      firstBy[cap] = first.got;
      if (first.claimed !== usd(first.got)) {
        bad.push(`第一期 cap ${cap}：金框寫 ${first.claimed || '（讀不到）'}，實際 ${usd(first.got)}`);
      }
      const second = await goldGift(state, () => SG.stargatePhase2(state), 1);
      if (second.claimed !== usd(second.got)) {
        bad.push(`第二期 cap ${cap}：金框寫 ${second.claimed || '（讀不到）'}，實際 ${usd(second.got)}`);
      }
    }
    if (!(firstBy[55] > firstBy[20] * 10)) {
      bad.push(`cap 20 拿 ${usd(firstBy[20])}、cap 55 拿 ${usd(firstBy[55])} —— 餽贈沒有跟著 giftInflation 走`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

describe('Χρησμός：三條發表路線的資金都要寫實話', () => {
  /** 名副其實那一場要 readiness ≥ 0.78、安全債 < 32、事故 ≤ 3。 */
  const leaderState = async (earned) => {
    const state = await makeState({
      cap: 85, compute: 120, money: 5e8, turn: 34,
      align: earned ? 85 * 0.86 : 85 * 0.60,
      debt: earned ? 20 : 40, incidents: earned ? 1 : 6,
    });
    for (const r of state.rivals) r.cap = 5;
    state.dawn.cap = 5;
    return state;
  };

  test('名副其實、留著那半句、只寫能力 —— 三條都對帳', async () => {
    const { oracleEvent } = await import('../../src/storylines/oracle.mjs');
    const bad = [];
    const cases = [
      ['名副其實', true, 1],
      ['留著那半句', false, 1],
      ['只講能力', false, 2],
    ];
    for (const [name, earned, n] of cases) {
      const state = await leaderState(earned);
      const { got, claimed } = await goldGift(state, () => oracleEvent(state), n);
      assert.ok(state.oracle, `${name}：發表會沒有跑起來，探針壞了`);
      if (claimed !== usd(got)) {
        bad.push(`${name}：金框寫 ${claimed || '（讀不到）'}，實際 ${usd(got)}`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

describe('隱藏事件：效果也要走 repriceRun', () => {
  /*
   * 隱藏事件是唯一一條沒有接上計價入口的內容路徑。沒接的後果不是報錯，
   * 是那一筆錢停在開局的幣值 —— 一筆「資金 +$15M」在一次訓練 $260B 的
   * 年代等於零，但頁面上還是那樣寫。
   */
  /** 把 quiet_good 以外的都標成看過，逼它一定抽到這一則。 */
  async function fireQuietGood(cap) {
    const { SECRETS } = await import('../../src/storylines/secret.mjs');
    const { secretEvent } = await import('../../src/storylines/opensource.mjs');
    const state = await makeState({ cap, compute: 30 + cap, money: 1e6, trust: 60, turn: 30 });
    for (const e of SECRETS) if (e.id !== 'quiet_good') state.seen[e.id] = true;
    for (let i = 0; i < 400; i++) {
      state.secretCd = 0;
      const before = state.money;
      const text = await render(() => secretEvent(state));
      if (state.seen.quiet_good) return { got: state.money - before, claimed: moneyClaimedIn(text), text };
    }
    throw new Error('quiet_good 四百次都沒有觸發，探針壞了');
  }

  test('畫面上的資金 = 實際入帳，而且跟著 giftInflation 長大', async () => {
    const bad = [];
    const lo = await fireQuietGood(50);
    const hi = await fireQuietGood(85);
    for (const [name, r] of [['cap 50', lo], ['cap 85', hi]]) {
      if (r.claimed !== usd(r.got)) {
        bad.push(`${name}：畫面寫 ${r.claimed || '（讀不到）'}，實際 ${usd(r.got)}`);
      }
    }
    if (!(hi.got > lo.got * 5)) {
      bad.push(`cap 50 拿 ${usd(lo.got)}、cap 85 拿 ${usd(hi.got)} —— 沒有走計價入口`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

/* ═══════════ 團隊：兩個畫面寫同一個人，要印同一個數字 ═══════════ */

/** 真正入帳的那一筆：tickEconomy 的「團隊」欄只有這一行在寫。 */
async function realIncome(cap, m) {
  const { tickEconomy } = await import('../../src/economy.mjs');
  const state = await makeState({ cap, compute: 30 + cap, money: 1e7 });
  state.staff = [{ ...m }];
  state.acct = {};
  tickEconomy(state);
  return state.acct['團隊'];
}

/** 名冊那一頁，隊上只放那一個人。 */
async function rosterText(cap, m) {
  const { rosterScreen } = await import('../../src/roster.mjs');
  const state = await makeState({ cap, compute: 30 + cap, money: 1e7 });
  state.staff = [{ ...m }];
  return render(() => rosterScreen(state));
}

describe('研究員的季度貢獻：名冊、招募與帳上是同一筆錢', () => {
  const WHO = 'brenner';        // money: 7 的那一位

  /** 招募畫面只替「被選中」的那一列畫說明，所以要先按一次 ↓。 */
  async function hireText(cap, m) {
    const { ROSTER, hireMenu } = await import('../../src/roster.mjs');
    const state = await makeState({ cap, compute: 30 + cap, money: 1e7, stage: 4, trust: 90 });
    state.lostStaff = ROSTER.filter((x) => x.id !== m.id).map((x) => ({ ...x }));
    const { text } = await drive(() => hireMenu(state), ['down', 3]);
    return text;
  }

  test('兩個畫面印的都是換算後的值，而且就是帳上那一筆', async () => {
    await import('../../src/registry.mjs');
    const { ROSTER } = await import('../../src/roster.mjs');
    const m = ROSTER.find((x) => x.id === WHO);
    assert.ok(m && m.money, `名冊裡找不到帶 money 的 ${WHO}`);
    const bad = [];
    for (const cap of [5, 50]) {
      const real = await realIncome(cap, m);
      const rt = await rosterText(cap, m);
      const ht = await hireText(cap, m);
      if (!rt.includes(usd(real))) {
        bad.push(`cap ${cap} 名冊畫面沒有 ${usd(real)} —— ${(rt.split('\n').find((l) => l.includes('/季')) || '').trim()}`);
      }
      if (!ht.includes(usd(real))) {
        bad.push(`cap ${cap} 招募畫面沒有 ${usd(real)} —— ${(ht.split('\n').find((l) => l.includes('每季')) || '').trim()}`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

describe('傳奇人物的每季津貼：傳奇頁、名冊與帳上是同一筆錢', () => {
  /*
   * 傳奇加入那一頁的效果字串走 repriceRun，而 repriceRun 對進帳的換算是
   * giftInflation；同一筆津貼真正入帳走的是 revenueInflation。兩條曲線不一樣，
   * 所以在那一頁上寫死一個 `$NNM` 的話，玩家會在同一局裡看到兩個數字
   * 指同一筆錢，而且兩個都不會變紅。
   *
   * 探針放 cap 20 與 cap 62：前段兩條曲線只差一成多，看起來像四捨五入；
   * 後段差到兩倍以上。只量一個點的話分不出是漂了還是圓了。
   */

  /** 傳奇到來那一頁在抉擇頁按 1 收下，畫出來的成品（含抉擇頁），以及畫完的能力（fx 可能動了 cap）。 */
  async function legendPage(cap, L) {
    const { grantLegend } = await import('../../src/legends/legends.mjs');
    const state = await makeState({ cap, compute: 30 + cap, money: 1e7 });
    const { text } = await choose(() => grantLegend(state, L), 1);
    return { text, cap: state.cap, asked: text.split('\n').some((l) => l.trim() === '你要怎麼做？') };
  }

  test('每一位帶 m.money 的傳奇，兩個畫面與帳上是同一個數', async () => {
    await import('../../src/registry.mjs');
    const { LEGENDS } = await import('../../src/legends/legends.mjs');
    const paid = LEGENDS.filter((L) => L.m && L.m.money);
    assert.ok(paid.length >= 4, `只找到 ${paid.length} 位帶津貼的傳奇，探針壞了`);
    const bad = [];
    for (const cap of [20, 62]) {
      for (const L of paid) {
        const page = await legendPage(cap, L);
        if (!page.asked) bad.push(`cap ${cap} ${L.m.id}：到來那一頁沒有停在抉擇頁`);
        const want = usd(await realIncome(page.cap, L.m));
        const line = page.text.split('\n').find((l) => /每季\s*\+\s*\$/.test(l));
        if (!line) bad.push(`cap ${cap} ${L.m.id}：傳奇頁一個字都沒提每季津貼`);
        else if (!line.includes(want)) bad.push(`cap ${cap} ${L.m.id} 傳奇頁寫「${line.trim()}」，帳上是 ${want}`);
        const rt = await rosterText(page.cap, L.m);
        if (!rt.includes(want)) bad.push(`cap ${cap} ${L.m.id}：名冊頁沒有 ${want}`);
      }
    }
    assert.deepEqual(bad, [], '同一筆津貼，三個地方要印同一個數：\n  ' + bad.join('\n  '));
  });
});

describe('團隊道德壓力：括號裡要交代 strainOf 全部五項', () => {
  /*
   * 少寫 readiness < 0.52（+2.2）與 risk > 70（+1.5）的話，這兩項加起來 3.7，
   * 單獨就跨得過最高級的門檻 3 —— 玩家會看到「隨時會有人遞辭呈」，
   * 而括號裡三個數字全是 0，找不出原因。
   *
   * 不比對字面，比的是「動了那一項，那幾行會不會跟著變」。
   * 五個探針都待在最高級裡，所以變的不會是前面那個評語。
   */
  const BASE = { cap: 60, compute: 90, sins: 4, coverups: 0, heat: 0, risk: 20 };

  async function rows(over) {
    const { rosterScreen } = await import('../../src/roster.mjs');
    const state = await makeState({ ...BASE, ...over });
    state.staff = [];
    state.risk = (over && over.risk) ?? BASE.risk;
    const text = await render(() => rosterScreen(state));
    const ls = text.split('\n');
    const i = ls.findIndex((l) => l.includes('團隊道德壓力'));
    assert.ok(i >= 0, '名冊畫面找不到團隊道德壓力那一段');
    return ls.slice(i, i + 3).join('|');
  }

  test('五項輸入各動一次，那一段都要跟著變', async () => {
    const { strainOf } = await import('../../src/derive.mjs');
    const base = await rows({});
    const probes = [
      ['掩蓋', { coverups: 1 }],
      ['爭議決策', { sins: 5 }],
      ['事故餘溫', { heat: 1 }],
      ['就緒度', { align: 60 * 0.48 }],
      ['風險', { risk: 82 }],
    ];
    const bad = [];
    for (const [name, over] of probes) {
      const state = await makeState({ ...BASE, ...over });
      state.risk = over.risk ?? BASE.risk;
      assert.ok(strainOf(state) >= 3, `${name} 的探針掉出最高級了，比較會被評語污染`);
      if (await rows(over) === base) bad.push(`動了 ${name}，畫面上那一段一個字都沒變`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});
