import readline from 'node:readline';

import { ARGV, AUTO, C, chance, displayWidth, ESC, fit, labelWidth, pad } from './util.mjs';
import { pick, screenW, syncW, termRows, wrapRows } from './util.mjs';

/* ═══════════ 輸入 / 畫面引擎 ═══════════
 * 畫面與鍵盤的唯一出口。所有輸出先進 buf，由 flush() 或 paint() 送出；
 * select() 讀鍵並畫選單，paged() 分頁，goldBox / crimsonBox / rainbowBox 畫框，
 * capBegin() / capEnd() 把一整頁收集起來交給分頁。
 *
 * 最容易出錯的一件事：paint() 是從**上面**砍的。
 * 畫面比終端高的時候最上面那幾行會安靜地消失，不捲動也不報錯，
 * 所以每一個自己算分頁的畫面都要按行數算，不能按項數猜。
 */
const NL = String.fromCharCode(10);
const buf = [];
/** 清空終端畫面與捲動紀錄，游標回到左上角。直接寫到終端，不經過 buf；無人值守時不做事。 */
export function clear() { if (!AUTO) process.stdout.write('\x1b[2J\x1b[3J\x1b[H'); }
/** 把一行字排進 buf，不給參數就是空行；排好之後呼叫 flush() 一次送出去。無人值守時不排。 */
export function out(text = '') { if (!AUTO) buf.push(text); }
/**
 * 東亞歧義寬度（East Asian Ambiguous）字元在不同終端可能算 1 欄或 2 欄。
 * 一旦終端把它們當 2 欄，畫線與長條圖就會超寬換行，整個版面塌掉。
 * 相容模式在輸出前把它們逐一換成寬度必定為 1 的 ASCII。
 */
export let SAFE = ARGV.includes('--ascii');
/** 版面設定畫面在另一個模組，所以切換要走函式 */
export function setSafe(enabled) { SAFE = enabled; }
const SAFE_PAIRS = [
  ['Χρησμός', 'Chresmos'],
  ['─', '-'], ['═', '='], ['╌', '-'], ['│', '|'], ['║', '|'],
  ['╔', '+'], ['╗', '+'], ['╚', '+'], ['╝', '+'],
  ['█', '#'], ['░', '.'], ['·', '.'], ['—', '-'], ['…', '.'],
  ['★', '*'], ['✦', '*'], ['◆', '*'], ['◈', '+'], ['▲', '^'], ['▸', '>'],
  ['→', '>'], ['←', '<'], ['↑', '^'], ['↓', 'v'], ['↘', 'v'], ['↻', '@'],
  ['±', '~'], ['÷', '/'], ['≥', '>'], ['⬆', '^'], ['⬢', '@'],
  ['❯', '>'], ['✖', 'x'], ['✗', 'x'], ['✚', '+'], ['⚖', '!'],
  ['⚡', '!'], ['⚠', '!'], ['☰', '='], ['☷', '='], ['á', 'a'],
];
function safeText(text) {
  let replaced = text;
  for (const [from, to] of SAFE_PAIRS) replaced = replaced.split(from).join(to);
  return replaced;
}
const emit = (text) => process.stdout.write(SAFE ? safeText(text) : text);

/**
 * 可點的超連結（OSC 8）。支援的終端（Windows Terminal、iTerm2、VS Code、
 * WezTerm、GNOME Terminal…）會把 text 變成連結；不支援的會忽略整段序列，
 * 只看到 text，不會看到亂碼。
 *
 * --ascii（SAFE）下只回傳文字。那個模式的前提就是「這個終端什麼都不支援」，
 * 而把網址接在後面會讓那一行衝到兩百欄（實測最長的一條 203 欄）——
 * 版面壞掉比沒有連結更糟。直連 arXiv 的條目在畫面上本來就印著
 * 「arXiv:2401.05566」那個編號，那才是給不能點的終端看的東西。
 *
 * 注意：util.mjs 的 strip() 必須刪得掉這段，否則 displayWidth() 會把網址算進寬度。
 */
export const link = (url, text) => (!url || SAFE ? text
  : ESC + ']8;;' + url + '\x07' + text + ESC + ']8;;\x07');

let CAPTURE = null;
/**
 * 畫面收集器。out() 寫出來的行在收集狀態下不會送到終端，而是存進 CAPTURE，
 * 交給 paged() 分頁。它是可以巢狀的 —— capBegin() 回傳上一層，capEnd() 要還回去。
 * 拆成函式是因為 ESM 不允許跨模組對 let 賦值，所以 CAPTURE 自己不 export：
 * 外面就算拿得到也改不動它，能改的只有這兩支。
 */
export function capBegin() { const prev = CAPTURE; CAPTURE = []; return prev; }
/**
 * 結束 capBegin() 開始的收集，回傳收到的每一行；out() 排了還沒 flush() 的行不在裡面。
 * prev 傳 capBegin() 當時的回傳值：外面還有一層在收集，就接回那一層。不傳就停止收集。
 */
export function capEnd(prev) { const lines = CAPTURE; CAPTURE = prev === undefined ? null : prev; return lines; }
/** 把 out() 排好的行一次送出去，清空 buf。正在收集時（capBegin() 之後）存進收集的那一份，其餘時候印到終端。 */
export function flush() { if (CAPTURE) { CAPTURE.push(...buf); buf.length = 0; return; }
  if (!AUTO && buf.length) { emit(buf.join(NL) + NL); buf.length = 0; } }

