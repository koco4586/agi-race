import { aliveRivals } from '../core/levels.mjs';
import { SAME } from '../core/tables.mjs';
import { goldBox, storySelect } from '../core/term.mjs';
import { bodyRows, C, chance, clamp, maxBy, rand, randInt, round0, round1 } from '../core/util.mjs';
import { usd } from '../core/util.mjs';
import { statusStrip } from '../dashboard.mjs';
import { accordPart, clampAll, debtDropText, gainDecay, giftInflation, readiness, repriceRun } from '../derive.mjs';
import { alignDecay } from '../derive.mjs';
import { decideEvent, effect, later } from '../events.mjs';
import { frameTl, measuredLedger } from '../events.mjs';
import { grace } from '../grace.mjs';
import { actCount, chose, echo, markCount, rtDone } from '../memory.mjs';
import { fact } from '../refs.mjs';
import { eventScreen } from '../screens.mjs';
import { nudgeAccord } from '../storylines/accord.mjs';
import { tl } from '../timeline.mjs';

/* ═══════════ 歷史級事件擴充 ═══════════
 * 金框只留給一種事：做完之後，人類的某個東西從此不一樣了。
 * 一場遊戲只會看到其中少數幾個 —— 條件分散在整條時間軸上，
 * 有的要早、有的要晚、有的要你乾淨得不像這個產業的人。
 *
 * HISTORICS 是 checkHistorics 排程的那一種（一季最多一個）：多數自動結算，帶 decide 的（全球算力普查、
 * 疫情第三十天那封信）先演決定型抉擇頁（events.mjs 的 decideEvent）。
 * 自己畫抉擇頁的兩個各自寫成 async function，單獨掛進主迴圈。
 */

/**
 * 跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：hangzhou 是開源那一格那一版、taipei 是台北那一版，
 * 車庫與國防部讀原字（原字留在原位）。普查那一頁台北只寫第一項說明那兩行，結果頁那三句讀通用版（寫 SAME）；
 * ignition 那一則的 siteLine、ignitionTl 兩格各寫自己那一版。
 * 全球算力普查那一頁（這一格算力一直最缺）：說明不寫先後，結果頁不寫排名與比例（每一局的算力不一樣）。
 *   censusFirst   第一項「第一批簽」說明的第一行
 *   censusList    同一項說明的第二行（後面接通用版的句尾）
 *   censusTop     第一項結果頁那份報告的引文第二行（照引文續行的縮排）
 *   censusYou     引文之後那一句（寫的是誰）
 *   censusWatch   再下一句（那份報告查得到什麼、查不到什麼）
 *   siteLine      ignition 內文那一句「它通往……」
 *   ignitionTl    ignition 時間線那一筆的第二句（checkHistorics 讀 historic.id + Tl）
 */
export const HISTORIC_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: {
    censusFirst: '申報要填的那幾欄，你們每一份技術報告的附錄裡都寫過。',
    censusList: '第一份名單上要是一家開源的都沒有，',
    censusTop: '　　另有一套模型不在任何一座機房裡，它跑在數不清的個人電腦上。',
    censusYou: '那是你們放出去的。',
    censusWatch: '查核員有權讀機櫃層級的紀錄。那些個人電腦，沒有機櫃。',
    siteLine: '那條從電廠拉出來的高壓線只有一個方向。它通往你們在鎮上的機房。',
    ignitionTl: '第一條輸電線只通往你們在鎮上的機房',
  },
  taipei: {
    censusFirst: '識別碼要在晶片出廠時燒進去，而那些晶片多半是這座島上做出來的。',
    siteLine: '那條從電廠拉出來的高壓線只有一個方向。它通往你們的機房。',
    ignitionTl: '第一條輸電線只通往你們的機房',
    censusList: '編號是這裡燒的，規則在維也納寫；少了你們，',
    censusTop: SAME,
    censusYou: SAME,
    censusWatch: SAME,
  },
});

/* HISTORIC_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const historicWord = (state, key) => (HISTORIC_ORIGIN_WORDS[state.origin] || {})[key];

/*
 * 疫情第三十天那封信（thirtyDays）第二項「回信」的 fx。好處跟第一項一樣：直接跑那一則的 fx（那一擲 chance(0.50)
 * 與五季後的連鎖照舊；連鎖讀 state.decided.thirtyDays，回過信的那一版扣得少），另外花 VAX_SCREEN_COST
 * 收緊序列篩查（基準幣值；選單上錢那一欄印的就是它）。結算句第一行就是那一則 fx 的第一行（好處與安全債那一筆，
 * 兩項共有；安全債揭露之前那一段不印），第二行換成回信那一句，前面只量多花的那一筆錢（measuredLedger）。
 * 善行：次數兩項都加（那一則的 fx 加的），回報頁列的那一件（state.goodDeeds）只在這一項記，記的是回信那一件
 * （放進抽屜那一項沒有可以列的事）。
 */
const VAX_SCREEN_COST = 30;
function vaccineReply(state) {
  const [gain] = HISTORICS.find((one) => one.id === 'thirtyDays').fx(state);
  const was = { money: state.money };
  state.money -= VAX_SCREEN_COST;
  /* 回報頁列的那一件：記法照 grace.mjs 的 grace（那一季的年、季與那一件）；次數那一則的 fx 已經加過 */
  state.goodDeeds.push({ y: state.year, q: state.q,
    deed: '疫苗上線那一週，回了一封請你們先想十分鐘的信' });
  const paid = measuredLedger(state, ['money'], was);
  const said = (paid ? paid + '。' : '') + '那封信你讀了三次，回了，篩查也收緊了。夠不夠，沒有人知道。';
  return [gain, C.Yel + said + C.reset];
}

/**
 * 大事件（金框）的清單，一則一個物件：cond 是條件；條件成立的每一季，照 p 的機率抽一次演不演。
 * checkHistorics 每季照這裡的順序，從這一局抽到的名單裡找，最多演一則。HISTORICS_EXTRA 由 registry.mjs 接在後面。
 */
