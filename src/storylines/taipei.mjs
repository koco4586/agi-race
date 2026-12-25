import { pushAgg } from '../core/agg.mjs';
import { select } from '../core/term.mjs';
import { C, randInt } from '../core/util.mjs';
import { statusStrip } from '../dashboard.mjs';
import { clampAll, say } from '../derive.mjs';
import { measuredLedger } from '../events.mjs';
import { eventScreen } from '../screens.mjs';
import { tl } from '../timeline.mjs';
import { SG1_CAP, SG1_STAGE, SG1_TURN } from './stargate.mjs';

/* ═══════════ 台北：自己的兩期 ═══════════
 * 台北那一格不走通用的星際之門（storylines/stargate.mjs 的 SG_ROUTE 把它記成 'own'），走這一條：
 * 「證明」那一季來第一期（給矽不給錢、擴建算力叢集降價），公司地位到第五階那一季來第二期
 * （再大一級、維運降、這一局不再因為錢結束；代價是事故扣的民意加倍與長明的激進度加一筆）。兩期都可以拒絕。
 * state.taipeiPhase、taipeiDeclined、taipeiLean 只有這一檔寫：derive.mjs 的 taipeiPhaseOf 讀第一個（擴建、維運、
 * 事故、破產那幾處），roster.mjs 的 taipeiPreProof 讀前兩個（證明之前的招募），兩位傳奇的 alt.taipei 讀第一個與第三個。
 * 三種頁由匯出的組頁函式給，遊戲、--audit、--preview 共用同一份。
 */

/* 第二期的門檻：公司地位第 5 階（門檻在 core/tables.mjs 的 STAGES，不按開局分） */
const P2_STAGE = 5;
/* Halvorsen 台北版的門檻：第一期那一頁出現那一季、效果套上之前，算力低於它就記 state.taipeiLean */
const LEAN_COMPUTE = 23;
/* 接受第二期時長明的激進度加的那一筆（core/agg.mjs 的 pushAgg：推高夾在 max(AGG_MAX, 現值)） */
const CM_AGG = 0.10;
/* 證明那一季領先 Heliacal／Signatory 較強那一家這麼多能力點算領先一截，讀 AHEAD_TITLE、AHEAD_GOLD；不到讀「追平」那一組。門檻是設計定的 */
const AHEAD_LEAD = 1;
/* 「還高」那一組：第一期抉擇頁的標題、金框那一頁內文第一句（Halvorsen 台北版的第一句在 legends-extra.mjs） */
const AHEAD_TITLE = '你們超過了美國最好的那一個';
const AHEAD_GOLD = '評測結果在星期五公布。你們的分數，超過了美國最好的那一個。';

/*
 * 「證明」：過通用第一期的三道底線（stargate.mjs 的 SG1_TURN、SG1_CAP、SG1_STAGE），而且能力不低於
 * 還活著的 Heliacal 與 Signatory（解散的不比；兩家都解散時這一項成立）。
 */
/* 能力減掉還活著的 Heliacal 與 Signatory 較強那一家（兩家都解散時減 0）：證明那一季記 taipeiAhead 用 */
const lead = (state) => state.cap - Math.max(0, ...state.rivals
  .filter((rival) => rival.alive && (rival.key === 'helion' || rival.key === 'covenant')).map((rival) => rival.cap));

function proven(state) {
  if (state.turn < SG1_TURN || state.cap < SG1_CAP || state.stage < SG1_STAGE) return false;
  const pair = state.rivals.filter((rival) => rival.alive && (rival.key === 'helion' || rival.key === 'covenant'));
  return state.cap >= Math.max(0, ...pair.map((rival) => rival.cap));
}

/*
 * 第 phase 期（1 或 2）那一頁抉擇的 title、desc、allowQuit、confirm 與 items（taipeiLine 的 select 再加頁首的狀態條；
 * --audit、--preview 也畫它）。一次不可逆的決定只認數字鍵（confirm: 'number'）。第一項接受、第二項拒絕，
 * 沒有 policy：無人值守照 select 的預設選。只讀，不抽亂數。
 */
export function taipeiAskPage(state, phase) {
  const first = phase === 1;
  return {
    title: first ? (state.taipeiAhead ? AHEAD_TITLE : '你們追平了美國最好的那一個') : '這一次，來的是整條供應鏈',
    desc: [first ? '評測公布當晚，電話那頭只問：你們要多少？' : '設計、做晶片和封測的人都願意聽你說話。'],
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: first ? '報一個數字' : '接下整條鏈', value: 'yes',
        hint: first ? '算力 +++++　人才 +　信任 +' : '算力 ++++++　擴建再降價　帳可以先記著',
        tag: first ? '沒有合約，沒有記者會，只有排隊的順序改了。' : '從今天起，你們出的事，就是這座島的事。' },
      { label: first ? '我們自己來' : '到這裡就好', value: 'no',
        hint: first ? '信任 +　民意 +　董事會 −　有人不會等你' : '信任 +　民意 +　監管 −　董事會 −',
        tag: first ? '你說：謝謝，這一段路我們想自己走。' : '你說：後面這一段，我們想自己走。' },
    ],
  };
}

