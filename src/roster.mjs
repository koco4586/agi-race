import { aliveRivals } from './core/levels.mjs';
import { capBegin, capEnd, flush, out, paged, select } from './core/term.mjs';
import { bodyRows, C, chance, clamp, displayWidth, fit, maxBy, pad, pick, randFloat, randInt } from './core/util.mjs';
import { round0, round1, screenW, syncW, usd } from './core/util.mjs';
import { statusStrip, strainTier } from './dashboard.mjs';
import { acct, advisors, clampAll, credibility, debtShown, hireCost, payWage } from './derive.mjs';
import { readiness, readinessShown, researchers, say, staffIncome, strainOf, strainParts, wage } from './derive.mjs';
import { measuredLedger } from './events.mjs';
import { eventScreen, fictionRow } from './screens.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 科學家：你請得到誰，取決於你是誰 ═══════════
 * 頂尖的人會因為你的聲望而來，也會因為你做過的事而走。
 * 而他們離開之後，不會回家 —— 會去對手那裡。
 *
 * 名冊（state.staff）裡也有帶 advisor 的真實人物（legends/real-people.mjs）：數值照整份名冊算，
 * 畫面上他們是顧問 —— 名冊頁另列一段（不印道德星等；結束合作的也在這一段，不進已離職）、人數不算，
 * 離職頁寫結束合作、不寫去向。
 * 那幾句在 ADVISOR_WORDS。
 */

/**
 * 真實人物以顧問身分出現在名冊頁與離職頁上的字（名字由呼叫端接；title 與 alsoLeft 多位用「、」接起來，
 * timeline 一次一位）：
 *   section 名冊頁顧問那一段的段名 · ended 顧問那一段結束合作的那一位那一行（不寫去向，20 欄內）·
 *   fictional 名冊頁研究員清單底下那一行 · title 離職頁（只有顧問）的標題 · firstOne／firstMany 同一頁第一句 ·
 *   alsoLeft 離職頁（兩種都有）顧問那一行 · timeline 結束合作的時間線（一位一筆）
 */
export const ADVISOR_WORDS = {
  section: '顧問',
  ended: '顧問合作已結束',
  fictional: '名單上的研究員都是虛構的人物。',
  title: (names) => names + ' 結束了顧問合作',
  firstOne: '沒有爭吵。只有一封兩行的信：這段顧問合作到這一季為止。',
  firstMany: '沒有爭吵。他們各自寄來一封兩行的信，內容幾乎一樣：這段顧問合作到這一季為止。',
  alsoLeft: (names) => names + ' 也在同一週結束了顧問合作。',
  timeline: (names) => names + ' 結束了顧問合作',
};

/*
 * 離職頁引的那一句（研究員離開時印；只有顧問離開時不印），一項 strain 對一句（RESIGN-map；鍵是 derive.mjs 的
 * strainParts 的鍵，heat 與風險同一句）。列的順序就是同值時的先後：爭議決策 → 掩蓋 → 就緒度 → heat → 風險。
 */
const RESIGN_BY = [
  ['sins', '我不是不能接受風險。我是不能接受我們假裝那不是風險。'],
  ['coverups', '我在會議紀錄裡讀到了自己的名字，在一個我不同意的決定下面。'],
  ['readiness', '我來這裡，是因為你們說會做得不一樣。'],
  ['heat', '你們還是會做出來的。只是不會有我。'],
  ['risk', '你們還是會做出來的。只是不會有我。'],
];
/* 離職那一季照抽一次的那一池（不重複的那幾句）：抽亂數的次數跟改之前一樣，抽到的不用 —— 引哪一句讀 resignLine */
const RESIGN_LINES = [...new Set(RESIGN_BY.map(([, line]) => line))];
/*
 * 離職頁引的那一句：這一頁有 loyal 的研究員走（掩蓋兩次，見 checkDefection）引掩蓋那一句；其餘引 strainParts
 * 最大的那一項對的那一句，同值照 RESIGN_BY 的先後。只讀 state、不抽亂數。
 */
function resignLine(state, loyal) {
  if (loyal) return RESIGN_BY.find(([part]) => part === 'coverups')[1];
  const parts = strainParts(state);
  let best = RESIGN_BY[0];
  for (const one of RESIGN_BY) if (parts[one[0]] > parts[best[0]]) best = one;
  return best[1];
}
/**
 * 招募得到的研究員，都是虛構的人物。stage 與 cred 是公司地位、公信力要到多少，這個人才會出現在名單上；cost 是基準價；
 * cap、align、money、voice、debtCut 是這個人在名冊上時的常駐效果。
 */
