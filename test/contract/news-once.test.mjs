import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, enableAuto, makeState, srcFiles } from '../helpers.mjs';

/*
 * 會重複的句子記得用過。
 *
 *   O1  pickFresh 的抽法跟 pick 一模一樣：同一顆種子第一次抽到同一個位置、只抽一下亂數；唸過的往後找，
 *       整池唸過回 undefined（reuse 就回抽到的那一句），ok 篩掉的不算
 *   O2  人才虹吸、起飛、曙光的業界動態：連跑兩百季，同一句最多一次
 *   O3  事故：同一級的同一則，那一級還有沒演過的就不重演；標了 lv 的那幾則能力不到那一級不演
 *   O4  靜態：src/ 裡 pick( 的參數是只裝字串的陣列字面值，或是只裝字串的模組層常數（哪一檔宣告的都算），就紅；
 *       pickFresh 自己裡面那一次除外。掃描走 tools/classify.mjs 的骨架（字串挖空、註解拿掉）
 *   O5  動態：100 場（種子 1～100，照 sim.mjs 的 playSeeded），每一場收 state.log、state.news（每一次換新陣列之前）
 *       與時間線，去色碼、去數字。pickFresh 念過的池子（state.lineSeen 記得到的句子）裡的一句同一局印第二次，
 *       那一池在兩次之間要整池念過一輪（cycle 清掉那一池的旗標）；週期句（derive.mjs 的 PERIODIC：池子上的
 *       periodic，與居民抗議那一句的登記）跳過。固定句與各自有記法的池子（對手動態、氛圍新聞、公眾輿論）不在這一條。
 *       「兩次之間」照真正的先後判：每一句推進 state.log／state.news 那一刻、與 state.lineSeen 裡那一池被清掉的那一刻
 *       各記一個序號，兩次印之間要有那一池的清除（同一季兩家各念一次同一池、先念完再被清掉的那一次也看得到）
 *   O6  同一季兩家對手出事故不印同一句：事故那一池（economy.mjs 的 RIVAL_INCIDENTS）整池念完、cycle 清掉重來的那一刻，
 *       起點可能正是同一季前一家剛念的那一句，所以這一季業界動態裡已經有的那一句不算可挑。造局：四家都在、對手能力 60
 *       （不嚴重）、對齊 5、安全債 80（風險頂到 100）、沒簽約，那一池先記成只剩一句沒念
 *       （其餘幾句交給 pickFresh 自己念過，探針不寫念過的鍵長什麼樣）；種子 1～400 × 剩下的是哪一句
 *       （那一池每一句各一次）各跑一次 tickRivals，這一季的事故句兩兩不同，而且要有至少兩則事故的局
 *       （第二則起那一池整池清掉重來）。前提：每一局這一季第一則事故就是剩下的那一句，不是就先紅、
 *       第一行寫「前提沒成立」（探針念過的那一池不是 tickRivals 抽的那一池）
 *
 * 這一檔 enableAuto()：事故那一頁的「你要怎麼處理？」與 O5 的整場要無人值守自己選。
 */

enableAuto();
const U = await import('../../src/core/util.mjs');
const { pick, rand, seedRng, strip, unseedRng } = U;
await import('../../src/registry.mjs');
const D = await import('../../src/derive.mjs');
const { PERIODIC } = D;
const { RIVAL_INCIDENTS, tickEconomy, tickRivals } = await import('../../src/economy.mjs');
const { takeoffTick } = await import('../../src/storylines/takeoff.mjs');
const { tickDawn } = await import('../../src/storylines/dawn.mjs');
const { INCIDENTS, fireIncident } = await import('../../src/incidents.mjs');
const { levelOf } = await import('../../src/core/levels.mjs');
const { COMPANIES, DIFFS, newGame } = await import('../../src/state.mjs');
const { gameLoop } = await import('../../src/loop.mjs');

const NL = String.fromCharCode(10);
const LINES = ['甲', '乙', '丙', '丁', '戊'];

