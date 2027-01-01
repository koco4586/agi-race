/*
 * 內文裡的金額。
 *
 * 遊戲裡的每一筆錢都是用「一家 2026 年新創」的尺度寫死在內容裡的，
 * 顯示的時候才乘上當期物價（derive.mjs 的 BASE / repriceTxt）。那條換算
 * 只比對 `$NNM` 這一個形狀，而且只有三個地方會呼叫它：選項的 hint、選項的
 * tag、fx 的結算句。**內文（b）不在裡面。**
 *
 * 所以內文裡寫死的金額有兩種死法，都不會報錯：
 *   中文寫的      「一千八百萬美元」——  永遠不會換算，L8 的玩家實付 $127M
 *   $NNM 寫的     沒有人呼叫 repriceTxt 的話，印出來還是基準幣值
 *
 * 兩種的後果一樣：同一格的 hint 印當期價、內文印 2026 年的價，
 * 玩家看得到兩個不同的數字指同一筆錢，而且沒有任何東西會變紅。
 *
 * 這一檔就是那個會變紅的東西。
 *
 * ── 掃不到的那一半 ─────────────────────────────────────────────────────
 *
 * 最後一段的掃描走 POOLS 那張表，也就是「有匯出的內容池」。有一批頁面是在
 * 函式裡就地組字串的，沒有任何池子拿得到它們，所以這一支綠燈不代表它們乾淨：
 *
 *   historics-1.mjs   opaquePlanEvent · dawnContactEvent
 *   stargate.mjs      stargateOffer · stargatePhase2
 *   opensource.mjs    openSourcePage · secretEvent
 *   accord.mjs        signAccord · accordAskPage · accordRefusePage · haltAskPage · haltPressPage · haltHoldPage ·
 *                     selfAskPage · selfResultPage
 *                     PUSH_NEWS（簽約後四家各兩句，季末新聞）
 *   oracle.mjs        oracleEvent
 *   patron.mjs        patronEvent
 *   dawn.mjs          dawnReport
 *   incidents.mjs     incidentHead · fireIncident · rollLeak
 *   economy.mjs       rivalEcho · rollPlayerIncident · nearMiss
 *   safety.mjs        riskRevealPage · alignUnlockPage · redteamUnlockPage
 *   rules.mjs         rulesScreen
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { load, makeState } from '../helpers.mjs';

await import('../../src/registry.mjs');                      // 併完擴充包才是遊戲真正跑的那份
const { seedRng, unseedRng, usd } = await import('../../src/core/util.mjs');
const { repriceRun, smallSpendInflation } = await import('../../src/derive.mjs');
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { optionCurve, optionItems } = await import('../../src/events.mjs');
const { bodyOf } = await import('../../src/screens.mjs');

/** 一段文字裡所有印出來的金額（usd() 的輸出形狀）。 */
const shownIn = (t) => String(t ?? '').match(/\$[\d.]+[MBT]/g) || [];

const evt = (id) => {
  const e = MINOR.find((x) => x.id === id);
  assert.ok(e, `內容池裡找不到 ${id} —— 這一檔掃的東西搬家了`);
  return e;
};

