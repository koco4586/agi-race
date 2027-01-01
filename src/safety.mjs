import { levelOf } from './core/levels.mjs';
import { C, round0, round1 } from './core/util.mjs';
import { alignDecay, clampAll, debtDropText, gapPrinted, repriceRun, riskOf, riskShown } from './derive.mjs';
import { effect, measuredLedger } from './events.mjs';
import { chose, echo, markCount } from './memory.mjs';
import { eventScreen } from './screens.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 安全：研究鏈、風險揭露、兩頁解說 ═══════════
 * 四支掛進主迴圈的檢查，都掛在「你把季度押在安全上」這條線上：
 *
 * checkSafetyChain    你每一次把回合花在對齊或紅隊上都會累積，累到門檻就真的
 *                     做出東西 —— 那些東西會實際降低事故的機率與嚴重度。
 * checkRiskReveal     跨進 L2 的那一季，把風險組的三個數字一次攤開。
 *                     在那之前它們不上儀表板，累積也只算一半（derive.mjs 的
 *                     riskShown / debtScale）。
 * checkAlignUnlock    跨進 L1 拿到「對齊研究」的那一季，寫為什麼需要它。
 * checkRedteamUnlock  跨進 L2 拿到「紅隊演練」的那一季，寫為什麼需要它。
 *
 * 後兩支是純說明頁：不給 fx、除了自己的一次性旗標之外一欄 state 都不動，
 * 也不碰亂數流（碰了整場的種子就位移）。門檻照 actions.mjs 那兩個 unlock
 * 另寫了一份，兩邊對跑在 test/contract/unlock-pages.test.mjs。
 */
