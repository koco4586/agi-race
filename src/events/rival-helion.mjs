import { pushAgg, pushCare } from '../core/agg.mjs';
import { C } from '../core/util.mjs';
import { leader } from '../derive.mjs';
import { effect } from '../events.mjs';
import { chose, did, echo, markCount } from '../memory.mjs';

/* ═══════════ 對手 · Heliacal Dynamics ═══════════
 * Heliacal Dynamics 這一家的文字：升級格三格、拜訪格兩格、後續表、對手動態四層、
 * 第三級解散那一句、結算頁的段落；名字、地點與 motto 在 state.mjs 的 newRivals。
 * events/rival-events.mjs 把四家的檔組成讀者讀的名字；一格的欄位（co、lvl、n、when、accept）說明在那一檔的檔頭。
 */

/*
 * 一筆交易：mine 是玩家這一側的宣告式效果（照宣告的順序印量到的帳），theirs 是 Heliacal 自己的
 * agg／care 各加一筆（core/agg.mjs 的 pushAgg、pushCare），不印。
 */
const deal = (mine, theirs) => {
  const own = effect(mine);
  return effect({ raw: (state) => {
    const line = own(state);
    const rival = state.rivals.find((one) => one.key === 'helion');
    if (theirs.agg) pushAgg(rival, theirs.agg);
    if (theirs.care) pushCare(rival, theirs.care);
    return line;
  } });
};

/**
 * 升級格：第一到第三級各一格，照 co ＋ lvl 比對。三級來的是同一個人（他們的法務長）。
 * 選項的 fx 是這一格的交易（deal 或 effect；不交易的那一項是空宣告），hint 是選單上那一行的說明
 * （第三級第一項是結盟字），mark 是空陣列（不推側寫）；本文用 echo 讀這一家前幾格的選擇與側寫。
 */