export const ROSTER = [
  { id: 'lin', name: '林韻如', honor: '分散式訓練架構', tier: 1, cost: 22,
    stage: 1, cred: 20, ethic: 1, cap: 0.07, talent: 6,
    line: '「我不在乎你們的估值。我在乎你們的叢集利用率是不是真的有 34%。」' },
  { id: 'brenner', name: 'Sofia Brenner', honor: '前消費級產品負責人', tier: 1, cost: 20,
    stage: 1, cred: 15, ethic: 0, money: 7, talent: 4,
    line: '「技術做得再好，沒有人用就什麼都不是。給我六個月。」' },
  { id: 'oyelaran', name: 'Marcus Oyelaran', honor: '評估科學先驅', tier: 1, cost: 24,
    stage: 1, cred: 30, ethic: 2, align: 0.06, debtCut: 2.5, talent: 5,
    line: '「你們現在用的那套基準測試，我八年前就說過它量不到重點了。」' },

  { id: 'okonkwo', name: 'Dr. Amara Okonkwo', honor: '圖靈獎 2031 · 可解釋性', tier: 2, cost: 38,
    stage: 2, cred: 45, ethic: 3, align: 0.13, talent: 8,
    line: '「我要的不是資源，是否決權。如果我說它不能上線，它就不能上線。」' },
  { id: 'chen', name: '陳懷德', honor: '費爾茲獎 2030 · 最佳化理論', tier: 2, cost: 40,
    stage: 2, cred: 40, ethic: 1, cap: 0.13, talent: 8,
    line: '「損失曲面的那個區域，沒有人認真看過。我想去看看。」' },
  { id: 'demir', name: 'Yusuf Demir', honor: '超大規模系統', tier: 2, cost: 36,
    stage: 2, cred: 35, ethic: 1, cap: 0.09, money: 5, talent: 6,
    line: '「給我一座資料中心，我給你多 30% 的有效算力。」' },

  { id: 'weiss', name: 'Hannah Weiss', honor: '圖靈獎 2034 · 形式化驗證', tier: 3, cost: 58,
    stage: 3, cred: 55, ethic: 3, align: 0.19, debtCut: 4.5, talent: 9,
    line: '「我花了二十年證明程式是對的。現在我想證明一個沒有人寫出來的東西是對的。」' },
  { id: 'song', name: '宋在賢', honor: '費爾茲獎 2030 · 幾何深度學習', tier: 3, cost: 60,
    stage: 3, cred: 45, ethic: 2, cap: 0.19, talent: 9,
    line: '「你們卡住的那個問題，我認為它其實是一個幾何問題。」' },
  { id: 'vasquez', name: 'Elena Vasquez', honor: '前監管機關首席科學家', tier: 3, cost: 52,
    stage: 3, cred: 60, ethic: 3, align: 0.07, voice: 0.28, talent: 7,
    line: '「我在體制內寫了十一年的規則，沒有一條擋得住你們。我想換個位置試試。」' },

  { id: 'arakawa', name: '荒川健司', honor: '圖靈獎 2029 · 諾貝爾物理獎 2033 · 統計物理與學習', tier: 4, cost: 85,
    stage: 4, cred: 68, ethic: 3, cap: 0.16, align: 0.16, talent: 12,
    line: '「我只寫了一封信給你：如果你們是認真的，我就來。我不想在旁邊看著這件事發生。」' },
];

/**
 * 畫面上的頭銜。頭銜以「 · 」分段，獎項那一段寫成「獎名 年份」（年份是 2026 以上的遊戲年）：
 * 拿掉以四位數年份結尾、而年份大於 state.year 的段，其餘照順序接回；沒有年份的段一律留著
 * （真人的頭銜段裡沒有年份，照印）。名冊頁、招募選單、主動來信、時間線、人才虹吸與結局頁的銘牌都走它。
 */
export function honorOf(state, member) {
  return member.honor.split(' · ').filter((part) => {
    const year = /(\d{4})$/.exec(part);
    return !year || +year[1] <= state.year;
  }).join(' · ');
}

/**
 * 名冊上那一位說的那一句（招募選單、主動來信的選單與加入那一頁、加入時那一行）：Halvorsen 還在名冊上的局
 * （state.staff 有她；收下過、已經離職的不算），帶 halvorsenLine 的那幾位讀那一句 —— 她量過的是等記憶體那一段，
 * 後到的人講自己量的那一段（1-23）；其餘讀 line。只讀 state
 */
export const lineOf = (state, member) => (member.halvorsenLine && state.staff.some((one) => one.id === 'halvorsen')
  ? member.halvorsenLine : member.line);

/**
 * 台北那一格「證明」之前：開局是台北、還沒接受也沒拒絕過第一期（storylines/taipei.mjs 寫那兩個欄位）。
 * 證明條件成立、第一期那一頁還沒演的那一段仍是 true —— 換名單跟那一頁同一刻。
 * 招募研究員的說明（actions.mjs）、招募選單（hirePage、hireMenu）與主動來信（recruitOffer）讀它。
 */