/*
 * paint()：不清空畫面，而是把游標移回左上角逐行覆寫（每行清到行尾，最後清掉下方殘留）。
 * 這樣不會出現「先全黑再重畫」的那一幀，移動選項時就不會閃。
 * 並先把畫面裁到終端高度，確保不捲動 —— 一旦捲動，歸位重繪就會錯位。
 */
function paint() {
  if (CAPTURE) { CAPTURE.push(...buf); buf.length = 0; return; }
  if (AUTO) { buf.length = 0; return; }
  let ls = buf.slice();
  buf.length = 0;
  const rows = termRows() - 1;
  if (ls.length > rows) ls = ls.slice(ls.length - rows);
  emit(ESC + '[H' + ls.map((line) => line + ESC + '[K').join(NL) + NL + ESC + '[J');
}

/**
 * 開始讀鍵盤：stdin 每按一鍵發一個 keypress 事件；stdin 是終端就切成 raw mode，不必等 Enter。
 * main() 在標題畫面之前呼叫一次；無人值守時不做事。
 */
export function initInput() {
  if (AUTO) return;
  readline.emitKeypressEvents(process.stdin);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.resume();
}
/** 結束程式，exit code 是 code，呼叫之後不會返回。結束之前關掉 raw mode、把藏起來的游標顯示回來、還原顏色。 */
export function bye(code = 0) {
  if (!AUTO && process.stdin.isTTY) process.stdin.setRawMode(false);
  process.stdout.write('\x1b[?25h' + C.reset + '\n');
  process.exit(code);
}

/** 一項一鍵的選單（項目帶 hotkey，見 select）底下那一行提示：玩家挑的那一句，40 欄以內、不提 Enter */
export const KEY_HINT = '按左欄那一鍵就選 · ↑/↓ 看說明 · h 資訊';
/** 一項一鍵的選單編號欄上，Backspace 那一項印的字（兩欄以內；舊主控台與 ASCII 相容模式換成 KEY_BS_ASCII，見 keyCol） */
export const KEY_BS = '⌫';
/* 字型沒有 KEY_BS 那個字的終端印的那一版 */
const KEY_BS_ASCII = 'BS';
/**
 * Backspace 那一項在這台終端印什麼：Windows 上沒有 WT_SESSION 的舊主控台（conhost、cmd 視窗那種，
 * 字型沒有 KEY_BS 那個字）印 KEY_BS_ASCII，其餘印 KEY_BS。測試把 platform 與 env 傳進來。兩版都是兩欄。
 */
export const bsShown = (platform, env) => (platform === 'win32' && !env.WT_SESSION ? KEY_BS_ASCII : KEY_BS);
/* 選單是不是一項一鍵：有一項帶 hotkey 就是 */
const keyed = (items) => items.some((it) => it.hotkey !== undefined);
/* 一項一鍵的選單上這一下按到哪一個可選項（沒有、或是灰項：-1）。'-'、'=' 沒有 key.name，比 str；Backspace 與字母比 key.name */
const keyHit = (items, str, key) => items.findIndex((it) => !it.disabled && it.hotkey !== undefined
  && (it.hotkey === key.name || it.hotkey === str));
/*
 * 編號欄那兩欄（靠右）：印那一項的鍵。Backspace 那一項：ASCII 相容模式（SAFE；SAFE_PAIRS 沒有 KEY_BS 那個字）
 * 印 KEY_BS_ASCII；無人值守與 --audit／--preview（NOPAUSE）一律 KEY_BS、不看機器；其餘照 bsShown 看終端
 */
const keyCol = (hotkey) => {
  const bs = SAFE ? KEY_BS_ASCII : AUTO || NOPAUSE ? KEY_BS : bsShown(process.platform, process.env);
  const shown = hotkey === 'backspace' ? bs : hotkey === undefined ? '' : hotkey;
  return ' '.repeat(Math.max(0, 2 - displayWidth(shown))) + shown;
};

/*
 * 窄版選單：游標停著的那一項，放不下的字由右往左滾。只有互動的 select() 會滾（menuPainter）；
 * menuLines() 不帶第四個參數畫的是沒滾的那一幀，--audit／--preview、無人值守畫的都是那一幀；ASCII 相容模式照樣滾。
 * 一停上去全部在第 0 欄（名字放不下的那一列是完整的名字接提示），停 SCROLL_DELAY_MS 再一格才第一次動，
 * 一格 SCROLL_STEP_MS，到尾巴停 SCROLL_HOLD_MS 跳回開頭；游標那一列先滾，說明一行一行接著滾，輪完從頭來。
 */
/** 游標停住多久才開始滾（毫秒）：再過一格，畫面才第一次動 */
export const SCROLL_DELAY_MS = 800;
/** 滾一個顯示欄多久（毫秒） */
export const SCROLL_STEP_MS = 150;
/** 滾到尾巴停多久再跳回開頭（毫秒）；要調只改這一個數 */
export const SCROLL_HOLD_MS = 1400;

/**
 * text 從第 from 個顯示欄起取 width 欄，回傳剛好 width 欄（不夠長補空白，不加「…」）。
 * 色碼不佔欄，照原來的位置全部接上（起點之前的也接，切出來的字樣式才接得上）；哪一段算色碼，跟 fit 一樣：ESC 起到第一個英文字母。
 * 全形字被起點或終點切到一半，切到的那一半補空白。
 */
