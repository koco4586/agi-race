import { FICTION_LINE, TL_STYLE } from './core/tables.mjs';
import { crimsonBox, goldBox, menuBudget, rainbowBox, select } from './core/term.mjs';
import { C, displayWidth, fit, pad, screenW, strip, syncW, titleRule } from './core/util.mjs';
import { gameDate, lastPlayedDate } from './derive.mjs';
import { refsScreen } from './refs.mjs';

/* ═══════════ 成就時間線 ═══════════
 * tl(state, kind, text, note, real) 是全遊戲記事的唯一入口 —— 行動、事件、金框、
 * 傳奇與顧問的到來，都往這裡寫，結局那一頁再把它整份放出來。
 * real 為真的那一筆寫到真實人物的虛構情節：那一筆照一般的畫法、不接標記，
 * 它所在的那一頁頂上多一行灰字聲明（noticeRows），那一行算進分頁的行數。
 *
 * 另一半是它的畫面，而那一半有一條硬規則：時間線按**行數**分頁，
 * 不是按項數。金框與彩虹框一項就佔六行，按項數猜會在矮終端上被
 * paint() 從上面截掉（MAINTENANCE 的『版面規則』寫的就是這個檔案出過的錯）。
 * 一筆怎麼畫只寫在 tlEntryLines 一處：時間線頁、--audit 與 --preview 都叫它。
 */

/** 記一筆。real 選填：寫到真實人物的虛構情節時傳 true，那一筆多一個 real: true（它所在的那一頁頂上印聲明） */
export function tl(state, kind, text, note, real) {
  const entry = { y: state.year, q: state.q, kind, text, note: note || '' };
  if (real) entry.real = true;
  state.timeline.push(entry);
}

/**
 * 一項在畫面上佔幾行：金框、深紅框與彩虹框是「空行＋四行框＋空行」＝六行，
 * 普通項一行，有 note 兩行。
 */
export const tlRowH = (e) =>
  (['rainbow', 'legend', 'historic', 'crimson'].includes(e.kind) ? 6 : (e.note ? 2 : 1));

/* render() 自己的固定開銷：上面空行＋標題尺＋空行，下面空行＋頁碼 */
const TL_CHROME = 5;
/**
 * 分頁能用的行數。menuBudget(3) 是「三個選項的非 compact 選單留給 header 的高度」，
 * 選單本體與 -2 的餘裕都已經算在裡面，這裡再扣掉 render 自己的開銷。
 */
export const tlBudget = () => Math.max(6, menuBudget(3) - TL_CHROME);

/*
 * 一頁頂上的聲明：這一頁有帶 real 的那一筆，就是一行灰字 FICTION_LINE（三格縮排，跟列對齊）；
 * 沒有就是空的。分頁（tlPaginate）與畫面（tlPageLines）都讀這一支，量的跟畫的是同一行。
 */
const noticeRows = (rows) => (rows.some((entry) => entry.real) ? ['   ' + C.gray + FICTION_LINE + C.reset] : []);

/* 這一筆放進這一頁要多用幾行：它自己的高度，加上它是這一頁第一筆 real 時頁頂多出來的那一行聲明 */
const addedRows = (page, entry) => tlRowH(entry) + noticeRows([...page, entry]).length - noticeRows(page).length;

/**
 * 按畫面行數分頁，不是按項數。
 *
 * 按項數估（每一項平均 1.4 行）撐不住：一場會出現十幾個金框，
 * 一頁疊到四五十行是常態，
 * 而 term.mjs 的 paint() 只留得下終端高度 —— 而且**是從上面砍的**：
 *
 *     if (ls.length > rows) ls = ls.slice(ls.length - rows);
 *
 * 所以排在頁首的那幾項會整個消失，沒有任何徵兆。實測一場 144 項的時間線，
 * 24 列的終端上單頁最高 39 行、加選單 45 行，被砍掉 21 行 ——
 * Jeff Dean 那個彩虹框就是這樣看不到的。
 * 有帶 real 的那一頁頂上多一行聲明，那一行也算進去（addedRows）。
 */
export function tlPaginate(rows, budget) {
  const pages = [[]];
  let used = 0;
  for (const e of rows) {
    if (used + addedRows(pages.at(-1), e) > budget && pages.at(-1).length) { pages.push([]); used = 0; }
    used += addedRows(pages.at(-1), e);
    pages.at(-1).push(e);
  }
  return pages;
}

/*
 * 框裡的兩行：第一行「季度　記號 字」，第二行是附註（傳奇的頭銜）。
 * real 的那一筆框放不下這一頁的寬度時，附註截短（fit），第一行（含名字）不截；放得下就跟沒有 real 的一模一樣。
 * chrome 是框線與縮排佔掉的欄數（彩虹框 6、金框與深紅框 7）。框裡的字不帶色碼（彩虹框逐字上色），fit 補的 reset 拿掉。
 */
function boxRows(head, entry, chrome) {
  const room = screenW - chrome;
  if (!entry.real || displayWidth(entry.note) <= room) return [head, entry.note];
  return [head, strip(fit(entry.note, room))];
}

