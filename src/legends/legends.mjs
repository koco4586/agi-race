import { aff, C, chance, clamp, ramp, rand, randFloat, randInt, usd } from '../core/util.mjs';
import { accordPart, clampAll, credibility, debtShown, repriceRun, staffIncome } from '../derive.mjs';
import { measuredLedger } from '../events.mjs';
import { askPage, eventScreen } from '../screens.mjs';
import { nudgeAccord } from '../storylines/accord.mjs';
import { tl } from '../timeline.mjs';

/* ═══════════ 其他傳奇：不同的打法，會召來不同的人 ═══════════
 * LEGENDS 是這些研究員的資料表。每一位用兩個東西決定會不會來：
 *   needs(state)  硬門檻，不成立就完全不在池子裡；某個開局走不到那個前提，就在 alt（以 state.origin 為鍵）
 *                 給那個開局一份 { needs, title, body, miss }：原本的不成立時讀它的 needs，那一頁用它的標題與內文，
 *                 錯過的理由（missed.mjs 的 missOf）有寫 miss 就用它的、沒寫照原本那一句
 *   want(state)   親和度權重，用 aff() / ramp() 把「你做過什麼」換成 0 ~ 1.6
 * 不要再寫 cond —— 理由與寫法見 ADDING-CONTENT 的『傳奇：needs + want』。
 * checkOtherLegends 每季先把條件成立的記進 state.legendReady（legendReady，結局頁讀），再抽一次；
 * legendCount 是結局與地位會讀的人數（只數收下的）。
 *
 * 到來是一個抉擇（grantLegend → personAsk）：抉擇頁的內文是 body，選了收之後那一頁的內文是 after；
 * take／pass 是兩個選項的 label 與 tag，declined 是不收那一頁的內文，choiceTitle（只有 bengio 寫）是抉擇頁與
 * 婉拒頁的標題。alt 那一版另帶自己的 body 與 after，take／pass／declined 沒帶就讀原本的；也可以帶自己的
 * ref（三頁的考據行）與 fx（收下跑的效果：施加照抄原本那一份、只換回傳的字），沒帶就讀原本的。
 * 那一位也可以帶 swap（{ when, from, to }）：when(state) 成立的局，抉擇頁內文裡等於 from 的那一句換成 to（swapPage）。
 * 來過的（state.legendMet 記過，收或不收）這一局不再來，也不佔名額。
 */
/**
 * 傳奇研究員，一位一個物件：m 是進名冊的那一筆；needs、want、p 決定他會不會來（帶 always 的讀 cond）；
 * body 與 after 是到來那兩頁的內文；fx 是收下之後的效果。LEGENDS_EXTRA 與 REAL_LEGENDS 由 registry.mjs 接在後面。
 */
