#!/usr/bin/env node
/*
 * 回聲鏈觸發率檢查： node tools/check-echoes.mjs [場數] [--all]
 *
 * 事件的 b 裡面寫 `chose(state, 'xxx')` 的那些段落（見 src/memory.mjs 的 echo），
 * 只有在「xxx 這個事件先發生過」的場次才讀得到。問題是小事件池有一百多個，
 * 一場只跑得到十六個左右 —— 沒有人盯著的話，那些字會安靜地永遠不出現。
 *
 * 讓它們讀得到的是 after 權重（quarter-events.mjs 的 afterBoost，把目標的權重拉成五倍）。
 * 基準定在 70% 的場次、每場 2 條 —— 那是「還算有在運作」的底線，不是現況：
 * 150 場量出來是 100% / 每場 13.4 條，離基準很遠，所以真的退化會很明顯。
 *
 * 鏈表不是手寫的，是從每個事件的 after 宣告推出來的，所以加內容之後直接重跑。
 *
 * ── 「從未觸發」要跟「很少觸發」分開算 ──
 * 一條鏈 a→b 要成立，前提是 a 先發生。a 本身只有 5% 的場次會出現的話，
 * 這條鏈的上限就是 5%，150 場裡掛零完全正常，那不是錯。
 * 所以這裡算的是**條件觸發率**：只看 a 真的發生過的那些場次，b 有沒有跟上，
 * 再跟「兩件事各自獨立發生」比（期望值的算法見 expect() 那一段）。
 * 印成兩類，只有第一類算失敗：
 *
 *   ✗ 遠低於期望值    預期 5 次以上，實際不到五分之一。這幾乎一定是方向寫反了 ——
 *                     讓晚出場的那個去讀早出場的那個才對。掛零只是它的極端情形；
 *                     偶爾矇到一次的鏈一樣有病，所以這裡看的是比例不是零。
 *   ·  掛零但判不出來  期望值本身不到 5 次。稀有 × 稀有本來就會掛零（board_seat 要
 *                     board <= 58，而 --sim 的貪婪策略幾乎不會讓董事會掉到那裡），
 *                     那不是內容壞了。這種鏈的方向要用 --order 自己看。
 *
 * 判方向最快的辦法不是讀 when，是量實際的出場順序：`--order` 會把每個事件
 * 第一次出現在第幾季的中位數印出來，由早到晚。讓晚的那個去讀早的那個。
 * `--all` 印出每一條鏈的條件觸發率。
 *
 * 跑 150 場約五秒。零相依。
 */
const ARGS = process.argv.slice(2);         // 使用者給的參數：在推 --sim 1 之前取，推進去的那個 1 不是場數
process.argv.push('--sim', '1');            // 讓 select() 走模擬決策、關掉畫面輸出
const B = new URL('../src/', import.meta.url).href;
await import(B + 'registry.mjs');
const { setNoPause } = await import(B + 'core/term.mjs');
const { gameLoop } = await import(B + 'loop.mjs');
const { newGame, COMPANIES, COMPANY_BY_KEY, DIFFS } = await import(B + 'state.mjs');
const { MINOR, CHAINS } = await import(B + 'events/event-pack-1.mjs');
setNoPause(true);

const PAIRS = [];
for (const e of [...MINOR, ...CHAINS]) for (const a of (e.after || [])) PAIRS.push([a, e.id]);
if (!PAIRS.length) { console.log('沒有任何事件宣告 after。'); process.exit(0); }

const N = +(ARGS.find((x) => /^\d+$/.test(x)) || 150);
const MIN_EXP = 5;                           // 預期跟上不到這麼多次，掛零就判不出對錯
const key = (a, b) => a + ' → ' + b;
const hit = Object.fromEntries(PAIRS.map((p) => [key(...p), 0]));
const opp = Object.fromEntries(PAIRS.map((p) => [key(...p), 0]));
const fired = {};
const firstQ = {};                           // 每個事件第一次出場的季，用來判鏈的方向
let anyGames = 0, total = 0;

for (let i = 0; i < N; i++) {
  const state = newGame(COMPANIES[i % COMPANIES.length], Object.values(DIFFS)[i % 4]);
  const log = console.log;
  console.log = () => {};
  try { await gameLoop(state); } catch (e) { console.log = log; console.log('EXCEPTION:', e.stack); process.exit(1); }
  console.log = log;
  let any = 0;
  const seenQ = {};
  for (const e of state.ledger) if (!fired[e.id]) fired[e.id] = 0;
  for (const id of new Set(state.ledger.map((e) => e.id))) fired[id] = (fired[id] || 0) + 1;
  for (const e of state.ledger) if (!(e.id in seenQ)) { seenQ[e.id] = 1; (firstQ[e.id] = firstQ[e.id] || []).push((e.y - 2026) * 4 + e.q); }
  for (const [a, b] of PAIRS) {
    const ia = state.ledger.findIndex((x) => x.id === a);
    if (ia < 0) continue;
    opp[key(a, b)]++;
    const ib = state.ledger.findIndex((x) => x.id === b);
    if (ib > ia) { hit[key(a, b)]++; any++; }
  }
  if (any) anyGames++;
  total += any;
}