/*
 * 接受第 phase 期之後那一頁（eventScreen 吃的物件，金框）；add 是當季到的算力，其餘分季陸續上線
 * （第一期九季每季 2.2、第二期十一季每季 3.0）。只讀，不抽亂數。第一期的人才、信任、民意量帳：
 * was 是 firstPhase 施加之前記的那三欄；--audit、--preview 與測試只組頁、沒有施加，照第一期的名目倒推一份。
 */
export function taipeiGoldPage(state, phase, add, was) {
  const first = phase === 1;
  const before = was || { talent: state.talent - 8, trust: state.trust - 5, mood: state.mood - 5 };
  return {
    kicker: first ? '歷史級事件 · 島上的第一批' : '歷史級事件 · 整條供應鏈',
    gold: true,
    title: first ? '一批沒有標籤的機櫃' : '整座島的命運與你同在',
    body: first ? [
      state.taipeiAhead ? AHEAD_GOLD : '評測結果在星期五公布。你們的分數，排在美國最好的那一個旁邊。',
      '',
      '星期一早上，打那通電話的人來了辦公室。頭髮花白，沒有遞名片，坐下只說了一句：',
      '',
      '　　「你們要多少晶片，我們排給你。」',
      '',
      '他給的不是錢。這座島上做晶片的人，給的是排隊的順序：',
      '原本排在最前面的那幾行先進產能，現在寫的是你們。',
      '那幾行照的是島上一間設計公司已經在量產的那一款：圖一筆沒改，只改了收貨人。',
      '',
      '做好的晶片沒有直接寄來。它們先進了島上另一間廠，裝成伺服器、鎖進機櫃。',
      '第三週，機櫃開始一批一批送來。箱子上沒有標籤，也沒有型號。',
      '同一個月，有九個人從灣區寫信來問職缺。',
      '',
      '他走之前，在門口提了一句：他二十八歲那年從美國回來，那時候也沒有人在乎。',
      '',
      '他沒有留下名字。但是你知道，整座島做晶片的人與你同在。',
    ] : [
      '這一次是一張會議通知：星期六早上八點，新竹。',
      '',
      '長桌的一邊坐著設計晶片、晶片製造、封裝測試的代表，從上游到下游，一間公司一位。',
      '他們沒有帶合約，帶的是一張排程表。每一間公司的第一行，都是你們。',
      '',
      '這一行的規矩是先付錢才有貨。散會前，有人把那一條劃掉，在旁邊寫：',
      '這一次你們先拿，錢等你們站穩了再給。',
      '',
      '坐在最旁邊的那一位頭髮全白了，整場沒有說話。',
      '起身的時候，他看著你，說了那天唯一的一句：',
      '',
      '　　「你們不能失敗，也不會失敗。」',
      '',
      '回程的高速公路上，你數了一下：那張表上的每一間，都在一個下午開得到的地方。',
      '',
      '那張表上，你們那一行沒有寫付款日。',
    ],
    fx: first
      ? ['算力 +' + add + '（另有約 +20 會在未來九季陸續上線）、' + measuredLedger(state, ['talent'], before),
        measuredLedger(state, ['trust', 'mood'], before), '擴建算力叢集八折']
      : ['算力 +' + add + '（另有約 +33 會在未來十一季陸續上線）', '擴建算力叢集六折、維運的算力那一項少三成',
        '這一局不會再因為錢結束', C.Yel + '事故扣的民意加倍。有人看見你身後站著整座島，也加快了腳步。' + C.reset],
    color: C.gold,
  };
}

/*
 * 拒絕第一期之後那一頁（eventScreen 吃的物件）。rival 是被推的那一家（還活著的對手裡 agg 最高的；沒有就是 null）。
 * 內文不寫那一批貨送去了誰那裡（被推的可能是四家裡任何一家）。只讀，不抽亂數。結算句量帳：was 是 firstPhase
 * 施加之前記的那三欄；--audit、--preview 與測試只組頁、沒有施加，照拒絕那一支的名目倒推一份。
 */
