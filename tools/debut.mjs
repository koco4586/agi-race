#!/usr/bin/env node
/*
 * 說明梯子的登場 cap： node tools/debut.mjs [--json]
 *   一鍵檢查完整那一次的「慢的區塊」那一項跑它（--json），量到的交給 tools/doc-blocks.mjs，
 *   產 ADDING-CONTENT.md『行動與說明梯子』那一張表（gen:debut）。不帶旗標印給人看。約 15 秒。
 *
 * 能力軸上的說明梯子從它登場的那一級寫起（第一層 = 登場的那一級，content.test.mjs 檢查）。這一支量登場那一刻
 * 玩家的能力，給判第一層該落在哪一級的人看：第一層取中位數落在的那一級，p10 落在更低一級的照 p10。
 * 量的是 ACTIONS 裡說明梯子掛在能力軸上的每一項（tag.axis 是 cap）：
 *
 *   掛 unlock 的    種子 1~200（test/helpers.mjs 的 playSeeded，跟 tools/balance.mjs 同一批場次）。registry.mjs 載入之後，
 *                   把每一項的 unlock 在這一支的行程裡包一層（回傳值照原本、不抽亂數），記每一場它第一次回真那一刻的
 *                   state.cap。沒走到的場不算進分位數，另記幾場走到。沒有 unlock 的是開局就在。
 *   第二種形狀      second.when 成立時換上的那一條。自動玩家本來不按協定，所以量這一列的子行程載入 src/loop.mjs 時，
 *                   在 autoChoice 裡 REG=1 那兩行（ANCHOR）之後插一段（ADD）：沒簽過、state.worldLevel 到 2、錢夠協定價碼
 *                   三倍就按協定，按不到往下走。插的只在那幾個子行程拿到的原始碼裡（node:module 的 registerHooks），
 *                   不寫檔，別的行程跑的遊戲不受影響。種子 1~900，記 state.treatyCap（actions.mjs 的 treatySign 記的：
 *                   第一次簽成那一刻的能力）。
 *   分位數          線性內插、取兩位。
 *
 * 量不到就不印表：stderr 一行寫為什麼、exit code 1。量不到是這幾種：
 *   src/loop.mjs 裡 ANCHOR 那兩行不是恰好一次（改了一個字、換了折行的位置也算）：印出是哪兩行、出現幾次
 *   第二種形狀那 900 場一場都沒簽成：插的那一段沒生效
 *   子行程跑的種子跟該跑的對不上、exit code 不是 0、或印的不是那一份 JSON
 * 分四個子行程同時跑（這一支叫自己帶 --part）：插那一段的掛鉤要在載入 src/ 之前掛，跟包 unlock 的不能同一個行程；
 * 第二種形狀那 900 場切成三段。子行程不帶 GOOD、REG、SAFE、TGT、TRACE（模擬玩家的開關），跑的是跟平衡三段同一批遊戲。
 */
import { spawn } from 'node:child_process';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TextDecoder } from 'node:util';

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), '..');
const LF = String.fromCharCode(10);
const UNLOCK = { from: 1, games: 200 };
const SECOND = [{ from: 1, games: 300 }, { from: 301, games: 300 }, { from: 601, games: 300 }];
const DROP = ['GOOD', 'REG', 'SAFE', 'TGT', 'TRACE'];
const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !DROP.includes(key.toUpperCase())));

/* 插進 autoChoice 的那一段，與插在哪兩行之後（src/loop.mjs 裡那兩行的字，連行尾） */
const ANCHOR = "  if (process.env.REG === '1' && state.reg < 82 && state.appealCooldown <= 0 && state.board > 52)" + LF
  + "    return want('appeal') || av[0];" + LF;
const ADD = [
  '  if (state.worldLevel >= 2 && !state.treatySigned) {',
  "    const ta = ACTIONS.find((x) => x.id === 'treaty');",
  '    if (state.money >= 3 * costOf(state, ta)) {',
  "      const t = want('treaty');",
  '      if (t) return t;',
  '    }',
  '  }',
].join(LF) + LF;