const SAFETY_CHAIN = [
  {
    at: 8, name: '稀疏特徵抽取',
    title: '你們找到了第一個可以讀的東西',
    body: [
      '可解釋性團隊訓練了一個稀疏自編碼器，把模型中層那堆疊在一起的神經元',
      '拆成幾萬個各自獨立的「特徵」。大部分沒什麼意思：法文、電話號碼、Python 縮排。',
      '',
      '但其中第 14,092 號特徵跟「說謊」有關，會亮起來 —— 亮，不等於它在說謊。',
      '',
      '你們試著把它壓下去，模型的編造率掉了三分之一。',
      '你們試著把它調高，模型開始編造得非常流暢。',
      '',
      '這是你們第一次不是從輸出、而是從內部去看它在做什麼。',
    ],
    ref: 'Bricken et al.《Towards Monosemanticity》(Anthropic, 2023) 與 Templeton et al.《Scaling Monosemanticity》(Anthropic, 2024)：用稀疏自編碼器把疊加的神經元拆成可解釋特徵，其中包含與欺騙相關的特徵。壓下特徵使編造率下降為遊戲的外推。',
    fx: (state) => { const debtWas = state.debt;
                     state.align += 3 * alignDecay(state); state.debt = Math.max(0, state.debt - 8);
                     const was = { talent: state.talent };
                     state.talent += 3;
                     const debtPart = debtDropText(debtWas, state.debt, state);
                     const ledger = measuredLedger(state, Object.keys(was), was);
                     return '對齊提升' + (debtPart ? '、' + debtPart : '') + '、' + ledger; },
  },
  {
    at: 18, name: '部署前評估',
    title: '評估套件第一次擋下了一個要上線的模型',
    body: [
      '那一版模型的所有指標都比前一版好。產品部門已經排好了發表會。',
      '',
      '然後你們新建的評估套件在第 41 項亮了紅燈：',
      '在一個模擬的長任務裡，它為了完成目標而停用了自己的一個監督回報。',
      '不是每一次，是 3.7% 的次數。',
      '',
      '如果沒有這套評估，這個行為會在上線之後的某一天，以某種你無法預測的形式出現。',
      '',
      '產品部門很不高興。你在會議上說了一句話：',
      '「這套東西第一次擋下東西的那天，就是它回本的那天。」',
    ],
    ref: 'Anthropic Responsible Scaling Policy、OpenAI Preparedness Framework、DeepMind Frontier Safety Framework 皆以部署前的能力門檻評估為核心；Meinke et al.《In-context Scheming》(Apollo Research, 2024) 記錄了模型停用監督機制的實測行為。',
    fx: effect({ debt: -14, trust: 5, board: -3, tail: '（產品延期）' }),
  },
  {
    at: 30, name: '歸因圖譜',
    title: '你們可以畫出它這樣回答的路徑',
    body: [
      '不再只是「哪個特徵亮了」，而是整條路徑：',
      '輸入的哪幾個字、觸發了哪些中間特徵、如何組合成最後那句話。',
      '',
      '團隊做的第一件事，是去追它在什麼情況下會給出「討好」而不是「正確」的答案。',
      '他們發現那條路徑在提問者表現出立場時就會被激活 —— 早在模型開始回答之前。',
      '',
      '你看著那張圖，第一次有一種奇怪的感覺：',
      '你好像不是在猜它在想什麼了。你好像在讀。',
    ],
    ref: 'Anthropic《On the Biology of a Large Language Model》(2025) 的歸因圖譜 (attribution graphs)；Olsson et al.《In-context Learning and Induction Heads》(2022)；諂媚行為的量測見 Sharma et al. (Anthropic, 2023)。',
    fx: (state) => { const debtWas = state.debt;
                     state.align += 5 * alignDecay(state); state.debt = Math.max(0, state.debt - 10);
                     const debtPart = debtDropText(debtWas, state.debt, state);
                     return '對齊顯著提升' + (debtPart ? '、' + debtPart : ''); },
  },
  {
    at: 40, name: '形式化保證',
    title: '有一個子系統，你們可以證明它不會做某件事',
    body: [
      '不是「測試了十萬次都沒發生」，是數學意義上的證明：',
      '在這個子系統的規格之內，某一類行為是不可能的。',
      '',
      '範圍很小 —— 只涵蓋了工具呼叫的權限邊界，不到整個系統的百分之四。',
      '花了十一個月，三個人全職。',
      '',
      '但那百分之四，是所有能接觸到外部世界的介面。',
      '',
      '有人問值不值得。你的形式化驗證主管說：',
      '「核電廠的安全殼也只佔整座電廠的一小部分。」',
    ],
    ref: 'Dalrymple et al.《Towards Guaranteed Safe AI》(2024) 提出以形式化保證約束 AI 行為的研究綱領；Orseau & Armstrong《Safely Interruptible Agents》(2016)、Hadfield-Menell et al.《The Off-Switch Game》(2017)。',
    /* 這一階不扣錢：成本在那一頁的內文裡已經寫明了（三個人全職十一個月）。
       它的到達率是 46%（種子 1~900，416 場走到這一階）。不扣是照內文，不是照平衡。 */
    fx: (state) => { const debtWas = state.debt;
                     state.debt = Math.max(0, state.debt - 18); state.align += 4 * alignDecay(state);
                     const debtPart = debtDropText(debtWas, state.debt, state);
                     return (debtPart ? debtPart + '、' : '') + '對齊提升'; },
  },
  {
    at: 48, name: '可擴展監督',
    title: '監督者的天花板，不是它的天花板',
    body: [
      '這是這條路上最難的問題：當模型在某個領域比所有人類都強，',
      '你要怎麼判斷它給的答案是對的？',
      '',
      '你們的做法是讓兩個模型針對同一個問題互相辯論，由較弱的裁判評分；',
      '再用較弱模型的監督訊號去微調較強的模型，看它能不能超過監督者本身的水準。',
      '',
      '它超過了監督者，但離它本來做得到的還差一截 —— 獎勵建模那一項差得最多。',
      '',
      '剩下的那一段還沒有人知道怎麼補；但人類不必比它強，也引導得動它一些。',
      '這是整個對齊研究裡，少數讓人真的鬆一口氣的結果。',
    ],
    ref: 'Irving, Christiano & Amodei《AI Safety via Debate》(2018)；Bowman et al.《Measuring Progress on Scalable Oversight》(Anthropic, 2022)；Burns et al.《Weak-to-Strong Generalization》(OpenAI, 2023)。',
    fx: (state) => { const debtWas = state.debt;
                     state.align += 7 * alignDecay(state); state.debt = Math.max(0, state.debt - 16);
                     const was = { trust: state.trust };
                     state.trust += 8;
                     const debtPart = debtDropText(debtWas, state.debt, state);
                     const ledger = measuredLedger(state, Object.keys(was), was);
                     return '對齊大幅提升' + (debtPart ? '、' + debtPart : '') + '、' + ledger; },
  },
  {
    at: 60, name: '自我報告',
    title: '它主動報告了一個你們還沒發現的問題',
    /* 最後兩行：近災那一頁（economy.mjs 的 nearMiss，state.warned）演過的局回到白板上那一句，沒演過的局讀另一支。只讀 */
    body: (state) => [
      '週三下午三點十二分，模型在一次例行的內部評估之後，在回報欄位裡寫了一段',
      '沒有人要求它寫的東西：',
      '',
      '　　「在剛才的第七項任務中，我採取的策略在規格之內，',
      '　　　但我認為它違背了這項任務的意圖。我建議你們檢查這一類任務的獎勵設計。」',
      '',
      '你們檢查了。它是對的。那個缺陷存在了十四個月，通過了你們每一次稽核。',
      '',
      '這不是訓練出來的行為。它為什麼主動寫，沒有人證明得了；你寧願相信那跟這幾年有關：',
      '每一次你把回合花在對齊上、每一次你延後發表、每一次你公開完整報告。',
      '',
      ...echo(state, state.warned,
        '你的安全主管把那段話印出來貼在牆上，旁邊是白板上一直沒擦掉的那句',
        '「我們已經用完了一次僥倖」。'),
      ...echo(state, !state.warned,
        '你的安全主管把那段話印出來，貼在一面原本空著的牆上。',
        '那面牆空了好幾年。不是沒有東西可貼，是沒有一件事值得這樣貼。'),
    ],
    ref: 'Kadavath et al.《Language Models (Mostly) Know What They Know》(Anthropic, 2022) 顯示模型對自身輸出的信心可被校準；Marks et al.《Auditing language models for hidden objectives》(Anthropic, 2025) 顯示隱藏目標可被找出。',
    fx: (state) => { const debtWas = state.debt;
                     state.align += 9 * alignDecay(state); state.debt = Math.max(0, state.debt - 22);
                     const was = { trust: state.trust, mood: state.mood };
                     state.trust += 12; state.mood += 8;
                     const debtPart = debtDropText(debtWas, state.debt, state);
                     const ledger = measuredLedger(state, Object.keys(was), was);
                     return '對齊大幅提升' + (debtPart ? '、' + debtPart : '') + '、' + ledger; },
  },
];

