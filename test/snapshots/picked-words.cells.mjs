/*
 * 取字表：快照「picked-words」（作者挑定的字）的每一格在遊戲裡從哪裡取。一格一列：鍵、取字的函式（回傳那一格畫出來的字）。
 * 字不寫在這裡，字在同一個資料夾的 picked-words.tsv；tools/snapshot.mjs 與 test/contract/picked-words.test.mjs 都讀這一份。
 *
 * 鍵寫的是那一格在遊戲裡的位置：哪一頁、哪一則、第幾行或第幾項。取字照位置取（第幾行、第幾項、說明梯子的哪一層），
 * 不拿字去找：位置換了，這一格畫出來的就不是那一句，比的時候紅。終端固定 100 欄、44 列（同 taipei-words.test.mjs），不開無人值守。
 * 要演一段才畫得到的頁（停滯那一季、簽約、會面那一則、結局頁、安全研究第 6 級那一頁），演的時候把輸出收起來，清畫面的那一串控制碼不印。
 *
 * 「內文第 N 行」只有一種數法：那一頁（那一則、那一場）標題或金框底下的那一段，從第 1 行數，空行也算；
 * 一行就是終端 100 欄時畫面上的一行。演出來才收得到的頁（磐石來信、私下接觸、安全研究第 6 級那幾頁）照收下來的畫面數，
 * 其餘照遊戲交給畫面的那一串行數，兩種數出來的一樣。「效果行第 N 行」同一種數法。
 * 說明梯子寫「能力 N 第一行／第二行」：能力 N 那一層的兩行。空行那一格的鍵寫明是空行。
 * 鍵開頭是「台北 」的那幾格，taipei-words.test.mjs 另外讀來量位置、次數與寬度（那一支的 KEY 與上限表）；
 * 別的只在台北那一格才畫的格，鍵開頭寫「台北版 」，那一支不讀。
 * 鍵寫「某一則選第 N 項的局」：那一局在那一則選了第 N 項（state.chose），其餘沒選過；寫「選過的局」的選的是第 1 項。
 * 那一則離現在多久的字（回聲裡的「去年」那一類）沒有那一筆紀錄，照原字印。
 *
 * 字裡夾著算出來的數的四處只取不帶數的那一段，數怎麼變都不紅：
 *   曙光第二份簡報的效果行  帳的那一段是施加之後量的，這裡交給 dawnReportPage 一段空的帳，取到的就是帳後面括號那一段
 *   對手頁 Signatory 那一行  對齊研究上選單之後的前兩句，跟著次數走的那一個數換成 {N}（句子裡第一個數）；到頂那一句沒有跟著走的數，照原句
 *   對手頁長明那一格的對齊效率那一行  前面是對齊效率的百分比，取百分比後面冒號之後那一段（CM_EFF_NOTE）
 *   台北證明之前的招募頁 人的那幾項的提示  前面是灰字的價碼，取價碼後面那一段（頭銜）
 * 長明第三級那一則第 1 項的提示前面一段綠字、後面一段灰字，只取灰字那一段（挑定的是灰字那一段）。
 * 結局頁的評語是一整句，字一長會折成好幾行：取的時候把折開的幾行接回來（折行處被刪掉的那一個半形空白接不回來）。
 */