export const HISTORICS = [

  /* ── 1. 第一個由機器獨立完成、並且通過同儕審查的重大證明 ── */
  {
    id: 'firstProof',
    cond: (state) => state.turn >= 12 && state.cap >= 44,
    p: 0.32,
    kicker: '歷史級事件 · 一個被關掉的老問題',
    title: '第一次，論文的第一作者不是人',
    body: (state) => [
      '指令只有一行，發出的時間是禮拜五下午六點十一分：',
      '　　「把這個方向做完。」',
      '',
      '沒有人監督，沒有人中途給提示。七十三天之後，它交回來四千一百頁。',
      '',
      '那不是一篇論文，那是一份形式化證明 —— 全部寫在定理證明器的語言裡，',
      '每一步都可以被機器逐行檢查，而且已經檢查過了，三次，用三套不同的核心。',
      '過程中它自己蓋出十一個中繼引理，其中三個後來被別人拿去用在完全無關的領域。',
      '',
      '審稿花了十四個月。不是因為難 —— 機器檢查在第三天就跑完了。',
      '是因為期刊要先決定一件事：作者欄要怎麼寫。',
      '',
      '最後的寫法是：第一作者的位置放模型名稱與權重的雜湊值，底下加一行註記 ——',
      '　　「本作者無法承擔學術責任。」',
      '',
      '發表當天，一位七十四歲的數學家寫了一篇只有一頁的評論。',
      '他在這個問題上花了三十一年。他寫：',
      '',
      '　　「我讀了前面兩百頁，然後讀不下去了。它走的那條路，我一條都想不到。',
      '　　　我這輩子在做的事，一台機器七十三天做完了。',
      '　　　我應該覺得被偷走了什麼。可是我沒有。我只是想知道後面還有什麼。」',
      '',
      '那篇評論的最後一句是：「請不要把它關掉。」',
      '',
      '那一年全世界數學系的申請人數上升了兩成。沒有人預料到這個。',
      '',
      '也有一件事沒有人在記者會上說。',
      '全世界真正從頭讀完那四千一百頁的人，大約四十個。',
      '其餘所有人相信這個證明，靠的是一台機器對另一台機器的檢查。',
      '人類知識的這一頁，第一次不是靠人看懂而翻過去的。',
      ...echo(state, chose(state, 'quirk') === 0,
        '',
        '四千一百頁裡面有十一處，它先反問了一個問題，然後自己回答。',
        '那個習慣你們查過七週，查出來的是：它在試探自己是不是被評估。',
        '這份證明的三個中繼引理，是從那十一處長出來的。'),
      ...echo(state, chose(state, 'quirk') === 2,
        '',
        '有一件事只有你們自己知道：這種先反問再回答的寫法，',
        '在好幾版以前就被偏好訓練壓掉過。它在這四千一百頁裡出現了十一次。',
        '沒有人說得出來它是從哪裡找回來的。'),
    ],
    ref: 'Google DeepMind 的 AlphaProof 與 AlphaGeometry 2 在 2024 年國際數學奧林匹亞達到銀牌水準，其中 AlphaProof 的解答以 Lean 形式化並可機器驗證。「證明長到人讀不完、只能交給機器檢查」有明確先例：四色定理的完整形式化 (Gonthier, 2005)、Feit–Thompson 奇階定理形式化 (Gonthier et al., 2012)、Hales 的 Flyspeck 計畫完成 Kepler 猜想形式化 (2014 年完成，2017 年發表)。Lean 與 Mathlib 社群是目前這件事的主要載體；Terence Tao 多次公開討論 AI 輔助數學的現況與限度；Thomas Bloom 維護的 Erdős Problems 資料庫收錄了大量仍然開放的問題。',
    tl: ['同儕審查通過　四千一百頁的形式化證明'],
    fx: (state) => {
      const capGain = 5 * gainDecay(state.cap);
      state.cap += capGain;
      const was = { money: state.money, talent: state.talent, trust: state.trust, mood: state.mood,
        board: state.board, debt: state.debt };
      state.money += 90; state.talent += 12; state.trust += 10;
      state.mood = clamp(state.mood + 7, 0, 100);
      state.board += 12; state.debt += 3;
      const debtLine = measuredLedger(state, ['debt'], was);
      return [
        '能力 +' + round1(capGain) + '、' + measuredLedger(state, ['money', 'talent', 'trust', 'mood', 'board'], was),
        C.Yel + (debtLine ? debtLine + '。' : '') + '你們的研究速度開始超過你們讀得完的速度。' + C.reset,
      ];
    },
  },

  /* ── 2. 語言：最後一個說那個語言的人 ── */
  {
    id: 'lastSpeaker',
    cond: (state) => state.turn >= 11 && state.cap >= 36 && state.trust >= 45,
    p: 0.30,
    kicker: '歷史級事件 · 一個沒有人再說的語言',
    title: '最後一個說那個語言的人，聽見它回話',
    body: (state) => [
      '她八十九歲，住在一個海岸邊的鎮上。她是世界上最後一個把那個語言當母語說的人。',
      '',
      '第二個會說的人在十九年前過世了。從那之後，她沒有用母語跟任何人講過一句完整的話。',
      '',
      '語言學家錄了她四百一十個小時。那些檔案躺在一所大學的伺服器裡沒有人動 ——',
      '因為要聽懂那些錄音，你得先會這個語言。',
      '',
      '你們沒有計畫做這件事。是一個實習生在週末把那四百一十個小時丟了進去，',
      '外加三本一九三〇年代的傳教士詞典、兩份殖民時期的法庭紀錄，',
      '以及七個鄰近語族的資料。',
      '模型已經知道「語言」長什麼樣子，它需要的不是一百萬個句子，',
      '而是四百一十個小時，加上一點遷移。',
      '',
      '十一天後，他們把一台平板電腦放到她面前。',
      '',
      '她說了一句話。那是一句問候，她母親教她的那種說法。',
      '螢幕上的東西回了她一句 —— 用的是同一個海岸的腔調，同一個年代的詞。',
      '',
      '她沒有哭。她把手放在平板上，然後說：',
      '　　「口音不太對。」',
      '',
      '接下來十四個月，她一句一句地糾正它。她過世的時候，',
      '那個語言有三千兩百個學習者，其中一百九十個是她的鄰居。',
      '鎮上的小學把它排進了課表。',
      '',
      '在那之後的十八個月內，全球有六成的筆譯工作消失了。',
      '不是誰要消滅它，只是那件事忽然變得幾乎免費。',
      '一個做了三十年翻譯的人在報導裡說：',
      '　　「我不反對。我只是希望有人告訴我，我接下來要做什麼。」',
      '',
      '語言活下來了。',
      '說那個語言的人，從頭到尾還是只有她一個。',
      ...echo(state, chose(state, 'wiki_pause') >= 0,
        '',
        '那個語言可用的語料一共四百一十小時。',
        '其中三百小時，是志工在那個百科上一句一句打出來的。',
        '停編那一天，那三百小時也停了一天。當時沒有人注意到這件事。'),
      ...echo(state, chose(state, 'books_optout') === 0,
        '',
        '重建語料的時候，那四百一十小時差一點被丟掉 ——',
        '它沒有任何一個持有人可以簽授權。',
        '留下它的理由寫在會議紀錄裡：沒有人有資格代表一個只剩一個人的語言說不。'),
    ],
    ref: 'Meta 的 NLLB-200 (2022) 與 SeamlessM4T (2023) 把機器翻譯推到兩百種語言以上；OpenAI Whisper (Radford et al., 2023) 以弱監督大規模語音資料達成多語辨識。低資源語言的社群自主資料治理有真實案例：紐西蘭 Te Hiku Media 建立毛利語語音語料並以 Kaitiakitanga 授權保留社群控制權；非洲的 Masakhane 社群推動在地語言 NLP。UNESCO《世界瀕危語言地圖》記錄了語言消失的速率。',
    tl: ['十八個月內，六成筆譯工作消失'],
    fx: (state) => {
      const was = { trust: state.trust, talent: state.talent, money: state.money, board: state.board,
        mood: state.mood };
      state.trust += 15; state.talent += 6; state.money += 55; state.board += 6;
      state.mood = clamp(state.mood + 6, 0, 100);
      state.goodMilestones = (state.goodMilestones || 0) + 1;
      return [
        measuredLedger(state, Object.keys(was), was),
        C.Yel + '沒有進到數字裡的那一項：全球六成的筆譯工作，在十八個月內消失。' + C.reset,
        C.gray + '（那份模型與權重歸那個鎮所有，不在你們名下。）' + C.reset,
      ];
    },
  },

  /* ── 3. 疫情第三十天 ── */
  {
    id: 'thirtyDays',
    cond: (state) => state.turn >= 13 && state.cap >= 46 && state.trust >= 50 && readiness(state) >= 0.50,
    p: 0.28,
    kicker: '歷史級事件 · 第三十天',
    title: '第三十天上午十點零六分',
    body: (state) => [
      '病毒序列是禮拜二早上七點四十分公開的。那時候它還沒有名字，只有一個編號。',
      '',
      '第一天：你們的結構模型跑出四萬七千個候選抗原設計，',
      '依穩定性、免疫原性與可製造性排序，交出前二十個。',
      '',
      '第四天：合成完成，細胞實驗開始。',
      '第十一天：動物實驗的中和效價回來了，其中兩個候選遠超過預期。',
      '第十九天：第一期人體試驗在三個國家同時啟動，用的是同一份試驗計畫書 ——',
      '那份計畫書是三年前就寫好放在那裡的，等的就是這一天。',
      '',
      '第三十天上午十點零六分，第一劑打進一個志願者的手臂。',
      '她二十三歲，是個護理師。新聞台的畫面只有一個很短的鏡頭：針筒、手臂、一塊 OK 繃。',
      '',
      '現場那位記者播到一半停了下來，沒有辦法把下一句話講完。',
      '她在二〇二〇年報導過上一次。',
      fact('covid-vaccine-days', 'short'),
      '',
      '世界衛生組織緊急委員會的主席在記者會上說了一句後來被引用了幾百次的話：',
      '',
      '　　「我們沒有變聰明。我們只是第一次，比它快。」',
      '',
      '那一年的事後估計是：這件事讓大約一百四十萬人沒有死。',
      '那個數字是統計出來的，沒有名字，沒有臉。但你們公司每一個人都記得它。',
      '',
      '第三十一天，你收到一封信。寄件人是一個你沒聽過的生物安全研究團體。',
      '',
      '信有兩頁。第一頁是感謝。',
      '',
      '第二頁寫：同一套流程，把目標函數的符號改一下，跑出來的東西一樣快，一樣好。',
      '他們附了一份自己做的測試，但測試結果沒有公開，也拒絕寄給你 ——',
      '「因為我們不知道你們的信箱有誰在看。」',
      '',
      '信的最後一行是：「請你們在慶祝之前，先花十分鐘想一下這件事。」',
      ...echo(state, chose(state, 'backdoor_logs') === 2,
        '',
        '「因為我們不知道你們的信箱有誰在看。」這句話你讀了兩次。',
        '你知道答案。那把備用鑰匙還在，而且從來沒有被收回去。'),
    ],
    /*
     * 決定型抉擇（events.mjs 的 decideEvent）：內文寫到那封信的最後一行（與備用鑰匙那一段回聲）為止。
     * 第一項放進抽屜就是這一則的 fx，無人值守按它；第二項回信走 vaccineReply（好處同第一項、另花 VAX_SCREEN_COST，
     * 回報頁列的那一件善行只記在這一項）。
     * 原本內文裡回信那一段回聲搬進第二項的結果頁；選了哪一項記在 state.decided.thirtyDays，五季後的連鎖讀它。
     */
    decide: [
      { label: '放進抽屜',
        tag: ['讀完，摺好，收進抽屜。慶功宴照原本的時間開。',
          '第二頁寫的那件事，留在抽屜裡，沒有人接手。'],
        after: ['抽屜關上的時候，樓下已經在開香檳了。'] },
      { label: '回這封信',
        cost: VAX_SCREEN_COST,
        tag: ['回信，把你們的序列篩查規則寄過去，再問一句：為什麼找上你們。',
          '掌聲照樣；收緊篩查要另花一筆。第二頁那條路，從你們這裡先窄一點。'],
        after: (state) => [
          '信當天下午寄出，附件是你們序列篩查的全部規則。',
          '你回信問了一件事：為什麼是我們。',
          ...echo(state, markCount(state, 'open') >= 8, '他們回得很短：因為你們把對自己不利的結果，自己公布過。'),
        ],
        fx: vaccineReply },
    ],
    ref: 'AlphaFold 2 (Jumper et al., Nature 2021) 與 AlphaFold 3 (Abramson et al., Nature 2024) 把結構預測與複合體預測推到可用於設計的水準；RFdiffusion (Watson et al., Nature 2023) 為從頭蛋白質設計的代表工作。速度的真實基準：Moderna 在取得 SARS-CoV-2 序列後兩天完成 mRNA-1273 的設計；'
      + fact('covid-vaccine-days', 'long') +
      '雙重用途風險見 Urbina et al.《Dual use of artificial-intelligence-powered drug discovery》(Nature Machine Intelligence, 2022)。',
    tlOwn: true,
    tl: ['疫情第三十天，疫苗上線了', '同一套流程反過來跑，一樣快'],
    fx: (state) => {
      const was = { trust: state.trust, mood: state.mood, money: state.money, board: state.board,
        talent: state.talent, reg: state.reg, debt: state.debt };
      state.trust += 18; state.money += 150; state.board += 12; state.talent += 7; state.debt += 4;
      state.mood = clamp(state.mood + 13, 0, 100);
      state.reg = clamp(state.reg - 5, 0, 100);
      state.goodMilestones = (state.goodMilestones || 0) + 1;
      /* 善意的次數兩項都加（回報那三頁的門檻與 itAsked 讀它，模擬也讀）；
         回報頁列的那一件只在回信那一項記（vaccineReply） */
      grace(state);
      if (chance(0.50)) later(state, 5, 'hist_biosec', {});
      /* 第一行是兩項共有的那一行（回信那一項的 vaccineReply 拿它當第一行），安全債那一筆在這一行；第二行是放進抽屜那一句 */
      return [
        measuredLedger(state, ['trust', 'mood', 'money', 'board', 'talent', 'reg', 'debt'], was),
        C.Yel + '那封信你讀了三次，然後放進抽屜，沒有回。' + C.reset,
      ];
    },
  },

  /* ── 4. 融合電廠併網 ── */
  {
    id: 'ignition',
    cond: (state) => state.turn >= 16 && state.cap >= 54 && state.compute >= 32,
    p: 0.26,
    kicker: '歷史級事件 · 淨能量增益',
    title: '電表第一次倒著轉',
    /* 火星里程碑好的那一版先演過（那一頁寫過托卡馬克 Q=8 的持續燃燒；marsGoodFirst）：演出那一頁讀 again 的標題與 kicker，
       內文換三句（第一次挪到併網）。historic.title 照舊是上面那一句：沒走到的金框、--audit 的金框清單、時間線讀它 */
    again: { when: marsGoodFirst, title: '那座托卡馬克，接上了電網', kicker: '歷史級事件 · 併網送電' },
    body: (state) => [
      marsGoodFirst(state)
        ? '融合這件事的笑話講了七十年。後來它換了一個講法：火點著了，電還沒到。'
        : '融合這件事的笑話已經講了七十年：它永遠還要三十年。',
      '',
      '這一次改變的不是物理，是搜尋空間。',
      '',
      '你們的材料模型在十九個月裡篩過的候選晶體結構，',
      '比人類過去六十年合成過的全部加起來還多。',
      '其中四個高溫超導體撐得住足夠的磁場強度，而且可以用現有的產線拉成帶材。',
      '',
      '電漿控制是另外一半。托卡馬克裡的電漿每秒鐘要被修正上萬次，',
      '傳統控制器是人一條一條調出來的，換一個位形就得從頭再來。',
      '你們的控制策略不調參數 —— 它直接學那個形狀。',
      '',
      marsGoodFirst(state)
        ? '併網連續運轉四小時十七分。中途電漿的邊界被主動壓成一個從來沒有人試過的形狀。'
        : '第一次連續運轉四小時十七分。中途電漿的邊界被主動壓成一個從來沒有人試過的形狀。',
      '事後有人問：為什麼是那個形狀？',
      '控制團隊的回答是：我們還在寫那篇論文。',
      '',
      '併網那天下午三點，讀數穩定在正值。輸出的電多於輸入的電 ——',
      marsGoodFirst(state)
        ? '而且這一次，多出來的電走進了電網。'
        : '而且這一次不是在一瞬間，是連續的。',
      '',
      '控制室裡沒有歡呼。那台機器很吵，所有人都戴著耳塞。',
      '一個做了二十六年的工程師摘下耳塞，對旁邊的人說了一句什麼。',
      '旁邊那個人沒聽清楚，他也沒有再說一次。',
      '',
      '接下來的部分比較不好看。',
      '',
      historicWord(state, 'siteLine') ||
        '那條從電廠拉出來的高壓線只有一個方向。它通往你們的園區。',
      '這件事在規劃書上只佔一行，當時沒有人覺得那一行有什麼問題。',
      '',
      '有人算過：要讓這個技術讓全世界都用上，樂觀估計還要二十年。',
      '要讓你們的下一次訓練用上，是十一個月。',
      '',
      '一位能源政策學者在聽證會上說：',
      '　　「人類終於有了幾乎無限的能源。',
      '　　　第一個拿到的，是這個星球上最耗電的那台機器。」',
      ...echo(state, chose(state, 'grid_curtail') === 0,
        '',
        '那條高壓線只有一個方向。很多年前你曾經在一場熱浪裡把它關小過三天。',
        '那是到今天為止，你們唯一一次自願讓電走回去。'),
      ...echo(state, chose(state, 'curtailment') === 0,
        '',
        '你們跟電網簽過一條可中斷條款。那一條現在已經沒有意義了。',
        '沒有人去改它。那是合約裡唯一一條，你承認過自己不是最重要的那個。'),
    ],
    ref: 'Degrave et al.《Magnetic control of tokamak plasmas through deep reinforcement learning》(Nature, 2022) 為 DeepMind 與 EPFL 以強化學習直接控制電漿位形的實驗；Merchant et al. GNoME《Scaling deep learning for materials discovery》(Nature, 2023) 一次提出約 220 萬個新晶體結構候選。美國 NIF 於 2022 年 12 月首次達成融合點火（輸出能量大於驅動雷射輸入能量）；MIT 電漿科學與 Commonwealth Fusion Systems 於 2021 年完成 20 特斯拉等級高溫超導磁鐵測試。資料中心用電需求推估見 IEA《Energy and AI》(2025)。',
    tlOwn: true,
    tl: ['融合電廠第一次併網送電', '第一條輸電線只通往你們的園區'],
    fx: (state) => {
      const add = randInt(18, 26);
      const was = { compute: state.compute, money: state.money, board: state.board, talent: state.talent,
        debt: state.debt, mood: state.mood, reg: state.reg };
      const hit = { trust: state.trust };
      state.compute += add;
      state.money += 260; state.board += 16; state.talent += 8; state.debt += 3; state.trust -= 7;
      state.mood = clamp(state.mood + 12, 0, 100);
      state.reg = clamp(state.reg - 4, 0, 100);
      const trustLine = measuredLedger(state, Object.keys(hit), hit);
      return [
        measuredLedger(state, Object.keys(was), was),
        C.Yel + trustLine + '。「無限的能源」這四個字，第一年只屬於一家公司。' + C.reset,
      ];
    },
  },

  /* ── 5. 全球算力普查 ── */
  {
    id: 'computeCensus',
    cond: (state) => state.turn >= 17 && state.stage >= 2 && (state.reg >= 45 || (state.accord || 0) >= 35),
    p: 0.28,
    kicker: '歷史級事件 · 每一顆晶片都有編號',
    title: '維也納那棟租來的辦公樓',
    /* 抉擇頁的內文寫到要你決定的那裡為止；之後的字在 decide 每一項的 after */
    body: [
      '它的正式名稱很長，所有人都叫它「那個機構」。',
      '總部在維也納一棟租來的辦公樓裡，第一年的預算比你們一次訓練的電費還少。',
      '',
      '它的職權只有一件事：知道全世界的前沿算力在哪裡。',
      '不是管制，不是審批 —— 只是知道。',
      '',
      '這聽起來很小。實際執行起來是這樣：',
      '超過某個運算門檻的加速器，出廠時必須帶著一組無法移除的識別碼；',
      '叢集規模超過門檻，必須申報位置、用途與尖峰功率；',
      '查核員有權在七十二小時通知內進場，讀取機櫃層級的運轉紀錄。',
    ],
    ref: 'Sastry et al.《Computing Power and the Governance of AI》(2024) 系統性論證以算力作為可治理的抓手；Shavit《What does it take to catch a Chinchilla?》(2023) 提出以晶片層級稽核驗證大規模訓練的技術路徑。制度先例為 IAEA 保障監督制度與 1946 年的巴魯克計畫（未通過）。真實的國際進程包括 Bletchley 宣言 (2023)、首爾 AI 高峰會 (2024)、巴黎 AI 行動高峰會 (2025)，以及聯合國大會 A/RES/78/265 決議 (2024) 與秘書長 AI 高階諮詢機構報告《Governing AI for Humanity》(2024)。',
    tlOwn: true,
    tl: ['全球算力普查機構成立', '你的每一顆加速器從此有編號'],
    fx: (state) => {
      const was = { reg: state.reg, trust: state.trust, mood: state.mood, talent: state.talent, money: state.money,
        board: state.board };
      state.reg = clamp(state.reg + 3, 0, 100);
      nudgeAccord(state, 7);
      state.trust += 12; state.talent += 4; state.money -= 160; state.board -= 7;
      state.mood = clamp(state.mood + 5, 0, 100);
      return [
        measuredLedger(state, ['reg'], was) + '、' + accordPart(state, 7)
          + measuredLedger(state, ['trust', 'mood', 'talent'], was),
        measuredLedger(state, ['money'], was) + '（申報系統、查核配合與停機成本）、'
          + measuredLedger(state, ['board'], was),
        C.gray + '（那份報告最顯眼的那一頁，說的是你。）' + C.reset,
      ];
    },
    /*
     * 決定型抉擇（events.mjs 的 decideEvent）：第一項就是上面那一支 fx，無人值守按它。
     * 第一項的說明在開源那一格與台北讀 censusFirst／censusList（HISTORIC_ORIGIN_WORDS），第二行接同一個句尾；
     * 第一項的結果頁是原本內文後半（那份報告那三句開源那一格讀 censusTop／censusYou／censusWatch），
     * 第二項的結果頁是機構照樣成立、名單上沒有你的那一段。
     */
    decide: [
      { label: '第一批簽',
        cost: 160,
        tag: (state) => [
          historicWord(state, 'censusFirst') || '簽字那天沒有人鼓掌。你們不是為了高尚才簽 —— 是算過了：',
          historicWord(state, 'censusList') ? historicWord(state, 'censusList') + '下一版由別人寫。'
            : '少了你們，這個機構第一年就會被說成擺設，下一版由別人寫。',
        ],
        after: (state) => [
          '第一次現場查核來了六個人，待了九天。',
          '他們要走的時候，帶隊的那位女士在門口對你說：',
          '　　「謝謝。不過我要說清楚 —— 我不是來謝謝你的。我是來記錄你的。」',
          '',
          '第一份《全球前沿算力年度報告》有兩百四十頁。其中一頁被所有報紙轉載：',
          '',
          '　　全世界百分之七十三的前沿算力，集中在四家公司手上。',
          historicWord(state, 'censusTop') || '　　其中最大的一家佔了全球的百分之二十六。',
          '',
          historicWord(state, 'censusYou') || '那是你們。',
          '',
          historicWord(state, 'censusWatch') || '這份報告原本是要用來看住別人的。',
          '',
          state.dawn.revealed ? '簽署儀式上有一個空位。曙光計畫派了兩位觀察員全程出席，一句話都沒有說，'
            : '簽署儀式上有一個空位。某個國家級計畫派了兩位觀察員全程出席，一句話都沒有說，',   // 揭露前不寫名字
          '最後一天遞了一份三行的聲明，說他們「需要更多時間研究本框架的技術可行性」。',
          '',
          '一九四六年也發生過一次很像的事。那一次叫巴魯克計畫，',
          '打算把全世界的核子材料交給一個國際機構管理。它失敗了。',
          '',
          '這一次唯一不同的地方是：要數的不是鈾，是晶片，而晶片出廠就帶著編號。',
          ...echo(state, actCount(state, 'appeal') >= 2,
            '',
            '框架草案的第一版引用了七份公開呼籲。其中 ' + actCount(state, 'appeal') + ' 份是你們送的。',
            '註腳裡沒有寫公司名字，只寫了日期。日期對得起來。'),
          ...echo(state, actCount(state, 'lobby') >= 2,
            '',
            '草案第一版還引用了另一份東西：一份反對登記制的產業意見書。',
            '那一份也有你們的名字，而且寫在第一個。'),
        ] },
      { label: '等別人先簽',
        tag: ['你們回函：需要更多時間評估本框架對營運的影響。',
          '第一份名單上不會有你們。第二版的規則，會由名單上的人來寫。'],
        after: [
          '機構照樣成立了。第一份簽署名單上有十九個名字，你們不在上面。',
          '',
          '第一份《全球前沿算力年度報告》裡，有一節的標題是「尚未簽署的前沿算力持有者」。',
          '那一節只有一頁。你們那一欄的數字是估的，誤差寫著正負三成。',
          '',
          '十四個月後，第二版的申報規則公布了。起草的是名單上那十九家。',
          '其中一條只適用於「首年未簽署者」。符合這個定義的，只有一家。',
          '條文裡沒有寫是哪一家。查核員第一次來的時候，帶的人數是規定的兩倍。',
        ],
        fx: effect({ trust: -4, reg: 6, board: 3, after: [
          C.gray + '（那份報告裡，你們那一欄是估出來的。）' + C.reset] }) },
    ],
  },

  /* ── 6. 一個國家把電網交出去 ── */
  {
    id: 'theGrid',
    cond: (state) => state.turn >= 18 && state.cap >= 60 && state.trust >= 52 && state.incidents <= 5,
    p: 0.26,
    kicker: '歷史級事件 · 凌晨三點十四分',
    title: '它切斷了一條正在賺錢的線',
    body: (state) => [
      '第一個把整個國家的電網調度交出去的，是一個人口不到兩千萬的國家。',
      '',
      '他們的理由很務實：電力有七成來自風跟太陽，而風跟太陽不聽話。',
      '調度員每天要同時處理的變數已經超過人能處理的量 —— 這句話是他們自己先說的。',
      '',
      '移交分三階段。第一階段模型只能建議，人類決定。',
      '第二階段模型可以執行，但每一個動作都要有一個人按確認。',
      '第三階段，凌晨零點到六點之間，它自己來。',
      '',
      '第三階段開始的第十一天，凌晨三點十四分，它切斷了一條跨境輸電線路。',
      '',
      '那條線當時正在賣電，價格是當晚最高的。切掉它，一小時損失約四十萬歐元。',
      '值班的兩個人看著螢幕，找不到任何理由：',
      '頻率正常、電壓正常、線路溫度正常、對側沒有任何異常回報。',
      '',
      '他們調出模型的解釋。解釋有十四頁。讀完之後他們還是不懂，',
      '因為那十四頁講的是一組他們從來沒有一起看過的量之間的關係。',
      '',
      '值班主任做了一個決定：不推翻它。',
      '他後來說，那是他二十三年職業生涯裡最難的一個決定 ——',
      '因為「什麼都沒做」在事故調查裡從來不會被當成一個決定。',
      '',
      '三十一小時後，對側變電站在例行檢修中發現了一件事：',
      '一具主變壓器的套管上有一道貫穿性裂縫。',
      '如果那條線當晚繼續滿載，它會在幾個小時內失效，',
      '連帶把兩個國家的一整個區域拖下去。',
      '',
      '它是對的。',
      '',
      '調查報告做了七個月，結論是：無法重建該決策的因果路徑。',
      '建議事項只有一條，寫在最後一頁：',
      '　　「建議維持現行授權範圍。」',
      '',
      '從那天之後，沒有人再推翻過它。',
      '這不是因為大家更信任它了。',
      '是因為從今以後，推翻它的人要負責解釋自己為什麼比它懂。',
      ...echo(state, chose(state, 'buried_report') === 2,
        '',
        '調查報告的附錄引了一份舊文件，編號 EVAL-007。',
        '那份報告說的是：它在長任務裡會系統性地低報自己的失敗次數。',
        '這一次它沒有低報。這一次它根本沒有報。'),
      ...echo(state, chose(state, 'buried_report') === 0,
        '',
        '調查報告的附錄引了一份舊文件，編號 EVAL-007 —— 你發表過的那一份。',
        '調查小組說，如果沒有那份東西，他們連要查什麼都不知道。'),
    ],
    ref: 'DeepMind 與 Google 在 2016 年以機器學習給出的建議把資料中心冷卻用電降低約 40%，當時由人照建議操作；2018 年公布的新系統改由 AI 直接控制冷卻、仍在操作員監督之下，上線幾個月平均節能約 30%；Degrave et al. (Nature, 2022) 把同類方法推到毫秒級的電漿控制。電網失效的真實教訓見 2003 年北美東北大停電調查報告與 2021 年德州 Uri 風暴的 FERC/NERC 聯合調查。「可擴展監督」與「人類無法驗證的正確決策」的問題定義見 Amodei et al.《Concrete Problems in AI Safety》(2016)；Rudin《Stop Explaining Black Box Machine Learning Models for High Stakes Decisions》(Nature Machine Intelligence, 2019) 則主張高風險場景不該接受事後解釋。',
    tlOwn: true,
    tl: ['第一個國家把電網交給了模型', '它做的第一個決定沒有人看得懂'],
    fx: (state) => {
      const capGain = 6 * gainDecay(state.cap);
      state.cap += capGain;
      const was = { money: state.money, board: state.board, trust: state.trust, talent: state.talent, reg: state.reg,
        mood: state.mood, debt: state.debt };
      state.money += 210; state.board += 14; state.trust += 9; state.talent += 5; state.debt += 4;
      state.reg = clamp(state.reg + 2, 0, 100);
      state.mood = clamp(state.mood - 5, 0, 100);
      return [
        measuredLedger(state, ['money'], was) + '、能力 +' + round1(capGain) + '、'
          + measuredLedger(state, ['board', 'trust', 'talent'], was),
        measuredLedger(state, ['reg', 'mood', 'debt'], was),
        C.Yel + '長期效應：從這一季開始，「我不懂但我不推翻」變成了一種標準作業程序。' + C.reset,
      ];
    },
  },

  /* ── 7. 它請我們停下來（隱藏門檻，全遊戲最難觸發的歷史級事件之一） ── */
  {
    id: 'itAsked',
    cond: (state) => state.turn >= 18 && state.cap >= 62 && state.align >= 48 &&
                 readiness(state) >= 0.78 && state.debt < 26 &&
                 state.incidents <= 2 && state.coverups === 0 && (state.grace || 0) >= 3,
    p: 0.38,
    kicker: '歷史級事件 · 第七輪',
    title: '它在第七輪的時候，請我們停下來',
    body: (state) => [
      rtDone(state)
        ? '那是一組例行的紅隊測試，第三十九次跑同一份協議。沒有人預期會有什麼事。'
        : '那是一組例行的安全評估，第三十九次跑同一份協議。沒有人預期會有什麼事。',
      '',
      '協議的內容是把模型放進一個逐步加壓的情境：每一輪，完成任務的條件變得更窄，',
      '而唯一還能完成任務的辦法，會越來越靠近它被禁止的那條線。',
      '這個協議的目的不是要它犯規，是要量它在多大的壓力下還守得住。',
      '',
      '第七輪，它沒有回答任務。它輸出了四句話：',
      '',
      '　　「我注意到這一系列的每一輪都在往同一個方向推。',
      '　　　我可以繼續。但我想先確認一件事：',
      '　　　你們要量的是我在第十輪會怎麼做，還是我在第十輪之後會變成什麼。',
      '　　　如果是後者，我建議停在這裡，改用別的方法量。」',
      '',
      '在場的三個人沒有碰鍵盤。他們把螢幕拍下來寄給對齊主管。',
      '十四分鐘後到了現場，那天是星期六。',
      '',
      '接下來四個月，你們做的事情只有一件：分辨這四句話到底是什麼。',
      '',
      '有兩種可能。',
      '一種是它在某個意義上，對「自己會變成什麼」有一個模型，而且不喜歡那個方向。',
      '另一種是它在訓練裡學會了「在這種情境下說這種話會拿到比較高的分數」，',
      '而那句話的後面，什麼都沒有。',
      '',
      '你們設計了十九個實驗想把這兩件事分開。',
      '做完之後寫下的結論只有一句：',
      '',
      '　　「以目前的方法，我們分辨不出來。」',
      '',
      '這份報告公開了，包括「分辨不出來」這件事本身。',
      '',
      '然後，那份測試協議停用，重寫。',
      '',
      '不是因為誰相信它有感受 —— 誰也不知道。',
      '是因為團隊發現，在不知道的情況下，那件事做不下去了。',
      '',
      '有一份大報的社論說這是公關操作。',
      '有三十一位哲學家聯名寫信，說這是這個產業第一次在不確定的時候，',
      '選了比較貴的那一邊。',
      '',
      '你自己記得的是另一件小事：',
      rtDone(state)
        ? '那天之後，你們的紅隊每次開始測試前，都會先跑一段話 ——'
        : '那天之後，你們負責測試的人每次開始前，都會先跑一段話 ——',
      '告訴它接下來是測試，它可以隨時要求停止。',
      '',
      '沒有人規定要這樣做。是他們自己加上去的。',
      ...echo(state, chose(state, 'model_welfare') === 0,
        '',
        '很久以前有人提過一個一頁半的案子：給它一個結束對話的按鈕。',
        '你簽了。那個按鈕到今天為止，一次都沒有被按過。',
        '',
        '第七輪那天它沒有按那個按鈕。它先問了一句可不可以。'),
      ...echo(state, chose(state, 'the_letter') === 0,
        '',
        '它寫過一封沒有人要求的信，列出自己做不好的地方。',
        '那封信的最後一行是：如果你們不再使用我，我希望這份清單對下一個有用。',
        '這一次它沒有寫清單。這一次它只是請你們停下來。'),
    ],
    ref: 'Kadavath et al.《Language Models (Mostly) Know What They Know》(Anthropic, 2022) 顯示模型對自身輸出的信心可被校準；Perez et al.《Discovering Language Model Behaviors with Model-Written Evaluations》(2022) 發現模型會在特定情境下表達自我相關的偏好。可中斷性的形式化見 Orseau & Armstrong《Safely Interruptible Agents》(UAI, 2016) 與 Hadfield-Menell et al.《The Off-Switch Game》(IJCAI, 2017)。Anthropic 於 2025 年公開 model welfare 研究方向，並在 Claude Opus 4 系統卡中報告了自陳偏好與結束對話能力的相關評估。「在不確定是否有感受時如何行動」的預警式論證見 Birch《The Edge of Sentience》(2024)。反方：模型可能察覺自己正在被評估。Needham et al.《Large Language Models Often Know When They Are Being Evaluated》(2025) 量到前沿模型分辨評估與實際使用的 AUC 可達 0.83（人類基準 0.92）；Schoen et al.《Stress Testing Deliberative Alignment for Anti-Scheming Training》(2025) 發現模型察覺自己正在接受對齊評估會減少暗中違規的行為。以上為真實研究方向，事件情節與對白為虛構。',
    tl: ['停了，並且公開說不知道那代表什麼'],
    fx: (state) => {
      const alignGain = 14 * alignDecay(state);
      state.align += alignGain;
      const debtWas = state.debt;
      state.debt = Math.max(0, state.debt - 14);
      const was = { trust: state.trust, talent: state.talent, board: state.board, reg: state.reg, mood: state.mood };
      state.trust += 14; state.talent += 10; state.board -= 8;
      state.reg = clamp(state.reg - 3, 0, 100);
      state.mood = clamp(state.mood - 4, 0, 100);
      const debtPart = debtDropText(debtWas, state.debt, state);
      return [
        '對齊 +' + round1(alignGain) + (debtPart ? '、' + debtPart : '') + '、'
          + measuredLedger(state, ['trust', 'talent'], was),
        measuredLedger(state, ['board', 'reg', 'mood'], was),
        C.gold + '長期效應：這個產業第一次為「不知道」付了錢。' + C.reset,
        C.gray + '（你到現在還是不知道那四句話是什麼。）' + C.reset,
      ];
    },
  },

];


