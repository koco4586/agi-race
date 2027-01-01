import { aliveRivals, levelOf, LEVELS } from './core/levels.mjs';
import { accordPhase, AGI, moodWord, stageName, stageOpened } from './core/tables.mjs';
import { bar, barWidth, C, displayWidth, fit, isShortTerminal, pad, padL, round0, round1, rule } from './core/util.mjs';
import { screenW, shortBarWidth, strip, syncW, titleRule, usd, usdDown } from './core/util.mjs';
import { alignPrinted, alignShown, capPrinted, gameDate, gapPrinted, leader, loopClosed } from './derive.mjs';
import { debtShown, debtTint, readiness, readinessShown } from './derive.mjs';
import { dawnRisk, dawnWatched, recapLines, researchers, riskOf, riskShown, riskWord, strainOf } from './derive.mjs';
import { trainPrice, valuation } from './derive.mjs';

/* ═══════════ 儀表板 ═══════════
 * 每一頁最上面那幾行，兩個尺寸：
 *   header(state, budget)  完整版，做的是**優先序裁切** —— 行數預算不夠時
 *                      按 add(priority, line) 的 priority 由大到小丟，priority 越小越優先保留。
 *   statusStrip(state)     窄版，事件頁用的。空間不夠時丟掉整個欄位，
 *                      不截斷數字 —— 截斷會變成「估值 $32…」。
 * 兩個都不擁有任何狀態，只讀 state 與 derive 的衍生數值。
 *
 * 每一行各自一支函式（`⋯Row`），因為兩邊都要用而且要能單獨讀：
 * 有幾欄不是一開始就畫的 —— 風險與落差等 L2（derive.mjs 的 riskShown）、
 * 就緒度等「對齊研究」上選單（readinessShown）、對齊等它的解說頁演完
 * （alignShown）。判斷藏在一串三元運算子裡的話，下一個改版面的人不會
 * 知道它存在。
 */

/* 公司 · 日期 · 地位 —— 極窄終端下先讓位給數值本身，所以它是可裁的 */
function titleRow(state) {
  return titleRule(C.Cyn + state.company + C.reset + C.gray + ' · ' + C.reset + C.Wht + gameDate(state) + C.reset +
                   C.gray + ' · ' + C.Blu + stageName(state.origin, state.stage, stageOpened(state)) + C.reset);
}

/* 資金／算力／人才／董事會：付不出一次訓練就變紅。資金走 usdDown()：在顯示的那一位捨去，跟灰項的需要額不會印成同一個數 */
function moneyRow(state) {
  return '  ' + C.gray + '資金 ' + C.reset +
         (state.money < trainPrice(state) ? C.Red : C.Grn) + padL(usdDown(state.money), 7) + C.reset +
         C.gray + '   算力 ' + C.reset + padL(round0(state.compute), 3) +
         C.gray + '   人才 ' + C.reset + padL(round0(state.talent), 3) +
         C.gray + '   董事會 ' + C.reset +
         (state.board < 30 ? C.Red : state.board < 55 ? C.Yel : C.Grn) + padL(round0(state.board), 3) + C.reset +
         (state.patron ? C.gold + '   ◈ 磐石' + C.reset : '');
}

/**
 * 儀表板第二行營收那一欄：名字與印的數一起挑（照它真正算的東西叫）。economy.mjs 的 revQ 是
 * 最近四季全部營收（授權收入加推出產品的一次性進帳）的平均；名字寫平均的印 revQ 本身（REV_TIMES 1，一季的量），
 * 寫近四季的印 revQ 乘四（REV_TIMES 4，近四季合計）。只動畫面。估值不讀 revQ：它的營收那一塊是另一個近四季平均
 * licQ（只有授權收入）乘四（derive.mjs 的 valuation），推出產品那一筆讓這一欄變大，估值不算它。
 * 46 欄終端這一行本來就從尾巴截（header 的 fit），名字變長，截掉的是後面那一欄。
 */