export function sliceCols(text, from, width) {
  const src = String(text ?? '');
  let res = '';
  let col = 0;
  let at = 0;
  while (at < src.length) {
    if (src[at] === ESC) {
      let end = at + 1;
      while (end < src.length && !/[A-Za-z]/.test(src[end])) end++;
      res += src.slice(at, end + 1);
      at = end + 1;
      continue;
    }
    const ch = String.fromCodePoint(src.codePointAt(at));
    const cw = displayWidth(ch);
    const lo = Math.max(col, from);
    const hi = Math.min(col + cw, from + width);
    if (hi > lo) res += hi - lo === cw ? ch : ' '.repeat(hi - lo);
    col += cw;
    at += ch.length;
  }
  return pad(res, width);
}

/*
 * 游標那一列滾動時接成的那一串（不含前導與編號欄）。名字放得下：補滿名字欄再接一格空白，跟沒滾的那一列同一欄起，
 * 第一格只往左一欄；放不下：整個名字接兩格空白。可選項名字加粗、後面那一段青色；灰項整串不另上色（前導已經上了灰）。
 */
function cursorText(it, lw) {
  const tail = it.disabled ? (it.reason ? '✗ ' + it.reason : '') : it.hint || '';
  const fits = displayWidth(it.label) <= lw;
  const name = fits ? pad(it.label, lw) : it.label;
  const gap = tail ? (fits ? ' ' : '  ') : '';
  return it.disabled ? name + gap + tail : C.bold + name + C.reset + C.Cyn + gap + tail;
}

/*
 * menuLines 游標那一列編號欄之後那一段的滾動版本；回 null 就照沒滾的樣子畫。
 * at 沒給或 white 不是數字：不滾。停在第 0 欄而名字放得下：那一串的開頭跟沒滾的樣子同一欄起，照沒滾的樣子畫
 * （尾巴留著「…」）。名字放不下：第 0 欄就是那一串的開頭，一停上去名字就完整。
 */
function slidRow(it, lw, at) {
  if (!at || typeof at.white !== 'number') return null;
  if (at.white === 0 && displayWidth(it.label) <= lw) return null;
  return sliceCols(cursorText(it, lw), at.white, screenW - 8);
}

/* 說明那一行：沒在滾或停在第 0 欄照沒滾的樣子截（尾巴留著「…」），滾起來從那一欄起取 */
function tagLine(text, off) {
  return typeof off === 'number' && off > 0 ? sliceCols(text, off, screenW - 8) : fit(text, screenW - 8);
}

/**
 * 游標停在 items[idx] 上時哪幾格放不下、各要滾幾欄。回 { size, white, tags }：
 *   size   版面寬 x 終端列數（menuPainter 看到它變了就從頭計時）
 *   white  游標那一列要滾幾欄：放得下是 null；名字放不下、接成一串放得下是 0（一停上去就是完整的名字，不輪）
 *   tags   說明第 k 行要滾幾欄：放得下、沒有那一行、整段沒畫（行動選單在矮終端）是 null
 */
export function scrollPlan(opts, items, idx) {
  syncW();
  const it = items[idx];
  const size = screenW + 'x' + termRows();
  if (!it) return { size, white: null, tags: [] };
  const lw = labelWidth();
  const room = screenW - 8;
  const tailRest = it.disabled ? (it.reason ? ' ✗ ' + it.reason : '') : (it.hint ? ' ' + it.hint : '');
  const over = displayWidth(it.label) > lw || displayWidth(tailRest) > room - lw;
  const white = over ? Math.max(0, displayWidth(cursorText(it, lw)) - room) : null;
  const ultra = opts.compact && termRows() < 28;
  const lines = ultra ? [] : Array.isArray(it.tag) ? it.tag : [it.tag || ''];
  const tags = lines.map((line) => (displayWidth(line || '') > room ? displayWidth(line || '') - room : null));
  return { size, white, tags };
}

/**
 * 照 scrollPlan 的計畫，游標停住 ms 毫秒時每一格在第幾欄。回 { white, tags, next }：
 * white、tags[k] 是 null 就照沒滾的樣子畫（放得下），是數字就是第幾欄（第 0 欄怎麼畫見 slidRow、tagLine）；
 * next 是下一次畫出來會變的時刻（從停住那一刻算，一定大於 ms；不會再變是 Infinity）。
 * 輪的順序：游標那一列（white 至少 1 才輪），再說明第 0、1、… 行；每一段是欄數 × SCROLL_STEP_MS 再停 SCROLL_HOLD_MS，
 * 一圈是 SCROLL_DELAY_MS 加各段。一段裡第 n 欄從 n × SCROLL_STEP_MS 起；沒在輪的那幾格一律第 0 欄。
 */
export function scrollAt(plan, ms) {
  const now = scrollPhase(plan, ms);
  let next = now.next;
  const same = (ahead) => ahead.white === now.white && ahead.tags.every((off, k) => off === now.tags[k]);
  while (next !== Infinity && same(scrollPhase(plan, next))) next = scrollPhase(plan, next).next;
  return { ...now, next };
}

