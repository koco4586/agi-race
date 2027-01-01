import { aftermathScreen } from './aftermath.mjs';
import { levelOf, LEVELS } from './core/levels.mjs';
import { bye, clear, flush, initInput, out, paged, SAFE, select, setSafe } from './core/term.mjs';
import { AUTO, bar, C, pad, rule, screenW, titleRule, usd } from './core/util.mjs';
import { showEnding } from './endings.mjs';
import { gameLoop } from './loop.mjs';
import { refsScreen } from './refs.mjs';
import { rulesScreen } from './rules.mjs';
import { eventScreen } from './screens.mjs';
import { runSims } from './sim.mjs';
import { COMPANIES, COMPANY_BY_KEY, DIFFS, newGame, openingLine } from './state.mjs';
import { postEnding } from './timeline.mjs';

/* ═══════════ 開場 ═══════════
 * 玩家真正看到的第一段：標題畫面、難度與開局公司的選擇、版面校準，
 * 然後把 newGame() 造好的 state 交給 loop.mjs 的 gameLoop。
 * agi-race.mjs 從這個檔只 import main()，整場遊戲從那一個函式開始。
 */
async function titleScreen() {
  clear();
  out();
  out();
  out('      ' + C.Mag + C.bold + '奇  點  競  賽' + C.reset);
  out('      ' + C.gray + 'A G I   R A C E' + C.reset);
  out();
  out('      ' + C.gray + '你是一家 AI 公司的執行長。' + C.reset);
  out('      ' + C.gray + '現在是 2026 年，你的模型還只是個會胡言亂語的小笨蛋。' + C.reset);
  out('      ' + C.gray + '你和四家對手正在往同一個終點跑，而終點線後面是什麼，沒有人知道。' + C.reset);
  out();
  out('      ' + C.Cyn + '跑得太慢，未來由別人定義。跑得太快，可能沒有未來。' + C.reset);
  out();
  flush();
  const picked = await select({
    items: [
      { label: '開始新遊戲', value: 'start' },
      { label: '遊戲說明', value: 'rules' },
      { label: '版面設定', value: 'display', hint: C.gray + '版面跑掉請先來這裡' + C.reset },
      { label: '研究考據', value: 'refs' },
      { label: '離開', value: 'quit' },
    ],
    allowQuit: false,
  });
  return picked;
}

/**
 * 難度選單的四個選項：label 是難度名、value 是 DIFFS 的 key，
 * hint 照那個難度的 tone 上色（見 state.mjs 的 DIFFS）。
 * tone 是空字串的那一句以 C.reset 開頭 —— 不帶碼的話，select() 會把它染成外層的灰或青。
 */
export function difficultyItems() {
  return Object.values(DIFFS).map((diff) => ({
    label: diff.name,
    hint: (diff.tone ? C[diff.tone] : C.reset) + diff.hint + C.reset,
    value: diff.key,
  }));
}

/**
 * 開局選單的四個選項：label、tag 照 COMPANIES，value 是索引。帶 hint 的格（開源那一格、台北與國防部）照它的 tone 上色，
 * 跟 difficultyItems() 同一型；沒有 hint 的格名字右邊空著。--audit 的開局選單讀同一份。
 */
export function originItems() {
  return COMPANIES.map((co, idx) => ({
    label: co.label,
    tag: co.tag,
    hint: co.hint ? (co.tone ? C[co.tone] : C.reset) + co.hint + C.reset : undefined,
    value: idx,
  }));
}

async function setup() {
  const dk = await select({
    header: () => [''],
    title: '選擇難度',
    allowQuit: false,
    items: difficultyItems(),
  });
  const diff = DIFFS[dk];
  const ci = await select({
    header: () => [''],
    title: 'Prophecy 是怎麼開始的？',
    desc: ['現在還沒有人聽過這個名字。'],
    allowQuit: false,
    items: originItems(),
  });
  return newGame(COMPANIES[ci], diff);   // 那一格的 fx 由 newGame 自己套
}