export const LEGENDS = [
  {
    id: 'voloshin',
    m: { id: 'voloshin', name: '德米特里·沃洛申', honor: '曙光計畫前首席科學家', tier: 5, ethic: 3,
         cap: 0.075, align: 0.20, voice: 0.30, debtCut: 4, talent: 13,
         line: '「我在那邊做了九年。我知道他們走到哪裡了，也知道他們沒有煞車。」' },
    /* 前提：曙光計畫得先被揭露 —— 沒有那件事，他這個人不存在於你的世界 */
    needs: (state) => state.dawn.revealed,
    /* 他要找的是一個已經坐上談判桌、而且手是乾淨的人 */
    want: (state) => aff(ramp(state.accord, 25, 90, 0.50),
                         state.exportUsed ? 0.20 : 0,
                         ramp(credibility(state), 40, 80, 0.30),
                         ramp(state.turn, 16, 28, 0.20),
                         -ramp(state.sins, 0.4, 2.0, 0.60)),
    p: 0.30,
    fx: (state) => {
      const was = { accord: state.accord, trust: state.trust, reg: state.reg };
      state.dawn.base *= 0.68;
      state.cap += randFloat(0.9, 1.5); state.align += randFloat(10, 15);
      nudgeAccord(state, 12);
      state.trust += 8; state.reg += 4;
      return ['曙光計畫的推進速度下降約 32%、' + measuredLedger(state, Object.keys(was), was),
              '能力與對齊同步提升；你第一次知道對面真正的數字'];
    },
    kicker: '？？？',
    title: '第三國的那個下午',
    miss: '他只會去找一個已經坐上談判桌、而且手是乾淨的人。這一局你沒有坐上去。',
    body: [
      '會面安排在一個沒有人會去的城市，一間開了四十年的咖啡館。',
      '他把一個沒有標籤的硬碟推過桌面，然後說：我不是為了錢。',
      '',
      '德米特里·沃洛申在曙光計畫做了九年，其中四年是首席科學家。',
      '',
      '前五年他做的是別的東西。',
      '曙光那套分散式訓練排程是他寫的 —— 用比別人少三成的卡，跑出同一個規模的模型。',
      '那套東西從來沒有變成論文，因為在那邊它不是研究成果，是一份內部規範。',
      '',
      '他也是那份「能力等級對照表」的第一作者：七個等級，',
      '每一級用三項可以被別人重跑一次的測驗界定，不用形容詞。',
      '那張表現在被三個國家抄進了自己的管制清單。抄的人不知道作者是誰。',
      '',
      '他最後一份署名的文件，是第九年那份風險附錄。',
      '十一頁，結論只有一句：現行的停止程序假設了一件事 ——',
      '有一個人願意承擔停下來的責任，而我們從來沒有指定過那個人是誰。',
      '',
      '上級要求刪掉那一句。他刪了，然後把整份附錄印了一份帶回家。',
      '那份印本現在在這張桌子上，跟那個沒有標籤的硬碟放在一起。',
      '',
      '「我們比你們想的快，」他說，「而且我們沒有你們那個可以說不的委員會。」',
    ],
    after: [
      '他要求的條件只有一個：他的名字要出現在你們每一篇對齊論文的作者欄裡。',
      '不是為了榮譽。他說，是為了讓那邊的人知道，離開之後還是可以做研究的。',
    ],
    take: { label: '答應他的條件', tag: '他要求的條件只有一個：他的名字要出現在你們每一篇對齊論文的作者欄裡。' },
    pass: { label: '把硬碟推回去', tag: '他把硬碟收回外套的內袋。' },
    declined: ['印本他也帶走了。', '那天的咖啡是他付的。'],
    ref: '核武競賽一開始，情報的外流就改變過時程：美國能源部的曼哈頓計畫史指出，蘇聯對曼哈頓計畫的諜報（Klaus Fuchs 是其中之一）可能讓蘇聯取得原子彈的時間提早了至少 12 到 18 個月；相關的國際管制討論可參考 Acheson-Lilienthal 報告 (1946) 與其後的不擴散機制。',
  },
  {
    id: 'asante',
    m: { id: 'asante', name: 'Kwame Asante', honor: '傳奇基礎建設工程師', tier: 5, ethic: 2,
         cap: 0.18, money: 12, debtCut: 2, talent: 12,
         line: '「我蓋過三座這種東西。我回來，是因為你是第一個問我「如果出事怎麼辦」的人。」' },
    /* 前提：你得真的蓋了那座園區 —— 他來的第一週就在重排它 */
    needs: (state) => !!state.stargate,
    /* 他只看真正被蓋起來、而且蓋得起來的東西 */
    want: (state) => aff(ramp(state.compute, 40, 90, 0.45),
                         ramp(state.trust, 40, 70, 0.35),
                         ramp(state.turn, 14, 24, 0.20)),
    p: 0.32,
    fx: (state) => {
      state.compute += randInt(12, 18);
      const was = { money: state.money, debt: state.debt, talent: state.talent };
      state.money += 60;
      state.debt = Math.max(0, state.debt - 8);
      state.talent += 4;
      return ['算力 +（大幅提升有效利用率）、' + measuredLedger(state, Object.keys(was), was),
              state.stargate ? '園區的每一個環節都被重新設計過一次' : '從配電到冷卻，每個環節都重新設計過一次'];
    },
    kicker: '？？？',
    title: '他從奈洛比寄來一張手繪的配電圖',
    miss: '他只看真正被蓋起來的東西。這一局你沒有蓋到那個規模。',
    /* 開源那一家沒有園區：前提換成自己的算力叢集蓋到 40，那一頁是這一格自己的標題、內文與考據行；錯過的理由照原本那一句 */
    alt: Object.assign(Object.create(null), {
      hangzhou: {
        needs: (state) => state.compute >= 40,
        title: '他圈出來的，都是省下來的地方',
        body: [
          'Kwame Asante 蓋的三座資料中心，都是這個星球上最大的。',
          '',
          '第一座在冰島，整年不用機械製冷。',
          '他把它蓋在冰河下游，用河水直接把熱帶走，出水只比進水高一點八度。',
          '那個數字後來成了整個行業的標竿。',
          '',
          '第二座在俄勒岡，沒有水，改用大氣直冷。',
          '他逼供應商把機櫃的風道整個重做，因為原本那個設計「在紙上很漂亮」。',
          '',
          '第三座在赤道附近。所有人都說不可能。它現在還在跑。',
          '',
          '這三座他一共提過十七份施工變更單，十四份是在「已經照圖蓋好了」之後提的。',
          '十四次他都親自去跟財務吵，也都吵贏了。',
          '',
          '第三座完工那年，他辭職回奈洛比教高中物理，八年沒有回過任何一封獵頭的信。',
          '那八年的信都在問能不能再蓋一座更大的。',
          '',
          '寄到奈洛比的那一封，附的是你們叢集的配電圖，正文只有三行：',
          '　　「這座叢集是一塊一塊加上去的。',
          '　　　沒有一張卡閒著。',
          '　　　只想問一件事：如果出事怎麼辦。」',
          '',
          '三週後，配電圖寄了回來。他用鉛筆從頭重畫了一次，紅筆圈了四個地方：',
          '一條沒拉的備援線、一組兩排共用的冷卻迴路、兩個照最低規格買的配電盤。',
          '四個都是當初為了省錢。圖的右下角寫著：「省在這裡的，會在這裡還。」',
        ],
        after: [
          '他到的那一週，一台機器都沒有加。電重新走過一次，冷卻拆成四路，',
          '同樣的電費，跑得滿的卡多了一成八。',
          '每一排機櫃旁邊，他各釘了一把閘刀，一個人伸手就拉得到。',
          '有人算過，那幾把閘刀的錢夠再買兩張卡。他說：「整座叢集，只有這個不准省。」',
          '',
          '那張手繪的圖，後來跟下一份技術報告一起放了出去。四個紅圈都還在上面。',
        ],
        take: { label: '請他過來', tag: '他到的那一週，一台機器都沒有加。' },
        ref: '整年不用機械製冷的資料中心在冰島有實例（冷源是外氣），用峽灣冷水直接帶走熱的實例在挪威；IMDA《SS 697:2023》(新加坡資訊通信媒體發展局, 2023) 替熱帶的資料中心訂了把運轉溫度逐步調到 26°C 以上的路線；Uptime Institute《Annual Outage Analysis 2025》(2025) 統計電力是重大停機的第一大原因，佔 54%；NFPA《National Electrical Code》(NFPA 70, 2011) 第 645.10 條要求資訊設備機房設一處能切斷設備與專用空調電源的開關，遠端控制放在經核可、火災時授權人員與救災人員隨手可及的位置，更早的版本規定放在主要出口門邊。',
      },
      /* 台北那一格沒有園區：前提換成接受了台北的第一期、還沒接第二期（state.taipeiPhase === 1）——
         那一頁寫的是第一批機櫃，接了第二期之後就不來。錯過的理由照原本那一句 */
      taipei: {
        needs: (state) => state.taipeiPhase === 1,
        title: '最好的晶片，放在最舊的樓上',
        body: [
          'Kwame Asante 蓋過三座資料中心：一座在冰島，一座在俄勒岡，一座在赤道附近。',
          '冷的、乾的、熱的。三座都是這個星球上最大的，三座現在都還在跑。',
          '',
          '他在那三座裡提過十七份施工變更單，十四份是在「已經照圖蓋好了」之後提的。',
          '第三座完工那年，他回奈洛比教高中物理，八年沒有回過任何一封獵頭的信。',
          '',
          '三座都是從一片空地蓋起來的。他沒有在別人的樓裡放過一台機器。',
          '',
          '你們那一批沒有標籤的機櫃，放在內湖一棟二十二年的辦公大樓裡，十一樓。',
          '那一層原本是一家旅行社。地毯拆掉的第二天，第一批機櫃就上樓了。',
          '一個機櫃一噸多。那層樓當初是照著辦公桌和人設計的。',
          '',
          '送貨的物流公司有一位調度員，十五年前在俄勒岡那座工地搬過機櫃。',
          '他說這一層撐不撐得住，他不知道，但他給了你們一個奈洛比的地址。',
          '',
          '你們拍了四張照片寄過去，背面只寫了一個問題：如果出事，怎麼辦。',
          '三週後回信來了，附的是一張手繪的圖：那一層樓的平面圖，他用鉛筆從頭重畫了一次，',
          '圈了電梯旁邊的那一根柱子。圖的右下角寫著：',
          '',
          '　　「晶片是全世界最好的。',
          '　　　樓是你們自己的。」',
        ],
        after: [
          '他到的第一天，先請兩位結構技師在十一樓的樓板上打了四個孔。',
          '結果出來的那個下午，機櫃全部搬到了一樓。那一層的地板直接打在地基上。',
          '每一排機櫃底下，他加了一組隔震的底座；門口加了一道擋水的閘門。',
          '擋水閘門旁邊還有一把閘刀：閘門擋的是外面的水，閘刀管的是裡面的機器。',
          '採購算過，那些底座加起來是一櫃機器的錢。他說：',
          '「這座島會晃，也會淹水。卡不怕晃，怕的是跟著樓一起倒。」',
          '',
          '那根被圈起來的柱子，後來沒有人在旁邊放過東西。',
        ],
        take: { label: '請他過來', tag: '他到的第一天，先在樓板上打了四個孔。' },
        /* 台北版自己的考據（抉擇頁、婉拒頁、結果頁）：這一版的故事是舊樓的樓板、隔震與擋水，不是園區的配電 */
        ref: 'TIA-942 資料中心標準建議機房樓板承載 12 kPa（約每平方公尺一千二百公斤）；地震帶的資料中心有做整棟建築隔震的，也有在機櫃底下放隔震底座的，見 Data Center Knowledge《How Japan’s Data Centers Manage Earthquakes》(2011)；2001 年納莉颱風淹進台北，中華電信因設備泡水，41.2 萬個市話與 56 萬個行動用戶斷線，見 Taipei Times《Attacks’ effects worse than Nari’s》(2001)；會學習的代理人可能學會避開人類的中斷，例如讓紅色停止鈕失效 —— 這個問題的正式定義，以及在演算法層面讓代理人不去阻止中斷的做法，見 Orseau & Armstrong《Safely Interruptible Agents》(UAI, 2016)。',
        /* 收下跑的效果：施加照抄原本那一份（同樣的欄位、數與亂數順序），只換回傳的字（legend-alt.test.mjs 檢查） */
        fx: (state) => {
          state.compute += randInt(12, 18);
          const was = { money: state.money, debt: state.debt, talent: state.talent };
          state.money += 60;
          state.debt = Math.max(0, state.debt - 8);
          state.talent += 4;
          return ['算力 +（搬到一樓之後，機器跑得滿了）、' + measuredLedger(state, Object.keys(was), was),
                  '樓板、隔震、擋水，每一處都照出事的那一天重新算過'];
        },
      },
    }),
    body: [
      'Kwame Asante 蓋過這個星球上最大的三座資料中心。',
      '',
      '第一座在冰島，是全世界第一個整年不用機械製冷的大型園區。',
      '他把它蓋在一條冰河的下游，用河水直接把熱帶走，出水只比進水高一點八度 ——',
      '那個數字後來變成整個行業拿來比較的標竿。',
      '',
      '第二座在俄勒岡，那裡沒有水。他改用大氣直冷，',
      '而且逼供應商把機櫃的風道整個重做了一次，因為原本那個設計「在紙上很漂亮」。',
      '',
      '第三座在赤道附近。所有人都說不可能。它現在還在跑。',
      '',
      '這三座園區裡他一共提過十七份施工變更單，',
      '其中十四份是在「已經照圖蓋好了」之後提的。十四次他都親自去跟財務吵，十四次都吵贏了。',
      '',
      '第三座完工那年，他辭職了，回到奈洛比教高中物理，八年沒有回過任何一封獵頭的信。',
      '交接那天他把鑰匙給了接手的人，只交代一句：',
      '「你會想把那個總開關換個位置。不要。」',
      '',
      '他寄來的信裡沒有履歷，只有一張手繪的配電圖，',
      '上面用紅筆圈出了你們園區的四個地方，旁邊寫著：「這裡會在第三年燒掉。」',
      '',
      '他說對了其中三個。',
    ],
    after: [
      '他來的第一週就把整座園區的冷卻與配電重新排了一次，',
      '有效算力上升了兩成，而且他堅持在每一個機房都留了一個人類可以物理切斷的總開關。',
      '',
      '「軟體的開關可以被說服，」他說，「銅排不行。」',
    ],
    take: { label: '請他過來', tag: '「軟體的開關可以被說服，」他說，「銅排不行。」' },
    pass: { label: '謝謝他的圖', tag: '回信寄到奈洛比，寫得很短。' },
    declined: ['信寄到的那一週，他的物理課剛講到熱傳導。'],
    ref: '資料中心的電力與散熱限制是前沿訓練的真實瓶頸，可參考 IEA《Energy and AI》(2025) 對資料中心電力需求的推估；會學習的代理人可能學會避開人類的中斷，例如讓紅色停止鈕失效 —— 這個問題的正式定義，以及在演算法層面讓代理人不去阻止中斷的做法，見 Orseau & Armstrong《Safely Interruptible Agents》(UAI, 2016)。',
  },
  {
    id: 'yoon',
    m: { id: 'yoon', name: 'Margaret Yoon', honor: '前國際原子能總署副總幹事', tier: 5, ethic: 3,
         align: 0.10, voice: 0.55, debtCut: 2, talent: 10,
         line: '「我談了二十年的核子查核。我可以告訴你，協議不是靠信任簽成的，是靠雙方都怕。」' },
    /* 前提：你至少得公開站出來要求別人管你一次 —— 那是她讀的東西 */
    needs: (state) => (state.hardAppeals || 0) >= 1,
    /* 越多次、越站得住腳，她越可能來 */
    want: (state) => aff(ramp(state.hardAppeals || 0, 0, 4, 0.55),
                         ramp(credibility(state), 40, 80, 0.30),
                         ramp(state.stage, 1, 4, 0.20),
                         ramp(state.accord, 20, 90, 0.15)),
    p: 0.34,
    fx: (state) => {
      nudgeAccord(state, 10);
      const was = { trust: state.trust, reg: state.reg, mood: state.mood };
      state.reg += 6; state.trust += 10; state.mood += 5;
      return [accordPart(state, 10) + measuredLedger(state, Object.keys(was), was),
              '公開呼籲的效果 +55%　—— 她知道那些房間裡該說什麼話'];
    },
    kicker: '？？？',
    title: '她讀過你要求別人來管你的那一段',
    miss: (state) => '她要看到你一再站出來，親口要求別人來管你。這一局你做過 ' + (state.hardAppeals || 0) + ' 次。',
    body: [
      'Margaret Yoon 在國際原子能總署待了二十二年，談過四份查核協議，',
      '其中兩份現在還在運作。',
      '',
      '那四份裡有一份，是在兩邊代表團拒絕同席的情況下談成的。',
      '她的辦法是把他們分別關在同一棟樓的兩個房間，自己來回走了十九天。',
      '簽字那天兩邊的首席代表還是沒有見到面，而文本一個字都不用改。',
      '',
      '另外一份談的是別人沒有寫過的東西：拒絕檢查要付什麼代價。',
      '在那之前所有協議寫的都是檢查怎麼進行。她是第一個把拒絕也寫進去的人 ——',
      '不是罰則，是一條自動生效的揭露義務。從那之後，拒絕本身變成了一種訊息。',
      '',
      '她退休前的最後一份備忘錄只有三行，現在還貼在維也納那棟樓的走廊上：',
      '',
      '　　「查核不是為了抓到說謊的人。',
      '　　　查核是為了讓說實話的那一方，有辦法證明自己說的是實話。」',
      '',
      '她退休後拒絕了所有智庫與董事會的邀請。',
      '',
      '她來找你的理由很簡單：她把你每一次公開發言的逐字稿都讀過了。',
      '',
      '「你在某一次之後學會了一件事，」她說，「你不再試圖說服他們你是對的，',
      '　你開始告訴他們，如果什麼都不做，他們自己會失去什麼。那才是談判。」',
    ],
    after: [
      '她帶來的不是技術。她帶來的是一整套查核設計的方法論 ——',
      '如何在雙方都不信任對方的前提下，設計一個雙方都願意接受的驗證機制。',
      '',
      '「核子時代我們差一點就失敗了，」她說。「而你們的東西，還會自己學習。」',
    ],
    take: { label: '請她留下來', tag: '她帶來的不是技術。' },
    pass: { label: '謝謝她來', tag: '你送她到電梯口。' },
    declined: ['她走之前，把那幾份逐字稿的影本留在桌上。', '每一頁的頁邊，都有她用鉛筆寫的日期。'],
    ref: 'IAEA 的保障監督 (safeguards) 制度、《不擴散核武器條約》的查核設計，以及 Acheson-Lilienthal 報告 (1946)；AI 領域的對應討論見 Ho et al.《International Institutions for Advanced AI》(2023) 與 Sastry et al.《Computing Power and the Governance of AI》(2024)。',
  },
];