export const taipeiPreProof = (state) => state.origin === 'taipei' && !state.taipeiPhase && !state.taipeiDeclined;
/* 台北那一格證明之前大量招募的價（wage 的基準，16 的八分之七）；證明之後與另外三格是 16。證明之前打這個折是設計定的，TAIPEI_BULK_BASE 是作者定的數 */
const TAIPEI_BULK_BASE = 14;

/**
 * 還沒招、沒離職、地位與公信力過門檻的人；台北那一格的母體多三位本土研究員（TAIPEI_ROSTER，證明前後都是）。
 * @returns {any[]}
 */
export function candidates(state) {
  const cred = credibility(state);
  return (state.origin === 'taipei' ? ROSTER.concat(TAIPEI_ROSTER) : ROSTER).filter((candidate) =>
    !state.staff.some((other) => other.id === candidate.id) &&
    !(state.lostStaff || []).some((other) => other.id === candidate.id) &&
    state.stage >= candidate.stage && cred >= candidate.cred);
}

/* 招募選單與主動來信那一頁名單上方的第二行（desc 第二格）：招募價怎麼算。四個開局、台北證明前後都是這一句 */
const HIRE_PRICE_NOTE = '價碼是總帳：把人留住的那些年，加在一起。';

/**
 * 招募選單那一頁的 title、desc、allowQuit 與 items（hireMenu 的 select 再加頁首的狀態條；--audit 也畫它）：
 * 第一項是大量招募，接著是 candidates 依 tier 由高到低的前四位（頭銜走 honorOf），最後一項是這季先不招人。
 * 台北那一格證明之前（taipeiPreProof）名單只從 TAIPEI_ROSTER 來，名單上方那一句與大量招募的說明換台北那一組（TAIPEI_HIRE），
 * 大量招募的價讀 TAIPEI_BULK_BASE。
 * 每季安全債那一段等風險揭露頁演過（debtShown）才列，跟結算句、儀表板同一個閘。
 */
export function hirePage(state) {
  const pre = taipeiPreProof(state);
  const pool = candidates(state).filter((member) => !pre || TAIPEI_ROSTER.includes(member))
    .sort((left, right) => right.tier - left.tier).slice(0, 4);
  const bulk = wage(state, pre ? TAIPEI_BULK_BASE : 16);
  /** @type {any[]} */
  const items = [{
    label: '大量招募一般研究員', hint: C.gray + usd(bulk) + '  ' + C.reset + '人才 ++',
    tag: pre ? TAIPEI_HIRE.bulk : '一次進十幾個人。沒有明星，但整體水準會往上抬。', value: 'bulk',
  }];
  for (const candidate of pool) {
    const bits = [];
    if (candidate.cap) bits.push('訓練效率 +' + round0(candidate.cap * 100) + '%');
    if (candidate.align) bits.push('對齊效率 +' + round0(candidate.align * 100) + '%');
    if (candidate.debtCut && debtShown(state)) bits.push('每季安全債 -' + candidate.debtCut);
    if (candidate.money) bits.push('每季 +' + usd(staffIncome(state, candidate.money)));
    if (candidate.voice) bits.push('公開呼籲 +' + round0(candidate.voice * 100) + '%');
    items.push({
      label: candidate.name, value: candidate.id,
      hint: C.gray + usd(hireCost(state, candidate)) + '  ' + C.reset + honorOf(state, candidate),
      tag: [lineOf(state, candidate),
            C.Cyn + bits.join('・') + C.reset +
            C.gray + '　道德敏感度 ' + C.Yel + '★'.repeat(candidate.ethic || 0) + C.reset],
      disabled: state.money < hireCost(state, candidate),
      reason: '資金不足（需 ' + usd(hireCost(state, candidate)) + '）',
    });
  }
  items.push({ label: '這季先不招人', value: 'none' });
  return {
    title: '招募：誰願意為你工作？',
    desc: [pool.length
      ? (pre ? TAIPEI_HIRE.some : '你的聲望決定了誰會回你的信。做過的事，也決定了誰不會。')
      : (pre ? TAIPEI_HIRE.none : '目前沒有頂尖人選願意考慮你們 —— 提高公司地位與公信力，名單才會打開。'),
      HIRE_PRICE_NOTE],
    allowQuit: false,
    items,
  };
}

