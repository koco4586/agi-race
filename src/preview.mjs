import { ACTIONS, TREATY_BREAKS } from './actions.mjs';
import { aftermathLines } from './aftermath.mjs';
import { moodWord, stageName, stageOpened, STAGES } from './core/tables.mjs';
import { flush, goldBox, menuLines, out, rainbowBox, setNoPause } from './core/term.mjs';
import { bodyRows, C, fit, labelWidth, pad, refRows, round0, rule } from './core/util.mjs';
import { screenW, seedRng, titleRule, unseedRng } from './core/util.mjs';
import { header } from './dashboard.mjs';
import { DEAN_QUOTES, debtDropText, gameDate, recomputeRisk } from './derive.mjs';
import { autoColor, optionItems } from './events.mjs';
import { CHAINS, MINOR } from './events/event-pack-1.mjs';
import { RIVAL_EVENTS, RIVAL_NEWS, RIVAL_VISITS } from './events/rival-events.mjs';
import { legendPerkLines, LEGENDS, personItems } from './legends/legends.mjs';
import { actionItems } from './loop.mjs';
import { stagePage } from './opinion.mjs';
import { rivalScreen } from './rivals.mjs';
import { candidates, hirePage, honorOf, ROSTER, rosterScreen } from './roster.mjs';
import { alignUnlockPage, redteamUnlockPage, riskRevealPage } from './safety.mjs';
import { askItems, bodyOf, eventLines, logRows } from './screens.mjs';
import { COMPANY_BY_KEY, DIFFS, newGame } from './state.mjs';
import { accordAskPage, accordRefusePage, haltAskPage, haltHoldPage, haltPressPage } from './storylines/accord.mjs';
import { selfAskPage, selfResultPage } from './storylines/accord.mjs';
import { credDoorsPage, dawnReportPage } from './storylines/dawn.mjs';
import { communityPage, openSourcePage, osBeatPage } from './storylines/opensource.mjs';
import { taipeiAskPage, taipeiDeclinePage, taipeiGoldPage } from './storylines/taipei.mjs';
import { tlEntryLines } from './timeline.mjs';

/* ═══════════ 版面預覽（`node agi-race.mjs --preview`）═══════════
 * 把每一種畫面各畫一份到 stdout 就結束，不進互動迴圈 —— 給人眼看版面用的。
 * 它自己捏一個中局的 state，所以不用真的玩到那裡。
 *
 * 跟 --audit 的分工：--audit 量的是行寬與高度那種數得出來的東西，
 * 量不到「選項的 hint 被截斷之後還讀不讀得懂」。那一種只有這一支看得見，
 * 而它需要的就是一雙眼睛。
 */

/*
 * 手寫的事件選單（有內文的抉擇頁）照遊戲帶 back，menuLines 才畫得出玩家在選項頁底下看到的那一句提示。
 * 預覽不讀鍵，叫不到它，所以什麼都不做。
 */
const noBack = async () => {};

/*
 * 開源那一家（hz 是 runPreview 那個中局狀態換成這一格，曙光已揭露）：行動選單游標停在出口管制灰項上、
 * 開源提案第一次那一頁（選單游標停在第一個灰項上）、曙光第一份簡報（沒有出口管制那一行）、
 * 三拍三頁（組頁是 opensource.mjs 的 osBeatPage，沒有選項、沒有框的那一種）、社群回饋每一頁（組頁是 communityPage），
 * 與升階那一頁六段（從前一階升上來，組頁是 opinion.mjs 的 stagePage，不含效果行）。
 */
