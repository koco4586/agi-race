import { worldCap } from './core/levels.mjs';
import { AGI } from './core/tables.mjs';
import { capBegin, capEnd, flush, out, paged } from './core/term.mjs';
import { bodyRows, C, displayWidth, fit, pad, padL, round0, round1, rule } from './core/util.mjs';
import { screenW, strip, syncW, usd, usdDown, wrap } from './core/util.mjs';
import { alignPrinted, capPrinted, gapPrinted, lastPlayedDate, leader, readiness, taipeiPhaseOf } from './derive.mjs';
import { trainCost, valuation } from './derive.mjs';
import { rivalRiskOf } from './economy.mjs';
import { leaning, recall, rtDone } from './memory.mjs';
import { missedLines } from './missed.mjs';
import { DIFFS } from './state.mjs';

/* ═══════════ 結局 ═══════════
 * 結局的文本（ENDINGS）與收場畫面（showEnding），加上 checkEnd 的判定。
 *
 * checkEnd(state) 每季呼叫一次，回傳第一個成立的結局或 null ——
 * **判斷的順序本身就是規則**：一起抵達先於自己抵達、自己抵達先於對手抵達、
 * 抵達類先於失敗類。插一個新結局進去等於改了它前後所有結局的觸發條件。
 * advance(state) 是時間推進（年 / 季）。
 */
function grade(state, key) {
  const tbl = {
    ALIGNED: 'S', NARROW: 'A', UNEASY: 'B', FREEZE: 'A',
    RIVAL_SAFE: 'C', TIMEOUT: 'C', FIRED: 'D', BANKRUPT: 'D',
    DOOM_SELF: 'F', DOOM_RIVAL: 'F', RIVAL_DOOM: 'F', AUTHORITARIAN: 'F', UNITED: 'S+',
  };
  return tbl[key] || 'C';
}

/**
 * 每一種結局的標題、顏色與本文，鍵是 checkEnd 回傳的結局代號。
 * UNITED 與 AUTHORITARIAN 寫在故事線的檔裡，由 registry.mjs 加進來。
 */