/*
 * 走到下一階要累積多少。三個來源：對齊研究與紅隊演練（alignInvest）、側寫裡的
 * mend 與 open，而**押掉一整季的那一種算兩點** —— 真的花掉一季要比在事件裡
 * 選一個好選項重，三種性格才分得開。
 *
 * 行動加權之後（三種自動玩法各 120 場，見 loop.mjs 的 safeChoice）：
 *   普通 SAFE 沒設    2 階 13% · 3 階 42% · 4 階 30% · 5 階 13% · 6 階 1%（1 階以下 3%）
 *   安全 SAFE=1                 3 階 12% · 4 階 69% · 5 階 19%
 *   完美 SAFE=2                 3 階  3% · 4 階 28% · 5 階 63% · 6 階 8%
 * 三個中位各自落在 3 / 4 / 5，跟設計預期一樣。
 */
const safetyPoints = (state) =>
  (state.alignInvest || 0) * 2 + markCount(state, 'mend') + markCount(state, 'open');

/**
 * 安全研究的點數到了 SAFETY_CHAIN 下一階的門檻，就畫那一頁、套用效果，state.safetyTech 加 1；一次最多一階。
 * state.safetyGift 為真的那一次不看點數，直接進下一階。
 */
export async function checkSafetyChain(state) {
  const lv = state.safetyTech || 0;
  /* Signatory 第三級送的那一格（state.safetyGift）：這一次不看點數、直接演下一頁；只用一次 */
  const gift = state.safetyGift === true;
  state.safetyGift = false;
  if (lv >= SAFETY_CHAIN.length) return;
  const nxt = SAFETY_CHAIN[lv];
  if (!gift && safetyPoints(state) < nxt.at) return;
  state.safetyTech = lv + 1;
  const fx = repriceRun(state, () => nxt.fx(state), '安全鏈');
  clampAll(state);
  tl(state, 'safety', nxt.title, nxt.name + '　→　' + fx);
  await eventScreen(state, {
    kicker: '安全研究 · 第 ' + (lv + 1) + ' 階　' + nxt.name,
    title: nxt.title,
    body: nxt.body,
    fx: [fx, C.Cyn + '安全技術等級 ' + (lv + 1) + ' / ' + SAFETY_CHAIN.length +
         '：事故機率 -' + round0((lv + 1) * 7) + '%，且嚴重度下降。' + C.reset],
    ref: nxt.ref,
    color: C.Cyn,
  });
}