describe('pickFresh', () => {
  test('O1 抽法跟 pick 一樣；唸過的往後找、整池唸過回 undefined、reuse 回抽到的、ok 篩掉的不算', async () => {
    assert.equal(typeof D.pickFresh, 'function', 'derive.mjs 沒有 pickFresh');
    for (const seed of [3, 17, 29, 101]) {
      seedRng(seed);
      const want = pick(LINES);
      const after = rand();
      seedRng(seed);
      const state = await makeState();
      const got = D.pickFresh(state, 'p', LINES);
      assert.equal(got, want, '種子 ' + seed + '：第一次抽到的不是 pick 那一句');
      assert.equal(rand(), after, '種子 ' + seed + '：pickFresh 抽的亂數不只一下');
    }
    const state = await makeState();
    seedRng(5);
    const seen = [];
    for (let k = 0; k < LINES.length; k++) seen.push(D.pickFresh(state, 'p', LINES));
    assert.deepEqual([...seen].sort(), [...LINES].sort(), '五次沒有剛好把五句各唸一次：' + seen.join(''));
    assert.equal(D.pickFresh(state, 'p', LINES), undefined, '整池唸過還回了一句');
    assert.ok(LINES.includes(D.pickFresh(state, 'p', LINES, { reuse: true })), 'reuse 沒有回抽到的那一句');
    assert.equal(D.pickFresh(state, 'q', LINES, { ok: (line) => line === '丙' }), '丙', 'ok 篩過之後應該只剩丙');
    assert.equal(D.pickFresh(state, 'q', LINES, { ok: (line) => line === '丙' }), undefined, '丙唸過之後 ok 篩過還回了一句');
    unseedRng();
  });
});

/* 跑 n 季，收這段期間推出來的業界動態（去色碼） */
async function newsOver(n, over, tick, seed) {
  const state = await makeState(over);
  const out = [];
  seedRng(seed);
  try {
    for (let i = 0; i < n; i++) {
      state.news = [];
      state.turn += 1;
      tick(state);
      out.push(...state.news.map((line) => strip(line)));
    }
  } finally { unseedRng(); }
  return out;
}

const twice = (lines) => {
  const count = new Map();
  for (const line of lines) count.set(line, (count.get(line) || 0) + 1);
  return [...count].filter(([, n]) => n > 1).map(([line, n]) => n + ' 次：' + line);
};

describe('三處業界動態', () => {
  test('O2 人才虹吸、起飛、曙光：連跑兩百季，同一句最多一次', async () => {
    const siphon = (await newsOver(200, { deanSiphon: true }, tickEconomy, 41))
      .filter((line) => !line.includes('主動找上門來') && !/週期自我改進/.test(line));
    const takeoff = (await newsOver(200, { cap: 80, takeoff: true, takeoffQ: 1 }, takeoffTick, 43))
      .filter((line) => !/週期自我改進/.test(line));
    const dawnState = { cap: 70 };
    /* 曙光帶名字的那一句等第一份簡報演過（reportLevel 1 起）才推：探針把那一頁記成演過 */
    const dawn = await newsOver(200, dawnState, (state) => {
      state.dawn.revealed = true;
      state.dawn.reportLevel = 1;
      tickDawn(state);
    }, 47);
    const SIPHON_KEYS = ['三位對手的資深工程師', '有人在論壇上說', '招募團隊回報'];
    const pool = siphon.filter((line) => SIPHON_KEYS.some((key) => line.includes(key)));
    assert.ok(pool.length >= 2 && takeoff.length >= 4 && dawn.length >= 8,
      '探針沒有推出足夠的新聞（虹吸那幾句 ' + pool.length + '、起飛 ' + takeoff.length + '、曙光 ' + dawn.length + '）');
    assert.deepEqual(twice(dawn), [], '曙光的業界動態重複了');
    assert.deepEqual(twice(takeoff), [], '起飛那八句重複了');
    assert.deepEqual(twice(pool), [], '人才虹吸那幾句重複了');
    assert.ok(!siphon.some((line) => line.includes('91%')), '「91%／44%」那一句還在');
  });
});

