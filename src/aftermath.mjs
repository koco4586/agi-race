import { paged } from './core/term.mjs';
import { C, round1, screenW, syncW, titleRule, usd, wrap } from './core/util.mjs';
import { statRows } from './endings.mjs';
import { FIELDS } from './events.mjs';
import { RIVAL_AFTERMATH } from './events/rival-events.mjs';
import { GONE_WORD, VISIT_MAX, playsWith } from './rivals.mjs';

/* ═══════════ 結算頁 ═══════════
 * 結局頁之後的那一頁：你跟四家對手最後停在哪裡。intro.mjs 的 main() 在 showEnding 之後、postEnding 之前
 * 呼叫 aftermathScreen。由上而下三塊：
 *   走到第三級的每一家（照走到第三級的先後）   各一段，各接「你們之間」那本帳
 *   停在第二級的每一家（照 state.rivals）   一段短段，接升到第二級的那一季
 * 段落照結局分層（ENDING_TIER），讀 events/rival-events.mjs 組好的 RIVAL_AFTERMATH；字在 events/ 底下四家各自的檔。
 * 帳讀驅動器記下的 relAt / relGave / relGot / relTrades，獨特層那一段讀 storylines/accord.mjs 記下的 haltWho。
 * 只讀 state、不寫、不抽亂數。四家的段落可以有函式格（照局面分支的那一句），prose() 照這一局解，同一條規矩。
 */

/* 每一個結局的層，鍵是 ENDINGS 的 key：united 獨特、common 一般、unreached 沒抵達、none 這一頁不出現。 */
export const ENDING_TIER = Object.assign(Object.create(null), {
  UNITED: 'united',
  ALIGNED: 'common', NARROW: 'common', UNEASY: 'common', FREEZE: 'common',
  BANKRUPT: 'unreached', FIRED: 'unreached', TIMEOUT: 'unreached', RIVAL_SAFE: 'unreached',
  RIVAL_DOOM: 'none', DOOM_SELF: 'none', AUTHORITARIAN: 'none',
});

/*
 * 一組段落照版面寬度折行、縮排三格，跟結局頁的敘事段同一種寫法；空字串是一行空行。
 * 一段是函式的（events/rival-*.mjs 照局面分支的那一句）先照這一局解：回傳一段或幾段，只讀 state、不寫、不抽亂數。
 */
const prose = (paras, state) => paras.flatMap((para) => (typeof para === 'function' ? [].concat(para(state)) : [para]))
  .flatMap((para) => (para ? wrap(para, screenW - 6).map((row) => '   ' + row) : ['']));

/* 升到那一級的那一季：「第 N 季 · YYYY Qn」。turn 從 0 起算，N 從 1 起算。 */
const whenText = (at) => '第 ' + (at.turn + 1) + ' 季 · ' + at.y + ' Q' + at.q;

/* 一家的標頭：那一家的名字畫成一條標題線；家與家之間就是下一家的這一條線（這兩點是設計定的） */
const familyHead = (rival) => [titleRule(rival.name), ''];

/* 帳上的一個數字：錢照 usd() 印、零與正數前面加 +，錢帶正號這一點是設計定的；其餘是正負號接上絕對值，取到小數一位、整數不補零。 */
const amount = (field, value) => (field === 'money' ? (value >= 0 ? '+' : '') + usd(value)
  : (value >= 0 ? '+' : '-') + Math.abs(round1(value)));

/* 帳的一行：灰色的標籤、全形空白、值。 */
const bookRow = (label, value) => '  ' + C.gray + label + C.reset + '　' + value;

/* 一本帳（relGave 或 relGot 的一家）的非零項，照 FIELDS 的順序排成 [欄位名, 值]。 */
const nonZero = (book) => Object.keys(FIELDS)
  .filter((field) => round1(book[field] || 0) !== 0)
  .map((field) => [FIELDS[field].label, amount(field, book[field])]);

/* 「你付出去」「它給你的」那一段：非零項交給 statRows 排，放不下就斷行；一項都沒有就不印。 */
function flowRows(label, book) {
  const pairs = nonZero(book);
  return pairs.length ? statRows(pairs, '   ', '  ' + C.gray + label + C.reset + '　') : [];
}