/**
 * 一筆記事在時間線上畫成的行：金框、深紅框與彩虹框是「空行＋四行框＋空行」，列是一行、有附註兩行，
 * 行數恆等於 tlRowH(entry)。real 的那一筆不接標記（聲明在頁頂）。時間線頁、--audit 與 --preview 都走這一支。
 */
export function tlEntryLines(entry) {
  const when = entry.y + ' Q' + entry.q;
  if (entry.kind === 'rainbow') return ['', ...rainbowBox(boxRows(when + '　✦ ' + entry.text, entry, 6)), ''];
  if (entry.kind === 'legend' || entry.kind === 'historic') {
    return ['', ...goldBox(boxRows(when + '　★ ' + entry.text, entry, 7)), ''];
  }
  if (entry.kind === 'crimson') return ['', ...crimsonBox(boxRows(when + '　⬢ ' + entry.text, entry, 7)), ''];
  const st = TL_STYLE[entry.kind] || TL_STYLE.milestone;
  const tw = Math.max(18, screenW - 28);
  const lines = ['   ' + C.gray + pad(when, 9) + C.reset + st.c + st.m + ' ' + C.reset +
                 pad(fit(entry.text, tw), tw) + C.gray + fit(st.n, 12) + C.reset];
  if (entry.note) lines.push('              ' + C.gray + fit(entry.note, screenW - 14) + C.reset);
  return lines;
}

/**
 * 一頁的畫面組成。畫面與 --audit 共用同一份，行數才不會跟 tlRowH 對不起來。
 * 這一頁有帶 real 的那一筆：標題尺下面的空行之後、第一筆之前，先印頁頂那一行聲明（noticeRows）。
 * final 是結束之後的回顧：state 已經推進到下一季，頁首印最後玩過的那一季；遊戲中印現在這一季。
 */
export function tlPageLines(state, pageRows, page, pageCount, total, final) {
  const until = final ? lastPlayedDate(state) : gameDate(state);
  const lines = ['', titleRule('Prophecy 發展時間線　' + C.gray + '2026 Q1 — ' + until + C.reset), ''];
  if (!total) lines.push('   ' + C.gray + '還沒有任何值得寫進歷史的事。' + C.reset);
  lines.push(...noticeRows(pageRows));
  for (const entry of pageRows) lines.push(...tlEntryLines(entry));
  lines.push('');
  lines.push('  ' + C.gray + '第 ' + (page + 1) + ' / ' + pageCount + ' 頁　共 ' + total + ' 項紀錄' + C.reset);
  return lines;
}

/**
 * 發展時間線的畫面，可以翻頁，玩家選「返回」才結束。
 * final 為真是這一局結束之後的回顧：離開那一項改印「結束回顧」，標題上的日期是最後玩過的那一季。
 */
export async function timelineScreen(state, final) {
  syncW();
  const rows = state.timeline;
  let pages = tlPaginate(rows, tlBudget());
  let page = 0;
  const clampPage = () => {
    pages = tlPaginate(rows, tlBudget());       // 終端可能被拉大拉小，每次重算
    if (page > pages.length - 1) page = pages.length - 1;
    if (page < 0) page = 0;
  };
  const render = () => {
    syncW();
    clampPage();
    return tlPageLines(state, pages[page], page, pages.length, rows.length, final);
  };

  for (;;) {
    clampPage();
    /* 兩個翻頁項固定佔第 1、2 項，用不到的那一個灰掉（理由空字串）：數字鍵 1 永遠是上一頁、2 永遠是下一頁 */
    const items = [
      { label: '上一頁', value: 'prev', disabled: page === 0, reason: '' },
      { label: '下一頁', value: 'next', disabled: page >= pages.length - 1, reason: '' },
      { label: final ? '結束回顧' : '返回', value: 'back' },
    ];
    /* 游標停在「下一頁」，最後一頁停在離開那一項：第二頁起翻頁不用先按 ↓ */
    const start = page < pages.length - 1 ? 'next' : 'back';
    const picked = await select({ header: render, items, allowQuit: false, start });
    if (picked === 'prev') page--;
    else if (picked === 'next') page++;
    else return;
  }
}

/** 結束選單。back 是 intro.mjs 的 main() 給的結算頁重看，這一局有結算頁才有；沒給就不接 ←。 */
export async function postEnding(state, back) {
  for (;;) {
    const picked = await select({
      header: () => ['', titleRule('這一局結束了'), ''],
      title: '接下來？',
      allowQuit: false,
      back,
      items: [
        { label: '回顧發展時間線', hint: C.gray + state.timeline.length + ' 項紀錄' + C.reset, value: 'tl',
          tag: 'Prophecy 與這個世界，從 2026 年走到現在的每一步。' },
        { label: '研究考據', value: 'refs',
          tag: '遊戲裡每個機制背後的真實論文。' },
        { label: '回到主選單', value: 'back' },
      ],
    });
    if (picked === 'tl') await timelineScreen(state, true);
    else if (picked === 'refs') await refsScreen();
    else return;
  }
}