export const REV_LABEL = '近四季平均營收';
const REV_TIMES = 1;

/* 估值／營收（REV_LABEL）／一次訓練那一行 */
function assetRow(state) {
  return '  ' + C.gray + '估值 ' + C.reset + C.Blu + padL(usd(valuation(state)), 7) + C.reset +
         C.gray + '   ' + REV_LABEL + ' ' + C.reset + padL(usd(Math.max(0, state.revQ || 0) * REV_TIMES), 7) +
         C.gray + '   一次訓練 ' + C.reset + padL(usd(trainPrice(state)), 7) + C.reset;
}

/* 能力長條與等級名；數字讀 capPrinted（往下取到小數一位，跟等級同一個方向） */
function capRow(state) {
  return '  ' + C.Wht + '能力' + C.reset + ' ' + bar(state.cap, AGI, barWidth(), C.Mag) +
         padL(round1(capPrinted(state)), 6) + '  ' +
         C.Mag + LEVELS[levelOf(state.cap)].n + C.reset;
}

/*
 * 落差的顏色：12 以下綠、25 以下黃、再上去紅。你自己那一格（alignRow）與每一家對手（rivalGauge、compactRivals）
 * 用同一組門檻與顏色，同一個落差在畫面上是同一個顏色。
 */
const gapTint = (gap) => (gap > 25 ? C.Red : gap > 12 ? C.Yel : C.Grn);

/*
 * 對齊長條（解說頁演完才揭露）＋ 落差（L2）＋ 就緒度（對齊研究解鎖）。
 * 三格一個都還沒到的季度整行不畫 —— 兩個空格的一行在小終端上白白佔掉一列，
 * 而被擠出畫面的是最上面那幾行。
 */
function alignRow(state) {
  const shown = gapPrinted(state);
  const gap = riskShown(state)
    ? C.gray + '  落差 ' + gapTint(shown) + round1(shown)
    : '';
  const ready = readinessShown(state)
    ? C.gray + '  就緒 ' + (readiness(state) >= 0.82 ? C.Grn : readiness(state) >= 0.68 ? C.Yel : C.Red) +
      round0(readiness(state) * 100) + '%'
    : '';
  const align = alignShown(state)
    ? C.Wht + '對齊' + C.reset + ' ' + bar(state.align, AGI, barWidth(), C.Cyn) + padL(round1(alignPrinted(state)), 6)
    : '';
  if (!align && !gap && !ready) return '';
  return '  ' + align + gap + ready + C.reset;
}

/*
 * 風險與民意併成一行：兩個都是核心狀態，不該有任何一個被裁掉。
 * L2 之前只剩民意 —— 風險還沒揭露，空出來的寬度全部給民意的長條。
 * 風險揭露頁演過之後（debtShown），風險等級那個字後面接「安全債」三個字：照 debtTint 上色，不印數；只給字與顏色、不給數，這一點是設計定的。
 * 兩條長條各 barWidth 的六成二（至少 7 欄）；多了那三個字放不下的終端（46 欄），長條照剩下的寬度縮，字不截。
 */
function riskRow(state) {
  const [mc, mw] = moodWord(state.mood);
  const mood = (width) => C.Wht + '民意' + C.reset + ' ' + bar(state.mood, 100, width, mc) + ' ' + mc + mw + C.reset;
  if (!riskShown(state)) return '  ' + mood(barWidth());
  const [rc, rw] = riskWord(state.risk);
  const debt = debtShown(state) ? debtTint(state) + '安全債' + C.reset + '  ' : '';
  const row = (width) => '  ' + C.Wht + '風險' + C.reset + ' ' + bar(state.risk, 100, width, rc) + ' ' + rc +
    pad(state.takeoff ? '無法預測' : rw, 10) + C.reset + debt + mood(width);
  const room = Math.floor((screenW - displayWidth(strip(row(0)))) / 2);
  return row(Math.min(Math.max(7, Math.floor(barWidth() * 0.62)), room));
}

