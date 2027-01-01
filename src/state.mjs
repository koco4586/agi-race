import { newDawn } from './storylines/dawn.mjs';

/* ═══════════ 遊戲狀態 ═══════════
 * 一場遊戲的 state 物件長什麼樣子，全部寫在 newGame() 那一個物件字面值裡 ——
 * 那是所有欄位唯一的定義處，加欄位就加在那裡，不要在別的模組憑空長出來。
 * 另外三張開局用的表：DIFFS 四個難度、COMPANIES 四個開局、COMPANY_BY_KEY 按 key 查 COMPANIES。
 * DIFFS 的 tone 是開局選單上那句 hint 的顏色，值是 C 表的鍵名（跟效果行 say 同一套），
 * 空字串是終端預設色；intro.mjs 的 difficultyItems() 照它上色。
 * 能力終點 AGI 是一個常數，放在 core/tables.mjs。
 */
/**
 * 四個難度，鍵就是 --diff 的值。money 是起始資金（百萬美元），agg 是對手成長速度的倍數，
 * name 與 hint 是難度選單上印的名字與說明。
 */
export const DIFFS = {
  /* 種子輪。現實錨點：SSI 首輪 $1B、Thinking Machines 種子 $2B。 */
  easy:   { key: 'easy',   name: '穩健起步', money: 450, agg: 0.84, hint: '對手保守，資金充裕', tone: 'Grn' },
  normal: { key: 'normal', name: '標準競賽', money: 360, agg: 1.00, hint: '設計上的平衡體驗', tone: '' },
  hard:   { key: 'hard',   name: '軍備競賽', money: 294, agg: 1.16, hint: '對手激進，錢很緊', tone: 'Yel' },
  brutal: { key: 'brutal', name: '最後六年', money: 240, agg: 1.34, hint: '所有人都在狂奔', tone: 'Red' },
};

/*
 * 台北那一格（追趕者）開局時美國那兩家（Heliacal、Signatory）的能力與對齊是通用初值的幾倍（這個倍數是作者定的數）：
 * COMPANIES 裡台北那一格的 fx 乘，newRivals 照舊是四個開局共用的初值
 */
const TAIPEI_US_HEAD = 1.7;

/**
 * 四個開局，順序就是開局選單的順序，sim.mjs 的 playSeeded 照索引抽。
 * key：hangzhou（開源那一家）· garage · taipei · defense，寫進 state.origin；以開局為鍵的表都用這四個字。
 * tag 是選單上那一格的說明：一行的字串，或兩行的陣列（第一行事實、第二行翻轉它，選單上第二行加粗）；
 * 開場那一頁只印第一行（openingLine）。hint 是選單上名字右邊那一句（開源那一格、台北與國防部有；國防部那一句
 * 寫這一格還沒做完），tone 是它的顏色（C 表的鍵名，跟 DIFFS 的 tone 同一套）；intro.mjs 的 originItems() 照它上色。
 */
export const COMPANIES = [
  { key: 'hangzhou', name: 'Prophecy', label: '杭州，挑戰者',
    tag: ['鎮上家教一小時，要她媽媽做半天工。你創業，是想讓她也用得起最好的 AI。',
      '大家對挑戰者的期待，是別輸得太難看；你想證明的，是你能比他們好。'],
    hint: '做的東西得公開', tone: 'Yel',
    fx: (state) => { state.compute -= 2; state.talent += 8; state.trust += 5; state.money -= 18; } },
  { key: 'garage', name: 'Prophecy', label: '車庫裡的四個人',
    tag: '四個人、一間車庫大小的辦公室，牆上寫著「安全地抵達」。錢只夠燒九個月。',
    fx: (state) => { state.money += 38; state.board += 6; } },
  { key: 'taipei', name: 'Prophecy', label: '台北，追趕者',
    tag: ['你在台北創業，第一個投資人只問一句：多久能追上美國？',
      '大家說軟體歸美國、硬體歸這座島；你想證明，模型也可以是島上做的。'],
    hint: '有挑戰性的起源', tone: 'Yel',
    fx: (state) => {
      state.compute += 4; state.money += 9; state.talent -= 4;
      for (const rival of state.rivals) if (rival.key === 'helion' || rival.key === 'covenant') {
        rival.cap *= TAIPEI_US_HEAD;
        rival.align *= TAIPEI_US_HEAD;
      }
    } },
  { key: 'defense', name: 'Prophecy', label: '國防部的承包商',
    tag: '國防部是你唯一的客戶。他們很有耐心，但不會永遠有耐心。',
    hint: '（還沒做完）', tone: 'Yel',
    fx: (state) => { state.money += 68; state.trust -= 8; state.board += 4; } },
];