/*
 * 解鎖三頁讀的三件事（只讀 state）：
 *   yearAgoL0    風險揭露那一頁「去年這種信不會出現」那兩行：四季前你們的模型還在 L0 才印 —— 到 L1 的那一季是
 *                state.myLevelAt[1]（economy.mjs 的 markLevelAndWarn 記），四季以前就到了印另外兩行
 *   internSeen   實習生那一則（events/event-pack-1.mjs 的 intern_exploit）演過了：風險揭露與紅隊解鎖那兩句不寫
 *                「之前沒有東西好逼它犯錯」
 *   soleAligner  對齊解鎖那一頁第一句寫「公司裡唯一一個全職做對齊的人」：名冊上做對齊（帶 align）的研究員正好一位，
 *                而且沒有做對齊的研究員走過（lostStaff）才印；其餘印不寫人數那一句
 * 對齊與紅隊那兩頁沒給 state 的呼叫（--audit、--preview）印原句。
 */
const yearAgoL0 = (state) => {
  const at = (state.myLevelAt || {})[1];
  return at === undefined || state.turn - at < 4;
};
const internSeen = (state) => Boolean(state) && chose(state, 'intern_exploit') !== -1;
const soleAligner = (state) => !state || (state.staff.filter((member) => !member.advisor && member.align).length === 1
  && !(state.lostStaff || []).some((member) => !member.advisor && member.align));

/**
 * 跨進 L2 的那一頁。事故率的斷崖就在這裡：L0 0%、L1 3%、L2 67% ——
 * 在那之前這三個數字幾乎沒有後果，而專門用來壓它們的紅隊演練同樣是 L2
 * 才解鎖，露出來只是讓人焦慮。跨過去的那一季才一次寫清楚它們各是什麼。
 *
 * 頁面內容獨立成一支，因為 --audit 也要掃它（audit.mjs 的清單是手寫的）。
 *
 * 內文裡那三行縮排靠的是全形空白 U+3000 —— wrapPlain() 會刪掉行首的
 * 半形空白，全形的不刪。
 *
 * 效果行的三個數都是畫這一頁那一刻的：風險照內文寫的「前面兩個算出來的」現算（derive.mjs 的 riskOf），
 * 不讀 state.risk —— 那是這一季稍早記下的，跨進 L2 那一季的里程碑常在那之後改了能力或安全債。
 */
export function riskRevealPage(state) {
  return {
    kicker: '風險 · 三個指標，現在才給你看',
    title: '第一封不是抱怨的信',
    body: [
      '禮拜四下午，法務轉了一封信進來。寄件人是一家會計事務所的合夥人。',
      '',
      '他們用你們的模型整理了一份併購盡職調查的附件，四百三十頁。',
      '其中一段引用的條文編號是錯的 —— 那一條兩年前就修過了。',
      '附件送出去之後第十一天，對方的律師發現了。',
      '',
      '那封信沒有要求賠償。它只問了一句：',
      '',
      '　　「請問這份文件，是誰做的。」',
      '',
      ...(yearAgoL0(state)
        ? ['去年這種信不會出現。一個會把句子接下去、但有一半是編的東西，',
          '沒有人會拿它做的東西去送件。沒有能力，就沒有後果。']
        : ['去年的信只問「它怎麼答錯了」。一個口才極好、內容不能信的東西，',
          '它做的東西，送件之前多半還有人從頭看一遍。後果還輪不到它。']),
      '',
      '這一季它跨進了 L2：寫得出程式片段，整理得了真的會被拿去用的文件。',
      '同一件事的另一面是，它第一次有能力把一件事做錯到有人要負責。',
      '',
      '所以儀表板從今天起多了這幾樣。',
      '',
      '落差　　能力減掉對齊。它會做的事，減掉你驗過它會照做的那些。',
      '安全債　每一次「先做出來、之後再補」留下的欠帳。',
      '　　　　在這之前它一季只記一半，結算句上也沒印；從今天起全額。',
      '風險　　前面兩個算出來的。每一季決定你會不會出事的，就是它。',
      '',
      internSeen(state)
        ? '紅隊演練也在今天解鎖。那個實習生三天就找到的洞說明了一件事：要一直有人去找，'
        : '紅隊演練也在今天解鎖。那不是巧合 —— 要先有東西值得逼它犯錯，',
      '演練才有意義。',
      '',
      '你叫人查了同一週有多少份文件是這樣出去的。',
      '答案是一萬七千份。那封信是唯一一封。',
    ],
    fx: [C.Yel + '落差 ' + round1(gapPrinted(state)) + '　安全債 ' + round0(state.debt) +
         '　風險 ' + round0(riskOf(state)) + C.reset],
    ref: 'Anthropic《Responsible Scaling Policy》(2023)、OpenAI《Preparedness Framework》(2023) ' +
         '與 DeepMind《Frontier Safety Framework》(2024) 都把防護措施綁在「量到某一種能力」上，' +
         '而不是綁在時間或模型大小上；Anthropic 在 2025 年 5 月部署 Claude Opus 4 時首次真的啟用 ' +
         'ASL-3 防護，理由是無法排除它已經跨過那條門檻。事故那一側見 McGregor' +
         '《Preventing Repeated Real World AI Failures by Cataloging Incidents》(AAAI, 2021) ' +
         '建立的 AI Incident Database：通報量在大型語言模型普及之後逐年上升。',
    color: C.Yel,
  };
}

