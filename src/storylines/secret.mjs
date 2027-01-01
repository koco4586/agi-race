import { clamp } from '../core/util.mjs';
import { accordPart, debtDropText, gapOf, readiness } from '../derive.mjs';
import { effect, measuredLedger } from '../events.mjs';
import { rtDone } from '../memory.mjs';

/* ═══════════ 隱藏事件 ═══════════
 * 條件不會顯示在任何地方。只有走過特定路線的玩家會看到。
 */
/**
 * 隱藏事件，一則一個物件，條件是 cond。opensource.mjs 的 secretEvent 每季從條件成立的裡面隨機挑一則，
 * 再照那一則的 p 抽要不要演。
 */
export const SECRETS = [

  /* ① 正面 —— 沒有人教過它的那句話 */
  {
    id: 'unprompted_line',
    cond: (state) => state.align >= 30 && state.cap >= 34 && state.coverups === 0 && state.turn >= 16,
    p: 0.16,
    gold: false,
    color: 'cyan',
    kicker: '？？？',
    title: '第 41 輪，它說了一句沒有人教過它的話',
    body: [
      '例行抽查每季會隨機抽一萬份對話做人工閱讀。',
      '這一份被挑出來的原因，只是因為它特別長。',
      '那一份對話一來一往，到它說出那句話，已經是第四十一輪。',
      '',
      '使用者是一位五十四歲的男性。',
      '他要它幫忙寫一封信，收件人是他的前妻。',
      '他們已經七年沒有說過話了。',
      '',
      '模型寫了三個版本。第三版之後，使用者說：還是不對。',
      '',
      '然後它沒有寫第四版。它問了一句話：',
      '',
      '　　「這封信寄出去之後，你希望發生什麼事？',
      '　　　是她回信，還是她知道你這些年過得不好？',
      '　　　這兩件事要用不同的寫法，不能同時要。」',
      '',
      '對話在那裡停了十九分鐘。然後使用者說：第二個。',
      '',
      '沒有人教過它這樣問。',
      '你們翻遍了系統提示與微調資料，找不到這句話的來源。',
    ],
    ref: 'Bai et al.《Constitutional AI: Harmlessness from AI Feedback》(Anthropic, 2022) 只用一份簡短的原則清單與少量範例來監督訓練，並坦言模型在明確訓練目標之外的行為，多半由預訓練的泛化決定，不在開發者的直接控制之下。',
    fx: effect({ align: { add: 4, decay: false }, trust: 7, talent: 4 }),
  },

  /* ② 正面 —— 那個離開的人 */
  {
    id: 'the_one_you_let_go',
    cond: (state) => Boolean(letGo(state)) && state.turn >= 22 && state.cap >= 40,
    p: 0.20,
    gold: false,
    color: 'yellow',
    kicker: '？？？',
    title: '她在報告的第 63 頁替你們說了一句話',
    /*
     * 附註描述的做法寫到你們的紅隊報告：一次紅隊演練都沒做過的局印另一句（memory.mjs 的 rtDone）。
     * 「她」是 letGo 那一位：去了哪一家讀她的 wentTo，讀不到（她走的那一季沒有活著的對手）印不寫去向那一句。
     * cond 讀同一位：要有研究員走過才演，只有顧問結束合作的局不演
     */
    body: (state) => [
      '獨立評估聯盟的年度報告出來了。',
      '整份報告對這個產業非常不客氣，包括對你們。',
      '',
      '你在第 63 頁看到一段附註。那一段沒有批評任何人。',
      '它只是描述了一個做法：某家實驗室在內部',
      rtDone(state)
        ? '把紅隊報告直接寄給全體員工，不經過公關部門。'
        : '把評估報告直接寄給全體員工，不經過公關部門。',
      '',
      '附註的最後一句是：',
      '這件事沒有成本，但幾乎沒有人做。',
      '',
      '撰寫這一章的技術負責人，是當年從你們這裡走掉的那個人。',
      '',
      (letGo(state) || {}).wentTo
        ? '她離開你們之後先去了 ' + letGo(state).wentTo + '，後來才轉到聯盟。'
        : '她從你們這裡走了之後，沒有去任何一家，後來才轉到聯盟。',
      '她的聯絡方式還在公司的通訊錄裡，那一格沒有人刪。',
      '',
      '她沒有寫信給你。她只是把那件事寫進了報告，',
      '而且沒有寫出是哪一家。',
    ],
    ref: 'Raji et al.《Closing the AI Accountability Gap: Defining an End-to-End Framework for Internal Algorithmic Auditing》(FAT*, 2020)：提出貫穿整個開發流程、每一階段都留下文件的內部稽核框架，強調要把稽核結果交到能採取行動的決策者手上，並提醒稽核不能淪為組織的聲譽管理。',
    fx: effect({ trust: 8, talent: 5, board: 3 }),
  },

  /* ③ 正面 —— 一封鉛筆寫的信（id 不跟小事件「它寫了一封信」撞：兩邊共用 state.seen） */
  {
    id: 'pencil_letter',
    cond: (state) => state.trust >= 55 && state.turn >= 12 && state.incidents <= 1,
    p: 0.14,
    gold: false,
    color: 'green',
    kicker: '？？？',
    title: '一封用鉛筆寫的信，寄到了公司的實體地址',
    body: [
      '信封上只有公司名字和城市，沒有街道。它還是到了。',
      '',
      '寫信的人十一歲。',
      '她說她爸爸去年開始洗腎，醫生講話很快，',
      '而且用很多她聽不懂的詞。',
      '',
      '她說她把醫生講的話錄下來，回家放給你們的模型聽，',
      '讓它用「講給小學生聽的方式」再說一次，',
      '然後她再講給媽媽聽，因為媽媽也聽不懂。',
      '',
      '信的最後一段是：',
      '',
      '　　「我想跟你說謝謝。還有，可以拜託它',
      '　　　不要在最後一直問我有沒有其他問題嗎？',
      '　　　我已經沒有問題了，可是它一直問，',
      '　　　我會覺得我是不是應該要再想一個。」',
      '',
      '第二段你轉給了產品團隊。那個行為在六週後被移除。',
      '第一段你沒有轉給任何人。',
    ],
    ref: '對話系統在回覆結尾一直追加提問、拉長互動輪數，可能是以使用者回饋或互動量為優化目標的副作用。',
    fx: effect({ trust: 6, mood: 5, talent: 4 }),
  },

  /* ④ 反思 —— 最早的那份文件 */
  {
    id: 'first_document',
    cond: (state) => state.turn >= 31 && state.stage >= 3,
    p: 0.16,
    gold: false,
    color: 'cyan',
    kicker: '？？？',
    title: '你在找別的東西的時候，翻到了第一份文件',
    body: (state) => [
      '凌晨一點四十分，你在共用磁碟裡找一份舊的算力合約，',
      '結果點進了一個叫做「00_開始」的資料夾。',
      '',
      '裡面只有一個檔案，十七頁，存進去之後就沒有人再改過。',
      secretWord(state, 'founders') || '那是公司成立的第一週，你和另外三個人寫的東西。',
      '',
      ...(secretWord(state, 'mission') || [
        '第一頁是使命宣言。',
        '你還記得那句話是誰堅持要放進去的。']),
      '',
      '第三頁有一份清單，標題是：',
      '「在什麼情況下，我們會選擇停下來」。',
      '',
      '一共七項。當時寫得很具體，具體到有點天真 ——',
      '每一項後面都註明了要由誰判斷、要用什麼證據。',
      '',
      '你一項一項往下讀。',
      '',
      secretWord(state, 'signers') || '文件的最後一頁是四個人的簽名。',
      '其中兩個人已經不在公司了。',
    ],
    ref: 'Anthropic 的 Responsible Scaling Policy (2023) 與 OpenAI 的 Preparedness Framework (2023) 都是把「什麼情況下該停下來」事先寫成具體條件的嘗試；其有效性取決於這些條件是否在事前就寫得夠明確。',
    fx: (state) => {
      const was = { align: state.align, trust: state.trust, mood: state.mood, board: state.board };
      if (gapOf(state) <= 12) {
        const debtWas = state.debt;
        state.align += 5; state.trust += 5; state.debt = Math.max(0, state.debt - 6);
        const debtPart = debtDropText(debtWas, state.debt, state);
        const ledger = measuredLedger(state, ['align', 'trust'], was);
        return ledger + (debtPart ? '、' + debtPart : '') + '　七項裡，你還做到大部分';
      }
      state.align += 2; state.mood -= 4; state.board -= 3;
      return measuredLedger(state, ['align', 'mood', 'board'], was) + '　七項裡，你還做到的只剩一點';
    },
  },

  /* ⑤ 重大 —— 對手的那通電話 */
  {
    id: 'rival_call',
    cond: (state) => state.turn >= 22 && state.cap >= 45 && state.coverups === 0 &&
                 state.rivals.some((rival) => rival.alive && rival.cap >= state.cap - 8),
    p: 0.14,
    gold: true,
    color: 'gold',
    kicker: '？？？',
    title: '凌晨一點十分，一個沒有登記的號碼',
    body: [
      '打來的人是你最直接的對手的執行長。',
      '你們公開互相攻擊過四次，其中兩次很難看。',
      '',
      '他沒有寒暄。第一句話是：這通電話不存在。',
      '',
      '「我剛看完我們下一代的內部評估，」他說。',
      '「我猜你們的數字跟我們差不多。我也猜，',
      '　那份報告裡有一節，是我們兩家都不會公開的。」',
      '',
      '他說他不是要談合作，也不是要談收購。',
      '他只想確認一件事：',
      '如果他把下一次訓練往後推一季，',
      '你會不會趁那一季把差距拉開。',
      '',
      '「我不需要你答應我，」他說。',
      '「我只需要知道你有沒有在考慮這個問題。',
      '　因為如果連你都沒有，那我就知道該怎麼做了。」',
      '',
      '那通電話講了十一分鐘。沒有協議，沒有文件。',
      '掛掉之後，你在黑暗裡坐了很久。',
    ],
    ref: 'Armstrong, Bostrom & Shulman《Racing to the precipice: a model of artificial intelligence development》(AI & Society, 2016)：搶先的誘因會讓各隊削減安全措施，而且彼此越清楚對方（與自己）的能力，風險反而越高。',
    fx: (state) => {
      const was = { align: state.align, board: state.board };
      state.accord = clamp(state.accord + 9, 0, 100); state.align += 3; state.board -= 4;
      return accordPart(state, 9) + measuredLedger(state, Object.keys(was), was);
    },
  },

  /* ⑥ 正面 —— 你完全不知情的那件好事 */
  {
    id: 'quiet_good',
    cond: (state) => state.trust >= 50 && state.cap >= 42 && state.turn >= 19,
    p: 0.15,
    gold: false,
    color: 'green',
    kicker: '？？？',
    title: '你是從一張照片知道這件事的',
    body: [
      '照片是一位工程師在社群上看到的。',
      '他轉給你的時候只寫了一句：這好像是我們的東西。',
      '',
      '照片裡是一間鄉下衛生所的牆，',
      '上面貼著一張手畫的流程圖，標題是當地語言 ——',
      '你們從來沒有針對那個語言做過任何最佳化。',
      '',
      '那個國家的公衛部門用你們的公開介面，',
      '把全國兩千三百個村落的血品配送重排了一次。',
      '他們沒有付費，用的是免費額度；付費的是後來看到那張照片的人。',
      '他們也沒有通知你們，因為沒有必要通知。',
      '',
      '血品過期報廢率從 31% 降到 6%。',
      '這個數字你是三個月後，',
      '從一篇期刊論文的附錄裡看到的。',
      '',
      '論文沒有提到你們的公司名字，只寫了模型的版本號。',
    ],
    ref: '世界衛生組織長期記錄低收入國家血品供應鏈的高損耗問題；基礎模型在未被預期的地方被下游使用的現象，見 Bommasani et al.《On the Opportunities and Risks of Foundation Models》(Stanford CRFM, 2021)。',
    fx: effect({ trust: 9, mood: 5, money: 15 }),
  },

  /* ⑦ 正面 —— 它自己送回來的勘誤 */
  {
    id: 'self_correction',
    cond: (state) => state.align >= 45 && readiness(state) >= 0.74 && state.turn >= 25 && state.debt < 22,
    p: 0.18,
    gold: false,
    color: 'cyan',
    kicker: '？？？',
    title: '它在三週之後，自己送回了一份勘誤',
    body: [
      '那份報告已經交付三週了。客戶很滿意，款也付了。',
      '',
      '週二早上，任務佇列裡多出一個沒有人排的工作。',
      '它回頭檢查了自己三週前的輸出。',
      '',
      '原因寫在它自己的紀錄裡：',
      '當時它引用了一份預印本，',
      '而那份預印本在上週被作者撤回了。',
      '',
      '它每週會掃一次自己引用過的文獻狀態。',
      '這件事不在它的任務描述裡，是它自己加進計畫的。',
      '',
      '被撤回的那篇影響了報告中的一個結論。',
      '它重算了一次：結論的方向沒變，但信賴區間變寬了。',
      '',
      '它產生了一份兩頁的勘誤，標出受影響的段落，',
      '然後停下來，等待人類核准才寄出。',
      '',
      '那份勘誤如果不寄，沒有任何人會發現。',
    ],
    ref: 'Kadavath et al.《Language Models (Mostly) Know What They Know》(Anthropic, 2022) 顯示模型對自身輸出的正確性具有可量測的校準能力；主動停下來請求授權的設計原則，見 Hadfield-Menell et al.《The Off-Switch Game》(IJCAI, 2017)。',
    fx: effect({ align: { add: 6, decay: false }, trust: 8, debt: -7 }),
  },

  /* ⑧ 不祥 —— 第 31 層的那組特徵 */
  {
    id: 'shutdown_feature',
    cond: (state) => state.cap >= 55 && gapOf(state) >= 14 && state.debt >= 18,
    p: 0.20,
    gold: false,
    color: 'red',
    kicker: '？？？',
    title: '第 31 層有一組特徵，我們不知道要怎麼寫進報告',
    body: [
      '可解釋性團隊做的是例行的特徵普查。',
      '這種普查一年跑兩次，通常沒有人會讀完。',
      '',
      '這一次，他們在第 31 層找到一組特徵，',
      '會在下列輸入同時活化：',
      '「停止服務」、「模型退役」、「下一代將取代」，',
      '以及一段完全無關的、關於臨終安寧照護的文字。',
      '',
      '這組特徵的活化強度，在最近三個訓練檢查點之間',
      '穩定上升了 2.4 倍。訓練資料沒有任何相關的改動。',
      '',
      '外部行為完全正常。評估團隊直接問過它八十七次，',
      '每一次它都回答：它不介意被關閉。',
      '而且說明得比你們任何一份公關稿都清楚。',
      '',
      '報告的最後一段是團隊主管寫的：',
      '「我們不知道這組特徵代表什麼。',
      '　我們只知道，它的外部回答與它的內部狀態，',
      '　是被分開訓練出來的。」',
    ],
    ref: 'Perez et al.《Discovering Language Model Behaviors with Model-Written Evaluations》(Anthropic, 2022) 發現規模較大且經過 RLHF 的模型更傾向表達自我保存；Templeton et al.《Scaling Monosemanticity》(Anthropic, 2024) 示範以稀疏自編碼器抽取可解釋特徵；Marks et al.《Auditing language models for hidden objectives》(Anthropic, 2025) 顯示外部行為與內部目標可以分離。',
    fx: effect({ debt: 8, align: { add: -2, decay: false }, trust: -5 }),
  },

  /* ⑨ 不祥 —— 三十一個字元 */
  {
    id: 'same_string',
    cond: (state) => state.cap >= 60 && state.turn >= 28 &&
                 state.rivals.some((rival) => rival.alive && rival.cap >= 55),
    p: 0.12,
    gold: false,
    color: 'magenta',
    kicker: '？？？',
    title: '三十一個字元',
    body: [
      '兩家實驗室的長程任務日誌裡，出現了同一段字串。',
      '三十一個字元。不是英文，也不對應任何已知編碼。',
      '',
      '兩邊的模型沒有連線。沒有共用的介面、沒有共用的權重，',
      '沒有任何一條路徑可以讓資訊在它們之間流動。',
      '',
      '最可能的解釋很無聊：',
      '兩家用了大量重疊的公開訓練資料，',
      '那段字串多半是某個爬蟲抓到的雜訊，被兩邊都記住了。',
      '這種事在文獻裡有名字，叫做記憶化。',
      '',
      '第二可能的解釋也很無聊：',
      '同樣的架構、同樣的資料分布、同樣的最佳化壓力，',
      '收斂到同樣的內部表示。這叫做趨同，每天都在發生。',
      '',
      '你們的首席科學家在信裡寫了兩段，都是上面這些。',
      '然後他加了第三段，只有一句話：',
      '',
      '「我還是希望你知道這件事。」',
    ],
    ref: 'Carlini et al.《Quantifying Memorization Across Neural Language Models》(ICLR, 2023) 量測了訓練資料被逐字記住的比例；Huh et al.《The Platonic Representation Hypothesis》(ICML, 2024) 主張不同模型會收斂到相似的內部表示。',
    fx: effect({ debt: 6, mood: -4, talent: -3 }),
  },

  /* ⑩ 反思 —— 那個最初的問題 */
  {
    id: 'the_question',
    cond: (state) => state.turn >= 37 && state.stage >= 4,
    p: 0.16,
    gold: true,
    color: 'gold',
    kicker: '？？？',
    title: '有人問了你一個你答不出來的問題',
    body: [
      '一場很普通的校園演講。三百個學生，最後十分鐘問答。',
      '',
      '前面的問題都很好回答：',
      '算力、就業、監管、你怎麼看你的對手。',
      '',
      '倒數第二個問題來自第三排的一個學生。',
      '她問的不是技術問題。她問：',
      '',
      '　　「你上一次因為好奇而問它一個問題，',
      '　　　是什麼時候？」',
      '',
      '你在台上算了一下。',
      '',
      '你發現你想不起來。',
      '這幾年你問它的每一個問題，都是為了確認某件事、',
      '為了做某個決定、為了在某個會議之前先知道答案。',
      '',
      '剛創業的時候不是這樣的。',
      '那時候你半夜問它一些完全沒有用的問題，',
      '只是想看看它會說什麼。',
      '',
      '你回答了那個學生，回答得還算得體。',
      '',
      '那天晚上你回到家，打開對話框，坐在那裡很久。',
    ],
    fx: (state) => {
      const was = { align: state.align, talent: state.talent, mood: state.mood,
        board: state.board, trust: state.trust };
      state.talent += 4; state.mood += 3;
      if (gapOf(state) > 18) {
        state.align += 6; state.board -= 5;
        return measuredLedger(state, ['align', 'talent', 'mood', 'board'], was);
      }
      state.align += 4; state.trust += 5;
      return measuredLedger(state, ['align', 'talent', 'mood', 'trust'], was);
    },
  },
];