/**
 * 按 key 查 COMPANIES，鍵就是 state.origin 存的那個字。
 * 表沒有原型：查 toString / constructor 得到 undefined，不是 Object.prototype 上的函式。
 */
export const COMPANY_BY_KEY = Object.assign(Object.create(null),
  Object.fromEntries(COMPANIES.map((company) => [company.key, company])));

/** 開場那一頁印的那一句：tag 是兩行的陣列時回第一行，一行的字串照回。intro.mjs 的開場那一頁與 audit.mjs 讀它。 */
export const openingLine = (company) => (Array.isArray(company.tag) ? company.tag[0] : company.tag);

/**
 * 上一代模型的能力：最近一次大規模訓練之前的能力（state.lastGenCap，actions.mjs 的訓練那一支記），
 * 夾到現在的能力（訓練之後能力被扣回去、扣掉的比那一次訓練加上去的還多，上一代不比現在強）；
 * 還沒訓練過的局（0）照舊是能力減 11。兩種都至少 1。storylines/opensource.mjs 的 lastGenRank（開源提案三頁）與
 * events/rival-aurelian.mjs 的交易（Antecessor 往你的上一代靠）讀同一支。
 */
export const lastGenOf = (state) => Math.max(1, state.lastGenCap
  ? Math.min(state.cap, state.lastGenCap) : state.cap - 11);

/**
 * 四家對手的初始狀態。程式判斷是哪一家只看 key（RIVAL_NEWS、state.rivalNewsSeen、state.rel 的鍵）；
 * name 與 loc 只拿來顯示。motto 是兩行，每行不超過 46 顯示欄；資訊頁的對手那一頁在寬版面兩句各自起行，
 * 窄版面把兩句接成一段，都照版面寬度折行。
 * 長明多一格 bank：每季的成長先存在那裡，economy.mjs 的 tickRivals 每三季整筆加進能力。
 * 這裡是四個開局共用的初值；台北那一格的 fx 另外把 Heliacal、Signatory 的能力與對齊乘 TAIPEI_US_HEAD。
 */
export function newRivals(agg) {
  return [
    { key: 'helion', name: 'Heliacal Dynamics', loc: '加州',
      cap: 6.0, align: 2.5, agg: 1.25 * agg, care: 0.42, debt: 4, risk: 0, alive: true,
      motto: ['整批晶片、專屬電廠、最好的人，我們從不排第二。', '買得到的我們全買了。剩下那幾樣，錢買不到。'] },
    { key: 'changming', name: '長明智算', loc: '深圳',
      cap: 5.0, align: 3.2, agg: 1.05 * agg, care: 0.72, debt: 3, risk: 0, alive: true, bank: 0,
      motto: ['國家什麼都給了：資料中心、長江學者、國家基金。', '條款只有一條：不准失敗。'] },
    { key: 'aurelian', name: 'Antecessor Labs', loc: '倫敦',
      cap: 4.0, align: 4.5, agg: 0.80 * agg, care: 1.15, debt: 1, risk: 0, alive: true,
      motto: ['我們全都公開：方法、權重，還有失敗的那幾次。', '開源的那天，領先結束了，而引用才剛剛開始。'] },
    { key: 'covenant', name: 'Signatory Research', loc: '舊金山',
      cap: 3.5, align: 1.8, agg: 0.85 * agg, care: 1.50, debt: 3, risk: 0, alive: true,
      motto: ['給它的憲章寫著：我們是一家公司，我們會犯錯。', '所以我們准它拒絕我們，這一條我們沒刪。'] },
  ];
}

/**
 * 開局背景的 fx 在這一支裡套，不在呼叫端套：每一個造局的呼叫端（遊戲、--sim、--audit、
 * --preview、tools/）拿到的都是套過開局 fx 的 state，`tools/balance.mjs` 量的就是玩家玩到的那一個遊戲。
 * 檢查它的是 `test/contract/origin-fx.test.mjs`。
 */