/*
 * 公眾信任／全球監管，後面兩欄只在有東西可印的時候才出現。
 *
 * 這一行只放玩家推得動的數字：事件寫「公眾信任 +7」，這裡就動 7。
 * 衍生值（公信力）留在公開呼籲那一頁解釋，不在這裡當計數器 ——
 * 併排印的時候，兩個名字在中文裡近乎同義，分不出哪一個才是事件在動的那個。
 */
function trustRow(state) {
  return '  ' + C.gray + '公眾信任 ' + C.reset + padL(round0(state.trust), 3) +
         C.gray + '    全球監管 ' + C.reset + (state.reg > 60 ? C.Yel : C.reset) +
         padL(round0(state.reg), 3) + C.reset +
         (state.safetyTech ? C.gray + '    安全技術 ' + C.Cyn + '◈'.repeat(state.safetyTech) +
            C.gray + '·'.repeat(6 - state.safetyTech) + C.reset : '') +
         (state.coverups > 0 ? C.gray + '    未爆彈 ' + C.Red + state.coverups + C.reset : '');
}

/**
 * 團隊道德壓力（derive.mjs 的 strainOf）落在第幾檔：0 是 1.6 以下（穩定）、1 是 3 以下（有人在私下討論）、2 是以上
 * （隨時會有人遞辭呈）。儀表板團隊那一行與名冊頁（roster.mjs 的 rosterScreen）讀同一支，同一個壓力兩處印同一檔；
 * 離職的骰子第 1 檔起才擲（roster.mjs 的 checkDefection）—— 玩家在選單上看得到警告，才會有人走
 */
export const strainTier = (strain) => (strain < 1.6 ? 0 : strain < 3 ? 1 : 2);

/* 團隊那一行的警告，照 strainTier 的檔：第 0 檔不印，第 2 檔借名冊頁最高那一檔的字 */
const TEAM_WARN = ['', '⚠ 有人在私下討論離職', '⚠ 隨時會有人遞辭呈'];

/* 團隊：次要資訊，空間不夠時先讓位給核心狀態。只列研究員、只算研究員（顧問不算）；沒有研究員就整行不畫 */
function teamRow(state) {
  const staff = researchers(state);
  if (!staff.length) return '';
  const tier = strainTier(strainOf(state));
  const warn = tier ? C.gray + '  ' + TEAM_WARN[tier] + C.reset : '';
  const shown = staff.slice(0, 3).map((member) => C.Cyn + member.name + C.reset).join(C.gray + '・' + C.reset);
  const more = staff.length > 3 ? C.gray + ' 等 ' + staff.length + ' 位' + C.reset : '';
  return '  ' + C.gray + '團隊 ' + C.reset + fit(shown + more, screenW - 8 - displayWidth(strip(warn))) + warn;
}

/*
 * 全球共管：簽完之後重要的不再是進度，是它還撐不撐得住。簽之前那一行：曙光計畫揭露之前不畫（加分照累積，
 * 揭露前不畫不演）、拒簽之後不畫；推過的進度回到 0 照畫一行（0 那一階的名字），不整行消失。
 * 這一行是核心狀態：header 的預算不丟它（add 的 priority 是 0）。
 */
function pactRow(state) {
  if (state.united) {
    const pc = state.pact < 30 ? C.Red : state.pact < 55 ? C.Yel : C.Grn;
    return '  ' + pc + '履約' + C.reset + ' ' + bar(state.pact, 100, barWidth(), pc) + padL(round0(state.pact), 6) +
           C.gray + '  全球共管公約' + C.Grn + '（已簽署）' + C.reset;
  }
  if (!state.dawn.revealed || state.accordRefused) return '';
  if (state.accord > 0 || state.accordPeak > 0) {
    return '  ' + C.Grn + '協議' + C.reset + ' ' + bar(state.accord, 100, barWidth(), C.Grn) +
           padL(round0(state.accord), 6) +
           C.gray + '  全球共管公約 · ' + accordPhase(state.accord).n + C.reset;
  }
  return '';
}

