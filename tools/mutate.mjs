/*
 * 用法：node tools/mutate.mjs <副本路徑>
 * 突變測試：故意把程式改壞，看測試會不會失敗。
 *
 * 測試的名字寫它檢查某件事。這裡把那件事弄壞，如果測試還是全綠，
 * 那條測試就是假的 —— 那件事其實沒有測試檢查。
 *
 * 十八筆，每一筆跑一次整套測試，全部約二十六分鐘。它會真的改寫那個路徑底下的檔案、跑完再寫回去，
 * 中途被打斷的話被改的那個檔留在突變的樣子 —— 所以給一份副本（git archive HEAD 解開，
 * 再放進要驗的改動），不要給工作中的 repo。
 *
 * 跑測試時帶 AGI_MUTATING=1：test/contract/mutate-anchors.test.mjs 檢查的就是每一筆 from 找不找得到，
 * 突變中一定紅，它看到這個變數就跳過。
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.argv[2];

/* 每一筆：這個破壞代表「遊戲裡什麼東西壞了」，以及要動哪個檔的哪一段 */
const MUTATIONS = [
  { name: '公信力不再因為事故扣分',
    claim: '誠實公開的折抵、以及事故會壓低公信力',
    file: 'src/derive.mjs',
    from: 'Math.max(0, state.incidents - (state.openReports || 0) - ms) * 4',
    to: 'Math.max(0, state.incidents - (state.openReports || 0) - ms) * 0' },

  { name: '金額一律印成百萬（$3.6B 變 $3600M）',
    claim: '任何會印金額的畫面都要走 usd()',
    file: 'src/core/util.mjs',
    from: 'export const usd',
    to: 'export const usdOrig' },

  { name: '折行失效，長句子不再切開',
    claim: '沒有任何一行超過版面寬度',
    file: 'src/core/util.mjs',
    from: 'export function wrap(',
    to: 'export function wrap(t0, w0) { return [t0]; }\nexport function wrapOrig(' },

  { name: '行動選單不再隱藏未解鎖的項目',
    claim: '選單隨能力分級長出來',
    file: 'src/actions.mjs',
    from: 'ACTIONS.filter((action) => !action.unlock || action.unlock(state))',
    to: 'ACTIONS.slice()' },

  { name: '公司地位把現金項加回去',
    claim: '地位只看能力、信任、人才',
    file: 'src/opinion.mjs',
    from: 'state.cap * 0.96',
    to: 'state.cap * 0.96 + Math.min(40, Math.max(0, state.money) * 0.05)' },

  { name: '能力等級算錯一級',
    claim: '等級梯子與各系統的門檻對得上',
    file: 'src/core/levels.mjs',
    from: 'Math.floor',
    to: 'Math.ceil' },

  { name: '安全債不再累積',
    claim: '安全債決定結局、而且顯示在儀表板上',
    file: 'src/derive.mjs',
    from: 'export function recomputeRisk',
    to: 'export function recomputeRisk(state) { state.debt = 0; return recomputeRiskOrig(state); }\nexport function recomputeRiskOrig' },

  { name: '--sim 回到不固定種子',
    claim: '同一組種子跑出同一批場次',
    file: 'src/sim.mjs',
    from: 'seedRng(seed);',
    to: 'seedRng(Date.now());' },

  { name: '破產要連欠二十季',
    claim: '連兩季資金低於負一次訓練費就破產',
    file: 'src/endings.mjs',
    from: "if (state.brokeQ >= 2 && taipeiPhaseOf(state) !== 2) return ['BANKRUPT'];",
    to: "if (state.brokeQ >= 20 && taipeiPhaseOf(state) !== 2) return ['BANKRUPT'];" },

  { name: 'ALIGNED 的就緒度門檻掉一位',
    claim: '抵達 AGI 之後就緒度與安全債排出四階',
    file: 'src/endings.mjs',
    from: 'rd >= 0.82',
    to: 'rd >= 0.082' },

  { name: '自主研究不再累積安全債',
    claim: '自主研究每季加能力也加安全債',
    file: 'src/economy.mjs',
    from: 'state.debt += 1.2;',
    to: 'state.debt += 0;' },

  { name: '監管的產業反推弱十倍',
    claim: '監管越重，每季退得越多',
    file: 'src/economy.mjs',
    from: 'Math.pow(state.reg / 100, 2) * 8',
    to: 'Math.pow(state.reg / 100, 2) * 0.8' },

  { name: '對手的安全債幾乎不算風險',
    claim: '對手的風險跟著它的安全債走',
    file: 'src/economy.mjs',
    from: 'r.debt * 0.8',
    to: 'r.debt * 0.08' },

  { name: '玩家的事故機率少一位',
    claim: '風險越高越容易出事故',
    file: 'src/economy.mjs',
    from: 'Math.pow(state.risk / 100, 1.7) * 0.42',
    to: 'Math.pow(state.risk / 100, 1.7) * 0.042' },

  { name: '安全鏈的對齊投入權重少一位',
    claim: '對齊研究與紅隊演練推得動安全鏈',
    file: 'src/safety.mjs',
    from: '(state.alignInvest || 0) * 2',
    to: '(state.alignInvest || 0) * 0.2' },

  { name: '側寫的靜默地帶放大十倍',
    claim: '側寫改寫變化量，差距太小才不吵',
    file: 'src/memory.mjs',
    from: 'Math.abs(nd - shift) < 0.6',
    to: 'Math.abs(nd - shift) < 6' },

  { name: '遊說一按就丟例外',
    claim: '每一個行動按下去都跑得完',
    file: 'src/actions.mjs',
    from: 'pay(state, 11);',
    to: "pay(state, 11); throw new Error('mutant: lobby');" },

  { name: 'unseedRng 什麼都不做',
    claim: '解除種子之後 rand() 回到 Math.random',
    file: 'src/core/util.mjs',
    from: 'export const unseedRng = () => { _rand = Math.random; };',
    to: 'export const unseedRng = () => {};' },
];