/** 按下「招募研究員」之後的選單：玩家挑一個人加進名冊，或大量招募一般研究員加人才，當場扣錢；也可以誰都不招。 */
export async function hireMenu(state) {
  const pre = taipeiPreProof(state);
  const picked = await select({ header: () => statusStrip(state), ...hirePage(state) });

  if (picked === 'none' || picked === '__QUIT__') { say(state, '▸ 你把名單收了起來。', C.gray); return; }
  if (picked === 'bulk') {
    payWage(state, pre ? TAIPEI_BULK_BASE : 16);
    const talentGain = pre ? randInt(6, 11) : randInt(9, 15);
    state.talent += talentGain;
    say(state, '▸ 招募成功：人才 +' + talentGain, C.Blu);
    const alive = aliveRivals(state);
    if (alive.length && !pre && chance(0.5)) {
      const rival = pick(alive);
      rival.cap -= randFloat(0.8, 2.0);
      say(state, '  這一批新人裡，有幾個來自 ' + rival.name + '。', C.gray);
    }
    return;
  }
  const candidate = ROSTER.concat(TAIPEI_ROSTER).find((person) => person.id === picked);
  state.money -= hireCost(state, candidate); acct(state, '招募', -hireCost(state, candidate));
  state.staff.push({ ...candidate, hiredAt: state.turn });
  state.talent += candidate.talent || 0;
  state.trust += candidate.ethic >= 3 ? 4 : 1;
  state.board += candidate.tier * 2;
  tl(state, 'staff', candidate.name + ' 加入 Prophecy', honorOf(state, candidate));
  say(state, '▸ ' + candidate.name + '（' + honorOf(state, candidate) + '）加入了 Prophecy。', C.Grn);
  say(state, '  ' + lineOf(state, candidate), C.gray);
}

/**
 * 主動來信那一頁的 title、desc、allowQuit、confirm 與 items（recruitOffer 的 select 再加頁首的狀態條；--audit 也畫它），頭銜走 honorOf；
 * 收人是一次不可逆的決定，只有數字鍵能選
 */
export function recruitPage(state, member) {
  const ask = hireCost(state, member, 0.8);
  return {
    title: member.name + ' 主動寫信給你',
    desc: [honorOf(state, member) + '　　開價 ' + usd(ask) + '（低於行情，因為是對方想來）', HIRE_PRICE_NOTE],
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: '收下這個人', value: 'yes', hint: C.gray + usd(ask) + C.reset,
        tag: lineOf(state, member), disabled: state.money < ask, reason: '資金不足' },
      { label: '婉拒', value: 'no',
        tag: '你現在有更急的事要做。' },
    ],
  };
}

/** 自發的招募機會：地位到了，人自己會來 */
export async function recruitOffer(state) {
  if (state.turn < 5 || chance(0.86)) return;
  const pre = taipeiPreProof(state);
  const pool = candidates(state).filter((person) => (pre ? TAIPEI_ROSTER.includes(person) : person.tier >= 2)
    && state.money >= hireCost(state, person, 0.8));
  if (!pool.length) return;
  const candidate = pick(pool);
  const picked = await select({ header: () => statusStrip(state), ...recruitPage(state, candidate) });
  /* 婉拒的那一位記進 state.declined（只記 id）：Dean 在的時候的人才虹吸不會不經玩家同意把他帶進名冊
     （economy.mjs 的 runSiphon）；招募選單與之後的來信照舊列得到他，改變心意的話玩家還可以自己去招 */
  if (picked !== 'yes') state.declined = (state.declined || []).concat(candidate.id);
  if (picked === 'yes') {
    state.money -= hireCost(state, candidate, 0.8); acct(state, '招募', -hireCost(state, candidate, 0.8));
    state.staff.push({ ...candidate, hiredAt: state.turn });
    const was = { talent: state.talent, trust: state.trust, board: state.board };
    state.talent += candidate.talent || 0;
    state.trust += candidate.ethic >= 3 ? 4 : 1;
    state.board += candidate.tier * 2;
    tl(state, 'staff', candidate.name + ' 加入 Prophecy', honorOf(state, candidate));
    await eventScreen(state, {
      kicker: '人才 · 加入',
      title: candidate.name + ' 加入了 Prophecy',
      body: [lineOf(state, candidate), '', '你們的頂尖研究員名單上，現在有 ' + researchers(state).length + ' 個名字。'],
      fx: [measuredLedger(state, Object.keys(was), was) + '，研究效率提升'],
      color: C.Grn,
    });
  }
}

/*
 * 新人保護期：招進來的那一季與後三季不擲離職的骰子，保護期的長度 PROTECT_Q 是作者定的數。hiredAt 是招募（hireMenu）、主動來信
 * （recruitOffer）、Dean 在的時候找上門（economy.mjs 的 runSiphon）那三處記的季；沒有 hiredAt 的人照擲
 * （傳奇、瑞德、顧問）。loyal 那一條線不看它
 */
const PROTECT_Q = 4;

/**
 * 決定這一季名冊上有沒有人離開，有就移出名冊、畫離職頁。團隊道德壓力偏高時才可能有人走；
 * 帶 loyal 的人不看壓力，加入之後玩家又隱瞞兩次（state.coverups）就走。gameLoop 每季呼叫一次。
 */
