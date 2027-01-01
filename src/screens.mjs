import { FICTION_LINE } from './core/tables.mjs';
import { capBegin, capEnd, crimsonBox, flush, goldBox, menuBodyH, out, paged } from './core/term.mjs';
import { rainbowBox, select } from './core/term.mjs';
import { bodyRows, C, refRows, round0, screenW, syncW, termRows, wrap, wrapRows } from './core/util.mjs';
import { statusStrip } from './dashboard.mjs';
import { gameDate, readiness } from './derive.mjs';

/**
 * 業界動態的一則 → 渲染好的行。
 *
 * 前綴「   · 」佔 5 欄，右邊留白跟其他敘事對齊（最右一欄是 screenW - 3），
 * 所以呼叫端給的可用寬度是 screenW - 8。續行縮到點號後面，讀起來才是同一則。
 *
 * state.news 的每一則都把色碼包在字串裡（見 accord / economy / takeoff），
 * 那是 wrap() 唯一會碰到自帶色碼的呼叫端 —— 它自己會處理，見 util.mjs。
 *
 * 結算頁與 --audit 共用這一份。同一段版面邏輯兩邊各寫一次，這個專案出過
 * 錯（refs.mjs 與 audit.mjs 那一對），結果是量到的不是玩家看到的。
 */
export function newsRows(newsItem, width) {
  const ls = wrap(newsItem, width);
  return [('   ' + C.gray + '· ' + C.reset + ls[0])].concat(ls.slice(1).map((line) => '     ' + line));
}

/**
 * 結算那幾行一定要走這裡折。`out('   ' + line)` 直接印是不折行的，out() 也不會
 * 幫你折 —— 實測最寬的一條 141 欄，80 欄終端上有 35 條會被終端硬折；
 * 每多一行，paint() 就從**最上面**砍一行，先消失的是儀表板。
 * 續行往右縮兩格，讓人一眼看得出那是同一筆的延續。
 */
export function logRows(line, width) {
  const ls = wrap(line, width);
  return [('   ' + ls[0])].concat(ls.slice(1).map((rest) => '     ' + rest));
}

/**
 * 虛構聲明的那一行：三格縮排，預設白字。整頁的畫面畫到真實人物的虛構情節或台詞時印白字 ——
 * 事件頁（eventLines 與 events.mjs 的 choiceEvent）、名冊頁的顧問段（roster.mjs）、結局頁念到真人那一段（missed.mjs）；
 * 季報的業界動態有帶 real 的新聞時，第一則帶 real 的那一則前面印灰字（reportScreen）。
 */
export const fictionRow = (tint = C.Wht) => '   ' + tint + FICTION_LINE + C.reset;

/* ═══════════ 畫面：事件 / 結算 ═══════════ */
/**
 * 一則事件的敘事段落可以是一個陣列，也可以是 `(state, data) => 陣列` ——
 * 寫成函式的那些會依「玩家之前選過什麼」改寫自己（memory.mjs 的 echo）。
 *
 * **這是全專案唯一解開它的地方**，所有渲染點都走它。渲染點自己先呼叫函式的
 * 話，「這一頁的 body 可不可以寫成函式」就變成要看它從哪一個渲染點進來 ——
 * 一條沒有寫在任何地方的規則。踩到的後果是
 * `TypeError: e.body is not iterable`，而且是**只有那一則事件剛好被抽中才炸**的
 * 機率性崩潰：測試跑不到，`--audit` 也掃不到。
 *
 * 內容層的欄位名有兩個（金框那一系列叫 `body`，小事件那一系列叫 `b`），
 * 但解法只有這一個。
 */
export const bodyOf = (body, state, data) =>
  (typeof body === 'function' ? body(state, data) : body) || [];

/**
 * 一則事件的敘事行。抽出來是因為有第二個呼叫端：事故要把敘事掛在
 * 「你要怎麼處理？」那個選單的上面，而不是自己再畫一頁。
 * 版面只有這一份 —— 兩邊各寫一次就會漂開。
 *
 * infoPage 為真（eventScreen 畫的、沒有選項的頁）而且頁上沒有框，整頁弱化：
 * kicker 拿掉「◆ 」、不上色、不加粗；標題白字不加粗。內文跟決定頁同一種白字。
 * 效果行、真實人物那一行、考據行與空行照舊，行數不變。
 * 要你做決定的頁不傳它，一個字都不變 —— 讓它們自然突出。
 * 深紅框的頁 kicker 不加粗：粗體＋31 在常見的終端會變成亮紅。
 */
export function eventLines(e, state, data, infoPage) {
  syncW();
  const dim = infoPage && !(e.rainbow || e.gold || e.crimson);
  const lines = [];
  lines.push('');
  if (dim) lines.push('  ' + C.reset + e.kicker);
  else lines.push('  ' + e.color + (e.crimson ? '' : C.bold) + '◆ ' + e.kicker + C.reset);
  lines.push('');
  if (e.rainbow) rainbowBox(['✦  ' + e.title + '  ✦'], '  ').forEach((line) => lines.push(line));
  else if (e.gold) goldBox(['★  ' + e.title], '  ').forEach((line) => lines.push(line));
  else if (e.crimson) lines.push(...crimsonBox(['⬢  ' + e.title], '  '));
  else lines.push('  ' + (dim ? '' : C.bold) + C.Wht + e.title + C.reset);
  lines.push('');
  const body = bodyOf(e.body, state, data);
  for (const para of body) lines.push(...wrapRows(para, screenW - 6, '   ' + C.reset));
  if (e.fx && e.fx.length) {
    /* 內文空的頁（結果頁沒有 after 的那種）：標題底下那一行空行已經隔開效果行，不再多推一行 */
    if (body.length) lines.push('');
    lines.push(...bodyRows(e.fx, e.color));
  }
  /* 真實人物的頁（real: true）：考據行上面一行白字，跟灰色的出處分開 */
  if (e.real) {
    lines.push('');
    lines.push(fictionRow());
  }
  if (e.ref) {
    if (!e.real) lines.push('');
    lines.push(...refRows(e.ref));
  }
  return lines;
}