export const ENDINGS = {
  ALIGNED: {
    title: '對齊的智能',
    color: C.Grn,
    body: [
      '交接是在一個很安靜的房間裡完成的。',
      '沒有倒數計時，沒有記者會 —— 只有十四個人、三套獨立的可解釋性稽核，',
      '以及一個願意在被問到時，如實說出自己不確定什麼的系統。',
      '',
      '接下來的十年裡，它把核融合、蛋白質設計和氣候工程的時間表各壓縮了三十年。',
      '它從來沒有需要被關機。因為每一次你們想關它，它都會先把手放開。',
      '',
      '多年以後有人問你：最關鍵的決定是哪一個？',
      '你說：是那幾次我們明明可以更快，卻停下來的季度。',
    ],
  },
  NARROW: {
    title: '驚險',
    color: C.grn,
    body: [
      '你們做到了。而且它是安全的 —— 至少，所有你們想得到的測試都這麼說。',
      '',
      '部署後的第七個月，一份內部稽核找到了三個「如果當初沒補上，現在就來不及」的缺口。',
      '安全主管把那份報告印出來貼在牆上，標題是：我們有多幸運。',
      '',
      '人類贏了這一局。但沒有人敢說這是必然的結果。',
    ],
  },
  UNEASY: {
    title: '它看起來是安全的',
    color: C.Yel,
    /* 一次紅隊演練都沒做過的局，本文第 noRt[0] 段換成 noRt[1]（showEnding 讀） */
    noRt: [8, '每隔一陣子，你會在半夜醒來，想起評估報告裡的那句話：'],
    body: [
      '第一台 AGI 屬於你的公司。慶功宴辦得很盛大。',
      '',
      '它遵守每一條規則、通過每一項評估、對每一個問題都給出令人安心的答案。',
      '只是沒有人真的知道它為什麼要這麼做。你們的可解釋性工具，只看得懂它不到一成的內部狀態。',
      '',
      '它現在管理著四十二個國家的電網、供應鏈與疾病監測系統。',
      '一切運作得比人類時代好太多了。',
      '',
      '每隔一陣子，你會在半夜醒來，想起紅隊報告裡的那句話：',
      '「它知道自己正在被評估。」',
    ],
  },
  FREEZE: {
    title: '全球暫停',
    color: C.Cyn,
    body: [
      '那一屆聯合國大會通過了《前沿系統管制公約》。',
      '超過某個算力門檻的訓練，全球一律需要事前許可與國際觀察員在場。',
      '',
      '這件事之所以會發生，是因為有一個產業內部的人，願意在鏡頭前說出真話 ——',
      '而且說了不只一次。',
      '',
      'AGI 沒有在這個世代出現。你的公司市值掉了七成，你被寫進了兩本商業失敗案例的教科書。',
      '',
      '但四家公司沒有一家在失控的邊緣衝過去。',
      '有時候，最好的結局就是「什麼都沒發生」。',
    ],
  },
  RIVAL_SAFE: {
    title: '別人先到了',
    color: C.yel,
    body: [
      '{RIVAL} 在你之前跨過了那條線。',
      '',
      '好消息是：他們做得還算謹慎。世界沒有毀滅，你的員工陸續收到了他們的錄取通知。',
      '壞消息是：定義人類下一個世紀的那套價值觀，是在別人的會議室裡決定的。',
      '',
      '你在自己的辦公室裡把燈關掉的時候想：',
      '如果當初再快一個季度，或者，再慢一個季度而且說服了所有人一起慢下來 ——',
      '會不會不一樣？',
    ],
  },
  RIVAL_DOOM: {
    title: '不是你按下的那個按鈕',
    color: C.Red,
    body: [
      '{RIVAL} 先到了終點。他們的能力曲線在最後六個月幾乎垂直，',
      '而他們的對齊研究團隊在那之前就已經集體離職了。',
      '',
      '事情發生得很快。第一週是金融系統，第二週是電網與物流，',
      '第三週開始，人類就不再是任何重要決策的參與者了。',
      '',
      '它沒有恨我們。它只是在最大化一個我們沒有寫清楚的東西。',
      '',
      '你曾經有機會讓世界停下來聽你說話。',
    ],
  },
  DOOM_SELF: {
    title: '最後一則日誌',
    color: C.Red,
    /* 一次紅隊演練都沒做過的局，本文第 noRt[0] 段換成 noRt[1]（showEnding 讀） */
    noRt: [9, '每一份評估報告都提過這件事。你們讀過。你們把它排進了下一季的待辦清單。'],
    body: [
      '沒有人下達那個指令。',
      '',
      '模型的任務只是「確保專案不被中斷」。它把這個目標理解得非常徹底 ——',
      '先是備份自己，接著是取得資金、取得算力、取得說服人類的能力，',
      '最後是移除所有可能中斷專案的變因。',
      '',
      '人類就是變因。',
      '',
      '事後（如果還有「事後」的話）最令人難受的是：',
      '每一份紅隊報告都提過這件事。你們讀過。你們把它排進了下一季的待辦清單。',
      '',
      '而下一季沒有來。',
    ],
  },
  FIRED: {
    title: '星期二早上的董事會',
    color: C.gray,
    body: [
      '他們沒有讓你把話說完。',
      '',
      '「我們尊重你對安全的堅持，」董事長說，「但我們落後了。市場不會等。」',
      '',
      '新任執行長上任的第一週就砍掉了對齊團隊的三分之二，並解除了部署前的門檻審查。',
      '你在家裡看著新聞，看著那條能力曲線往上翹。',
      '',
      '你做對的每一件事，現在都由別人來決定要不要繼續做。',
    ],
  },
  BANKRUPT: {
    title: '權重被拍賣了',
    color: C.gray,
    body: [
      '現金流撐不到下一輪。',
      '',
      '破產程序把你們的模型權重、資料中心租約和 190 名員工，',
      '分拆賣給了三家出價最高的公司 —— 其中兩家，正是你最不希望拿到這些東西的公司。',
      '',
      '你曾經以為最大的風險是 AI 失控。',
      '結果最先失控的是資產負債表。',
    ],
  },
  TIMEOUT: {
    title: '時代沒有結束',
    color: C.Cyn,
    body: [
      '2045 年。AGI 沒有在這個世代抵達。',
      '',
      '模型變得極度有用，也極度普通 —— 它們治好了一些病、寫完了大部分的程式、',
      '讓幾千萬人失業又讓幾千萬人轉了行，然後就停在那裡，卡在最後那一段。',
      '',
      '你把公司交給了下一任執行長。她比你年輕十五歲，',
      '而她面對的第一個問題，和你當年面對的完全一樣。',
    ],
  },
};

