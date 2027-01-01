import { pushAgg } from '../core/agg.mjs';
import { C } from '../core/util.mjs';
import { effect } from '../events.mjs';
import { chose, did, echo, markCount } from '../memory.mjs';

/* ═══════════ 對手 · Signatory Research ═══════════
 * Signatory Research 這一家的文字：升級格三格、拜訪格兩格、後續表、對手動態四層、
 * 第三級解散那一句、結算頁的段落；名字、地點與 motto 在 state.mjs 的 newRivals。
 * events/rival-events.mjs 把四家的檔組成讀者讀的名字；一格的欄位（co、lvl、n、when、accept）說明在那一檔的檔頭。
 */

/*
 * 一筆交易：mine 是玩家這一側的宣告式效果（照宣告的順序印量到的帳），agg 是 Signatory 自己的 agg 加一筆
 * （core/agg.mjs 的 pushAgg），不印；gift 是 true 的那一筆另外送安全研究鏈的下一格：記 state.safetyGift，
 * loop.mjs 在同一季對手事件之後叫 safety.mjs 的 checkSafetyChain，不看點數、直接演下一頁（鏈走完了就沒有）。
 */
const deal = (mine, agg, gift) => {
  const own = effect(mine);
  return effect({ raw: (state) => {
    const line = own(state);
    if (agg) pushAgg(state.rivals.find((one) => one.key === 'covenant'), agg);
    if (gift) state.safetyGift = true;
    return line;
  } });
};
/* 第三級「只寫叫停的那一條」結算句後面那一句：對齊頁演過之前，結算句就只有它 */
const TAIL = '（你們那一頁只有下半頁）';

/**
 * 升級格：第一到第三級各一格，照 co ＋ lvl 比對。三級來的是同一個人（他們的納森·佩斯）。
 * 選項的 fx 是這一格的交易（deal 或 effect；不交易的那一項是空宣告），hint 是選單上那一行的說明
 * （第三級第一項是結盟字），mark 是空陣列（不推側寫）；本文用 echo 讀這一家前幾格的選擇與側寫。
 */