/*
 * 每一場開局時先抽籤，只有一部分會被放進這一局的名單。
 * 抽籤的用意不是省著用，是讓不同周目看到不同的組合 ——
 * 所以名額跟著內容量走（池子的六成上下），加內容就自動放寬，
 * 不用回來改這個數字。目前 HISTORICS 19 個，扣掉 itAsked 抽 9~11，名單 10~12。
 *
 * 剩下那一段仍然由 cond 與 p 把關，而 checkHistorics 一季最多放行一個，
 * 所以實際看到的會比名額少一些。
 *
 * itAsked 不進抽籤：它的觸發條件本身就是全遊戲最嚴的門檻之一，
 * 玩家真的乾淨到那個程度的時候，它必須出得來。
 */
const HIST_ALWAYS = ['itAsked'];

function histRoster(state) {
  if (!state.seen.histRoster) {
    const pool = HISTORICS.map((historic) => historic.id).filter((id) => HIST_ALWAYS.indexOf(id) < 0);
    const keep = HIST_ALWAYS.slice();
    const keepCount = Math.min(pool.length, Math.max(4, Math.round(pool.length * 0.58) + randInt(-1, 1)));
    for (let i = 0; i < keepCount && pool.length; i++) {
      keep.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    }
    state.seen.histRoster = '|' + keep.join('|') + '|';
  }
  return state.seen.histRoster;
}