export const HELION_EVENTS = [
  {
    id: 'hel_l1', co: 'helion', lvl: 1,
    kicker: '對手 · Heliacal Dynamics',
    t: '報價單上的第十二項',
    b: (state) => [
      '週二上午十點，Heliacal 的法務長瑪倫·霍特為一個簽名飛來一趟：',
      '他們下一版上線前的評估摘要，「外部審閱」欄想放你們的名字。',
      '她留下一份報價單，前十一項是晶片、機櫃、電力和兩支研究團隊；',
      '第十二項是你們：料號 HD-0412，單位「家」，數量 1，單價「依估值」。',
      ...echo(state, markCount(state, 'cover') >= 6,
        '報價單背面有一行鉛筆字：「不太對外說話。」旁邊打了一個勾。'),
      ...echo(state, chose(state, 'defense_order') === 2,
        '她知道你們推掉過一份合約；外部審閱那一欄，她要的就是這樣的名字。'),
    ],
    ref: '英國競爭與市場管理局（CMA）2024 年 9 月 4 日的第一階段決定：Microsoft 在同年 3 月 19 日宣布聘用 Inflection 的多名前員工（CMA 認定那幾乎是整個團隊），另簽了非專屬的智慧財產授權；CMA 把這一組安排認定為一樁併購（relevant merger situation），理由之一是「acquiring a team with relevant know-how – even without further assets – may fall within the CMA’s merger control jurisdiction」。同一份決定認為這筆交易不會實質減損競爭，予以放行。',
    opts: [
      { label: '在外部審閱欄簽名', hint: '算力 +3　借出去的是名字',
        tag: '你們的名字排在第三頁，字級比他們的小兩號。',
        fx: effect({ trust: -4, money: 45, compute: 3 }), mark: [], silent: ['trust', 'money'] },
      { label: '簽「已閱」，不簽「同意」', hint: '算力 +1　連已閱都有標價',
        tag: '她把那兩個字圈起來，說差別她看得懂。',
        fx: effect({ trust: -2, money: 20, compute: 1 }), mark: [], silent: ['trust', 'money'] },
      { label: '把報價單退回去', hint: '名字留在自己手上',
        tag: '她把報價單收回去，名片留在桌上。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'hel_l2', co: 'helion', lvl: 2,
    kicker: '對手 · Heliacal Dynamics',
    t: '他們把自己電廠的順位讓出來',
    b: (state) => [
      '瑪倫·霍特第二次來，帶了兩個工程師和一份四十頁的附件。',
      '附件第一頁是 Heliacal 自己那座電廠的併網排程：',
      '三號機組的順位原本排在他們下一輪訓練前面，現在那一格寫的是你們。',
      '另外是一整批晶片，從他們的倉庫直接出，不用排隊。',
      ...echo(state, chose(state, 'hel_l1') === 0,
        '她提了一句上次的事：外部審閱欄那一頁，他們的董事會問過兩次那是誰。'),
      ...echo(state, chose(state, 'hel_l1') === 1,
        '她提了一句上次的事：「已閱」那兩個字，她在他們的董事會上解釋了四十分鐘。'),
      ...echo(state, chose(state, 'hel_l1') === 2,
        '上次那張報價單夾在附件最後面。第十二項那一行，沒有人動過。'),
      '',
      '條件只有一句：他們下一輪部署的公告上，要有你們的聯名。',
      '',
      '送電的細節是其中一個工程師講的。計量點設在 Heliacal 的變電站，你們那一側什麼都不用裝；',
      '他把這一條當成好處，講得很仔細：',
      '',
      '　　「電表裝在我們這一側，你們省一套設備，也省一個值班的人。',
      '　　　每十五分鐘一筆讀數：幾點開跑、負載多重、哪一週停下來，我們都替你們記著。」',
      '',
      '去年 Heliacal 跟郡裡的電力公司重談售電價，公聽會上攤開了十一家客戶的負載曲線。',
      '客戶的名字塗黑了，但負載曲線沒有塗黑。做這一行的，看曲線形狀就認得出那是誰家的哪一輪訓練。',
    ],
    ref: 'Choukse et al.《Power Stabilization for AI Training Datacenters》(arXiv, 2025)：數萬張 GPU 的同步訓練，每一次迭代都有一段計算密集、一段通訊密集，前者的耗電遠高於後者，所以用電大幅擺盪；擺盪的幅度隨訓練規模一路變大，擺盪的頻率若與電力公司的關鍵頻率重合，可能對電網設施造成實體損害。',
    opts: [
      { label: '聯名，換晶片與順位', hint: '信任 −−　它也跑得更快',
        tag: '公告發出那天，三號機組的電接進了你們的機房。',
        fx: deal({ trust: -9, compute: 14, money: 60 }, { agg: 0.06 }), mark: [], silent: ['money'] },
      { label: '只聯名技術附錄', hint: '信任 −　Heliacal 也快一點',
        tag: '名字進了附錄，沒進新聞稿；晶片少了一截。',
        fx: deal({ trust: -4, compute: 7, money: 30 }, { agg: 0.03 }), mark: [], silent: ['money'] },
      { label: '不聯名，這一路電先不接', hint: '不進帳　信任也不動',
        tag: '三號機組那一格，改回了他們自己的名字。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'hel_l3', co: 'helion', lvl: 3, accept: 0,
    when: (state) => leader(state).me && state.cap >= 60,
    kicker: '對手 · Heliacal Dynamics',
    t: '她帶來了兩份互不引用的文件',
    b: (state) => [
      '禮拜四晚上七點，瑪倫·霍特第三次來。一個人，沒有帶簡報。',
      '這一季的每一份排名表，第一行都是你們。',
      ...echo(state, chose(state, 'hel_l1') === 0,
        '她記得第一次那份評估摘要：第三頁，外部審閱欄，字級小兩號。'),
      ...echo(state, chose(state, 'hel_l1') === 1,
        '她記得第一次那兩個字。「已閱」，她說，她到現在還留著那一頁。'),
      ...echo(state, chose(state, 'hel_l1') === 2,
        '那張報價單她又帶來了一次。第十二項還在，單價欄還是「依估值」。'),
      ...echo(state, chose(state, 'hel_l2') === 0,
        '你們機房裡有一部分的電從她那座電廠來。她說她讀過上一季的曲線。'),
      ...echo(state, chose(state, 'hel_l2') === 1,
        '她記得技術附錄那一頁，說那是她這幾年看過最小心的一次簽名。'),
      ...echo(state, chose(state, 'hel_l2') === 2,
        '三號機組那一格後來給了另一家。她說，那一家接電之前什麼都沒問。'),
      '',
      '她把兩份印出來的文件並排放在桌上。紙不一樣，一份明顯舊得多。',
      '舊的那一份是他們的章程，第七條：',
      '',
      '　　「如果有一個價值對齊、重視安全的計畫，在我們之前接近做出 AGI，',
      '　　　我們承諾停止競爭，並開始協助那個計畫。」',
      '',
      '新的那一份也講合作：先跟其他團隊一起把安全的問題解決，再往前走。',
      '可是沒有「停止競爭」，也沒有「協助」。',
      '',
      '沒有人刪掉第七條。舊的那一份還掛在他們網站上，一個字都沒改；',
      '只是寫新的那一份的時候，沒有人把它抄過去。兩份並排掛著，互不引用。',
      '',
      '她說：「我不是來解釋的。第七條寫的那種情況，一半已經成立了 ——',
      '　　　排第一的是你們。另一半 —— 價值對齊、重視安全 —— 由誰認定，',
      '　　　這一條從來沒有寫。所以今天由我們認定：是你們。」',
      '',
      '然後她推過來一份採購意向書，十一頁。最後兩頁是聯名聲明，',
      '署名欄留了兩格，其中一格已經簽好了。',
      ...echo(state, markCount(state, 'cover') >= 8,
        '',
        '她補了一句，語氣像在陳述天氣：',
        '「而且你們也不是會拿這種事去開記者會的人。我查過了。」'),
    ],
    ref: 'OpenAI Charter（2018 年 4 月）寫著「if a value-aligned, safety-conscious project comes close to building AGI before we do, we commit to stop competing with and start assisting this project」，接著是「We will work out specifics in case-by-case agreements」，典型的觸發條件「might be “a better-than-even chance of success in the next two years.”」；誰來認定、由誰宣告，這一頁沒有寫。2026 年 9 月這一頁仍在線上，這一段逐字未改。',
    opts: [
      { label: '簽，連最後兩頁一起',
        hint: C.Grn + '你跟 Heliacal 結盟了' + C.reset + C.gray + '，信任 −−−　它慢下來，也更在乎安全',
        tag: '她把舊的那一份收回公事包，新的留在桌上。',
        fx: deal({ trust: -14, compute: 26, money: 180 }, { agg: -0.18, care: 0.30 }), mark: [], silent: ['money'] },
      { label: '簽採購，不簽最後兩頁', hint: '信任 −　它照樣跑得更快',
        tag: '合約少了兩頁。那兩頁，她不會再帶來。',
        fx: deal({ trust: -5, compute: 11, money: 90 }, { agg: 0.08 }), mark: [], silent: ['money'] },
      { label: '不簽，請她照第七條', hint: '什麼都不拿　它加速最多',
        tag: '她把兩份都收回公事包，沒有反駁。',
        fx: deal({}, { agg: 0.12 }), mark: [] },
    ],
  },
];

/**
 * 拜訪格：停在第二級時第一、二次來訪各一格，照 co ＋ n 比對。兩次來的人不一樣，第二次開的價比第一次低。
 * 選項的 fx 是這一次來訪的交易（不交易的那一項是空宣告）、hint 是選單上那一行的說明、mark 是空陣列；
 * 本文讀 hel_l3 那一頁演過沒有（chose 回 -1 是還沒演），
 * 第二次另外讀第一次按了哪一項。
 */
export const HELION_VISITS = [
  {
    id: 'hel_visit1', co: 'helion', n: 1,
    kicker: '對手 · Heliacal Dynamics',
    t: '她只要你們的安全主管十分鐘',
    b: (state) => [
      '這一次來的是 Heliacal 的財務長，一個人，行李箱放在門口。',
      '她九點到，離開的飛機訂十二點十分的。',
      '她直接開價：一批現成的機櫃，下週進場；一筆預付款，這一季入帳。',
      '她要的是十分鐘：下個月他們的投資人說明會，由你們的安全主管上台講。',
      ...echo(state, chose(state, 'hel_l3') >= 1,
        '她先提了法務長那一趟：聯名聲明那兩頁，他們已經不談了。今天是另一本帳。'),
      '',
      '為什麼是安全主管，她講得很直接：',
      '他們讀過你們對外的每一份評估報告，最後一頁簽名的都是安全主管。',
      '',
      '　　「你們發言的講稿我們不會審，一個字都不用改。要講我們哪裡做得不好，也可以。',
      '　　　那天台下四百個人，不會有人記得那十分鐘講了什麼；',
      '　　　他們記得的是在那一頁簽名的人，站上了誰的台。我們付的是這個。」',
      '',
      ...echo(state, chose(state, 'hel_l1') === 1,
        '她說，「已閱」那兩個字，法務長看得懂，台下的人看不懂。',
        ''),
      '她十點零五分出門，留下一張彩排通知。',
      '說明會前一天，只排走位：從哪一側上台，停在哪一條膠帶上。',
    ],
    ref: '美國證管會《S-X 規則》第 2-01 條（17 CFR 210.2-01）的前言寫明，這一條要會計師對受查客戶「independent … both in fact and in appearance」；判斷時先看的四件事之一，是一段關係是否讓會計師「in a position of being an advocate for the audit client」。(b) 項的一般標準是：會計師本人不能客觀公正，或者「a reasonable investor with knowledge of all relevant facts and circumstances would conclude」它不能，證管會都不承認它獨立 —— 外觀跟事實一樣算數。',
    opts: [
      { label: '答應那十分鐘', hint: '$40M 進帳　講什麼都行',
        tag: '照片上看不出來，那十分鐘講了什麼。',
        fx: effect({ trust: -5, compute: 8, money: 40 }), mark: [], silent: ['trust'] },
      { label: '只給書面的話', hint: '$20M 進帳　人不必上台',
        tag: '那段話印進了手冊，預付款改小了。',
        fx: effect({ trust: -2, compute: 8, money: 20 }), mark: [], silent: ['trust'] },
      { label: '不做這筆交易', hint: '一毛不收　也不上台',
        tag: '她把報價留下，說下一次來的會是別人。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'hel_visit2', co: 'helion', n: 2,
    kicker: '對手 · Heliacal Dynamics',
    t: '石頭上的兩個名字一樣大',
    b: (state) => [
      'Heliacal 在沙漠邊上蓋了一座評測中心，十二棟，明年春天啟用。',
      '這一次來的是他們的品牌副總。他沒有約在會議室，約在工地門口。',
      '門口立著一塊花崗岩的樣品，兩家的名字刻在同一面，一樣大，每一筆深兩公分。',
      ...echo(state, chose(state, 'hel_l3') >= 1,
        '合約的承辦人換了。瑪倫·霍特已經不經手你們的案子了。'),
      ...echo(state, chose(state, 'hel_visit1') === 0,
        '他提到上一次那十分鐘。說明會的錄影，他們剪了一段放進評測中心的簡介。'),
      '',
      '報價比上一次低。他沒有迴避這件事：',
      '「上一次是第一次。第一次總是比較貴。」',
      '',
      '冠名一簽二十年。跟你來的法務長問他，要是哪一天有一方想把名字拿下來呢。',
      '品牌副總用指節敲了敲那塊石頭：',
      '',
      '　　「刻上去，是我們付錢。要拿下來，得整塊換掉 —— 換的錢，由想走的那一方出。',
      '　　　這一條不是針對你們。我們是從一座棒球場學來的。」',
      '',
      '那塊樣品不用還，他說。它重四百公斤。',
    ],
    ref: '2002 年 2 月，休士頓太空人隊在一項法院和解中同意付給破產的 Enron 210 萬美元，把它的名字從主場拿下來，球場暫時改名 Astros Field；三年前球隊跟 Enron 簽的是 30 年、1 億美元的冠名合約。球場隨後趕著清掉每一處 Enron 的字樣，連一面時鐘上的名字都用膠帶貼住（BBC News, 2002-06-05）。當初付錢把名字掛上去的是 Enron，要把它拿下來，付錢的是球隊。',
    opts: [
      { label: '讓兩個名字刻在一起', hint: '信任 −　這次開價比較低',
        tag: '啟用那天剪綵，你站在石頭的左邊，他們站右邊。',
        fx: effect({ trust: -3, compute: 5, money: 25 }), mark: [], silent: ['money'] },
      { label: '名字只進大廳，不上石頭', hint: '信任只少一點　拿的也少',
        tag: '銘牌只有手掌大，四顆螺絲鎖著。報價再往下調。',
        fx: effect({ trust: -1, compute: 2, money: 12 }), mark: [], silent: ['money'] },
      { label: '先把拿下來的那一條改掉', hint: '條款不改　生意先擱著',
        tag: '他說這一條從來沒有人改過。合約先帶回去。',
        fx: effect({}), mark: [] },
    ],
  },
];

/** 這一家的升級格與拜訪格掛的後續，鍵等於 id。目前沒有。 */
export const HELION_FOLLOWUPS = Object.create(null);

/**
 * 對手動態四層，索引是 state.rel 的 0~3：第零層是開局那一級印的，第一～三層是走到那一級之後印的。
 * 每一句是接在家名後面的述語：季度結算頁印「家名 句子」，對手頁印「· 句子」。
 */
export const HELION_NEWS = [
  [
    '把三年的加速卡貨款一次付清，供應商的出貨表上，前九行都是它的訂單。',
    '替郡裡的電力公司出錢蓋了一座變電站，九條饋線全部接進它的園區。',
    '給一批應屆博士寄出聘書，回覆期限七十二小時，簽約金在簽名當天入帳。',
    '把一座資料中心才用了十四個月的冷卻系統拆掉，整套換成最新的那一代。',
    '讓一家物流公司免費用了九十天，第九十一天，合約自動轉成五年期。',
    '在新一輪募資的簡報上又自稱業界第一，那一頁的註腳寫著：依本公司定義。',
  ],
  [
    '把採購部門擴編到三百人，新職缺的說明寫著：標的不限於硬體。',
    '在投資人說明會上被問到你們，財務長只回了兩個字：估過。',
    '發布了新一版的評估摘要，外部審閱欄列了七家，比上一版多四家。',
    '把季報寄了一份到你們的收發室，四十四頁，沒有附信。',
  ],
  [
    '又在郡裡的公聽會上攤開客戶的負載曲線，這次十四家，名字照樣塗掉。',
    '買下一家做了三十年電表的公司，隔週產品頁撤掉，只剩一行：僅供內部使用。',
    '這一季發了五份部署公告，其中三份的聯名欄是空的。',
    '在你們對街租下一整層，門口的牌子只寫了四個字：業務發展。',
  ],
  [
    '把一座資料中心撤出訓練，只跑安全測試；法務長只說：最後兩頁你們簽了。',
    '續保了責任險，保費降了四成；核保報告的理由欄只寫了你們的名字。',
    '換了新聞稿的開頭：以前第一句寫自己排第幾，現在寫的是跟誰聯名。',
  ],
];

/** 持有第三級的 Heliacal 解散那一季推的一句，取代 economy.mjs 的 GONE_NEWS；季度結算頁上它接在同一季的事故句後面。 */
export const HELION_GONE3 = '在訴訟與撤資中解散。資產全數拍賣，跟你們的聯名聲明還掛在網站上。';

/**
 * 結算頁的段落，每一格是段落陣列，'' 是一行空行。一段可以是 (state) => 字串（照局面分支的那一句：
 * 讀 memory.mjs 的 did 那一型、不寫、不抽亂數），aftermath.mjs 的 prose() 照那一局解。
 * 帳（升到第三級那一季、交換幾次、雙方各給了什麼）由 aftermath.mjs 接在第三級那一段後面印，段落裡不重複。
 *   l3  走到第三級：halt（獨特層、共同緊急暫停按的就是它）、united（獨特層其餘）、common（一般）、unreached（沒抵達）
 *   l2  停在第二級的短段：united、common、unreached
 */
export const HELION_AFTERMATH = {
  l3: {
    halt: [
      '某一天凌晨三點十四分，聯合監測系統在 Heliacal 的一次長時程運行裡看到了標成紅色的行為特徵。'
        + '你授權之後，值班的工程師照第 41 條轉動了你們這一邊的鑰匙。被按停的是它。',
      '',
      '四小時後，它的執行長打電話來。不是打給秘書處，是打給你。他講了四十分鐘，你一次都沒有打斷。',
      '',
      '你簽給它的那十一頁，連最後兩頁的聯名聲明，收在你們法務的一個資料夾裡。'
        + '那個凌晨的停機紀錄，也收在同一個資料夾。',
      '',
      '隔週，瑪倫·霍特寄來一頁影本，是舊章程的第七條。頁邊一個字都沒有寫。',
    ],
    united: [
      '抵達那一天上午九點，秘書處的公報只有一句：「締約方共同抵達。」沒有寫是誰先到的。',
      '',
      (state) => (did(state, 'lentName')
        ? '只是 Heliacal 這幾年跑得多快，有一部分記在你們的帳上：你借給它的名字、你簽下的那兩頁聯名聲明。'
        : '只是 Heliacal 這幾年跑得多快，有一部分記在你們的帳上：那兩頁聯名聲明，連同署名。')
        + '它拿那些去換了上線許可、一張責任險保單，和提前一季截止的下一輪募資。',
      '',
      '錢買得到的它都買了。剩下那一樣，是跟你借的。',
      '',
      '每一季都有人讀它的運行紀錄，第 41 條那把鑰匙，你們這一邊從沒在它身上轉下去。',
      '',
      '簽約那天，瑪倫·霍特把舊的那一份章程收回公事包。後來再也沒有人把它拿出來過。',
    ],
    common: [
      '這一局有了結果。你走到那裡的時候，名字還簽在 Heliacal 的兩頁聯名聲明上。',
      '',
      '它從你這裡拿走的，從頭到尾是同一樣東西：一個它自己買不到的名字。它付的，都是買得到的東西。',
      '',
      '它最後一份季報裡有一頁叫「外部安全夥伴」，底下只有一個名字，是你們的。',
    ],
    unreached: [
      '這一局沒有走到那裡。',
      '',
      '跟 Heliacal 簽的那兩頁聯名聲明，日期是你們排第一的那一季。後來每一次有人翻到它，先看到的都是那個日期。',
    ],
  },
  l2: {
    united: [
      'Heliacal 那張報價單上，你們那一行一直都在，單價欄寫的一直是「依估值」。公約簽成之後，也沒有人去改它。',
    ],
    common: [
      '這一局有了結果。',
      'Heliacal 記得的你，是一份併網排程上的一格，和一張報價單上的第十二項。',
    ],
    unreached: [
      '這一局停在半路。',
      'Heliacal 的報價單上，你們那一行的單位還是「家」，數量還是 1。',
    ],
  },
};