/*
 * 一行擠完的對手進度，寬終端放不下完整清單時用它；名字的顏色是那一家的落差（gapTint），
 * 落差上畫面（riskShown）之前不上色：跟你自己那一格同一道閘
 */
function compactRivals(state) {
  const ld = leader(state);
  const parts = aliveRivals(state).map((rival) => {
    const name = (riskShown(state) ? gapTint(rival.cap - rival.align) : C.reset) + rival.name.split(' ')[0];
    return (ld.name === rival.name ? C.Yel + '★' : '') + name + ' ' + round1(rival.cap) + C.reset;
  });
  if (state.dawn.revealed) parts.push(C.Red + '⬢曙光 ' + round1(state.dawn.cap) + C.reset);
  return '  ' + C.gray + '對手 ' + C.reset + fit(parts.join(C.gray + ' · ' + C.reset), screenW - 8);
}

/**
 * 一家對手的能力長條、能力值、對齊值與落差（能力減對齊，跟你自己那一格一樣夾 0、照 gapTint 上色、數字補到 4 欄），
 * 最寬 shortBarWidth() + 27 欄（落差到三位數再多一欄）。儀表板的對手清單與 rivals.mjs 的對手頁共用。
 * 對齊與落差跟你自己那一格同一套閘：對齊等它的解說頁（alignShown）、落差等 L2（riskShown），
 * 之前那一段整段不印。
 */
export function rivalGauge(rival, state) {
  const gap = Math.max(0, rival.cap - rival.align);
  return bar(rival.cap, AGI, shortBarWidth(), C.mag) + padL(round1(rival.cap), 6) +
         (alignShown(state) ? C.gray + '  對齊 ' + padL(round0(rival.align), 3) : '') +
         (riskShown(state) ? C.gray + '  落差 ' + gapTint(gap) + padL(round1(gap), 4) : '') + C.reset;
}

/**
 * 聯合監測那一格：簽約中、那一家還活著，印「監測 」接它風險等級的字，字帶等級的顏色（derive.mjs 的 riskWord，
 * 跟玩家自己的風險那一格同一套），不印數字；沒簽約或解散回空字串。儀表板的對手清單與 rivals.mjs 的對手頁共用。
 */
export function monitorCell(state, rival) {
  if (!state.united || !rival.alive) return '';
  const [tint, word] = riskWord(rival.risk || 0);
  return C.gray + '監測 ' + C.reset + tint + word + C.reset;
}

/**
 * 曙光計畫的能力長條、能力值，後面接 cell（聯合監測那一格，dawnCell）；cell 是空字串接「不受國際監管拘束」。
 * 最寬 shortBarWidth() + 24 欄。儀表板與 rivals.mjs 的對手頁共用。
 */
export function dawnGauge(dawn, cell = '') {
  return bar(dawn.cap, AGI, shortBarWidth(), C.red) + padL(round1(dawn.cap), 6) +
         C.gray + '  ' + (cell || C.Red + '不受國際監管拘束') + C.reset;
}

/**
 * 曙光計畫的聯合監測那一格：在監測裡（derive.mjs 的 dawnWatched）印「監測 」接 dawnRisk 等級的字，字帶等級的顏色
 * （跟 monitorCell 同一套），不印數字；不在監測裡回空字串。儀表板的對手清單與 rivals.mjs 的對手頁共用。
 */
export function dawnCell(state) {
  if (!dawnWatched(state)) return '';
  const [tint, word] = riskWord(dawnRisk(state.dawn));
  return C.gray + '監測 ' + C.reset + tint + word + C.reset;
}

