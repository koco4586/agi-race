#!/usr/bin/env node
/*
 * 快照： node tools/snapshot.mjs [--accept 鍵… | --init 名字]
 *   作者挑定的字（與掛薪資曲線的那一份名單）逐格記在 test/snapshots/<名字>.tsv：一格一行「鍵<TAB>字」、照鍵排。
 *   每一格從遊戲哪裡取字，寫在同一個資料夾的 <名字>.cells.mjs（取字表：一格一列，鍵與取字的函式；字不寫在那裡）。
 *   有哪幾份、各由哪一支測試比、紅的時候印什麼，在 SNAPS。
 *
 *   不帶旗標        逐份比。畫出來的跟快照不一樣的格，並排印快照的與畫出來的，exit code 1；都一樣 exit code 0
 *   --accept 鍵…    只把點名的那幾格照遊戲收下（取字表拿掉的那一格，點名就從快照刪掉），沒點名的一格都不動。
 *                   點到的鍵有一個不在任何一份的不一樣裡、或那一格畫不到字，一格都不寫，exit code 2；收完還有不一樣的 exit code 1
 *   --init 名字     那一份快照還沒有檔，才照遊戲產第一版；已經有了 exit code 2
 *
 * 沒有整份照遊戲重寫的旗標（--write exit code 2）：整份重寫的話，順手跑一次就把改錯的字收下了。要換哪一格得打出那一格的鍵，
 * 鍵也就是 commit 裡快照檔差異的那一行。一鍵檢查的 --write 不碰快照。旗標打錯 exit code 2。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TAB = String.fromCharCode(9);
const LF = String.fromCharCode(10);
/* 不一樣的格一次最多列幾格 */
const LIST_MAX = 10;

/* 字的那一套說法：快照記的是字、取字表從畫面取字 */
const WORDS = {
  what: '作者挑定的字', unit: '格', mine: '快照的', theirs: '畫出來',
  kinds: {
    changed: '字不一樣',
    blank: '畫不到字',
    unfit: '畫出來的字帶 TAB 或換行，快照放不進一行',
    extra: '快照沒有這一格（取字表多了）',
    gone: '取字表沒有這一格（快照還有）',
  },
  none: { mine: '（沒有）', theirs: '（不畫）' },
};
/* 名單的那一套說法：一項一格，值只寫 wage；取字表有這一格就是那一項掛了 */
const PLACES = {
  what: '掛薪資曲線（wage）的選項', unit: '項', mine: '名單的', theirs: '遊戲裡',
  kinds: {
    changed: '值不一樣',
    blank: '讀不到',
    unfit: '值帶 TAB 或換行，名單放不進一行',
    extra: '多掛了：遊戲裡這一項掛了 wage，名單沒有',
    gone: '少掛了：名單有這一項，遊戲裡這一項沒掛 wage',
  },
  none: { mine: '（名單沒有）', theirs: '（沒掛）' },
};

/*
 * 有哪幾份快照：名字 → 檔（不帶副檔名）、由哪一支測試比（home，test/contract/ 底下的檔名）、紅的時候的說法。
 * 加一份：這裡加一列、寫它的取字表，跑 --init 產第一版
 */
export const SNAPS = {
  'picked-words': { stem: 'test/snapshots/picked-words', home: 'picked-words', say: WORDS },
  'wage-places': { stem: 'test/snapshots/wage-places', home: 'option-cost', say: PLACES },
};

const known = (name) => {
  if (!Object.hasOwn(SNAPS, name)) throw new Error('沒有「' + name + '」這一份快照（tools/snapshot.mjs 的 SNAPS：' + Object.keys(SNAPS).join('、') + '）');
  return SNAPS[name];
};
const byKey = (one, other) => (one < other ? -1 : one > other ? 1 : 0);

/* 由哪一支測試比的那幾份 */
export const snapsOf = (home) => Object.keys(SNAPS).filter((name) => SNAPS[name].home === home);

/* 快照檔讀成 Map（鍵 → 字）；檔還沒有是空的。一行沒有 TAB、同一個鍵兩行，丟錯 */
export function readSnap(name) {
  const file = path.join(ROOT, known(name).stem + '.tsv');
  const map = new Map();
  if (!fs.existsSync(file)) return map;
  fs.readFileSync(file, 'utf8').split(LF).forEach((row, i) => {
    if (!row) return;
    const at = row.indexOf(TAB);
    if (at < 0) throw new Error(known(name).stem + '.tsv 第 ' + (i + 1) + ' 行沒有 TAB：鍵與字要用一個 TAB 分開');
    const key = row.slice(0, at);
    if (map.has(key)) throw new Error(known(name).stem + '.tsv 第 ' + (i + 1) + ' 行：鍵「' + key + '」出現兩次');
    map.set(key, row.slice(at + 1));
  });
  return map;
}