const r2 = (x) => Number(x.toFixed(2));
function quantile(values, p) {
  const sorted = values.slice().sort((a, b) => a - b);
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  return r2(sorted[lo] + (sorted[Math.ceil(pos)] - sorted[lo]) * (pos - lo));
}
const three = (values) => (values.length ? [0.1, 0.5, 0.9].map((p) => quantile(values, p)) : null);
/* 條件的字：箭頭函式的本體，(state) => 拿掉 */
const whenText = (fn) => String(fn).replace(/^\(?\s*state\s*\)?\s*=>\s*/, '').replace(/\s+/g, ' ').trim();

/* 第二種形狀那幾個子行程：載入 src/loop.mjs 時在 ANCHOR 之後插 ADD；ANCHOR 不是恰好一次就丟錯，印出是哪兩行 */
function hookLoop() {
  registerHooks({
    load(url, context, nextLoad) {
      const r = nextLoad(url, context);
      if (!url.endsWith('/src/loop.mjs')) return r;
      const src = typeof r.source === 'string' ? r.source : new TextDecoder().decode(r.source);
      const n = src.split(ANCHOR).length - 1;
      if (n !== 1) {
        throw new Error('src/loop.mjs 裡 autoChoice 的這兩行出現 ' + n + ' 次（該恰好 1 次），量不到第二種形狀：'
          + ANCHOR.trim().split(LF).join(' ⏎ ') + '（⏎ 是換行；tools/debut.mjs 的 ANCHOR 比對的就是這兩行的字：那兩行改了，ANCHOR 跟著改）');
      }
      return { ...r, source: src.replace(ANCHOR, () => ANCHOR + ADD), shortCircuit: true };
    },
  });
}

/* 子行程那一半：一段量完印一份 JSON */
async function part(which, from, games) {
  if (which === 'second') hookLoop();
  const H = await import(pathToFileURL(path.join(ROOT, 'test', 'helpers.mjs')).href);
  H.enableAuto();
  await H.load('registry.mjs');
  const { ACTIONS } = await H.load('actions.mjs');
  const { levelOf } = await H.load('core/levels.mjs');
  const onCap = (tag) => typeof tag === 'function' && tag.axis === 'cap' && Array.isArray(tag.tiers) && tag.tiers.length;
  const tierOf = (tag) => levelOf(Math.min(...tag.tiers));
  const acts = ACTIONS.filter((a) => onCap(a.tag));
  const seeds = [];
  if (which === 'second') {
    const shapes = acts.filter((a) => a.second && onCap(a.second.tag));
    const caps = [];
    for (let seed = from; seed < from + games; seed++) {
      const { s } = await H.playSeeded(seed);
      seeds.push(seed);
      if (s.treatySigned) caps.push(s.treatyCap);
    }
    return { seeds, rows: shapes.map((a) => ({ id: a.id + ':second', label: a.second.label, when: whenText(a.second.when),
      tier: tierOf(a.second.tag), caps })) };
  }
  const first = new WeakMap();
  const when = Object.create(null);
  for (const a of acts) {
    if (typeof a.unlock !== 'function') continue;
    const orig = a.unlock;
    when[a.id] = whenText(orig);
    a.unlock = (state, ...rest) => {
      const ok = orig(state, ...rest);
      if (ok && state && typeof state === 'object') {
        const rec = first.get(state) || Object.create(null);
        if (!(a.id in rec)) rec[a.id] = state.cap;
        first.set(state, rec);
      }
      return ok;
    };
  }
  const caps = Object.fromEntries(acts.map((a) => [a.id, []]));
  for (let seed = from; seed < from + games; seed++) {
    const { s } = await H.playSeeded(seed);
    seeds.push(seed);
    const rec = first.get(s) || {};
    for (const id of Object.keys(rec)) caps[id].push(rec[id]);
  }
  return { seeds, atStart: acts.filter((a) => typeof a.unlock !== 'function').map((a) => ({ id: a.id, label: a.label, tier: tierOf(a.tag) })),
    rows: acts.filter((a) => typeof a.unlock === 'function').map((a) => ({ id: a.id, label: a.label, when: when[a.id],
      tier: tierOf(a.tag), caps: caps[a.id] })) };
}