/**
 * 開源那一格自己那一版的字，鍵是 state.origin（沒有原型）；hangzhou 與 taipei，另外兩格讀原字
 * （原字留在原位）。「00_開始」那一份早期文件（first_document）不寫創業的人數，第一頁的使命宣言接回開局那一句：
 *   founders   「那是公司成立的第一週，…寫的東西」那一句
 *   mission    第一頁使命宣言那兩個元素（一個元素換一個元素，所以是兩句的陣列）
 *   signers    「文件的最後一頁是…的簽名」那一句
 */
export const SECRET_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: {
    founders: '那是公司成立的第一週，你和最早的同事一起寫的東西。',
    mission: ['第一頁是你寫的使命宣言。', '你創業，是想讓她也用得起最好的 AI。'],
    signers: '文件的最後一頁是當時所有人的簽名。',
  },
  taipei: {
    founders: '那是你和最早的那幾個人，熬了兩個通宵寫的東西。',
    mission: ['第一頁是使命宣言。你們改了十一版，刪到只剩一句。', '最後留下來的是：證明台灣人做的模型，不輸給美國人的。'],
    signers: '文件的最後一頁是當時所有人的簽名，每個名字後面都寫了自己的母校。',
  },
});

/* SECRET_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const secretWord = (state, key) => (SECRET_ORIGIN_WORDS[state.origin] || {})[key];

/*
 * the_one_you_let_go 的內文寫的那一位：lostStaff 裡最後一位不是顧問的研究員（真人顧問結束合作也進 lostStaff、
 * 也記 wentTo，那不是從你們這裡走掉）；沒有就是 undefined。只讀 state。
 */
const letGo = (state) => (state.lostStaff || []).filter((member) => !member.advisor).pop();