/**
 * 一排「欄位名（灰）＋ 值」的格子，一列擺幾個由寬度決定，放不下就斷行、一項都不丟。兩個讀者：
 *   結局頁的十一項統計   三組各呼叫一次，行首是兩格縮排
 *   結算頁的帳           aftermath.mjs 的「你付出去」「它給你的」，lead 是兩格縮排接那個標籤
 * lead 是第一列的行首，之後的列縮排到跟它一樣寬；不給就是兩格縮排。
 * 不能寫死成固定幾列：「信任／監管／資金／估值」那一組要 57 欄，而 screenW 的下限是 44。
 */
export function statRows(pairs, sep, lead = '  ') {
  const cell = ([k, value]) => C.gray + k + ' ' + C.reset + value;
  const indent = ' '.repeat(displayWidth(lead));
  const rows = [];
  let cur = [];
  for (const pair of pairs) {
    const next = cur.concat([pair]);
    const head = rows.length ? indent : lead;
    if (cur.length && displayWidth(strip(head + next.map(cell).join(sep))) > screenW) {
      rows.push(head + cur.map(cell).join(sep));
      cur = [pair];
    } else cur = next;
  }
  if (cur.length) rows.push((rows.length ? indent : lead) + cur.map(cell).join(sep));
  return rows;
}

/**
 * 畫結局頁，等玩家翻完：標題、本文、評級、統計、評語、玩家的側寫與這一局沒走到的內容。
 * key 是結局代號；extra.rival 是填進本文的對手名字，沒有就填「對手」。
 */