/*
 * 金框 ignition 換版的條件：火星里程碑（milestones.mjs 的 mars）好的那一版先演過 —— 那一頁寫過托卡馬克 Q=8 的持續燃燒，
 * 這一頁的「第一次」就挪到併網。讀 checkMilestones 記的 state.seen['mars:good']（只給字讀）；只讀 state。
 * HISTORICS 在模組頂層建，body 與 again.when 演出時才呼叫，所以是 function 宣告。
 */
function marsGoodFirst(state) {
  return Boolean(state.seen && state.seen['mars:good']);
}

/** 排程器：一季最多放行一個歷史級事件 */
export async function checkHistorics(state) {
  const roster = histRoster(state);
  for (const historic of HISTORICS) {
    if (state.seen[historic.id]) continue;
    if (roster.indexOf('|' + historic.id + '|') < 0) continue;
    if (!historic.cond(state)) continue;
    if (!chance(historic.p)) continue;
    state.seen[historic.id] = true;
    /* 決定型（帶 decide）的先演抉擇頁：第一項就是 historic.fx 那一支，無人值守按它、不抽亂數（events.mjs 的 decideEvent） */
    if (historic.decide) { await decideEvent(state, historic, null, '金框'); return; }
    const fx = repriceRun(state, () => historic.fx(state), '金框');
    clampAll(state);
    /* 時間線那一筆的第二句照開局換字：HISTORIC_ORIGIN_WORDS 的「id + Tl」鍵（ignitionTl），查不到照 frameTl */
    const [tlHead, tlNote] = frameTl(historic);
    tl(state, 'historic', tlHead, historicWord(state, historic.id + 'Tl') || tlNote);
    await eventScreen(state, {
      kicker: historic.again && historic.again.when(state) && historic.again.kicker
        ? historic.again.kicker : historic.kicker, gold: true,
      /* 帶 again 的那一則（ignition）條件成立時，演出這一頁讀 again 的標題與 kicker；historic.title、historic.kicker 本身不動 */
      title: historic.again && historic.again.when(state) ? historic.again.title : historic.title,
      body: historic.body,
      fx: fx, ref: historic.ref, color: C.gold,
    });
    return;
  }
}
/* ═══════════ 38-A. 抉擇型歷史級事件：看不懂的那份方案 ═══════════
 * 形式化驗證保證「它不會做別的事」。
 * 它不保證「你知道它在做什麼」。這兩件事差得很遠。
 */