/** always 級（彩虹）不計入上限 */
export const legendCount = (state) =>
  Object.keys(state.legends).filter((k) => k !== 'jdean').length + (state.reid ? 1 : 0);

/**
 * 從 member 現算出來的常駐效果 —— 目前只有每季津貼一項，因為只有它是金額。
 *
 * 它不能寫在 fx 的字串裡：fx 的回傳值會被 repriceRun 用 giftInflation 再乘一次，
 * 而這筆津貼入帳走的是 revenueInflation。寫死在字串裡的話，cap 62 那一頁印
 * $4.7B，名冊頁與帳上是 $10B —— 同一筆錢，兩個數字，而且都不會變紅。
 */
export const legendPerkLines = (state, member) => (member.money
  ? [C.gold + '每季 +' + usd(staffIncome(state, member.money)) + '：這一位帶進來的營收，跟著紀元一起長大。' + C.reset]
  : []);

/* 這一位在這個開局的另一版（alt 以 state.origin 為鍵）；沒有就是 undefined */
const altOf = (state, legend) => legend.alt && legend.alt[state.origin];

/* 進不進池子的敘事前提：原本的 needs，或這個開局那一版的 needs；兩個都沒有寫就是沒有前提 */
const legendNeeds = (state, legend) => {
  const alt = altOf(state, legend);
  return !legend.needs || legend.needs(state) || !!(alt && alt.needs(state));
};