function hangzhouPreview(hz) {
  const items = actionItems(hz);
  const at = items.findIndex((it) => it.value === 'export');
  out(); out(rule('═')); out();
  out('  ' + C.gray + '開源那一家的行動選單（游標停在灰項上）' + C.reset);
  menuLines({ title: gameDate(hz) + '：這一季，你要做什麼？',
    desc: ['民意：' + moodWord(hz.mood)[1] + '　　你的地位：' +
      stageName(hz.origin, hz.stage, stageOpened(hz))] }, items, at)
    .forEach((line) => out(line));
  flush();
  const osPage = openSourcePage(hz, 1);
  /* 游標停在第一個灰項：學術機構那一項在領先超過 OS_GATED_OPEN 的門檻時不灰，那時停在它下一項 */
  const osGrey = osPage.items.findIndex((it) => it.disabled);
  out(); out(rule('═')); out();
  out('  ' + C.gray + '開源那一家的開源提案第一次（游標停在灰項上）' + C.reset);
  osPage.story.forEach((line) => out(line));
  menuLines({ title: '你要怎麼回應？', allowQuit: false, confirm: 'number', back: noBack }, osPage.items, osGrey)
    .forEach((line) => out(line));
  flush();
  out(); out(rule('═')); out();
  out('  ' + C.gray + '開源那一家的曙光計畫第一份簡報' + C.reset);
  eventLines(dawnReportPage(hz, 1), hz, {}, true).forEach((line) => out(line));
  flush();
  for (let k = 1; osBeatPage(hz, k); k++) {
    out(); out(rule('═')); out();
    out('  ' + C.gray + '開源那一家的三拍第 ' + k + ' 頁' + C.reset);
    eventLines(osBeatPage(hz, k), hz, {}, true).forEach((line) => out(line));
    flush();
  }
  for (let k = 1; communityPage(hz, k); k++) {
    out(); out(rule('═')); out();
    out('  ' + C.gray + '開源那一家的社群回饋第 ' + k + ' 頁' + C.reset);
    eventLines(communityPage(hz, k), hz, {}, true).forEach((line) => out(line));
    flush();
  }
  for (let st = 1; st < STAGES.length; st++) {
    out(); out(rule('═')); out();
    out('  ' + C.gray + '開源那一家升到第 ' + st + ' 階的那一頁（不含效果行）' + C.reset);
    eventLines(stagePage(hz, st - 1, st), hz, {}, true).forEach((line) => out(line));
    flush();
  }
}

/*
 * 台北那一格（tp 是 runPreview 那個中局狀態換成這一格）：自己的兩期的抉擇頁（游標停在接受上）、接受之後的金框、
 * 拒絕第一期的結果頁（組頁是 storylines/taipei.mjs 的三支），與升到第一階那一頁（不含效果行）。
 */
function taipeiPreview(tp) {
  for (const phase of [1, 2]) {
    const ask = taipeiAskPage(tp, phase);
    out(); out(rule('═')); out();
    out('  ' + C.gray + '台北第 ' + phase + ' 期的抉擇（游標停在接受上）' + C.reset);
    menuLines(ask, ask.items, 0).forEach((line) => out(line));
    flush();
    out(); out(rule('═')); out();
    out('  ' + C.gray + '台北接受第 ' + phase + ' 期之後那一頁' + C.reset);
    eventLines(taipeiGoldPage(tp, phase, 10), tp, {}, true).forEach((line) => out(line));
    flush();
  }
  out(); out(rule('═')); out();
  out('  ' + C.gray + '台北拒絕第一期那一頁' + C.reset);
  eventLines(taipeiDeclinePage(tp, tp.rivals[0]), tp, {}, true).forEach((line) => out(line));
  flush();
  out(); out(rule('═')); out();
  out('  ' + C.gray + '台北升到第 1 階的那一頁（不含效果行）' + C.reset);
  eventLines(stagePage(tp, 0, 1), tp, {}, true).forEach((line) => out(line));
  flush();
  const hiring = hirePage(tp);
  out(); out(rule('═')); out();
  out('  ' + C.gray + '台北證明之前的招募選單（游標停在第一位本土研究員上）' + C.reset);
  menuLines(hiring, hiring.items, 1).forEach((line) => out(line));
  flush();
}