/**
 * 畫一頁沒有選項的事件，上面接狀態條，等玩家翻完。e 是那一頁的資料：kicker、title、body、fx、ref、color 等；
 * body 是函式的話，data 會當第二個參數傳進去。
 */
export async function eventScreen(state, e, data) {
  await paged(statusStrip(state), eventLines(e, state, data, true));
}

/**
 * 人物抉擇頁的兩個選項，說明文字（tag）折成多行、整句印出來：menuLines 每一行說明 fit 在 screenW - 8，
 * 所以照這個寬度 wrap 就一個字都不截。兩項都只有一行就原樣回傳（tag 照舊是字串）。
 * menuLines 把多行說明的最後一行當「翻轉」那一行加粗，這一頁的說明沒有翻轉：折成陣列的時候兩項最後各補
 * 一個空字串，粗體落在空行上，句子一個字都不加粗。只讀；askPage、--audit 與 --preview 畫人物抉擇頁的選單都走它。
 */
export function askItems(items) {
  const rows = items.map((item) => wrap(item.tag, screenW - 8));
  if (rows.every((tagRows) => tagRows.length <= 1)) return items;
  return items.map((item, i) => ({ ...item, tag: [...rows[i], ''] }));
}

/**
 * 人物到來的抉擇頁（legends.mjs 的 personAsk 叫它）：e 是傳給 eventLines 的物件、不帶 fx，items 先過 askItems。
 * 照 storylines/accord.mjs 的 jointHaltEvent 畫：狀態列接內文，整頁放不下就先翻內文，選單上方只留 kicker 與框；
 * 放不放得下把說明文字的行數算進去（menuBodyH）。選單沒有 policy、沒有 good，選項頁按 ← 回內文。
 * 回選到的索引；不抽亂數，無人值守由 select 照預設挑（那一兩次是唯一的亂數）。
 */
export async function askPage(state, e, items) {
  const opts = askItems(items);
  const top = statusStrip(state);
  const story = eventLines(e, state, null);
  const tagRows = Math.max(...opts.map((item) => (Array.isArray(item.tag) ? item.tag.length : 1)));
  let head = top.concat(story);
  if (head.length + menuBodyH(opts.length, false, tagRows) > termRows() - 1) {
    await paged(top, story);
    head = top.concat(story.slice(0, 6));
  }
  return select({ header: () => head, title: '你要怎麼做？', allowQuit: false, confirm: 'number', items: opts,
    back: () => paged(top, story, Infinity) });
}

/* 起飛前那一句裡，就緒度那個百分比前面的字（economy.mjs 的 markLevelAndWarn 推的那一句） */
const READY_AT = '就緒度 ';
/*
 * 起飛前那一句（economy.mjs 的 markLevelAndWarn 推，state.takeoffWarnAt 記它是這一季 state.news 的第幾則）寫
 * 「現在的就緒度」，推在季中、印在那一季第一個結算頁。reportScreen 印之前叫這一支：把「就緒度 」後面那個百分比
 * 換成印出來這一刻的，跟同一頁狀態條的「就緒」同一個數，其餘一個字不動；換完清掉記號。就地換那一格、不換整個陣列：
 * 換陣列等於清掉一次，在 state.news 換新陣列時收句子的測試，會把這一季收兩次。
 */
function repriceTakeoffWarn(state) {
  const at = state.takeoffWarnAt ?? -1;
  state.takeoffWarnAt = null;
  const line = state.news[at];
  if (typeof line !== 'string') return;
  const from = line.lastIndexOf(READY_AT);
  const to = line.indexOf('%', from);
  if (from < 0 || to < 0) return;
  state.news[at] = line.slice(0, from + READY_AT.length) + round0(readiness(state) * 100) + line.slice(to);
}

/**
 * 畫結算頁：先印 state.log，再印業界動態 state.news，然後把兩個都清空；兩個本來就是空的，就不畫這一頁。
 * title 不給就印「2026 年 Q1 季度結算」這一種標題。
 */
export async function reportScreen(state, title) {
  if (!state.log.length && !state.news.length) return;
  repriceTakeoffWarn(state);
  syncW();                       // 折行要用當下的寬度，statusStrip 要到最後才會同步
  const _prev = capBegin();
  out();
  out('  ' + C.bold + C.Wht + (title || gameDate(state) + ' 季度結算') + C.reset);
  out();
  for (const entry of state.log) for (const row of logRows(entry, screenW - 5)) out(row);
  if (state.news.length) {
    out();
    out('  ' + C.gray + '業界動態' + C.reset);
    /* 這一季有寫到真實人物的新聞（推進時帶 real，見 economy.mjs 的 realNews）：
       第一則帶 real 的那一則前面一行灰字聲明 */
    const firstReal = state.news.findIndex((item) => item.real);
    state.news.forEach((newsItem, i) => {
      if (i === firstReal) out(fictionRow(C.gray));
      for (const line of newsRows(newsItem, screenW - 8)) out(line);
    });
  }
  flush();
  const _lines = capEnd(_prev);
  state.log = []; state.news = [];
  await paged(statusStrip(state), _lines);
}