/* scrollAt 的一步：這一刻每一格在第幾欄，next 是下一個格或段的邊界（畫出來可能一樣，scrollAt 跳過那幾個） */
function scrollPhase(plan, ms) {
  const base = { white: plan.white === null ? null : 0, tags: plan.tags.map((lap) => (lap === null ? null : 0)) };
  const movers = [];
  if (plan.white !== null && plan.white > 0) movers.push({ at: 'white', lap: plan.white });
  plan.tags.forEach((lap, k) => { if (lap !== null) movers.push({ at: k, lap }); });
  if (!movers.length) return { ...base, next: Infinity };
  const cycle = movers.reduce((total, mv) => total + mv.lap * SCROLL_STEP_MS + SCROLL_HOLD_MS, SCROLL_DELAY_MS);
  const lead = ms - (ms % cycle);
  let left = ms - lead - SCROLL_DELAY_MS;
  let from = lead + SCROLL_DELAY_MS;
  if (left < 0) return { ...base, next: from };
  for (const mv of movers) {
    const span = mv.lap * SCROLL_STEP_MS + SCROLL_HOLD_MS;
    if (left < span) {
      const off = Math.min(mv.lap, Math.floor(left / SCROLL_STEP_MS));
      if (mv.at === 'white') base.white = off;
      else base.tags[mv.at] = off;
      return { ...base, next: off < mv.lap ? from + (off + 1) * SCROLL_STEP_MS : from + span };
    }
    left -= span;
    from += span;
  }
  return { ...base, next: lead + cycle };
}

/* 真的時鐘：計時器 unref，行程不會因為它不結束。測試用 setScrollClock 換成自己推的那一支 */
const REAL_CLOCK = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => { const handle = setTimeout(fn, ms); handle.unref(); return handle; },
  clearTimeout: (handle) => clearTimeout(handle),
};
let scrollClock = REAL_CLOCK;
let clockSwapped = false;
/**
 * 測試把滾動的時鐘換成自己推的那一支 { now(), setTimeout(fn, ms), clearTimeout(handle) }；傳 null 換回真的。
 * 換上之後不看輸入輸出是不是終端、也不看正在不在收畫面（測試的 stdin 不是終端，畫面在 capBegin() 底下收），
 * 其餘不滾的條件照舊。
 */
export function setScrollClock(clock) { scrollClock = clock || REAL_CLOCK; clockSwapped = Boolean(clock); }

/*
 * 這一幀要不要滾：無人值守、--audit／--preview（NOPAUSE）、正在收畫面、輸入或輸出不是終端都不滾。
 * ASCII 相容模式照樣滾，游標那一項先換成 ASCII 再量、再切（asciiCursor）
 */
const scrollOn = () => !AUTO && !NOPAUSE
  && (clockSwapped || (!CAPTURE && process.stdin.isTTY === true && process.stdout.isTTY === true));

/*
 * ASCII 相容模式下滾的那一幀：游標停著的那一項，名字、提示、灰項理由與說明先換成 ASCII，再交給 scrollPlan 量寬、menuLines 切。
 * 換符號本來是輸出時整串換（emit）：先切再換，整個詞一起換的 Χρησμός 被切成半截就換不到，換完多出來的那一欄也沒量到。
 * 換出來的是 ASCII，輸出時再換一次不會變。其餘的列照舊在輸出時換；沒開相容模式不經過這裡。
 */
function asciiCursor(items, idx) {
  const ascii = (text) => (typeof text === 'string' ? safeText(text) : text);
  return items.map((it, i) => (i !== idx ? it : {
    ...it,
    label: ascii(it.label),
    hint: ascii(it.hint),
    reason: ascii(it.reason),
    tag: Array.isArray(it.tag) ? it.tag.map(ascii) : ascii(it.tag),
  }));
}

/*
 * select 的畫法。cursor 是回傳游標現在在第幾項的函式。回 { draw, stop }：
 *   draw()  從頭計時重畫：第一次畫、游標動了、從內文回來
 *   stop()  清掉還掛著的計時器：選定、離開、按 ← 回內文之前、Ctrl+C
 * 不滾的時候（scrollOn 為假）一幀就是 menuLines 不帶第四個參數畫一次、paint()，不掛計時器；
 * 滾的時候照 scrollAt 的 next 掛一個計時器，到期畫下一幀，版面寬或終端列數變了從頭計時。
 */
function menuPainter(opts, items, cursor) {
  let since = 0;
  let size = '';
  let timer = null;
  const stop = () => { if (timer !== null) scrollClock.clearTimeout(timer); timer = null; };
  const drawFrame = () => {
    timer = null;
    if (!scrollOn()) { menuLines(opts, items, cursor()).forEach((line) => out(line)); paint(); return; }
    const shown = SAFE ? asciiCursor(items, cursor()) : items;
    const plan = scrollPlan(opts, shown, cursor());
    if (plan.size !== size) { size = plan.size; since = scrollClock.now(); }
    const ms = scrollClock.now() - since;
    const at = scrollAt(plan, ms);
    menuLines(opts, shown, cursor(), at).forEach((line) => out(line));
    paint();
    if (at.next !== Infinity) timer = scrollClock.setTimeout(drawFrame, at.next - ms);
  };
  return { draw: () => { stop(); size = ''; drawFrame(); }, stop };
}