export async function checkDefection(state) {
  if (!state.staff.length) return;
  /*
   * 擲不擲看這一季兩個時點的團隊道德壓力，兩個都在 strainTier 第 1 檔起（儀表板團隊那一行印警告的那幾檔）才擲：
   * 行動選單那一刻的（state.strainMenu，loop.mjs 在 actionMenu 之前記）與現在的（strainOf；gameLoop 在這一季的行動
   * 與季末前面那幾頁之後才叫這一支）。玩家一定先在選單上看過一次警告才會有人走：這一季做完事才升上來的，下一季選單上
   * 看到了才擲；看到警告的那一季還來得及補救：那一季把壓力降回第 0 檔，季尾就不擲。擲的機率讀現在的壓力；
   * strainMenu 是 null（還沒到過選單）的時候只看現在的
   */
  const strain = strainOf(state);
  const calm = strainTier(state.strainMenu ?? strain) === 0 || strainTier(strain) === 0;
  /*
   * loyal 的人是為了一個很具體的理由來的，而那個理由不是「你們很乾淨」。
   * 做得難看、就緒度難看、風險難看，都不會趕走他們 —— 他們就是來修這些的。
   *
   * 會趕走他們的只有一件事：你開始隱瞞。那是一條線，不擲骰子 ——
   * 第一次他當作沒看到，第二次他就走了。
   */
  const loyalGone = state.staff.filter((member) => member.loyal && state.coverups - (member.sinceCoverups || 0) >= 2);
  if (calm && !loyalGone.length) return;
  const leaving = loyalGone.slice();
  for (const member of state.staff) {
    if (member.loyal || calm) continue;
    if (member.hiredAt !== undefined && state.turn - member.hiredAt < PROTECT_Q) continue;
    const odds = clamp((strain - 1.4) * 0.055 * (member.ethic || 0), 0, 0.42);
    if (chance(odds)) leaving.push(member);
  }
  if (!leaving.length) return;

  const alive = aliveRivals(state);
  for (const member of leaving) {
    state.staff = state.staff.filter((other) => other.id !== member.id);
    state.lostStaff = state.lostStaff || [];
    state.lostStaff.push(member);
    state.talent -= member.talent || 0;
    state.trust -= 3;
    state.board -= 2;
    /* 他在的時候給你的那些常駐效果（member.grants 列的旗標），跟著他一起走。 */
    for (const k of (member.grants || [])) state[k] = false;
    if (!state.deanSiphon) state.deanQuip = null;
    if (alive.length) {
      /* 道德敏感度 3 以上或帶對齊研究（align）的人去最在乎安全（care 最高）的那一家，其餘去能力（cap）最高的 */
      const rival = maxBy(alive, member.ethic >= 3 || member.align ? 'care' : 'cap');
      rival.cap += (member.cap || 0) * 22;
      rival.care *= 1 + (member.align || 0) * 1.6;
      member.wentTo = rival.name;
    }
  }
  /*
   * 辭職台詞照抽一次、抽到的不用（抽亂數的次數不看誰走）；引哪一句讀 resignLine：loyal 的研究員走就是掩蓋那一句，
   * 其餘讀 strain 最大的那一項。只有顧問離開的那一頁不印它
   */
  pick(RESIGN_LINES);
  const said = resignLine(state, loyalGone.some((member) => !member.advisor));
  const gone = { staff: leaving.filter((member) => !member.advisor),
                 advisors: leaving.filter((member) => member.advisor) };
  noteDefection(state, gone);
  await eventScreen(state, defectionPage(leaving, gone, said));
  clampAll(state);
}

const namesOf = (members) => members.map((member) => member.name).join('、');

/*
 * 離職的時間線：研究員一筆（照舊寫去向）；顧問一位一筆（結束合作、帶 real）——
 * 時間線的列在 44 欄字那一格只有 18 欄（放不下截成 17 欄加「…」），一筆一個名字，每一位的名字才整個看得到。
 */
function noteDefection(state, gone) {
  if (gone.staff.length) {
    tl(state, 'leave', namesOf(gone.staff) + ' 離開了 Prophecy',
       gone.staff.filter((member) => member.wentTo).map((member) => member.name + ' → ' + member.wentTo).join('　'));
  }
  for (const member of gone.advisors) tl(state, 'leave', ADVISOR_WORDS.timeline(member.name), '', true);
}

/* 研究員離開的那幾段：第一句、引的那一句、去向 */
function staffBody(people, said) {
  return [
    people.length === 1
      ? '沒有爭吵，沒有公開信。只有一封三行的信，和一張交回來的門禁卡。'
      : '他們約好了同一天遞辭呈。沒有爭吵，只有幾張交回來的門禁卡。',
    '',
    '「' + said + '」',
    '',
    ...people.filter((member) => member.wentTo)
      .map((member) => member.name + ' 三週後出現在 ' + member.wentTo + ' 的官網上。'),
  ];
}