/* 池子的門檻：權重要大過它才進池子。結局頁判條件讀同一個數 */
const POOL_MIN = 0.002;

/* 這一位對你的興趣，還沒乘名額與早期阻尼：p × want */
const appeal = (state, legend) => legend.p * (legend.want ? legend.want(state) : 1);

/** 傳奇的名額：一局最多兩位；Jeff Dean 在的話三位。彩虹級不佔名額（legendCount 不算他）。 */
export const legendCap = (state) => (state.legends.jdean ? 3 : 2);

/**
 * 這一位的條件在這一刻成立：needs（或這個開局那一版的）成立，而且 p × want 過池子的門檻。
 * 不乘名額與早期阻尼 —— 名額滿、局先結束、機率沒抽到都算成立。結局頁用它挑要念的錯過句。
 */
export const legendReady = (state, legend) => legendNeeds(state, legend) && appeal(state, legend) > POOL_MIN;

/** 記下這一位的條件在這一局成立過（state.legendReady，結局頁讀）。鍵是傳奇的 id 或 'reid'。 */
export function markReady(state, id) {
  state.legendReady[id] = true;
}

/* 每季一開頭把條件成立的那幾位記下來，在名額與早期阻尼的閘之前 */
function noteReady(state) {
  for (const legend of LEGENDS) {
    if (!state.legendReady[legend.id] && legendReady(state, legend)) markReady(state, legend.id);
  }
}