/**
 * select({ header:()=>[lines], title, desc:[lines], items:[{label,hint,tag,disabled,reason,value,hotkey}] })
 * 回傳選中 item 的 value（沒給就回傳索引）；按 q 回傳 '__QUIT__'
 *
 * opts.start 給一個 value，游標就從那一項開始 —— 找不到或那一項不能選就退回
 * 第一個可選項。`--sim` 不看它（無人值守走 policy），所以它動不到任何平衡數字。
 *
 * 灰項（disabled）停得上、選不到：↑/↓ 一次走一格、不跳過灰項、到頭繞回；
 * 游標在灰項上時 Enter 不動作，數字鍵按到灰項不理、游標也不動。
 * 灰項的說明（tag）是「為什麼現在不能按」，游標停上去就照一般項目畫在底下。
 *
 * opts.confirm === 'number' 把 Enter 拔掉，只有數字鍵能選，提示行也跟著換一句。
 * 事件用它、選單不用：翻頁跟確認是同一個 Enter，而事件按下去就是存檔，
 * 選單隨時回得去。
 *
 * 項目帶 hotkey 的選單一項一鍵（行動選單：loop.mjs 的 actionItems 給每一項一個鍵）：
 * 按到那一項的鍵就送出（灰項不理、游標不動），Enter 不送出，↑/↓ 只動游標、讀說明。
 * hotkey 是那個字（'1'～'9'、'0'、'-'、'='、'h'），或 'backspace'（終端送的是 BS 或 DEL，
 * readline 都叫它 backspace）；編號欄印那個鍵、Backspace 印 KEY_BS（舊主控台與 ASCII 相容模式印 BS，見 keyCol），
 * 提示行是 KEY_HINT。
 *
 * opts.back 是一支 async 函式：有內文的抉擇頁帶它，選項頁按 ← 就叫它（畫那一則的內文），
 * 叫之前先拔掉自己的監聽、內文頁用它自己的；回來（成功或失敗）掛回監聽、重畫同一幀，
 * 游標停在原本那一項。沒帶的選單 ← 照舊不理。無人值守不讀鍵，不會叫它。
 */
export function select(opts) {
  const items = (opts.items || []).filter(Boolean);
  const byNumber = opts.confirm === 'number';
  const byKey = keyed(items);
  if (AUTO) {
    const ok = items.map((it, i) => ({ it, i })).filter((slot) => !slot.it.disabled);
    const good = process.env.GOOD === '1';
    const chosen = ok.length ? (opts.policy ? opts.policy(ok)
      : (good ? (ok.find((slot) => slot.it.good) || ok[0])
              : (chance(0.72) ? ok[0] : pick(ok)))) : { it: items[0], i: 0 };
    return Promise.resolve(chosen.it && chosen.it.value !== undefined ? chosen.it.value : chosen.i);
  }
  return new Promise((resolve) => {
    let idx = items.findIndex((i) => !i.disabled);
    if (idx < 0) idx = 0;
    if (opts.start !== undefined) {
      const back = items.findIndex((it) => it.value === opts.start && !it.disabled);
      if (back >= 0) idx = back;
    }

    const painter = menuPainter(opts, items, () => idx);
    const draw = () => painter.draw();

    const cleanup = () => { painter.stop(); process.stdin.removeListener('keypress', onKey); };
    const move = (step) => {
      idx = (idx + step + items.length) % items.length;
      draw();
    };
    const commit = () => {
      const it = items[idx];
      if (!it || it.disabled) return;
      cleanup();
      resolve(it.value !== undefined ? it.value : idx);
    };
    const reread = () => {
      cleanup();
      const resume = () => { process.stdin.on('keypress', onKey); draw(); };
      Promise.resolve().then(opts.back).then(resume, resume);
    };
    const onKey = (str, key) => {
      if (!key) return;
      if (key.ctrl && key.name === 'c') { cleanup(); bye(); }
      if (key.name === 'up' || key.name === 'k') return move(-1);
      if (key.name === 'down' || key.name === 'j') return move(1);
      if (key.name === 'left' && opts.back) return reread();
      if (byKey) {
        const hit = keyHit(items, str, key);
        if (hit >= 0) { idx = hit; draw(); return commit(); }
      } else if (!byNumber && (key.name === 'return' || key.name === 'enter')) return commit();
      /*
       * 沒有帶鍵的選單：9 項以內按數字直選，超過九項只走方向鍵與 Enter。
       * 底下那行提示跟著同一個條件走，不承諾做不到的事。
       */
      if (!byKey && items.length <= 9 && /^[1-9]$/.test(str || '')) {
        const targetIdx = parseInt(str, 10) - 1;
        if (items[targetIdx] && !items[targetIdx].disabled) { idx = targetIdx; draw(); return commit(); }
      }
      if ((key.name === 'q' || key.name === 'escape') && opts.allowQuit !== false) {
        cleanup(); return resolve('__QUIT__');
      }
    };
    process.stdin.on('keypress', onKey);
    draw();
  });
}

/**
 * 有內文的抉擇頁：top（狀態條）接 story（內文那一段的行陣列：第 0～5 行是空行、kicker、空行與金框三行），
 * 整頁放不下就先翻內文，選單上方只留 top 與 story 的前六行；選項頁按 ← 回內文。menu 是 select 其餘的參數。
 * 神諭、磐石、共管簽署、看不懂的方案、一場會面走這一支；第 41 條那兩頁（accord.mjs 的 askKey）、
 * 人物到來（screens.mjs 的 askPage）是同一個畫法。回傳選到的 value；不抽亂數，無人值守由 select 照預設挑。
 */
export async function storySelect(top, story, menu) {
  const items = (menu.items || []).filter(Boolean);
  const tagRows = Math.max(1, ...items.map((it) => (Array.isArray(it.tag) ? it.tag.length : 1)));
  let head = top.concat(story);
  if (head.length + menuBodyH(items.length, false, tagRows) > termRows() - 1) {
    await paged(top, story);
    head = top.concat(story.slice(0, 6));
  }
  return select({ ...menu, header: () => head, back: () => paged(top, story, Infinity) });
}