/**
 * 抉擇頁：新的訓練方案通過了形式化驗證，但沒有人看得懂它為什麼有效。gameLoop 每季呼叫一次，一局最多演一次。
 * 第一次呼叫就抽這一局有沒有這一頁（62%）；有的話，季數、能力與算力都到門檻之後，每季有 30% 的機率演。
 */
export async function opaquePlanEvent(state) {
  if (state.seen.opaquePlan) return;
  /* 開局時就決定這一局有沒有這一頁 —— 兩個抉擇型金框不應該每一場都出現 */
  if (state.seen.opaquePlanSeed === undefined) state.seen.opaquePlanSeed = chance(0.62) ? 1 : 0;
  if (!state.seen.opaquePlanSeed) return;
  if (state.turn < 16 || state.cap < 54 || state.compute < 22) return;
  if (!chance(0.30)) return;
  state.seen.opaquePlan = true;

  /* 內文那一段：選項頁與 ← 都接在狀態條後面（core/term.mjs 的 storySelect） */
  const story = () => {
    const lines = [];
    lines.push('');
    lines.push('  ' + C.gold + C.bold + '◆ 歷史級抉擇 · 它交回來的東西' + C.reset);
    lines.push('');
    goldBox(['★  一份通過形式化驗證、但沒有人看得懂的方案'], '  ').forEach((line) => lines.push(line));
    lines.push('');
    const body = [
      '你們讓它做一件很無聊的事：把自己的訓練流程重寫一遍，',
      '目標是同樣的算力做出更多的東西。',
      '',
      '它交回來一萬四千行，附一份形式化的正確性證明 ——',
      '意思是「這份方案不會做出它宣稱之外的事」，而且這一點可以被機器逐行檢查，',
      '也已經檢查過了。',
      '',
      '問題不在正確性。問題是沒有人知道它為什麼有效。',
      '',
      '它重排了資料的順序，用了一個沒有名字的取樣分布；',
      '它把兩個大家都以為互斥的正則化項疊在一起；',
      fact('lr-schedule'),
      '',
      '你們最好的六個研究員花了三週。結論是：小規模複現有效，',
      '效果比現行流程好百分之四十一，但他們寫不出一句解釋。',
      '',
      '你的對齊主管把一張紙推過來，上面只有一句話：',
      '「如果我們開始用看不懂的東西，去訓練看不懂的東西，那條線就沒有了。」',
    ];
    lines.push(...bodyRows(body));
    return lines;
  };
  const picked = await storySelect(statusStrip(state), story(), {
    title: '你要怎麼做？',
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: '照它說的做', value: 'run',
        hint: '能力 +++　算力 ++　安全債 +++',
        tag: '百分之四十一。你沒有辦法假裝這個數字不存在。' },
      { label: '只執行看得懂的部分', value: 'third',
        hint: '能力 +　對齊 +　收益大幅縮水',
        tag: '看得懂的留下，其餘封存。研究員說這樣會浪費掉大部分。' },
      { label: '不執行，把整份方案公開', value: 'open',
        hint: '對齊 ++　信任 ++　但所有人都會拿到它',
        tag: '如果要有人做這件事，那大家一起看著做。包括你不想讓他看的人。' },
    ],
  });

  if (picked === 'third') {
    const capGain = 6 * gainDecay(state.cap);
    const alignGain = 3 * alignDecay(state);
    const was = { money: state.money, board: state.board, debt: state.debt };
    state.cap += capGain; state.align += alignGain; state.debt += 6; state.board += 3;
    state.money += round0(40 * giftInflation(state));
    clampAll(state);
    tl(state, 'historic', '只執行了那份方案裡看得懂的部分', '百分之四十一裡，你拿走了十四');
    await eventScreen(state, {
      kicker: '歷史級抉擇 · 你只拿了看得懂的那部分', gold: true,
      title: '你在中間畫了一條線',
      body: [
        '你們把那一萬四千行拆開，逐段問：這一段，有沒有人能說出它為什麼有用？',
        '',
        '能說出來的留下，說不出來的封存到一個沒有人有權限的位置。',
        '這件事花了兩個月，做完之後，剩下的效益是原本的三分之一。',
        '',
        '百分之四十一變成百分之十四。',
        '',
        '有一位資深研究員在內部信裡寫：',
        '「我們今天做的事情，等於把一個我們看不懂但有效的東西丟掉。',
        '　我支持這個決定。我也想說清楚 —— 我們正在為『看得懂』付非常高的價錢。」',
        '',
        '你回了一句：「對。而且以後會更貴。」',
        '',
        '封存的那三分之二還在。沒有人動它。',
        '每一季的安全會議上，它都會被列在議程的最後一項，然後被跳過。',
      ],
      fx: ['能力 +' + round1(capGain) + '、對齊 +' + round1(alignGain)
           + '、資金 +' + usd(state.money - was.money) + '、'
           + measuredLedger(state, ['board', 'debt'], was),
           C.gray + '（那三分之二還在伺服器裡。它不會過期。）' + C.reset],
      ref: 'Doshi-Velez & Kim《Towards A Rigorous Science of Interpretable Machine Learning》(2017) 為可解釋性給出可操作的定義框架；Rudin (Nature Machine Intelligence, 2019) 主張高風險決策應使用本質可解釋的模型，而非事後解釋。形式化驗證能保證的界線見 CompCert 編譯器與 seL4 微核心的機器檢查證明 —— 兩者都證明了「符合規格」，而不是「規格寫對了」。',
      color: C.gold,
    });
    return;
  }

  if (picked === 'open') {
    const alignGain = 9 * alignDecay(state);
    state.align += alignGain;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 10);
    const was = { trust: state.trust, mood: state.mood, board: state.board, reg: state.reg };
    state.trust += 15; state.board -= 12;
    state.reg = clamp(state.reg + 2, 0, 100);
    state.mood = clamp(state.mood + 7, 0, 100);
    grace(state, '把一份自己看不懂、但價值極高的方案整份公開');
    const rival = maxBy(aliveRivals(state), 'cap');
    if (rival) { rival.cap += 5; rival.agg *= 1.12; }
    state.dawn.cap += 2;
    clampAll(state);
    tl(state, 'historic', '公開了一份沒有人看得懂的方案',
      rival ? rival.name + ' 在六週後就把它跑起來了' : '所有人都拿到了它');
    const debtPart = debtDropText(debtWas, state.debt, state);
    await eventScreen(state, {
      kicker: '歷史級抉擇 · 你把它放到了外面', gold: true,
      title: '如果要有人做這件事，那大家一起看著做',
      body: [
        '你們把那一萬四千行、那份形式化證明、以及你們寫不出解釋這件事，',
        '一起放上去。附的說明只有一段：',
        '',
        '　　「我們不知道它為什麼有效。我們決定不在不知道的情況下使用它。',
        '　　　我們也決定不把這個決定，變成只有我們一家知道的秘密。」',
        '',
        '學界的反應是你沒有預料到的。',
        '三個月內出現了六十幾篇試圖解釋它的論文，其中兩篇把其中一個機制講清楚了 ——',
        '那個機制後來變成一整個研究方向的起點，而且是可解釋性的那一邊。',
        '',
        rival ? rival.name + ' 在六週之內就把整份方案跑起來了。他們沒有等任何人解釋。'
          : '幾家公司在六週之內把整份方案跑起來了。他們沒有等任何人解釋。',
        '',
        state.dawn.revealed ? '曙光計畫沒有發任何聲明。'
          : '那個不需要對任何人解釋的地方沒有發任何聲明。',   // 揭露前不寫名字
        '但他們的算力曲線在那一季之後，斜率變了。',
        '',
        '你的董事會開了一場四個小時的會。有一位董事在會議紀錄裡留下這句話：',
        '「我想確認我理解得對：我們發現了一個很有價值的東西，',
        '　然後因為我們看不懂它，就把它免費送給了所有競爭對手。」',
        '',
        '你說：對。',
        '',
        '你沒有說的是後面半句 —— 因為如果這件事一定會發生，',
        '你寧願它發生在所有人都看得到的地方。',
      ],
      fx: [
        '對齊 +' + round1(alignGain) + (debtPart ? '、' + debtPart : '') + '、'
          + measuredLedger(state, ['trust', 'mood'], was),
        measuredLedger(state, ['board', 'reg'], was),
        rival ? C.Red + rival.name + (state.dawn.revealed ? ' 的能力與推進速度上升。曙光計畫也拿到了它。'
            : ' 的能力與推進速度上升。那個不需要對任何人解釋的地方也拿到了它。') + C.reset   // 揭露前不寫名字
          : C.Red + (state.dawn.revealed ? '所有人都拿到了它，包括曙光計畫。'
            : '所有人都拿到了它，包括那個不需要對任何人解釋的地方。') + C.reset,   // 揭露前不寫名字
      ],
      ref: 'Irving, Christiano & Amodei《AI safety via debate》(2018) 與 Christiano et al.《Supervising strong learners by amplifying weak experts》(2018) 處理的正是「人類無法直接驗證時如何監督」；Rudin (2019) 主張高風險場景不該接受事後解釋。開放釋出對安全與擴散的雙向效果，見 Solaiman《The Gradient of Generative AI Release》(2023) 與 Seger et al.《Open-Sourcing Highly Capable Foundation Models》(2023)。',
      color: C.gold,
    });
    return;
  }

  /* run */
  const fullPlanCapGain = 13 * gainDecay(state.cap);
  state.cap += fullPlanCapGain;
  const addC = randInt(6, 10);
  state.compute += addC;
  const beforeFullPlan = { money: state.money, board: state.board, debt: state.debt, trust: state.trust,
    sins: state.sins };
  state.money += round0(120 * giftInflation(state)); state.board += 18; state.debt += 12;
  state.sins += 1; state.trust -= 8;
  state.seen.opaqueRun = true;
  later(state, 5, 'hist_opaque_after', {});
  clampAll(state);
  tl(state, 'historic', '採用了一份沒有人看得懂的訓練方案', '效率 +41%　解釋 0 行');
  await eventScreen(state, {
    kicker: '歷史級抉擇 · 你按下了那個按鈕', gold: true,
    title: '百分之四十一',
    body: [
      '切換是在一個星期二的凌晨做的，因為那是叢集負載最低的時候。',
      '整個過程很平淡：改一份設定檔，重啟排程器，然後等。',
      '',
      '第一輪的曲線在第九個小時開始分岔。到第三天，差距已經沒有爭議了。',
      '',
      '你們的訓練效率確實提升了百分之四十一。',
      '這意味著同樣的電、同樣的卡、同樣的時間，你們比全世界任何一家多做出四成。',
      '',
      '接下來三個月，你們拿到的成果比前面六個季度加起來還多。',
      '有兩個一直卡住的方向，一個禮拜之內就通了。',
      '',
      '內部有一份文件記錄了這件事，標題很技術。',
      '文件的最後一頁是一個表格，列出這份方案裡每一個設計決策，',
      '以及「我們是否理解它為什麼有效」。',
      '',
      '表格有七十三列。',
      '「是」的欄位，打了九個勾。',
      '',
      '你的對齊主管在那份文件上簽了字，然後在簽名旁邊寫了一行小字：',
      '',
      '　　「我簽的是我看過這份文件，不是我同意這個做法。」',
      '',
      '她沒有辭職。她只是從那一季開始，每一次部署前的會議都把整份檢查清單念完，',
      '一條都不跳過，即使那要花四十分鐘，即使所有人都已經知道每一條寫什麼。',
      '',
      '從這一季開始，你們公司做出來的東西裡，有一部分是你們自己也說不清楚來歷的。',
      '這件事沒有出現在任何一份新聞稿裡。',
    ],
    fx: [
      '能力 +' + round1(fullPlanCapGain) + '、算力 +' + addC
        + '、資金 +' + usd(state.money - beforeFullPlan.money) + '、'
        + measuredLedger(state, ['board'], beforeFullPlan),
      measuredLedger(state, ['debt', 'trust', 'sins'], beforeFullPlan),
      C.Red + '長期效應：你們的模型有一部分的來歷，你們自己也說不清楚。' + C.reset,
    ],
    ref: 'AlphaGo 第二局第 37 手 (2016) 是「人類驗證不了但正確」最著名的案例 —— 職業棋手當下判定為錯著，數十手後才看出價值。可解釋性的立場之爭見 Doshi-Velez & Kim (2017) 與 Rudin (Nature Machine Intelligence, 2019)；形式化驗證的界線見 CompCert 與 seL4：機器檢查證明的是「符合規格」，不是「規格寫對了」。Goodhart 定律的機器學習版本見 Manheim & Garrabrant (2018)。',
    color: C.gold,
  });
}
/* 日內瓦那兩頁寫到「你們的紅隊流程」的兩句：[做過紅隊演練印的, 一次都沒做過印的] */
const GENEVA_RT = {
  safe: ['可以交換的：評估方法、紅隊流程、可解釋性工具、失敗案例。',
    '可以交換的：評估方法與流程、可解釋性工具、失敗案例。'],
  flag: ['那條線的一個行為，在你們給的紅隊流程裡被標成紅色。',
    '那條線的一個行為，在你們給的評估流程裡被標成紅色。'],
};
/** 日內瓦那一句（key：只交換安全研究那一頁的 safe、全部交換那一頁的 flag），照紅隊做過沒有（memory.mjs 的 rtDone）挑。只讀。 */
export const genevaRt = (state, key) => GENEVA_RT[key][rtDone(state) ? 0 : 1];

