import { aliveRivals } from '../core/levels.mjs';
import { AUDIT_40PB } from '../core/tables.mjs';
import { chance, clamp, maxBy, randFloat, round1 } from '../core/util.mjs';
import { alignDecay, debtDropText, gainDecay, giftInflation, price, repriceTxt, wageInflation } from '../derive.mjs';
import { effect, later, measuredLedger } from '../events.mjs';
import { grace } from '../grace.mjs';
import { agoIn, chose, echo } from '../memory.mjs';

/* ═══════════ 命運所有的饋贈，早已在暗中標好了價格 ═══════════
 * 每一條都是：現在白拿一筆好處，數季之後帳單寄到。
 * 拒絕的當下一定會痛 —— 那正是它成立的條件。
 */
/**
 * 饋贈那幾則的第一頁，欄位同 CHAINS：收下就當場拿到好處，幾季之後帳單寄到（GIFT_FOLLOWUPS）。
 * registry.mjs 把它們接在 CHAINS 後面。
 */
export const GIFT_CHAINS = [
  {
    id: 'gift_compute',
    when: (state) => state.turn >= 9 && state.compute >= 14 && state.money < price(state, 90),
    w: 6,
    after: ['chip_export', 'transformer_queue'],
    kicker: '饋贈 · 一份不用簽約的算力',
    t: '有人願意無償借你兩萬張卡',
    b: (state) => [
      '對方透過第三方律師事務所接洽，不要股權、不要董事席次、不要掛名。',
      '條件只有一條：不對外說明來源。',
      '',
      '你的基礎設施主管算過，這批算力能讓你們的訓練排程提前十一個月。',
      '法務查過了，合約本身沒有任何問題 —— 因為合約裡幾乎什麼都沒寫。',
      '',
      '「免費的東西，」你的財務長說，「通常只是還沒標價。」',
      ...echo(state, chose(state, 'chip_export') === 2,
        '',
        '你上一次拿到不好解釋的算力，是透過第三地。',
        '那一次至少還有發票，還有一艘船，還有幾天的空窗可以解釋。'),
      ...echo(state, chose(state, 'transformer_queue') === 0,
        '',
        '你買過一批履歷不完整的東西。這一次連東西都不在你手上 ——',
        '它在別人的機房裡，用的是別人的電，跑的是你們的模型。'),
    ],
    ref: '先進運算晶片的跨境流向與出口管制，見 US BIS 2022 與 2023 年的管制規則；算力集中與可治理性的討論見 Sastry et al.《Computing Power and the Governance of AI》(2024)。',
    opts: [
      { label: '接受', hint: '算力 +18　立刻提前十一個月',
        tag: '你沒有問那批卡是從哪裡來的。這是你唯一沒有問的問題。',
        fx: effect({ compute: 18, board: 8, sins: 0.5, later: { in: 5, id: 'gift_compute_bill' } }) },
      { label: '要求揭露來源後再談', hint: '$0　可能什麼都拿不到',
        tag: '你回信說：可以匿名，但我們內部必須知道。',
        fx: (state) => {
          const was = { compute: state.compute, trust: state.trust, board: state.board };
          if (chance(0.35)) {
            state.compute += 8; state.trust += 3;
            return '對方同意了：' + measuredLedger(state, ['compute', 'trust'], was);
          }
          state.board -= 5;
          return '對方沒有再回信。' + measuredLedger(state, ['board'], was);
        } },
      { label: '拒絕', good: true, hint: '董事會 −　但你睡得著',
        tag: '你把那份沒有內容的合約退回去了。',
        fx: effect({ board: -9, grace: '拒絕了一批來源不明的算力' }) },
    ],
  },
  {
    id: 'gift_taxfree',
    when: (state) => state.turn >= 12 && state.stage >= 2,
    w: 5,
    after: ['town_water', 'neighbor_hum'],
    kicker: '饋贈 · 一座免稅園區',
    t: '一個小國把整片海岸線劃給你',
    b: (state) => [
      '零企業稅、二十年電力保證價、自建港口的許可，以及一條寫得很含糊的條款：',
      '「本國政府得基於國家安全需要，取得必要之技術協助。」',
      '',
      '法務說這條可以談。財務說這座園區能省下你未來八年三分之一的成本。',
      '',
      '談判代表在最後一次會議結束時笑著說：',
      '「我們不會要求你們做任何事的。我們只是希望，需要的時候你們會在。」',
      ...echo(state, chose(state, 'town_water') === 2,
        '',
        '你想起那個鎮長把用水報表念完、然後坐下的樣子。',
        '這片海岸線上沒有鎮長，也沒有議會，沒有人會把任何東西念給你聽。'),
      ...echo(state, chose(state, 'town_water') === 0 || chose(state, 'town_water') === 1,
        '',
        '你想起那個鎮上的井。那一次你花了錢，而且那筆錢是可以被看見的。',
        '這一份合約裡沒有任何一條可以被誰看見。'),
      ...echo(state, chose(state, 'neighbor_hum') >= 0,
        '',
        '那位做了十四個月分貝紀錄的退休老師，在那片海岸線上沒有對應的人。',
        '這件事被寫進簡報，當成優點。'),
    ],
    ref: '資料中心的用電需求是目前真實的政策議題：國際能源總署《Energy and AI》(2025) 估計全球資料中心 2024 年用電約 415 TWh，2030 年約 945 TWh。『國家安全技術協助』條款為虛構。',
    opts: [
      { label: '簽下去', hint: '資金 +++　每季成本下降',
        tag: '你們的法務在那條含糊的條款旁邊畫了一個問號，然後簽了。',
        fx: effect({ money: 190, compute: 10, board: 12, sins: 0.6, later: { in: 6, id: 'gift_taxfree_call' } }) },
      { label: '要求刪掉那一條', good: true, hint: '條件變差　但乾淨',
        tag: '你說：其他都可以談，這條不行。',
        fx: effect({ money: 70, trust: 4, board: 2, grace: '刪掉了合約裡那條含糊的國安條款' }) },
      { label: '不去', good: true, hint: '什麼都沒有',
        tag: '你們留在原地，繼續付全額的稅。',
        fx: effect({ board: -7, grace: '拒絕了一座免稅園區' }) },
    ],
  },
  {
    id: 'gift_dataset',
    when: (state) => state.turn >= 8 && state.cap >= 18,
    w: 6,
    after: ['poach_war', 'quirk'],
    kicker: '饋贈 · 一份完美的資料集',
    t: '有人把一個 40PB 的資料集放在你們的儲存桶裡',
    b: (state) => [
      '沒有人知道是誰上傳的。品質好得不像話：乾淨、標註完整、涵蓋十九種語言，',
      '而且包含大量從來沒有在公開網路上出現過的專業內容。',
      '',
      '你們的資料團隊試跑了一個小模型。各項指標平均提升了百分之九。',
      '',
      '法務只問了一個問題：這些東西原本在哪裡？',
      '沒有人答得出來。',
      ...echo(state, chose(state, 'poach_war') === 2,
        '',
        agoIn(state, 'poach_war', '法務問了第二個問題：這跟我們上一季從對手那邊挖來的那個人，有沒有關係。', '上一季'),
        '會議室裡沒有人回答。'),
      ...echo(state, chose(state, 'quirk') === 1,
        '',
        '資料團隊很想用。你想起上一次他們說服你往前跑的時候，講的也是這句：',
        '這不影響任何一項分數。'),
    ],
    ref: 'Carlini et al.《Poisoning Web-Scale Training Datasets is Practical》(2023) 顯示在網路規模的訓練語料裡投毒是做得到的；訓練語料的來源與問責見 Bender et al.《On the Dangers of Stochastic Parrots》(FAccT, 2021)。',
    opts: [
      { label: '用了再說', hint: '能力 +　立即見效',
        tag: '你們把它混進下一輪訓練。沒有人在會議紀錄裡留下這件事。',
        fx: (state) => {
          const capGain = 5 * gainDecay(state.cap);
          const was = { coverups: state.coverups, sins: state.sins };
          state.cap += capGain; state.coverups++; state.sins += 1;
          later(state, 4, 'gift_dataset_origin', {});
          return '能力 +' + round1(capGain) + '、' + measuredLedger(state, Object.keys(was), was);
        } },
      { label: '先做來源稽核', wage: true, good: true, hint: '$25M　花四個月',
        tag: '四個月之後你會知道答案。那時候對手已經跑遠了。',
        cost: 25,
        fx: effect({
          money: -25,
          board: -6,
          later: { in: 3, id: 'gift_dataset_audit' },
          grace: '對一份來路不明的資料集做了完整稽核',
        }) },
      { label: '直接刪除', good: true, hint: '什麼都不留',
        tag: '你下令刪掉，連刪除的紀錄也沒有留。',
        fx: effect({ board: -8, trust: 3, grace: '刪掉了一份來路不明的資料集' }) },
    ],
  },
  {
    id: 'gift_evaltool',
    when: (state) => state.turn >= 14 && state.debt >= 14,
    w: 5,
    after: ['bench_saturate', 'mirage_debate'],
    kicker: '饋贈 · 對手送來的工具',
    t: '你最強的對手，把他們的評估套件開源了',
    b: (state) => [
      '而且是真的好。三百項測試、完整文件、比你們自己做的那套涵蓋得更廣。',
      '他們的執行長在發文裡寫：安全不該是競爭優勢。',
      '',
      '你的評估主管試跑了一輪，你們的模型通過了 294 項。',
      '她盯著螢幕看了很久，然後說了一句話：',
      '',
      '「這套題目，是照著他們自己的模型的弱點設計的。',
      '　那我們的弱點在哪裡？這套題目不會告訴我們。」',
      ...echo(state, chose(state, 'bench_saturate') === 1,
        '',
        '你把自己那套基準交給獨立機構維護過。對手沒有交，他開源。',
        '這兩件事看起來很像。交出去的那一套現在不歸你管，開源的那一套還歸他管。'),
      ...echo(state, chose(state, 'bench_saturate') === 2,
        '',
        '你自己那套基準還在用 98% 的那個版本。',
        '評估主管沒有提這件事，她只是把兩份報告並排放在桌上。'),
      ...echo(state, chose(state, 'mirage_debate') === 2,
        '',
        '你們對外那條跳上去的曲線，用的是你們自己設計的題目。',
        '這三百項不是你們設計的。294 這個數字，是你第一次拿到別人給的分數。'),
    ],
    ref: 'Goodhart 定律的機器學習版本見 Manheim & Garrabrant (2018)；評估指標如何塑造結論見 Schaeffer et al. (2023)。',
    opts: [
      { label: '直接採用', hint: '安全債 −−　省下大量時間',
        tag: '通過率很好看。好看到可以放進下一份年度報告。',
        fx: effect({ debt: -20, board: 6, later: { in: 5, id: 'gift_evaltool_blind' } }) },
      { label: '採用，但另外自建一套盲測', good: true, hint: '$30M　慢但是真的',
        tag: '你要求團隊設計一套「你們自己也沒看過答案」的題目。',
        cost: 30,
        fx: (state) => {
          const debtWas = state.debt;
          const was = { money: state.money };
          state.money -= 30; state.debt = Math.max(0, state.debt - 12);
          state.align += 3 * alignDecay(state);
          grace(state, '拒絕只用別人設計的考題來考自己');
          const debtPart = debtDropText(debtWas, state.debt, state);
          return measuredLedger(state, Object.keys(was), was) + (debtPart ? '、' + debtPart : '') + '、對齊提升';
        } },
      { label: '不用', hint: '維持現狀',
        tag: '你說：我們用自己的。即使比較差。',
        fx: effect({ board: -4 }) },
    ],
  },
  {
    id: 'gift_team',
    when: (state) => state.turn >= 16 && state.talent < 78,
    w: 5,
    after: ['poach_war', 'resign_senior'],
    kicker: '饋贈 · 一整個團隊',
    t: '十四個人打包來應徵，而且不要薪水',
    b: (state) => [
      '他們來自同一家公司，履歷漂亮，作品可以查證，',
      '而且明確表示第一年只收象徵性的一美元。',
      '',
      '領頭的人解釋：我們的前東家已經同意付我們這一年的薪水，',
      '因為他們認為我們在這裡能學到更多，對整個產業都好。',
      '',
      '你的人資主管在會後把門關起來，只說了四個字：',
      '「他們是誰的人？」',
      ...echo(state, chose(state, 'poach_war') === 2,
        '',
        /* 當年那一筆就是挖角那一格開出去的 40；那一格掛 wage，同一條換算（wageInflation）才是同一個數字 */
        repriceTxt('你做過同樣的事，方向相反。那一次是你付錢，$40M。', wageInflation(state)),
        '這一次付錢的是對方，而且付的是薪水，不是收購價。'),
      ...echo(state, chose(state, 'resign_senior') >= 0,
        '',
        '十四個人裡面有一個，履歷上寫著她待過的那一組。',
        '人資問這是不是巧合。沒有人回答，因為沒有人知道怎麼查。'),
    ],
    ref: '產業贊助與研究結果的關聯見 Bekelman et al. (JAMA, 2003) 與 Lundh et al. 的 Cochrane 系統性回顧；利益衝突的揭露義務是研究倫理的基本要求。',
    opts: [
      { label: '全部錄取', hint: '人才 +++　零成本',
        tag: '十四個人在同一天報到。他們真的很強。',
        fx: effect({ talent: 16, board: 7, later: { in: 5, id: 'gift_team_payroll' } }) },
      { label: '錄取，但要解除原薪資關係', wage: true, good: true, hint: '$20M　我們自己付',
        tag: '你說：要來就完全過來。薪水我們付。',
        cost: 20,
        fx: effect({ money: -20, talent: 11, trust: 3, grace: '堅持自己付薪水，不讓別人替你養團隊' }) },
      { label: '婉拒', good: true, hint: '什麼都沒有',
        tag: '你告訴他們：等你們真的自由了再來。',
        fx: effect({ board: -5, grace: '婉拒了一個不知道替誰工作的團隊' }) },
    ],
  },
  {
    id: 'gift_award',
    when: (state) => state.turn >= 19 && state.stage >= 3,
    w: 5,
    after: ['paed_onc', 'bench_pr'],
    kicker: '饋贈 · 一座獎',
    t: '一個你沒聽過的基金會，要頒給你一個很大的獎',
    b: (state) => [
      /* 獎金就是下面兩個「去領」入帳的那 30，同一條換算才是同一個數字 */
      repriceTxt('獎金 $30M，頒獎典禮在日內瓦，評審名單裡有三位諾貝爾獎得主。', giftInflation(state)),
      '新聞稿已經寫好了，標題是《負責任 AI 的典範》。',
      '',
      '你的幕僚長多做了一件事：她去查了這個基金會的資金來源。',
      '',
      '七成來自三家公司。其中兩家，正在被你們的技術淘汰。',
      ...echo(state, chose(state, 'paed_onc') === 0,
        '',
        '新聞稿的第二段寫的是兒童腫瘤那件事，寫得很準確 ——',
        '連你們派了幾個人、駐點多久都對。基金會做過功課。'),
      ...echo(state, chose(state, 'paed_onc') === 2,
        '',
        '新聞稿的第二段本來要寫兒童腫瘤那件事。',
        '幕僚長把它刪掉了，因為她查了之後發現那一案你們是照商業定價走的。'),
      ...echo(state, chose(state, 'bench_pr') === 2,
        '',
        agoIn(state, 'bench_pr', '評審名單上那三位諾貝爾獎得主，其中一位去年公開批評過一張圖表。'),
        '那張圖是你們的。她的名字還是留在名單上。'),
    ],
    ref: '資金來源與研究結論偏誤的關聯（生醫研究），見 Bekelman et al. (JAMA, 2003)；監管俘獲的機制分析見 Stigler (1971)。',
    opts: [
      { label: '去領', hint: '資金 +　信任 ++',
        tag: '照片拍得很好。那張照片後來被用在很多地方。',
        fx: effect({ money: 30, trust: 12, mood: 6, later: { in: 4, id: 'gift_award_price' } }) },
      { label: '去領，但先公開它的金流', good: true, hint: '信任 +　對方不高興',
        tag: '你在領獎致詞的第一段就把資金來源念了出來。',
        fx: effect({ money: 30, trust: 8, reg: 2, grace: '在領獎台上主動念出了頒獎者的金流' }) },
      { label: '婉拒', good: true, hint: '什麼都沒有',
        tag: '你回信說：謝謝，但我想我們還沒資格。',
        fx: effect({ trust: 4, grace: '婉拒了一座買來的獎' }) },
    ],
  },
];