/** 為真時，「按 Enter 繼續」不等按鍵，paged() 把每一頁接著畫完；select() 照樣等玩家選。別的模組用 setNoPause() 改。 */
export let NOPAUSE = false;
/** --audit / --preview 要把所有暫停關掉 */
export function setNoPause(enabled) { NOPAUSE = enabled; }
/* 選單的畫面組成（select 與 --audit 共用同一份） */
/* 選單本體佔幾行、以及能留給儀表板的預算 —— 稽核與實際邏輯共用同一份 */
/**
 * compact 指的是 select 的 opts.compact：只有它為真、而且終端矮於 28 列的時候，
 * menuLines 才會把被選中那一項底下的 tag 行省掉（ultra）。一般選單永遠會畫那一行，
 * 所以不傳 compact 的時候要算進去 —— 少算一行的話，畫面會剛好超出一行，
 * 而 paint() 是從上面砍的，看起來就像最上面那幾行「不見了」。
 */
export function menuBodyH(itemCount, compact, tagRows) {
  const termHeight = termRows();
  /* tagRows：被選中那一項的說明佔幾行。tag 可以是字串（一行）或陣列（多行），
     而 menuLines 用**所有項目裡最多的那個**當固定保留行數。
     這裡不跟著算的話，選單會比預算高出 (tagRows - 1) 行，
     而 paint() 是從上面砍的 —— 儀表板的頭幾行會安靜地不見。 */
  const tr = tagRows || 1;
  /* 行動選單（compact + desc）這一支是估的，不是實數 */
  if (compact) return (termHeight < 36 ? 1 : 5) + itemCount + (termHeight < 28 ? 0 : tr) + 2;
  /* 一般選單是實數，不是估的：
     '' + 標題 = 2、選項前的空行 = 1、itemCount 個選項、被選中那一項的說明 = 1、
     選項後的空行 = 1、底部提示 = 1。 */
  return itemCount + 5 + tr;
}
/**
 * 選單上方最多能放幾行：終端的列數減 2，再減掉選單本體的行數（menuBodyH，參數相同），最少回傳 5。
 * 儀表板照這個數刪掉次要的行，時間線照這個數分頁。
 */
export const menuBudget = (itemCount, compact, tagRows) =>
  Math.max(5, termRows() - 2 - menuBodyH(itemCount, compact, tagRows));

/**
 * 畫選單的一幀，回傳每一行。opts 同 select()，idx 是游標停在 items 的第幾項；at 是 scrollAt() 算的滾動位置，
 * 不給就畫沒有滾動的樣子。select()、--audit 與 --preview 都用這一支畫選單。
 */
export function menuLines(opts, items, idx, at) {
  syncW();
  const lines = [];
  (opts.header ? opts.header() : []).forEach((line) => lines.push(line));
  const compact = opts.compact && termRows() < 36;        // 省略選單標題與說明
  const ultra = opts.compact && termRows() < 28;          // 連行動描述也省略，還放不下就 yieldSpare()
  /*
   * 下限是 0，不是 1 —— 沒有任何項目帶 tag 的選單（例如考據裡一個大類的分類清單）
   * 不該替選中那一列留一行空白，那看起來像排版壞了。
   */
  const tagRows = items.reduce(
    (most, it) => Math.max(most, Array.isArray(it.tag) ? it.tag.length : (it.tag ? 1 : 0)), 0);
  const byKey = keyed(items);
  if (opts.title && !(compact && opts.titleOptional)) {
    lines.push(''); lines.push('  ' + C.bold + C.Wht + fit(opts.title, screenW - 2) + C.reset);
  }
  /* 說明行照版面寬度折行、不截：截掉的那一半常常是數字（星際之門第一期那一行 88 欄）。行動選單在矮終端整段省掉 */
  if (!compact) {
    for (const line of opts.desc || []) lines.push(...wrapRows(line, screenW - 2, '  ', C.gray));
  }
  const top = lines.length;
  lines.push('');
  /*
   * 一列是：前導四欄、編號兩欄（一項一鍵的選單印那一項的鍵）、「. 」、選項名補滿 labelWidth()，
   * 再接選項名後面那一段（灰項的「✗ 理由」、可選項的 hint），那一段截在剩下的 rest 欄。
   * 那一段前面固定一個半形空格：選項名佔滿名字欄寬也不黏字，
   * 同一份選單每一列的那一段從同一欄起。只有名字的列（沒有理由、沒有 hint）不補這一格。
   */
  items.forEach((it, i) => {
    const sel = i === idx;
    const num = byKey ? keyCol(it.hotkey) : String(i + 1).padStart(2, ' ');
    const lw = labelWidth();
    const label = pad(fit(it.label, lw), lw);
    const rest = screenW - 8 - lw;
    const slid = sel ? slidRow(it, lw, at) : null;
    if (it.disabled) {
      /* 游標停在灰項上：補一個 ❯，整列仍是灰的，寬度跟不在游標上時一樣；✗ 前面同樣空一格 */
      const lead = sel ? '  ' + C.gray + '❯ ' : '    ' + C.gray;
      lines.push(lead + num + '. ' + (slid ?? label + fit(it.reason ? ' ✗ ' + it.reason : '', rest)) + C.reset);
    } else if (sel) {
      lines.push(C.Cyn + '  ❯ ' + C.reset + C.Cyn + num + '. ' +
                 (slid ?? C.bold + label + C.reset + C.Cyn + fit(it.hint ? ' ' + it.hint : '', rest)) + C.reset);
    } else {
      lines.push('    ' + C.gray + num + '. ' + C.reset + label +
                 C.gray + fit(it.hint ? ' ' + it.hint : '', rest) + C.reset);
    }
    if (sel && !ultra) {
      /*
       * 兩行的工作不一樣：第一行給事實，第二行翻轉它。
       *
       * 強調只能用字重，不能用色相 —— 這兩行是選項的註解，整段都該待在灰的
       * 那一層，不去跟選項本身搶顏色。而色相全被佔著：C.Wht 是欄位名與標題
       * （「能力」「對齊」「風險」「民意」、日期、段落標題），預設前景是正文與
       * 選單標籤，C.gold 是金框的簽名色，Mag／Cyn／Yel／Grn／Blu／Red 各自綁著
       * 能力／對齊／警告／資金／估值／危險 —— 動任何一個都會讓儀表板的色彩語彙失效。
       *
       * 所以兩行同一個灰，翻轉那一行加粗。同色、不同重量。三層：
       * 選中列（Cyn＋粗）＞ 選項標籤（預設前景）＞ 註解（灰，翻轉那一行加粗）。
       *
       * 單行的 tag（子選單、小事件選項）本來就只是提示，不加粗。
       */
      const tags = Array.isArray(it.tag) ? it.tag : [it.tag || ''];
      for (let k = 0; k < tagRows; k++) {
        const turn = tagRows > 1 && k === tagRows - 1;
        lines.push('       ' + C.gray + (turn ? C.bold : '') +
                   tagLine(tags[k] || '', at ? at.tags[k] : null) + C.reset);
      }
    }
  });
  lines.push('');
  lines.push('  ' + C.gray + hintLine(opts, items.length, byKey) + C.reset);
  return ultra ? yieldSpare(lines, top) : lines;
}

