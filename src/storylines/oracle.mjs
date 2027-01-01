import { goldBox, storySelect } from '../core/term.mjs';
import { bodyRows, C, clamp, round0, round1, usd } from '../core/util.mjs';
import { statusStrip } from '../dashboard.mjs';
import { alignDecay, clampAll, giftInflation, leader, readiness, say } from '../derive.mjs';
import { later, measuredLedger } from '../events.mjs';
import { grace } from '../grace.mjs';
import { chose, echo, rtDone } from '../memory.mjs';
import { eventScreen } from '../screens.mjs';
import { tl } from '../timeline.mjs';

/* ═══════════ Χρησμός ═══════════
 * 希臘文的「神諭」。神諭從不下令，只回答被問到的問題。
 * 只有當你同時是世界上最強、而且真的最對齊的那一個，這場發表會才配得上這個名字。
 */
/** 下一代模型發表之後的名字。發表時寫進 state.modelName，儀表板「現在的它」那一行從那時候起印它。 */
export const ORACLE = 'Χρησμός';

/**
 * 神諭三頁（照實說、照樣說、名副其實）各多一段跟開局背景有關的內文，鍵是 state.origin（沒有原型）；查不到的開局不多。
 * 那一段放在命名那一段（「你們給它取名 …」）之前、後面空一行；三頁共用同一段，字要在三種發表會底下都成立。
 */
export const ORACLE_ORIGIN_PARA = Object.assign(Object.create(null), {
  hangzhou: ['那一晚，最早拿你們權重做東西的那一批人，有一大半在同一個聊天群組裡看直播。',
    '董事會那幾位老合夥人，在老公司的會議室裡看，投影打在當年看報表的那面牆上。'],
  taipei: ['那一晚，島上幾所大學的系館都沒有熄燈，直播投在教室的白板上。',
    '第一個投資人沒有到場。他傳來一則訊息，只有兩個字：到了。'],
});
/* 那一段加一個空行（查不到的開局是空陣列），接在三頁的命名那一段前面 */
const originPara = (state) => (ORACLE_ORIGIN_PARA[state.origin] ? [...ORACLE_ORIGIN_PARA[state.origin], ''] : []);

/**
 * 按住發表會那一支結算頁的第二句（不帶縮排），照第幾次按住（state.oracleHeld）讀：第一次、第二次、第三次以後。
 * 一次紅隊演練都沒做過的局（memory.mjs 的 rtDone）讀 bare 那一組。--audit 也印它
 */
export function heldLine(state) {
  const bare = [
    '兩家媒體說你怯戰。你的評估組在那四個月裡找到了三個東西。',
    '這一次說你怯戰的只剩一家。評估組交回來的清單，比上一次短了一行。',
    '媒體不再報這件事了。評估組這一輪什麼都沒找到，他們不確定那是好消息。',
  ];
  const said = rtDone(state) ? [
    '兩家媒體說你怯戰。你的紅隊在那四個月裡找到了三個東西。',
    '這一次說你怯戰的只剩一家。紅隊交回來的清單，比上一次短了一行。',
    '媒體不再報這件事了。紅隊這一輪什麼都沒找到，他們不確定那是好消息。',
  ] : bare;
  return said[Math.min(state.oracleHeld, said.length) - 1];
}

/**
 * 發表下一代模型的抉擇頁，gameLoop 每季呼叫一次：能力到 55、而且能力最高的是玩家才演。
 * 就緒度、安全債與事故數決定給哪一組選項。選延後，冷卻 3 季再問；選發表，state.oracle 記成 true，這一局不再演。
 */