export function newGame(company, diff) {
  const state = {
    company: company.name, origin: company.key,
    /*
     * 這一局玩的是哪個難度，唯一的存活紀錄。
     * 底下三個地方都把 diff 當場消費掉、沒有留副本：起始資金變成 state.money、
     * newRivals(diff.agg) 只留下乘完的係數、newDawn(diff) 只留下乘完的 base。
     * 存 key 不存物件 —— DIFFS 是匯出的常數，查得回 name 與係數，
     * 而存物件的話它會跟 DIFFS 分岔（存檔、改平衡、兩邊就不是同一筆）。
     */
    diff: diff.key,
    year: 2026, q: 1, turn: 0,
    money: diff.money,
    // 這一局真正的起始資金：開局的 fx 套完之後改成套完的 money；結局頁讀
    startMoney: diff.money,
    compute: 5,
    cap: 5, align: 4,
    talent: 30,
    trust: 45,
    mood: 62,            // 民意：高=期待，低=恐懼
    reg: 8,              // 全球監管強度
    board: 65,           // 董事會信心
    debt: 3,             // 安全債
    risk: 0,
    riskSeen: false,     // 風險組攤開過了沒有，見 safety.mjs 的 checkRiskReveal
    alignSeen: false,    // 對齊研究那一頁演過了沒有，見 safety.mjs 的 checkAlignUnlock
    redteamSeen: false,  // 紅隊演練那一頁演過了沒有，見 safety.mjs 的 checkRedteamUnlock
    stage: 0,            // 公司地位，只升不降：記的是名聲、不是現況（opinion.mjs 的 checkStage 每季更新一次）
    worldLevel: 0,       // 全世界最強模型的等級
    milestones: {},
    rivals: newRivals(diff.agg),
    // 四家對手的關係等級 0~3，鍵是 newRivals() 的 key；rivals.mjs 的 rivalEvent 寫，relLevel 與 alliedTag 讀
    rel: { helion: 0, changming: 0, aurelian: 0, covenant: 0 },
    // 四家各自還要冷卻幾季才輪得到下一格對手事件；rivals.mjs 的 rivalEvent 寫、讀
    relCd: { helion: 0, changming: 0, aurelian: 0, covenant: 0 },
    // 四家各自停在第二級的時候來拜訪過幾次，最多兩次；rivals.mjs 的 rivalEvent 寫、讀，結算頁（aftermath.mjs）讀
    relTrades: { helion: 0, changming: 0, aurelian: 0, covenant: 0 },
    // 四家各自升到第 n 級的那一刻：relAt[key][n] = { turn, y, q }，存當時 state 上的 turn / year / q；
    // rivals.mjs 的 rivalEvent 寫，結算頁讀
    relAt: { helion: {}, changming: {}, aurelian: {}, covenant: {} },
    // 四家的升級格與拜訪格演完量到的差，一欄一個帶正負號的累計：relGave 是你付出去的、relGot 是它給你的；
    // rivals.mjs 的 rivalEvent 寫，結算頁的帳讀
    relGave: { helion: {}, changming: {}, aurelian: {}, covenant: {} },
    relGot: { helion: {}, changming: {}, aurelian: {}, covenant: {} },
    osOpen: 0,           // 開源提案四個選項與 Antecessor 第二級交易的累計點數；rivals.mjs 的 relScore 讀
    // 開源提案每一次選的那一項的 value，照次序；storylines/opensource.mjs 的 openSourceEvent 寫，
    // 同一檔的 openSourcePage 讀最後一筆（第二、三頁印上一次選了什麼）
    osPicks: [],
    // valTier 只升不降：記的是估值到過的量級（名聲）、不是現在的估值；一季最多推一階（rivals.mjs 的 climbValuation）
    valTier: 0,          // 估值走到第幾階（0~3，門檻是 rivals.mjs 的 VAL_AT）；rivalEvent 推，relScore 讀
    coverups: 0, incidents: 0, lastIncCount: 0, heat: 0, warned: false,
    // msIncidents：incidents 裡由能力里程碑帶來的那幾件（壞的那一版自帶一件）；milestones.mjs 的 checkMilestones
    // 量 fx 前後的差記，derive.mjs 的 credibility 照里程碑的權重扣、不算沒公開，actions.mjs 的 credibilityLines 印。
    // openReports 不收它，因為能力里程碑那一頁沒有公開的選單，不算公開也不算藏（derive.mjs 的 credibility 也是這樣分）
    msIncidents: 0,
    disclosureAsked: false,   // 「你要怎麼處理？」出現過了沒有，見 incidents.mjs 的 fireIncident
    // disclosureOffers：「你要怎麼處理？」問過幾次（incidents.mjs 的 respondToIncident 每問一次加一，事故池與經濟那一處都算）；
    // 結局頁 Boateng 沒走到的那一行讀（legends-extra.mjs），只給字讀，不進門檻與機率
    disclosureOffers: 0,
    appealCooldown: 0, appeals: 0,
    // revHist 是最近四季的營收；revQ 是它們的平均，見 economy.mjs 的季末結算
    // licHist 是最近四季的授權收入（推出產品的一次性進帳不算）；licQ 是它們的平均，估值讀它（derive.mjs 的 valuation）
    lastCapGain: 0, lastRevenue: 0, revQ: 0, revHist: [], licQ: 0, licHist: [],
    freezeCount: 0,
    autoResearch: false,
    dawn: newDawn(diff),
    // takeoff：季末結算那一步能力到 TAKEOFF 就記成 true（economy.mjs 的 tickEconomy），之後不寫回 false
    takeoff: false, takeoffQ: 0, takeoffHeat: 0, takeoffSeen: false, takeoffWarned: false,
    accord: 0, united: false, pact: 0, unitedTurn: 0, jointHalt: null,
    // accordPeak 是共管協議推到過的最高值：derive.mjs 的 clampAll 寫，dashboard.mjs 的 pactRow 讀（回到 0 照畫）
    accordPeak: 0,
    // 共管到 100 的簽署事件：accordAsked 是第一次問的那一季（0 是沒問過），accordRefused 是選了不簽。
    // 兩個都由 storylines/accord.mjs 的 accordAsk 與不簽那一支寫，accordAsked 只有 accordAsk 自己讀；accordRefused 由
    // 共管各入口（accord.mjs、dawn.mjs 的 accordOpen）、loop.mjs 的 autoChoice、dashboard.mjs 的 pactRow、sim.mjs 的 simGames 讀
    accordAsked: 0, accordRefused: false,
    // 第 41 條：haltWho 是玩家每轉一次鑰匙推一筆被轉的那一家的 key（自動暫停不推），結算頁讀；
    // haltAsked 是送出通報的那一季的 turn（0 是沒送過），haltReal 是那份通報是不是真的。
    // 三個都由 storylines/accord.mjs 的 jointHaltEvent 寫；haltAsked 由同一檔的 haltAlert 讀（一場只送一次），
    // haltReal 由 jointHaltEvent 自己與 endings.mjs 的 UNITED 評語讀
    haltWho: [], haltAsked: 0, haltReal: false,
    // 第 41 條第二刀：dawnWatch 是談判那一則國防豁免（talkDefense）選了頂回去 —— 簽約之後曙光計畫進聯合監測；
    // drillSeat 是第 41 條演練（pactDrill）怎麼收的：'seat' 值班席補上了、'gap' 明年再談、'' 沒演練過。
    // 兩個都由 storylines/accord.mjs 那幾個選項的效果宣告（set）寫；dawnWatch 由 derive.mjs 的 dawnWatched 讀，
    // drillSeat 由 accord.mjs 的 haltAskPage 與 turnKey 讀。
    // selfHalt 是這一季對方要送一份第 41 條的通報給你（actions.mjs 的紅隊演練寫），
    // selfAsked 是送出的那一季（0 是沒送過）；accord.mjs 的 selfHaltEvent 讀 selfHalt、清掉、寫 selfAsked，
    // 紅隊演練讀 selfAsked（一場只送一次）
    dawnWatch: false, drillSeat: '', selfAsked: 0, selfHalt: false,
    // 紅隊刀：rtLast 是上一次做紅隊演練的那一季的 turn（-1 是沒做過）；actions.mjs 的紅隊演練寫，
    // events/rival-changming.mjs 長明拜訪第一格的「上一季」讀。
    // rtCrew 是紅隊那一線怎麼收的：'rotate' 輪調、'out' 一線標註移到外包商、'' 照舊；
    // events/event-pack-3.mjs 心理評估那一則（redteam_burnout）第一、三項的效果宣告 set 寫；紅隊演練讀 'rotate'，
    // events/event-pack-1.mjs 工會與辭呈那兩段回聲讀 'out'。
    // rtOpen 是公開紅隊大賽那一則（public_redteam）怎麼選的：'open' 承諾公開全部、'shut' 只給主辦單位
    // 或自己辦邀請制、'' 沒演過；三個選項的 set 寫，actions.mjs 紅隊那一項說明「報告是公開的」那一句讀。
    rtLast: -1, rtCrew: '', rtOpen: '',
    // declined：玩家婉拒過的主動來信那幾位的 id（roster.mjs 的 recruitOffer 寫），economy.mjs 的 runSiphon 抽人時排除；
    // strainMenu：這一季行動選單那一刻的團隊道德壓力（loop.mjs 在 actionMenu 之前寫，null 是還沒到過選單）；
    // roster.mjs 的 checkDefection 要它與季尾那一刻的壓力都在警告那幾檔（strainTier 第 1 檔起）才擲離職的骰子
    declined: [], strainMenu: null,
    staff: [], lostStaff: [], sins: 0,
    timeline: [],
    stargate: false, stargate2: false, stargateDeclined: false, buildQ: 0, buildPer: 0,
    // 台北那一格自己的兩期（storylines/taipei.mjs 寫；通用星際之門那三個欄位台北一次都不寫）：
    // taipeiPhase 是接受到第幾期（0／1／2）；taipeiDeclined 是拒絕的是第幾期（1 拒絕第一期，之後兩期都不再來；
    // 2 停在第一期）；taipeiLean 是第一期那一頁出現那一季算力低於門檻（Halvorsen 台北版讀）。
    // derive.mjs 的 taipeiPhaseOf 讀第一個，roster.mjs 的 taipeiPreProof 讀前兩個
    // taipeiAhead 是證明那一季領先美國那兩家較強那一家到 AHEAD_LEAD（storylines/taipei.mjs 記；那一季的字與 Halvorsen 台北版讀）
    taipeiPhase: 0, taipeiDeclined: 0, taipeiLean: false, taipeiAhead: false,
    deanSiphon: false, deanTail: false, deanQuip: null, brokeQ: 0,
    // legendReady：這一局條件成立過的傳奇，鍵是傳奇的 id 與 'reid'，只寫 true（名額滿照記）；
    // legends.mjs 的 markReady 寫（checkOtherLegends 與 storylines/reid.mjs 的 checkLegend 每季一開頭），missed.mjs 讀。
    // legendMet：這一局到來過的人物（收或不收都記）→ 到來那一季，鍵是傳奇的 id、'reid'、'sanjay'；
    // legends.mjs 的 personAsk 寫，checkOtherLegends 的彩虹級那一圈與池子、reid.mjs 的 checkLegend 讀（記過的不再來）
    legends: {}, legendReady: {}, legendMet: {},
    seen: {}, pending: [], minorCd: 0, chainCd: 0, secretCd: 0, osCd: 0, osCount: 0,
    // 開源那一格的社群回饋演了幾次、還要冷卻幾季；storylines/opensource.mjs 的 communityEvent 寫也讀
    commCount: 0, commCd: 0,
    // reckless：沒有對齊與可解釋性團隊的玩家；memory.mjs 的 recomputeReckless 每季寫，
    // events/rival-changming.mjs 與 rival-aurelian.mjs 的五格讀
    // safetyGift：Signatory 第三級答應那一刻記 true（events/rival-covenant.mjs 的 deal）；
    // safety.mjs 的 checkSafetyChain 下一次呼叫不看點數、直接演下一頁，然後清掉
    alignInvest: 0, safetyTech: 0, safetyGift: false, myLevelAt: {}, reckless: false,
    // alignCut：答應長明的交易扣的對齊效率合計；events/rival-changming.mjs 的 deal
    // （derive.mjs 的 cutAlignEff）寫，alignEff 讀
    alignCut: 0,
    // lastGenCap：上一代模型的能力，就是最近一次大規模訓練之前的能力（0 是還沒訓練過）；
    // actions.mjs 的訓練那一支寫，lastGenOf 讀（開源提案與 Antecessor 的交易）
    lastGenCap: 0,
    // annexTurn：共管協議進「查核附件」那一階（50）那一季的 turn（0 是還沒進）；storylines/accord.mjs 的
    // accordStageEvent 寫，批准程序進場頁「花了幾季」那一句（annexText）讀；只給字讀，不進門檻與機率
    annexTurn: 0,
    // treatyMembers：業界安全協定現在的成員，家的 key（第一次簽成那幾家，續簽時新加入的照 state.rivals 的順序接進來，
    // 破局退出的拿掉）；treatyCap：第一次簽成那一季的能力。actions.mjs 的 treatySign 寫兩個、treatyKeep 加成員、
    // treatyBreak 拿掉退出的那一家；
    // 續簽與破局的結算句、破局挑退出的家、續簽說明梯 20 那一層讀（只給字讀，不進門檻與機率）
    treatyMembers: [], treatyCap: 0,
    oracle: false, oracleCd: 0, oracleEarned: false, modelName: null,
    // cancerPhotoTurn：兒童腫瘤那封信選了無償之後第五季那一頁（照片那一頁）演出那一刻的 turn，−1 是還沒演；
    // storylines/cancer.mjs 的 paed_onc_result 寫、legends/real-people.mjs 的 jdean 讀
    cancerGift: -1, cancerPhotoTurn: -1, goodMilestones: 0,
    grace: 0, goodDeeds: [], graceDone: {}, graceShield: false,
    patron: false, patronDeclined: false,
    openReports: 0, hardAppeals: 0, treatySigned: false, exportUsed: false, cleanQ: 0, reid: false,
    // 業界安全協定：treatyCd 是破局之後還要等幾季，actions.mjs 的協定破局那一支寫、協定的 can 讀、
    // economy.mjs 的 decayQuarter 每季減一；treatyFails 是一整場破局幾次（兩種協定都算），破局那一支加一、
    // 失敗句梯子（actions.mjs 的 TREATY_BREAKS）照它讀第幾格
    treatyCd: 0, treatyFails: 0,
    peCooldown: 0,
    // 三個只給畫面讀的計數，不進任何門檻與機率：
    // publicSeen 是輿論事件每一則演過幾次，鍵是 opinion.mjs 的 PUBLIC_EVENTS 的索引，
    //   同一檔的 publicEvent 寫、讀（第二次起換版本）；
    // testified 是作證過幾次，actions.mjs 公開呼籲的作證那一支寫，
    //   同一支的結算句與 events/rival-covenant.mjs 的 cov_l1 讀；
    // oracleHeld 是按住發表會幾次，storylines/oracle.mjs 延後發表那一支寫、讀（結算句換句）
    publicSeen: Object.create(null), testified: 0, oracleHeld: 0,
    // 每一個選擇都要留下痕跡：chose 精確到「哪一次按了哪個鍵」，
    // marks 是跨事件累積的側寫，ledger 是給玩家自己看的流水帳（見 memory.mjs）
    chose: {}, marks: {}, acts: {}, ledger: [],
    // newsSeen 是氛圍新聞的一次性旗標（鍵是 FLAVOR 的索引），rivalNewsSeen 是
    // 對手動態的同一種東西，多一層：外層鍵是對手的 key，每一家一個旗標集合，鍵是「L層:索引」（例如 L2:3）。
    // regNews* 是監管那兩句的冷卻，有這三者，同一句才不會一場印十幾次。
    // lineSeen 是「同一句用過不再抽」那幾池的旗標（鍵是「池名:句子」）：derive.mjs 的 pickFresh 寫、讀
    // （人才虹吸、起飛、曙光的業界動態與事故一場一次；訓練、對齊、紅隊、對手事故、Dean、共管與公約那幾池帶 cycle，
    // 整池念完就清掉那一池的旗標重來）
    lineSeen: Object.create(null),
    log: [], news: [], newsSeen: {}, rivalNewsSeen: Object.create(null),
    // 每家最近一則新聞的純文字 { turn, text }，鍵是對手的 key；economy.mjs 的 tickRivals 與 osReplyNews 寫、
    // rivals.mjs 的對手頁讀
    rivalLast: Object.create(null),
    regNewsAt: -9, regNewsDir: 0,
    deployedThisQ: false,
    // ── 決定型抉擇（events.mjs 的 decideEvent）──
    // decided：帶 decide 的那四則（舊廠來信、維也納那個機構、重現計畫、疫苗那封信）選了第幾項（0 起；無人值守是 0），
    // 鍵是事件的 id，沒有原型；decideApply 寫，decide-events 契約與 historics/historics-1.mjs 的 hist_biosec
    // （疫苗那封信回過了沒有，vaccineReplied）讀
    decided: Object.create(null),
  };
  company.fx(state);
  state.startMoney = state.money;
  return state;
}