import { fixTerm, makeState } from '../helpers.mjs';

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
U.syncW();
await import('../../src/registry.mjs');
const { strip, seedRng, unseedRng } = U;
const T = await import('../../src/core/term.mjs');
const { ACTIONS, appealPage, shapeOf, TREATY_SKIP, testifyLine } = await import('../../src/actions.mjs');
const { RULE_SECTIONS, RULE_TITLE_HINT } = await import('../../src/rules.mjs');
const { LEDGER_ZERO, optionItems, refOf } = await import('../../src/events.mjs');
const { CHAINS, FLAVOR, MINOR, flavorText } = await import('../../src/events/event-pack-1.mjs');
const { MINOR_EXTRA2 } = await import('../../src/events/event-pack-2.mjs');
const { MINOR_EXTRA3 } = await import('../../src/events/event-pack-3.mjs');
const { MINOR_EXTRA4 } = await import('../../src/events/event-pack-4.mjs');
const { SECRETS } = await import('../../src/storylines/secret.mjs');
const { ACTION_EXPORT } = await import('../../src/storylines/takeoff.mjs');
const { taipeiAskPage, taipeiGoldPage } = await import('../../src/storylines/taipei.mjs');
const { bodyOf } = await import('../../src/screens.mjs');
const { REV_LABEL } = await import('../../src/dashboard.mjs');
const A = await import('../../src/storylines/accord.mjs');
const { patronStory } = await import('../../src/storylines/patron.mjs');
const { ENDING_AUTHORITARIAN, dawnReportPage } = await import('../../src/storylines/dawn.mjs');
const { dawnContactEvent } = await import('../../src/historics/historics-1.mjs');
const { HISTORICS_EXTRA } = await import('../../src/historics/historics-2.mjs');
const { collectEnding } = await import('../../src/audit.mjs');
const { CM_EFF_NOTE, CM_LABEL, RIVAL_LEGEND, SIG_NOTE } = await import('../../src/rivals.mjs');
const { CHANGMING_EVENTS, CHANGMING_VISITS } = await import('../../src/events/rival-changming.mjs');
const { LEGENDS, aheadPage } = await import('../../src/legends/legends.mjs');
const { LEGENDS_EXTRA } = await import('../../src/legends/legends-extra.mjs');
const { checkSafetyChain, riskRevealPage } = await import('../../src/safety.mjs');
const { stagePage } = await import('../../src/opinion.mjs');
const { MILESTONES, milestonePage } = await import('../../src/milestones.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { TAIPEI_ROSTER, hirePage } = await import('../../src/roster.mjs');

const tp = await makeState({ origin: 'taipei' });
const find = (pool, id) => {
  const one = pool.find((e) => e.id === id);
  if (!one) throw new Error('找不到 ' + id);
  return one;
};
/* 第 n 行（從 1 數）；那一段沒有那麼多行就取不到 */
const nth = (list, n) => {
  if (!Array.isArray(list) || list.length < n) throw new Error('那一段只有 ' + (Array.isArray(list) ? list.length : 0) + ' 行，沒有第 ' + n + ' 行');
  return list[n - 1];
};
/* 只算一次的探針（同一頁好幾格共用） */
const once = (fn) => { let got; return () => (got ||= fn()); };

/* 演一段的時候：輸出收起來、不停下來等按鍵；core/term.mjs 的 clear() 直接寫終端的那一串控制碼不印 */
const CLEAR = String.fromCharCode(27) + '[2J' + String.fromCharCode(27) + '[3J' + String.fromCharCode(27) + '[H';
async function quietly(fn) {
  const write = process.stdout.write;
  process.stdout.write = function (chunk, ...rest) { return chunk === CLEAR ? true : write.call(this, chunk, ...rest); };
  T.setNoPause(true);
  T.capBegin();
  try { return await fn(); } finally { T.capEnd(null); T.setNoPause(false); process.stdout.write = write; }
}

/* 收下來的一頁：金框（╚ 那一行）底下空一行起、到第一個整行空白為止是內文，一行去色碼、去縮排；last 取最後一個金框 */
function bodyAfterBox(rows, last) {
  const ends = rows.map((row, i) => (strip(row).startsWith('  ╚') ? i : -1)).filter((i) => i >= 0);
  if (!ends.length) throw new Error('那一頁沒有金框');
  const out = [];
  for (let i = (last ? ends[ends.length - 1] : ends[0]) + 2; i < rows.length && strip(rows[i]) !== ''; i++) out.push(strip(rows[i]).trim());
  return out;
}

/* 收下來的一頁（沒有金框的那一種）：狀態列底下那一條整行的線之後，依序是小標與標題，標題底下空一行起是內文，到第一個整行空白為止 */
function bodyAfterTitle(rows) {
  const plain = rows.map((row) => strip(row));
  const rule = plain.findIndex((row) => /^[-─]+$/.test(row.trim()));
  if (rule < 0) throw new Error('那一頁沒有狀態列底下那一條線');
  const heads = [];
  for (let i = rule + 1; i < plain.length && heads.length < 2; i++) if (plain[i].trim()) heads.push(i);
  if (heads.length < 2) throw new Error('那一頁沒有小標與標題');
  const out = [];
  for (let i = heads[1] + 2; i < plain.length && plain[i] !== ''; i++) out.push(plain[i].trim());
  return out;
}

/* 說明梯子某一層的第幾行 */
const rung = (fn, cap, at) => fn({ cap, marks: {} })[at];
const TRAIN = ACTIONS.find((a) => a.id === 'train').tag.ladders.taipei;
const RAISE = ACTIONS.find((a) => a.id === 'raise').tag.ladders.taipei;
const BUILD = ACTIONS.find((a) => a.id === 'compute').tag.ladders;
const DEPLOY = ACTIONS.find((a) => a.id === 'deploy').tag.ladders;
const ESPIONAGE = ACTIONS.find((a) => a.id === 'espionage').tag;
const HIRE = ACTIONS.find((a) => a.id === 'hire').tag.ladders.taipei;

const doc = () => bodyOf(find(SECRETS, 'first_document').body, tp, {});
const robocall = async (over) => find(MINOR_EXTRA3, 'robocall').b(await makeState({ origin: 'taipei', ...over }));
const gold = () => taipeiGoldPage({ ...tp, taipeiAhead: false }, 1, 10).body;

/* 推動共管停滯、你領先太多的那一季：情境句是停滯那一行（STALL_WHY 的一句）的前一行 */
const stallLead = once(async () => {
  const why = new Set(A.STALL_WHY.flatMap((one) => one.lines));
  for (let seed = 1; seed <= 40; seed++) {
    const state = await makeState({ cap: 80, align: 40, accord: 30 });
    state.dawn.revealed = true;
    state.dawn.cap = 20;
    seedRng(seed);
    try { await A.ACTION_ACCORD.run(state); } finally { unseedRng(); }
    const log = state.log.map((line) => strip(line).trim());
    const at = log.findIndex((line) => why.has(line));
    if (at > 0) return log[at - 1];
  }
  throw new Error('四十個種子都沒有停滯');
});
/* 共管談判那一頁第 n 項的提示 */
const talkHint = (id, n) => nth(find(A.TALK_EVENTS, id).opts, n).hint;

/* 簽成公約那一刻寫進時間線的第一筆 */
const signed = once(async () => {
  const state = await makeState({ accord: 100 });
  state.accordAsked = 1;
  const before = state.timeline.length;
  await quietly(() => A.accordAsk(state));
  return state.timeline.slice(before)[0].note;
});

/* 曙光的私下接觸那一則：演到選單（會面那一頁）、按第 n 項，收結果頁 */
async function contactAt(n) {
  const listening = () => process.stdin.listenerCount('keypress') > 0;
  const tick = () => new Promise((done) => setTimeout(done, 1));
  for (let seed = 1; seed <= 60; seed++) {
    const state = await makeState({ cap: 60, turn: 20 });
    state.dawn.revealed = true;
    state.dawn.cap = 40;
    state.seen.dawnContactSeed = 1;
    seedRng(seed);
    try {
      const got = await quietly(async () => {
        let done = false;
        const pending = Promise.resolve().then(() => dawnContactEvent(state)).finally(() => { done = true; });
        for (let i = 0; i < 400 && !listening() && !done; i++) await tick();
        const story = T.capEnd([]);
        if (!listening()) { await pending; return null; }
        process.stdin.emit('keypress', String(n), { name: String(n) });
        await pending;
        return { story, after: T.capEnd([]) };
      });
      if (got) return got;
    } finally {
      process.stdin.removeAllListeners('keypress');
      unseedRng();
    }
  }
  throw new Error('六十個種子都沒有演到會面那一則');
}
const refused = once(() => contactAt(3));
const traded = once(() => contactAt(2));

/* 曙光結局頁的評語：照標籤找那一行、去掉標籤，底下接著縮排的那幾行（折開的後半）接回來 */
const verdict = once(async () => {
  const rows = (await quietly(() => collectEnding('AUTHORITARIAN'))).map((row) => strip(row));
  const at = rows.findIndex((one) => one.trim().startsWith('評語：'));
  if (at < 0) throw new Error('結局頁沒有評語那一行');
  let text = rows[at].trim().slice('評語：'.length);
  for (let i = at + 1; i < rows.length && rows[i].startsWith('        ') && rows[i].trim(); i++) text += rows[i].trim();
  return text;
});

/* 公開呼籲頁說明的紅字那一行 */
const appealWarn = async (revealed) => {
  const state = await makeState();
  state.dawn.revealed = revealed;
  return strip(appealPage(state).desc[1]);
};

const united = () => A.ENDING_UNITED.waitBody;
const defector = () => find(A.PACT_EVENTS, 'pactDefector');

/* 對手頁 Signatory 那一行，對齊研究上選單之後的三句：照按過的次數走，句子的形狀（數換成 #）換了就是下一句 */
const sigShapes = once(async () => {
  const shape = (text) => text.replace(/[0-9]+/g, '#');
  const lines = [];
  for (let times = 0; times <= 60; times++) {
    const line = SIG_NOTE.after(await makeState({ acts: { align: times } }));
    if (!lines.length || shape(lines[lines.length - 1]) !== shape(line)) lines.push(line);
  }
  return lines;
});
const withN = (text) => text.replace(/[0-9]+/, '{N}');
const patronLetter = async () => bodyAfterBox(patronStory(await makeState({ openReports: 0, hardAppeals: 2, testified: 2 })), false);

/* 說明頁的一段（一段一個字串，畫的時候折成那一段的行數） */
const section = (id) => {
  const one = RULE_SECTIONS.find((each) => each.id === id);
  if (!one) throw new Error('說明頁沒有 ' + id + ' 那一段');
  return one.text;
};
/* 一則事件畫出來的內文、選單上的第 n 項（照開局換名字與說明，跟 choiceEvent 同一份 optionItems） */
const page = (e, state) => bodyOf(e.b, state, {});
const item = (e, state, n) => nth(optionItems(state, e), n);
/* 台北那一格、某幾則選過第幾項的局（chose 的值從 0 數） */
const tpChose = (chose) => makeState({ origin: 'taipei', chose });
const TREATY = ACTIONS.find((a) => a.id === 'treaty');
const signedTreaty = once(async () => shapeOf(TREATY, await makeState({ treatySigned: true })));
const INTEL_BARRED = ACTIONS.find((a) => a.id === 'espionage').barred.taipei;
/* 長明的提示：一整段；第三級第 1 項只取最後一段灰字 */
const cmHint = (pool, id, n) => strip(nth(find(pool, id).opts, n).hint);
const grayTail = (text) => {
  const at = text.lastIndexOf(U.C.gray);
  if (!U.C.gray || at < 0) throw new Error('那一段提示裡沒有灰字');
  return strip(text.slice(at + U.C.gray.length));
};
/* 安全研究第 6 級（at 60 那一級）那一頁：從第 5 級直接送到這一級（safetyGift），收下來的那一頁取金框底下的內文 */
const safetySix = (warned) => once(async () => {
  const state = await makeState({ safetyTech: 5, safetyGift: true, warned });
  return quietly(async () => {
    await checkSafetyChain(state);
    return bodyAfterTitle(T.capEnd([]));
  });
});
const sixWarned = safetySix(true);
const sixPlain = safetySix(false);
/* 風險揭露那一頁：到 L1 已經滿一年（四季以上）的局 */
const lateReveal = async () => riskRevealPage(await makeState({ myLevelAt: { 1: 2 }, turn: 20 })).body;
const patchwork = () => find(MINOR_EXTRA3, 'state_patchwork');
const ratepayer = () => find(MINOR_EXTRA3, 'ratepayer');
const vsFed = () => find(MINOR_EXTRA2, 'state_vs_fed');
const pactDomestic = () => find(A.PACT_EVENTS, 'pactDomestic');
/* 台北那一格證明之前（還沒接受也沒拒絕過第一期，開局就是）的招募頁；名單上沒有人的那一版是三位都招了的局 */
const hire = () => hirePage(tp);
const hireEmpty = () => hirePage({ ...tp, staff: TAIPEI_ROSTER.map((one) => ({ ...one })) });
/* 那一頁第 n 項：第 1 項是大量招募，接著是名單上的人（名字是選單上那一項，說明第一行是那個人說的那一句） */
const hireItem = (n) => nth(hire().items, n);
/* 人的那幾項的提示：灰字的價碼，接著是頭銜；只取灰字後面那一段 */
const afterGray = (text) => {
  const at = text.indexOf(U.C.reset);
  if (!U.C.reset || at < 0) throw new Error('那一段提示裡沒有灰字的價碼');
  return strip(text.slice(at + U.C.reset.length));
};

export const CELLS = [
  /* 台北那一格 */
  ['台北 第一份文件 內文第 5 行', () => nth(doc(), 5)],
  ['台北 第一份文件 內文第 7 行', () => nth(doc(), 7)],
  ['台北 第一份文件 內文第 18 行', () => nth(doc(), 18)],
  ['台北 訴訟那一則的標題', () => find(CHAINS, 'lawsuit').t(tp, {})],
  ['台北 訴訟那一則 車庫開局讀的標題', async () => find(CHAINS, 'lawsuit').t(await makeState({ origin: 'garage' }), {})],
  ['台北 自動電話 第 1 季 內文第 1 行', async () => nth(await robocall({ q: 1 }), 1)],
  ['台北 自動電話 第 2 季 內文第 1 行', async () => nth(await robocall({ q: 2 }), 1)],
  ['台北 自動電話 第 3 季 內文第 1 行', async () => nth(await robocall({ q: 3 }), 1)],
  ['台北 自動電話 第 4 季 內文第 1 行', async () => nth(await robocall({ q: 4 }), 1)],
  ['台北 自動電話 內文第 5 行', async () => nth(await robocall({ q: 1 }), 5)],
  ['台北 自動電話 去年假影片選第 3 項的局 內文第 9 行', async () => nth(await robocall({ q: 1, chose: { deepfake_ceo: 2 } }), 9)],
  ['台北 第一期抉擇頁的說明', () => taipeiAskPage({ ...tp, taipeiAhead: false }, 1).desc[0]],
  ['台北 第一期金框 內文第 3 行', () => nth(gold(), 3)],
  ['台北 第一期金框 內文第 9 行', () => nth(gold(), 9)],
  ['台北 第一期金框 內文第 11 行', () => nth(gold(), 11)],
  ['台北 第一期金框 內文第 12 行', () => nth(gold(), 12)],
  ['台北 第一期金框 內文第 17 行', () => nth(gold(), 17)],
  ['台北 訓練的說明 能力 0 第一行', () => rung(TRAIN, 0, 0)],
  ['台北 募資的說明 能力 10 第二行', () => rung(RAISE, 10, 1)],
  ['台北 出口管制灰項的說明 能力 60 第二行', () => rung(ACTION_EXPORT.barred.taipei, 60, 1)],
  ['台北 出口管制灰項的說明 能力 90 第二行', () => rung(ACTION_EXPORT.barred.taipei, 90, 1)],
  ['台北 出口管制灰項的行內理由', () => ACTION_EXPORT.barredWhy.taipei],
  ['台北 擴建算力叢集 接受第二期 能力 50 第一行', () => rung(BUILD['taipei-p2'], 50, 0)],

  /* 推動共管：停滯那一季的情境句、談判選項的提示（鍵寫那一頁頂上的小標） */
  ['共管停滯 你領先太多那一季的情境句', () => stallLead()],
  ['共管談判 後渠道那一頁 第 1 項的提示', () => talkHint('talkNoRecord', 1)],
  ['共管談判 一個不能公開問的問題那一頁 第 1 項的提示', () => talkHint('talkTheirAsk', 1)],
  ['共管談判 第三張椅子那一頁 第 2 項的提示', () => talkHint('talkRivalIn', 2)],
  ['共管談判 查核附件那一頁 第 1 項的提示', () => talkHint('talkWeights', 1)],
  ['共管談判 一條你自己這邊的但書那一頁 第 1 項的提示', () => talkHint('talkDefense', 1)],
  ['共管談判 批准程序那一頁 第 1 項的提示', () => talkHint('talkLeak', 1)],

  /* 選單的鍵標、儀表板與推出產品 */
  ['選單 一項一鍵的提示行', () => T.KEY_HINT],
  ['選單 Backspace 那一項的鍵標', () => T.KEY_BS],
  ['儀表板 營收那一欄的名字', () => REV_LABEL],
  ['推出產品的說明 還沒推過 第一行', () => rung(DEPLOY.never, 10, 0)],
  ['推出產品的說明 還沒推過 第二行', () => rung(DEPLOY.never, 10, 1)],

  /* 照玩家做過的事印的那幾句 */
  ['磐石來信那一頁 只作證過的局 內文第 5 行', async () => nth(await patronLetter(), 5)],
  ['磐石來信那一頁 只作證過的局 內文第 6 行', async () => nth(await patronLetter(), 6)],
  ['情報的說明 掩蓋那一層 還沒按過情報的局 第一行', () => ESPIONAGE.marks.find(([axis, , , when]) => axis === 'cover' && when
    && when({ acts: {} }))[2][0]],

  /* 曙光線與公約線的旁白 */
  ['公開呼籲頁的紅字 曙光揭露之前', () => appealWarn(false)],
  ['公開呼籲頁的紅字 曙光揭露之後', () => appealWarn(true)],
  ['曙光 第一份簡報 公信力夠、能力沒到 L4 的局 效果行第 3 行', async () =>
    nth(dawnReportPage(await makeState({ cap: 20, trust: 90, align: 40 }), 1, '').fx, 3)],
  ['曙光 第二份簡報 內文第 2 行', async () => nth(dawnReportPage(await makeState(), 2, '').body, 2)],
  ['曙光 第二份簡報 效果行 帳後面那一段', async () => dawnReportPage(await makeState(), 2, '').fx[0]],
  ['曙光結局 內文第 3 行', () => nth(ENDING_AUTHORITARIAN.body, 3)],
  ['曙光結局 內文第 5 行', () => nth(ENDING_AUTHORITARIAN.body, 5)],
  ['曙光結局 內文第 7 行', () => nth(ENDING_AUTHORITARIAN.body, 7)],
  ['曙光結局 內文第 11 行', () => nth(ENDING_AUTHORITARIAN.body, 11)],
  ['曙光結局頁 評語', () => verdict()],
  ['共管 批准程序那一場 內文第 10 行', async () => nth(A.accordStageBody(await makeState(), A.ACCORD_STAGES.find((one) => one.at === 75)), 10)],
  ['共管結局 2045 年沒有人抵達那一版 內文第 11 行', () => nth(united(), 11)],
  ['共管結局 2045 年沒有人抵達那一版 內文第 12 行', () => nth(united(), 12)],
  ['共管結局 2045 年沒有人抵達那一版 內文第 13 行（空行）', () => nth(united(), 13)],
  ['共管結局 2045 年沒有人抵達那一版 內文第 14 行', () => nth(united(), 14)],
  ['共管結局 2045 年沒有人抵達那一版 內文第 15 行', () => nth(united(), 15)],
  ['共管公約簽成 時間線那一筆的註', () => signed()],
  ['共管公約 退出條款 內文第 1 行', async () => nth(find(A.PACT_EVENTS, 'pactExit').b(await makeState()), 1)],
  ['共管公約 視察員那一則 內文第 3 行', () => nth(defector().b, 3)],
  ['共管公約 視察員那一則 第 1 項的名字', () => nth(defector().opts, 1).label],
  ['共管公約 視察員那一則 第 2 項的名字', () => nth(defector().opts, 2).label],
  ['共管公約 視察員那一則 第 3 項的名字', () => nth(defector().opts, 3).label],
  ['共管公約 視察員那一則 第 3 項的提示', () => strip(nth(defector().opts, 3).hint).trim()],
  ['曙光的私下接觸 會面那一頁 內文第 7 行', async () => nth(bodyAfterBox((await refused()).story, false), 7)],
  ['曙光的私下接觸 選第 3 項的結果頁 內文第 10 行', async () => nth(bodyAfterBox((await refused()).after, true), 10)],
  ['曙光的私下接觸 選第 3 項的結果頁 內文第 12 行', async () => nth(bodyAfterBox((await refused()).after, true), 12)],
  ['曙光的私下接觸 選第 3 項的結果頁 內文第 20 行', async () => nth(bodyAfterBox((await refused()).after, true), 20)],
  ['曙光的私下接觸 選第 2 項的結果頁 內文第 23 行', async () => nth(bodyAfterBox((await traded()).after, true), 23)],

  /* 對手頁 */
  ['對手頁 標題底下的圖例', () => RIVAL_LEGEND],
  ['對手頁 長明好感那一行的標籤', () => CM_LABEL],
  ['對手頁 Signatory 那一行 對齊研究上選單之前', () => SIG_NOTE.before],
  ['對手頁 Signatory 那一行 對齊研究上選單之後 還沒回到 0 那一句（數寫成 {N}）', async () => withN((await sigShapes())[0])],
  ['對手頁 Signatory 那一行 對齊研究上選單之後 過了 0 還沒到頂那一句（數寫成 {N}）', async () => withN((await sigShapes())[1])],
  ['對手頁 Signatory 那一行 對齊研究上選單之後 到頂那一句', async () => (await sigShapes())[2]],
  ['對手頁 長明那一格 對齊效率那一行 百分比後面那一段', () => CM_EFF_NOTE.slice(CM_EFF_NOTE.indexOf('：') + 1)],

  /* 說明頁 */
  ['說明頁 一季那一段', () => section('quarter')],
  ['說明頁 抉擇那一段', () => section('choice')],
  ['說明頁 按鍵那一段', () => section('keys')],
  ['說明頁 對齊效率那一段', () => section('aligneff')],
  ['說明頁 業界安全協定那一段', () => section('treaty')],
  ['說明頁 歷史級事件那一段', () => section('historic')],
  ['說明頁 國家級計畫那一段', () => section('dawn')],
  ['說明頁 全球共管那一段', () => section('accord')],
  ['標題畫面的說明頁 最後那一行提示', () => RULE_TITLE_HINT.text],

  /* 行動選單與它印的那幾句 */
  ['推動業界安全協定 簽過之後 選單上的名字', async () => (await signedTreaty()).label],
  ['推動業界安全協定 簽過之後 選單上的提示', async () => (await signedTreaty()).hint],
  ['業界安全協定 續簽完成那一行 這一次沒再簽的那一家後面那一句', () => TREATY_SKIP],
  ['效果行 被推到上限、差是 0 的那一欄 欄名後面那一句', () => LEDGER_ZERO.top],
  ['效果行 被推到 0、差是 0 的那一欄 欄名後面那一句', () => LEDGER_ZERO.floor],
  ['台北版 情報灰項的說明 能力 20 第一行', () => rung(INTEL_BARRED, 20, 0)],
  ['台北版 情報灰項的說明 能力 20 第二行', () => rung(INTEL_BARRED, 20, 1)],
  ['台北版 情報灰項的說明 能力 30 第一行', () => rung(INTEL_BARRED, 30, 0)],
  ['台北版 情報灰項的說明 能力 30 第二行', () => rung(INTEL_BARRED, 30, 1)],
  ['台北版 情報灰項的說明 能力 60 第二行', () => rung(INTEL_BARRED, 60, 1)],
  ['台北版 公開呼籲 出席作證之後 公信力 45 以下的那一句', () => testifyLine(tp, 45)],

  /* 長明 */
  ['長明 第二級那一則 第 1 項的提示', () => cmHint(CHANGMING_EVENTS, 'cm_l2', 1)],
  ['長明 第二級那一則 第 2 項的提示', () => cmHint(CHANGMING_EVENTS, 'cm_l2', 2)],
  ['長明 第三級那一則 第 1 項的提示 灰字那一段', () => grayTail(nth(find(CHANGMING_EVENTS, 'cm_l3').opts, 1).hint)],
  ['長明 第一次來訪 第 1 項的提示', () => cmHint(CHANGMING_VISITS, 'cm_visit1', 1)],
  ['長明 第一次來訪 第 2 項的提示', () => cmHint(CHANGMING_VISITS, 'cm_visit1', 2)],
  ['長明 第二次來訪 第 1 項的提示', () => cmHint(CHANGMING_VISITS, 'cm_visit2', 1)],
  ['長明 第二次來訪 第 2 項的提示', () => cmHint(CHANGMING_VISITS, 'cm_visit2', 2)],

  /* 安全研究與風險揭露 */
  ['安全研究 第 6 級那一頁 內文第 9 行', async () => nth(await sixPlain(), 9)],
  ['安全研究 第 6 級那一頁 險些出事那一頁演過的局 內文第 12 行', async () => nth(await sixWarned(), 12)],
  ['安全研究 第 6 級那一頁 沒演過險些出事那一頁的局 內文第 12 行', async () => nth(await sixPlain(), 12)],
  ['安全研究 第 6 級那一頁 沒演過險些出事那一頁的局 內文第 13 行', async () => nth(await sixPlain(), 13)],
  ['風險揭露那一頁 到 L1 已經滿一年的局 內文第 11 行', async () => nth(await lateReveal(), 11)],
  ['風險揭露那一頁 到 L1 已經滿一年的局 內文第 12 行', async () => nth(await lateReveal(), 12)],

  /* 事件、里程碑、傳奇與歷史級事件（不分開局的） */
  ['訴訟那一則 創作者集體訴訟那一則演過的局 內文第 4 行', async () => nth(page(find(CHAINS, 'lawsuit'), await makeState({ seen: { artist_suit: 1 } })), 4)],
  ['創作者集體訴訟那一則 訴訟那一則演過的局 內文第 3 行', async () => nth(page(find(MINOR_EXTRA2, 'artist_suit'), await makeState({ seen: { lawsuit: 1 } })), 3)],
  ['里程碑 L5 公告第一頁是四個名字那一關 內文第 15 行', () => nth(MILESTONES.find((one) => one.key === 'swarm').good.body, 15)],
  ['里程碑 L5 公告第一頁是四個名字那一關 內文第 16 行', () => nth(MILESTONES.find((one) => one.key === 'swarm').good.body, 16)],
  ['歷史級事件 燒成炭的圖書館 效果行第 2 行', async () => strip(nth(find(HISTORICS_EXTRA, 'herculaneum').fx(await makeState()), 2))],

  /* 通用版那幾句：車庫那一格畫的（開源那一格與台北讀自己那一版，讀法由 origin-words.test.mjs 檢查） */
  ['里程碑 能力 38 說服那一關 好的那一版 內文第 8 行', async () =>
    nth(milestonePage(await makeState(), MILESTONES.find((one) => one.key === 'persuasion'), false).body, 8)],
  ['連鎖事件 公關公司的試算表外流那一則 內文第 6 行', async () => nth(page(CHAIN_FOLLOWUPS.town_deal_leaks, await makeState()), 6)],
  ['連鎖事件 公關公司的試算表外流那一則 第 1 項的說明', async () => item(CHAIN_FOLLOWUPS.town_deal_leaks, await makeState(), 1).tag],

  /* 台北那一格的事件、傳奇、公司地位與曙光 */
  ['台北版 紀錄片團隊那一則的標題', () => find(MINOR, 'documentary').t(tp, {})],
  ['台北版 管制區外包人員那一則的標題', () => find(MINOR_EXTRA2, 'contractor_badge').t(tp, {})],
  ['台北版 業界動態 中東國家級算力那一則', () => flavorText(tp, FLAVOR.find((one) => one.word === 'heatNews'))],
  ['台北版 尖峰降載那一則 內文第 1 行', () => nth(page(find(MINOR, 'grid_curtail'), tp), 1)],
  ['台北版 尖峰降載那一則 第 3 項的名字', () => item(find(MINOR, 'grid_curtail'), tp, 3).label],
  ['台北版 十九份指引那一則的標題', () => vsFed().t(tp, {})],
  ['台北版 十九份指引那一則 內文第 1 行', () => nth(page(vsFed(), tp), 1)],
  ['台北版 十九份指引那一則 內文第 2 行', () => nth(page(vsFed(), tp), 2)],
  ['台北版 十九份指引那一則 第 1 項的名字', () => item(vsFed(), tp, 1).label],
  ['台北版 十九份指引那一則 第 2 項的名字', () => item(vsFed(), tp, 2).label],
  ['台北版 十九份指引那一則 第 3 項的名字', () => item(vsFed(), tp, 3).label],
  ['台北版 各部會 AI 指引那一則的標題', () => patchwork().t(tp, {})],
  ['台北版 各部會 AI 指引那一則 內文第 1 行', () => nth(page(patchwork(), tp), 1)],
  ['台北版 各部會 AI 指引那一則 內文第 2 行', () => nth(page(patchwork(), tp), 2)],
  ['台北版 各部會 AI 指引那一則 內文第 6 行', () => nth(page(patchwork(), tp), 6)],
  ['台北版 各部會 AI 指引那一則 電費帳單那一則選第 3 項的局 內文第 9 行', async () => nth(page(patchwork(), await tpChose({ ratepayer: 2 })), 9)],
  ['台北版 各部會 AI 指引那一則 電費帳單那一則選第 3 項的局 內文第 10 行', async () => nth(page(patchwork(), await tpChose({ ratepayer: 2 })), 10)],
  ['台北版 各部會 AI 指引那一則 履歷篩選那一則選過的局 內文第 9 行', async () => nth(page(patchwork(), await tpChose({ resume_screen: 0 })), 9)],
  ['台北版 各部會 AI 指引那一則 履歷篩選那一則選過的局 內文第 10 行', async () => nth(page(patchwork(), await tpChose({ resume_screen: 0 })), 10)],
  ['台北版 各部會 AI 指引那一則 第 1 項的名字', () => item(patchwork(), tp, 1).label],
  ['台北版 電費帳單那一則 內文第 1 行', () => nth(page(ratepayer(), tp), 1)],
  ['台北版 電費帳單那一則 內文第 3 行', () => nth(page(ratepayer(), tp), 3)],
  ['台北版 電費帳單那一則 內文第 5 行', () => nth(page(ratepayer(), tp), 5)],
  ['台北版 電費帳單那一則 尖峰降載那一則選第 3 項的局 內文第 8 行', async () => nth(page(ratepayer(), await tpChose({ grid_curtail: 2 })), 8)],
  ['台北版 電費帳單那一則 尖峰降載那一則選第 3 項的局 內文第 9 行', async () => nth(page(ratepayer(), await tpChose({ grid_curtail: 2 })), 9)],
  ['台北版 電費帳單那一則 尖峰降載那一則選第 1 項的局 內文第 8 行', async () => nth(page(ratepayer(), await tpChose({ grid_curtail: 0 })), 8)],
  ['台北版 電費帳單那一則 尖峰降載那一則選第 1 項的局 內文第 9 行', async () => nth(page(ratepayer(), await tpChose({ grid_curtail: 0 })), 9)],
  ['台北版 電費帳單那一則的考據', () => refOf(tp, ratepayer())],
  ['台北版 電費帳單那一則 第 1 項的名字', () => item(ratepayer(), tp, 1).label],
  ['台北版 傍晚降載那一則 尖峰降載那一則選第 3 項的局 內文第 8 行', async () => nth(page(find(MINOR_EXTRA3, 'curtailment'), await tpChose({ grid_curtail: 2 })), 8)],
  ['台北版 傍晚降載那一則 尖峰降載那一則選第 3 項的局 內文第 9 行', async () => nth(page(find(MINOR_EXTRA3, 'curtailment'), await tpChose({ grid_curtail: 2 })), 9)],
  ['台北版 虛構法官那一則 各部會 AI 指引那一則選第 1 項的局 內文第 7 行', async () => nth(page(find(MINOR_EXTRA4, 'court_cites'), await tpChose({ state_patchwork: 0 })), 7)],
  ['台北版 共管 批准程序那一場 內文第 12 行', () => nth(A.accordStageBody(tp, A.ACCORD_STAGES.find((one) => one.at === 75)), 12)],
  ['台北版 共管公約 國內政治那一則 內文第 9 行', () => nth(page(pactDomestic(), tp), 9)],
  ['台北版 共管公約 國內政治那一則 第 1 項的說明', () => item(pactDomestic(), tp, 1).tag],
  ['台北版 傳奇 Kwame Asante 收下之後 效果行第 2 行', async () => strip(nth(find(LEGENDS, 'asante').alt.taipei.fx(await makeState({ origin: 'taipei' })), 2))],
  ['台北版 傳奇 Ingrid Halvorsen 那一頁 內文第 16 行', () => nth(aheadPage({ ...tp, taipeiAhead: false }, find(LEGENDS_EXTRA, 'halvorsen').alt.taipei).body, 16)],
  ['台北版 公司地位升到第 6 階那一頁 內文第 4 行', () => nth(stagePage(tp, 5, 6).body, 4)],
  ['台北版 曙光 第一份簡報 內文第 2 行', () => nth(dawnReportPage(tp, 1, '').body, 2)],

  /* 台北那一格證明之前：招募頁與招募研究員的說明 */
  ['台北版 證明之前的招募頁 名單上方第一行 名單上有人', () => hire().desc[0]],
  ['台北版 證明之前的招募頁 名單上方第一行 三位都招了、名單上沒有人', () => hireEmpty().desc[0]],
  ['台北版 證明之前的招募頁 第 1 項的說明', () => hireItem(1).tag],
  ['台北版 證明之前的招募頁 第 2 項的名字', () => hireItem(2).label],
  ['台北版 證明之前的招募頁 第 2 項的提示 灰字的價碼後面那一段', () => afterGray(hireItem(2).hint)],
  ['台北版 證明之前的招募頁 第 2 項的說明第一行', () => nth(hireItem(2).tag, 1)],
  ['台北版 證明之前的招募頁 第 3 項的名字', () => hireItem(3).label],
  ['台北版 證明之前的招募頁 第 3 項的提示 灰字的價碼後面那一段', () => afterGray(hireItem(3).hint)],
  ['台北版 證明之前的招募頁 第 3 項的說明第一行', () => nth(hireItem(3).tag, 1)],
  ['台北版 證明之前的招募頁 第 4 項的名字', () => hireItem(4).label],
  ['台北版 證明之前的招募頁 第 4 項的提示 灰字的價碼後面那一段', () => afterGray(hireItem(4).hint)],
  ['台北版 證明之前的招募頁 第 4 項的說明第一行', () => nth(hireItem(4).tag, 1)],
  ['台北版 招募研究員的說明 證明之前 能力 0 第一行', () => rung(HIRE, 0, 0)],
  ['台北版 招募研究員的說明 證明之前 能力 0 第二行', () => rung(HIRE, 0, 1)],
  ['台北版 招募研究員的說明 證明之前 能力 10 第一行', () => rung(HIRE, 10, 0)],
  ['台北版 招募研究員的說明 證明之前 能力 10 第二行', () => rung(HIRE, 10, 1)],
  ['台北版 招募研究員的說明 證明之前 能力 20 第一行', () => rung(HIRE, 20, 0)],
  ['台北版 招募研究員的說明 證明之前 能力 20 第二行', () => rung(HIRE, 20, 1)],
  ['台北版 招募研究員的說明 證明之前 能力 30 第一行', () => rung(HIRE, 30, 0)],
  ['台北版 招募研究員的說明 證明之前 能力 30 第二行', () => rung(HIRE, 30, 1)],
];