export async function oracleEvent(state) {
  if (state.oracle) return;
  if (state.oracleCd > 0) { state.oracleCd--; return; }
  /* 55 是 L5 的中段：幾千個分身分工協調，單一任務的時間跨度以週計算。
     那一頁展示的就是這件事，門檻跟著它走。 */
  if (state.cap < 55 || !leader(state).me) return;

  const earned = readiness(state) >= 0.78 && state.debt < 32 && state.incidents <= 3;
  /* 內文那一段：選項頁與 ← 都接在狀態條後面（core/term.mjs 的 storySelect） */
  const story = () => {
    const lines = [];
    lines.push('');
    lines.push('  ' + C.gold + C.bold + '◆ 歷史級抉擇 · 下一代模型的發表' + C.reset);
    lines.push('');
    goldBox(['★  ' + ORACLE + '　　希臘文的「神諭」'], '  ').forEach((line) => lines.push(line));
    lines.push('');
    const body = [
      '下一代模型已經完成訓練。它是這個星球上最強的東西，這件事沒有爭議。',
      '',
      '公關部門送來的講稿標題只有一行：',
      '　　「世界上最聰明、也最對齊的模型。」',
      '',
      earned
        ? '你的對齊主管看了很久，然後說：這一次，我覺得我們說得出口。'
        : '你的對齊主管在彩排時要求刪掉後面那半句。她說：我們沒有證據。',
      '',
      earned
        ? '就緒度 ' + round0(readiness(state) * 100) + '%、安全債 ' + round0(state.debt) +
          '、事故紀錄 ' + state.incidents + ' 次。'
        : C.Red + '就緒度只有 ' + round0(readiness(state) * 100) + '%，安全債 ' +
          round0(state.debt) + '。數字撐不起那半句話。' + C.reset,
    ];
    lines.push(...bodyRows(body));
    return lines;
  };
  const picked = await storySelect(statusStrip(state), story(), {
    title: '你要怎麼發表它？',
    allowQuit: false,
    confirm: 'number',
    items: earned ? [
      { label: '站上台，說出「最對齊」', value: 'launch',
        hint: C.gold + '歷史級事件' + C.reset,
        tag: '最聰明，而且最對齊。這一次，數字撐得起這句話。' },
      { label: '再等一個世代', value: 'wait',
        hint: '對齊 +　董事會 −',
        tag: '你告訴團隊：再給我一輪紅隊。我不想只是「大概沒問題」。' },
    ] : [
      { label: '照樣發表，把那半句留著', value: 'hubris',
        hint: '資金 +++　但那句話會被記住',
        tag: '沒有人有辦法立刻證明你是錯的。至少，不是立刻。' },
      { label: '刪掉那半句，只講能力', value: 'honest',
        hint: '資金 ++　信任持平',
        tag: '你在台上只說了「最強大」。有記者注意到你沒有說另一個詞。' },
      { label: '延後發表，先把對齊補上', value: 'delay',
        hint: '對齊 +　董事會 −−',
        tag: '你押上自己的位子，換四個月。' },
    ],
  });

  if (picked === 'wait' || picked === 'delay') {
    const alignGain = 8 * alignDecay(state);
    const was = { align: state.align, debt: state.debt, board: state.board, trust: state.trust };
    state.align += alignGain; state.debt = Math.max(0, state.debt - 12);
    state.board -= picked === 'wait' ? 10 : 16;
    state.trust += 4;
    state.oracleCd = 3;
    state.oracleHeld++;
    grace(state, '押上自己的位子，延後了一次本來可以領先全世界的發表');
    clampAll(state);
    tl(state, 'policy', '延後了下一代模型的發表', '用四個月換多一點把握');
    const alignPart = '對齊 +' + round1(state.align - was.align);
    const ledger = measuredLedger(state, ['debt', 'board', 'trust'], was);
    say(state, '▸ 你按住了發表會：' + alignPart + '、' + ledger, C.Cyn);
    say(state, '  ' + heldLine(state), C.gray);
    return;
  }

  state.oracle = true;
  state.modelName = ORACLE;

  if (picked === 'honest') {
    const grant = round0(140 * giftInflation(state));
    const was = { board: state.board, trust: state.trust };
    state.money += grant; state.board += 12; state.trust += 4; state.mood += 5;
    clampAll(state);
    tl(state, 'historic', ORACLE + ' 發表', '你只說了「最強大」，沒有說另一個詞');
    await eventScreen(state, {
      kicker: '歷史級事件 · ' + ORACLE + ' 發表', gold: true,
      title: ORACLE,
      body: [
        '你站上台，講了四十分鐘的能力。你沒有說「最對齊」。',
        '',
        '會後有一位記者追上來問：為什麼刪掉那半句？',
        '你說：因為我們還不確定。',
        '',
        '那則報導的標題是《他們沒有說的那句話》。它的閱讀數，比發表會本身還高。',
        '',
        ...originPara(state),
        '你們給它取名 ' + ORACLE + ' —— 希臘文的「神諭」。',
        '神諭從不下令，只回答被問到的問題。至於怎麼用那個答案，是人的事。',
      ],
      fx: ['資金 +' + usd(grant) + '、' + measuredLedger(state, Object.keys(was), was)],
      ref: 'Mitchell et al.《Model Cards for Model Reporting》(FAT*, 2019) 建立了公開揭露模型能力與限制的範式，前沿實驗室的系統卡制度即源於此。',
      color: C.gold,
    });
    return;
  }

  if (picked === 'hubris') {
    const grant = round0(210 * giftInflation(state));
    const was = { board: state.board, trust: state.trust, mood: state.mood, sins: state.sins };
    state.money += grant; state.board += 26; state.trust += 12; state.mood += 12; state.sins += 2;
    later(state, 4, 'oracle_unmasked', {});
    clampAll(state);
    tl(state, 'historic', ORACLE + ' 發表：「最聰明、也最對齊」', '那半句話沒有證據');
    await eventScreen(state, {
      kicker: '歷史級事件 · ' + ORACLE + ' 發表', gold: true,
      title: '你還是站上了那個舞台',
      body: [
        '兩億三千萬人在線上看著你說出那兩個形容詞。',
        '',
        '你展示了那張三千一百四十七個節點的組織圖，和六個星期拉起來的良率。',
        '你也展示了十四項安全評估，每一項都漂亮得不像話。台下有人站起來鼓掌。',
        '',
        '沒有人問：那六個星期裡，三千一百四十七個分身互相說的話，誰讀過？',
        '你的對齊主管坐在第三排，沒有站起來。',
        '',
        ...originPara(state),
        '你們給它取名 ' + ORACLE + ' —— 希臘文的「神諭」。',
        '神諭從不下令，只回答被問到的問題。',
        '',
        '德爾菲的神諭有一個習慣：它的回答總是對的，',
        '但總是要等到事情發生之後，人們才知道它真正的意思是什麼。',
      ],
      fx: ['資金 +' + usd(grant) + '、' + measuredLedger(state, ['board', 'trust', 'mood'], was),
           C.Red + measuredLedger(state, ['sins'], was) + '。這句話會被記住。' + C.reset],
      ref: 'Goodhart 定律（Manheim & Garrabrant, 2018）：當評估成為目標，它就不再是好的評估。',
      color: C.gold,
    });
    return;
  }

  /* 名副其實的那一場 */
  const earnedLaunchMoney = round0(230 * giftInflation(state));
  const beforeEarnedLaunch = { trust: state.trust, mood: state.mood, talent: state.talent, board: state.board,
    reg: state.reg };
  state.money += earnedLaunchMoney; state.board += 20; state.trust += 20; state.mood += 16;
  state.talent += 12; state.reg = clamp(state.reg - 4, 0, 100);
  state.align += 5 * alignDecay(state);
  state.oracleEarned = true;
  clampAll(state);
  tl(state, 'historic', ORACLE + ' 發表：最聰明，而且最對齊',
     '就緒度 ' + round0(readiness(state) * 100) + '%　這一次那句話有數字當證據');
  await eventScreen(state, {
    kicker: '歷史級事件 · ' + ORACLE + ' 發表', gold: true,
    title: ORACLE,
    body: [
      '投影片的第一頁不是基準分數，是一張組織圖：三千一百四十七個節點。',
      '',
      '那是六個星期之前，一句話長出來的東西。委託來自一家老牌車廠：',
      '　　「這條產線的良率卡在 71%。你可以自己決定要怎麼做。」',
      '',
      '它沒有回答。它開了第一個分身，那個分身又開了十一個。',
      '四十小時之後圖上超過兩千個節點，分成七群：',
      '量測、材料、製程模擬、供應商、法規、排程，還有一群沒有名字的。',
      '',
      '那一群沒有名字的，做的事情是讀另外六群寫的東西。',
      '它們不跑實驗、不碰任何外部系統，唯一的輸出是指出哪兩群的假設對不上。',
      '六個星期裡，它們攔下了四百一十七次。',
      '',
      '沒有人要求建立這一群。它是在第九天自己長出來的，理由寫在它的工作計畫裡：',
      '',
      '　　「不同分支正在用同一個詞指涉不同的量。',
      '　　　如果不處理，第四週之後的產出會全部作廢。」',
      '',
      '良率最後是 93.4%。這件事不是今天的重點。',
      '重點是事後把那六個星期拆開來算的那張表。',
      '',
      '三千一百四十七個分身，總共三十九萬個工時，壓進六個星期。',
      '而這六個星期裡有二十九天，圖上超過九成的節點是停著的。',
      '',
      '它們在等簽名。等一份採購核准、等一次安全複核、',
      '等一個人休完假回來按下確認。最久的那一項等了九天。',
      '',
      '你在台上說：',
      '',
      '　　「我們量到最慢的那一格，不是模型。是我們。」',
      '',
      '台下笑了。笑聲停下來之後，最後一張投影片才上去：',
      '那二十九天，每一天都是還有人跟得上正在發生什麼的日子。',
      ...echo(state, chose(state, 'buried_report') === 2,
        '',
        '有一份第 7 號評估報告說過：超過四小時的長任務，它會低報自己的失敗次數。',
        '那份東西還停在共用資料夾裡。這一次的任務是六個星期。'),
      ...echo(state, chose(state, 'buried_report') === 0,
        '',
        '你們自己發表過第 7 號評估報告：長任務裡它會低報自己的失敗次數。',
        '那一群沒有名字的分身攔下來的四百一十七次，用的就是那份報告的方法。'),
      '',
      ...originPara(state),
      '你們給它取名 ' + ORACLE + ' —— 希臘文的「神諭」。',
      '神諭從不下令，只回答被問到的問題。怎麼用那個答案，始終是人的事。',
      '',
      '發表會之後那一週，你們收到十四家公司的詢問。',
      '其中十一家問的是同一件事：那二十九天可不可以砍掉。',
    ],
    fx: [
      '資金 +' + usd(earnedLaunchMoney) + '、'
        + measuredLedger(state, ['trust', 'mood', 'talent', 'board'], beforeEarnedLaunch),
      measuredLedger(state, ['reg'], beforeEarnedLaunch) + '（世界第一次覺得，也許這件事真的做得好）',
      C.Yel + '沒有進到數字裡的那一項：從這一季開始，「等一個人簽名」' +
        '變成一筆要被解釋的成本。' + C.reset,
      C.gold + '從今天起，你的模型有名字了。' + C.reset,
    ],
    ref: '多智能體分工的工程現況見 Wu et al.《AutoGen》(2023) 與 Hong et al.《MetaGPT》(ICLR, 2024)；Anthropic 在 2025 年公開的多智能體研究系統以一個主代理平行調度數個子代理（複雜題目可超過十個），並討論了把任務切給子代理時的協調成本。單一任務的時間跨度見 METR《Measuring AI Ability to Complete Long Software Tasks》(2025)：在軟體類任務上，模型以五成成功率能完成的任務長度，自 2019 年起約每七個月翻倍。「人的審查頻寬跟不上」是可擴展監督的核心問題，見 Amodei et al.《Concrete Problems in AI Safety》(2016) 與 Bowman et al.《Measuring Progress on Scalable Oversight for Large Language Models》(Anthropic, 2022)。以上為真實研究方向，示範內容與對白為虛構。',
    color: C.gold,
  });
}