/* Map 照鍵排寫成快照檔的內容 */
function format(map) {
  return [...map.keys()].sort(byKey).map((key) => key + TAB + map.get(key) + LF).join('');
}

/*
 * 照取字表畫一次：回傳 Map（鍵 → 字；取字的函式丟錯或回傳的不是字串，值是 { fail: 為什麼 }）。
 * keys 給了就只畫那幾格。取字表同一個鍵兩列、鍵帶 TAB 或換行，丟錯
 */
export async function draw(name, keys) {
  const { CELLS } = await import(pathToFileURL(path.join(ROOT, known(name).stem + '.cells.mjs')).href);
  const map = new Map();
  for (const [key, fn] of CELLS) {
    if (map.has(key)) throw new Error('取字表「' + name + '」有兩列同一個鍵：' + key);
    if (key.includes(TAB) || key.includes(LF)) throw new Error('取字表「' + name + '」的鍵帶 TAB 或換行：' + JSON.stringify(key));
    if (keys && !keys.includes(key)) { map.set(key, null); continue; }
    try {
      const text = await fn();
      map.set(key, typeof text === 'string' ? text : { fail: '取字的函式回傳的不是字串（' + typeof text + '）' });
    } catch (err) {
      map.set(key, { fail: String(err && err.message ? err.message : err).split(LF)[0] });
    }
  }
  if (keys) for (const key of [...map.keys()]) if (map.get(key) === null) map.delete(key);
  return map;
}

/* 快照與畫出來的逐格比：回傳 [{ key, kind, was, now }]，照鍵排；kind 是 changed、blank、unfit、extra、gone */
export function compare(snap, drawn) {
  const out = [];
  for (const key of [...new Set([...snap.keys(), ...drawn.keys()])].sort(byKey)) {
    const was = snap.get(key);
    const now = drawn.get(key);
    if (!drawn.has(key)) out.push({ key, kind: 'gone', was, now: undefined });
    else if (typeof now !== 'string') out.push({ key, kind: 'blank', was, now: '（' + now.fail + '）' });
    else if (now.includes(TAB) || now.includes(LF)) out.push({ key, kind: 'unfit', was, now: JSON.stringify(now) });
    else if (!snap.has(key)) out.push({ key, kind: 'extra', was: undefined, now });
    else if (now !== was) out.push({ key, kind: 'changed', was, now });
  }
  return out;
}

/*
 * 紅的時候印的字：第一行寫哪一份、幾格、第一格是哪一格與哪裡不對；不只一種不對的，第二行寫各幾格；
 * 再一格三行並排印快照的與畫出來的，最多列 LIST_MAX 格
 */
export function explain(name, diffs) {
  const { say } = known(name);
  const u = say.unit;
  if (!diffs.length) return [];
  const lines = ['快照「' + name + '」（' + say.what + '）有 ' + diffs.length + ' ' + u + '跟遊戲不一樣，第一' + u + '是「'
    + diffs[0].key + '」：' + say.kinds[diffs[0].kind]];
  const kinds = new Map();
  for (const d of diffs) kinds.set(d.kind, (kinds.get(d.kind) || 0) + 1);
  if (kinds.size > 1) lines.push('  哪裡不對：' + [...kinds].map(([kind, n]) => say.kinds[kind] + ' ' + n + ' ' + u).join('、'));
  for (const d of diffs.slice(0, LIST_MAX)) {
    lines.push('  ' + d.key + '：' + say.kinds[d.kind],
      '    ' + say.mine + '：' + (d.was === undefined ? say.none.mine : d.was),
      '    ' + say.theirs + '：' + (d.now === undefined ? say.none.theirs : d.now));
  }
  if (diffs.length > LIST_MAX) lines.push('  …另 ' + (diffs.length - LIST_MAX) + ' ' + u);
  return lines;
}

/* 一份快照比一次：不一樣的那幾格（測試叫這一支） */
export async function check(name) {
  return compare(readSnap(name), await draw(name));
}

const USAGE = '用法：node tools/snapshot.mjs [--accept 鍵… | --init 名字]（不帶旗標只比；這一支不整份重寫，要收下哪幾格就點名）';