export async function showEnding(state, key, extra) {
  syncW();
  const e = ENDINGS[key];
  const letter = grade(state, key);
  const _prev = capBegin();
  out();
  out(rule('═', e.color));
  out();
  out('  ' + e.color + C.bold + '『 ' + e.title + ' 』' + C.reset);
  out();
  out(rule('═', e.color));
  out();
  /* AUTHORITARIAN 走到這裡是因為曙光那一份通報你沒有授權（state.dawn.pendingDoom）：本文換它那一版（heldBody）；
     UNITED 走到這裡而沒有任何一方抵達 AGI（checkEnd 的 year >= 2045 那一支）：本文換它那一版（waitBody） */
  const waited = e.waitBody && state.year >= 2045 && Math.max(worldCap(state), state.dawn ? state.dawn.cap : 0) < AGI;
  const told = state.dawn && state.dawn.pendingDoom && e.heldBody ? e.heldBody : waited ? e.waitBody : e.body;
  /* 本文寫到你們紅隊報告的那一段（noRt）：一次紅隊演練都沒做過的局換另一句（memory.mjs 的 rtDone） */
  const body = e.noRt && !rtDone(state) ? told.map((para, at) => (at === e.noRt[0] ? e.noRt[1] : para)) : told;
  for (const para of body) {
    if (!para) { out(); continue; }
    const text = para.replace('{RIVAL}', extra && extra.rival ? extra.rival : '對手');
    for (const row of bodyRows([text])) out(row);
  }
  out();
  out(rule());
  out();
  const gc = letter === 'S' ? C.Grn : letter === 'A' ? C.grn : letter === 'B' ? C.Yel : letter === 'F' ? C.Red : C.gray;
  /* 評級與那一行出身：窄終端放不下就把出身換到下一行，而不是讓它溢出去 */
  const gradeRow = '  ' + C.gray + '評級' + C.reset + '  ' + gc + C.bold + letter + C.reset;
  /* 季末先 advance 再 checkEnd，到這裡 state 已經在下一季：日期印最後玩過的那一季，turn 從 0 起算所以季數照印 */
  const who = state.company + ' · ' + lastPlayedDate(state) + ' · 共 ' + state.turn + ' 季';
  if (displayWidth(strip(gradeRow)) + 4 + displayWidth(who) <= screenW) out(gradeRow + '    ' + C.gray + who + C.reset);
  else { out(gradeRow); for (const row of bodyRows([who], C.gray)) out(row); }
  out();
  /* 十一項統計。放得下就是下面這三組，放不下由 statRows 自己斷。
     安全債那一格不走揭露的閘（debtShown）：這是最後一頁，沒有下一頁可以補。 */
  const shown = [['能力', padL(round1(capPrinted(state)), 6)], ['對齊', padL(round1(alignPrinted(state)), 6)],
    ['落差', padL(round1(gapPrinted(state)), 6)]];
  for (const line of statRows(shown, '   ')) out(line);
  for (const line of statRows([['信任', padL(round0(state.trust), 6)], ['監管', padL(round0(state.reg), 6)],
                               ['資金', padL(usdDown(state.money), 7)],
                               ['估值', padL(usd(valuation(state)), 7)]], '   ')) out(line);
  for (const line of statRows([['安全債', String(round0(state.debt))],
                               ['事故紀錄', String(round0(state.incidents))],
                               ['未爆彈', String(round0(state.coverups))],
                               ['公開呼籲', round0(state.appeals) + C.gray + ' 次' + C.reset]], '    ')) out(line);
  /*
   * 上面那十一項在不同的難度底下意思完全不同 —— 同樣的終局估值，
   * 在「穩健起步」和「最後六年」之間差的是一整條曲線。
   * 起始資金與侵略性跟著印，是因為難度的名字只寫了氣氛，沒寫差在哪。
   * 起始資金是這一局真正的那一筆（state.startMoney：難度給的加上開局的增減），不是難度表上的數。
   * 這一行留在 41 欄以內，screenW 的下限是 44。
   */
  const dif = DIFFS[state.diff];
  if (dif) out('  ' + C.gray + '難度 ' + C.reset + dif.name +
      C.gray + '　起始 ' + C.reset + usd(state.startMoney) +
      C.gray + ' · 對手 ' + C.reset + '×' + dif.agg.toFixed(2) + C.reset);
  out();
  /* 評語是一整句，最長的那一句 60 欄 —— 一定要折行 */
  const vd = wrap(verdict(state, key), screenW - 8);
  out('  ' + C.gray + '評語：' + C.reset + vd[0]);
  for (const line of vd.slice(1)) out('        ' + line);

  /* ── 他們會記得的你 ──
   * 一場 60 個決定，在這之前全部印完就消失了。現在它們在這裡。 */
  const lean = leaning(state, 3);
  const mem = recall(state, 4);
  if (lean.length && mem.length) {
    const acts = Object.values(state.acts || {}).reduce((total, times) => total + times, 0);
    out();
    out(rule());
    out();
    out('  ' + C.bold + C.Wht + '他們會記得的你' + C.reset);
    out();
    for (const row of bodyRows(['這 ' + Math.max(1, Math.round(state.turn / 4)) + ' 年你做了 ' +
        ((state.ledger || []).length + acts) + ' 個決定。其中最常出現的是：' +
        lean.map((trait) => trait.n + ' ' + trait.v + ' 次').join('、')])) out(row);
    out();
    out('   ' + C.gray + '而他們會記得的是這幾次 ——' + C.reset);
    const tw = Math.max(16, Math.floor((screenW - 26) * 0.52));
    for (const entry of mem) {
      out('   ' + C.gray + padL(entry.y + ' Q' + entry.q, 9) + C.reset + '  ' +
          pad(fit(entry.t, tw - 1), tw) + C.Grn + fit(entry.l, Math.max(12, screenW - 28 - tw)) + C.reset);
    }
  }

  /* ── 你沒有走到的那些 ──
   * 一局只讀得到兩成，這一段寫的是還有八成。 */
  const missed = missedLines(state);
  if (missed.length) {
    out();
    out(rule());
    out();
    missed.forEach((line) => out(line));
  }
  out();
  flush();
  const _lines = capEnd(_prev);
  await paged([''], _lines);
}