/** 人物抉擇頁的兩個選項：第一項收／合作、第二項不收／婉拒，各帶 label 與 tag。只讀；personAsk 與 --audit 都走它。 */
export const personItems = (who) => [{ label: who.take.label, tag: who.take.tag },
  { label: who.pass.label, tag: who.pass.tag }];

/**
 * 一位人物到來的那一刻：先記 state.legendMet[id] 是這一季（收或不收都記），再演抉擇頁（screens.mjs 的 askPage，
 * e 是那一頁的 eventLines 物件）。回 true 是第一項。排在這一位任何 state 改動與 fx 之前：
 * 無人值守的選單那一兩次亂數，是這一刻唯一的亂數。
 */
export async function personAsk(state, id, e, who) {
  state.legendMet[id] = state.turn;
  return (await askPage(state, e, personItems(who))) === 0;
}

/** 婉拒頁（傳給 eventScreen 的物件）：kicker、框、標題、color、real、ref 照抉擇頁的 e，內文是 declined，沒有效果行。只讀；personPass 與 --audit 都走它。 */
export const passPage = (e, who) => ({ kicker: e.kicker, gold: e.gold, rainbow: e.rainbow, title: e.title,
  body: who.declined, real: e.real, ref: e.ref, color: e.color });

/**
 * 選了第二項：時間線記一筆（kind 跟收下那一筆同一個，字是「名字：第二項的 label」，第二欄空字串，真人帶 real），
 * 再演婉拒頁。不進名冊、不跑 fx、一個數字都不動，不抽亂數。
 */