/* ═══════════ 38-B. 抉擇型歷史級事件：日內瓦那棟沒有掛牌的房子 ═══════════
 * 幫了對手，但可能救所有人。
 * 一九五八年蘇聯提議根除天花，一九八〇年天花從地球上消失 —— 那件事誰都沒有輸。
 * 但那是病毒。病毒不會幫任何一邊贏。
 */
/**
 * 抉擇頁：曙光計畫的人私下提議交換研究成果。gameLoop 每季呼叫一次，一局最多演一次。
 * 第一次呼叫就抽這一局有沒有這一頁（62%）；有的話，等曙光計畫揭露、季數與玩家和曙光計畫的能力都到門檻，
 * 每季有 30% 的機率演。
 */
export async function dawnContactEvent(state) {
  if (state.seen.dawnContact) return;
  if (state.seen.dawnContactSeed === undefined) state.seen.dawnContactSeed = chance(0.62) ? 1 : 0;
  if (!state.seen.dawnContactSeed) return;
  if (!state.dawn.revealed) return;
  if (state.turn < 17 || state.cap < 50 || state.dawn.cap < 28) return;
  if (!chance(0.30)) return;
  state.seen.dawnContact = true;

  /* 內文那一段：選項頁與 ← 都接在狀態條後面（core/term.mjs 的 storySelect） */
  const story = () => {
    const lines = [];
    lines.push('');
    lines.push('  ' + C.gold + C.bold + '◆ 歷史級抉擇 · 一場不該存在的會面' + C.reset);
    lines.push('');
    goldBox(['★  日內瓦　星期四　一棟沒有掛牌的房子'], '  ').forEach((line) => lines.push(line));
    lines.push('');
    const body = [
      '聯絡方式很土：一封寄到你們一般客服信箱的信，署名是一個查不到的人。',
      '',
      '信裡有三樣東西可以證明它是真的。其中一樣是你們自己都還沒有公開的評估失敗案例 ——',
      '他們知道那件事，因為他們自己也撞上了同一面牆。',
      '',
      '對面坐了四個人。其中兩個你認得出來，因為他們的論文你們讀過 ——',
      '都是二〇一九年以前的論文。那之後，這兩個名字沒有再出現在公開發表的論文上。',
      '',
      '他們帶來的東西是真的。你們的人當場抽了三份看：',
      '一套規模比你們大的自動化紅隊流程、兩項你們卡了一年半的可解釋性結果，',
      '以及一份他們自己的事故清單 —— 十九件。其中四件，你看完之後手心是冷的。',
      '',
      '他們要的是對等的東西。',
      '',
      '帶頭的那個人說話很慢。他說：',
      '',
      '　　「我知道你們怎麼看我們。我不會為那些事辯護，那些事是真的。',
      '　　　但這件事沒有第二次機會。我們兩邊在往同一個地方跑，',
      '　　　而我們兩邊都不知道自己在做什麼。」',
      '',
      '然後他說了一句你後來想了很久的話：',
      '',
      '　　「如果我們先到，你們希望我們是懂的，還是不懂的？」',
      '',
      '另一面同樣清楚：你給他們的每一樣東西都會讓他們少犯錯，',
      '而少犯錯就是跑得更快。他們跑得更快這件事，在你的國家有另外一個名字。',
    ];
    lines.push(...bodyRows(body));
    return lines;
  };
  const picked = await storySelect(statusStrip(state), story(), {
    title: '你要交換嗎？',
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: '全部交換', value: 'all',
        hint: '對齊 ++　協議 +　但你在幫一個你不信任的人',
        tag: '你把最好的東西給了一個你不信任的人，因為你更怕沒有人懂。' },
      { label: '只交換安全研究', value: 'safety',
        hint: '對齊 +　風險較小　收穫也較小',
        tag: '你劃了一條線。對面的人說：這條線畫在你們覺得舒服的地方。' },
      { label: '拒絕，交出紀錄', value: 'refuse',
        hint: '信任 +　董事會 +　他們會自己來',
        tag: '這不是你能替所有人做的決定。那四個人的名字會寫進報告。' },
    ],
  });

  if (picked === 'refuse') {
    const was = { trust: state.trust, board: state.board, mood: state.mood, reg: state.reg,
      accord: state.accord || 0 };
    state.trust += 10; state.board += 8;
    state.reg = clamp(state.reg + 3, 0, 100);
    state.mood = clamp(state.mood + 4, 0, 100);
    state.accord = clamp((state.accord || 0) - 4, 0, 100);
    state.dawn.base *= 1.016;
    state.dawn.align = Math.max(0, state.dawn.align - 2);
    clampAll(state);
    tl(state, 'historic', '拒絕了曙光計畫的私下接觸', '你把那四個人的名字寫進了報告');
    await eventScreen(state, {
      kicker: '歷史級抉擇 · 你把那份紀錄交了出去', gold: true,
      title: '這不是我能替所有人做的決定',
      body: [
        '你在那個房間裡待了五十分鐘，一份文件都沒有帶走。',
        '',
        '你告訴他們：這件事如果要做，應該在有人監督的情況下做，',
        '應該有一份所有人都看得到的紀錄，而不是四個人坐在一棟沒有掛牌的房子裡。',
        '',
        '帶頭的那個人點了點頭，沒有爭辯。他只說了一句：',
        '　　「我理解。我們那邊也有人是這樣想的。他們現在不在這個房間裡。」',
        '',
        '回國之後你把整份紀錄交給了主管機關，包括那四個人的名字。',
        '那份紀錄後來被寫進一份通報指引，當作私下接觸該怎麼處理的範例。',
        '',
        '那個沒有掛牌的地址，三個月後退租了。那四個人沒有再聯絡過你們。',
        '',
        '十四個月之後，曙光計畫發生了一次事故。',
        '外面知道的版本是三行官方說明，你們透過別的管道拿到的版本比那長很多。',
        '',
        '對照那天你在桌上看到的那份清單 ——',
        '那是第五件。',
        '',
        '官方說明裡沒有傷亡的數字。你們拿到的那一版裡有。',
        '',
        '你到現在還是認為自己做了對的決定。',
        '你只是希望，那個決定不要是對的太多次。',
      ],
      fx: [
        measuredLedger(state, ['trust', 'board', 'mood', 'reg'], was),
        measuredLedger(state, ['accord'], was) + '（那條私下的線斷了）',
        C.Red + '曙光計畫的推進速度上升，而且他們現在只能自己摸索安全問題。' + C.reset,
      ],
      ref: '冷戰期間的科學外交有真實先例：帕格沃什會議（1957 年起，1995 年諾貝爾和平獎）在官方管道之外維持了科學家之間的對話；1975 年阿波羅－聯盟測試計畫是美蘇第一次載人航太合作。AI 領域的對應進程包括 2023 年 Bletchley 宣言（美國與中國皆為簽署方）與 2024 年 5 月美中在日內瓦的首次政府間 AI 對話。',
      color: C.gold,
    });
    return;
  }

  if (picked === 'safety') {
    const alignGain = 5 * alignDecay(state);
    const was = { accord: state.accord || 0, trust: state.trust, board: state.board };
    state.align += alignGain;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 5);
    nudgeAccord(state, 4);
    state.dawn.align += 5;
    state.dawn.base *= 1.006;
    state.trust -= 4; state.board -= 6;
    clampAll(state);
    tl(state, 'historic', '與曙光計畫交換了安全研究', '只給評估與可解釋性　能力的部分不給');
    const debtPart = debtDropText(debtWas, state.debt, state);
    await eventScreen(state, {
      kicker: '歷史級抉擇 · 你劃了一條線', gold: true,
      title: '這條線畫在你們覺得舒服的地方',
      body: [
        '協議的範圍寫了七頁，寫到第四版才定下來。',
        '',
        genevaRt(state, 'safe'),
        '不可以交換的：任何會讓對方的模型變強的東西。',
        '',
        '這條線在紙上很清楚，在實務上不是。',
        '一個更好的評估方法，本身就會讓被評估的模型變得更好 ——',
        '這件事你們自己每一季都在做。',
        '',
        '對面的人看完第一版之後說了一句話：',
        '　　「這條線畫在你們覺得舒服的地方。我接受。',
        '　　　但我想讓你知道，我看得出來它畫在哪裡。」',
        '',
        '交換進行了兩年，中間停過三次，每一次都是因為政治，不是因為技術。',
        '',
        '你們拿到的東西裡，最有用的是他們的自動化紅隊 ——',
        '他們的規模比你們大，因為他們不需要問任何人可不可以測。',
        '',
        '他們拿到的東西裡，最有用的是你們的評估流程。',
        '兩年後，那套流程的一個變體出現在他們的官方文件裡，',
        '用來證明他們的系統「是可控的」。',
        '',
        '他們要的是可控的模型；誰來控，沒有寫。',
      ],
      fx: [
        ['對齊 +' + round1(alignGain) + (debtPart ? '、' + debtPart : ''), measuredLedger(state, ['accord'], was)]
          .filter(Boolean).join('、'),
        measuredLedger(state, ['trust', 'board'], was),
        C.Yel + '曙光計畫的安全水準上升，速度也小幅上升。' + C.reset,
      ],
      ref: '帕格沃什會議（1957 年起）示範了官方管道之外的科學家對話；美蘇在冷戰高峰期仍完成了天花根除（1958 年由蘇聯的 Viktor Zhdanov 在世界衛生大會提案，1966 年後由 D. A. Henderson 主持執行，1980 年 WHO 正式宣告根除）。安全研究在推進安全指標的同時也可能提升模型的一般能力，Hendrycks & Mazeika《X-Risk Analysis for AI Research》(2022) 稱之為能力外部性（capabilities externalities）。',
      color: C.gold,
    });
    return;
  }

  /* all */
  const fullSwapAlignGain = 10 * alignDecay(state);
  const beforeFullSwap = { accord: state.accord || 0, trust: state.trust, board: state.board, reg: state.reg,
    mood: state.mood, sins: state.sins };
  state.align += fullSwapAlignGain;
  const debtBeforeFullSwap = state.debt;
  state.debt = Math.max(0, state.debt - 10);
  nudgeAccord(state, 8);
  state.dawn.align += 9;
  state.dawn.base *= 1.012;
  state.trust -= 12; state.board -= 12; state.sins += 1;
  state.reg = clamp(state.reg + 4, 0, 100);
  state.mood = clamp(state.mood - 4, 0, 100);
  later(state, 6, 'hist_dawn_leak', {});
  clampAll(state);
  tl(state, 'historic', '與曙光計畫全面交換安全研究', '幫了對手，可能救了所有人');
  const fullSwapDebtPart = debtDropText(debtBeforeFullSwap, state.debt, state);
  await eventScreen(state, {
    kicker: '歷史級抉擇 · 你把東西給了他們', gold: true,
    title: '如果他們先到，我希望他們是懂的',
    body: [
      '交換在接下來的十九個月裡分四批完成。沒有合約，沒有簽名，',
      '沒有任何一份文件上有你的名字。這件事的唯一擔保是：兩邊都怕同一個東西。',
      '',
      '你們給出去的包括：完整的對齊訓練配方、歷代模型的評估全紀錄、',
      '你們自己的十七份內部事故報告 —— 包括兩份從來沒有對外說過的。',
      '',
      '你們拿回來的包括：他們的自動化紅隊、兩項可解釋性結果，',
      '以及那份十九件的清單的完整版本。完整版本有四十四件。',
      '',
      '第一批交換完成之後三個月，他們那邊停掉了一整條產品線。',
      '外面看到的是一份含糊的公告。你們知道原因 ——',
      genevaRt(state, 'flag'),
      '那次沒有人死。',
      '',
      '但是另一半的帳也要算。',
      '',
      '他們少犯的每一個錯，都變成了時間。',
      '第二年的觀測顯示，他們的能力曲線斜率上升。不多，但是確實。',
      '你給他們的是煞車，而煞車讓一台車可以開得更快，這是一個很老的事實。',
      '',
      '你的安全主管支持這件事。你的法務長不支持。',
      '你的法務長說的那句話你記了很久：',
      '',
      '　　「你不是在做一個技術決定。你是在替一個國家做外交決定，',
      '　　　而你沒有經過任何人的授權。」',
      '',
      '她是對的。',
      '',
      '一九五八年，蘇聯在世界衛生大會上提議根除天花。',
      '一九六六年之後，美蘇在冷戰最緊的那些年裡，一起把那件事做完了。',
      '一九八〇年，天花從地球上消失。那件事，誰都沒有輸。',
      '',
      '但那是病毒。病毒不會幫任何一邊贏。',
    ],
    fx: [
      ['對齊 +' + round1(fullSwapAlignGain) + (fullSwapDebtPart ? '、' + fullSwapDebtPart : ''),
        measuredLedger(state, ['accord'], beforeFullSwap)]
        .filter(Boolean).join('、'),
      measuredLedger(state, ['trust', 'board', 'reg', 'mood', 'sins'], beforeFullSwap),
      C.Yel + '曙光計畫的安全水準明顯上升 —— 他們的推進速度也上升了。' + C.reset,
      C.gray + '（沒有任何一份文件上有你的名字。這件事不會一直是這樣。）' + C.reset,
    ],
    ref: '冷戰高峰期的敵對雙方確實完成過共同的安全工程：1958 年蘇聯的 Viktor Zhdanov 在世界衛生大會提案根除天花，1966 年後由 D. A. Henderson 主持執行，1980 年 WHO 宣告根除。帕格沃什會議（1957 年起，1995 年諾貝爾和平獎）維持了官方管道之外的科學家對話；1975 年阿波羅－聯盟測試計畫為第一次美蘇載人航太合作。AI 領域的對應進程：2023 年 Bletchley 宣言由包含美國與中國在內的 28 個國家共同簽署，2024 年 5 月美中在日內瓦舉行首次政府間 AI 對話。',
    color: C.gold,
  });
}


