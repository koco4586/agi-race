import { bodyRows, C, displayWidth, rand, screenW, strip, wrapRows } from './core/util.mjs';
import { CHAINS, MINOR } from './events/event-pack-1.mjs';
import { HISTORICS } from './historics/historics-1.mjs';
import { legendCap, legendReady, LEGENDS } from './legends/legends.mjs';
import { MILESTONES } from './milestones.mjs';
import { honorOf } from './roster.mjs';
import { fictionRow } from './screens.mjs';
import { REID, reidReady } from './storylines/reid.mjs';

/* ═══════════ 你沒有走到的那些 ═══════════
 *
 * 一局實際讀到的只是內容池的一部分：傳奇人物一局最多兩位（Jeff Dean 在的話連他四位），
 * 小事件、連鎖與歷史級金框也各自只抽得到其中一些 —— 而且玩家不知道其餘的存在。
 * 對一本互動小說來說，寫了沒有人讀的內容不是內容，是浪費。
 *
 * 這一頁不列清單 —— 列清單是劇透，而且沒有人會為了一份清單重玩。
 * 它做的是三件事：
 *   1. 給一個數字，讓你知道自己看到了多少
 *   2. 從這一局條件沒成立過的人裡指名一到兩位，**並且寫出那條路要怎麼走**
 *      （傳奇的 needs／want 是這個遊戲最大的隱藏維度：Yoon 要你公開呼籲過，
 *        Hinton 還要你跑在最前面，halvorsen 要你拒絕過那座機器。玩家完全看不到這件事。）
 *      條件成立過的不念：名額滿、局先結束、機率沒抽到的那一位，錯過句寫的那件事其實做了。
 *      成立過 ＝ 季中記在 state.legendReady，或終局 legendReady（瑞德是 reidReady）成立。
 *      一位都沒有的時候，開頭那一段不印傳奇那一句
 *   3. 念兩個沒有發生過的歷史時刻的標題，只有標題
 */

const titleOf = (historic) => historic.title || historic.t || '';

/*
 * 金框跟里程碑寫同一件事的那兩對（金框 id → 里程碑 key）。里程碑好的那一版演過（時間線上有那一格 good 或
 * again 標題的 milestone 那一筆，checkMilestones 記的），那一則金框就不算「這一局沒有發生」。只讀
 */
const TWINS = Object.assign(Object.create(null), { tenDays: 'earth', ignition: 'mars' });
function twinPlayed(state, historic) {
  const milestone = TWINS[historic.id] && MILESTONES.find((one) => one.key === TWINS[historic.id]);
  if (!milestone || !(state.milestones && state.milestones[milestone.key])) return false;
  const titles = [milestone.good.title, milestone.good.again && milestone.good.again.title];
  return (state.timeline || []).some((one) => one.kind === 'milestone' && titles.includes(one.text));
}

/**
 * 錯過的理由。miss 可以是字串，也可以是 (state) => 字串 —— 有些人的理由帶著這一局的數字。
 * 這個開局有那一位的 alt、而且 alt 寫了 miss，就用 alt 的。
 */
export const missOf = (state, legend) => {
  const alt = legend.alt && legend.alt[state.origin];
  const miss = alt && alt.miss ? alt.miss : legend.miss;
  return (typeof miss === 'function' ? miss(state) : miss) || '';
};

/**
 * 傳奇的銘牌：名字，然後是頭銜。
 *
 * 一行放得下就放一行 —— 那是它本來的樣子。放不下就折成兩段
 * （名字一行、頭銜縮排在下面），**不要截斷**：這是玩家整局的最後一頁，
 * 而頭銜是這一頁上唯一說明這個人是誰的一句。最長的那一條在 44 欄的終端上
 * 要 66 欄，截掉之後剩下的是一個沒有來歷的名字。
 *
 * 結局頁與 --audit 共用這一支。同一段版面邏輯兩邊各寫一次，
 * 量到的就不是玩家看到的那一份。
 *
 * 給了 state，頭銜走 roster.mjs 的 honorOf、照那一局結束時的年份（年份還沒到的獎那一段不印）；
 * 沒給就印完整的頭銜。
 */