export function taipeiDeclinePage(state, rival, was) {
  const before = was || { trust: state.trust - 10, mood: state.mood - 6, board: state.board + 12 };
  return {
    kicker: '台北 · 你說了謝謝',
    title: '那一批機櫃照原本的表出貨',
    body: [
      '你說：謝謝。這一段路，我們想自己走。',
      '對方沉默了幾秒，說他明白，問你要不要再想一個晚上。你說不用。',
      '',
      '那一批先進產能回到了原本的排程表上，照原本的順序出貨。',
      '你們繼續用自己蓋的那一點。採購把那張沒有用上的出貨單收進了抽屜。',
      '',
      '那一季的董事會只開了二十分鐘。散會時，沒有人跟你握手。',
      '',
      '幾天後，一位教授把你們的技術報告，排進了下學期研究所的指定閱讀。',
    ],
    fx: [measuredLedger(state, ['trust', 'mood', 'board'], before),
      rival ? C.Red + rival.name + ' 的推進速度大幅上升。' + C.reset : ''],
    color: C.Cyn,
  };
}

/*
 * 第一期：先記 taipeiLean（效果套上之前的算力），再演抉擇頁。接受：當季算力 8～12、之後九季每季 2.2，
 * 公眾信任 +5、民意 +5、人才 +8，錢與董事會不動。拒絕：照通用那一條（公眾信任 +10、民意 +6、董事會信心 -12，
 * 還活著的對手裡 agg 最高的那一家 agg ×1.22、能力 +4），不記好事，之後兩期都不再來。
 */
async function firstPhase(state) {
  state.taipeiLean = state.compute < LEAN_COMPUTE;
  state.taipeiAhead = lead(state) >= AHEAD_LEAD;   // 字讀它：標題、金框第一句、Halvorsen 台北版那三句
  const answer = await select({ header: () => statusStrip(state), ...taipeiAskPage(state, 1) });
  if (answer === 'no') {
    state.taipeiDeclined = 1;
    const was = { trust: state.trust, mood: state.mood, board: state.board };
    state.trust += 10; state.mood += 6; state.board -= 12;
    const alive = state.rivals.filter((rival) => rival.alive);
    const fastest = alive.length ? alive.reduce((best, rival) => (rival.agg > best.agg ? rival : best)) : null;
    if (fastest) { fastest.agg *= 1.22; fastest.cap += 4; }
    clampAll(state);
    tl(state, 'policy', '那一批機櫃沒有收');
    await eventScreen(state, taipeiDeclinePage(state, fastest, was));
    return;
  }
  const add = randInt(8, 12);
  state.compute += add;
  state.buildQ = 9; state.buildPer = 2.2;          // 其餘算力分九季陸續上線
  const was = { talent: state.talent, trust: state.trust, mood: state.mood };
  state.trust += 5; state.mood += 5; state.talent += 8;
  state.taipeiPhase = 1;
  clampAll(state);
  /* 時間線那一筆讀金框那一頁的標題 */
  const page = taipeiGoldPage(state, 1, add, was);
  tl(state, 'historic', page.title, '算力 +' + add);
  await eventScreen(state, page);
}

/*
 * 第二期：不看錢。接受：當季算力 12～18、之後十一季每季 3.0，長明還活著就經 pushAgg 加 CM_AGG。
 * 拒絕（停在第一期）：照通用「停在第一期」那一組（公眾信任 +8、民意 +5、全球監管 -4、董事會信心 -8），不記好事。
 */
async function secondPhase(state) {
  const answer = await select({ header: () => statusStrip(state), ...taipeiAskPage(state, 2) });
  if (answer === 'no') {
    state.taipeiDeclined = 2;
    const was = { trust: state.trust, mood: state.mood, reg: state.reg, board: state.board };
    state.trust += 8; state.mood += 5; state.reg -= 4; state.board -= 8;
    clampAll(state);
    tl(state, 'policy', '謝過整條供應鏈');
    say(state, '▸ 你停在第一期，後面的路自己走。' + measuredLedger(state, Object.keys(was), was), C.Cyn);
    return;
  }
  const add = randInt(12, 18);
  state.compute += add;
  state.buildQ = 11; state.buildPer = 3.0;         // 第二期要蓋更久
  const changming = state.rivals.find((rival) => rival.key === 'changming');
  if (changming && changming.alive) pushAgg(changming, CM_AGG);
  state.taipeiPhase = 2;
  clampAll(state);
  /* 時間線那一筆讀金框那一頁的標題 */
  const page = taipeiGoldPage(state, 2, add);
  tl(state, 'historic', page.title, '算力 +' + add);
  await eventScreen(state, page);
}

/*
 * 台北那一條線，loop.mjs 每季在 stargatePhase2 之後叫一次；台北以外的開局、拒絕過的局第一行就返回。
 * 還沒接受過：證明成立就演第一期。接受過第一期：公司地位到第五階就演第二期。
 * 一次呼叫最多演一期 —— 第五階早於第一期的局，第二期等下一季。
 */
export async function taipeiLine(state) {
  if (state.origin !== 'taipei' || state.taipeiDeclined) return;
  if (state.taipeiPhase === 0) {
    if (proven(state)) await firstPhase(state);
    return;
  }
  if (state.taipeiPhase === 1 && state.stage >= P2_STAGE) await secondPhase(state);
}