describe('事故', () => {
  test('O3 同一級還有沒演過的就不重演；標了 lv 的那幾則，能力不到那一級不演', async () => {
    const gated = INCIDENTS[1].filter((one) => one.lv).map((one) => one.t);
    assert.ok(gated.length >= 4, '標了 lv 的不到四則：' + gated.join('、'));
    const state = await makeState({ cap: 15, money: 1e9 });
    seedRng(53);
    const titles = [];
    try {
      for (let i = 0; i < INCIDENTS[1].length * 2; i++) {
        const before = state.timeline.length;
        await fireIncident(state, 1);
        const entry = state.timeline.slice(before).find((one) => one.kind === 'incident');
        titles.push(entry ? entry.text : '（沒有事故那一筆）');
      }
    } finally { unseedRng(); }
    assert.equal(levelOf(state.cap) < 3, true, '探針的能力應該停在 L3 以下');
    const low = titles.filter((title) => gated.includes(title));
    assert.deepEqual(low, [], '能力 L1 演到了標了 lv 的那幾則');
    const allowed = INCIDENTS[1].filter((one) => !one.lv).length;
    assert.deepEqual(twice(titles.slice(0, allowed)), [], '那一級還有沒演過的就重演了');
  });
});

/* ── O4：靜態掃 pick( ── */