/*
 * 完整的對手清單，一家一行；簽約中活著的那幾行在能力條後面接聯合監測那一格（monitorCell），
 * 曙光計畫那一行在監測裡時，「不受國際監管拘束」換成它的監測格（dawnCell）。
 * rivals 標記只掛在還活著的對手那幾行 —— header 靠它判斷「對手進度是不是整批被裁掉了」，
 * 所以「已解散」那幾行與曙光那一行都不掛：留著它們補不回被裁掉的那幾條進度。
 */
function rivalRows(state) {
  const ld = leader(state);
  const rows = [];
  for (const rival of state.rivals) {
    if (!rival.alive) {
      rows.push({ p: 5, l: '   ' + C.gray + pad('· ' + rival.name, 22) + '已解散' + C.reset }); continue;
    }
    const cell = monitorCell(state, rival);
    rows.push({ p: 5, rivals: true, l: '   ' + (ld.name === rival.name ? C.Yel + '★' : C.gray + '·') + C.reset + ' ' +
           pad(rival.name, 20) + rivalGauge(rival, state) + (cell ? '  ' + cell : '') });
  }
  if (state.dawn.revealed) {
    const gauge = dawnGauge(state.dawn, dawnCell(state));
    rows.push({ p: 5, l: '   ' + C.Red + '⬢' + C.reset + ' ' + pad(state.dawn.name, 20) + gauge });
  }
  return rows;
}

/**
 * 三行狀態條：事件頁、名冊、子選單用這個，把垂直空間留給內容。
 * 風險那一個字讀畫的這一刻現算的（derive.mjs 的 riskOf），跟同一條上的能力、對齊、就緒同一刻；state.risk 是這一季
 * 某幾步記下的（loop.mjs 叫 recomputeRisk），之後的事件與里程碑改了落差或安全債，它要到下一次記才跟上。
 */
export function statusStrip(state) {
  syncW();
  const [mc, mw] = moodWord(state.mood);
  const [rc, rw] = riskWord(riskOf(state));
  const lv = levelOf(state.cap);
  const bits = [
    ['能力', C.Mag + '能力 ' + round1(capPrinted(state)) + ' ' + LEVELS[lv].n.split(' ')[0] + C.reset],
    ['對齊', C.Cyn + '對齊 ' + round1(alignPrinted(state)) + C.reset],
    ['就緒', (readiness(state) >= 0.82 ? C.Grn : readiness(state) >= 0.68 ? C.Yel : C.Red) +
             '就緒 ' + round0(readiness(state) * 100) + '%' + C.reset],
    ['風險', rc + '風險 ' + (state.takeoff ? '無法預測' : rw) + C.reset],
    ['民意', mc + '民意 ' + mw + C.reset],
    ['資金', (state.money < trainPrice(state) ? C.Red : C.Grn) + usdDown(state.money) + C.reset],
    ['估值', C.Blu + '估值 ' + usd(valuation(state)) + C.reset],
  ].filter(([k]) => (k !== '風險' || riskShown(state)) && (k !== '就緒' || readinessShown(state))
                    && (k !== '對齊' || alignShown(state)));
  /*
   * 位數會跟著紀元長大：L9 的局面印出來是「$3.25T · 估值 $132T」，
   * 比低紀元多三欄 —— 剛好把這一行推過 screenW-2，
   * 而 fit() 是從尾巴切的，結果是估值被切成「$32…」。
   * 截斷一個數字比少一欄糟得多，因為玩家看到的是錯的量級。
   * 所以溢位的時候整欄拿掉，不截斷。
   *
   * 犧牲的順序照「少了這一欄，玩家會不會看不到判定要用的數字」排：
   * 估值在狀態條上只是顯示，少這一欄不影響任何判定；
   * 就緒度是結局判定的一半（endings.mjs 的 rd >= 0.82 / 0.68 / 0.52）。
   * 先丟就緒的話，COLS=80（termCols() 沒有 TTY 時的 fallback）底下
   * 大部分季度都看不到它 —— 結局判定的一半整場都不在畫面上。
   *
   * 兩個被丟的在完整儀表板上都另有一行（估值 p=2、民意跟風險併在 p=0
   * 那一行），所以不是真的消失；就緒度在這裡丟掉就真的只剩結局頁才看得到。
   * 用欄位名點名而不是用索引：風險在 L2 之前整欄不在，索引會整排位移。
   */
  const SPARE = ['估值', '民意'];
  const join = (cols, sep) => cols.map(([, text]) => text).join(sep);
  let row = bits;
  for (let k = 1; displayWidth(strip(join(row, ' · '))) > screenW - 2 && k <= SPARE.length; k++) {
    const gone = SPARE.slice(0, k);
    row = bits.filter(([key]) => gone.indexOf(key) < 0);
  }
  return ['',
    titleRow(state),
    '  ' + fit(join(row, C.gray + ' · ' + C.reset), screenW - 2),
    rule()];
}

