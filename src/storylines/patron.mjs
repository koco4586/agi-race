import { goldBox, storySelect } from '../core/term.mjs';
import { bodyRows, C, randInt, round0, usd } from '../core/util.mjs';
import { statusStrip } from '../dashboard.mjs';
import { acct, clampAll, credibility, eraInflation, readiness, revenueInflation, say, trainCost } from '../derive.mjs';
import { measuredLedger } from '../events.mjs';
import { grace } from '../grace.mjs';
import { eventScreen } from '../screens.mjs';
import { tl } from '../timeline.mjs';

/* ═══════════ 磐石集團 ═══════════
 * 橫跨半導體、能源與雲端的巨頭。
 * 他們不投資有前景的公司 —— 他們投資「不會把事情搞砸的人」。
 * 這是整局遊戲裡最難觸發的東西，條件不會顯示在任何地方。
 */
/**
 * 她有多大 —— 而且跟著紀元走。
 *
 * 這場戲的觸發窗口很寬：cap 40 第一次可能出現，也可能拖到 AGI 前夕才簽。
 * 所以她的市值不能寫死 —— 一個定值在 cap 40 是你的三十四倍（你那時是 $116B），
 * 到你變成 $45T 的時候就只有你會計部門的規模，金框會在宣布一件不成立的事。
 *
 * 半導體 · 能源 · 雲端正好是這場擴建裡收錢的那一側，所以她會跟著漲。
 * 但她漲的是實體經濟，不是前沿的資本支出，所以指數壓在 0.30 ——
 * 跟 wageInflation 同一個理由：不是晶片做的東西，不會照晶片的曲線漲。
 * 量出來：$4T（第一次見面，她是你的 34 倍）→ $23T（AGI 前夕，你是她的 2 倍）。
 * 那個反轉是這場戲後來的重量，不用寫出來。
 */
export const patronMcap = (state) => 4e6 * Math.pow(eraInflation(state.cap) / eraInflation(40), 0.30);
/**
 * 簽約金。走 revenueInflation，跟她每季那一筆同一條曲線。
 *
 * 別掛 giftInflation —— 那是一次性餽贈的阻尼（獎金、分紅、獎項，那種「你越大
 * 就越不算什麼」的東西），而她不是那種東西：協議寫的是往後每一季，她是一張
 * 資產負債表。同一組狀態上量（算力 5，能力 40 → 96），換算成完整訓練的次數：
 * 走 revenueInflation 是 5.7 → 2.3 次，走 giftInflation 是 2.5 → 0.35 次。
 * 塌成零的那一條，畫面上還是會寫一個看起來很大的金額 ——
 * 沒有錯誤訊息，只有一筆對不上的帳。
 *
 * 係數 65 換算下來：最常觸發的 cap 40 那一段，算力 5 約 5.7 次完整訓練、算力 74 約 4.9 次
 * （一次訓練的價碼跟著算力漲；test/unit/economy.test.mjs 量的是算力 74 那一種）。留著的那 2.5 倍衰減是刻意的：
 * 就算是 $23T 的巨頭，也追不上一次前沿訓練。
 */
export const patronSign = (state) => round0(65 * revenueInflation(state));
/** 每一季的後盾。economy.mjs 裡那筆 38 × revenueInflation 就是這個。 */
export const patronQuarter = (state) => 38 * revenueInflation(state);
/**
 * 磐石那一頁儀表板以下的那一段（已經折好行、帶縮排與顏色）：kicker、金框、她的來歷、那封信、見面。
 * 那封信的第一段照你做過的事分三支：公開過事故報告（state.openReports）的讀報告；0 份的，全面揭露過
 * （state.hardAppeals 比 state.testified 多：揭露一次加 2，作證一次兩個各加 1）讀公開呼籲，只作證過的讀作證那一支。
 * patronEvent 的選項頁與 ← 的內文頁都畫它（接在狀態條後面，core/term.mjs 的 storySelect），--audit 也畫它。
 */
export function patronStory(state) {
  const lines = [];
  lines.push('');
  lines.push('  ' + C.gold + C.bold + '◆ ？？？' + C.reset);
  lines.push('');
  goldBox(['★  磐石集團　　市值 ' + usd(patronMcap(state)) + '　半導體 · 能源 · 雲端'], '  ')
    .forEach((line) => lines.push(line));
  lines.push('');
  const letter = (state.openReports || 0) > 0 ? [
    '她的助理寄來的信只有兩段。第一段說，她讀了你們公開的每一份事故報告 ——',
    '包括那些你們大可以不公開的。第二段說，她想見你，四十分鐘就好。',
  ] : (state.hardAppeals || 0) > (state.testified || 0) ? [
    '她的助理寄來的信只有兩段。第一段說，她讀了你們每一次公開呼籲的全文 ——',
    '包括把你們自己也寫進去的那幾段。第二段說，她想見你，四十分鐘就好。',
  ] : [
    '她的助理寄來的信只有兩段。第一段說，她讀了你在聽證會上的完整逐字稿 ——',
    '包括主席已經在看錶、你還是講完的那一段。第二段說，她想見你，四十分鐘就好。',
  ];
  const body = [
    '伊莎貝爾·科雷亞今年七十九歲，四十五年前創辦了磐石。',
    '她從來沒有投資過任何一家 AI 公司，一次都沒有。她在公開場合說過原因：',
    '「我不知道要怎麼評估一群連自己在做什麼都說不清楚的人。」',
    '',
    ...letter,
    '',
    '見面的時候她沒有問財務，沒有問路線圖，沒有問你什麼時候能做出 AGI。',
    '她只問了一個問題：「上一次你因為不確定而停下來，是什麼時候？」',
    '',
    '你回答了。她聽完之後點點頭，然後把一份文件推過來。',
    '',
    '那是一份無條件的資助協議。沒有董事席次、沒有里程碑條款、',
    '沒有優先清算權、沒有任何一條可以讓她在未來干涉你決定的字。',
    '',
    '「我不要席次，」她說。「我要的是 —— 當有一天你必須在「正確」和「快」',
    '　之間選一個的時候，你不必把錢放進那個天平裡。」',
  ];
  lines.push(...bodyRows(body));
  return lines;
}