export async function personPass(state, kind, name, e, who) {
  tl(state, kind, name + '：' + who.pass.label, '', !!e.real);
  await eventScreen(state, passPage(e, who));
}

/**
 * 那一版帶 ahead（Halvorsen 台北版）、證明那一季領先一截的局（state.taipeiAhead）：內文與收下之後的第一句、
 * 收下那一項的說明換成 ahead 那三句，其餘照那一版。沒帶 ahead 或沒有領先一截回原本那一版。只讀 state
 */
export const aheadPage = (state, page) => (page.ahead && state.taipeiAhead
  ? { ...page, body: [page.ahead.first, ...page.body.slice(1)], after: [page.ahead.after, ...page.after.slice(1)],
    take: { ...page.take, tag: page.ahead.tag } }
  : page);

/**
 * 那一版帶 swap、而且 swap.when(state) 成立的局（Dean：Halvorsen 還在名冊上的局）：內文裡等於 swap.from
 * 的那一句換成 swap.to，其餘照那一版。沒帶 swap 或不成立回原本那一版。只讀 state；grantLegend 與 --audit 走它
 */
export const swapPage = (state, page) => (page.swap && page.swap.when(state)
  ? { ...page, body: page.body.map((line) => (line === page.swap.from ? page.swap.to : line)) }
  : page);