/**
 * 完整儀表板。budget 是可用行數：超過時會依優先序由低到高丟掉次要資訊，
 * 確保最重要的（能力／對齊／即時回饋）永遠留在畫面上。
 */
export function header(state, budget) {
  syncW();
  const rows = [];
  const add = (priority, line) => rows.push({ p: priority, l: fit(line, screenW) });   // 儀表板每一行都保證不溢出

  add(6, '');
  add(1, titleRow(state));
  add(6, '');
  add(0, moneyRow(state));
  add(2, assetRow(state));
  add(0, capRow(state));
  const align = alignRow(state);
  if (align) add(0, align);
  add(0, riskRow(state));
  add(0, trustRow(state));
  const team = teamRow(state);
  if (team) add(4, team);
  const pact = pactRow(state);
  if (pact) add(0, pact);   // 協議那一行是核心狀態：預算再小也不丟
  // 自己的模型在 L7 以上、起飛已經開始才印；能力掉回 L6、或只有對手過了那條線都不印
  if (loopClosed(state)) add(1, '  ' + C.Mag + C.bold +
                            '⚡ 迴圈閉合了 —— 成長率有一部分不再是你的，而且比例在上升' + C.reset);

  const roomy = !isShortTerminal() && (!budget || budget >= 25);
  if (roomy) {
    add(6, '');
    for (const row of rivalRows(state)) rows.push({ ...row, l: fit(row.l, screenW) });
  } else {
    rows.push({ p: 0, rivals: true, l: fit(compactRivals(state), screenW) });   // 對手進度是核心資訊
  }

  // recap：0=╌線(p3) 1=現在的它(p2) 2=這帶來(p1) 3=Dean說(p4) 4=上一季(p4)
  // Dean 說那一行沒有虹吸、或這一季的寬度放不下整句加出處就不在，少一行走後一支
  const rl = recapLines(state);
  const pri = rl.length === 5 ? [3, 2, 1, 4, 4] : [3, 2, 1, 4];
  rl.forEach((line, i) => rows.push({ p: pri[i], recap: true, l: fit(line, screenW) }));
  add(0, rule());

  if (budget && rows.length > budget) {
    for (let pr = 6; pr >= 1 && rows.length > budget; pr--) {
      for (let i = rows.length - 1; i >= 0 && rows.length > budget; i--) if (rows[i].p === pr) rows.splice(i, 1);
    }
    // 完整對手清單被裁掉時，補回一行壓縮版 —— 對手進度不能完全消失
    if (roomy && !rows.some((row) => row.rivals)) {
      const idx = rows.findIndex((row) => row.recap);
      const line = { p: 1, l: fit(compactRivals(state), screenW), rivals: true };
      if (idx >= 0) rows.splice(idx, 0, line); else rows.push(line);
    }
  }
  return rows.map((row) => row.l);
}