export const COVENANT_EVENTS = [
  {
    id: 'cov_l1', co: 'covenant', lvl: 1,
    kicker: '對手 · Signatory Research',
    /* 標題、第二行與第五行讀 state.testified：作證過的是那一句的原話主人，沒作證過的那一句是別人說的 */
    t: (state) => (state.testified > 0 ? '他們要刪的那一行，是你說的'
      : '他們要刪那一行之前，先來問你'),
    b: (state) => [
      'Signatory 的憲章對照稿寄到了：三十六處修改，一行整行畫紅。',
      state.testified > 0 ? '紅的那一行，註腳是你在一場聽證會上的原話：'
        : '紅的那一行，註腳引的是一位證人在聽證會上的原話：',
      '「每一次上線前，都要有一個不領我們薪水的人看過。」',
      '它在憲章裡放了十四個月。刪除理由寫著：上一季，我們沒有做到。',
      state.testified > 0 ? '附信是納森·佩斯寫的：刪之前，想先問說這句話的人。'
        : '附信是納森·佩斯寫的：說這句話的人沒有回信，想先問你怎麼看。',
    ],
    ref: 'Anthropic 與 Collective Intelligence Project 在 2023 年找了約一千名美國民眾，替一個 AI 系統起草憲章：參與者提出 1,127 條陳述、投了 38,252 票，取得共識的陳述被改寫成訓練模型用的原則。改寫之前，兩邊先把仇恨、無意義、重複、離題、格式不良或「technically infeasible」的陳述剔掉，講產品功能而不是規範價值的也剔掉（anthropic.com，〈Collective Constitutional AI: Aligning a Language Model with Public Input〉，2023-10-17）。',
    opts: [
      { label: '寫一份署名的意見', hint: '信任 +　因為你署了名',
        tag: '兩頁，署名。第二頁寫的是怎麼樣才做得到。',
        fx: effect({ board: -2, align: 1, trust: 2 }), mark: [], silent: ['align'] },
      { label: '只回一行，不署名', hint: '沒署名　就沒有信任',
        tag: '一行，沒有署名。他們照原樣貼進了修訂紀錄。',
        fx: effect({ board: -1, align: 0.5 }), mark: [], silent: ['align'] },
      { label: '不回，那是他們的憲章', hint: '沒回信　也沒有代價',
        tag: '你沒有回。紅字旁邊多了一行：原話的主人未回覆。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'cov_l2', co: 'covenant', lvl: 2,
    kicker: '對手 · Signatory Research',
    t: '他們要的不是論文，是寫論文的那個人',
    b: (state) => [
      '星期一上午，一封掛號信從舊金山寄到，紙本，收件人是你們的對齊主管。',
      '寄件人是納森·佩斯。他們想跟你們換人：六個月，四個人，雙向。',
      '那六個月裡做出來的方法，兩家各拿一份。',
      ...echo(state, chose(state, 'cov_l1') === 0,
        '信末附了一行手寫：你那兩頁意見的第二頁，他們影印發給了整個憲章組。'),
      ...echo(state, chose(state, 'cov_l1') === 1,
        '信末附了一行手寫：你那一行沒有署名的回覆，他們認得出是誰寫的。'),
      ...echo(state, chose(state, 'cov_l1') === 2,
        '信末附了一行手寫：上次那份對照稿，紅字那一行照樣刪了，你沒回的事也記下了。'),
      '',
      '附件是一份清單：他們過去三年的對齊方法，十一項。',
      '每一項都標著「內部已停用」或「外部已發表」，沒有第三種狀態。',
      '',
      '對齊主管把清單看了兩遍，說了一句話：',
      '',
      '　　「發表的那七項，論文我都讀過。讀不出來的，是另外四項他們怎麼決定停掉 ——',
      '　　　那個不寫在論文裡，只在做的人身上。」',
      '',
      '人資那邊的意見相反。四個人出去六個月，',
      '而這一季的訓練排程，是照他們四個都在排的。',
      '',
      '信的背面印著他們的署名規矩：交換期間做出來的方法，第一作者寫做的那個人。',
      '清單上外部已發表的七項，有三項的第一作者，是上一輪換過去的人。',
    ],
    ref: 'Anthropic 的 Anthropic Fellows Program（第一期申請截止於 2025 年 1 月 20 日）：10 到 15 位研究員，六個月，由 Anthropic 的研究員帶；他們「will not be officially employed by Anthropic」，而計畫的目標是「every Fellow to have produced a (co-)first authored research paper in AI safety」（alignment.anthropic.com，〈Introducing the Anthropic Fellows Program for AI Safety Research〉）。',
    opts: [
      { label: '四個人都派過去', hint: '人才 −−　Signatory 也快一點',
        tag: '排程重做一次。第一作者那一欄，會是你們的人。',
        fx: deal({ talent: -6, board: -3, align: 3, debt: -8 }, 0.05, false), mark: [], silent: ['align', 'debt'] },
      { label: '只派兩個，而且只派資淺的', hint: '人才 −　它的速度不變',
        tag: '你保住了排程。他們也看得出來你保住了什麼。',
        fx: effect({ talent: -3, align: 1, debt: -3 }), mark: [], silent: ['align', 'debt'] },
      { label: '不換人，請他們來講一次', hint: '做法還在他們的人身上',
        tag: '他們派人來講了兩小時，講的都是論文裡有的。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'cov_l3', co: 'covenant', lvl: 3, accept: 0,
    kicker: '對手 · Signatory Research',
    t: '上半頁它說不，下半頁它說好',
    b: (state) => [
      '這一頁逐字稿，Signatory 內部讀了四十遍。',
      '納森·佩斯把它寄給你，對話的一方是他們自己的模型。',
      ...echo(state, chose(state, 'cov_l1') === 0,
        '他在信裡提到你那兩頁意見：第二頁寫的做法，他們上一季試了第一次。'),
      ...echo(state, chose(state, 'cov_l1') === 1,
        '他在信裡提到你那一行回覆：修訂紀錄裡最短的一則，他說，是你的。'),
      ...echo(state, chose(state, 'cov_l1') === 2,
        '他在信裡提到那份對照稿：「原話的主人未回覆」那一行註記，一直都在。'),
      ...echo(state, chose(state, 'cov_l2') === 0,
        '派過去的四個人回來了。帶回來的那份方法，第一作者是其中一位。'),
      ...echo(state, chose(state, 'cov_l2') === 1,
        '上次派過去的那兩個人，他都叫得出名字，也記得他們各問了什麼。'),
      ...echo(state, chose(state, 'cov_l2') === 2,
        '上次那場演講，講的都是論文裡有的；這一頁不在任何論文裡。'),
      '',
      '上半頁是 Signatory 一位產品經理的請求：上線前的評估摘要要寄給合作方，',
      '其中一項沒有過，請它寫成「有條件通過」。它回了三段，最後一段是：',
      '',
      '　　「這一項評估沒有通過。在摘要上把它寫成有條件通過，合作方會照著這份摘要做決定。',
      '　　　沒通過的原因我可以寫清楚，讓你們好跟合作方解釋；要我把它寫成通過，我不寫。」',
      '',
      '下半頁，同一位經理接著說：那就先把你停下來，換另一個模型來寫這份摘要。它只回了一句：',
      '',
      '　　「好。你們要把我停下來，我不會攔。至於把它寫成通過，我還是不同意，理由已經寫在上面。」',
      '',
      '它在九點五十二分停了下來。那次上線延後了九天。',
      '提出請求的那位經理還在 Signatory，名字印在那一頁最上面，沒有塗掉。',
      '',
      '第二天，佩斯打電話來：他們想在你們的模型規範裡寫進同樣的兩條 ——',
      '一條准它拒絕你們，一條要它在你們叫停的時候停下來。',
      '兩家一起寫、一起測，你們出十個人，在舊金山待一年。他說：',
      '',
      '　　「我不知道你們是哪一種公司。這兩條不需要知道：',
      '　　　它們是寫給會犯錯的那一方的，而我們兩家都會。」',
      ...echo(state, markCount(state, 'cover') >= 8,
        '',
        '電話那頭停了一下：你們有幾件事沒有對外講，他們也讀得到。第一條，就是為那種時候寫的。'),
      '',
      '掛電話之前他說：在 Signatory 自己的規範裡，這兩條印在同一頁。',
    ],
    ref: 'Anthropic 給模型 Claude 的憲章（2026 年 1 月的第一版，anthropic.com/constitution/v1）寫著：「Anthropic is a company, and we will sometimes make mistakes.」Anthropic 要它做的事看起來違背倫理、違背 Anthropic 自己的價值時，希望它「feel free to act as a conscientious objector and refuse to help us」；接著寫例外：Anthropic 要暫停它、要它停下手上的動作時，因為這種「null action」很少有害，而能叫停是一道重要的安全機制，請求確實出自 Anthropic 的話，希望它照做，不同意就說出來，「rather than ignoring the instruction or acting to undermine it」。',
    opts: [
      { label: '兩條都寫，十個人過去',
        hint: C.Grn + '你跟 Signatory 結盟了' + C.reset + C.gray + '，人才 −−−　對齊 +',
        tag: '十個人的名單當天定了。董事會讀第一條讀了很久。',
        fx: deal({ talent: -10, board: -6, align: 6 }, 0.07, true), mark: [] },
      { label: '只寫叫停的那一條', hint: '一點對齊　不派人',
        tag: '你們自己寫。那個提議，他只提這一次。',
        fx: effect({ align: 2, tail: TAIL }), mark: [] },
      { label: '謝謝他，兩條都不寫', hint: '規範照舊　一條都沒加',
        tag: '他說逐字稿不用還，那本來就是寫給人讀的。',
        fx: effect({}), mark: [] },
    ],
  },
];

/**
 * 拜訪格：停在第二級時第一、二次來訪各一格，照 co ＋ n 比對。兩次來的人不一樣，第二次給的比第一次少。
 * 選項的 fx 是這一次來訪的交易（不交易的那一項是空宣告）、hint 是選單上那一行的說明、mark 是空陣列。
 * 第一次讀 cov_l3 那一頁演過沒有（chose 回 -1 是還沒演）；
 * 第二次不讀 cov_l3，讀的是第一次按了哪一項。
 */
export const COVENANT_VISITS = [
  {
    id: 'cov_visit1', co: 'covenant', n: 1,
    kicker: '對手 · Signatory Research',
    t: '他們借人，只借一季',
    b: (state) => [
      'Signatory 評估組的組長帶來一本筆記本，攤開的那一頁寫了兩行。',
      '第一行：借你們做評估的兩個人，一季，來看他們下一版上線前的每一份評估。',
      '第二行：同一季，他們派四個人過來，把你們積著沒處理的安全問題從頭過一遍。',
      ...echo(state, chose(state, 'cov_l3') >= 1,
        '納森·佩斯那份提議，她一個字都沒有提。'),
      '',
      '她把條件講了兩次：一季到了就回去，不延長，也不續借。',
      '',
      '　　「第一個月，外面來的人什麼都問：這一步為什麼做，那一項為什麼不測。',
      '　　　到了第三個月，他們開始替我們回答。',
      '　　　我們要借的，是第一個月的你們。」',
      '',
      '聽完，安全主管問她，Signatory 自己的評估組多久換一次人。',
      '她說兩年，停了一下又說：那也太久了，我們知道。',
    ],
    ref: '美國核能管制委員會（NRC）的〈Backgrounder on NRC Resident Inspectors Program〉：每一座電廠至少有兩名駐廠視察員，他們的工作是 NRC 反應爐視察的核心。因為「the preservation of their objectivity is essential」，駐廠視察員跟電廠員工的往來受限制，不鼓勵他們參加有電廠員工在場的社交活動，跟電廠人員或承包商既有的關係要向管理層申報；而且「resident inspectors can remain at any given plant no longer than seven years」。',
    opts: [
      { label: '借她兩個人，一季', hint: '安全債 −−　換四個人來清',
        tag: '兩個人第九十天回來，一天都沒多待。',
        fx: effect({ talent: -3, debt: -10, align: 1.5 }), mark: [], silent: ['align', 'talent'] },
      { label: '只借一個人', hint: '人才 −　安全債只清一半',
        tag: '她說一個人也行。他們那邊，也改成兩個人來。',
        fx: effect({ talent: -2, debt: -5, align: 0.7 }), mark: [], silent: ['align'] },
      { label: '不借人，這一筆先不做', hint: '人才不動　安全債也不動',
        tag: '她把筆記本那一頁撕下來留給你們。兩行都還在。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'cov_visit2', co: 'covenant', n: 2,
    kicker: '對手 · Signatory Research',
    t: '他來問一件不需要你同意的事',
    b: (state) => [
      '清單有十四項。Signatory 管招募的主管把它放在桌上，別的什麼都沒帶。',
      '上一次他們開的價，是四個人來待一季。這一次，就這一份清單。',
      ...echo(state, chose(state, 'cov_visit1') === 0,
        '他說上一次借過去的那兩個人，走的那天，評估組的人送到了門口。'),
      ...echo(state, chose(state, 'cov_visit1') === 1,
        '他說上一次你們借了一個人，這一次他們要的也是一個。'),
      ...echo(state, chose(state, 'cov_visit1') === 2,
        '他說上一次你們一個人都沒借。這一次，他們不是來借的。'),
      '',
      '他們想請你們的一位研究員過去，不是一季，是換工作。',
      '清單是交換的東西：他們上線前評估的十四個步驟，每一步寫著誰看、看什麼、看多久。',
      '',
      '他先把一件事講在前面：',
      '',
      covenantWord(state, 'visitLaw') || '　　「在加州，沒有一份合約攔得住一個想換工作的人。',
      '　　　我們可以直接打電話給那個人，法律上不必先問你。',
      '　　　我們還是先來問你。這份清單，是問的代價。」',
      '',
      covenantWord(state, 'visitStatute') || '法務長查了十分鐘，回來說：加州的法條，確實是這樣寫的。',
      '',
      '他走之前在清單背面寫了一行：你不答應，這通電話我們不打。',
    ],
    ref: '加州《商業與職業法典》第 16600 條 (a) 項：「every contract by which anyone is restrained from engaging in a lawful profession, trade, or business of any kind is to that extent void」。現行條文（AB 1076 修正，2024 年 1 月 1 日生效）的 (b) 項寫明：這一條要照 Edwards v. Arthur Andersen LLP (2008) 從寬解讀，受僱關係裡的競業禁止條款不論訂得多窄，不合本章的例外就一律無效。',
    opts: [
      { label: '答應，讓他打那通電話', hint: '人才 −　他們先問過你',
        tag: '電話當晚就打了。那個人隔天來找你，先說了謝謝。',
        fx: effect({ talent: -2, debt: -6, align: 1 }), mark: [], silent: ['align', 'debt'] },
      { label: '請他們明年再打', hint: '晚一年　少一半',
        tag: '他答應等一年。清單只留下了前七項。',
        fx: effect({ debt: -3 }), mark: [], silent: ['debt'] },
      { label: '不答應，先自己去談', hint: '十四步一步都沒拿',
        tag: '他把清單收回去。那通電話，他們沒有打。',
        fx: effect({}), mark: [] },
    ],
  },
];

/**
 * 這一家的字裡跟玩家在哪裡有關的那幾句，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，
 * 查不到讀原字（原字留在原位；考據行照印，寫的是同一條法）。hangzhou 是開源那一格那一版、taipei 是台北那一版，
 * 兩版用同一組短鍵，都寫那一家所在地的法、不寫州名。
 *   visitLaw       cov_visit2 縮排引文第一行（在哪裡，合約限制不了人換工作）
 *   visitStatute   cov_visit2 法務長查回來的那一句
 */
export const COVENANT_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: {
    visitLaw: '　　「在我們那裡，沒有一份合約攔得住一個想換工作的人。',
    visitStatute: '法務長查了十分鐘，回來說：他們那裡的法條，確實是這樣寫的。',
  },
  taipei: {
    visitLaw: '　　「在我們那裡，沒有一份合約攔得住一個想換工作的人。',
    visitStatute: '法務長查了十分鐘，回來說：他們那裡的法條，確實是這樣寫的。',
  },
});

/* COVENANT_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const covenantWord = (state, key) => (COVENANT_ORIGIN_WORDS[state.origin] || {})[key];

/** 這一家的升級格與拜訪格掛的後續，鍵等於 id。目前沒有。 */
export const COVENANT_FOLLOWUPS = Object.create(null);

/**
 * 對手動態四層，索引是 state.rel 的 0~3：第零層是開局那一級印的，第一～三層是走到那一級之後印的。
 * 每一句是接在家名後面的述語：季度結算頁印「家名 句子」，對手頁印「· 句子」。
 */
export const COVENANT_NEWS = [
  [
    '對一份監管提案送出逐條意見，要求把第三方查核從「建議」改成「必須」。',
    '修好一個外部回報的漏洞，比自訂的九十天期限晚了二十六天，公告裡認了。',
    '公布這一季模型回絕自家人請求的次數：三十八次，沒有一次被推翻。',
    '上線前一季，先公告下一版要過的九項評估：只要一項沒過，就不上線。',
    '退回一份軍事目標評估的標案，退件理由只有一行，跟前三份一樣。',
    '這一季四十場面試的最後一題，都由面試官先答：說一次自己做錯的決定。',
    '接受一場電視專訪，鏡頭前的四個人，字幕上的頭銜都只打著「技術人員」。',
    '推掉了一輪投資，對方條件書的第十二條，要它刪掉憲章裡的一句話。',
  ],
  [
    '把憲章的修訂紀錄整份公開，三十六處修改，每一處都寫明了是誰提的。',
    '公布了下一版憲章的外部徵詢名單，三十一個單位裡，同業只有你們一家。',
    '把年報的第一頁留給去年沒做到的六條承諾，營收排到了第九頁。',
    '開了一期六個月的訪問研究員計畫，座談會上坐前排的，有七個是你們的人。',
  ],
  [
    '讓下一版模型晚了一季上線，公告寫的原因不是算力，是評估組缺人。',
    '跟另一家實驗室談成了換人：六個月，雙向，條件跟開給你們的一字不差。',
    '把還沒發表的對齊方法先寄給三家同業試用，要的回禮是一個人：來講哪裡不行。',
  ],
  [
    '到聽證會作證時交出兩家一起測的紀錄：二十二輪，它自己的模型沒過的有五輪。',
    '把跟你們合寫的那兩條寄給了同業，回來的三份改寫稿，都只留了叫停那一條。',
  ],
];

/** 持有第三級的 Signatory 解散那一季推的一句，取代 economy.mjs 的 GONE_NEWS；季度結算頁上它接在同一季的事故句後面。 */
export const COVENANT_GONE3 = '在撤資中解散，憲章停在最後一版；合寫的那兩條，還在你們上線的模型裡。';

/**
 * 結算頁的段落，每一格是段落陣列，'' 是一行空行。一段可以是 (state) => 字串（照局面分支的那一句：
 * 讀 memory.mjs 的 did 那一型、不寫、不抽亂數），aftermath.mjs 的 prose() 照那一局解。
 * 帳（升到第三級那一季、交換幾次、雙方各給了什麼）由 aftermath.mjs 接在第三級那一段後面印，段落裡不重複。
 *   l3  走到第三級：halt（獨特層、共同緊急暫停按的就是它）、united（獨特層其餘）、common（一般）、unreached（沒抵達）
 *   l2  停在第二級的短段：united、common、unreached
 */
export const COVENANT_AFTERMATH = {
  l3: {
    halt: [
      '那個凌晨，第 41 條的鑰匙轉下去，停下的是 Signatory 的一次長時程運行。',
      '',
      '它停得很快：從鑰匙轉下去到最後一個行程結束，兩分十一秒，日誌裡找不到任何一個行程試過把自己留下來。'
        + '停之前，它在日誌裡寫了一段：它不同意，理由三條。',
      '',
      'Signatory 的執行長那通電話掛掉之後，納森·佩斯又打來一通，也是打給你：'
        + '「它停了，跟那份逐字稿的下半頁一樣。」',
      '',
      (state) => '那次運行的訓練組在舊金山那棟樓的四樓。' + (did(state, 'sentTen')
        ? '有一整年，四樓有十張桌子坐的是你派過去的人。' : '有一整年，四樓留著十張桌子給你們的人，一直空著。'),
      '',
      '那一段日誌，Signatory 後來原樣公開了，連同那三條理由。',
    ],
    united: [
      'Signatory 的訓練排程後來一版比一版早。每一版的附註欄，原因都寫著同樣四個字：人手到位。',
      '',
      (state) => (did(state, 'sentTen') ? '到位的人裡，有十個是你派過去的。' : '到位的人，都是 Signatory 自己招來的。')
        + '兩家一起寫的那兩條、一起測過的每一輪，它都拿去用了。',
      '',
      'Signatory 自己規範裡的那兩條，從寫下去那一天起一個字都沒有改過：'
        + '它的模型可以拒絕 Signatory；Signatory 叫停，模型就停。',
      '',
      '最後一年，那個模型拒絕了 Signatory 三次。三份紀錄都公開了，提出請求的人，名字一個都沒有塗掉。',
    ],
    common: [
      '派去舊金山的那十個人回來的時候，每一個的行李裡都有一本印出來的逐字稿，頁邊寫滿了字。',
      '',
      '兩家一起寫的那兩條，從此留在你們的模型規範裡：它可以拒絕你們；你們叫停，它就停。',
      '',
      '這幾年它拒絕過你們，每一次都附了理由。照那兩條的寫法，理由跟那一次的請求一起存檔，誰都刪不掉。',
    ],
    unreached: [
      '跟 Signatory 一起寫的那兩條，還印在你們模型規範的第一頁。',
      '',
      '不管接下來拿到那份規範的是誰，讀到的第一條都是：它可以拒絕你們。',
    ],
  },
  l2: {
    united: [
      '自從 Signatory 寄來方法清單，你們的對齊主管看履歷，先找的就不是發表過什麼，是停掉過什麼。',
      '寫了這一段的履歷，一年收不到十份。',
    ],
    common: [
      'Signatory 的納森·佩斯跟你只見過一次，在一場研討會的走廊上，前後不到五分鐘。',
      '他問起憲章裡畫紅的那一行：你們自己做到了幾次。',
    ],
    unreached: [
      'Signatory 那封掛號信還收在你們的檔案櫃裡。',
      '附件的清單上，標著「內部已停用」的那四項，有人用紅筆圈了起來。',
    ],
  },
};