describe('內文裡的金額跟著當期幣值走', () => {
  /*
   * 能力 62 的玩家：物價已經離開局遠得多，基準幣值跟當期價差一個量級。
   * 沒有差開的話這一檔全部會假綠 —— 兩邊都印 $18M 也算「對得上」。
   */
  const CAP = 62;

  test('api_distill：內文講的那一筆，就是選項上那一筆', async () => {
    const state = await makeState({ cap: CAP });
    const e = evt('api_distill');
    const inBody = shownIn(bodyOf(e.b, state, {}).join('\n'));
    const inHints = shownIn(optionItems(state, e).map((i) => i.hint).join(' '));
    assert.equal(inBody.length, 1,
      '內文應該只講那一筆進帳，而且要印得出來（實際印到的：' + inBody.join('、') + '）');
    assert.ok(inHints.includes(inBody[0]),
      '內文印 ' + inBody[0] + '，選項上寫的是 ' + inHints.join('、') +
      ' —— 兩個數字指的是同一筆錢');
    assert.ok(!inBody.includes('$18M'),
      '印的是基準幣值 $18M，表示換算沒有吃到這一行');
  });

  test('open_weights_hearing：回頭提起那一筆，印的也是當期幣值', async () => {
    const state = await makeState({ cap: CAP });
    state.chose = { api_distill: 1 };            // 當初收下了那筆學費，這一段才會出現
    const e = evt('open_weights_hearing');
    const inBody = shownIn(bodyOf(e.b, state, {}).join('\n'));
    const paid = shownIn(optionItems(state, evt('api_distill')).map((i) => i.hint).join(' '));
    assert.equal(inBody.length, 1,
      '那一段回聲應該印出當年那筆學費（實際印到的：' + inBody.join('、') + '）');
    assert.ok(paid.includes(inBody[0]),
      '回聲印 ' + inBody[0] + '，api_distill 那一格寫的是 ' + paid.join('、'));
  });

  test('probe_finding：罰款印的是它自己扣掉的那一筆', async () => {
    const state = await makeState({ cap: CAP });
    const f = CHAIN_FOLLOWUPS.probe_finding;
    const before = state.money;
    /* runPending 就是這樣跑的：帶 true，走 smallSpendInflation */
    repriceRun(state, () => f.fx(state, {}), '後續', true);
    const spent = before - state.money;
    assert.ok(spent > 0, '這一則後續應該是扣錢的');
    const inBody = shownIn(bodyOf(f.b, state, {}).join('\n'));
    assert.deepEqual(inBody, [usd(spent)],
      '內文說的罰款要等於帳上真的扣掉的 ' + usd(spent));
  });
});

/*
 * 回呼寫的是幾年前的事，所以它該印的不是「現在這筆錢值多少」，
 * 而是玩家當年真的刷出去的那個數字。chainMark 蓋在 data 上，
 * 但蓋章的那一刻（runVerbs 裡）money 還是基準幣值 —— 金額是 repriceRun
 * 換算完才回頭蓋上去的。這一段檢查的就是那個時序。
 */
const CAP = 62;

/** 這七處回呼會把當年那一筆印出來。少一處就是有人把數字寫回去了。 */
const PRINTS_PAID = [
  'poached_arrives', 'probe_market_ban', 'provenance_standard', 'quirk_named',
  'town_deal_leaks', 'town_votes_yes', 'whistleblower_returns',
].sort();

const OPTIONS = [];
const collect = (pool, key, e) => {
  if (!e || !Array.isArray(e.opts)) return;
  e.opts.forEach((o, i) => OPTIONS.push({ where: `${pool} ${key} 第 ${i + 1} 個選項`, o }));
};
MINOR.forEach((e, i) => collect('小事件', e.id || '#' + i, e));
CHAINS.forEach((e, i) => collect('連鎖', e.id || '#' + i, e));
for (const [k, f] of Object.entries(CHAIN_FOLLOWUPS)) collect('後續', k, f);

/** 把一個選項跑成「玩家真的按下去」那一刻 —— 跟 choiceEvent 同一支、同樣 mild（optionCurve）。 */
async function fire(o) {
  const state = await makeState({ cap: CAP });
  state.pending = [];
  state.log = [];
  const before = state.money;
  seedRng(7);                                    // 有些 fx 會擲骰
  try { repriceRun(state, () => o.fx(state, {}), '選項', optionCurve(o)); } finally { unseedRng(); }
  return { state, spent: before - state.money, sched: state.pending };
}

/** 全部「有蓋章」的排程：{ where, id, data, spent, state }。 */
async function allMarks() {
  const rows = [];
  const loose = [];
  for (const { where, o } of OPTIONS) {
    const { state, spent, sched } = await fire(o);
    for (const p of sched) {
      if (typeof p.data.t0 === 'number') rows.push({ where, id: p.id, data: p.data, spent, state });
      else if ('paid' in p.data) loose.push(where + ' → ' + p.id);
    }
  }
  return { rows, loose };
}