/*
 * 只有顧問離開那一頁的標題：名字接結束合作。整句放不下這一頁的寬度，就只留第一位、接「等 N 位」，
 * 全部的名字移到內文第一段（回傳 moved）。
 */
function advisorTitle(advs) {
  syncW();
  const full = ADVISOR_WORDS.title(namesOf(advs));
  if (advs.length === 1 || displayWidth('  ' + full) <= screenW) return { title: full, moved: [] };
  return { title: ADVISOR_WORDS.title(advs[0].name + ' 等 ' + advs.length + ' 位'), moved: [namesOf(advs), ''] };
}

/*
 * 離職那一頁。只有研究員：照舊（引一句辭職台詞、寫去向、最後一行紅字）。
 * 有顧問的頁帶 real（考據行的位置印白字聲明）：只有顧問 —— 標題與第一句是結束合作，不引台詞、不寫去向、
 * 不印紅字那一行；兩種都有 —— 標題、第一句與去向只寫研究員，紅字那一行（「現在在對手手上」那一句）緊接在
 * 研究員的去向後面、排在顧問那一行之前，讀得出只寫研究員；空一行之後一行寫顧問結束合作。
 * 人才與信任那一行照整份離開的人算（數值照算），常駐效果那一行誰帶著就印。
 */
function defectionPage(leaving, gone, said) {
  const people = gone.staff;
  const taken = C.Red + '沒寫進文件的那些東西，現在在對手手上。' + C.reset;
  const fx = ['人才 -' + leaving.reduce((total, member) => total + (member.talent || 0), 0) +
              '、公眾信任 -' + leaving.length * 3 + '，研究效率下降',
              ...(leaving.some((member) => (member.grants || []).length)
                ? [C.Red + '他在的時候你多出來的那些東西，今天一起沒有了 ——' +
                   '訓練效率、招募折扣、以及事故的尾端保護。' + C.reset] : [])];
  if (!gone.advisors.length) {
    return { kicker: '人才流失 · ' + leaving.length + ' 人離職', title: namesOf(people) + ' 離開了 Prophecy',
             body: staffBody(people, said), fx: [...fx, taken], color: C.Red };
  }
  if (!people.length) {
    const head = advisorTitle(gone.advisors);
    const first = gone.advisors.length === 1 ? ADVISOR_WORDS.firstOne : ADVISOR_WORDS.firstMany;
    return { kicker: '人才流失', title: head.title, body: [...head.moved, first], fx, color: C.Red, real: true };
  }
  const body = [...staffBody(people, said), taken, '', ADVISOR_WORDS.alsoLeft(namesOf(gone.advisors))];
  return { kicker: '人才流失 · ' + people.length + ' 人離職', title: namesOf(people) + ' 離開了 Prophecy',
           body, fx, color: C.Red, real: true };
}

/*
 * 名冊頁上的一位：名字與頭銜那一行，加上效果那一行（有效果才有）。
 * 研究員那一行最後是道德星等；顧問（真實的人）不印星等 —— 遊戲不替真實的人評分，頭銜那一欄放寬到
 * 跟效果那一行同一個右緣（screenW - 2）。
 * 每季安全債那一段等風險揭露頁演過（debtShown）才列，跟結算句、儀表板同一個閘。
 */
function memberRows(state, member) {
  const bits = [];
  if (member.cap) bits.push('訓練 +' + round0(member.cap * 100) + '%');
  if (member.align) bits.push('對齊 +' + round0(member.align * 100) + '%');
  if (member.debtCut && debtShown(state)) bits.push('安全債 -' + member.debtCut + '/季');
  if (member.money) bits.push('+' + usd(staffIncome(state, member.money)) + '/季');
  if (member.voice) bits.push('呼籲 +' + round0(member.voice * 100) + '%');
  const hw = Math.max(10, screenW - 36);
  const name = '   ' + C.Cyn + pad(fit(member.name, 18), 18) + C.reset + C.gray;
  const honor = honorOf(state, member);
  const rows = [member.advisor
    ? name + fit(honor, screenW - 23) + C.reset
    : name + pad(fit(honor, hw), hw) + C.reset +
      C.gray + '道德 ' + C.Yel + '★'.repeat(member.ethic || 0) + C.reset];
  if (bits.length) rows.push('      ' + C.gray + fit(bits.join('・'), screenW - 8) + C.reset);
  return rows;
}

