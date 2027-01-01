import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

/*
 * wrap() 處理色碼這件事，要先證明它對現有的呼叫端是 no-op。
 *
 * 逐字累加寬度（displayWidth(cur + ch)）決定斷點的那種折行會在色碼上壞掉：
 * displayWidth() 只比對得到**完整的** SGR 序列，走到序列中間（只看到 ESC [ 9）
 * 那幾個位元組會被當成可見寬度，而且可能剛好在那裡斷行 —— 序列被切成兩行，
 * 終端把 0m 當文字印出來。就算沒切中，顏色也不會帶到下一行。
 *
 * wrap() 的做法是先抽掉色碼、對純文字斷行、再按位置插回去。它成立的前提是：
 * **全遊戲的敘事段落沒有一段自帶色碼**（顏色都加在 wrap() 之外的行前綴上）。
 * 前提成立的話抽色碼是恆等變換，斷點跟逐字累加的那一種完全一樣。
 *
 * 所以這個檔案做兩件事：
 *   1. 把前提本身斷言起來（哪天有人在內文裡寫 C.Red，這裡會先紅）
 *   2. 把六個內容池的每一段敘事，在十個寬度下跟 WRAP_LEGACY 逐位元組比對
 *
 * WRAP_LEGACY 是逐字累加那一種的參考抄本，寫在下面：它只寫斷行邏輯，跟 util.mjs 的 wrapPlain 逐字相同 ——
 * 折法改了（例如禁則往前退的時候不切開英數），兩邊同一刀改。displayWidth / NO_LINE_START
 * 都是從 util.mjs import 進來的。比的是抽色碼、插回色碼那一層有沒有動到斷點，不是常數。
 */