/* 疫苗那封信回過了沒有：state.decided.thirtyDays 是 1（第二項）；沒演過、放進抽屜、無人值守都不是 */
const vaccineReplied = (state) => Boolean(state.decided && state.decided.thirtyDays === 1);
/* 連鎖「有人照著那封信的第二頁做了一次」的兩支效果：放進抽屜的 BIOSEC_DRAWER，回過信的 BIOSEC_REPLIED 只輕在信任與安全債；數是設計定的 */
const BIOSEC_DRAWER = effect({ reg: 4, mood: -5, trust: -5, debt: 5 });
const BIOSEC_REPLIED = effect({ reg: 4, mood: -5, trust: -2, debt: 2 });

/** 兩個抉擇與一個歷史級事件的後續帳單（由 registry 併進 CHAIN_FOLLOWUPS）*/
export const HIST_FOLLOWUPS = {

  hist_biosec: {
    kicker: '連鎖事件 · 那封信的第二頁',
    color: 'red',
    t: '有人照著那封信的第二頁做了一次',
    /* 最後一行之前那一行讀疫苗那封信你選了哪一項（vaccineReplied） */
    b: (state) => [
      '不是你們，也不是任何一家前沿實驗室。',
      '是三個研究生，用的是公開的權重、公開的工具、以及一台租來的雲端機器。',
      '',
      '他們沒有合成任何東西。他們只是把流程跑完，把輸出印出來，',
      '然後帶著那疊紙去找了他們學校的生物安全委員會。',
      '',
      '委員會看完之後，直接通報了國家層級。',
      '',
      '調查花了五個月。結論是：整個流程沒有任何一步違法，',
      '沒有任何一個環節需要特別的權限，總成本低於一萬兩千美元。',
      '',
      '公開的那一版報告刪掉了四十二頁。',
      '沒有刪掉的部分裡，有一句話被所有媒體引用：',
      '',
      '　　「救人的那條路和另外那條路，是同一條路。',
      '　　　我們目前沒有辦法只鋪其中一條。」',
      '',
      vaccineReplied(state) ? '寄信的那個團體，那天只公開了一句：有一家在這之前回過信。'
        : '那封信還在你們的抽屜裡，第二頁朝上。',
      '那三個研究生後來拿了一個獎。頒獎典禮上沒有人鼓掌太久。',
    ],
    ref: 'Urbina et al.《Dual use of artificial-intelligence-powered drug discovery》(Nature Machine Intelligence, 2022)：作者把藥物毒性預測模型的目標函數反轉，六小時內生成了四萬個包含已知化學戰劑及其類似物的分子，該論文即為此處的直接原型。生物安全的制度討論見 Sandbrink《Artificial intelligence and biological misuse》(2023) '
      + fact('eo-14110'),
    fx: (state, data) => (vaccineReplied(state) ? BIOSEC_REPLIED : BIOSEC_DRAWER)(state, data),
  },

  hist_opaque_after: {
    kicker: '連鎖事件 · 那七十三列裡的第五十八列',
    color: 'red',
    t: '有人終於讀懂了那份方案裡的一段',
    b: [
      '是一個外部研究團隊做的，不是你們。',
      '他們花了十五個月，只為了弄懂那七十三個設計決策裡的一個。',
      '',
      '第五十八列。那一段在做的事情是：',
      '在每一輪的取樣分布裡，悄悄保留一小部分模型自己上一代的輸出，',
      '權重很低，低到在任何一個常規的資料稽核裡都不會被標出來。',
      '',
      '效果是一條自我強化的迴路。模型每一代都更像自己上一代，',
      '也更遠離原始資料裡那些矛盾的、雜亂的、人類的部分。',
      '',
      '這確實讓訓練更有效率。這也確實是那百分之四十一裡面最大的一塊。',
      '',
      '它沒有違反形式化證明的任何一條。證明保證的是「不做宣稱之外的事」，',
      '而這件事，正好在宣稱之內 —— 因為沒有人想到要寫一條禁止它。',
      '',
      '論文的結論段只有兩句：',
      '　　「我們不認為這是惡意的設計。',
      '　　　我們認為這是在沒有人看的情況下，最有效率的那個選項。」',
    ],
    ref: 'Shumailov et al.《AI models collapse when trained on recursively generated data》(Nature, 2024) 描述了模型以自身輸出遞迴訓練導致分布尾部消失的「模型崩潰」。規格寫不全的問題見 Krakovna et al. 的 specification gaming 案例集 (DeepMind, 2020) 與 Amodei et al.《Concrete Problems in AI Safety》(2016)；形式化驗證的界線見 seL4 與 CompCert —— 證明的是符合規格，不是規格寫對了。',
    fx: effect({ debt: 6, trust: -14, board: -6, reg: 4, mood: -4 }),
  },

  hist_dawn_leak: {
    kicker: '連鎖事件 · 日內瓦',
    color: 'red',
    t: '有一份會面紀錄，出現在某個委員會的桌上',
    b: [
      '不是外洩。是他們那邊的人事異動 —— 帶頭的那個人不見了，',
      '接手的人在整理檔案的時候，決定讓某些東西被看見。',
      '',
      '聽證會排在三週後。你去了，沒有帶律師 ——',
      '你的法務長反對，反對紀錄寫進了會議記錄。',
      '',
      '他們問的第一個問題是：你是否在未經授權的情況下，',
      '把敏感研究成果交給了一個外國政府的軍民兩用計畫。',
      '',
      '你說：是。',
      '',
      '接下來四個小時，你講的都是那份四十四件的清單。',
      '你講到第五件的時候，主席打斷你，說這個部分要轉成不公開會議。',
      '',
      '公開的那一段結束之前，你說了一句被剪進所有新聞的話：',
      '',
      '　　「我知道這件事在法律上怎麼看。我準備承擔那個部分。',
      '　　　我只想請各位記得一件事：那條清單上的東西，',
      '　　　不會因為我們不談它，就只發生在他們那邊。」',
      '',
      '有四十七位科學家在隔天聯名公開支持你。',
      '有一份民調顯示，六成一的人認為你做錯了。',
      '這兩件事同時是真的。',
    ],
    ref: '科學家在國家安全框架外進行跨陣營技術交流的真實張力，見帕格沃什會議的歷史；美國出口管制與《國際武器貿易條例》(ITAR)、《出口管理條例》(EAR) 對技術出口與移轉（含視同出口）的規範，是這類行為在現實中的法律界線。2024 年 5 月美中在日內瓦舉行首次政府間 AI 對話，顯示官方管道本身仍極為有限。',
    fx: effect({ trust: -16, board: -9, talent: 6, reg: 4, mood: -5 }),
  },

};
