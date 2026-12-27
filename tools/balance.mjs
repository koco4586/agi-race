/*
 * 平衡基準：固定種子跑一批，印出十個數字（六項統計 + 四個結局的佔比）。
 *
 * 這支是**儀器**，不是測試。它不判斷好壞，只給你一組可以逐位元比對的數字。
 *
 * 用途是驗「這次改動有沒有動到行為」：
 *   純改名、純搬家、純文案改寫 → 十個數字必須完全相同，差一位就是改到了別的東西
 *   改門檻、加內容              → 數字會動，把新的記下來當下一次的基準
 *
 * 跟 test/regression/balance.test.mjs 的差別：那條測試守的是「落在設計區間內」，
 * 區間有寬度，所以它擋得住「壞掉」但擋不住「悄悄漂了 0.3%」。這支給的是精確值。
 *
 *   node tools/balance.mjs                  300 場，種子 1 起
 *   node tools/balance.mjs --n 300 --seed 1 同上，寫明
 *   node tools/balance.mjs --json           機器可讀，拿去 diff
 *
 * 一段 300 場約 7 秒。
 */
const HELPERS = new URL('../test/helpers.mjs', import.meta.url).href;

const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : dflt;
};
const N = arg('n', 300);
const FROM = arg('seed', 1);
const JSON_OUT = process.argv.includes('--json');

/*
 * enableAuto() 要在任何東西碰到 util.mjs 之前跑 —— 那個模組的 AUTO
 * 是載入那一刻凍結的常數。頂層 import 它會讓這支工具把整個遊戲畫出來。
 */
const H = await import(HELPERS);
H.enableAuto();
const { displayWidth } = await H.load('core/util.mjs');
const batch = await H.playBatch(N, FROM);

/* 傳奇的數量：state.legends 是一個物件，而那位隱藏人物另外算。 */
const legendCount = (state) => Object.keys(state.legends || {}).length + (state.reid ? 1 : 0);

const NUMBERS = [
  ['季數', () => batch.avg((state) => state.qTotal || 0)],
  ['緊繃%', () => batch.tightPct],
  ['付不出訓練%', () => batch.brokePct],
  ['終局能力', () => batch.avg((state) => state.cap)],
  ['終局對齊', () => batch.avg((state) => state.align)],
  ['傳奇', () => batch.avg(legendCount)],
];

const ENDINGS = ['UNITED', 'RIVAL_DOOM', 'ALIGNED', 'BANKRUPT'];
const { ENDINGS: ENDING_PAGES } = await H.load('endings.mjs');   // 印給人看的那一份在鍵旁邊印標題；--json 只有鍵

/* 中文標籤一個字佔兩欄，.padEnd() 數的是字數，排不齊。 */
const pad = (s, w) => s + ' '.repeat(Math.max(0, w - displayWidth(s)));

if (JSON_OUT) {
  const out = { n: batch.n, seed: FROM };
  for (const [label, fn] of NUMBERS) out[label] = Number(fn().toFixed(2));
  for (const key of ENDINGS) out[key] = Number(batch.pct(key).toFixed(2));
  console.log(JSON.stringify(out, null, 2));
} else {
  console.log('固定種子 ' + FROM + ' ~ ' + (FROM + N - 1) + '，' + batch.n + ' 場');
  console.log('─'.repeat(58));
  for (const [label, fn] of NUMBERS) {
    console.log('  ' + pad(label, 14) + fn().toFixed(2).padStart(8));
  }
  console.log('');
  const row = (key) => '  ' + pad(key, 14) + batch.pct(key).toFixed(2).padStart(8) + '%   ' + ENDING_PAGES[key].title;
  for (const key of ENDINGS) console.log(row(key));
  /* 沒列在上面的結局也印出來 —— 新的結局加進來時不該安靜消失。 */
  const others = Object.keys(batch.tally).filter((k) => !ENDINGS.includes(k)).sort();
  if (others.length) {
    console.log('');
    console.log('  其餘：');
    for (const key of others) console.log(row(key));
  }
}