/* 骨架裡從 open 那一個開括號配到對應的收括號，回傳收括號的位置（配不到 -1） */
function closeOf(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    const ch = code[i];
    if (ch === '[' || ch === '(' || ch === '{') depth++;
    else if (ch === ']' || ch === ')' || ch === '}') { depth--; if (!depth) return i; }
  }
  return -1;
}
/* 骨架裡一段陣列的內容（不含頭尾的 []）是不是只裝字串：逗號切開，每一段都是一個字串字面值（引號裡在骨架上已經挖空） */
const onlyStrings = (inner) => {
  const parts = inner.split(',').map((one) => one.trim()).filter(Boolean);
  return parts.length > 0 && parts.every((one) => /^(['"`])\s*\1$/.test(one));
};
const lineAt = (src, at) => src.slice(0, at).split(NL).length;

describe('O4 抽字串一律走 pickFresh', () => {
  test('O4 src/ 裡 pick( 的參數不是只裝字串的陣列字面值或模組層常數（pickFresh 自己裡面那一次除外）', () => {
    const files = srcFiles().map((rel) => {
      const src = fs.readFileSync(path.join(SRC_DIR, rel), 'utf8');
      return { rel, src, code: classify(src).code };
    });
    /* 只裝字串的模組層常數：行首的 const／export const NAME = [ … ] */
    const pools = new Set();
    for (const { code } of files) {
      for (const m of code.matchAll(/^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*\[/gm)) {
        const open = m.index + m[0].length - 1;
        const close = closeOf(code, open);
        if (close > open && onlyStrings(code.slice(open + 1, close))) pools.add(m[1]);
      }
    }
    assert.ok(pools.size >= 5, '掃到的字串常數不到五個（' + pools.size + '）：掃描器瞎了');
    const bad = [];
    let calls = 0;
    for (const { rel, src, code } of files) {
      /* pickFresh 自己的函式體 */
      let skip = [-1, -1];
      const own = /function\s+pickFresh\s*\(/.exec(code);
      if (own) {
        const params = closeOf(code, own.index + own[0].length - 1);
        const body = code.indexOf('{', params);
        skip = [body, closeOf(code, body)];
      }
      for (const m of code.matchAll(/(?<![\w$.])pick\s*\(/g)) {
        calls++;
        if (m.index > skip[0] && m.index < skip[1]) continue;
        const open = m.index + m[0].length - 1;
        const arg = code.slice(open + 1, closeOf(code, open)).trim();
        const literal = arg.startsWith('[') && closeOf(arg, 0) === arg.length - 1 && onlyStrings(arg.slice(1, -1));
        const named = /^[A-Za-z_$][\w$]*$/.test(arg) && pools.has(arg);
        if (literal || named) bad.push(rel + ':' + lineAt(src, m.index) + ' pick(' + (named ? arg : '[…]') + ')');
      }
    }
    assert.ok(calls >= 10, 'pick( 掃到不到十處（' + calls + '）：掃描器瞎了');
    assert.deepEqual(bad, [], '抽句子用 pickFresh（帶 cycle），不要直接 pick 字串陣列' + NL + '  ' + bad.join(NL + '  '));
  });
});

/* ── O5：100 場數池子 ── */

/* 去色碼、去數字（半形與全形，帶小數）、去頭尾空白：同一句帶不同的數字算同一句 */
const bare = (text) => strip(String(text)).replace(/[0-9０-９]+(?:[.][0-9]+)?/g, '').trim();

/*
 * 跑一場，照 sim.mjs 的 playSeeded（同一顆種子、同一個開局抽法、掛上 acct）。不直接呼叫它，是因為要在 state.log、
 * state.news 每一次換新陣列之前把舊的收起來（季報畫完就清掉；無人值守不輸出畫面），同時記下那一刻 state.lineSeen
 * 的鍵。同一個陣列會被還回去（milestones.mjs 借 state.log 當暫存區），所以每個陣列只收沒收過的那幾則。
 * 先後另外記：log／news 的陣列包一層，每一則推進來那一刻拿一個序號；state.lineSeen 也包一層，鍵被刪掉（pickFresh
 * 的 cycle 清掉那一池）那一刻拿一個序號、記下是哪一池。包法只看不改，遊戲讀寫的是同一份東西、抽亂數不變。
 * 這一份只數句子，不量平衡。回傳 { rows: [{ at, seq, text }], clears: [{ seq, pool }], snaps: [鍵的集合], timeline: [字] }；
 * at 是收起來的那一次，seq 是推進來那一刻的序號。
 */
async function recorded(seed) {
  seedRng(seed);
  const rows = [];
  const snaps = [];
  const clears = [];
  const done = new WeakMap();
  const stamps = new WeakMap();
  let seq = 0;
  /* 包一個 log／news 陣列：往後面加的每一格記下那一刻的序號（包過的陣列被還回來時不重包） */
  const watch = (list) => {
    if (!Array.isArray(list) || stamps.has(list)) return list;
    const marks = [];
    const wrapped = new Proxy(list, {
      set(target, prop, value) {
        if (typeof prop === 'string' && /^[0-9]+$/.test(prop) && Number(prop) >= target.length) marks[Number(prop)] = ++seq;
        return Reflect.set(target, prop, value);
      },
    });
    stamps.set(wrapped, marks);
    return wrapped;
  };
  /* 包 state.lineSeen：鍵被刪掉的那一刻記序號與池名（鍵是「池名:句子」） */
  const watchSeen = (table) => (!table || typeof table !== 'object' ? table : new Proxy(table, {
    deleteProperty(target, key) {
      const name = String(key);
      clears.push({ seq: ++seq, pool: name.slice(0, name.indexOf(':')) });
      return Reflect.deleteProperty(target, key);
    },
  }));
  const take = (list) => {
    const marks = stamps.get(list) || [];
    for (let i = done.get(list) || 0; i < list.length; i++) rows.push({ at: snaps.length - 1, seq: marks[i], text: bare(list[i]) });
    done.set(list, list.length);
  };
  let state;
  try {
    state = newGame(pick(COMPANIES), DIFFS.normal);
    state.acct = {};
    state.acctBase = state.money;
    let seen = watchSeen(state.lineSeen);
    Object.defineProperty(state, 'lineSeen', {
      configurable: true, enumerable: true,
      get: () => seen,
      set: (next) => { seen = watchSeen(next); },
    });
    for (const field of ['log', 'news']) {
      let now = watch(state[field]);
      Object.defineProperty(state, field, {
        configurable: true, enumerable: true,
        get: () => now,
        set: (next) => {
          snaps.push(new Set(Object.keys(state.lineSeen || {})));
          take(now);
          now = watch(next);
        },
      });
    }
    await gameLoop(state);
  } finally { unseedRng(); }
  snaps.push(new Set(Object.keys(state.lineSeen || {})));
  take(state.log);
  take(state.news);
  return { rows, clears, snaps, timeline: state.timeline.map((one) => bare(one.text)) };
}

/* 第 from 次到第 to 次的快照之間，那一池有沒有被清過（有一個鍵在前一張、不在後一張） */
function clearedBetween(snaps, pool, from, to) {
  const prefix = pool + ':';
  for (let j = Math.max(0, from); j < to; j++) {
    for (const key of snaps[j]) if (key.startsWith(prefix) && !snaps[j + 1].has(key)) return true;
  }
  return false;
}

describe('O5 一局裡同一句不重印', () => {
  test('O5 100 場：pickFresh 念過的池子裡同一句印第二次之前，那一池已經整池念過一輪；週期句照 PERIODIC 跳過', async () => {
    /* 週期句的白名單：derive.mjs 的 PERIODIC，池子上帶 periodic */
    assert.ok(Array.isArray(PERIODIC) && PERIODIC.length >= 6, 'derive.mjs 沒有 PERIODIC，或登記的週期池不到六池');
    const periodic = [];
    for (const pool of PERIODIC) {
      assert.equal(pool.periodic, true, '登記進 PERIODIC 的池子上沒有 periodic: true');
      const lines = Array.isArray(pool) ? pool : Object.values(pool).flat();
      assert.ok(lines.length && lines.every((line) => typeof line === 'string' && bare(line)), '週期池裡有空的或不是字串的句子');
      periodic.push(...lines.map(bare));
    }

    const games = [];
    for (let seed = 1; seed <= 100; seed++) games.push({ seed, ...(await recorded(seed)) });

    /* pickFresh 念過的句子（100 場的 lineSeen 合起來）裡、真的印在季報上的那幾句 → 池名 */
    const printed = new Set(games.flatMap((game) => game.rows.map((row) => row.text)));
    const known = new Map();
    for (const game of games) {
      for (const snap of game.snaps) {
        for (const key of snap) {
          const cut = key.indexOf(':');
          const line = bare(key.slice(cut + 1));
          if (line.length >= 4 && !known.has(line) && [...printed].some((text) => text.includes(line))) known.set(line, key.slice(0, cut));
        }
      }
    }
    const lines = [...known.keys()].sort((a, b) => b.length - a.length);
    const poolOf = (text) => lines.find((line) => text.includes(line));
    const isPeriodic = (text) => periodic.some((line) => text.includes(line));
    assert.ok(new Set(known.values()).size >= 6, 'pickFresh 念過、印在季報上的池子不到六池：' + [...new Set(known.values())].join('、'));
    const mixed = periodic.filter((line) => known.has(line));
    assert.deepEqual(mixed, [], '週期池裡的句子也被 pickFresh 念過（週期句不走 pickFresh）');

    const bad = [];
    let cycles = 0;
    let skipped = 0;
    for (const game of games) {
      for (let j = 0; j + 1 < game.snaps.length; j++) {
        for (const key of game.snaps[j]) if (!game.snaps[j + 1].has(key)) { cycles++; break; }
      }
      /* 照推進來的先後走；兩次印之間（序號夾在中間）要有那一池的清除 */
      assert.ok(game.rows.every((row) => Number.isInteger(row.seq)), '種子 ' + game.seed + '：有一則沒有記到推進來的先後，探針壞了');
      const last = new Map();
      const seenPeriodic = new Set();
      for (const row of [...game.rows].sort((a, b) => a.seq - b.seq)) {
        if (isPeriodic(row.text)) {
          if (seenPeriodic.has(row.text)) skipped++;
          seenPeriodic.add(row.text);
          continue;
        }
        const line = poolOf(row.text);
        if (!line) continue;
        const pool = known.get(line);
        if (last.has(line)) {
          const prev = last.get(line);
          const ok = game.clears.some((one) => one.pool === pool && one.seq > prev && one.seq < row.seq);
          if (!ok) bad.push('種子 ' + game.seed + ' · ' + pool + ' · ' + line);
        }
        last.set(line, row.seq);
      }
      /* 時間線：同一句印 n 次，那一池整局至少清過 n − 1 次 */
      const counts = new Map();
      for (const text of game.timeline) {
        if (isPeriodic(text)) continue;
        const line = poolOf(text);
        if (line) counts.set(line, (counts.get(line) || 0) + 1);
      }
      for (const [line, n] of counts) {
        if (n < 2) continue;
        let clears = 0;
        for (let j = 0; j + 1 < game.snaps.length; j++) if (clearedBetween(game.snaps, known.get(line), j, j + 1)) clears++;
        if (clears < n - 1) bad.push('種子 ' + game.seed + ' · 時間線 · ' + known.get(line) + ' · ' + line);
      }
    }
    assert.ok(cycles > 0, '100 場裡沒有一池整池念完過（cycle 沒有被走到）');
    assert.ok(skipped > 0, '100 場裡沒有一句週期句重印（白名單沒有被走到）');
    assert.deepEqual(bad, [], '同一局同一句印了兩次，那一池還沒念完一輪；刻意重播的池子寫 periodic: true' + NL + '  ' + bad.join(NL + '  '));
  });
});

/* ── O6：同一季兩家對手的事故句 ── */

describe('O6 同一季兩家對手出事故', () => {
  test('O6 同一季兩家對手出事故，不印同一句', async () => {
    /* 一池至少兩句，才有「同一季兩家各印一句」這件事；幾句都照那一池實際的句數造局 */
    assert.ok(Array.isArray(RIVAL_INCIDENTS) && RIVAL_INCIDENTS.length >= 2,
      'economy.mjs 該匯出事故那一池 RIVAL_INCIDENTS（至少兩句），實際是 ' + (Array.isArray(RIVAL_INCIDENTS) ? RIVAL_INCIDENTS.length + ' 句' : typeof RIVAL_INCIDENTS));
    const bad = [];
    const blind = [];
    let two = 0;
    let games = 0;
    for (let seed = 1; seed <= 400; seed++) {
      for (let left = 0; left < RIVAL_INCIDENTS.length; left++) {
        const state = await makeState({ cap: 40, united: false });
        state.news = [];
        state.lineSeen = Object.create(null);
        /*
         * 那一池只剩一句沒念：其餘幾句交給 pickFresh 自己念過（at 指那一句、ok 只認那一句，不抽亂數），
         * 念過怎麼記是 pickFresh 的事，這裡不寫它的鍵。這一季第一則一定是剩下那一句，第二則起整池清掉重來
         */
        RIVAL_INCIDENTS.forEach((line, i) => {
          if (i !== left) D.pickFresh(state, 'rivalIncident', RIVAL_INCIDENTS, { at: i, ok: (one) => one === line });
        });
        for (const rival of state.rivals) Object.assign(rival, { alive: true, cap: 60, align: 5, debt: 80 });
        seedRng(seed);
        try { tickRivals(state); } finally { unseedRng(); }
        games++;
        const said = state.news.map((line) => RIVAL_INCIDENTS.findIndex((one) => strip(line).includes(one))).filter((at) => at >= 0);
        if (said.length && said[0] !== left) {
          blind.push('種子 ' + seed + '、只剩第 ' + (left + 1) + ' 句沒念：這一季第一則是第 ' + (said[0] + 1) + ' 句');
        }
        if (said.length >= 2) two++;
        const again = said.filter((at, i) => said.indexOf(at) !== i);
        if (again.length) {
          bad.push('種子 ' + seed + '、只剩第 ' + (left + 1) + ' 句沒念：這一季 ' + said.length + ' 則事故是第 ' +
            said.map((at) => at + 1).join('、') + ' 句，第 ' + [...new Set(again)].map((at) => at + 1).join('、') + ' 句印了兩次：' +
            [...new Set(again)].map((at) => RIVAL_INCIDENTS[at]).join('／'));
        }
      }
    }
    assert.equal(blind.length, 0, '前提沒成立：先念過的那幾句，tickRivals 抽事故時沒有當成念過'
      + '（事故那一池的池名換了，或 tickRivals 不再走 pickFresh），探針造不出「只剩一句沒念」：'
      + blind.length + ' 局，例如 ' + blind.slice(0, 3).join('；'));
    assert.ok(two > 0, games + ' 局裡沒有一局同一季出兩則事故：探針沒走到那一池整池清掉重來的那一刻');
    assert.deepEqual(bad.slice(0, 8), [], '同一季兩家對手出事故該印不同的句子，實際 ' + bad.length + ' 局印了同一句' + NL + '  ' + bad.slice(0, 8).join(NL + '  '));
  });
});