/* 走到第三級的一家那一段。獨特層再分兩支：共同緊急暫停按過它（state.haltWho 裡有它）是 halt，沒有是 united。 */
function holderProse(state, holder, tier) {
  const cells = RIVAL_AFTERMATH[holder].l3;
  if (tier !== 'united') return prose(cells[tier], state);
  return prose(state.haltWho.includes(holder) ? cells.halt : cells.united, state);
}

/* 帳裡演過幾格那一項的標籤：數的是演過幾格，拒絕的也算，名字不暗示成交 */
export const PLAYS_LABEL = '往來';
/* 拜訪到了上限（VISIT_MAX）時接在次數後面的字（設計定的） */
export const VISIT_TOP = '　拜訪到頂';

/*
 * 你們之間：解散、升到第三級那一季、演過幾格、雙方各給了什麼。只印有東西的項。
 * 演過幾格讀 rivals.mjs 的 playsWith（升級格與拜訪格都算、拒絕的也算，帳記的也是這幾格），標籤是 PLAYS_LABEL；
 * 拜訪到了上限（state.relTrades 等於 VISIT_MAX）才接 VISIT_TOP。
 */
function ledgerRows(state, holder) {
  const rival = state.rivals.find((one) => one.key === holder);
  const trades = playsWith(state, holder);
  const rows = ['  ' + C.gray + '你們之間' + C.reset];   // 標題線留給每一家的標頭，帳的標題是一行灰字
  if (!rival.alive) rows.push('  ' + C.gray + GONE_WORD + C.reset);
  rows.push(bookRow('第三級', whenText(state.relAt[holder][3])));
  const atCap = state.relTrades[holder] === VISIT_MAX ? VISIT_TOP : '';
  if (trades) rows.push(bookRow(PLAYS_LABEL, trades + ' 次' + atCap));
  rows.push(...flowRows('你付出去', state.relGave[holder]), ...flowRows('它給你的', state.relGot[holder]));
  return rows;
}

/* 停在第二級的一家：那一層的短段，接升到第二級的那一季；解散了再接「 · 」與 GONE_WORD。 */
function secondRows(state, rival, tier) {
  const tail = rival.alive ? '' : ' · ' + GONE_WORD;
  const row = '   ' + C.gray + '第二級' + C.reset + '　' + whenText(state.relAt[rival.key][2]) + tail;
  return [...prose(RIVAL_AFTERMATH[rival.key].l2[tier], state), row];
}

/*
 * 結算頁整頁的行。這一頁不出現的時候回傳空陣列：結局在 none 那一層，或四家 state.rel 全部不到第二級。
 * 沒有任何一家走到第三級的局只有頁首與第二級的短段，沒有帳。
 */
export function aftermathLines(state, key) {
  syncW();
  const tier = ENDING_TIER[key] || 'none';
  const thirds = state.rivals.filter((rival) => state.rel[rival.key] === 3)
    .sort((one, two) => state.relAt[one.key][3].turn - state.relAt[two.key][3].turn);
  const seconds = state.rivals.filter((rival) => state.rel[rival.key] === 2);
  if (tier === 'none' || (!thirds.length && !seconds.length)) return [];
  const rows = [titleRule('併肩過的對手'), ''];
  let i = 0;
  for (const rival of thirds) {
    rows.push(...familyHead(rival, i++, '第三級'), ...holderProse(state, rival.key, tier), '',
      ...ledgerRows(state, rival.key), '');
  }
  for (const rival of seconds) rows.push(...familyHead(rival, i++, '第二級'), ...secondRows(state, rival, tier), '');
  return rows;
}

/*
 * 結算頁：aftermathLines 是空的就什麼都不畫，否則跟結局頁同一種分頁畫出來。
 * 回傳那幾行（不出頁是空陣列）：intro.mjs 的 main() 拿它給結束選單按 ← 重看。
 */
export async function aftermathScreen(state, key) {
  const lines = aftermathLines(state, key);
  if (lines.length) await paged([''], lines);
  return lines;
}
