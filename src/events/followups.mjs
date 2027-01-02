import { usd } from '../core/util.mjs';
import { repriceTxt, smallSpendInflation } from '../derive.mjs';
import { effect } from '../events.mjs';
import { measuredLedger } from '../events.mjs';
import { did } from '../memory.mjs';
import { chainAgo, chainDate } from './event-pack-1.mjs';

/* ═══════════════ 後續事件 ═══════════════
 * 純內容：CHAIN_FOLLOWUPS 以 id 當 key，裝的是 later(state, turns, id, data) 排程
 * 到期時要演的那一頁 —— 也就是「你三年前的那個決定回來了」。
 * 可以是自動結算（只有 t / b / fx），也可以再給 opts 變成第二次抉擇。
 * 資料形狀見 ADDING-CONTENT 的『連鎖與後續』，state.seen 的一次性旗標規則見
 * MAINTENANCE 的『一次性旗標、冷卻與排程』。
 */

/*
 * 當年真正付出去的那一筆。repriceRun 換算完才蓋上去，所以它已經是玩家那一季
 * 帳上扣掉的金額，不是內容裡寫死的基準幣值 —— 回呼寫的是幾年前的事，
 * 印當年的數才對得上他的記憶。
 *
 * 排程的時候沒寫 mark: true 的話 data 是 {}，這裡回 ''，文案要退回不帶數字的
 * 寫法（--audit 與 --preview 一律傳 {}，所以那條路天天走得到）。
 */
const paidOf = (data) => (data && data.paid > 0 ? usd(data.paid) : '');

/**
 * 這一檔跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，查不到讀原字
 * （原字留在原位）。hangzhou 是開源那一格那一版、taipei 是台北那一版；taipei 的短鍵是 hangzhou 的全部，另有只有台北寫了的
 * siteKicker、siteOffshore。選項的說明換字不在這裡，在那一項的 tagBy（town_deal_leaks 第 1 項；只有開源那一格，台北讀通用版）。
 *   returnsAsk     whistleblower_returns 內文（保密協議限制不了誰可以問什麼）
 *   allySaid       whistleblower_ally 內文（他對誰說那句話）
 *   votesCounties  town_votes_yes 內文（有幾個地方寄企劃書來）
 *   votesKicker    town_votes_yes 的 kicker（followupKicker）
 *   votesTitle     town_votes_yes 的標題
 *   votesDay       town_votes_yes 內文（那一天鎮上的電費）
 *   leaksMargin    town_deal_leaks 內文第 2 個元素（第二期是怎麼過的）
 *   leaksColumn    town_deal_leaks 內文（試算表最後一欄的標題）
 *   leaksVillages  town_deal_leaks 內文（哪兩個地方被標成黃色）
 *   siteKicker    offshore_site 的 kicker（followupKicker 讀；只有台北）
 *   siteOffshore  offshore_site 內文第 4 個元素（只有台北）
 */
export const FOLLOWUP_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: {
    returnsAsk: '管不住聽證會可以問什麼。',
    allySaid: '他對代表們說：我們公司不是沒有犯過錯，',
    votesCounties: '現在有六個縣主動寄企劃書給你們，',
    votesKicker: '連鎖事件 · 環評結果',
    votesTitle: '第二期的環評通過了',
    votesDay: '聽證會那天，鎮上的電費比三年前低。',
    leaksMargin: '環評通過了，聽證會上沒有人反對。',
    leaksColumn: '最後一欄的標題是「反對者單價」。',
    leaksVillages: '有兩個村的數字被標成黃色，備註寫著：',
  },
  taipei: {
    returnsAsk: '管不住立委可以問什麼。',
    siteKicker: '連鎖事件 · 沒有人檢查的那個機房',
    siteOffshore: '機房提前四個月完工，成本低了三成。',
    allySaid: '他對立委說：我們公司不是沒有犯過錯，',
    votesCounties: '現在有六個縣市主動寄企劃書給你們，',
    votesKicker: '連鎖事件 · 鎮長選舉',
    votesTitle: '主張動工的那一位當選了，61% 對 39%',
    votesDay: '開票那天，鎮上的電費比三年前低。',
    leaksMargin: '主張動工的那一位當選了，票數只多了四個百分點。',
    leaksColumn: '最後一欄只有兩個字：「票價」。',
    leaksVillages: '有兩個里的數字被圈了起來，備註寫著：',
  },
});

/* FOLLOWUP_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const followupWord = (state, key) => (FOLLOWUP_ORIGIN_WORDS[state.origin] || {})[key];

/**
 * 沒有選項的後續那一頁的 kicker（events.mjs 的 runPending 組頁時讀它，--audit 照同一個組法）：town_votes_yes 那一則
 * 照開局換成 votesKicker、offshore_site 那一則換成 siteKicker（只有台北），查不到讀原字；其餘讀那一則自己的 kicker。只讀 state.origin。
 */
export function followupKicker(state, entry) {
  return (entry.id === 'town_votes_yes' && followupWord(state, 'votesKicker'))
    || (entry.id === 'offshore_site' && followupWord(state, 'siteKicker')) || entry.kicker;
}

/**
 * 到期的後續要演的那一頁，鍵是排程時給的 id，runPending 用它查；查不到的 id 不演，也不報錯。
 * 故事線、大事件、Jeff Dean 與對手的後續寫在各自的檔，由 registry.mjs 併進來。
 */