/**
 * 八個條件符合就給，後面不再擲一次骰。
 * 那八條本身就是門檻：兩段各 300 場量到 45 場與 37 場，約每七場一次。
 */
export async function patronEvent(state) {
  if (state.patron || state.patronDeclined) return;
  if (state.turn < 19 || state.cap < 40) return;
  if (state.coverups > 0 || state.sins >= 0.8) return;
  if (credibility(state) < 55 || readiness(state) < 0.78 || state.trust < 58) return;
  if ((state.openReports || 0) + (state.hardAppeals || 0) < 1) return;

  /* 內文那一段：選項頁與 ← 都接在狀態條後面（core/term.mjs 的 storySelect） */
  const picked = await storySelect(statusStrip(state), patronStory(state), {
    title: '你要簽嗎？',
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: '簽下去', value: 'yes',
        hint: C.gold + '算力與資金的長期後盾' + C.reset,
        tag: '從今天起，你不再需要為了下一季的現金流做出你會後悔的決定。' },
      { label: '婉拒，保持獨立', value: 'no',
        hint: '公眾信任 ++　但你得繼續自己扛',
        tag: '你告訴她：這個決定應該由很多人一起監督，不該只靠一個人的善意。' },
    ],
  });

  if (picked === 'no') {
    state.patronDeclined = true;
    const was = { trust: state.trust, mood: state.mood, board: state.board };
    state.trust += 12; state.mood += 6; state.board -= 8;
    grace(state, '婉拒了一份無條件的資助，因為這件事不該靠一個人的善意');
    clampAll(state);
    tl(state, 'policy', '婉拒了磐石集團的無條件資助', '你說這件事不該靠一個人的善意');
    say(state, '▸ 你婉拒了：' + measuredLedger(state, Object.keys(was), was), C.Cyn);
    say(state, '  她笑了一下，說：這個答案比你簽字更讓我放心。門一直開著。', C.gray);
    return;
  }

  state.patron = true;
  const addC = randInt(14, 20);
  const sign = patronSign(state);
  state.compute += addC;
  // 頁上那一句寫簽約金是「現在」幾次完整訓練：價碼跟著算力漲，所以用加完這一筆算力之後的價碼算
  const runs = sign / trainCost(state);
  state.money += acct(state, '磐石', sign);   // 走 acct() 記一筆，不然現金流表上看不見這筆錢
  const beforeSigning = { board: state.board, trust: state.trust, mood: state.mood, reg: state.reg };
  state.board += 24;
  state.trust += 6;
  state.mood -= 4;
  state.reg += 2;
  clampAll(state);
  tl(state, 'historic', '磐石集團無條件資助 Prophecy',
     '算力 +' + addC + '、資金 +' + usd(sign) + '，以及每一季的長期後盾');

  await eventScreen(state, {
    kicker: '歷史級事件 · 磐石集團', gold: true,
    title: '沒有任何一條附帶條件',
    body: [
      '簽約那天沒有記者會。磐石的公關部門只發了三行新聞稿，',
      '而且沒有提到金額 —— 因為她說，金額會變成報導的重點，那不是重點。',
      '',
      '兩個月之後，第一批專用的加速器開始交付，優先序在磐石自己的雲端之前。',
      '第三個月，你們拿到了一座原本要蓋給別人的變電站。',
      '',
      '她唯一的要求，寫在協議的最後一頁，用的是很小的字：',
      '',
      '　　「若貴公司在任何時點判斷應當暫停，本集團不得以任何形式異議。」',
      '',
      '這是一條保護你不受她影響的條款。她自己寫進去的。',
      '',
      '從這一季開始，你的公司不再需要為了下一輪融資，做出你會後悔的決定。',
    ],
    fx: [
      '算力 +' + addC + '、資金 +' + usd(sign) + '、' + measuredLedger(state, ['board', 'trust'], beforeSigning),
      C.gold + '長期後盾：每一季自動 +' + usd(patronQuarter(state)) +
        ' 與持續增建的算力，且董事會壓力永久降低。' + C.reset,
      C.gray + '（簽約金是你現在 ' + runs.toFixed(1) + ' 次完整訓練的跑道。' +
        '那是她的資產負債表，不是一筆獎金。）' + C.reset,
      C.gray + '（有評論擔心這是權力的集中。' + measuredLedger(state, ['mood', 'reg'], beforeSigning) + '。）'
        + C.reset,
    ],
    ref: '大型雲端與半導體業者對前沿實驗室的鉅額投資與算力合約，是目前這個產業真實的資本結構；相關的治理疑慮見 Sastry et al.《Computing Power and the Governance of AI》(2024) 對算力集中與可治理性的討論。',
    color: C.gold,
  });
}