async function intro(state) {
  await eventScreen(state, {
    kicker: '2026 年 Q1',
    title: state.company,
    body: [
      openingLine(COMPANY_BY_KEY[state.origin]),
      '',
      '你有 ' + usd(state.money) + '、' + state.compute + ' 個算力叢集，和 ' + state.talent + ' 分的人才密度。',
      '你的模型目前是 ' + LEVELS[levelOf(state.cap)].n + '：' + LEVELS[levelOf(state.cap)].d,
      '',
      '另外四家公司也在跑。業界流傳一句話，沒有人認領：「先做出來，再談安全。」',
      '',
      '從現在開始，每一季你只能做一件事。',
    ],
    fx: ['目標：2045 年之前、搶在對手之前抵達 L10 AGI，而且不要把世界弄壞。'],
    color: C.Cyn,
  });
}

/* 版面校準：讓玩家自己看一眼再決定要不要開相容模式 */
async function displaySettings() {
  for (;;) {
    const demo = () => {
      const lines = [''];
      lines.push(titleRule('版面校準'));
      lines.push('');
      lines.push('  ' + C.gray + '下面這三條線的右端應該' + C.reset + C.bold + '完全切齊' + C.reset +
                 C.gray + '，而且都不應該折行：' + C.reset);
      lines.push('');
      lines.push('  ' + rule('─'));
      lines.push('  ' + rule('═'));
      lines.push('  ' + '-'.repeat(screenW));
      lines.push('');
      lines.push('  ' + C.gray + '下面兩條長條圖的總長度應該一樣：' + C.reset);
      lines.push('');
      lines.push('  ' + C.Wht + '能力' + C.reset + ' ' + bar(88, 100, 22, C.Mag) + '  88.0');
      lines.push('  ' + C.Wht + '對齊' + C.reset + ' ' + bar(12, 100, 22, C.Cyn) + '  12.0');
      lines.push('');
      lines.push('  ' + C.gray + '下面兩行的公司名稱應該從同一欄開始：' + C.reset);
      lines.push('');
      lines.push('   ' + C.Yel + '★' + C.reset + ' ' + pad('Heliacal Dynamics', 20) + '58.3');
      lines.push('   ' + C.gray + '·' + C.reset + ' ' + pad('Antecessor Labs', 20) + '36.5');
      lines.push('');
      lines.push('  ' + C.gray + '目前模式：' + C.reset +
                 (SAFE ? C.Grn + 'ASCII 相容模式（已開啟）' : C.Cyn + '完整符號模式') + C.reset);
      return lines;
    };
    const picked = await select({
      header: demo,
      title: '看起來如何？',
      allowQuit: false,
      items: [
        { label: SAFE ? '改用完整符號' : '切換成 ASCII 相容模式',
          hint: C.gray + (SAFE ? '你的終端似乎沒問題' : '如果上面有折行或沒切齊，選這個') + C.reset,
          tag: 'ASCII 相容模式會把畫線與圖示換成必定佔一欄的符號，犧牲一點美觀換取正確對齊。',
          value: 'toggle' },
        { label: '就這樣，返回',
          value: 'back' },
      ],
    });
    if (picked === 'toggle') setSafe(!SAFE);
    else return;
  }
}

/** 遊戲的進入點，由 agi-race.mjs 呼叫。有 --sim 就只跑模擬；沒有就從標題畫面開始，一局接一局，直到玩家選離開。 */
export async function main() {
  if (AUTO) return runSims();
  initInput();
  process.stdout.write('\x1b[?25l');
  for (;;) {
    const picked = await titleScreen();
    if (picked === 'quit') break;
    if (picked === 'rules') { await rulesScreen(null); continue; }
    if (picked === 'refs') { await refsScreen(); continue; }
    if (picked === 'display') { await displaySettings(); continue; }
    const state = await setup();
    await intro(state);
    const [key, extra] = await gameLoop(state);
    if (key === '__QUIT__') continue;
    await showEnding(state, key, extra);
    /* 結算頁有出頁，結束選單才帶 ←：從結算頁的最後一頁重看，前面幾頁按 q 先到最後一頁，翻過最後一頁回選單 */
    const lines = await aftermathScreen(state, key);
    await postEnding(state, lines.length ? () => paged([''], lines, Infinity) : undefined);
  }
  bye();
}