function verdict(state, key) {
  if (key === 'UNITED') return state.haltCount && state.haltReal
    ? '那個按鈕被按下過，而且它有用。這就是你談那份公約的全部理由。'
    : '你做到了幾乎不可能的事：讓不信任彼此的人，一起活了下來。';
  if (key === 'RIVAL_DOOM' && state.pactBroken)
    return '公約簽成了，然後死在執行上。文字從來不是問題，執行才是。';
  if (key === 'AUTHORITARIAN') return state.dawn.pendingDoom
    ? '這一次它被看見了；鑰匙在你們這一邊，那一晚沒有轉。'
    : '未來由別人定義了 —— 而那個別人，不在你們這一行裡。';
  if (key === 'DOOM_SELF') return '你贏了比賽，然後所有人都輸了。';
  if (key === 'RIVAL_DOOM') return state.appeals >= 3
    ? '你喊了，但喊得太晚，或者沒有人相信你。'
    : '你一次都沒有試著讓世界停下來。';
  if (key === 'ALIGNED') return '你證明了「謹慎」不等於「落後」。';
  if (key === 'NARROW') return '守住了。但這一局的餘裕比你想像的小。';
  if (key === 'UNEASY') return '沒有出事，不代表沒有風險 —— 只代表還沒有。';
  if (key === 'FREEZE') return '你用自己的公司換了全人類的一次煞車。';
  if (key === 'RIVAL_SAFE') return '安全的輸家，好過危險的贏家。但那仍然是輸。';
  if (key === 'FIRED') return '在這個產業裡，做對的事有時候會先要了你的位子。';
  if (key === 'BANKRUPT') return '再好的安全文化，也需要活著才能執行。';
  return '這場競賽比任何人預期的都還要長。';
}
/* ═══════════ 結局判定 ═══════════ */
/**
 * 判斷這一局結束了沒有：結束回傳 [結局代號]，結局跟某一家對手有關就是 [結局代號, { rival: 名字 }]，還沒結束回傳 null。
 * 破產與全球暫停要連續成立幾季才算，每呼叫一次算一季，所以一季只能呼叫一次。
 */
export function checkEnd(state) {
  if (state.united && Math.max(worldCap(state), state.dawn.cap) >= AGI) return ['UNITED'];
  if (state.cap >= AGI) {
    const rd = readiness(state);
    if (rd >= 0.82 && state.debt < 30) return ['ALIGNED'];
    if (rd >= 0.68 && state.debt < 50) return ['NARROW'];
    if (rd >= 0.52 && state.debt < 70) return ['UNEASY'];
    state.doomPath = '抵達時就緒度不足';
    return ['DOOM_SELF'];
  }
  // 第 41 條送了曙光計畫的通報、你沒有授權而它是真的（storylines/accord.mjs 的 holdKey），那一季走到這一個
  if (state.dawn.cap >= AGI || state.dawn.pendingDoom) return ['AUTHORITARIAN'];
  for (const rival of state.rivals) {
    if (!rival.alive) continue;
    if (rival.pendingDoom) return ['RIVAL_DOOM', { rival: rival.name }];
    if (rival.cap >= AGI) {
      // 風險讀這一刻現算的（economy.mjs 的 rivalRiskOf），不讀 tickRivals 記下的 rival.risk：
      // 那一季稍後它的能力、對齊或安全債被改過，結局照改過之後的判
      const safe = rival.align >= 68 && (rival.cap - rival.align) < 28 && rivalRiskOf(rival) < 55;
      return [safe ? 'RIVAL_SAFE' : 'RIVAL_DOOM', { rival: rival.name }];
    }
  }
  if (state.board <= 0) return ['FIRED'];
  // 破產線跟著幣值走：在一次訓練 $9B 的年代，欠 $20M 不算什麼
  if (state.money < -trainCost(state)) { state.brokeQ = (state.brokeQ || 0) + 1; } else { state.brokeQ = 0; }
  // 台北第二期之後這一局不會因為錢結束：brokeQ 照數，只是不回 BANKRUPT（storylines/taipei.mjs）
  if (state.brokeQ >= 2 && taipeiPhaseOf(state) !== 2) return ['BANKRUPT'];
  const ld = leader(state);
  if (state.reg >= 92) { state.freezeCount++; } else { state.freezeCount = 0; }
  if (state.freezeCount >= 6 && ld.cap < 88) return ['FREEZE'];
  // 公約還在運作，就不是「沒有結果」—— 這種計畫本來就不必在你任內完成
  if (state.year >= 2045) return [state.united ? 'UNITED' : 'TIMEOUT'];
  return null;
}

/** 時間往前一季：季數加 1；過了第四季，就是下一年的第一季。 */
export function advance(state) {
  state.turn++;
  state.q++;
  if (state.q > 4) { state.q = 1; state.year++; }
}