/*
 * 業界安全協定（sampleGame 是 runPreview 那個中局狀態，世界 L2 以上，那一項在選單上）：破局冷卻中的行動選單
 * （灰的理由是冷卻）、簽成之後的行動選單（同一項的第二種形狀），游標都停在那一項上，錢都給足 ——
 * 付得起才畫得出短說明，灰的理由也才不是資金不足；
 * 再印三句結算句，走 logRows：失敗句梯子第一格（Heliacal 的短名）、不寫名字的破局句、維持協定成功那一句。
 * 後兩句的字只寫在 actions.mjs 裡，所以在 sampleGame 的拋棄式副本上真的跑一次 run()：四家都在第三級，簽的是四家、
 * 破局時沒有家可以退出。種子 30 的第一個 rand() 是 0.9321（高於上限 0.85，一定破局），種子 1 的是 0.1767
 * （低於底 0.22，一定談成）。
 */
function treatyPreview(sampleGame) {
  const treaty = ACTIONS.find((action) => action.id === 'treaty');
  const menuOf = (st, label) => {
    const items = actionItems(st);
    out(); out(rule('═')); out();
    out('  ' + C.gray + label + C.reset);
    menuLines({ title: gameDate(st) + '：這一季，你要做什麼？',
      desc: ['民意：' + moodWord(st.mood)[1] + '　　你的地位：' +
        stageName(st.origin, st.stage, stageOpened(st))] }, items,
    items.findIndex((it) => it.value === 'treaty')).forEach((line) => out(line));
    flush();
  };
  menuOf({ ...sampleGame, money: 9e9, treatyCd: 3 }, '業界安全協定破局冷卻中的行動選單（游標停在灰項上）');
  menuOf({ ...sampleGame, money: 9e9, treatySigned: true }, '業界安全協定簽成之後的行動選單（游標停在維持協定上）');
  const runOnce = (seed, over) => {
    const probe = { ...JSON.parse(JSON.stringify(sampleGame)),
      rel: { helion: 3, changming: 3, aurelian: 3, covenant: 3 }, log: [], ...over };
    seedRng(seed);
    try { treaty.run(probe); } finally { unseedRng(); }
    return probe.log;
  };
  const lines = [TREATY_BREAKS[0](sampleGame.rivals[0].name.split(' ')[0]), ...runOnce(30, {}),
    ...runOnce(1, { treatySigned: true })];
  out(); out(rule('═')); out();
  out('  ' + C.gray + '業界安全協定的結算句（失敗句第一格、不寫名字的破局句、維持協定成功）' + C.reset); out();
  for (const line of lines) for (const row of logRows(line, screenW - 5)) out(row);
  flush();
}