/*
 * 明確指定 tap reporter：管線下 node --test 預設走 spec，不輸出 `not ok` 行，
 * 靠那個樣式讀失敗明細會永遠拿到空陣列。檔案清單跟 npm test 同一串，test/helpers.mjs 不算一條。
 */
const TEST_CMD = 'node --test --test-reporter=tap '
  + 'test/unit/*.test.mjs test/contract/*.test.mjs test/regression/*.test.mjs';

const run = () => {
  try {
    const out = execSync(TEST_CMD,
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, AGI_MUTATING: '1' } });
    return out;
  } catch (e) {
    return (e.stdout || '') + (e.stderr || '');
  }
};

const parse = (out) => {
  const pass = /^# pass (\d+)/m.exec(out);
  const fail = /^# fail (\d+)/m.exec(out);
  const names = [...out.matchAll(/^not ok \d+ - (.+)$/gm)].map((m) => m[1].trim());
  return { pass: pass ? +pass[1] : -1, fail: fail ? +fail[1] : -1, names };
};

const backup = new Map();
for (const m of MUTATIONS) {
  const p = path.join(ROOT, m.file);
  if (!backup.has(p)) backup.set(p, fs.readFileSync(p, 'utf8'));
}
const restore = () => { for (const [p, txt] of backup) fs.writeFileSync(p, txt); };

console.log('突變          有測試失敗？  紅了幾條   測試該檢查的是');
console.log('─'.repeat(78));

const missed = [];
for (const m of MUTATIONS) {
  restore();
  const p = path.join(ROOT, m.file);
  const src = fs.readFileSync(p, 'utf8');
  if (!src.includes(m.from)) {
    console.log(m.name.padEnd(28) + '  略過   （找不到要改的那一段）');
    continue;
  }
  fs.writeFileSync(p, src.replace(m.from, m.to));
  const r = parse(run());
  const caught = r.fail > 0;
  if (!caught) missed.push(m);
  console.log(m.name.padEnd(28) + (caught ? '  ✓ 有測試失敗' : '  ✗ 沒有測試失敗') +
    String(r.fail).padStart(7) + '   ' + m.claim);
  if (caught) console.log('    └ ' + r.names.slice(0, 3).join(' · ').slice(0, 96));
}
restore();

console.log();
if (missed.length === 0) {
  console.log('每一筆都有測試失敗 —— 上面列的那幾件真的有測試檢查。');
} else {
  console.log('沒有測試失敗的 ' + missed.length + ' 筆（該有測試檢查，弄壞了卻一條都沒紅）：');
  for (const m of missed) console.log('  · ' + m.claim + '　（破壞方式：' + m.name + '）');
}