/*
 * 不在名冊上的一位，一行：名字 18 欄、頭銜、最後一欄 20 欄。研究員寫去向（已離職那一段），
 * 結束合作的顧問寫合作結束、不寫去了哪裡（顧問那一段）。
 * 頭銜那一欄分得到 10 欄以上才印（版面不到 52 欄時整欄不印，名字與最後一欄照印，不超寬）；頭銜照這一局的年份走 honorOf。
 */
function goneRow(state, member) {
  const hw2 = screenW - 42 >= 10 ? screenW - 42 : 0;
  const where = member.advisor ? ADVISOR_WORDS.ended : member.wentTo ? '現在在 ' + member.wentTo : '離開了這個產業';
  return '   ' + C.gray + pad(fit(member.name, 18), 18) + (hw2 ? pad(fit(honorOf(state, member), hw2), hw2) : '') +
         fit(where, 20) + C.reset;
}

/*
 * 顧問那一段：段名；現任的每位兩行（不印道德星等）；結束合作的每位一行，排在現任之後；段尾一行白字聲明。
 * 名冊上沒有顧問、lostStaff 裡也沒有帶 advisor 的，整段不印。
 */
function advisorRows(state) {
  const current = advisors(state);
  const ended = (state.lostStaff || []).filter((member) => member.advisor);
  if (!current.length && !ended.length) return [];
  return ['', '  ' + C.gray + ADVISOR_WORDS.section + C.reset,
    ...current.flatMap((member) => memberRows(state, member)), ...ended.map((member) => goneRow(state, member)),
    fictionRow()];
}

/* 已離職那一段：只列研究員（結束合作的顧問在顧問那一段） */
function lostRows(state) {
  const lost = (state.lostStaff || []).filter((member) => !member.advisor);
  return lost.length ? ['', '  ' + C.gray + '已離職' + C.reset, ...lost.map((member) => goneRow(state, member))] : [];
}

/**
 * 名冊頁：研究員清單（只列研究員），底下一行說明研究員是虛構的人物（有沒有研究員都印，放不下這一頁的寬度就折行）；
 * 然後是顧問那一段、已離職（只有研究員）與團隊的道德壓力。
 */
export async function rosterScreen(state) {
  syncW();
  const _prev = capBegin();
  out();
  out('  ' + C.bold + C.Wht + 'Prophecy 的頂尖研究員' + C.reset);
  out();
  const staff = researchers(state);
  if (!staff.length) {
    out('   ' + C.gray + '目前還沒有具名的頂尖研究員願意加入。' + C.reset);
    out('   ' + C.gray + '提高公司地位與公信力，名單就會打開。' + C.reset);
  }
  for (const member of staff) memberRows(state, member).forEach((row) => out(row));
  for (const row of bodyRows([ADVISOR_WORDS.fictional], C.gray)) out(row);
  advisorRows(state).forEach((row) => out(row));
  lostRows(state).forEach((row) => out(row));
  out();
  /*
   * 五項全部列出來，而且要跟 strainOf() 一樣多；就緒度那一項 L1 起才算（strainParts），也 L1 起才列（readinessShown）。
   * 少列就緒度（低於 52% 加 2.2）與風險（高於 70 加 1.5）的話，
   * 那兩項加起來 3.7，單獨就跨得過最高級的門檻 3。玩家會看到
   * 「隨時會有人遞辭呈」，而括號裡三個數字全是 0，找不出原因。
   * 五項擠不進一行（最寬的情況已經 70 欄），所以拆成第二行。
   * 評語照 dashboard.mjs 的 strainTier 分檔，儀表板團隊那一行的警告讀同一支。
   */
  const tier = strainTier(strainOf(state));
  out(fit('  ' + C.gray + '團隊道德壓力：' + C.reset +
      [C.Grn + '穩定', C.Yel + '有人在私下討論', C.Red + '隨時會有人遞辭呈'][tier] +
      C.reset, screenW - 2));
  out(fit('   ' + C.gray + '未爆彈 ' + state.coverups + '　爭議決策 ' + round1(state.sins) +
      '　事故餘溫 ' + round1(state.heat) +
      (readinessShown(state) ? '　就緒度 ' + round0(readiness(state) * 100) + '%' : '') +
      '　風險 ' + round0(state.risk) + C.reset, screenW - 2));
  out();
  flush();
  const _lines = capEnd(_prev);
  await paged(statusStrip(state), _lines);
}
/* ═══════════ 更多研究員 ═══════════
 * 由 registry 併進 ROSTER。
 */
