#!/usr/bin/env node
/*
 * 傳奇人物的可達性檢查： node tools/check-legends.mjs [每種玩法的場數] [--seed N] [--all]
 *
 * 每一位傳奇都是一整頁手寫的內容（24~56 行）。一位的頁面沒有人讀得到，
 * 就等於那幾百字白寫了 —— 而且不會有任何錯誤訊息。
 *
 * legends.mjs 的 checkOtherLegends 抽池子的那一批，門檻寫成 needs（敘事前提）＋ want（親和度）：
 * needs 只放講不通就不能來的前提，其餘寫成梯度。彩虹級的 jdean 走 cond、Reid 走
 * reid.mjs 的 virtueScore，不在這一批。
 *
 * 這支腳本跑三種玩法，確認每一位至少在其中一種裡出現得了：
 *
 *   預設     loop.mjs 的貪婪策略（大部分人會這樣玩）
 *   REG=1    監管路線：只要能呼籲就呼籲
 *   GOOD=1   聖人路線：每一個事件都選標了 good 的那一個
 *
 * 三種玩法都是 0% 才算失敗 —— 只在一種玩法出現得了是正常的，
 * 那正是「不同的打法會召來不同的人」。
 *
 * 帶 --seed N：第 i 場開打之前先 seedRng(N + i)，同一個 N 每次跑的是同一批場次（一鍵檢查 tools/check.mjs 帶這個）；
 * 不帶就不固定種子，每次跑的是另一批。
 *
 * 三種玩法各 120 場約十秒。零相依。
 */
const ARGS = process.argv.slice(2);   // 使用者給的參數：在推 --sim 1 之前取，推進去的那個 1 不是場數
process.argv.push('--sim', '1');
const SEED_AT = ARGS.indexOf('--seed');
const SEED = SEED_AT >= 0 ? parseInt(ARGS[SEED_AT + 1], 10) : null;
if (SEED_AT >= 0 && !Number.isFinite(SEED)) { console.log('--seed 後面要接一個整數'); process.exit(2); }
const B = new URL('../src/', import.meta.url).href;
await import(B + 'registry.mjs');
const { seedRng } = await import(B + 'core/util.mjs');
const { setNoPause } = await import(B + 'core/term.mjs');
const { gameLoop } = await import(B + 'loop.mjs');
const { newGame, COMPANIES, DIFFS } = await import(B + 'state.mjs');
const { LEGENDS } = await import(B + 'legends/legends.mjs');
const { REID } = await import(B + 'storylines/reid.mjs');
setNoPause(true);

const N = +(ARGS.find((x, i) => /^\d+$/.test(x) && (SEED_AT < 0 || i !== SEED_AT + 1)) || 120);
const WAYS = [['預設', {}], ['REG=1', { REG: '1' }], ['GOOD=1', { GOOD: '1' }]];
const ids = [...LEGENDS.map((l) => l.id), REID.id];
const hit = {};
const per = {};
const total = {};

for (const [name, env] of WAYS) {
  for (const k of Object.keys(env)) process.env[k] = env[k];
  const cnt = {};
  let sum = 0;
  for (let i = 0; i < N; i++) {
    if (SEED !== null) seedRng(SEED + i);
    const state = newGame(COMPANIES[i % COMPANIES.length], Object.values(DIFFS)[i % 4]);
    const log = console.log;
    console.log = () => {};
    try { await gameLoop(state); } catch (e) { console.log = log; console.log('EXCEPTION:', e.stack); process.exit(1); }
    console.log = log;
    const got = [...Object.keys(state.legends || {}), ...(state.reid ? ['reid'] : [])];
    for (const id of got) { cnt[id] = (cnt[id] || 0) + 1; hit[id] = (hit[id] || 0) + 1; }
    sum += got.length;
  }
  per[name] = cnt;
  total[name] = sum / N;
  for (const k of Object.keys(env)) delete process.env[k];
}

const dead = ids.filter((id) => !hit[id]);
const pct = (name, id) => Math.round(((per[name][id] || 0) / N) * 100);

console.log(`傳奇 ${ids.length} 位，每種玩法 ${N} 場`);
console.log((SEED === null ? '不固定種子' : '種子：第 i 場用 ' + SEED + ' + i') + '\n');
console.log('              ' + WAYS.map(([n]) => n.padStart(7)).join('') + '     最高');
const rows = ids.map((id) => ({ id, best: Math.max(...WAYS.map(([n]) => pct(n, id))) }))
  .sort((a, b) => b.best - a.best);
for (const r of rows) {
  console.log('  ' + r.id.padEnd(12) +
    WAYS.map(([n]) => (pct(n, r.id) + '%').padStart(7)).join('') +
    '   ' + (r.best ? '✓' : '✗ 三種玩法都到不了'));
}
console.log('');
for (const [n] of WAYS) console.log('  ' + n.padEnd(8) + '每場平均 ' + total[n].toFixed(2) + ' 位');
console.log('');
console.log('  ' + (dead.length ? '✗' : '✓') + ' 三種玩法都掛零的：' + dead.length + ' 位　　基準 0' +
  (dead.length ? '　' + dead.join('、') : ''));
const avg = WAYS.reduce((a, [n]) => a + total[n], 0) / WAYS.length;
const ok2 = avg >= 2.5 && avg <= 4.2;
console.log('  ' + (ok2 ? '✓' : '✗') + ' 三種玩法的平均人數：' + avg.toFixed(2) + '　　基準 2.5 ~ 4.2');

if (process.argv.includes('--all')) {
  console.log('\n  needs / want：');
  for (const L of [...LEGENDS, REID]) {
    console.log('    ' + L.id.padEnd(12) +
      (L.always ? '彩虹級' : (L.needs ? '有前提' : '無前提')) +
      (L.want ? '　want ✓' : (L.cond ? '　（還在用 cond）' : '　—')));
  }
}
process.exit(!dead.length && ok2 ? 0 : 1);