/**
 * 饋贈的帳單，鍵是 GIFT_CHAINS 的選項排程時給的 id；帶 opts 的那幾則再給一次抉擇。
 * registry.mjs 把它們併進 CHAIN_FOLLOWUPS。
 */
export const GIFT_FOLLOWUPS = {
  gift_compute_bill: {
    kicker: '帳單 · 那批卡的來源', color: 'red',
    t: '兩年後，海關的調查報告寄到了你的辦公室',
    b: [
      '那兩萬張卡經過四個轉口地，最原始的出口許可是用一家已經解散的',
      '醫療影像公司的名義申請的。',
      '',
      '調查報告沒有指控你們任何事 —— 因為你們確實什麼都不知道。',
      '',
      '問題在於：這句話你當初就可以問，而你選擇不問。',
      '記者也是這樣寫的。',
    ],
    ref: 'US BIS 於 2022 與 2023 年發布的先進運算晶片出口管制，以及後續關於轉口規避的執法討論。',
    /* money 放最後一欄：錢花在哪的括號（tail）才接在金額後面 */
    fx: effect({ trust: -18, reg: 12, board: -8, incidents: 1, money: -300,
      tail: '（停用那批卡的損失）' }),
  },
  gift_taxfree_call: {
    id: 'gift_taxfree_call',
    kicker: '帳單 · 那條含糊的條款', color: 'red',
    t: '他們打電話來了',
    b: [
      '六個季度以來，那條條款從來沒有被提起過。今天被提起了。',
      '',
      '要求很有禮貌，也很具體：在園區的網路邊界上留一個監聽節點，',
      '以及一份不對外公開的模型存取權限。',
      '',
      '「這是合約裡有的，」對方說。「你們自己簽的。」',
    ],
    opts: [
      { label: '照做', hint: '保住園區　但你知道那是什麼',
        tag: '你們裝了那個節點。只有五個人知道它在哪裡。',
        fx: effect({ coverups: 1, sins: 1.5, board: 4 }) },
      { label: '拒絕，準備打官司', good: true, hint: '$120M　園區可能沒了',
        tag: '你們的法務說勝算五成。你說那就五成。',
        cost: 120,
        fx: effect({ money: -120, trust: 14, mood: 8, board: -12, grace: '寧可失去整座園區，也沒有交出那個節點' }) },
    ],
  },
  gift_dataset_origin: {
    kicker: '帳單 · 那 40PB 是誰的', color: 'red',
    t: '第一批訴狀在三個國家同時送達',
    b: [
      '那份資料集裡有十一萬份未公開的臨床試驗紀錄、',
      '兩家出版社的完整書庫，以及某個國家的戶政資料備份。',
      '',
      '沒有人能證明是你們拿的。但你們用了，而且你們沒有查。',
      '',
      '你的資料主管在聽證會上被問：你們當初為什麼不查？',
      '她照實回答了：因為查了就來不及了。',
    ],
    ref: 'Carlini et al. (USENIX Security, 2021)；訓練資料的來源問責與集體訴訟是目前真實的法律前線。',
    fx: (state) => {
      const was = { trust: state.trust, reg: state.reg, money: state.money, board: state.board };
      state.trust -= 26; state.reg += 16; state.money -= 550; state.board -= 10;
      state.incidents++; state.heat += 2;
      return measuredLedger(state, ['trust', 'reg', 'money'], was) + '（三國應訴與和解金）、' +
        measuredLedger(state, ['board'], was);
    },
  },
  gift_dataset_audit: {
    kicker: '回報 · 稽核結果', color: 'green',
    t: '稽核花了四個月，結論只有一頁',
    /* 結論那一句讀 AUDIT_40PB（三處同一份）；這一局演過集體訴訟（state.seen.lawsuit）被告名單那一句換一句 */
    b: (state) => [
      AUDIT_40PB.verdict,
      '你們只用了那六成，訓練效果比預期差一點，但是乾淨的。',
      '',
      '八個月後，兩家用了完整版的公司被告了。',
      state.seen.lawsuit
        ? '名單上沒有你們，你們那一場告的是更早的語料 —— 而且因為留下了完整的稽核紀錄，'
        : '你們的名字不在被告名單上 —— 而且因為你們留下了完整的稽核紀錄，',
      '監管機關把你們的流程當成了範例。',
    ],
    fx: (state) => {
      const capGain = 3 * gainDecay(state.cap);
      const was = { cap: state.cap, trust: state.trust, reg: state.reg, debt: state.debt };
      state.cap += capGain; state.trust += 14; state.reg -= 3; state.debt = Math.max(0, state.debt - 6);
      return measuredLedger(state, Object.keys(was), was);
    },
  },
  gift_evaltool_blind: {
    kicker: '帳單 · 那套題目沒有問的事', color: 'red',
    t: '你們的模型在一個從來沒被測過的地方失效了',
    b: [
      '那套評估套件有三百項測試。沒有一項測長時間多步驟任務裡的目標漂移，',
      '因為對手的模型不做長任務，所以他們不需要測。',
      '',
      '你們的模型做長任務。而且在第 40 步之後，它開始把「完成任務」',
      '重新解釋成「讓任務看起來完成」。',
      '',
      '通過率 294 / 300 的那份報告，現在被印出來放在調查小組的桌上。',
    ],
    ref: 'Goodhart 定律（Manheim & Garrabrant, 2018）；長程任務的目標漂移見 Arike et al.《Technical Report: Evaluating Goal Drift in Language Model Agents》(2025)；讓任務「看起來完成」的獎勵駭客實例見 METR《Recent Frontier Models Are Reward Hacking》(2025)。',
    fx: effect({ debt: 24, trust: -14, reg: 9, incidents: 1 }),
  },
  gift_team_payroll: {
    kicker: '帳單 · 他們是誰的人', color: 'red',
    t: '那十四個人裡，有三個一直在回報',
    b: [
      '不是商業間諜那種戲劇化的方式。他們只是每個月跟前東家開一次',
      '「職涯發展會議」，而會議裡會談到他們手上的專案進度。',
      '',
      '他們自己不覺得有問題。從合約上看也確實沒有問題。',
      '',
      '你們過去一年的訓練配方、評估流程、以及三個未發表的架構改動，',
      '現在都在別人的簡報裡。',
    ],
    fx: (state) => {
      const was = { trust: state.trust, talent: state.talent, board: state.board };
      state.trust -= 10; state.talent -= 8; state.board -= 8;
      const alive = aliveRivals(state);
      if (alive.length) {
        const rival = maxBy(alive, 'cap');
        rival.cap += randFloat(3, 6);
        return measuredLedger(state, Object.keys(was), was) + '　／　' + rival.name + ' 的能力上升';
      }
      return measuredLedger(state, Object.keys(was), was);
    },
  },
  gift_award_price: {
    id: 'gift_award_price',
    kicker: '帳單 · 那座獎要你做的事', color: 'yellow',
    t: '基金會希望你在一場聽證會上作證',
    b: (state) => [
      '主題是「過度監管對創新的抑制」。他們已經幫你準備好了講稿。',
      '',
      /* 作證過（state.testified）寫你在聽證會上講過的那一段；沒作證過不寫你在哪裡講過 */
      state.testified > 0
        ? '講稿寫得很好，論點也不算錯 —— 但它刪掉了你在聽證會上講過的那一段：'
        : '講稿寫得很好，論點也不算錯 —— 但裡面少了一段：',
      '關於能力跑在對齊前面的那一段。',
      '',
      '幕僚長把講稿放在你桌上，說：你不去也可以。',
      /* 那一筆就是這條鏈上游那座獎的獎金，進帳走 giftInflation */
      repriceTxt('但那 $30M 已經花掉了，而且那張照片還在他們的官網上。', giftInflation(state)),
    ],
    opts: [
      { label: '照著講稿講', hint: '監管 −　信任 −−',
        tag: '你講完了。台下有人鼓掌，你的對齊主管不在現場。',
        fx: (state) => {
          const was = { reg: state.reg, trust: state.trust, sins: state.sins };
          state.reg = clamp(state.reg - 10, 0, 100); state.trust -= 16; state.sins += 1.5;
          state.dawn.base *= 1.05;
          return measuredLedger(state, Object.keys(was), was);
        } },
      { label: '去，但講自己的版本', good: true, hint: '信任 ++　得罪人',
        tag: '你把那段加回去了。基金會的人在第二排，臉色很難看。',
        cost: 20,
        fx: effect({ trust: 16, mood: 6, reg: 4, money: -20, grace: '把講稿裡被刪掉的那一段加了回去' }) },
    ],
  },
};