/*
 * 傳奇收下那一頁最後一行「{他}之所以會來」的代名詞，鍵是傳奇的 id（沒有原型）：照每一位自己那幾頁用的代名詞。
 * 走 grantLegend 的十二位；彩虹級的 jdean 印另一句、不在表裡。名冊沒有性別欄，這一張只給那一行讀。
 */
const LEGEND_PRONOUN = Object.assign(Object.create(null), {
  voloshin: '他', asante: '他', yoon: '她', halvorsen: '她', boateng: '她', ismail: '她',
  kerr: '他', sokolov: '他', marchetti: '她', hinton: '他', bengio: '他', hassabis: '他',
});

/**
 * 一位傳奇到來：先演抉擇頁（personAsk；這個開局有 alt 就用那一版的內文與四個字的欄位，沒帶的讀原本的；aheadPage 換過），
 * 抉擇頁與婉拒頁的標題是 choiceTitle（有寫的那一位），沒寫就是那一版的 title。婉拒走 personPass。
 * 抉擇頁的內文再過 swapPage（帶 swap 的那一位，這一局換一句）。三頁的考據行是那一版的 ref，沒帶讀原本的。
 * 收下才入隊、加人才、跑 fx（那一版帶 fx 跑它的，沒帶跑原本的）、記時間線，結果頁的內文是那一版的 after、
 * 標題是那一版的 title。
 */