/* 這一支那一半：開子行程、核場次、併成一份 */
function child(which, { from, games }) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [SELF, '--part', which, String(from), String(games)], { cwd: ROOT, env: ENV });
    let out = '';
    let err = '';
    p.stdout.on('data', (chunk) => { out += chunk; });
    p.stderr.on('data', (chunk) => { err += chunk; });
    p.on('close', (code) => ok({ which, from, games, code, out, err }));
  });
}
function parsed(run) {
  const where = (run.which === 'second' ? '第二種形狀' : '掛 unlock 的') + '（種子 ' + run.from + '~' + (run.from + run.games - 1) + '）';
  if (run.code !== 0) {
    throw new Error(where + '那個子行程 exit code ' + run.code + '：' + ((run.err || run.out).trim().split(LF).pop() || '沒有印東西'));
  }
  let res;
  try { res = JSON.parse(run.out); } catch { throw new Error(where + '那個子行程印的不是那一份 JSON'); }
  const want = Array.from({ length: run.games }, (_, i) => run.from + i).join(',');
  if (!Array.isArray(res.seeds) || res.seeds.join(',') !== want) throw new Error(where + '那個子行程跑的種子跟該跑的對不上');
  return res;
}
async function measure() {
  const runs = await Promise.all([child('unlock', UNLOCK), ...SECOND.map((one) => child('second', one))]);
  const [unlock, ...seconds] = runs.map(parsed);
  const row = (one, games) => ({ id: one.id, label: one.label, when: one.when, tier: one.tier, games, reached: one.caps.length,
    p: three(one.caps) });
  const merged = seconds[0].rows.map((one, i) => ({ ...one, caps: seconds.flatMap((seg) => seg.rows[i].caps) }));
  const secondGames = SECOND.reduce((sum, one) => sum + one.games, 0);
  if (!merged.length) throw new Error('ACTIONS 裡沒有一項有掛在能力軸上的第二種形狀：第二種形狀那一列量不到');
  /* 一場都沒簽成：插的那一段沒生效（自動玩家本來就不按協定），不是量到 0 */
  const none = merged.filter((one) => !one.caps.length).map((one) => one.label);
  if (none.length) throw new Error(none.join('、') + ' 在 ' + secondGames + ' 場裡一場都沒走到：插進 autoChoice 的那一段沒生效');
  return { atStart: unlock.atStart, rows: [...unlock.rows.map((one) => row(one, UNLOCK.games)),
    ...merged.map((one) => row(one, secondGames))] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  const args = process.argv.slice(2);
  if (args[0] === '--part') {
    try {
      process.stdout.write(JSON.stringify(await part(args[1], Number(args[2]), Number(args[3]))) + LF);
    } catch (err) {
      console.error(String(err && err.message ? err.message : err).split(LF)[0]);
      process.exitCode = 1;
    }
  } else if (args.length > 1 || (args.length === 1 && args[0] !== '--json')) {
    console.log('用法：node tools/debut.mjs [--json]');
    process.exitCode = 2;
  } else {
    try {
      const res = await measure();
      if (args[0] === '--json') console.log(JSON.stringify(res, null, 2));
      else {
        console.log('開局就在：' + res.atStart.map((one) => one.label).join('、'));
        for (const one of res.rows) {
          console.log('L' + one.tier + '  ' + one.label + '（' + one.when + '）  '
            + (one.p ? one.p.join(' · ') : '沒有一場走到') + '  ' + one.reached + '/' + one.games + ' 場');
        }
      }
    } catch (err) {
      console.error('量不到說明梯子的登場 cap：' + String(err && err.message ? err.message : err));
      process.exitCode = 1;
    }
  }
}