export function nameplateLines(member, indent = '   ', state) {
  const honor = state ? honorOf(state, member) : member.honor;
  const one = indent + C.Cyn + member.name + C.reset + C.gray + '　' + honor + C.reset;
  if (displayWidth(strip(one)) <= screenW) return [one];
  return [indent + C.Cyn + member.name + C.reset,
    ...wrapRows(honor, screenW - displayWidth(indent) - 2, indent + '  ', C.gray)];
}

function shuffle(list) {
  const shuffled = list.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * 這一局走到幾個歷史級的時刻：時間線上金框與深紅框（kind 是 historic、crimson）的筆數。
 * 十九則金框之外，故事線自己的歷史級頁也算。結局頁那一句讀這一支，不寫分母。
 */
export const historicCount = (state) => state.timeline
  .filter((entry) => entry.kind === 'historic' || entry.kind === 'crimson').length;

/**
 * 回傳要印出來的行（已經含縮排與顏色）。沒有東西可印的時候回空陣列。
 */
export function missedLines(state) {
  const lines = [];
  const evPool = [...MINOR, ...CHAINS];
  const evSeen = evPool.filter((e) => state.seen[e.id]).length;

  const legPool = [...LEGENDS, REID];
  const met = legPool.filter((legend) => (state.legends && state.legends[legend.id])
    || (legend.id === 'reid' && state.reid));
  /* 條件在這一局成立過：季中記過，或終局成立 */
  const wasReady = (who) => state.legendReady[who.id] || (who === REID ? reidReady(state) : legendReady(state, who));
  const missedLeg = shuffle(legPool
    .filter((legend) => !met.includes(legend) && !wasReady(legend) && missOf(state, legend)));
  /* 洗牌照舊整份洗（亂數抽的次數不變），洗完才拿掉雙胞胎已經演過的 */
  const missedHist = shuffle(HISTORICS.filter((historic) => !state.seen[historic.id]))
    .filter((historic) => !twinPlayed(state, historic));

  if (!missedLeg.length && !missedHist.length) return lines;

  /* 上限：名額（兩位，Jeff Dean 在的話三位）加上不佔名額的他自己 */
  const most = legendCap(state) + (state.legends.jdean ? 1 : 0);
  lines.push('  ' + C.bold + C.Wht + '你沒有走到的那些' + C.reset);
  lines.push('');
  lines.push(...bodyRows(['這一局你經歷了 ' + evSeen + ' 則小事件與連鎖事件，全部有 ' + evPool.length + ' 則。' +
      '歷史級的時刻你走到 ' + historicCount(state) + ' 個。' +
      (missedLeg.length ? '傳奇的人來了 ' + met.length + ' 位 —— 一局最多就是 ' + most + ' 位，' +
        '其餘那 ' + missedLeg.length + ' 位要走別的路才遇得到。' : '')], C.gray));

  if (missedLeg.length) {
    lines.push('');
    const named = missedLeg.slice(0, 2);
    for (const legend of named) {
      const member = legend.m || legend;
      for (const line of nameplateLines(member, '   ', state)) lines.push(line);
      lines.push(...wrapRows(missOf(state, legend), screenW - 10, '     ', C.gray));
      lines.push('');
    }
    /* 念到的兩位裡有真實人物（顧問）：兩位念完之後一行白字聲明，一頁一次 */
    if (named.some((who) => who.m && who.m.advisor)) lines.push(fictionRow(), '');
  }

  if (missedHist.length) {
    if (!missedLeg.length) lines.push('');
    lines.push(...bodyRows(['還有 ' + missedHist.length + ' 件事，這一局沒有發生。例如：'], C.gray));
    for (const historic of missedHist.slice(0, 2)) {
      lines.push('     ' + C.gold + '★ ' + C.reset + C.gray + titleOf(historic) + C.reset);
    }
  }
  return lines;
}