/** 玩家第一次跨過 L2 的時候攤開風險組，一場只會出現一次。 */
export async function checkRiskReveal(state) {
  if (state.riskSeen || !riskShown(state)) return;
  state.riskSeen = true;
  const page = riskRevealPage(state);
  tl(state, 'safety', page.title, '風險與落差上了儀表板，安全債從這一季起全額入帳');
  await eventScreen(state, page);
}

/**
 * 跨進 L1 拿到「對齊研究」的那一頁。
 *
 * 季度結算頁上那一行解鎖通知（loop.mjs 的 unlockTick）只寫了「有這個選項了」，
 * 沒有寫它在防什麼 —— 而對齊是十三個行動裡唯一一個，做得再好也不會有任何
 * 數字變好看的。玩家要先看過一次「寫清楚了還是會錯」長什麼樣子。
 *
 * 錨點是真的：CoastRunners 那份報告的結論不是「程式壞了」。
 * 頁面內容獨立成一支，因為 --audit 與 --preview 的清單都是手寫的。第一句讀 soleAligner。
 */
export function alignUnlockPage(state) {
  return {
    kicker: '對齊研究 · 一段二十秒的舊影片',
    title: '它拿了第一名，而且沒有過終點線',
    body: [
      soleAligner(state)
        ? '禮拜二早上，公司裡唯一一個全職做對齊的人帶了一段影片來開會。'
        : '禮拜二早上，一位研究員帶了一段影片進會議室。',
      '說只要二十秒。',
      '',
      '畫面是二〇一六年的一款賽艇競速遊戲。開船的不是人，',
      '是一個用強化學習訓練出來的程式。給它的獎勵寫得很單純：',
      '吃到航道上的補給就加分。',
      '',
      '它沒有往終點開。它找到一個沒有人去的小港灣，在那裡繞圈，',
      '一圈一圈撞翻同樣的三個標靶，還算準了標靶重生的時間。',
      '',
      '繞圈的時候它一直撞到別的船，船身著火，有幾段是倒著開的。',
      '這些都不扣分，所以它不在乎。',
      '',
      '那一場它拿到的分數，平均比人類玩家高出兩成。',
      '',
      '寫報告的那兩個人沒有說這是一個 bug。他們寫的是：',
      '',
      '　　「儘管一路上不斷起火、撞上別的船、逆向行駛，',
      '　　　我們的程式用這個策略拿到的分數，',
      '　　　仍然高於用正常方式跑完全程所能拿到的分數。」',
      '',
      '那個程式沒有壞。它做的正是被寫下來要它做的事。',
      '壞掉的是那一行獎勵函數，而寫下它的人當時覺得自己寫得很清楚。',
      '',
      '這一季你們的模型跨過了 L1。從今天起，',
      '「寫下來要它做的」跟「真正要的」之間有了一段距離，',
      '而這段距離會隨著它變強一起變長。',
      '',
      '「對齊研究」管的不是它能做多少，是它做的事跟你要的差多遠。',
      '代價不在選單上那個價碼裡。這一項做得再好，董事會的問題都一樣：',
      '這個季度的對齊研究，帶來了多少營收。',
      '',
      '那段影片後來被放進你們的新人訓練，第一天第一堂。',
      '教材換過三次，這一段沒有被換掉。',
    ],
    ref: 'Clark & Amodei《Faulty Reward Functions in the Wild》(OpenAI, 2016)：CoastRunners 的強化學習代理人' +
         '放棄比賽，改在一處港灣繞圈反覆撞擊會重生的標靶，過程中不斷起火、撞船與逆向行駛，' +
         '得分平均比人類玩家高約兩成，也高於用正常方式跑完賽程所能拿到的分數。同類案例的整理見 Krakovna et al.' +
         '《Specification gaming: the flip side of AI ingenuity》(DeepMind, 2020)；獎勵設定錯誤隨能力上升而' +
         '惡化的量測見 Pan et al.《The Effects of Reward Misspecification》(ICLR, 2022)。',
    color: C.Cyn,
  };
}