describe('連鎖回呼印的是當年真正付的那一筆', () => {
  test('蓋章蓋在換算之後 —— 金額等於帳上真的扣掉的那一筆', async () => {
    const state = await makeState({ cap: CAP });
    assert.ok(smallSpendInflation(state) > 2,
      '探針的物價要離基準夠遠，否則「換算前蓋章」跟「換算後蓋章」印出來一樣，這條會假綠');
    const { rows, loose } = await allMarks();
    assert.ok(rows.length >= 25, `只掃到 ${rows.length} 個蓋了章的排程，掃描壞了`);
    assert.deepEqual(loose, [], '沒有蓋章的排程不該被蓋上金額：\n  ' + loose.join('\n  '));
    const bad = [];
    for (const r of rows) {
      if (r.spent > 0) {
        if (!(Math.abs(r.data.paid - r.spent) < 1e-6)) {
          bad.push(`${r.where} → ${r.id}：蓋了 ${r.data.paid}，帳上扣的是 ${r.spent}`);
        }
      } else if ('paid' in r.data) {
        bad.push(`${r.where} → ${r.id}：沒有花錢卻蓋了 ${r.data.paid}`);
      }
    }
    assert.deepEqual(bad, [],
      '蓋章的金額對不上，回呼就會拿一個玩家沒付過的數字去講故事：\n  ' + bad.join('\n  '));
  });

  test('七處回呼印出來的就是蓋在章上的那一筆', async () => {
    const { rows } = await allMarks();
    const printed = new Set();
    const bad = [];
    for (const r of rows) {
      const f = CHAIN_FOLLOWUPS[r.id];
      if (!f || r.data.paid === undefined) continue;
      const body = bodyOf(f.b, r.state, r.data).join('\n');
      if (/NaN|undefined/.test(body)) { bad.push(r.id + ' 印出了 NaN／undefined'); continue; }
      const shown = shownIn(body);
      if (!shown.length) continue;
      printed.add(r.id);
      if (!shown.includes(usd(r.data.paid))) {
        bad.push(`${r.id}：內文印 ${shown.join('、')}，當年付的是 ${usd(r.data.paid)}`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
    assert.deepEqual([...printed].sort(), PRINTS_PAID,
      '會印當年那一筆的回呼變了 —— 少掉的那一處不會報錯，只會安靜地又寫死一個數字');
  });

  test('沒蓋章的連鎖（data 是 {}）退回不帶數字的寫法', async () => {
    /*
     * 排程的時候不寫 mark: true，data 就是 {}，paid 是 undefined。
     * --audit 與 --preview 也一律傳 {} —— 所以這是天天都會走到的那一條路，
     * 不是邊界。退不回去的話印出來是 $NaN。
     */
    const state = await makeState({ cap: CAP });
    const bad = [];
    for (const [k, f] of Object.entries(CHAIN_FOLLOWUPS)) {
      const body = bodyOf(f.b, state, {}).join('\n') +
                   (typeof f.t === 'function' ? f.t(state, {}) : f.t || '');
      if (/NaN|undefined/.test(body)) bad.push(k);
    }
    assert.deepEqual(bad, [], '這些回呼沒有不帶數字的寫法：\n  ' + bad.join('\n  '));
    for (const id of PRINTS_PAID) {
      assert.deepEqual(shownIn(bodyOf(CHAIN_FOLLOWUPS[id].b, state, {}).join('\n')), [],
        id + ' 沒蓋章的時候還是印了金額');
    }
  });
});

/*
 * ── 內容池裡的中文金額 ─────────────────────────────────────────────────
 *
 * 走資料結構，不走行比對：六千多行裡大部分是內容字串，而 echo() 的分支只有在
 * 「當初那樣選過」的狀態下才展開 —— 掃原始碼的行會同時掃到考據、掃不到分支。
 * Git Bash 的 grep 又比對不到中文字元類（C locale 逐位元組比對），所以掃描
 * 一律寫在這裡。
 *
 * 比對的形狀是「數字＋量級」，量級是 萬／億／兆，後面接不接「美元」都算 ——
 * 「這一季的公益預算是兩千萬」跟「八千萬美元」都會列出來。
 * 代價是量詞也長這樣（兩百萬個壓縮檔、四萬兩千劑、十萬年），所以看後綴排掉，
 * 排不掉的走 EXEMPT。
 */
const POOLS = [
  /* registry.mjs 是就地併的，所以下面這幾個已經含了擴充包，不必另外列 */
  ['event-pack-1.mjs', 'MINOR'],            // 119：併完 event-pack-2/3/4
  ['event-pack-1.mjs', 'CHAINS'],           //  17：併完癌症那條與 GIFT_CHAINS
  ['event-pack-1.mjs', 'FLAVOR'],           // 127：最後四十二則讀開局（台北十八則、開源那一格二十四則），前面四則是四家之間
  ['followups.mjs', 'CHAIN_FOLLOWUPS'],     //  52：併完七個 followup 池
  ['historics-1.mjs', 'HISTORICS'],         //  19：併完 historics-2
  ['legends.mjs', 'LEGENDS'],               //  13：併完 legends-extra 與 real-people
  ['roster.mjs', 'ROSTER'],                 //  18：併完 ROSTER_EXTRA
  ['actions.mjs', 'ACTIONS'],               //  13：併完出口管制與共管那兩個行動
  ['endings.mjs', 'ENDINGS'],               //  12：併完 UNITED 與 AUTHORITARIAN
  ['incidents.mjs', 'INCIDENTS'],           //   3 層：併完 INCIDENTS_EXTRA
  ['milestones.mjs', 'MILESTONES'],         //  20
  ['secret.mjs', 'SECRETS'],                //  10
  ['accord.mjs', 'PACT_EVENTS'],            //   9
  ['accord.mjs', 'TALK_EVENTS'],            //   6
  ['accord.mjs', 'ACCORD_STAGES'],          //   3
  ['rival-events.mjs', 'RIVAL_EVENTS'],     //  對手的升級格
  ['rival-events.mjs', 'RIVAL_VISITS'],     //  對手的拜訪格
  ['rival-events.mjs', 'RIVAL_AFTERMATH'],  //  結算頁的段落，四家 × 七格
  ['opinion.mjs', 'PUBLIC_EVENTS'],         //   9
  ['opinion.mjs', 'STAGE_EVENTS'],          //   7
  ['opinion.mjs', 'STAGE_BODY'],            //   1 格 × 6 段，升階頁按開局換的內文
  ['opinion.mjs', 'LEVEL_REACTIONS'],       //  11
  ['rival-events.mjs', 'RIVAL_NEWS'],       //   4 家 × 4 層
  ['rival-events.mjs', 'RIVAL_GONE3'],      //   3 家，第三級那一家解散的那一句
  ['rival-events.mjs', 'RIVAL_OS_REPLY'],   //   1 家 × 3 句，完整開源那一季的回應
  ['reid.mjs', 'REID'],                     //   1 個人
  ['state.mjs', 'COMPANIES'],               //   4
  ['state.mjs', 'DIFFS'],                   //   4
];

/*
 * 豁免。每一條都是「換算了才是錯的」或「那根本不是錢」，
 * 比對的是整句裡的一小段 —— 句子被改寫的時候豁免就失效，這一支會變紅，
 * 而那正是我們要的：改過的句子要重新看一次。
 */
const EXEMPT = [
  /* 真實世界的數字：考據欄對得上，跟著遊戲物價漂就變成假的 */
  ['那個數字是一年二十二億美元', '那支機隊的部署成本，考據欄裡有出處'],
  ['平均一年二十二億美元', '同上，內文那一句'],
  ['十八億到三十一億之間', '同上，三個團隊重算的區間'],
  ['一年二十二億　六十個國家付得起', '同上，時間線那一行'],
  ['募了七億七千萬美元', '那家公司開發新藥的十五年間募到的錢'],
  ['一千六百萬成交', '那家公司破產拍賣的成交價'],
  ['四千四百萬美元', '那個人被收購時的價格'],
  ['數十億美元', '那條路線後來吸走的研究經費'],
  ['幾百億到上兆', '那次斷網的經濟損失估計'],
  ['一萬兩千美元', '那條合成路徑的器材總成本'],
  ['四十萬歐元', '那條電網被切掉一小時的損失'],
  ['1,800 億美元', '某國宣布的算力投資'],
  ['沉沒成本九億', '那個三十年計畫自己的帳，fx 沒有動到玩家的資金'],
  /* 第三方開的價，不在玩家帳上，也沒有任何選項或 fx 對應這個數字 */
  ['獎金三萬美元', '匿名帳號開的懸賞'],
  ['懸賞金額變成了六萬', '同上，發律師信之後對方加碼'],
  ['單筆超過十萬美元', '那是人工核准的門檻，不是付出去的一筆'],
  /* 長得像金額，但數的不是錢 */
  ['大約二十六萬', '那些電廠僱用的人數'],
  ['下載量破千萬', '下載次數'],
  ['第一年，四萬', '被放回去的身分數'],
  ['賣掉八十萬', '賣掉的劑數'],
  ['乘上兩億', '攝影機的支數'],
  ['人口不到兩千萬', '那個國家的人口'],
  ['從三十萬到五十萬', '那場氣旋的死亡人數估計'],
  ['token 用量多了一百萬', 'token 的用量'],
  ['token 使用量多了一百萬', 'token 的使用量'],
  ['下載量破百萬', '下載次數'],
];

describe('內容池裡不准再有寫死的中文金額', () => {
  const CORE = '0-9０-９〇零一二三四五六七八九十百千兩廿卅';
  const MAG = '萬億兆';
  const SEP = '，,.點到至約多餘幾上 ';           // 夾在數字中間、但本身不是數字的
  const RUN = new RegExp('[' + CORE + SEP + MAG + ']+', 'g');
  const HEAD = new RegExp('^[' + SEP + ']*');
  const TAIL = new RegExp('[' + SEP + ']+$');
  const HAS_MAG = new RegExp('[' + MAG + ']');
  const HAS_CORE = new RegExp('[' + CORE + ']');
  /*
   * 量詞。數字後面緊接著這些字的時候，數的不是錢。
   * 「元」「塊」「美」不在裡面 —— 那幾個正好是要列出來的。
   */
  const UNITS = new Set([...(
    '人個位名家戶張台部支隻顆件份本冊卷篇則頁字句段行條項種類場局回次遍趟輪屆期級層' +
    '組批群隊對雙副套打排列座棟幢間所處里坪畝桶箱袋瓶罐杯碗盤束朵棵根枝粒團串通封票' +
    '席案宗起樁幕章集首幅頭匹輛艘架節秒分時天日週月季年度歲步倍成劑克噸瓦米尺寸筆')]);

  /* 任何 id 都當成「當初選了第 k 項」，一次展開所有 echo 分支 */
  const everyChoice = (k) => new Proxy({}, { has: () => true, get: () => k });
  /*
   * 這幾個鍵不是給玩家看的字，或者跑起來會動到 state。refBy 是考據照開局換字的那一張表（events.mjs 的 refOf 讀），
   * 值跟 ref 同一類：現實的出處，裡面的金額是那一筆真的數字，不是遊戲裡的價碼
   */
  const SKIP = new Set(['ref', 'refBy', 'r', 'fx', 'run', 'when', 'cond', 'can', 'unlock', 'p',
    'costOf', 'color', 'id', 'key', 'w', 'at', 'lv', 'flag', 'after', 'gold', 'rainbow']);

  test('數字＋量級只准出現在量詞或豁免名單上', async () => {
    const probes = [];
    for (const k of [0, 1, 2, 3]) {
      const state = await makeState({ cap: 55, turn: 24, alignSeen: true });
      state.chose = everyChoice(k);
      state.acts = everyChoice(4);
      state.marks = everyChoice(8);
      probes.push(state);
    }
    const DATA = [{}, { t0: 12, y: 2030, q: 3, paid: 4321 }];

    const seen = new Set();                      // 不同探針會重複走到同一句
    const hits = new Map();                      // 訊息 → 命中的整句
    const look = (where, s) => {
      if (typeof s !== 'string' || !s) return;
      seen.add(s);
      for (const m of s.matchAll(RUN)) {
        const head = m[0].match(HEAD)[0];
        const run = m[0].slice(head.length).replace(TAIL, '');
        if (!HAS_MAG.test(run) || !HAS_CORE.test(run)) continue;
        const rest = s.slice(m.index + head.length + run.length).replace(/^[ 　]+/, '');
        if (UNITS.has(rest[0]) || /^[A-Za-z]/.test(rest)) continue;   // 量詞、token 那種單位
        if (EXEMPT.some(([snippet]) => s.includes(snippet))) continue;
        hits.set(where + '  ' + run + '\n    ' + s, s);
      }
    };
    const walk = (where, v, state, data, depth) => {
      if (v == null || depth > 6) return;
      if (typeof v === 'string') return look(where, v);
      if (typeof v === 'function') {
        let out;
        try { out = v(state, data); } catch { return; }
        return walk(where, out, state, data, depth + 1);
      }
      if (Array.isArray(v)) return v.forEach((x, i) => walk(where + '[' + i + ']', x, state, data, depth + 1));
      if (typeof v !== 'object') return;
      for (const [k, x] of Object.entries(v)) {
        if (!SKIP.has(k)) walk(where + '.' + k, x, state, data, depth + 1);
      }
    };

    const missing = [];
    for (const [mod, name] of POOLS) {
      const pool = (await load(mod))[name];
      if (!pool) { missing.push(mod + ' 的 ' + name); continue; }
      const items = Array.isArray(pool) ? [...pool.entries()] : Object.entries(pool);
      for (const [key, item] of items) {
        for (const state of probes) for (const d of DATA) walk(name + '#' + key, item, state, d, 0);
      }
    }
    assert.deepEqual(missing, [],
      '這些池子沒有匯出，掃描會安靜地跳過它們：\n  ' + missing.join('\n  '));
    assert.ok(seen.size >= 5000, `只掃到 ${seen.size} 句，掃描壞了`);

    /* 分層的池子要走到底：RIVAL_NEWS 的句子在深度 2，walk 的深度上限壓得比它淺，整池就安靜地掃不到 */
    const { RIVAL_GONE3, RIVAL_NEWS, RIVAL_OS_REPLY } = await import('../../src/events/rival-events.mjs');
    const unwalked = [...Object.values(RIVAL_NEWS).flat(2), ...Object.values(RIVAL_GONE3),
      ...Object.values(RIVAL_OS_REPLY).flat()]
      .filter((said) => !seen.has(said));
    assert.deepEqual(unwalked, [], '對手動態有這幾句沒被掃到：\n  ' + unwalked.join('\n  '));

    /* 豁免生鏽了要報出來：句子改寫之後，留在名單上的那一條就一句都比對不到 */
    const stale = EXEMPT.filter(([snippet]) => ![...seen].some((s) => s.includes(snippet)))
      .map(([snippet, why]) => snippet + '（' + why + '）');
    assert.deepEqual(stale, [],
      '豁免名單上這幾條已經對不到任何一句了：\n  ' + stale.join('\n  '));

    assert.deepEqual([...hits.keys()].sort(), [],
      '中文寫的金額永遠停在 2026 年的幣值，換算吃不到，而且沒有任何東西會變紅：\n  ' +
      [...hits.keys()].sort().join('\n  '));
  });
});