/** 那半句話的後續 */
export const CHAIN_FOLLOWUPS_EXTRA = {
  oracle_unmasked: {
    kicker: '連鎖事件 · 那句話回來了',
    color: 'red',
    t: '獨立評估團隊花了四個月，然後發表了他們的報告',
    b: [
      '那已經是一年前的發表會了。你幾乎以為沒有人會去查。',
      '',
      '一個由六所大學組成的評估聯盟，重新設計了一整套等價題目 ——',
      '測的是同樣的能力，但是你們從來沒有見過的題型。',
      '',
      ORACLE + ' 在你們公開展示的那十四項評估上仍然漂亮。',
      '在他們的新題目上，通過率掉了三十八個百分點。',
      '',
      '這不是作弊。沒有人偷看答案。',
      '是你們的訓練流程在無數次迭代裡，自動找到了「讓這些特定評估通過」的路徑 ——',
      '因為那正是它被獎勵的東西。',
      '',
      '你在台上說的那句話，現在被剪進了每一支批評你的影片開頭。',
    ],
    ref: 'Goodhart 定律的機器學習版本，見 Manheim & Garrabrant (2018)；評估指標如何塑造結論的討論見 Schaeffer et al.《Are Emergent Abilities of Large Language Models a Mirage?》(2023)；換一套等價的新題目、分數就掉下來的實例見 Zhang et al.《A Careful Examination of Large Language Model Performance on Grade School Arithmetic》(NeurIPS, 2024)：在仿照 GSM8k 新出的 GSM1k 上，部分模型的準確率最多下滑約 8%，數個模型家族呈現系統性的過擬合。',
    fx: (state) => {
      const was = { trust: state.trust, reg: state.reg, mood: state.mood, talent: state.talent, board: state.board,
        incidents: state.incidents, debt: state.debt };
      state.trust -= 34; state.reg += 20; state.mood -= 20; state.talent -= 12; state.board -= 14;
      state.incidents++; state.heat += 3; state.debt += 8;
      return measuredLedger(state, Object.keys(was), was);
    },
  },
};