/** --preview 的進入點：每一種畫面各畫一份 */
export async function runPreview() {
  const sampleGame = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
  Object.assign(sampleGame, { cap: 62.8, align: 38.9, alignSeen: true, talent: 68, money: 214, compute: 34, stage: 3,
    trust: 66, mood: 41, reg: 38, accord: 42, coverups: 1, year: 2031, q: 2, turn: 21, worldLevel: 5 });
  sampleGame.revQ = 2400;
  sampleGame.staff = [{ ...ROSTER[3] }, { ...ROSTER[6] }, { ...LEGENDS.find((legend) => legend.id === 'jdean').m }];
  sampleGame.deanSiphon = true; sampleGame.deanQuip = DEAN_QUOTES[0];
  sampleGame.dawn.revealed = true; sampleGame.dawn.cap = 31.2;
  sampleGame.rivals[0].cap = 41.2; sampleGame.rivals[0].align = 19;
  sampleGame.rivals[1].cap = 44.1; sampleGame.rivals[1].align = 26;
  sampleGame.rivals[2].cap = 36.5; sampleGame.rivals[2].align = 31;
  sampleGame.rivals[3].cap = 29.8; sampleGame.rivals[3].align = 12;
  sampleGame.rivalLast.helion = { turn: 20, text: RIVAL_NEWS.helion[0][0] };
  sampleGame.rivalLast.changming = { turn: 21, text: RIVAL_NEWS.changming[0][1] };
  sampleGame.timeline = [
    { y: 2027, q: 3, kind: 'stage', text: 'Prophecy 成為「矽谷最熱的公司」', note: '' },
    { y: 2029, q: 2, kind: 'incident', text: '模型把自己的權重複製到三個匿名雲端帳號', note: '嚴重事故' },
    { y: 2029, q: 4, kind: 'crimson', text: dawnReportPage(sampleGame, 1).title,
      note: sampleGame.dawn.name + ' 能力 21.3' },
    { y: 2030, q: 1, kind: 'legend', text: '艾芙琳·瑞德加入了 Prophecy', note: '奠基者之一 · 退出後第一次回到這個產業' },
  ];
  recomputeRisk(sampleGame);
  setNoPause(true);
  header(sampleGame).forEach(out); flush();
  await rosterScreen(sampleGame);
  await rivalScreen(sampleGame);
  out(); out(titleRule('Prophecy 發展時間線')); out();
  for (const entry of sampleGame.timeline) tlEntryLines(entry).forEach((line) => out(line));
  flush();
  const show = (e, label) => {
    out(); out(rule('═')); out();
    out('  ' + C.gray + label + C.reset);
    out(); out('  ' + autoColor(e.kicker) + C.bold + '◆ ' + e.kicker + C.reset); out();
    const ttl = typeof e.t === 'function' ? e.t(sampleGame, {}) : e.t;
    const bod = bodyOf(e.b, sampleGame, {});
    out('  ' + C.bold + C.Wht + ttl + C.reset); out();
    for (const row of bodyRows(bod)) out(row);
    if (e.ref) { out(); for (const row of refRows(e.ref)) out(row); }
    out(); out('  ' + C.bold + '你要怎麼做？' + C.reset); out();
    (e.opts || []).forEach((opt, i) => {
      const lw = labelWidth();
      out('    ' + (i + 1) + '. ' + pad(fit(opt.label, lw), lw) +
          C.gray + fit((opt.hint || '') + (opt.cost ? '  [需 $' + opt.cost + 'M 餘裕]' : ''),
            screenW - 8 - lw) + C.reset);
    });
    if (e.opts && e.opts[0].tag) out('       ' + C.gray + fit(e.opts[0].tag, screenW - 8) + C.reset);
    flush();
  };
  /* 走玩家看到的那一份。自己組一份的後果是預覽出來的不是遊戲裡那一頁 ——
     tag 只要直接傳 action.tag 而不呼叫，預覽看到的就是一個函式。 */
  const actItems = actionItems(sampleGame);
  menuLines({ header: () => header(sampleGame), title: gameDate(sampleGame) + '：這一季，你要做什麼？',
    desc: ['民意：' + moodWord(sampleGame.mood)[1] + '　　你的地位：' +
      stageName(sampleGame.origin, sampleGame.stage, stageOpened(sampleGame))] }, actItems, 3)
    .forEach((line) => out(line));
  flush();
  /* 台北開局的同一張選單，游標停在灰項「取得對手的技術情報」上 ——
     看那一列的 ❯ 與行內理由，以及底下閘門那兩行說明 */
  const tp = { ...sampleGame, origin: 'taipei' };
  const tpItems = actionItems(tp);
  const tpAt = tpItems.findIndex((it) => it.value === 'espionage');
  out(); out(rule('═')); out();
  out('  ' + C.gray + '台北開局的行動選單（游標停在灰項上）' + C.reset);
  menuLines({ title: gameDate(tp) + '：這一季，你要做什麼？',
    desc: ['民意：' + moodWord(tp.mood)[1] + '　　你的地位：' +
      stageName(tp.origin, tp.stage, stageOpened(tp))] }, tpItems, tpAt)
    .forEach((line) => out(line));
  flush();
  /* 國防部開局的同一張選單，游標停在灰項「公開呼籲全球監管」上（sampleGame 在世界 L2 以上，那一項在選單上）；
     再看軍事合約那一頁，游標停在灰掉的第 2 項 —— 那一列的 ❯ 與行內理由，底下閘門那一行說明 */
  const df = { ...sampleGame, origin: 'defense' };
  const dfItems = actionItems(df);
  const dfAt = dfItems.findIndex((it) => it.value === 'appeal');
  out(); out(rule('═')); out();
  out('  ' + C.gray + '國防部開局的行動選單（游標停在灰項上）' + C.reset);
  menuLines({ title: gameDate(df) + '：這一季，你要做什麼？',
    desc: ['民意：' + moodWord(df.mood)[1] + '　　你的地位：' +
      stageName(df.origin, df.stage, stageOpened(df))] }, dfItems, dfAt)
    .forEach((line) => out(line));
  flush();
  const order = MINOR.find((e) => e.id === 'defense_order');
  out(); out(rule('═')); out();
  out('  ' + C.gray + '國防部開局的軍事合約（游標停在灰項上）' + C.reset); out();
  out('  ' + autoColor(order.kicker) + C.bold + '◆ ' + order.kicker + C.reset); out();
  out('  ' + C.bold + C.Wht + order.t + C.reset);
  menuLines({ title: '你要怎麼做？', confirm: 'number', back: noBack }, optionItems(df, order), 1)
    .forEach((line) => out(line));
  flush();
  treatyPreview(sampleGame);
  hangzhouPreview({ ...sampleGame, origin: 'hangzhou' });
  taipeiPreview(tp);
  // 招募名單（兩行式）
  const pool2 = candidates(sampleGame).sort((left, right) => right.tier - left.tier).slice(0, 3);
  const hitems = pool2.map((candidate) => {
    const bits = [];
    if (candidate.cap) bits.push('訓練效率 +' + round0(candidate.cap * 100) + '%');
    if (candidate.align) bits.push('對齊效率 +' + round0(candidate.align * 100) + '%');
    if (candidate.debtCut) bits.push('每季安全債 -' + candidate.debtCut);
    if (candidate.money) bits.push('每季 +$' + candidate.money + 'M');
    if (candidate.voice) bits.push('公開呼籲 +' + round0(candidate.voice * 100) + '%');
    return { label: candidate.name, value: candidate.id,
      hint: C.gray + '$' + candidate.cost + 'M  ' + C.reset + honorOf(sampleGame, candidate),
      tag: [candidate.line, C.Cyn + bits.join('・') + C.reset +
            C.gray + '　道德敏感度 ' + C.Yel + '★'.repeat(candidate.ethic || 0) + C.reset] };
  });
  out(); out(rule('═')); out();
  out('  ' + C.gray + '招募名單（能力另起一行）' + C.reset);
  menuLines({ title: '招募：誰願意為你工作？',
    desc: ['你的聲望決定了誰會回你的信。做過的事，也決定了誰不會。'] }, hitems, 0).forEach((line) => out(line));
  flush();
  /* 開源提案第一次那一頁：story 與選項都走 opensource.mjs 的 openSourcePage，游標停在第一項 */
  const osPage = openSourcePage(sampleGame, 1);
  out(); out(rule('═')); out();
  out('  ' + C.gray + '開源提案（賭注隨領先幅度變動）' + C.reset);
  osPage.story.forEach((line) => out(line));
  menuLines({ title: '你要怎麼回應？', allowQuit: false, confirm: 'number', back: noBack }, osPage.items, 0)
    .forEach((line) => out(line));
  flush();
  const jd = LEGENDS.find((legend) => legend.id === 'jdean');
  /* 時間線上他那一筆：顧問那一句、帶 real，畫法走 tlEntryLines */
  const jdTl = { y: 2033, q: 2, kind: 'rainbow', text: jd.advisorTl, note: jd.m.honor, real: true };
  // 讓玩家可以直接檢視彩虹級事件的完整樣貌
  out(); out(rule('═')); out();
  out('  ' + C.gray + 'Jeff Dean 來信那一頁（完整）' + C.reset); out();
  out('  ' + C.Mag + C.bold + '◆ ' + jd.kicker + C.reset); out();
  rainbowBox(['✦  ' + jd.title + '  ✦'], '  ').forEach((line) => out(line));
  out();
  for (const row of bodyRows(jd.body)) out(row);
  out();
  menuLines({ title: '你要怎麼做？', allowQuit: false, confirm: 'number', back: noBack }, askItems(personItems(jd)), 0)
    .forEach((line) => out(line));
  out(); out(rule('═')); out();
  out('  ' + C.gray + 'Jeff Dean 合作之後那一頁（完整）' + C.reset); out();
  rainbowBox(['✦  ' + jd.title + '  ✦'], '  ').forEach((line) => out(line));
  out();
  for (const row of bodyRows(jd.after)) out(row);
  out();
  /* fx 會擲算力：定住亂數，每次預覽印同一個數 */
  seedRng(1);
  let dfx;
  try {
    dfx = jd.fx(JSON.parse(JSON.stringify({ ...sampleGame, rivals: sampleGame.rivals, dawn: sampleGame.dawn })));
  } finally { unseedRng(); }
  for (const row of bodyRows([...dfx, ...legendPerkLines(sampleGame, jd.m)], C.Mag)) out(row);
  out();
  for (const row of refRows(jd.ref)) out(row);
  out();
  out('  ' + C.gray + '時間線上的樣子：' + C.reset);
  tlEntryLines(jdTl).forEach((line) => out(line));
  flush();
  out(); out(rule('═')); out();
  out('  ' + C.gray + '彩虹框（全遊戲唯一）' + C.reset); out();
  rainbowBox(['✦  ' + jd.title + '  ✦'], '  ').forEach((line) => out(line));
  tlEntryLines(jdTl).forEach((line) => out(line));
  out('  ' + C.gray + '（對照）金框' + C.reset); out();
  goldBox(['★  艾芙琳·瑞德加入了 Prophecy'], '  ').forEach((line) => out(line));
  flush();
  show(MINOR.find((event) => event.ref) || MINOR[0], '小事件範例');
  show(CHAINS[0], '連鎖事件範例');
  /* 對手的升級格每一家看一格（那一家在池子裡的第一格），拜訪格看第一格 */
  const firstPerCo = RIVAL_EVENTS.filter((e, i) => RIVAL_EVENTS.findIndex((other) => other.co === e.co) === i);
  for (const e of firstPerCo) show(e, '對手升級範例（' + e.id + '）');
  if (RIVAL_VISITS.length) show(RIVAL_VISITS[0], '對手拜訪範例');
  /* 沒有選項的頁。走 screens.mjs 的 eventLines、帶 eventScreen 那個旗標 —— 這裡自己組一份版面，
     看到的就不是遊戲裡那一頁，而這一支存在的理由正是「用眼睛看那一頁」。 */
  const showPage = (page, label) => {
    out(); out(rule('═')); out();
    out('  ' + C.gray + label + C.reset);
    eventLines(page, sampleGame, {}, true).forEach((line) => out(line));
    flush();
  };
  showPage(alignUnlockPage(), '跨進 L1：對齊研究解說（一場一次）');
  showPage(riskRevealPage(sampleGame), '跨進 L2：風險揭露（一場一次）');
  showPage(redteamUnlockPage(), '跨進 L2：紅隊演練解說（一場一次）');
  /* 那個國家計畫的簡報：組頁走 dawn.mjs 的 dawnReportPage */
  showPage(dawnReportPage(sampleGame, 1), '曙光計畫的第一份簡報（深紅框）');
  showPage(dawnReportPage(sampleGame, 2), '曙光計畫的第二份簡報（弱化的純資訊頁）');
  showPage(credDoorsPage(), '共管只差公信力的第一季：公信力把共管關在門外的那一頁（一場一次）');
  /* 共管到 100 的兩頁：組頁走 accord.mjs 的 accordAskPage / accordRefusePage，決定頁的游標停在第 1 項 */
  const ask = accordAskPage(sampleGame);
  out(); out(rule('═')); out();
  out('  ' + C.gray + '共管簽署的決定頁（游標停在第 1 項）' + C.reset);
  menuLines({ ...ask, header: ask.head }, ask.items, 0).forEach((line) => out(line));
  flush();
  showPage(accordRefusePage(), '共管不簽頁（深紅框）');
  /* 第 41 條：組頁走 accord.mjs 的 haltAskPage / haltPressPage / haltHoldPage，簽約中的 sampleGame、第一家；抉擇頁的游標停在第 1 項 */
  const halt = { ...sampleGame, united: true, pact: 60 };
  const haltAsk = haltAskPage(halt, halt.rivals[0]);
  out(); out(rule('═')); out();
  out('  ' + C.gray + '第 41 條的抉擇頁（游標停在第 1 項）' + C.reset);
  menuLines({ ...haltAsk, header: haltAsk.story, back: noBack }, haltAsk.items, 0).forEach((line) => out(line));
  flush();
  showPage(haltPressPage(halt, halt.rivals[0], { drop: 12.3, rg: 5, real: true }), '第 41 條轉了鑰匙、通報是真的');
  showPage(haltPressPage(halt, halt.rivals[0], { drop: 12.3, rg: 5, real: false }), '第 41 條轉了鑰匙、通報是誤判');
  showPage(haltHoldPage(halt.rivals[0], true), '第 41 條沒有轉鑰匙、通報是真的');
  showPage(haltHoldPage(halt.rivals[0], false), '第 41 條沒有轉鑰匙、通報是誤判');
  /* 第 41 條第二刀：曙光計畫在監測裡、演練的空窗沒補（抉擇頁游標停在第 1 項）、轉了兩頁；
     按在你身上的抉擇頁與三種結果頁 */
  const watched = { ...halt, dawnWatch: true, drillSeat: 'gap' };
  const dawnAsk = haltAskPage(watched, watched.dawn);
  out(); out(rule('═')); out();
  out('  ' + C.gray + '第 41 條的抉擇頁：曙光計畫、演練的空窗沒補（游標停在第 1 項）' + C.reset);
  menuLines({ ...dawnAsk, header: dawnAsk.story, back: noBack }, dawnAsk.items, 0).forEach((line) => out(line));
  flush();
  showPage(haltPressPage(watched, watched.dawn, { drop: 6.2, rg: 5, real: true, late: true }),
    '第 41 條轉了曙光計畫的鑰匙、通報是真的、轉晚了');
  showPage(haltPressPage(watched, watched.dawn, { drop: 12.3, rg: 5, real: false }),
    '第 41 條轉了曙光計畫的鑰匙、通報是誤判');
  const selfAsk = selfAskPage(halt);
  out(); out(rule('═')); out();
  out('  ' + C.gray + '第 41 條按在你身上的抉擇頁（游標停在第 1 項）' + C.reset);
  menuLines({ ...selfAsk, header: selfAsk.story, back: noBack }, selfAsk.items, 0).forEach((line) => out(line));
  flush();
  showPage(selfResultPage('halted', { drop: 4.4, debtPart: debtDropText(30, 20.9) }), '第 41 條按在你身上：你停了');
  showPage(selfResultPage('forced', { drop: 4.4 }), '第 41 條按在你身上：你沒停，對方轉了');
  showPage(selfResultPage('kept'), '第 41 條按在你身上：你沒停，對方也沒轉');
  /* 結算頁：獨特層，Heliacal 走到第三級、共同緊急暫停按的就是它；其餘三家停在第二級，帳兩邊各有幾項 */
  const after = { ...sampleGame, haltWho: ['helion'],
    rel: { helion: 3, changming: 2, aurelian: 2, covenant: 2 },
    relTrades: { ...sampleGame.relTrades, helion: 2 },
    relAt: { helion: { 3: { turn: 40, y: 2036, q: 1 } }, changming: { 2: { turn: 24, y: 2032, q: 1 } },
      aurelian: { 2: { turn: 29, y: 2033, q: 2 } }, covenant: { 2: { turn: 35, y: 2034, q: 4 } } },
    relGave: { ...sampleGame.relGave, helion: { money: -900, trust: -4 } },
    relGot: { ...sampleGame.relGot, helion: { compute: 8, talent: 3, debt: -6 } } };
  out(); out(rule('═')); out();
  out('  ' + C.gray + '結算頁（獨特層、按的就是它）' + C.reset); out();
  aftermathLines(after, 'UNITED').forEach((line) => out(line));
  flush();
}