/** 另一批研究員，欄位跟 ROSTER 一樣。registry.mjs 載入時併進 ROSTER，招募讀的是併好的 ROSTER。 */
export const ROSTER_EXTRA = [
  { id: 'priya', name: 'Priya Raghunathan', honor: '評測集建構與資料品質', tier: 1, cost: 21,
    stage: 1, cred: 25, ethic: 2, align: 0.05, talent: 6,
    line: '「你們的評測集裡有 3% 的題目答案是錯的。我知道，因為我重做了一遍。」' },
  { id: 'herrera', name: 'Tomás Herrera', honor: '推論最佳化', tier: 1, cost: 19,
    stage: 1, cred: 12, ethic: 0, cap: 0.05, money: 6, talent: 4,
    line: '「同樣的模型，我可以讓它便宜四倍。這聽起來不性感，但它決定你能活多久。」' },
  { id: 'haddad', name: 'Dr. Noor Haddad', honor: '神經科學轉行 · 表徵學習', tier: 2, cost: 35,
    stage: 2, cred: 38, ethic: 2, cap: 0.10, align: 0.05, talent: 7,
    line: '「我花了十五年研究大腦怎麼表示概念。你們的模型正在做一樣的事，而且做得更明顯。」' },
  { id: 'shiraishi', name: '白石涼子', honor: '具身智慧與機器人', tier: 2, cost: 37,
    stage: 2, cred: 30, ethic: 1, cap: 0.11, money: 4, talent: 7,
    line: '「螢幕裡的智慧不算智慧。給我一雙手，我讓它學會世界真的是什麼樣子。」' },
  { id: 'okafor', name: 'Dr. Samuel Okafor', honor: '圖靈獎 2033 · 分散式系統', tier: 3, cost: 56,
    stage: 3, cred: 48, ethic: 2, cap: 0.14, debtCut: 3, talent: 9,
    line: '「你們的訓練叢集有 14% 的時間在等待。我來之前就已經算過了。」',
    /* Halvorsen 還在名冊上的局讀這一句（lineOf；1-23：她量的是等記憶體那一段） */
    halvorsenLine: '「你們的晶片有 14% 的時間在互相等。我來之前就算過了，跟記憶體無關。」' },
  { id: 'ferreira', name: 'Ana Ferreira', honor: '費爾茲獎 2034 · 隨機分析', tier: 3, cost: 59,
    stage: 3, cred: 46, ethic: 2, cap: 0.16, align: 0.08, talent: 9,
    line: '「訓練動力學是一個隨機微分方程。大部分人把它當成工程。它不是。」' },
  { id: 'liorbd', name: 'Dr. Lior Ben-David', honor: '對抗性穩健性', tier: 3, cost: 54,
    stage: 3, cred: 52, ethic: 3, align: 0.14, debtCut: 4, talent: 8,
    line: '「我這輩子只做一件事：想辦法讓東西壞掉。我很擅長，所以你們應該讓我先來。」' },
  { id: 'xie', name: '謝云舟', honor: '圖靈獎 2032 · 大規模訓練理論', tier: 4, cost: 82,
    stage: 4, cred: 62, ethic: 2, cap: 0.17, align: 0.08, talent: 12,
    line: '「我可以告訴你下一個數量級會發生什麼。我不能告訴你那之後會發生什麼 —— 沒有人可以。」' },
];

/**
 * 台北那一格自己的三位本土研究員：人選的第 1 級（tier，不是能力等級）、沒有地位與公信力門檻，一開局就在；這幾點是設計定的。
 * 三位的 cost 比一般名單的人低很多，證明前後都是這個價；cost 是作者定的數，證明之後不調回這一點是設計定的。
 * 證明之前招募選單與主動來信只出這三位；證明之後還沒招的跟一般的人一起在名單上（candidates），
 * 主動來信只抽第 2 級以上，這三位不再來信。不併進 ROSTER（registry.mjs 不動）。
 */
export const TAIPEI_ROSTER = [
  { id: 'taipei_1', name: '曾宥翔', honor: '成大資工 · 分散式訓練', tier: 1, cost: 1,
    stage: 0, cred: 0, ethic: 1, cap: 0.06, talent: 5,
    line: '「同學都進了竹科。總要有一個人留在這裡。」' },
  { id: 'taipei_2', name: '詹若琳', honor: '清大 · 評估與對齊', tier: 1, cost: 1,
    stage: 0, cred: 0, ethic: 2, align: 0.05, talent: 5,
    line: '「它說錯的話，我想比使用者先聽到。」' },
  { id: 'taipei_3', name: '涂家豪', honor: '二十年系統整合', tier: 1, cost: 1,
    stage: 0, cred: 0, ethic: 1, money: 6, talent: 3,
    line: '「你們缺的是有人把它賣出去。」' },
];

/* 台北那一格證明之前招募選單上的字：大量招募那一項的說明、名單上方那一句（有人、沒人） */
const TAIPEI_HIRE = {
  bulk: '人比你預期的要少。來的多半是第一次找工作的。',
  some: '名單很短。上面的人，都先讀過你們的報告。',
  none: '願意先來的，都已經來過了。',
};