export async function grantLegend(state, legend) {
  const alt = altOf(state, legend);
  const page = swapPage(state, aheadPage(state, alt || legend));
  const kind = legend.always ? 'rainbow' : 'legend';
  const who = { take: page.take || legend.take, pass: page.pass || legend.pass,
    declined: page.declined || legend.declined };
  const ask = { kicker: legend.kicker, gold: !legend.always, rainbow: !!legend.always,
    title: legend.choiceTitle || page.title,
    body: page.body, real: !!legend.real, ref: (alt && alt.ref) || legend.ref, color: legend.always ? C.Mag : C.Grn };
  if (!(await personAsk(state, legend.id, ask, who))) {
    await personPass(state, kind, legend.m.name, ask, who);
    return;
  }
  state.legends[legend.id] = true;
  state.staff.push({ ...legend.m });
  state.talent += legend.m.talent || 0;
  const priced = repriceRun(state, () => ((alt && alt.fx) || legend.fx)(state), '傳奇');
  /* 風險揭露頁演過之前，效果行只拿掉「　每季安全債 −N」那一段、其餘照印（那一頁寫明之前先印它的數，玩家不知道它是什麼）；每季的效果照算 */
  const fx = debtShown(state) ? priced : priced.map((line) => line.replace(/　每季安全債 [-−][0-9]+/g, ''));
  clampAll(state);
  /* 真實人物是顧問：時間線那一筆寫他自己那一句（advisorTl）、帶 real；虛構的傳奇照舊寫加入 */
  if (legend.m.advisor) tl(state, kind, legend.advisorTl, legend.m.honor, true);
  else tl(state, kind, legend.m.name + ' 加入了 Prophecy', legend.m.honor);
  const why = C.gray + (legend.always
    ? '這不是機率。這是你自己選來的。'
    : (LEGEND_PRONOUN[legend.id] || '他') + '之所以會來，是因為你走的是這條路。') + C.reset;
  await eventScreen(state, {
    ...ask,
    title: page.title,
    body: page.after,
    fx: [...fx, ...legendPerkLines(state, legend.m), why],
  });
}

/**
 * 每季呼叫一次，最多來一位這一局還沒來過的傳奇。帶 always 的，條件成立就一定來；
 * 其餘的要 state.turn 超過 8、收下的人數（legendCount）還不到 legendCap，再照 p 與 want 抽。
 * Reid 不在 LEGENDS 裡，由 reid.mjs 的 checkLegend 處理。
 */
export async function checkOtherLegends(state) {
  noteReady(state);
  // 彩虹級：條件一成立就必定觸發，不受上限與機率影響；婉拒過（legendMet 記過）的這一局不再來
  for (const legend of LEGENDS) {
    if (!legend.always || state.legends[legend.id] || state.legendMet[legend.id] !== undefined) continue;
    if (state.staff.some((member) => member.id === legend.id)) continue;
    if (!legend.cond(state)) continue;
    await grantLegend(state, legend);
    return;
  }
  const got = legendCount(state);
  if (got >= legendCap(state)) return;

  /*
   * 進池子分兩層，而硬門檻只給敘事前提。
   *
   *   needs(state)   不成立的話那一頁根本講不通。marchetti 那一頁寫的是第一輪自我改進
   *              之後那三天，沒有起飛就沒有那一頁；halvorsen 的第一行是
   *              「你拒絕星際之門的第九天」。只有這種才留成硬門檻。
   *              某個開局走不到那個前提的話，那一位帶一份 alt（鍵是 state.origin）：
   *              原本的 needs 不成立時讀 alt 的 needs，那一頁也換成 alt 的標題與內文（legendNeeds、grantLegend）。
   *   want(state)    親和度 0~1.6 —— 你做的事有多像他要找的人。
   *              權重 = p × want × 0.45^已有的傳奇數 × 早期阻尼。
   *
   * 敘事前提寫進 needs，「他要找什麼樣的人」寫成 want：做了一次只是比做了三次
   * 弱一點，不會把那一頁鎖死（tools/check-legends.mjs 量每一位在三種玩法裡出不出現得了）。
   */
  const early = clamp((state.turn - 8) / 8, 0, 1);    // 第 8 季之前誰都不會來
  if (early <= 0) return;
  const scale = Math.pow(0.45, got) * early;

  const pool = [];
  for (const legend of LEGENDS) {
    if (legend.always || state.legends[legend.id]
      || state.legendMet[legend.id] !== undefined) continue;   // 來過的不再進池子
    if (state.staff.some((member) => member.id === legend.id)) continue;
    if (!legendNeeds(state, legend)) continue;
    if (legend.cond && !legend.want
      && !legend.cond(state)) continue;   // 只寫 cond 沒寫 want 的保險絲；LEGENDS 裡目前一個都沒有
    const weight = Math.min(1, appeal(state, legend) * scale);
    if (weight > POOL_MIN) pool.push({ L: legend, w: weight });
  }
  if (!pool.length) return;
  if (!chance(1 - pool.reduce((product, entry) => product * (1 - entry.w), 1))) return;
  let remaining = rand() * pool.reduce((total, entry) => total + entry.w, 0);
  for (const entry of pool) { remaining -= entry.w; if (remaining <= 0) { await grantLegend(state, entry.L); return; } }
  await grantLegend(state, pool[pool.length - 1].L);
}