/*
 * ultra 的最後一道：整幀還是比 paint() 留的 termRows() - 1 行高的話，選單自己讓出
 * 選項前的空行、選項後的空行、提示行、儀表板最後那一條分隔線，照這個順序、差幾行讓幾行。
 * 儀表板的核心行（資金到對手、加上分隔線）是 7 行，畫協議那一行的局是 8 行，砍不動；全開的行動選單 14 項 ——
 * 沒有協議那一行時 24 列讓 1 行、22 列讓 3 行，有的時候 24 列讓 2 行、22 列讓 4 行（連分隔線）才放得下；
 * 不讓的話 paint() 從上面砍，被砍的就是資金、能力、對齊。分隔線是 top - 1：ultra 只有行動選單走得到，
 * 它的標題與說明在這個高度都省掉了，儀表板最後一行就接在選項前的空行上面。
 */
function yieldSpare(lines, top) {
  const over = lines.length - (termRows() - 1);
  const spare = [top, lines.length - 2, lines.length - 1, top - 1].slice(0, Math.max(0, over));
  return lines.filter((line, i) => !spare.includes(i));
}

/*
 * 底下那一行提示。它只承諾這個畫面真的接得住的鍵。
 *
 * 這一行不 fit：比終端窄的話會折成兩行，paint() 就從最上面多砍一行。screenW 的下限是 44，
 * 這一行連兩格縮排最多 42 欄。四種特別的選單各一句（欄寬含兩格縮排）：
 *   一項一鍵（行動選單）                           KEY_HINT，42 以內（那一句 40 欄以內）
 *   帶 back、Enter 還在（結束選單）                 36
 *   帶 back、拔掉 Enter（其餘有內文的抉擇頁）     42，一個字都加不進去
 *   只拔 Enter、沒有內文（公開呼籲）              41，接上「 · q 離開」會變成 50 欄
 * 帶 back 或 confirm: 'number' 的入口一律 allowQuit: false，所以後三句都不提 q。
 */
function hintLine(opts, count, byKey) {
  if (byKey) return KEY_HINT;
  if (opts.back && opts.confirm !== 'number') return '↑/↓ 移動 · Enter 確認 · ← 回上一頁';
  if (opts.back) return '↑/↓ 看說明 · 數字鍵確認選擇 · ← 回上一頁';
  if (opts.confirm === 'number') return '↑/↓ 看選項說明 · 請用數字鍵確認你的選擇';
  return '↑/↓ 移動 · Enter 確認' + (count <= 9 ? ' · 數字直選' : '') +
         (opts.allowQuit === false ? '' : ' · q 離開');
}

/** @returns {Promise<void>} */
function pause(msg = '') {
  if (AUTO || NOPAUSE) return Promise.resolve();
  return new Promise((res) => {
    out();
    out('  ' + C.gray + (msg || '按 Enter 繼續…') + C.reset);
    flush();
    const onKey = (str, k) => {
      if (k && k.ctrl && k.name === 'c') bye();
      process.stdin.removeListener('keypress', onKey);
      res();
    };
    process.stdin.on('keypress', onKey);
  });
}

/*
 * 分頁的等待：可以往回翻。
 * 回傳 'prev' / 'next' / 'end'。任何沒有特別意義的鍵都當成 next，
 * 因為在這之前十幾個月，這裡的行為就是「按任何鍵往前翻」。
 */
function pageKey(pg, total) {
  if (AUTO || NOPAUSE) return Promise.resolve('end');
  return new Promise((res) => {
    out();
    out('  ' + C.gray + '（' + (pg + 1) + ' / ' + total + '）　' +
        (pg > 0 ? '↑ 上一頁 · ' : '') +
        (pg < total - 1 ? '↓/Enter 下一頁 · q 跳到最後' : 'Enter 繼續') + C.reset);
    flush();
    const cleanup = () => process.stdin.removeListener('keypress', onKey);
    const onKey = (str, k) => {
      if (!k) return;
      if (k.ctrl && k.name === 'c') { cleanup(); bye(); }
      const done = (direction) => { cleanup(); res(direction); };
      if (k.name === 'up' || k.name === 'left' || k.name === 'pageup' ||
          k.name === 'k' || k.name === 'b') return done('prev');
      if (k.name === 'q' || k.name === 'escape') return done('end');
      return done('next');
    };
    process.stdin.on('keypress', onKey);
  });
}