const rows = Object.entries(hit).sort((a, b) => b[1] - a[1]);
const tgt = (k) => k.split(' → ')[1];
/* 一條鏈跟得上幾次，才算正常？把它跟「兩件事各自獨立發生」比：
   來源出現過的場次 × 目標自己的出現率 = 期望值。方向對的鏈只會比這個高，
   因為 afterBoost 會把目標的權重拉成五倍。低到剩五分之一以下，就是方向不對。
   期望值本身不到 MIN_EXP 的話，這批數據判不出來 —— 那種鏈用 --order 人眼看。 */
const expect = (k) => opp[k] * ((fired[tgt(k)] || 0) / N);
const sick = (k) => hit[k] < expect(k) * 0.2;
const bad = Object.keys(hit).filter((k) => expect(k) >= MIN_EXP && sick(k));
const unsure = Object.keys(hit).filter((k) => expect(k) < MIN_EXP && !hit[k]);
const pct = Math.round(anyGames / N * 100);
const per = total / N;

/* 印 id 的地方旁邊都印標題，從事件自己的 t 讀。t 是函式的（標題照這一局換字）拿車庫剛開局的那一份狀態畫 */
const fresh = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
const TITLE = Object.fromEntries([...MINOR, ...CHAINS]
  .map((e) => [e.id, typeof e.t === 'function' ? e.t(fresh, {}) : e.t]));
const named = (id) => id + '（' + (TITLE[id] || '小事件與連鎖裡查不到這一則') + '）';
const chain = (k) => k.split(' → ').map(named).join(' → ');

console.log(`回聲鏈 ${PAIRS.length} 條（從 ${new Set(PAIRS.map((p) => p[1])).size} 個事件的 after 推出來），模擬 ${N} 場`);
console.log(`  ${pct >= 70 ? '✓' : '✗'} 至少觸發一條的場次：${anyGames} / ${N}  (${pct}%)　　基準 ≥ 70%`);
console.log(`  ${per >= 2 ? '✓' : '✗'} 平均每場觸發：${per.toFixed(2)} 條　　基準 ≥ 2.0`);
console.log(`  ${bad.length ? '✗' : '✓'} 遠低於期望值：${bad.length} 條　　基準 0`);
const list = (title, arr, note) => {
  if (!arr.length) return;
  console.log('\n  ' + title + note);
  for (const k of arr) {
    console.log(`    ${String(opp[k]).padStart(3)} 場有機會、預期 ${expect(k).toFixed(1)} 次、` +
      `實際 ${hit[k]} 次   ${chain(k)}`);
  }
};
list('遠低於期望值', bad, '（幾乎一定是方向寫反了：讓晚出場的那個去讀早出場的那個）：');
list('掛零但判不出來', unsure, `（預期跟上不到 ${MIN_EXP} 次。稀有 × 稀有本來就會掛零，方向要用 --order 自己看）：`);
if (process.argv.includes('--order')) {
  /* 判鏈的方向靠這個：門檻低不等於先出場。w 小的事件可以晚很多季才輪到。 */
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
  const ids = [...new Set(PAIRS.flat())].filter((id) => firstQ[id]);
  ids.sort((a, b) => med(firstQ[a]) - med(firstQ[b]));
  console.log('\n  實際出場順序（第一次出現在第幾季的中位數，由早到晚）：');
  for (const id of ids) {
    console.log('  第 ' + String(med(firstQ[id])).padStart(2) + ' 季　' +
      String(Math.round(fired[id] / N * 100)).padStart(3) + '% 的場次　' + named(id));
  }
  for (const id of [...new Set(PAIRS.flat())].filter((x) => !firstQ[x])) {
    console.log('  　 —　　  0% 的場次　' + named(id));
  }
}
if (process.argv.includes('--all')) {
  console.log('\n  條件觸發率（來源發生過的場次裡，目標跟上的比例）：');
  for (const [k, v] of rows) {
    const o = opp[k];
    console.log('  ' + String(o ? Math.round(v / o * 100) : 0).padStart(3) + '%　來源發生過 ' +
      String(o).padStart(3) + ' 場、目標跟上 ' + String(v).padStart(3) + ' 場　' + chain(k));
  }
}
process.exit(pct >= 70 && per >= 2 && !bad.length ? 0 : 1);