const ESC = String.fromCharCode(27);
const SGR = /\x1b\[[0-9;]*m/;

const { C, displayWidth, strip, wrap, NO_LINE_START } = await import('../../src/core/util.mjs');
await import('../../src/registry.mjs');                 // 內容擴充包要先併進主資料表
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { LEGENDS } = await import('../../src/legends/legends.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');
const { COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');

/** 不處理色碼的 wrap()：斷行邏輯跟 util.mjs 的 wrapPlain 一字不差。 */
function WRAP_LEGACY(text, width) {
  const chars = Array.from(String(text));
  const lines = [];
  let cur = '';
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[k];
    if (displayWidth(cur + ch) > width) {
      let br = cur.length;
      if (/[A-Za-z0-9]/.test(ch)) {
        const m = cur.match(/[A-Za-z0-9._:/-]+$/);
        if (m && displayWidth(m[0]) < width * 0.45) br = cur.length - m[0].length;
      } else if (NO_LINE_START.indexOf(ch) >= 0) {
        br = Math.max(1, cur.length - 1);
        while (br > 1 && NO_LINE_START.indexOf(cur[br]) >= 0) br--;
        /* 退的那個字在英數裡：整段一起退 */
        const tail = cur.slice(0, br + 1).match(/[A-Za-z0-9._:/-]+$/);
        if (tail && displayWidth(tail[0]) < width * 0.45 && br + 1 > tail[0].length) br = br + 1 - tail[0].length;
      }
      lines.push(cur.slice(0, br).replace(/ +$/, ''));
      cur = cur.slice(br).replace(/^ +/, '');
    }
    if (cur !== '' || ch !== ' ') cur += ch;
  }
  if (cur.trim()) lines.push(cur);
  return lines.length ? lines : [''];
}

/*
 * 敘事段落的來源。b / body 可以是 (state, data) => [...]，而那些函式會依
 * 「玩家之前選過什麼」長出不同的段落，所以要像 --audit 一樣用探針（每個 id 選過第 0、1、2 項各一組）把
 * 所有分支都攤出來，否則掃到的只是沒有回聲的那一版。
 */
const base = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
Object.assign(base, { cap: 62.4, align: 51.9, talent: 88, money: 1240, compute: 96,
  stage: 5, trust: 71, mood: 28, reg: 63, accord: 74, coverups: 2, turn: 30, worldLevel: 6 });
const ALL_IDS = [...MINOR, ...CHAINS, ...HISTORICS].map((x) => x.id).filter(Boolean);
const PROBES = [0, 1, 2].map((k) => {
  const chose = {}; for (const id of ALL_IDS) chose[id] = k;
  const marks = {};
  for (const key of ['open', 'cover', 'pay', 'mend', 'defer', 'people', 'spend', 'invite', 'quiet']) marks[key] = 8;
  return { ...base, chose, marks };
});

const paras = [];
const add = (where, v) => {
  if (v == null) return;
  for (const q of (Array.isArray(v) ? v : [v])) if (typeof q === 'string') paras.push([where, q]);
};
const addBody = (where, e) => {
  const f = typeof e.b === 'function' ? e.b : (typeof e.body === 'function' ? e.body : null);
  if (f) for (const probe of PROBES) add(where, f(probe, {}));
  else add(where, e.b || e.body);
  if (e.ref) add(where + '/ref', '考據　' + e.ref);
};

for (const e of MINOR) addBody('MINOR:' + e.id, e);
for (const e of CHAINS) addBody('CHAINS:' + e.id, e);
for (const [k, f] of Object.entries(CHAIN_FOLLOWUPS)) addBody('FOLLOWUP:' + k, f);
for (const h of HISTORICS) addBody('HISTORICS:' + h.id, h);
for (const l of LEGENDS) addBody('LEGENDS:' + l.id, l);
for (const m of MILESTONES) for (const kind of ['good', 'bad']) addBody('MILESTONE:' + m.key + '/' + kind, m[kind]);

/* screenW 會在 44~96 之間跟著終端走，敘事走 screenW-6 或 screenW-8，所以掃這一段 */
const WIDTHS = [36, 38, 40, 46, 52, 58, 66, 68, 88, 90];

describe('wrap() 收下色碼之後，對純文字必須是 no-op', () => {
  test('掃到的敘事段落夠多（掃不到東西的話下面兩條會空過）', () => {
    assert.ok(paras.length > 1500, `只掃到 ${paras.length} 段，內容池可能沒載對`);
    console.log('        掃描：' + paras.length + ' 段敘事 × ' + WIDTHS.length + ' 個寬度 = ' +
      (paras.length * WIDTHS.length) + ' 次比對');
  });

  test('前提：沒有任何一段敘事自帶色碼', () => {
    /* 顏色一律加在 wrap() 之外的行前綴上。這一條紅了，代表抽色碼不再是恆等變換，
       下面那條「逐位元組相同」就失去意義 —— 要重新論證，不是放寬它。 */
    const tinted = paras.filter(([, q]) => SGR.test(q)).map(([w]) => w);
    assert.deepEqual([...new Set(tinted)], []);
  });

  test('每一段、每一個寬度，跟不處理色碼的那一份逐位元組相同', () => {
    const bad = [];
    for (const [where, q] of paras) {
      for (const w of WIDTHS) {
        const got = wrap(q, w), want = WRAP_LEGACY(q, w);
        if (got.length !== want.length || got.some((l, i) => l !== want[i])) {
          bad.push(where + ' @' + w);
        }
      }
    }
    assert.deepEqual(bad.slice(0, 10), [], `${bad.length} 段的斷行跟改造前不一樣`);
  });

  test('空字串與空白段落也一樣（敘事用 \'\' 當空行）', () => {
    for (const q of ['', ' ', '   ', '　']) {
      for (const w of WIDTHS) assert.deepEqual(wrap(q, w), WRAP_LEGACY(q, w), JSON.stringify(q));
    }
  });
});

describe('wrap() 對自帶色碼的內容', () => {
  /** 這一行裡的每一個 ESC，後面都必須接著一段完整的 SGR */
  const escIntact = (line) => {
    for (let i = line.indexOf(ESC); i >= 0; i = line.indexOf(ESC, i + 1)) {
      if (!/^\x1b\[[0-9;]*m/.test(line.slice(i))) return false;
    }
    return true;
  };

  /* 逐格掃：把每一種色碼推到每一個可能的折行點上 */
  const CODES = [C.Red, C.gray, C.gold, C.bold + C.Wht, C.Mag];
  const cases = [];
  for (const seq of CODES) {
    for (let n = 0; n <= 40; n++) {
      cases.push(seq + '甲'.repeat(n) + C.reset + '乙'.repeat(24));
      cases.push('甲'.repeat(n) + seq + '乙'.repeat(24) + C.reset);
      cases.push('甲'.repeat(n) + seq + 'GPT-4 是一個不能從中間切開的字，' + '乙'.repeat(12) + C.reset);
    }
  }

  test('ESC 序列不會被切到下一行', () => {
    const bad = [];
    for (const t of cases) for (let w = 18; w <= 70; w += 4) {
      for (const l of wrap(t, w)) if (!escIntact(l)) bad.push('w=' + w + ' ' + JSON.stringify(strip(t).slice(0, 12)));
    }
    assert.deepEqual(bad.slice(0, 6), [], `${bad.length} 組把 ESC 序列切成兩行`);
  });

  test('內容守恆：抽掉色碼之後等於純文字折出來的結果', () => {
    const bad = [];
    for (const t of cases) for (let w = 18; w <= 70; w += 4) {
      const got = wrap(t, w).map(strip).join('');
      const want = wrap(strip(t), w).join('');
      if (got !== want) bad.push('w=' + w + ' ' + JSON.stringify(got.slice(0, 20)));
    }
    assert.deepEqual(bad.slice(0, 6), [], `${bad.length} 組在折行時掉了字或多了字`);
  });

  test('每一行都在指定寬度以內', () => {
    const bad = [];
    for (const t of cases) for (let w = 18; w <= 70; w += 4) {
      for (const l of wrap(t, w)) if (displayWidth(l) > w) bad.push(displayWidth(l) + ' > ' + w);
    }
    assert.deepEqual(bad.slice(0, 6), [], `${bad.length} 行超寬`);
  });

  test('顏色延續到續行 —— 還沒關掉的碼要補在下一行行首', () => {
    for (const seq of CODES) {
      const t = seq + '這是一整句都應該上色的長句子，長到一定會被折成三行以上，續行也要是同一個顏色。' + C.reset;
      const ls = wrap(t, 26);
      assert.ok(ls.length >= 3, `只折出 ${ls.length} 行`);
      for (const [i, l] of ls.entries()) {
        assert.ok(l.startsWith(seq), `第 ${i + 1} 行沒有帶著上一行還生效的顏色`);
      }
    }
  });

  test('關掉的顏色不會被帶到下一行', () => {
    const t = C.Red + '前面這一段是紅的。' + C.reset + '後面這一段是預設色，而且長到會被折成好幾行才對。';
    const ls = wrap(t, 20);
    assert.ok(ls.length >= 3, `只折出 ${ls.length} 行`);
    assert.ok(!ls.at(-1).startsWith(C.Red), '最後一行還帶著已經 reset 掉的紅色');
  });
});