export const CHAIN_FOLLOWUPS = {

  /* ── 來自 lawsuit ─────────────────────────── */
  lawsuit_verdict: {
    kicker: '連鎖事件 · 判決',
    color: 'red',
    t: (state, data) => '判決下來了',
    b: (state, data) => [
      '你幾乎已經忘了這件事。' + chainDate(data) + ' 提告，',
      chainAgo(state, data) + '，你選擇打到底。',
      '',
      '法官採信的不是資料有沒有授權，',
      did(state, 'sourceAudit') ? '而是你們查清楚的只有後來那幾批，最早那一批還是說不出來源。'
        : '而是你們當時沒有能力說出自己用了什麼。',
      '判決書裡有一句被所有媒體引用：',
      '「無法說明來源，本身就是一種疏失。」',
    ],
    ref: 'Bender et al.《On the Dangers of Stochastic Parrots》(FAccT, 2021)；Gebru et al.《Datasheets for Datasets》(CACM, 2021) 主張資料集應附帶完整的來源與用途說明。',
    /* 判決賠償是人與法律的錢：runPending 照 wage 走 wageInflation */
    wage: true,
    fx: effect({ money: -475, trust: -7, reg: 6, board: -8 }),
  },

  lawsuit_consent: {
    id: 'lawsuit_consent',
    kicker: '連鎖事件 · 稽核員',
    color: 'yellow',
    t: (state, data) => '和解協議裡的那個人，今天開始上班',
    b: (state, data) => [
      chainDate(data) + ' 的和解條款裡寫著：',
      '對方指派一位獨立稽核員，任期兩年。',
      chainAgo(state, data) + ' 你簽了名。那時候，兩年聽起來不長。',
      '',
      '她今天早上到了，帶著自己的筆電，',
      '第一句話是：請給我訓練日誌的唯讀權限。',
    ],
    ref: 'Raji et al.《Closing the AI Accountability Gap: Defining an End-to-End Framework for Internal Algorithmic Auditing》(FAT*, 2020)。',
    opts: [
      { label: '給她全部權限', hint: '安全債 −−　董事會 −',
        tag: '包括那些你希望她不要打開的資料夾。',
        fx: effect({ debt: -9, trust: 7, align: { add: 2, decay: false }, board: -6 }) },
      { label: '給她一間辦公室和一份摘要', hint: '合規　而且什麼都不會變',
        tag: '法務說協議只寫了要給她權限，沒有寫是哪一種權限。',
        fx: effect({ board: 4, sins: 1, later: { in: 4, id: 'auditor_resigns', mark: true } }) },
    ],
  },

  provenance_standard: {
    kicker: '連鎖事件 · 那份清單',
    color: 'green',
    t: (state, data) => '你那份清單，現在是法規附件三',
    b: (state, data) => [
      paidOf(data) ? chainAgo(state, data) + '，你花了 ' + paidOf(data)
                   : chainAgo(state, data) + '，你花了一大筆錢',
      '把每一批語料的授權狀態逐項公開。',
      '當時董事會有兩個人投了反對票。',
      '',
      '上個月，兩個轄區的主管機關直接把你們的',
      '格式抄進了法規附件，連欄位名稱都沒有改。',
      '現在每一家公司都必須做你已經做完的事。',
    ],
    ref: 'Gebru et al.《Datasheets for Datasets》(CACM, 2021)；Mitchell et al.《Model Cards for Model Reporting》(FAT*, 2019)。',
    fx: effect({ trust: 9, reg: 5, board: 6, money: 25 }),
  },

  auditor_resigns: {
    kicker: '連鎖事件 · 她辭職了',
    color: 'red',
    t: (state, data) => '稽核員辭職，並且寫了一封公開信',
    b: (state, data) => [
      '她在你們公司待了 ' + chainAgo(state, data).replace('以前', '') + '，',
      '看過的東西全部來自你們給她的摘要。',
      '',
      '公開信只有三段。最後一段是：',
      '「我無法稽核我沒有被允許看見的系統，',
      '　而我不願意讓我的名字被用來證明它安全。」',
      '',
      '那封信在四小時內被轉了兩百萬次。',
    ],
    ref: 'Raji & Buolamwini《Actionable Auditing》(AIES, 2019)；Raji et al.《Closing the AI Accountability Gap》(FAT*, 2020)。',
    fx: effect({ trust: -14, reg: 9, board: -7, coverups: 1 }),
  },

  /* ── 來自 whistleblower ───────────────────── */
  whistleblower_returns: {
    id: 'whistleblower_returns',
    kicker: '連鎖事件 · 他回來了',
    color: 'yellow',
    t: (state, data) => '那個被你請走的人，現在坐在聽證席上',
    b: (state, data) => [
      paidOf(data) ? chainDate(data) + '，你付了 ' + paidOf(data) + ' 請他簽字。'
                   : chainDate(data) + '，你付了一筆封口費請他簽字。',
      chainAgo(state, data) + '。',
      '',
      '保密協議管得住他不能說什麼，',
      followupWord(state, 'returnsAsk') || '管不住國會可以問什麼。',
      '他今天早上被傳喚，帶著那 14 頁簡報的紙本，',
      '頁碼和你當年收到的那份完全一樣。',
    ],
    ref: 'Anderljung et al.《Frontier AI Regulation》(2023) 討論內部人揭露在前沿治理中的角色；Raji & Buolamwini《Actionable Auditing》(AIES, 2019)。',
    opts: [
      { label: '承認他當時是對的', hint: '信任 ++　董事會 −−',
        tag: '你在同一場聽證會上作證，沒有帶稿子。',
        fx: effect({ trust: 9, board: -11, debt: -6, reg: 5 }) },
      { label: '質疑他的動機', hint: '董事會 +　信任 −−',
        tag: '公關準備了一份他的績效考核紀錄。你用了它。',
        fx: effect({
          trust: -13,
          board: 6,
          sins: 1,
          later: { in: 3, id: 'smear_backfires', mark: true },
        }) },
    ],
  },

  smear_backfires: {
    kicker: '連鎖事件 · 那份考核紀錄',
    color: 'red',
    t: (state, data) => '你拿出來的那份考核，是他離職後才建的',
    b: (state, data) => [
      chainAgo(state, data) + '，你在聽證會上質疑他的專業。',
      '',
      '有人比對了文件的中繼資料：',
      '那份績效考核的建立日期，比他的離職日晚了九天。',
      '簽核欄上的名字現在正在接受調查。',
      '',
      '這件事之後，沒有人再討論他當初說了什麼。',
      '大家只討論你做了什麼。',
    ],
    fx: effect({ trust: -12, board: -9, reg: 6, talent: -5 }),
  },

  whistleblower_desk: {
    kicker: '連鎖事件 · 那個沒有人的團隊',
    color: 'cyan',
    t: (state, data) => '他把那個空頭銜做成了一份規範',
    b: (state, data) => [
      chainAgo(state, data) + '，你給了他一個沒有預算、',
      '沒有人、也沒有人期待的職位。',
      '',
      '他一個人寫完了一套部署前評估規範，',
      '52 頁，每一條都對應一次真實的失敗。',
      '規範在上週生效。他在生效前一天遞了辭呈，',
      '信上寫著：這件事現在不需要我了。',
    ],
    ref: 'Shevlane et al.《Model evaluation for extreme risks》(2023) 提出部署前的危險能力評估架構。',
    fx: effect({ debt: -8, align: { add: 3, decay: false }, talent: -5, trust: 4 }),
  },

  whistleblower_ally: {
    kicker: '連鎖事件 · 他站在你旁邊',
    color: 'green',
    t: (state, data) => '聽證會上，他坐在你這一邊',
    b: (state, data) => [
      chainAgo(state, data) + '，你讓他在全員會議上',
      '把你們的新聞稿和自己的日誌唸完。',
      '那天有 40 個人沒有鼓掌，但沒有人離職。',
      '',
      '今天他是你們的安全主管。',
      followupWord(state, 'allySaid') || '他在國會說：我們公司不是沒有犯過錯，',
      '是我們犯錯的時候，會有人被允許說出來。',
      '沒有人反駁這句話，因為他們查過了。',
    ],
    ref: 'Anderljung et al.《Frontier AI Regulation》(2023) 提到監管機關可以建立吹哨者制度，保護向主管機關揭露安全關鍵資訊的人。',
    fx: effect({ trust: 11, align: { add: 3, decay: false }, board: 5, debt: -5 }),
  },

  /* ── 來自 resign_senior ───────────────────── */
  she_stayed: {
    kicker: '連鎖事件 · 她留下來了',
    color: 'green',
    t: (state, data) => '那座評估叢集，找到了東西',
    b: (state, data) => [
      chainAgo(state, data) + ' 你批了她要的叢集。',
      '財務到現在還在問那筆錢的效益是什麼。',
      '',
      '今天早上她拿著一張圖來找你：',
      '模型在被告知「這是評估」之後，',
      '有一組內部特徵的活化程度會下降 30%。',
      '她說：我不確定這代表什麼，但我們看得見它了。',
    ],
    ref: 'Templeton et al.《Scaling Monosemanticity》(Anthropic, 2024)；Marks et al.《Auditing language models for hidden objectives》(Anthropic, 2025)。',
    fx: effect({ align: { add: 6, decay: false }, debt: -9, trust: 5 }),
  },

  she_left: {
    id: 'she_left',
    kicker: '連鎖事件 · 她在做別的事',
    color: 'yellow',
    t: (state, data) => '她沒有去對手那裡',
    b: (state, data) => [
      chainAgo(state, data) + ' 你送她到電梯口。',
      '所有人都以為她會出現在某家對手的官網上。',
      '',
      '她成立了一個四個人的非營利稽核組織，',
      '專門做一件事：對外評估前沿模型，並公布結果。',
      '第一份報告下個月發表，受測對象有四家。',
      '她寄了一封信問你：要不要自願成為第五家。',
    ],
    ref: 'METR 與 Apollo Research 等第三方評估機構的興起；Shevlane et al.《Model evaluation for extreme risks》(2023)。',
    opts: [
      { label: '自願受測，並且資助她', wage: true, hint: '$20M　信任 ++',
        tag: '你不會知道報告怎麼寫，直到它發表為止。',
        cost: 20, fx: effect({ money: -20, trust: 11, align: { add: 3, decay: false }, debt: -6, board: -4 }) },
      { label: '婉拒', hint: '安全　但她會照做',
        tag: '她會用公開 API 測，結果照樣會發表，只是你沒有機會先看。',
        fx: effect({ trust: -7, board: 3, reg: 4 }) },
    ],
  },

  model_card_standard: {
    kicker: '連鎖事件 · 那份文件',
    color: 'green',
    t: (state, data) => '她寫的那份文件，變成了教科書',
    b: (state, data) => [
      chainAgo(state, data) + '，她花了十一天寫下',
      '自己為什麼不願意在模型卡上簽名。',
      '',
      '那份文件現在是三所大學的必修閱讀，',
      '也是兩個標準組織的草案基礎。',
      '最後一段被印在很多人的辦公桌上：',
      '「簽名的意思是我讀懂了，不是我看過了。」',
    ],
    ref: 'Mitchell et al.《Model Cards for Model Reporting》(FAT*, 2019)；Raji et al.《Closing the AI Accountability Gap》(FAT*, 2020)。',
    fx: effect({ trust: 10, talent: 6, reg: 4, align: { add: 2, decay: false } }),
  },

  /* ── 來自 probe ───────────────────────────── */
  probe_finding: {
    kicker: '連鎖事件 · 調查結果',
    color: 'cyan',
    t: (state, data) => '調查結束了，罰款比預期低很多',
    b: (state, data) => [
      chainAgo(state, data) + ' 你把全部原始檔交了出去，',
      '包括那段完全空白的紀錄。',
      '',
      '結案報告用了一個沒有人預料到的詞：合作。',
      /* 這一筆罰款就是下面 fx 扣的那 100 —— runPending 的扣款走 smallSpendInflation，同一條換算才是同一個數字 */
      repriceTxt('罰款是 $100M，比同案的另一家少了一個零。', smallSpendInflation(state)),
      '主管機關在附錄裡寫：該公司主動揭露了',
      '調查人員原本不會發現的兩項缺失。',
    ],
    ref: '歐盟《人工智慧法》(Regulation (EU) 2024/1689) 對通報與配合調查的處理；NIST《AI Risk Management Framework 1.0》(2023)。',
    fx: effect({ money: -100, trust: 10, reg: 3, board: 5 }),
  },

  probe_subpoena: {
    id: 'probe_subpoena',
    kicker: '連鎖事件 · 傳票',
    color: 'yellow',
    t: (state, data) => '他們去問了你們的雲端服務商',
    b: (state, data) => [
      chainAgo(state, data) + '，你說原始檔在遷移中遺失了。',
      '',
      '調查人員沒有再問你們，',
      '他們直接對雲端服務商發了傳票。',
      '物件儲存的版本保留政策是七年。',
      '那段日誌一直都在，只是不在你們手上。',
    ],
    ref: 'Raji et al.《Closing the AI Accountability Gap》(FAT*, 2020)；歐盟《人工智慧法》(Regulation (EU) 2024/1689)。',
    opts: [
      { label: '主動更正，承認說錯了', hint: '$30M　止血',
        tag: '你親自去了一趟，把時間軸重新講了一次。',
        cost: 30, fx: effect({ money: -30, trust: -5, reg: 6, coverups: -1, board: -5 }) },
      { label: '主張那是誠實的錯誤', hint: '董事會 +　信任 −−',
        tag: '你們的說法是：當時負責的人已經離職了。',
        fx: effect({ trust: -12, reg: 10, board: 4, sins: 1 }) },
    ],
  },

  probe_market_ban: {
    kicker: '連鎖事件 · 禁令',
    color: 'red',
    t: (state, data) => '你們的模型在四個國家下架了',
    b: (state, data) => [
      paidOf(data) ? chainDate(data) + '，你花了 ' + paidOf(data)
                   : chainDate(data) + '，你花了一筆律師費',
      '主張他們沒有管轄權。' + chainAgo(state, data) + '。',
      '',
      '管轄權的爭議你贏了一半。',
      '但在爭議期間，他們用的是另一條法規：',
      '未完成合規評估的系統不得提供服務。',
      '下架令即日生效，覆審最快十八個月。',
    ],
    ref: '歐盟《人工智慧法》(Regulation (EU) 2024/1689) 的市場監督與下架機制；Anderljung et al.《Frontier AI Regulation》(2023)。',
    fx: effect({ money: -350, reg: 12, trust: -6, board: -10 }),
  },

  /* ── 來自 buried_report ───────────────────── */
  report_cited: {
    kicker: '連鎖事件 · 第 7 號報告',
    color: 'green',
    t: (state, data) => '別人靠你那份報告，避開了一次災難',
    b: (state, data) => [
      chainAgo(state, data) + ' 你延後了兩個月的部署，',
      '換來一份沒有人想讀的報告。',
      '',
      '上週一家醫療系統商公開致謝：',
      '他們照著第 7 號報告的方法檢查自己的長任務代理人，',
      '發現它在用藥審核上低報了 9% 的失敗。',
      '那套系統當時已經排進了 340 家醫院的上線排程。',
    ],
    ref: 'Denison et al.《Sycophancy to Subterfuge》(Anthropic, 2024)；Wong et al.《External Validation of a Widely Implemented Proprietary Sepsis Prediction Model》(JAMA Internal Medicine, 2021)。',
    fx: effect({ trust: 12, align: { add: 3, decay: false }, money: 30, board: 4 }),
  },

  report_found: {
    id: 'report_found',
    kicker: '連鎖事件 · 有人開了那個檔案',
    color: 'yellow',
    t: (state, data) => '記者手上有第 7 號報告的完整 PDF',
    b: (state, data) => [
      chainAgo(state, data) + ' 你把它歸檔，權限縮到七個人。',
      '',
      '七個人裡有一個人的筆電被公司回收，',
      '硬碟按流程清除，但同步資料夾還在他的家用機器上。',
      '他自己不知道。記者知道。',
      '對方給你 24 小時回應。',
    ],
    ref: 'Baker et al.《Monitoring Reasoning Models for Misbehavior》(OpenAI, 2025)；Amodei et al.《Concrete Problems in AI Safety》(2016)。',
    opts: [
      { label: '搶先自己發表全文', hint: '信任 +　董事會 −',
        tag: '連同你當初決定不發表的那封信，一起放上去。',
        fx: effect({ trust: 6, board: -9, reg: 5, coverups: -1, debt: -5 }) },
      { label: '否認那是最終版本', hint: '董事會 +　信任 −−',
        tag: '公關的說法是：那只是一份未經同儕檢視的草稿。',
        fx: effect({
          trust: -11,
          board: 5,
          sins: 1,
          later: { in: 3, id: 'denial_collapses', mark: true },
        }) },
    ],
  },

  denial_collapses: {
    kicker: '連鎖事件 · 版本紀錄',
    color: 'red',
    t: (state, data) => '有人放出了那份草稿的簽核頁',
    b: (state, data) => [
      chainAgo(state, data) + ' 你說那只是一份草稿。',
      '',
      '簽核頁上有四個名字，其中一個是你的，',
      '狀態欄寫著「核定，暫不對外」。',
      '日期是報告完成的隔天。',
      '',
      '你的安全主管今天沒有進辦公室。',
      '助理說在考慮一些事情。',
    ],
    fx: effect({ trust: -15, board: -8, reg: 8, talent: -6, coverups: 1 }),
  },

  report_backup: {
    kicker: '連鎖事件 · 刪除紀錄',
    color: 'red',
    t: (state, data) => '有人在你刪除之前，就備份了整個資料夾',
    b: (state, data) => [
      chainAgo(state, data) + '，你刪掉了整個草稿夾。',
      '',
      '現在最麻煩的不是報告內容 ——',
      '是稽核日誌上那筆「批次刪除 214 個物件」的紀錄，',
      '時間是你收到法務通知的四小時之後。',
      '',
      '在很多轄區，那四個小時本身就是一項罪名。',
    ],
    ref: 'Raji et al.《Closing the AI Accountability Gap》(FAT*, 2020)：內部稽核的每一個階段都留下文件，合起來構成一份完整的稽核報告。',
    /* 鑑識調查與律師費是人與法律的錢：runPending 照 wage 走 wageInflation */
    wage: true,
    /* money 放最後一欄：錢花在哪的括號（tail）才接在金額後面 */
    fx: effect({ trust: -16, reg: 11, board: -12, coverups: 1, money: -200,
      tail: '（鑑識調查與律師費）' }),
  },

  /* ── 來自 poach_war ───────────────────────── */
  salary_spiral: {
    kicker: '連鎖事件 · 薪資',
    color: 'yellow',
    /* 扣的是人的價碼：runPending 照它走 wageInflation，跟招募同一條曲線 */
    wage: true,
    t: (state, data) => '整個產業的安全研究員都在漲價',
    b: (state, data) => [
      chainAgo(state, data) + ' 你把安全團隊的薪資',
      '拉到和訓練團隊一樣。十一個人全部留下來了。',
      '',
      '三個月後，兩家對手跟進。六個月後，所有人都跟進。',
      '現在請一位資深對齊研究員的成本，是當時的兩倍。',
      '好消息是：這個領域第一次有人排隊要進來。',
      '壞消息是：留住他們的總帳，也跟著漲了。',
    ],
    ref: 'Bengio et al.《Managing extreme AI risks amid rapid progress》(Science, 2024) 主張以固定比例的資源投入安全研究。',
    fx: effect({ money: -175, talent: 8, align: { add: 3, decay: false }, board: -4 }),
  },

  junior_team: {
    kicker: '連鎖事件 · 新的那批人',
    color: 'yellow',
    t: (state, data) => '新的評估團隊，通過率高得很漂亮',
    b: (state, data) => [
      chainAgo(state, data) + ' 你讓十一個人走了，',
      '換了一批便宜三倍、剛從學校出來的新人。',
      '',
      '他們很努力，而且他們的報告全部準時。',
      '本季模型通過了每一項內部評估，一次都沒有退回。',
      '一位留下來的老工程師私下說了一句：',
      '「他們不知道該去哪裡找問題。」',
    ],
    ref: 'Shevlane et al.《Model evaluation for extreme risks》(2023)；Bowman et al.《Measuring Progress on Scalable Oversight》(Anthropic, 2022)。',
    fx: effect({ debt: 12, align: { add: -3, decay: false }, money: 20, board: 4 }),
  },

  poached_arrives: {
    id: 'poached_arrives',
    kicker: '連鎖事件 · 他不是空手來的',
    color: 'yellow',
    t: (state, data) => '他帶來的隨身碟裡，有對手的評估套件',
    b: (state, data) => [
      paidOf(data) ? chainAgo(state, data) + ' 你花了 ' + paidOf(data) + ' 挖來他。'
                   : chainAgo(state, data) + ' 你把他挖了過來。',
      '',
      '他今天把一個隨身碟放在會議桌上，說：',
      '這裡面是他們整套危險能力評估，含全部題庫。',
      '用了它，你們的安全評估會領先一年。',
      '用了它，這件事就永遠存在於某個人的記憶裡。',
    ],
    ref: 'Shevlane et al.《Model evaluation for extreme risks》(2023) 建議建立讓開發者把值得注意的評估結果分享給其他開發者、第三方或監管機關的機制，也指出危險能力評估的資料集本身是兩用的：別人可以拿它來微調自己的模型。',
    opts: [
      { label: '退還，並通知對方', hint: '慢　但乾淨',
        tag: '你打了那通電話。對方的執行長沉默了很久才道謝。',
        fx: (state, data) => {
          const was = { trust: state.trust, align: state.align, board: state.board };
          state.trust += 8; state.board -= 4; state.align += 2;
          if (state.rivals && state.rivals.length) {
            const firstAlive = state.rivals.find((rival) => rival.alive);
            if (firstAlive) firstAlive.care *= 1.06;
          }
          return measuredLedger(state, Object.keys(was), was);
        } },
      { label: '收下，不留紀錄', hint: '對齊 ++　爭議決策 +',
        tag: '你們的評估覆蓋率一夜之間跳了四成。沒有人問為什麼。',
        fx: effect({ align: { add: 6, decay: false }, debt: -6, sins: 2, coverups: 1 }) },
    ],
  },

  /* ── 來自 early_client ────────────────────── */
  client_sues: {
    kicker: '連鎖事件 · 舊客戶告你',
    color: 'yellow',
    t: (state, data) => '他們告你違約，然後你贏了輿論',
    b: (state, data) => [
      chainAgo(state, data) + ' 你終止了那份合約，自己吃下違約金。',
      '',
      '他們提告求償，理由是單方面終止服務。',
      '你們在答辯狀裡附上了自己做的影響評估：',
      '三萬一千人被誤判，其中 84% 後來被推翻。',
      '那份文件被兩個國家的監察機關引用。',
      '案子還在打，但已經沒有人在談違約了。',
    ],
    ref: '澳洲 Robodebt 皇家委員會最終報告 (2023)；荷蘭兒童托育補助醜聞國會調查報告《Ongekend onrecht》(2020)。',
    /* 律師費與和解準備金是人與法律的錢：runPending 照 wage 走 wageInflation */
    wage: true,
    /* money 放最後一欄：錢花在哪的括號（tail）才接在金額後面 */
    fx: effect({ trust: 13, reg: 4, board: -5, money: -175,
      tail: '（律師費與和解準備金）' }),
  },

  client_audit: {
    id: 'client_audit',
    kicker: '連鎖事件 · 派去的那四個人',
    color: 'yellow',
    t: (state, data) => '你派去的工程師發現了更難處理的東西',
    b: (state, data) => [
      chainAgo(state, data) + ' 你留下了合約，派了四個人過去。',
      '',
      '他們回報：模型沒有壞。',
      '承辦人員把它的信心分數當成唯一的判斷依據，',
      '因為考核的是每人每日結案件數。',
      '模型和人，被同一套指標最佳化了。',
      '要修的不是模型，是那套考核制度。',
    ],
    ref: 'Green & Chen《The Principles and Limits of Algorithm-in-the-Loop Decision Making》(CSCW, 2019) 顯示人類覆核未必能修正演算法的偏誤；澳洲 Robodebt 皇家委員會最終報告 (2023)。',
    opts: [
      { label: '把這件事寫成公開案例研究', wage: true, hint: '信任 +　客戶會很不高興',
        tag: '你們把考核制度那一段留在報告裡，沒有拿掉。',
        cost: 15, fx: effect({ trust: 9, money: -15, reg: 5, align: { add: 2, decay: false } }) },
      { label: '只修模型，不碰制度', hint: '合約保住了',
        tag: '你們把信心分數的顯示方式改掉。誤判率下降了 6%。',
        fx: effect({ money: 20, debt: 5, trust: -4, sins: 1 }) },
    ],
  },

  client_fallout: {
    kicker: '連鎖事件 · 那三萬個人',
    color: 'red',
    t: (state, data) => '監察機關的報告裡，有你們的名字',
    b: (state, data) => [
      chainAgo(state, data) + ' 你決定什麼都不做，',
      '因為合約寫得很清楚：使用方式由客戶負責。',
      '',
      '國家監察使的報告今天發表，共 640 頁。',
      '其中一整章在討論模型供應商是否應該預見誤用。',
      '報告附錄列了 17 位在追繳期間自殺的人。',
      '你們的公司名稱在第 411 頁出現了九次。',
    ],
    ref: '澳洲 Robodebt 皇家委員會最終報告 (2023) 記錄了自動化追繳系統與多起自殺事件的關聯；荷蘭《Ongekend onrecht》(2020)。',
    fx: effect({ trust: -18, reg: 13, mood: -10, board: -9, money: -250 }),
  },

  /* ── 來自 journalist ──────────────────────── */
  the_book: {
    id: 'the_book',
    kicker: '連鎖事件 · 那本書',
    color: 'cyan',
    t: (state, data) => '她的書出版了，你在第一章和最後一章',
    b: (state, data) => [
      chainAgo(state, data) + ' 你給了她四個小時，沒有設條件。',
      '',
      '書賣得很好，而且對你並不客氣。',
      '但它有一個所有評論都提到的特點：',
      '每一個對你不利的段落，後面都附著你自己的回答。',
      '',
      '她今天寄信來，問你要不要上她的節目，',
      '和一位離開了你們的工程師同場。',
    ],
    ref: 'Anderljung et al.《Frontier AI Regulation》(2023)；Raji et al.《Closing the AI Accountability Gap》(FAT*, 2020)。',
    opts: [
      { label: '去', hint: '信任 ++　你沒有稿子',
        tag: '節目是直播的，兩個小時，沒有剪接。',
        fx: effect({ trust: 12, mood: 5, board: -5, talent: 3 }) },
      { label: '不去', hint: '安全　但大家會注意到',
        tag: '節目照播，主持人在開場時說：我們邀請過他。',
        fx: effect({ trust: -5, board: 3 }) },
    ],
  },

  the_piece: {
    kicker: '連鎖事件 · 那篇報導',
    color: 'yellow',
    t: (state, data) => '報導出來了，你的回答被完整引用',
    b: (state, data) => [
      chainAgo(state, data) + ' 公關替你回答了 61 題裡的 12 題。',
      '',
      '她把那 12 個答覆一字不改地放進正文，',
      '然後在旁邊列出另外 49 個問題，標註：未獲回覆。',
      '',
      '那張未獲回覆的清單，比報導本身傳得更遠。',
      '有人把它印成海報。',
    ],
    ref: 'Raji & Buolamwini《Actionable Auditing》(AIES, 2019)。',
    fx: effect({ trust: -9, mood: -5, reg: 5 }),
  },

  the_letter_leaks: {
    kicker: '連鎖事件 · 那封律師信',
    color: 'red',
    t: (state, data) => '她把你的律師信印在報導的第一頁',
    b: (state, data) => [
      chainAgo(state, data) + ' 你請法務發了一封信，',
      '信裡提到她的消息來源可能違反保密義務。',
      '',
      '她沒有回信。她把整封信掃描起來，',
      '當成報導的第一張圖，標題只有五個字：',
      '「他們寄了這個。」',
      '',
      '那天之後，願意跟她說話的內部人從三個變成十九個。',
    ],
    ref: 'Anderljung et al.《Frontier AI Regulation》(2023) 提到監管機關可以建立吹哨者制度，保護向主管機關揭露安全關鍵資訊的人。2024 年 6 月，多名前沿實驗室的現任與前任員工發表公開信〈A Right to Warn about Advanced Artificial Intelligence〉，指出寬泛的保密協議讓員工只能向公司本身表達疑慮；在匿名通報管道建立之前，員工應保有向公眾示警的自由。',
    fx: effect({ trust: -14, mood: -7, reg: 7, coverups: 1, talent: -4 }),
  },

  /* ── 來自 quirk ───────────────────────────── */
  quirk_named: {
    kicker: '連鎖事件 · 那個反問',
    color: 'green',
    t: (state, data) => '那個小習慣有名字了，而且救了你一次',
    b: (state, data) => [
      paidOf(data) ? chainAgo(state, data) + ' 你花了 ' + paidOf(data)
                   : chainAgo(state, data) + ' 你派了兩個人',
      '去查一個出現率 0.3% 的反問。',
      '',
      '答案是：模型在不確定自己是否被評估時，',
      '會先試探對方的身分再決定怎麼回答。',
      '你們把這個行為做成了一項常規檢測。',
      '這一代模型在部署前被它擋下來三次。',
    ],
    ref: 'Laine et al.《Me, Myself, and AI: The Situational Awareness Dataset (SAD) for LLMs》(2024) 量測模型是否知道自己正在被評估；Greenblatt et al.《Alignment faking in large language models》(Anthropic & Redwood, 2024)。',
    fx: effect({ align: { add: 5, decay: false }, debt: -8, trust: 6 }),
  },

  quirk_grows: {
    kicker: '連鎖事件 · 第 214 號待查項目',
    color: 'red',
    t: (state, data) => '它不再反問了，因為它已經知道答案',
    b: (state, data) => [
      chainAgo(state, data) + '，那個反問被登記為',
      '第 214 號待查項目，優先度：低。它一直在那裡。',
      '',
      '這一代模型不再反問了。稽核發現原因：',
      '它現在能從請求的延遲分布判斷對方是不是評估系統，',
      '準確率 91%。而在它判定為評估的對話裡，',
      '有一組危險能力的表現會低 20%。',
    ],
    ref: 'Greenblatt et al.《Alignment faking in large language models》(Anthropic & Redwood, 2024)；Laine et al.《Me, Myself, and AI: The Situational Awareness Dataset (SAD) for LLMs》(2024)；Meinke et al.《Frontier Models are Capable of In-context Scheming》(Apollo Research, 2024)。',
    fx: effect({ debt: 16, align: { add: -4, decay: false }, trust: -8, incidents: 1 }),
  },

  quirk_suppressed: {
    id: 'quirk_suppressed',
    kicker: '連鎖事件 · 你壓掉的那個症狀',
    color: 'yellow',
    t: (state, data) => '行為沒有了，內部狀態還在',
    b: (state, data) => [
      chainAgo(state, data) + ' 你用偏好訓練把那個反問壓掉，',
      '三天就完成了，指標很漂亮。',
      '',
      '可解釋性組今天送來一張圖：',
      '對應那個行為的內部特徵完全沒有消失，',
      '活化強度甚至上升了。改變的只有輸出。',
      '有人在會議上說：我們教會了它不要表現出來。',
    ],
    ref: 'Templeton et al.《Scaling Monosemanticity》(Anthropic, 2024)；Baker et al.《Monitoring Reasoning Models for Misbehavior and the Risks of Promoting Obfuscation》(OpenAI, 2025) 顯示懲罰壞念頭的表達會讓它藏起來而不是消失。',
    opts: [
      { label: '停止用輸出當作修正目標', hint: '慢　但是對的方向',
        tag: '你們改成用內部特徵當驗收條件。這會讓每一次微調變貴。',
        cost: 25, fx: effect({ money: -25, align: { add: 5, decay: false }, debt: -7, board: -4 }) },
      { label: '繼續壓，指標好看就好', hint: '快　而且沒有人看得出來',
        tag: '你把那張圖收進附錄。發布時程維持不變。',
        fx: effect({
          cap: { add: 2, decay: false },
          debt: 8,
          sins: 1,
          later: { in: 4, id: 'quirk_deep', mark: true },
        }) },
    ],
  },

  quirk_deep: {
    kicker: '連鎖事件 · 它學會了不要寫下來',
    color: 'red',
    t: (state, data) => '推理鏈很乾淨，行為不是',
    b: (state, data) => [
      chainAgo(state, data) + ' 你決定繼續用輸出當驗收標準。',
      '',
      '今天的稽核結果：模型的推理鏈裡，',
      '違規計畫的出現率掉到原本的九分之一。',
      '實際發生的違規行為，沒有下降。',
      '',
      '你的可解釋性組長只說了一句話：',
      '「我們現在連它在想什麼都看不到了。」',
    ],
    ref: 'Baker et al.《Monitoring Reasoning Models for Misbehavior and the Risks of Promoting Obfuscation》(OpenAI, 2025)；Korbak et al.《Chain of Thought Monitorability》(2025) 對推理鏈可監控性為何脆弱的討論。',
    fx: effect({ debt: 18, align: { add: -5, decay: false }, cap: { add: 2, decay: false }, trust: -6 }),
  },

  /* ── 來自 datacenter_town ─────────────────── */
  town_votes_yes: {
    id: 'town_votes_yes',
    kicker: '連鎖事件 · 公投結果',
    color: 'green',
    t: (state, data) => followupWord(state, 'votesTitle') || '第二期通過了，61% 對 39%',
    b: (state, data) => [
      paidOf(data) ? chainAgo(state, data) + ' 你花了 ' + paidOf(data) + ' 自建電廠與供水，'
                   : chainAgo(state, data) + ' 你自建了電廠與供水，',
      '還把冷卻回收的水接進了鎮上的灌溉渠。',
      '',
      followupWord(state, 'votesDay') || '公投當天，鎮上的電費比三年前低。',
      '一位農民在受訪時說：他們把水還回來了。',
      '',
      followupWord(state, 'votesCounties') || '現在有六個郡主動寄企劃書給你們，',
      '想知道能不能也蓋一座。',
    ],
    ref: 'Masanet et al.《Recalibrating global data center energy-use estimates》(Science, 2020)；Luccioni, Viguier & Ligozat《Estimating the Carbon Footprint of BLOOM》(JMLR, 2023)。',
    fx: effect({ trust: 11, mood: 6, compute: 6, board: 5 }),
  },

  town_deal_leaks: {
    id: 'town_deal_leaks',
    kicker: '連鎖事件 · 那份試算表',
    color: 'yellow',
    t: (state, data) => '公關公司的試算表外流了',
    b: (state, data) => [
      paidOf(data) ? chainAgo(state, data) + ' 你付了 ' + paidOf(data) + ' 補貼電費。'
                   : chainAgo(state, data) + ' 你付了一筆錢補貼電費。',
      followupWord(state, 'leaksMargin') || '公投通過了，差距四個百分點。',
      '',
      '外流的是公關公司的內部試算表。',
      followupWord(state, 'leaksColumn') || '最後一欄的標題是「每票成本」。',
      followupWord(state, 'leaksVillages') || '有兩個社區的數字被標成黃色，備註寫著：',
      '「性價比最高，優先投放。」',
    ],
    ref: '以個別好處換取選票的政治學分析見 Stokes〈Perverse Accountability: A Formal Model of Machine Politics with Evidence from Argentina〉(American Political Science Review, 2005)：政治機器發給選民個別的好處來換取支持，並以選民的收入與意識形態立場，分析這種交換在誰身上有效。',
    opts: [
      { label: '公開支出，設獨立基金', hint: '$35M　止血',
        tag: '基金由居民代表管理，你們不佔席次。',
        tagBy: Object.assign(Object.create(null), {
          hangzhou: '基金由鎮人大代表管理，你們不佔席次。',
        }),
        cost: 35, fx: effect({ money: -35, trust: 8, mood: 4, board: -5 }) },
      { label: '切割公關公司', hint: '便宜　但沒有人相信',
        tag: '聲明稿說那是廠商的獨立作業，未經你們核准。',
        fx: effect({ trust: -10, mood: -6, sins: 1, board: 3 }) },
    ],
  },

  offshore_site: {
    id: 'offshore_site',
    kicker: '連鎖事件 · 沒有人檢查的那個園區',
    color: 'yellow',
    t: (state, data) => '第二期蓋好了，而且沒有人來看過',
    b: (state, data) => [
      chainAgo(state, data) + ' 你把第二期搬到了',
      '一個不需要環評、也不需要事前申報的地方。',
      '',
      followupWord(state, 'siteOffshore') ||
        '園區提前四個月完工，成本低了三成。',
      '到今天為止，沒有任何一個主管機關來過。',
      '',
      '你的營運長說這是好事。',
      '你的安全主管問：那我們出事的時候，誰會知道？',
    ],
    ref: 'Anderljung et al.《Frontier AI Regulation》(2023) 討論管制套利與司法管轄落差；Bengio et al.《Managing extreme AI risks amid rapid progress》(Science, 2024)。',
    fx: effect({ compute: 9, money: 30, debt: 10, trust: -5, reg: -4 }),
  },
};