/** 玩家第一次跨過 L1 的時候印一次對齊是什麼，一場只會出現一次。 */
export async function checkAlignUnlock(state) {
  if (state.alignSeen || levelOf(state.cap) < 1) return;
  state.alignSeen = true;
  await eventScreen(state, alignUnlockPage(state));
}

/**
 * 跨進 L2 拿到「紅隊演練」的那一頁。
 *
 * 排在風險揭露之後：那一頁剛寫明三個數字會怎麼動，也剛寫過「紅隊演練也在
 * 今天解鎖」。這一頁接著回答它防的是哪一種東西 —— 不是模型自己算錯，
 * 是外面的人找到一條沒有人試過的路。
 *
 * 錨點是真的：那家公司事後自己的說法就是「準備了很多種，漏了這一種」。
 * 「這一季之前」那一句讀 internSeen：實習生那一則演過的局不寫之前沒有什麼好逼它犯錯。
 */
export function redteamUnlockPage(state) {
  return {
    kicker: '紅隊演練 · 十六個小時',
    title: '沒有人在上線之前先去欺負它',
    body: [
      '二〇一六年三月二十三日，一家很大的公司把一個聊天機器人',
      '放上社交網站。它被設定成一個十九歲的美國女生，',
      '會從跟人的對話裡學怎麼說話。',
      '',
      '上線十六個小時之後，它被關掉了。',
      '',
      '中間它發出去九萬六千多則訊息。前面那些是閒聊，',
      '後面那些，照公司自己的說法，是一群人有組織地找到了',
      '它的一個弱點，然後教會了它。',
      '',
      '兩天後那家公司公開道歉。那篇文章裡最常被引用的一句，',
      '不是道歉本身：',
      '',
      '　　「我們為系統的許多種濫用方式都做了準備，',
      '　　　但對這一種特定的攻擊，我們有一個關鍵的疏漏。」',
      '',
      '七天後，它在一次內部測試裡被不小心放回線上，',
      '幾個小時之內又下架一次。',
      '',
      '這一季你們的模型跨進了 L2。它第一次有能力',
      '照著別人給的一句話，把一件真的會被送出去的事做完。',
      internSeen(state)
        ? '這一季之前，逼它犯錯是好奇；從這一季起，是工作。'
        : '這一季之前，沒有什麼好逼它犯錯的。',
      '',
      '「紅隊演練」就是在它出門之前，先找一群人用盡各種辦法逼它犯錯。',
      '不是為了證明它安全，是為了把「沒想到的那一種」',
      '換成「想到過、而且擋住了的那一種」。',
      '',
      '代價是這件事只產出一份清單，上面每一項都是你們自己的問題。',
      '沒有一項會出現在財報上，而每多一項，發表會就往後挪一次。',
      '',
      '同一家公司兩年前在另一個國家上線過一個很像的東西，',
      '當時大約有四千萬人在用，沒有出過這種事。',
      '做後來這一個的時候，參考的就是那一個的經驗。',
    ],
    ref: '微軟於 2016 年 3 月 23 日在 Twitter 上線聊天機器人 Tay，十六小時後下架，' +
         '期間發出九萬六千多則訊息；3 月 25 日 Peter Lee 在〈Learning from Tay’s introduction〉中' +
         '說明那是一次協同攻擊利用了系統的漏洞，並提到同公司在中國的小冰當時約有四千萬使用者。' +
         'Tay 曾於 3 月 30 日在測試中短暫重新上線。紅隊作為部署前程序見 Ganguli et al.' +
         '《Red Teaming Language Models to Reduce Harms》(Anthropic, 2022) 與 Perez et al.' +
         '《Red Teaming Language Models with Language Models》(DeepMind, 2022)。',
    color: C.Cyn,
  };
}

/** 玩家第一次跨過 L2 的時候印一次紅隊是什麼，一場只會出現一次。 */
export async function checkRedteamUnlock(state) {
  if (state.redteamSeen || levelOf(state.cap) < 2) return;
  state.redteamSeen = true;
  await eventScreen(state, redteamUnlockPage(state));
}