/**
 * 內容比終端高就分頁，不讓上半部被捲掉。from 是互動時從第幾頁（0 起）進來，Infinity 就是最後一頁。
 * q（與 Esc）跳到最後一頁，在最後一頁跟 Enter 一樣離開
 */
export async function paged(headLines, bodyLines, from = 0) {
  syncW();
  const body = bodyLines.length ? bodyLines : [''];
  const draw = (pg, per) => {
    clear();
    headLines.forEach(out);
    body.slice(pg * per, pg * per + per).forEach(out);
    flush();
  };

  /* --sim / --audit / --preview 不互動、不看 from。這條路要把每一頁都畫出來 ——
     稽核量的是全部的行，只畫第一頁的話它會以為內容變短了。 */
  if (AUTO || NOPAUSE) {
    const per = Math.max(6, termRows() - headLines.length - 4);
    const total = Math.max(1, Math.ceil(body.length / per));
    for (let pg = 0; pg < total; pg++) { draw(pg, per); await pause(); }
    return;
  }

  let currentPage = from;
  for (;;) {
    syncW();                                   // 終端可能被拉大拉小，每次重算
    const per = Math.max(6, termRows() - headLines.length - 4);
    const total = Math.max(1, Math.ceil(body.length / per));
    if (currentPage > total - 1) currentPage = total - 1;
    if (currentPage < 0) currentPage = 0;
    draw(currentPage, per);
    if (total === 1) { await pause(); return; }
    const direction = await pageKey(currentPage, total);
    if (direction === 'prev') currentPage = Math.max(0, currentPage - 1);
    else if (currentPage >= total - 1) return;
    else currentPage = direction === 'next' ? currentPage + 1 : Infinity;
  }
}

/*
 * 彩虹框：比金框更高一階，全遊戲只有 Jeff Dean 的加入事件會用到。
 * 每個邊框字元依序取不同色相，文字本身也做漸層。
 */
const RAINBOW = [196, 202, 208, 214, 220, 190, 154, 118, 82, 46, 49, 51, 45, 39, 33, 69, 105, 141, 177, 201];
const rbc = (i) => ESC + '[38;5;' + RAINBOW[((i % RAINBOW.length) + RAINBOW.length) % RAINBOW.length] + 'm';

function rainbowText(text, off) {
  let built = '', i = off || 0;
  for (const ch of String(text)) {
    if (ch === ' ' || ch === '　') { built += ch; i++; continue; }
    built += rbc(i) + C.bold + ch;
    i++;
  }
  return built + C.reset;
}

/**
 * 把幾行字畫進彩虹色的雙線框，回傳連框線在內的每一行。indent 是每一行前面的縮排，不給就是兩格空白。
 * 事件頁的 e.rainbow 與時間線上 kind 是 'rainbow' 的那一筆用這種框。
 */
export function rainbowBox(lines, indent) {
  const ind = indent === undefined ? '  ' : indent;
  const width = Math.max(...lines.map((line) => displayWidth(line))) + 2;
  const bar2 = (left, right) => {
    let built = ind + rbc(0) + C.bold + left;
    for (let i = 0; i < width; i++) built += rbc(i + 1) + '═';
    return built + rbc(width + 1) + right + C.reset;
  };
  const boxed = [bar2('╔', '╗')];
  lines.forEach((line, row) => {
    boxed.push(ind + rbc(row * 3) + C.bold + '║' + C.reset + ' ' +
               rainbowText(pad(line, width - 2), row * 3 + 2) + ' ' +
               rbc(row * 3 + width) + C.bold + '║' + C.reset);
  });
  boxed.push(bar2('╚', '╝'));
  return boxed;
}

/*
 * 金框與深紅框共用的畫法：預設縮排三格，框寬是最寬那一行加 2，每一行 pad 到同寬。
 * tint 是框線與框裡的字共用的色碼。--ascii 由 safeText 在輸出時換掉框線，這裡不用處理。
 */
function frame(lines, indent, tint) {
  const ind = indent === undefined ? '   ' : indent;
  const width = Math.max(...lines.map((line) => displayWidth(line))) + 2;
  const boxed = [];
  boxed.push(ind + tint + '╔' + '═'.repeat(width) + '╗' + C.reset);
  for (const line of lines)
    boxed.push(ind + tint + '║ ' + C.reset + tint + pad(line, width - 2) + C.reset + tint + ' ║' + C.reset);
  boxed.push(ind + tint + '╚' + '═'.repeat(width) + '╝' + C.reset);
  return boxed;
}

/**
 * 把幾行字畫進金色的雙線框，回傳連框線在內的每一行。indent 是每一行前面的縮排，不給就是三格空白。
 * 事件頁的 e.gold、時間線上的大事件與傳奇用這種框。
 */
export function goldBox(lines, indent) {
  return frame(lines, indent, C.gold + C.bold);
}

/**
 * 深紅框：跟金框同形，色是暗紅 C.red、不加粗 —— 常見的終端會把「粗體＋31」畫成亮紅，
 * 那就跟事故用的 C.Red 分不開了。用它的頁：國家計畫的第一份簡報、共管不簽、第 41 條轉錯了與沒轉而通報是真的那兩頁
 * （被通報的是四家或曙光計畫都一樣）、按在你身上那一份你沒停而對方轉了的那一頁。
 */
export function crimsonBox(lines, indent) {
  return frame(lines, indent, C.red);
}