async function main(args) {
  const flags = args.filter((arg) => arg.startsWith('--'));
  if (flags.includes('--write')) {
    console.log('這一支不整份照遊戲重寫：要收下哪幾格，就 --accept 點那幾格的鍵（node tools/snapshot.mjs 先看是哪幾格）');
    return 2;
  }
  if (flags.length > 1 || flags.some((flag) => flag !== '--accept' && flag !== '--init') || (!flags.length && args.length)) {
    console.log(USAGE);
    return 2;
  }
  const rest = args.filter((arg) => !arg.startsWith('--'));

  if (flags[0] === '--init') {
    const name = rest[0];
    if (rest.length !== 1 || !Object.hasOwn(SNAPS, name)) {
      console.log('--init 要接一份快照的名字（' + Object.keys(SNAPS).join('、') + '）');
      return 2;
    }
    const file = path.join(ROOT, SNAPS[name].stem + '.tsv');
    if (fs.existsSync(file)) {
      console.log('快照「' + name + '」已經有了：--init 只產第一版，之後要收下哪幾格就 --accept 點名');
      return 2;
    }
    const drawn = await draw(name);
    const diffs = compare(new Map(), drawn);
    const next = new Map(diffs.filter((d) => d.kind === 'extra').map((d) => [d.key, d.now]));
    fs.writeFileSync(file, format(next));
    const left = diffs.filter((d) => d.kind !== 'extra');
    console.log('快照「' + name + '」第一版：' + next.size + ' ' + SNAPS[name].say.unit + '；沒寫的 ' + left.length + ' '
      + SNAPS[name].say.unit + (left.length ? '：' : ''));
    for (const d of left) console.log('  ' + d.key + '：' + SNAPS[name].say.kinds[d.kind] + ' ' + d.now);
    return left.length ? 1 : 0;
  }

  if (flags[0] === '--accept') {
    if (!rest.length) { console.log('--accept 要接至少一格的鍵'); return 2; }
    const snaps = new Map();
    const diffsOf = new Map();
    for (const name of Object.keys(SNAPS)) {
      snaps.set(name, readSnap(name));
      diffsOf.set(name, compare(snaps.get(name), await draw(name)));
    }
    /* 每一個鍵先核過：恰好在一份快照的不一樣裡、畫得到字；有一個不對，一格都不寫 */
    const plan = [];
    for (const key of rest) {
      const owners = Object.keys(SNAPS).flatMap((name) => diffsOf.get(name).filter((d) => d.key === key).map((d) => ({ name, d })));
      if (owners.length !== 1) {
        console.log('「' + key + '」' + (owners.length ? '在 ' + owners.length + ' 份快照裡都不一樣，分不出要收哪一份'
          : '不在任何一份快照的不一樣裡（跟遊戲一樣，或鍵打錯了）') + '：一格都沒收');
        return 2;
      }
      const { name, d } = owners[0];
      if (d.kind === 'blank' || d.kind === 'unfit') {
        console.log('「' + key + '」' + SNAPS[name].say.kinds[d.kind] + '：先修遊戲或取字表，收不下來；一格都沒收');
        return 2;
      }
      plan.push({ name, d });
    }
    for (const { name, d } of plan) {
      const snap = snaps.get(name);
      if (d.kind === 'gone') snap.delete(d.key);
      else snap.set(d.key, d.now);
      const { say } = SNAPS[name];
      console.log('收下「' + name + '」的「' + d.key + '」：' + (d.was === undefined ? say.none.mine : d.was) + ' → '
        + (d.now === undefined ? say.none.theirs : d.now));
    }
    for (const name of new Set(plan.map(({ name }) => name))) fs.writeFileSync(path.join(ROOT, SNAPS[name].stem + '.tsv'), format(snaps.get(name)));
    let left = 0;
    for (const name of Object.keys(SNAPS)) left += (await check(name)).length;
    console.log('收下 ' + plan.length + ' 格；收完還有 ' + left + ' 格跟遊戲不一樣');
    return left ? 1 : 0;
  }

  let bad = 0;
  for (const name of Object.keys(SNAPS)) {
    const diffs = await check(name);
    if (diffs.length) { bad++; for (const line of explain(name, diffs)) console.log(line); } else {
      console.log('快照「' + name + '」' + readSnap(name).size + ' ' + SNAPS[name].say.unit + '，都跟遊戲一樣');
    }
  }
  return bad ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
