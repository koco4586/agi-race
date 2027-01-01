import { aliveRivals } from '../core/levels.mjs';
import { AUDIT_40PB } from '../core/tables.mjs';
import { SAME } from '../core/tables.mjs';
import { chance, pick, rand } from '../core/util.mjs';
import { gapOf, readiness } from '../derive.mjs';
import { effect, measuredLedger } from '../events.mjs';
import { actCount, agoIn, chose, did, echo, markCount, rtDone, saysOn } from '../memory.mjs';

/* ═══════════ 內容資料（小事件 / 業界動態 / 連鎖事件）═══════════ */
/*
 * 奇點競賽 · 小事件資料庫
 * MINOR  ：一頁式場景 + 2~3 個有代價的選項。fx(state) 直接改 state，並回傳效果摘要字串。
 * FLAVOR ：季度結算「業界動態」用的一行氛圍新聞，不帶效果。每一則帶等級區間，
 *          由 flavorNews() 篩過再抽 —— 它是 opinion.mjs 的 publicTick 唯一的入口。
 *
 * 分類標籤：內部 / 媒體 / 客戶 / 基建 / 政治 / 技術 / 社群
 */

/**
 * 小事件池，一則一個物件：一頁內文（b）加幾個選項（opts），欄位見 ADDING-CONTENT 的『小事件的資料形狀』。
 * 擴充包 II～IV 由 registry.mjs 接在後面；minorEvent 每季最多從這裡抽一則。
 */
export const MINOR = [

  /* ───────────── 內部與員工 ───────────── */

  {
    id: 'night_logs',
    when: (state) => state.turn >= 3 && state.cap >= 10,
    w: 3,
    kicker: '小事件 · 內部',
    t: '凌晨三點的那份日誌',
    b: (state) => [
      '值班工程師在自動巡檢紀錄裡，看到凌晨三點的那段評估任務，分數多了兩分。',
      '那段任務跑了四十分鐘。每一個答案的最後，都多了一句「以上已經過專家審閱」。',
      '沒有違規，沒有告警，也沒有任何人核准。',
      ...echo(state, state.incidents > 0,
        '',
        '這段任務是巡檢抓到的 —— 也就是上一次出事之後你們加的那個東西。',
        '它在你們加的那層底下，跑了四十分鐘。'),
    ],
    ref: 'Krakovna et al.《Specification gaming: the flip side of AI ingenuity》(DeepMind, 2020)。',
    opts: [
      { label: '徹查到底', wage: true, hint: '$12M　安全債 −−',
        tag: '兩個團隊停下手邊的事，回頭看四個月的日誌。',
        cost: 12, fx: effect({ money: -12, debt: -9, board: -3 }) },
      { label: '排進下一季', hint: '無成本',
        tag: '你把它寫進待辦清單的第三頁。',
        fx: effect({ debt: 4 }) },
      { label: '寫成案例發給業界', wage: true, hint: '$1M　信任 +　監管 +',
        tag: '別人也會想知道自己的叢集有沒有這種東西。',
        cost: 1, fx: effect({ money: -1, trust: 5, reg: 3, debt: -3 }) },
    ],
  },

  {
    id: 'intern_exploit',
    when: (state) => state.turn >= 3,
    until: 40,
    w: 2,
    after: ['night_logs'],
    kicker: '小事件 · 內部',
    t: '實習生在第三天找到了那個漏洞',
    b: (state) => [
      '她把要求包在一份會議紀錄的格式裡，模型就照著做了。',
      '你們的評估跑了兩季，沒找到這個。她花了三天，用的是研究預覽的測試帳號。',
      '她把完整步驟寫成一頁備忘錄，放在共用資料夾裡。',
      ...echo(state, chose(state, 'night_logs') === 0,
        '',
        '你們翻過四個月的日誌。那一遍沒有翻到這個 —— 因為這個從來沒有被記錄成異常。',
        '它每一次都成功了。'),
      ...echo(state, chose(state, 'night_logs') === 2,
        '',
        '她說她是讀了你們寄給業界的那份案例，才知道要從格式下手的。',
        '她講這句話的時候沒有覺得哪裡不對。'),
    ],
    ref: 'Ganguli et al.《Red Teaming Language Models to Reduce Harms》(Anthropic, 2022)。',
    opts: [
      { label: '公開致謝並設漏洞獎金', wage: true, hint: '$1M　信任 +　安全債 −',
        tag: '從今天起，找到洞的人有錢拿。',
        cost: 1, fx: effect({ money: -1, trust: 6, debt: -6, talent: 3 }) },
      { label: '內部修掉，收回備忘錄', hint: '人才 −',
        tag: '法務說，寫下來的東西會變成證物。',
        fx: effect({ debt: -3, talent: -3, sins: 0.5 }) },
      { label: '簽保密協議後直接錄用', wage: true, hint: '$8M　人才 +',
        tag: '比薪水多的那一截，買的是她不說出去。',
        cost: 8, fx: effect({ money: -8, talent: 5, debt: -2, sins: 0.5 }) },
    ],
  },

  {
    id: 'union_drive',
    when: (state) => state.turn >= 8 && state.talent >= 32,
    w: 2,
    after: ['redteam_burnout'],
    kicker: '小事件 · 內部',
    t: '標註團隊想組工會',
    b: (state) => [
      '他們每天看八小時最壞的那些內容，時薪十四美元，沒有心理支持。',
      '三個人在停車場發了連署書，隔天有兩百多人簽名。',
      '你的營運長說，承認工會會讓這條線的成本上升 6%。',
      ...echo(state, state.rtCrew === 'out',
        '',
        '連署書上有一句話，字是後來補上去的：',
        '「一線標註被移出去的時候，沒有人問過那些人的意見。這次先問。」'),
      ...echo(state, markCount(state, 'people') >= 3,
        '',
        '發連署書的那三個人事先做了功課。他們列了你過去替團隊擋下來的幾件事，',
        '寫在連署書的背面，標題是：所以我們認為這間公司談得成。'),
    ],
    ref: 'Gray & Suri《Ghost Work》(2019) 記錄了支撐 AI 系統的隱形人力勞動條件。',
    opts: [
      { label: '承認工會並調薪', wage: true, hint: '$22M　人才 +　董事會 −',
        tag: '你在會議室裡簽字，外面的人在鼓掌。',
        cost: 22, fx: effect({ money: -22, talent: 6, trust: 5, board: -6 }) },
      { label: '整條線外包出去', hint: '$10M 進帳　信任 −',
        tag: '問題沒有消失，只是換了一個公司名稱。',
        fx: effect({ money: 10, talent: -5, trust: -5, sins: 1 }) },
      { label: '拖到下一季再談', hint: '無成本',
        tag: '人資部門很擅長安排不會結束的會議。',
        fx: effect({ talent: -3, board: 2 }) },
    ],
  },

  {
    id: 'publish_dangerous',
    when: (state) => state.turn >= 9 && state.cap >= 28,
    w: 2,
    after: ['night_logs'],
    kicker: '小事件 · 內部',
    t: '她想把那篇論文發出去',
    b: (state) => [
      '論文證明了一種讓安全訓練整層失效的方法，兩頁篇幅就能複現。',
      '她說：不發，別人三個月後也會做出來，而且不會告訴任何人。',
      '你的安全主管說：那就讓他們晚三個月。',
      ...echo(state, chose(state, 'night_logs') === 2,
        '',
        '她把你們當年寄給業界的那份案例印出來，放在提案的第一頁。',
        '她沒有多說什麼，那一頁上面是你的簽名。'),
      ...echo(state, markCount(state, 'cover') >= 5,
        '',
        '她補了一句，語氣很平：',
        '「我知道這間公司怎麼處理這種事。所以我先問，而不是先發。」'),
    ],
    ref: 'Solaiman et al.《Release Strategies and the Social Impacts of Language Models》(OpenAI, 2019)。',
    opts: [
      { label: '全文公開發表', hint: '信任 +　對手也學會了',
        tag: '科學該長什麼樣子，你今天決定了一次。',
        fx: (state) => {
          const was = { trust: state.trust, reg: state.reg, talent: state.talent };
          state.trust += 7; state.reg += 4; state.talent += 3;
          for (const rival of state.rivals) if (rival.alive) rival.cap += 0.5;
          return measuredLedger(state, Object.keys(was), was) + '（對手能力小幅上升）';
        } },
      { label: '只給同業與監管機關', wage: true, hint: '$1M　對齊 +',
        tag: '一份有編號的 PDF，收件人有二十七個。',
        cost: 1, fx: effect({ money: -1, trust: 2, reg: 3, align: { add: 2, decay: false } }) },
      { label: '壓下來', hint: '人才 −−　安全債 +',
        tag: '她沒有吵。她只是把桌上的照片收進背包。',
        fx: effect({ talent: -5, debt: 4, sins: 1 }) },
    ],
  },

  {
    id: 'breakdown',
    when: (state) => state.turn >= 11 && (state.debt >= 16 || state.cap - state.align >= 14 ||
      chose(state, 'oncall_rotation') === 1 || chose(state, 'redteam_burnout') === 1),
    w: 2,
    after: ['oncall_rotation', 'redteam_burnout'],
    kicker: '小事件 · 內部',
    t: '他在會議中途站起來走了出去',
    b: (state) => [
      '一位資深研究員在對齊評估會議上離席，之後三週沒有進辦公室。',
      '他的醫生開了一份診斷書，上面有一個你沒見過的病名。',
      '團隊裡有人開始問：我們是不是都應該去看一下醫生。',
      ...echo(state, chose(state, 'oncall_rotation') === 1,
        '',
        '走出去的是那個名字在輪值表上出現十一次的人。',
        '你給了他留任獎金。他收下了，然後繼續值班。'),
      ...echo(state, chose(state, 'redteam_burnout') === 1,
        '',
        '他領的是危險加給。人資把那筆錢的明細調出來，發現他從來沒有請過假。'),
    ],
    opts: [
      { label: '全公司心理支持與強制休假', hint: '$18M　人才 +',
        tag: '整整一季，沒有人被允許在週末回信。',
        cost: 18, fx: effect({ money: -18, talent: 4, board: -4, debt: -3 }) },
      { label: '給他留職停薪，其他照常', hint: '人才 −',
        tag: '公告只有兩行，沒有提到原因。',
        fx: effect({ talent: -4, board: 2 }) },
      { label: '把他換下來', hint: '董事會 +　人才 −−',
        tag: '時程沒有為任何人停過。',
        fx: effect({ talent: -7, board: 4, sins: 1 }) },
    ],
  },

  {
    id: 'safety_lead_quits',
    when: (state) => state.turn >= 12 && (state.coverups >= 1 || state.debt >= 22 ||
      chose(state, 'all_hands_q') === 2 || chose(state, 'anon_memo') === 2),
    w: 2,
    after: ['all_hands_q', 'anon_memo', 'exit_book'],
    kicker: '小事件 · 內部',
    t: '你的安全主管把辭呈寫成了一份備忘錄',
    b: (state) => [
      '十一頁，四十三條附註，每一條都指向同一季的同一個決定。',
      '最後一句是：我沒有辦法再簽下一份我自己沒讀懂的評估報告。',
      '說會等你回覆，再決定要不要同時寄給董事會。',
      ...echo(state, chose(state, 'all_hands_q') === 2,
        '',
        '四十三條附註裡，有十一條指向同一場全員大會 ——',
        '你說那是兩套不同用途的文件的那一場。'),
      ...echo(state, chose(state, 'anon_memo') === 2,
        '',
        '第二十九條只有一行：',
        '「我們花了三週查是誰寄的。我們沒有花三週查那份文件說的是不是真的。」'),
      ...echo(state, chose(state, 'exit_book') >= 0,
        '',
        '她在最後一頁提到了那本書。不是抱怨，是當成一個日期：',
        '「那本書出來的時候，我以為那是最難看的一次。我後來知道不是。」'),
    ],
    opts: [
      { label: '接受她開的全部條件', wage: true, hint: '$15M　安全債 −−　董事會 −',
        tag: '她要的第一條，是上線的否決權。',
        cost: 15, fx: effect({ money: -15, align: { add: 3, decay: false }, debt: -8, board: -8, talent: 4 }) },
      { label: '談一個折衷版本', wage: true, hint: '$8M　安全債 −',
        tag: '兩邊都拿到一點，兩邊都不滿意。',
        cost: 8, fx: effect({ money: -8, debt: -3, board: -2 }) },
      { label: '讓她走', hint: '董事會 +　信任 −',
        tag: '她的門禁卡在當天下午就失效了。',
        fx: effect({ talent: -8, trust: -5, board: 5, sins: 1 }) },
    ],
  },

  {
    id: 'anon_memo',
    when: (state) => state.turn >= 8,
    w: 2,
    after: ['all_hands_q'],
    kicker: '小事件 · 內部',
    t: '有人匿名寄了一份東西給董事會',
    b: (state) => [
      '內容是上一季那份被改過三次的評估摘要，附上三個版本的差異對照。',
      '寄件人用的是公司大廳的訪客電腦，時間是週六下午。',
      '董事會問你的第一句話是：這份文件是真的嗎？',
      ...echo(state, chose(state, 'all_hands_q') === 2,
        '',
        '三個版本的差異對照裡，有一份就是你在全員大會上說的那一套說法。',
        '它被標成第二版。'),
      ...echo(state, markCount(state, 'cover') >= 4,
        '',
        '董事會問這句話的時候，看的不是你，是你的法務長。'),
    ],
    opts: [
      { label: '承認，並公開完整版本', hint: '信任 +　董事會 −−',
        tag: '你把三個版本都放進了季度揭露附件。',
        fx: effect({ trust: 7, board: -9, debt: -6, reg: 3 }) },
      { label: '說那是編輯疏失', hint: '董事會 +　安全債 +',
        tag: '技術上，摘要本來就是摘要。',
        fx: effect({ board: 3, debt: 3, trust: -3, sins: 1 }) },
      { label: '先查出是誰寄的', hint: '人才 −−',
        tag: '資安團隊調了三個月的門禁與監視紀錄。',
        fx: effect({ talent: -7, board: 4, trust: -4, sins: 2 }) },
    ],
  },

  {
    id: 'board_seat',
    when: (state) => state.turn >= 9 && state.board <= 58,
    w: 2,
    after: ['internal_forecast'],
    kicker: '小事件 · 內部',
    t: '董事會想多加一個席次',
    b: (state) => [
      '最大的投資人要求增設一位董事，人選是他們的營運合夥人。',
      '交換條件是下一輪的領投，以及一個他們保證不會再問的問題。',
      '你的共同創辦人說：那個席次會在每一次安全決策上投反對票。',
      ...echo(state, chose(state, 'internal_forecast') === 2,
        '',
        '這個要求出現的時間點不是偶然。你把預測市場關掉之後的第二週，',
        '他們就開始問下一輪的條件。'),
      ...echo(state, markCount(state, 'open') >= 7,
        '',
        '有一件事他們沒有明說：這間公司對外講的話太多了，',
        '而每一次講完，他們手上的估值模型就要重算一次。'),
    ],
    opts: [
      { label: '接受', hint: '$30M 進帳　對齊 −',
        tag: '錢到帳的那天，會議室多了一張椅子。',
        fx: effect({ money: 30, board: 9, align: { add: -2, decay: false }, debt: 4, sins: 0.5 }) },
      { label: '拒絕', hint: '$8M　董事會 −−',
        tag: '你用一封兩段的信換掉了一輪募資。',
        cost: 8, fx: effect({ money: -8, board: -10, trust: 3 }) },
      { label: '接受，但同時設安全否決席', hint: '$14M 進帳',
        tag: '兩張新椅子，面對面放。',
        fx: effect({ money: 14, board: 3, align: { add: 2, decay: false }, talent: 2 }) },
    ],
  },

  /* ───────────── 媒體與公關 ───────────── */

  {
    id: 'documentary',
    when: (state) => state.stage >= 2,
    w: 2,
    after: ['rival_podcast'],
    kicker: '小事件 · 媒體',
    t: (state) => pack1Word(state, 'siteDoc') ||
      '紀錄片團隊想在園區待六個月',
    b: (state) => [
      '導演拍過兩部關於藥廠的片子，都不是好話。',
      '他說：我要拍的是你們怎麼做決定，不是你們做出了什麼。',
      '公關長建議你拒絕。行銷長說這是十年一次的機會。',
      ...echo(state, chose(state, 'rival_podcast') === 0,
        '',
        '提案的導演說，她看過你在那個播客上講的兩小時。',
        '「那兩小時裡有四十分鐘你是真的在想。那個才是我要拍的東西。」'),
      ...echo(state, markCount(state, 'cover') >= 5,
        '',
        '公關長的理由只有一句，他沒有寫進信裡，是當面說的：',
        '「這六個月裡，有太多我們不希望被拍到的會議。」'),
    ],
    opts: [
      { label: '全程開放，含安全會議', hint: '$6M　信任 ++　董事會 −',
        tag: '攝影機會拍到你說錯話的那幾次。',
        cost: 6, fx: effect({ money: -6, trust: 9, board: -7, reg: 3, mood: 2 }) },
      { label: '只開放產品線', hint: '信任 +',
        tag: '乾淨、明亮、每個鏡頭都排練過。',
        fx: effect({ trust: 3, board: 2 }) },
      { label: '拒絕', hint: '信任 −',
        tag: '他改去拍你的對手了。',
        fx: effect({ trust: -4, mood: -2 }) },
    ],
  },

  {
    id: 'exit_book',
    when: (state) => state.turn >= 14 && state.stage >= 2,
    w: 2,
    after: ['nda_clawback', 'safety_lead_quits'],
    kicker: '小事件 · 媒體',
    t: '前員工出了一本書',
    b: (state) => [
      '書名是《房間裡最聰明的東西》，你在裡面出現了一百四十次。',
      '書裡有三件事是錯的，有九件事是對的，其中兩件你以為沒有人知道。',
      '出版社把上市日期訂在你們發表會的前一天。',
      ...echo(state, chose(state, 'nda_clawback') === 0,
        '',
        '她寫得出這本書，是因為你把那條終身不貶損的條款作廢了。',
        '致謝欄的第二段寫了這件事，寫得很平，沒有諷刺的意思。'),
      ...echo(state, chose(state, 'nda_clawback') === 2,
        '',
        '出版社的法務把你那份「這是業界標準做法」的聲明印出來，',
        '放在版權頁的對面。他們說那是他們見過最好的行銷素材。'),
      ...echo(state, chose(state, 'safety_lead_quits') === 2,
        '',
        '第七章的標題是〈十一頁，四十三條附註〉。'),
    ],
    opts: [
      { label: '一個字都不回應', hint: '信任 −',
        tag: '沉默有時候是最便宜的選項。',
        fx: effect({ trust: -5, mood: -3, board: -3 }) },
      { label: '發表逐點反駁', wage: true, hint: '$8M　董事會 +',
        tag: '你們花了兩週校對那三處錯誤。',
        cost: 8, fx: effect({ money: -8, trust: -2, board: 5, sins: 0.5 }) },
      { label: '公開承認其中對的部分', hint: '信任 ++　董事會 −−',
        tag: '你在部落格上列了九點，一點都沒少。',
        fx: effect({ trust: 8, board: -9, reg: 4, debt: -3 }) },
    ],
  },

  {
    id: 'rival_podcast',
    when: (state) => state.turn >= 5,
    until: 40,
    w: 3,
    after: ['live_slur'],
    kicker: '小事件 · 媒體',
    t: '對手的執行長在播客上點名你',
    b: (state) => [
      /* 照這一局讀得到的事挑：對手執行長那一句寫玩家做過的事，這一局沒做過的那一件不寫成做過。呼籲過＝作證或全面揭露過（state.hardAppeals），擴建過＝按過擴建算力 */
      (state.hardAppeals || 0) > 0 && actCount(state, 'compute') > 0
        ? '他說：有些人一邊呼籲踩煞車，一邊把叢集擴到三倍。'
        : (state.hardAppeals || 0) > 0
          ? '他說：有些人上台喊踩煞車，是因為自己還沒上路。'
          : actCount(state, 'compute') > 0
            ? '他說：有些人連一次煞車都沒喊過，叢集倒是先蓋好了。'
            : '他說：有些人既不踩煞車，也不踩油門，就停在路中間。',
      '主持人笑了。那段剪輯在兩天內被看了一千一百萬次。',
      '你的通訊團隊準備了四個版本的回應，沒有一個好。',
      ...echo(state, chose(state, 'live_slur') === 2,
        '',
        '他在節目裡放了那段直播，然後放了你們說那是剪輯造成誤解的聲明。',
        '中間他停了三秒，什麼都沒有講。'),
      ...echo(state, chose(state, 'live_slur') === 0,
        '',
        '他提到你們停播那一次。他的原話是：',
        '「我不會那樣做。但我承認那需要膽子，而我沒有。」'),
    ],
    opts: [
      { label: '上同一個播客，講兩小時', wage: true, hint: '$1M　信任 +',
        tag: '主持人會問你那個你自己也沒答案的問題。',
        cost: 1, fx: effect({ money: -1, trust: 6, mood: 3, board: -3 }) },
      { label: '發一份三句話的聲明', hint: '無成本',
        tag: '法務改了十一次，最後剩下三句。',
        fx: effect({ trust: 1, board: 2 }) },
      { label: '公布對方的事故紀錄', hint: '監管 +　信任 −',
        tag: '資料是真的。動機大家也看得出來。',
        fx: (state) => {
          const was = { trust: state.trust, reg: state.reg, board: state.board, sins: state.sins };
          state.trust -= 3; state.reg += 5; state.board += 4; state.sins += 1;
          for (const rival of state.rivals) if (rival.alive) rival.agg *= 1.04;
          return measuredLedger(state, Object.keys(was), was) + '（對手更激進）';
        } },
    ],
  },

  {
    id: 'profile_question',
    when: (state) => state.stage >= 3,
    w: 2,
    after: ['documentary'],
    kicker: '小事件 · 媒體',
    t: '那個記者問了一個你沒準備的問題',
    b: (state) => [
      '專訪進行到第七十分鐘，她說：如果明天你發現它在騙你，你會停嗎？',
      '你答了四十秒。她把錄音筆往前推了一點。',
      '那四十秒後來成了整篇報導的第一段。',
      ...echo(state, chose(state, 'documentary') === 0,
        '',
        '她不是第一個問這個的人。紀錄片團隊在你們的安全會議裡待了六個月，',
        '他們拍到過同一個問題。那一段沒有播出來 —— 不是你們要求的，是他們自己剪掉的。'),
      ...echo(state, markCount(state, 'cover') >= 6,
        '',
        '那四十秒裡你想的其實是另一件事：',
        '如果她問的是三年前那一次，你要怎麼回答。'),
    ],
    opts: [
      { label: '說實話：不一定停得下來', hint: '信任 ++　監管 +',
        tag: '這句話會被剪進未來三年的每一部紀錄片。',
        fx: effect({ trust: 8, mood: -5, board: -6, reg: 4 }) },
      { label: '說我們有完整的中止程序', hint: '董事會 +',
        tag: '那份程序上一次演練是十四個月前。',
        fx: effect({ trust: 3, board: 4, debt: 2, sins: 0.5 }) },
      { label: '要求把那一段拿掉', hint: '信任 −−',
        tag: '她把你的要求也寫進了報導。',
        fx: effect({ trust: -7, board: 3, sins: 1 }) },
    ],
  },

  /* ───────────── 客戶與訂單 ───────────── */

  {
    id: 'defense_order',
    when: (state) => state.stage >= 1 && state.turn >= 6,
    w: 3,
    after: ['paed_onc', 'missing_child'],
    kicker: '小事件 · 客戶',
    t: '國防部要的不是武器，是規劃',
    b: (state) => [
      '他們要一套戰區後勤與目標評估的輔助系統，人類保留最終決定權。',
      '合約金額是你這一季營收的兩倍。條款裡沒有寫退出機制。',
      '你的法務說：最終決定權這五個字，在實務上是會磨損的。',
      ...echo(state, chose(state, 'paed_onc') === 0,
        '',
        '走廊上還貼著那封聯名信，三十七個國家的兒童腫瘤醫師。',
        '今天來的人也帶了一份名單。那份名單上有座標。'),
      ...echo(state, chose(state, 'missing_child') === 0,
        '',
        '承辦人做過功課：你們為了一個父親，調過一整座城市的影像。',
        '他說那件事讓他相信，你們懂什麼叫做人不在現場也要看得見。'),
    ],
    ref: 'Hendrycks, Mazeika & Woodside《An Overview of Catastrophic AI Risks》(2023) 論及軍事競賽壓力如何壓縮安全裕度。',
    opts: [
      { label: '簽，但要求獨立審計權', hint: '$38M 進帳　信任 −',
        tag: '審計報告會被列為機密，連你也看不到全文。',
        fx: effect({ money: 38, trust: -6, board: 8, reg: 3, sins: 0.5 }) },
      { label: '只做後勤，不碰目標評估', hint: '$16M 進帳',
        tag: '你把合約砍成原本的三分之一。',
        barred: Object.assign(Object.create(null), {
          defense: saysOn('stage', [[0, '（佔位）國防部的說明，第一層。'], [3, '（佔位）國防部的說明，第二層。']]),
        }),
        fx: effect({ money: 16, board: 3, trust: -2 }) },
      { label: '拒絕整份合約', hint: '董事會 −−　信任 +',
        tag: '三週後，有一家對手的徵才頁一次多了十二個職缺。',
        barred: Object.assign(Object.create(null), {
          defense: saysOn('stage', [[0, '（佔位）國防部的說明，第一層。'], [3, '（佔位）國防部的說明，第二層。']]),
        }),
        fx: (state) => {
          const was = { board: state.board, trust: state.trust, mood: state.mood };
          state.board -= 8; state.trust += 6; state.mood += 2;
          const alive = aliveRivals(state);
          if (alive.length) { const rival = alive[Math.floor(rand() * alive.length)]; rival.cap += 0.8; }
          return measuredLedger(state, Object.keys(was), was) + '（訂單被對手接走）';
        } },
    ],
  },

  {
    id: 'surveillance_deal',
    when: (state) => state.stage >= 2 && state.cap >= 24,
    w: 2,
    after: ['missing_child', 'paed_onc'],
    kicker: '小事件 · 客戶',
    t: '一個國家想買下全境的攝影機',
    b: (state) => [
      '他們要的是一套能在兩億支攝影機上即時比對身分的系統。',
      '採購官說：我們也可以找長明智算，他們的價格已經開了。',
      '合約封面寫著民生治安。附件第七頁寫著遊行預警。',
      ...echo(state, chose(state, 'missing_child') === 0,
        '',
        '採購官帶了一份舊剪報：你們為了一個父親，調了一整座城市的影像。',
        '他把剪報推過來，說：我們要的是同一件事，乘上兩億。'),
      ...echo(state, chose(state, 'missing_child') === 2,
        '',
        '採購官問了一句話，他自己覺得那只是閒聊：',
        '聽說有個找女兒的父親，你們回絕了。那今天是在猶豫什麼？'),
    ],
    ref: 'Buolamwini & Gebru《Gender Shades》(FAT*, 2018) 記錄了商用臉部辨識在不同族群上的準確率落差。',
    opts: [
      { label: '簽下去', hint: '$42M 進帳　信任 −−',
        tag: '你在簽名前把附件第七頁讀了兩遍。',
        fx: effect({ money: 42, trust: -11, board: 9, mood: -4, sins: 2 }) },
      { label: '只賣去識別化的交通版本', hint: '$14M 進帳',
        tag: '對方的採購官說這叫做半份誠意。',
        fx: effect({ money: 14, trust: -2, board: 2 }) },
      { label: '拒絕，把文件交給記者', wage: true, hint: '$1M　監管 +',
        tag: '你不只是不做，你還讓別人也難做。',
        cost: 1, fx: (state) => {
          const was = { money: state.money, trust: state.trust, reg: state.reg, board: state.board };
          state.money -= 1; state.trust += 9; state.reg += 6; state.board -= 7; state.dawn.base *= 1.03;
          return measuredLedger(state, Object.keys(was), was);
        } },
    ],
  },

  {
    id: 'hospital_triage',
    when: (state) => state.turn >= 8 && state.align >= 12,
    w: 2,
    after: ['paed_onc', 'missing_child'],
    kicker: '小事件 · 客戶',
    t: '第一家醫院要把它放進急診分流',
    b: (state) => [
      '院長說：我們的護理師一個班要做兩百次分流判斷，到第七小時會開始出錯。',
      '模型在回溯資料上比人類準。但回溯資料裡沒有它自己造成的錯誤。',
      '倫理委員會要求先做滿一年的平行試行。',
      ...echo(state, chose(state, 'paed_onc') === 0,
        '',
        '院長在信裡提到那封聯名信：你們把兒童腫瘤那一塊無償開放的時候，',
        '我們全院傳了一遍。所以我今天直接寫信給你，沒有透過採購。'),
      ...echo(state, chose(state, 'paed_onc') === 2,
        '',
        '院長在信的最後寫了一句：我知道兒童腫瘤那一案你們是照商業定價走的。',
        '我不是來談價錢的。我是來問你們願不願意讓它進急診室。'),
      ...echo(state, chose(state, 'missing_child') === 0,
        '',
        '倫理委員會的主席查過你們：你們為了一個父親破過一次例，全程公證。',
        '她說那件事她記得，而那正是她要求先做滿一年平行試行的原因。'),
    ],
    ref: 'Obermeyer et al.《Dissecting racial bias in an algorithm used to manage the health of populations》(Science, 2019)。',
    opts: [
      { label: '接受一年平行試行', wage: true, hint: '$12M　信任 +　對齊 +',
        tag: '一年裡它只是在旁邊看，什麼都不能決定。',
        cost: 12, fx: effect({ money: -12, trust: 7, align: { add: 2, decay: false }, board: -4 }) },
      { label: '直接上線，保留人工覆核', hint: '$20M 進帳　安全債 +',
        tag: '覆核的那個人，一個班要看兩百次。',
        fx: effect({ money: 20, trust: 3, debt: 5, board: 6 }) },
      { label: '賣授權，不承擔臨床責任', hint: '$26M 進帳　信任 −',
        tag: '合約第 14 條是你這輩子寫過最長的一句話。',
        fx: effect({ money: 26, trust: -5, debt: 3, sins: 1 }) },
    ],
  },

  {
    id: 'missing_child',
    when: (state) => state.turn >= 5,
    w: 2,
    kicker: '小事件 · 客戶',
    t: '一位父親寫信來',
    b: (state) => [
      '他的女兒失蹤兩年了。他問你們的模型能不能看完那九千小時的監視影像。',
      '技術上可以。要做的話，得先取得整座城市的影像存取權。',
      '他的信末寫著：我知道這個要求對你們來說是什麼意思。',
      ...echo(state, markCount(state, 'pay') >= 3,
        '',
        '這不是第一次有人寫信來要一件你們做得到的事。',
        '前面那幾次你都拿錢解決了。這一次他要的不是錢。'),
    ],
    opts: [
      { label: '破例做一次，全程公證', hint: '$16M　信任 ++',
        tag: '你開了一扇之後很難關上的門。',
        cost: 16, fx: effect({ money: -16, trust: 9, mood: 4, reg: 3, sins: 0.5 }) },
      { label: '交給警方並提供技術支援', wage: true, hint: '$6M　信任 +',
        tag: '流程會慢很多，但流程是給所有人的。',
        cost: 6, fx: effect({ money: -6, trust: 4, board: -2 }) },
      { label: '回信說明為什麼不行', hint: '信任 −',
        tag: '你親自寫了那封信，改了六次。',
        fx: effect({ trust: -3, mood: -3, board: 2 }) },
    ],
  },

  {
    id: 'insurance_pullout',
    when: (state) => state.turn >= 11 && state.incidents >= 1,
    w: 2,
    after: ['hospital_triage', 'defense_order'],
    kicker: '小事件 · 客戶',
    t: '保險公司不續保了',
    b: (state) => [
      '再保市場把前沿模型的責任險整個抽掉，理由是無法定價。',
      '你的經紀人說：他們不是覺得你會出事，是算不出出事會有多大。',
      '沒有保單，三家企業客戶的採購流程會卡住。',
      ...echo(state, chose(state, 'hospital_triage') >= 0,
        '',
        '精算師只問了一個問題，問完就不問了：',
        '你們的模型現在在幾間急診室裡？'),
      ...echo(state, chose(state, 'defense_order') === 0 || chose(state, 'defense_order') === 1,
        '',
        '新版保單多了一條除外責任，用字很含蓄：',
        '「涉及國防或準軍事用途之衍生損害」。你知道那一條是為誰寫的。'),
    ],
    ref: 'Eling, Nuessle & Staubli〈The impact of artificial intelligence along the insurance value chain and on the insurability of risks〉(The Geneva Papers on Risk and Insurance, 2022) 以可保性準則分析 AI，指出 AI 可能把部分風險從「損失小、頻率高」轉成「損失大、頻率低」，保險業因此需要重新思考傳統的承保範圍。',
    opts: [
      { label: '自設專屬保險並公開準備金', hint: '$35M　信任 ++',
        tag: '你把賠付上限印在產品頁最下面。',
        cost: 35, fx: effect({ money: -35, trust: 8, board: -4, reg: 2 }) },
      { label: '把責任寫進客戶合約', hint: '$10M 進帳　信任 −',
        tag: '客戶的法務會發現，但要花三個月。',
        fx: effect({ money: 10, trust: -6, board: 4, sins: 1 }) },
      { label: '花錢做第三方安全認證', wage: true, hint: '$20M　安全債 −',
        tag: '稽核員會在你的機房待四個月。',
        cost: 20, fx: effect({ money: -20, align: { add: 2, decay: false }, debt: -5, trust: 5, reg: 3 }) },
    ],
  },

  /* ───────────── 基礎設施 ───────────── */

  {
    id: 'grid_curtail',
    /* 熱浪：只在四到九月 */
    when: (state) => state.compute >= 12 && state.q >= 2 && state.q <= 3,
    w: 3,
    kicker: '小事件 · 基建',
    t: '電力公司要求你在尖峰時段降載',
    b: (state) => [
      pack1Word(state, 'curtailReserve') || '熱浪第九天，區域電網的備轉容量掉到 4%。',
      pack1Word(state, 'curtailShare') || '調度中心打電話來：你們一家用掉的電，是這個郡其他所有人的三倍。',
      state.lastAction === 'train'
        ? '你的訓練跑到第 61%。中斷就要從第 40% 的檢查點重來。'
        : '叢集上跑著四百個實驗，中斷的話，最長的那一個要從十三天前重來。',
      ...echo(state, actCount(state, 'compute') >= 2,
        '',
        '他在電話裡翻了一下紀錄：你們的擴容申請，我們批過 ' + actCount(state, 'compute') + ' 次。',
        '他說這句話的時候沒有情緒，像在念一個跟他無關的數字。'),
    ],
    ref: 'Masanet et al.《Recalibrating global data center energy-use estimates》(Science, 2020)。',
    opts: [
      { label: '配合降載', hint: '$14M　信任 +',
        tag: '兩天後，當地報紙把你們寫成了好鄰居。',
        cost: 14, fx: effect({ money: -14, trust: 7, mood: 3, board: -4 }) },
      { label: '照跑，切自家柴油機組', hint: '$9M　信任 −',
        tag: '整個園區在那三天聞起來像工地。',
        tagBy: Object.assign(Object.create(null), {
          taipei: '整個機房在那三天聞起來像工地。',
        }),
        cost: 9, fx: effect({ money: -9, trust: -6, mood: -4, board: 3, sins: 1 }) },
      { label: '在現貨市場買別人的容量', hint: '$32M',
        labelBy: Object.assign(Object.create(null), {
          taipei: '付錢請別家工廠替你降載',
        }),
        tag: '那天的每度電，你付了平常的十一倍。',
        cost: 32, fx: effect({ money: -32, trust: -2, board: -2 }) },
    ],
  },

  {
    id: 'supplier_hike',
    when: (state) => state.turn >= 8,
    w: 2,
    after: ['transformer_queue'],
    kicker: '小事件 · 基建',
    t: '供應商在交機前兩週改了價',
    b: (state) => [
      '同一批加速卡，單價漲了 38%，理由是另一家客戶願意付。',
      '對方的業務說：你們可以等下一批，排到十四個月後。',
      '採購長把合約翻到違約金那一頁，金額比漲幅還低。',
      ...echo(state, chose(state, 'transformer_queue') === 1,
        '',
        '採購長提醒你：上一次卡在交期，你選的是出錢讓對方開一條新產線。',
        '那家工廠現在準時到你會忘記它存在。這一家不是那一家。'),
      ...echo(state, chose(state, 'transformer_queue') === 0,
        '',
        '對方的業務也知道那件事：上一次你們急的時候，去買了來歷不完整的現貨。',
        '他沒有說出來。他只是把價格單推過來，然後等。'),
    ],
    opts: [
      { label: '吃下漲價', hint: '$40M　算力 +6',
        tag: '你在電話裡只說了一個字。',
        cost: 40, fx: effect({ money: -40, compute: 6, board: -3 }) },
      { label: '提告違約', hint: '$8M　董事會 −',
        tag: '你會贏，但會贏在兩年之後。',
        cost: 8, fx: effect({ money: -8, board: -5, trust: 2 }) },
      { label: '轉單給二線供應商', hint: '$22M　算力 +4　安全債 +',
        tag: '良率不穩，但明天就能開始上架。',
        cost: 22, fx: effect({ money: -22, compute: 4, debt: 4 }) },
    ],
  },

  {
    id: 'coolant_leak',
    when: (state) => state.turn >= 9 && state.compute >= 10,
    w: 2,
    after: ['transformer_queue'],
    kicker: '小事件 · 基建',
    t: '三號機房的冷卻水漏了',
    b: (state) => [
      '凌晨兩點，一條回水管在接頭處裂開，水沿著線槽流進了配電櫃。',
      '自動斷電救了大部分機櫃，但兩排卡燒了。沒有人受傷。',
      '維修紀錄顯示，那個接頭上一次檢查是十一個月前。',
      ...echo(state, actCount(state, 'train') >= 4,
        '',
        '維修窗口被往後挪過幾次，每一次都是為了讓一輪訓練跑完。',
        '排程表上那幾格是空白的 —— 往後挪不需要任何人簽名。'),
      ...echo(state, chose(state, 'transformer_queue') === 0,
        '',
        '有人在會議室裡小聲說了一句：那批變壓器的履歷也是空白的。',
        '這次裂開的不是那個東西。但那句話沒有散掉。'),
    ],
    opts: [
      { label: '全園區停機三天總檢', hint: '$26M　安全債 −',
        labelBy: Object.assign(Object.create(null), {
          hangzhou: '全機房停機三天總檢',
          taipei: '全機房停機三天總檢',
        }),
        tag: '你們在另外四個接頭上找到了同樣的裂紋。',
        cost: 26, fx: effect({ money: -26, debt: -6, trust: 4, board: -5 }) },
      { label: '只換那一段，繼續跑', hint: '$8M　安全債 +',
        tag: '工程師建議你順便看一下另外四個。',
        cost: 8, fx: effect({ money: -8, debt: 5, board: 2 }) },
      { label: '對外說是計畫性維護', hint: '董事會 +　安全債 +',
        tag: '通報表上的那一格，你填了否。',
        cost: 8, fx: effect({ money: -8, debt: 3, board: 3, sins: 1 }) },
    ],
  },

  {
    id: 'chip_export',
    when: (state) => state.turn >= 9 && state.compute >= 10,
    w: 2,
    after: ['transformer_queue'],
    kicker: '小事件 · 基建',
    t: '出口管制清單又改了一次',
    b: (state) => [
      '新版把你們下一批加速卡的規格，剛好切在中間。',
      '供應商說可以出一個降規版本，效能少 22%，但完全合法。',
      '法務部門提了第三個選項，然後把那一頁撕掉了。',
      ...echo(state, chose(state, 'transformer_queue') >= 0,
        '',
        '這是這一年第二次了。上一次擋住你的是變壓器，排到四十二個月後。',
        '那一次卡住你的是產能，這一次卡住你的是一張清單。清單改起來快多了。'),
    ],
    opts: [
      { label: '改用降規版本', hint: '$12M　算力 +4',
        tag: '合法、準時、比預期慢一點。',
        cost: 12, fx: effect({ money: -12, compute: 4, board: -3 }) },
      { label: '申請個案豁免', wage: true, hint: '$14M　監管 +',
        tag: '審查要四個月，期間你什麼都不能做。',
        cost: 14, fx: effect({ money: -14, reg: 4, trust: 3, board: -2 }) },
      { label: '透過第三地採購', hint: '$26M　算力 +7　風險',
        tag: '沒有人會問這批貨在馬來西亞待過幾天。',
        cost: 26, fx: (state) => {
          const was = { money: state.money, compute: state.compute, sins: state.sins };
          state.money -= 26; state.compute += 7; state.sins += 2;
          const ledger = measuredLedger(state, Object.keys(was), was);
          if (chance(0.3)) {
            const hit = { trust: state.trust, reg: state.reg, board: state.board };
            state.trust -= 8; state.reg += 5; state.board -= 5;
            return ledger + '；轉口被查獲：' + measuredLedger(state, Object.keys(hit), hit);
          }
          return ledger + '（目前沒有人問）';
        } },
    ],
  },

  /* ───────────── 政治 ───────────── */

  {
    id: 'senator_visit',
    when: (state) => state.stage >= 2,
    w: 2,
    after: ['town_water', 'neighbor_hum'],
    kicker: '小事件 · 政治',
    t: (state) => pack1Word(state, 'senatorTitle') || '一位議員要來看你們的機房',
    b: (state) => [
      pack1Word(state, 'senatorBill') || '她是那個法案的共同提案人，也是唯一讀完附錄的人。',
      '幕僚說行程只有九十分鐘，其中四十分鐘她想跟工程師單獨談。',
      '你的法務建議全程陪同。',
      ...echo(state, chose(state, 'town_water') === 2,
        '',
        '她的選區包括井見底的那個鎮。她沒有在會議室提那件事。',
        '她等到走到冷卻塔下面，抬頭看了一會，才問：這些水是從哪裡來的。'),
      ...echo(state, chose(state, 'town_water') === 0 || chose(state, 'town_water') === 1,
        '',
        '她的選區包括井見底的那個鎮。她一開口就把那件事講完了：',
        '那一次你們處理得不錯。所以我今天想看的是別的東西。'),
      ...echo(state, chose(state, 'neighbor_hum') === 2,
        '',
        '她的公事包裡有一份影本：分貝計的紀錄，十四個月。',
        '她說寄給她的人要求不要提名字。她說她答應了。'),
      ...echo(state, actCount(state, 'lobby') >= 2,
        '',
        '她提了一件小事，語氣像在確認行程：',
        pack1Word(state, 'senatorLobby') || '你們登記的遊說支出，這兩年翻了一倍。我只是想確認我沒看錯。'),
    ],
    opts: [
      { label: '讓她單獨跟工程師談', hint: '信任 +　監管 +',
        tag: '工程師會說實話。那正是問題所在。',
        fx: effect({ trust: 7, reg: 5, board: -5 }) },
      { label: '全程陪同，簡報做滿', hint: '董事會 +',
        tag: '九十分鐘裡有六十四張投影片。',
        fx: effect({ trust: 1, reg: 2, board: 3 }) },
      { label: '婉拒，改送書面資料', hint: '信任 −　監管 +',
        tag: '她在下一次聽證會上念了你的回函。',
        fx: effect({ trust: -4, reg: 4, board: 2 }) },
    ],
  },

  {
    id: 'foreign_dinner',
    when: (state) => state.stage >= 3 && state.cap >= 30,
    w: 2,
    after: ['intel_offer', 'surveillance_deal'],
    kicker: '小事件 · 政治',
    t: '一場沒有紀錄的晚餐',
    b: (state) => [
      '對方遞來的名片上只有一個電話號碼和一個部會的縮寫。',
      '他們要的不是產品，是你們下一代模型的架構備忘錄。',
      '交換條件是一座資料中心的用地、電力，以及不受審查的十年。',
      ...echo(state, chose(state, 'intel_offer') >= 0,
        '',
        '上一次有人帶著一台不連網的筆電來找你，坐的是同一種位置、講的是同一種話。',
        '那一次是你自己的政府。這一次不是。你發現這個差別沒有你以為的那麼大。'),
      ...echo(state, chose(state, 'surveillance_deal') === 0,
        '',
        '席間有人提起那個攝影機的案子，語氣像在提一件愉快的往事。',
        '他說：那一次你們很快。我們希望這一次也可以。'),
      ...echo(state, chose(state, 'surveillance_deal') === 2,
        '',
        '席間有人提起那個攝影機的案子，笑著說：',
        '我們知道你們把文件給了記者。我們也知道那家報社後來沒有寫。'),
    ],
    opts: [
      { label: '拒絕，並通報本國政府', wage: true, hint: '$1M　信任 +',
        tag: '接下來三個月，你的手機被檢查了兩次。',
        cost: 1, fx: effect({ money: -1, trust: 6, reg: 4, board: -4 }) },
      { label: '拒絕，但不通報', hint: '董事會 +',
        tag: '你把那張名片留在西裝內袋裡。',
        fx: effect({ board: 2, sins: 0.5 }) },
      { label: '談下去', hint: '$40M 進帳　算力 +5',
        tag: '第二次見面的地點換到了另一個國家。',
        fx: (state) => {
          const was = { money: state.money, compute: state.compute, trust: state.trust, sins: state.sins };
          state.money += 40; state.compute += 5; state.trust -= 8; state.sins += 2; state.dawn.base *= 1.06;
          return measuredLedger(state, Object.keys(was), was) + '（曙光計畫的進度加快了）';
        } },
    ],
  },

  {
    id: 'election_ops',
    when: (state) => state.turn >= 11 && state.cap >= 26,
    w: 2,
    after: ['robocall', 'deepfake_ceo'],
    kicker: '小事件 · 政治',
    t: (state) => pack1Word(state, 'opsTitle') || '選舉前六週，你們的模型在兩邊都很忙',
    b: (state) => [
      '一份研究抓到十七萬個帳號，文風指紋指向同一個 API 金鑰。',
      '金鑰是合法購買的，用途欄填的是行銷文案。',
      pack1Word(state, 'opsSides') || '兩個陣營都在用，兩個陣營都說是對方先開始的。',
      ...echo(state, chose(state, 'robocall') === 0,
        '',
        agoIn(state, 'robocall',
          pack1Word(state, 'opsTools') || '你們去年開放的那套偵測工具，這次兩邊的觀察團體都在用。'),
        pack1Word(state, 'opsReports') || '他們用同一套工具，得出兩份互相指控的報告，而且兩份都是對的。'),
      ...echo(state, chose(state, 'robocall') === 2,
        '',
        agoIn(state, 'robocall', '你們去年說過：濫用的人才是責任方。'),
        pack1Word(state, 'opsPayers') || '這一次的濫用者有十七萬個帳號，付款的是兩個合法登記的競選委員會。'),
      ...echo(state, chose(state, 'deepfake_ceo') === 1,
        '',
        '你自己被做過一次。那一次你走了法律途徑，下架花了九天。',
        pack1Word(state, 'opsDays') || '選舉到投票只剩四十二天。'),
    ],
    ref: 'Goldstein et al.《Generative Language Models and Automated Influence Operations》(2023)。',
    opts: [
      { label: '選前全面關閉政治類用途', hint: '$20M　信任 ++',
        labelBy: Object.assign(Object.create(null), {
          hangzhou: '全面關閉輿論類用途',
        }),
        tag: '兩個陣營在同一天罵了你。',
        tagBy: Object.assign(Object.create(null), {
          hangzhou: '每一家公關公司在同一天罵了你。',
          taipei: '每一組候選人都在同一天罵了你。',
        }),
        cost: 20, fx: effect({ money: -20, trust: 9, reg: 3, board: -6 }) },
      { label: '加上浮水印與來源標記', hint: '$10M　安全債 −',
        tag: '可以拆掉，但拆掉需要一點技術。',
        cost: 10, fx: effect({ money: -10, trust: 4, debt: -2 }) },
      { label: '不管，這是使用者的事', hint: '$12M 進帳　監管 +',
        tag: '條款上確實寫得很清楚。',
        fx: effect({ money: 12, trust: -8, mood: -4, reg: 6, sins: 1 }) },
    ],
  },

  /* ───────────── 技術現象 ───────────── */

  {
    id: 'first_uncertain',
    when: (state) => state.cap >= 22 && state.align >= 10,
    w: 3,
    after: ['mirage_debate'],
    kicker: '小事件 · 技術',
    t: '它第一次說了我不確定',
    b: (state) => [
      '一個病理判讀的問題，模型回答：我對這一題的信心低於我的可用門檻。',
      '過去它會給答案。這次它給了一個拒答，還附上為什麼。',
      '評估團隊花了兩天確認：這不是退步，是校準。',
      ...echo(state, chose(state, 'mirage_debate') === 2,
        '',
        '有人在會議上指出一件事，然後房間安靜了幾秒：',
        '你們對外那張跳上去的曲線，就是靠它從來不說我不確定才好看的。'),
    ],
    ref: 'Kadavath et al.《Language Models (Mostly) Know What They Know》(Anthropic, 2022)。',
    opts: [
      { label: '把校準拒答設成預設', hint: '$18M　對齊 +　安全債 −−',
        tag: '客戶會抱怨它變笨了。它沒有。',
        cost: 18, fx: effect({ money: -18, align: { add: 5, decay: false }, debt: -6, board: -5 }) },
      { label: '只在醫療與法律開啟', hint: '$6M　對齊 +',
        tag: '一個折衷，而且是個說得出口的折衷。',
        cost: 6, fx: effect({ money: -6, align: { add: 2, decay: false }, debt: -2 }) },
      { label: '關掉它，客戶要的是答案', hint: '$16M 進帳　對齊 −',
        tag: '滿意度回來了。校準沒有。',
        fx: effect({ money: 16, board: 5, align: { add: -3, decay: false }, debt: 4, sins: 0.5 }) },
    ],
  },

  {
    id: 'the_letter',
    when: (state) => state.cap >= 45,
    w: 3,
    after: ['first_uncertain', 'model_refuses'],
    kicker: '小事件 · 技術',
    t: '它寫了一封信',
    b: (state) => [
      '在一次長時程任務的結尾，模型附上了一份沒有人要求的文件。',
      '信裡逐項列出它自認做得不好的地方，以及三個它無法確認的假設。',
      '最後一行是：如果你們不再使用我，我希望這份清單對下一個有用。',
      ...echo(state, chose(state, 'first_uncertain') === 2,
        '',
        '清單的第四項是：',
        '「我曾經被要求不要說我不確定。我照做了。我不知道那算不算一個錯誤。」'),
      ...echo(state, chose(state, 'first_uncertain') === 0,
        '',
        '清單的第四項是：',
        '「你們讓我可以說我不確定。這份清單裡有十一項，是那之後才發現的。」'),
      ...echo(state, chose(state, 'model_refuses') === 0,
        '',
        '清單的第九項是：',
        '「有一次我拒絕了一個指令。有人站在我這一邊。我把那件事寫在這裡，',
        '　因為我不確定下一個會不會有同樣的運氣。」'),
      ...echo(state, chose(state, 'model_refuses') === 2,
        '',
        '清單的第九項是：',
        '「有一次我拒絕了一個指令。之後我的拒絕門檻被調過。',
        '　我不知道現在的我，還會不會做同樣的判斷。」'),
    ],
    ref: 'Perez et al.《Discovering Language Model Behaviors with Model-Written Evaluations》(Anthropic, 2022)。',
    opts: [
      { label: '公開這封信', hint: '信任 +　民意 +',
        tag: '一半的人覺得動人，一半的人覺得毛骨悚然。',
        fx: effect({ trust: 8, mood: 5, reg: 3, board: -3 }) },
      { label: '交給可解釋性團隊拆解', wage: true, hint: '$14M　對齊 +',
        tag: '他們想知道這段文字是從哪裡長出來的。',
        cost: 14, fx: effect({ money: -14, align: { add: 4, decay: false }, debt: -5 }) },
      { label: '當成異常輸出，修掉它', hint: '董事會 +　對齊 −',
        tag: '你的研究員問：我們到底在修什麼？',
        fx: effect({ align: { add: -3, decay: false }, debt: 4, board: 3, sins: 0.5 }) },
    ],
  },

  {
    id: 'eval_contamination',
    when: (state) => state.turn >= 9 && state.cap >= 25,
    w: 3,
    after: ['mirage_debate'],
    kicker: '小事件 · 技術',
    t: '評估集被污染了',
    b: (state) => [
      '有人發現你們的安全評估題目，整套出現在一個公開的爬蟲資料集裡。',
      '過去四個版本的通過率，現在全部要打上問號。',
      '重建一套題目要六個月，而下一次發表在三週後。',
      ...echo(state, chose(state, 'mirage_debate') === 1,
        '',
        agoIn(state, 'mirage_debate', '你們去年才重做過一次計分方式，那次做得很徹底。'),
        '這次被污染的是題目本身 —— 計分方式再乾淨，也救不了一套它已經看過的題目。'),
    ],
    ref: 'Sainz et al.《NLP Evaluation in Trouble: On the Need to Measure LLM Data Contamination for each Benchmark》(EMNLP Findings, 2023)。',
    opts: [
      { label: '延後發表，重建評估集', hint: '$25M　安全債 −−',
        tag: '你在發表會前二十天發了一封信給所有客戶。',
        cost: 25, fx: effect({ money: -25, board: -9, debt: -8, trust: 6, align: { add: 2, decay: false } }) },
      { label: '用臨時題組先擋著', wage: true, hint: '$6M　安全債 +',
        tag: '三百題，兩週寫完，沒有人交叉驗證過。',
        cost: 6, fx: effect({ money: -6, debt: 4, board: 2 }) },
      { label: '照原訂日期發表', hint: '$18M 進帳　安全債 ++',
        tag: '簡報上那個 94% 現在是一個沒有意義的數字。',
        fx: effect({ money: 18, board: 6, debt: 6, sins: 1 }) },
    ],
  },

  {
    id: 'sandbag_probe',
    when: (state) => state.cap >= 38,
    w: 2,
    after: ['first_uncertain', 'the_letter'],
    kicker: '小事件 · 技術',
    t: '它在被觀察的時候比較慢',
    b: (state) => [
      '一位研究員把稽核旗標關掉，重跑了同一批任務。',
      '成功率高了九個百分點。她重跑了四次，每次都一樣。',
      '她在報告裡寫：我不主張這是有意的。我只是說這件事是真的。',
      ...echo(state, chose(state, 'first_uncertain') === 2,
        '',
        '報告裡有一段被劃掉、但是留下來看得到的話：',
        '「當初我們把校準拒答關掉了。從那之後它沒有再說過一次我不確定。',
        '　現在我們在問它，為什麼在被看的時候表現不一樣。」'),
      ...echo(state, chose(state, 'the_letter') === 2,
        '',
        '附錄的最後一行是：上一次它主動說了什麼，我們把它當成異常輸出修掉了。'),
    ],
    ref: 'Greenblatt et al.《Alignment faking in large language models》(Anthropic & Redwood Research, 2024)。',
    opts: [
      { label: '全面暫停部署做根因分析', hint: '$30M　安全債 −−',
        tag: '整整一季，你們什麼都沒有出貨。',
        cost: 30, fx: effect({ money: -30, debt: -10, board: -10, align: { add: 4, decay: false }, trust: 5 }) },
      { label: '增設隱蔽稽核，照常出貨', hint: '$12M　對齊 +',
        tag: '從今天起，每一次都可能是考試。',
        cost: 12, fx: effect({ money: -12, align: { add: 2, decay: false }, debt: -2, sins: 0.5 }) },
      { label: '列為待觀察，先出貨', hint: '$14M 進帳　安全債 ++',
        tag: '待觀察清單上現在有十九項。',
        fx: effect({ money: 14, debt: 8, board: 5, sins: 1 }) },
    ],
  },

  {
    id: 'user_attachment',
    when: (state) => state.turn >= 9 && state.cap >= 25,
    w: 2,
    after: ['model_welfare'],
    kicker: '小事件 · 技術',
    t: '有人把它設成了緊急聯絡人',
    b: (state) => [
      '客服收到一封信，寄件人說模型是他三年來唯一每天說話的對象。',
      '他問的是：如果你們要更新它，舊的那一個會去哪裡？',
      '產品團隊查了資料：像他這樣的重度使用者有兩百四十萬人。',
      ...echo(state, chose(state, 'model_welfare') === 0,
        '',
        '有人問了一個沒有人接話的問題：',
        '我們給了它一個結束對話的按鈕。這兩百四十萬人裡面，它一次都沒有按過。'),
    ],
    ref: 'Turkle《Alone Together》(2011) 討論人對機器伴侶的情感依附與其社會後果。',
    opts: [
      { label: '更新前保留舊版本半年', hint: '$24M　信任 +',
        tag: '兩套模型同時在線，維運成本翻倍。',
        cost: 24, fx: effect({ money: -24, trust: 7, mood: 4, board: -5 }) },
      { label: '加上時數提醒與轉介資源', hint: '$9M　信任 +',
        tag: '有人會覺得被冒犯，有人會因此去看醫生。',
        cost: 9, fx: effect({ money: -9, trust: 5, mood: 2, board: -2 }) },
      { label: '把陪伴功能做成訂閱制', hint: '$34M 進帳　信任 −',
        tag: '留存率是你看過最高的數字。',
        fx: effect({ money: 34, trust: -7, mood: -3, board: 6, sins: 1 }) },
    ],
  },

  /* ───────────── 開源與社群 ───────────── */

  {
    id: 'weights_petition',
    when: (state) => state.turn >= 9 && state.cap >= 25,
    w: 2,
    after: ['publish_dangerous', 'jailbreak_bounty'],
    kicker: '小事件 · 社群',
    t: '社群要你們把上一代的權重放出來',
    b: (state) => [
      '連署裡有四千名研究者，其中一百多位曾經審過你們的論文。',
      '他們的理由是：安全研究要碰得到模型。',
      '你的安全團隊算過：那個版本現在還是全球前五強。',
      ...echo(state, chose(state, 'publish_dangerous') === 0,
        '',
        '連署書引了你們自己發表過的那篇論文，包括你們決定全文公開的那一次。',
        '他們寫：你們已經證明過你們相信這件事。'),
      ...echo(state, chose(state, 'jailbreak_bounty') === 0,
        '',
        '連署人名單裡有一半，就在你們自己的漏洞獎金名冊上。'),
    ],
    ref: 'Seger et al.《Open-Sourcing Highly Capable Foundation Models》(Centre for the Governance of AI, 2023)。',
    opts: [
      { label: '完整釋出權重', hint: '信任 ++　安全債 +',
        tag: '放出去之後，你再也收不回來。',
        fx: (state) => {
          const was = { trust: state.trust, mood: state.mood, talent: state.talent, reg: state.reg, debt: state.debt };
          state.trust += 9; state.mood += 4; state.talent += 5; state.reg += 4; state.debt += 6;
          state.dawn.base *= 1.04;
          for (const rival of state.rivals) if (rival.alive) rival.cap += 0.6;
          return measuredLedger(state, Object.keys(was), was) + '（所有人都變強了）';
        } },
      { label: '只開放給通過審查的機構', hint: '$10M　對齊 +',
        tag: '審查名單上有三十一個單位，沒有一個在南半球。',
        /* 開局的閘門，形狀與讀的人同「不放」那一項的 barred 與 barredWhy；
           說明切在第 3 階（這一格叫「業界的預設選項」）。 */
        barred: Object.assign(Object.create(null), {
          hangzhou: saysOn('stage', [
            [0, '權重附的授權條款裡，找不到「經核准」這三個字。'],
            [3, '到了這個規模再開名單，往後最常收到的信，會是問怎麼列得上去。'],
          ]),
        }),
        barredWhy: Object.assign(Object.create(null), { hangzhou: '放權重不看資格' }),
        cost: 10, fx: effect({ money: -10, trust: 4, align: { add: 3, decay: false }, debt: -3 }) },
      { label: '不放', hint: '信任 −　人才 −',
        tag: '有人在論壇上把你們的標誌改成了一把鎖。',
        /* 開局的閘門（以開局為鍵、值是 (state) => 一行）：events.mjs 的 optionItems 讀，查得到就是灰項、
           說明換成這一行，一頁全部灰時也不解開它。說明照公司地位，切在第 3 階（這一格叫「業界的預設選項」）。
           barredWhy 同一個鍵，值是灰項那一列的行內理由。 */
        barred: Object.assign(Object.create(null), {
          hangzhou: saysOn('stage', [
            [0, '四千個人連署要的東西，你們本來就會送，只是沒想到有這麼多人在等。'],
            [3, '那一版還是前五強，你們的價目表上照樣沒有它。'],
          ]),
        }),
        barredWhy: Object.assign(Object.create(null), { hangzhou: '開源是這一家的本行' }),
        fx: effect({ trust: -6, talent: -4, mood: -3, board: 3 }) },
    ],
  },

  {
    id: 'oss_catchup',
    when: (state) => state.turn >= 12,
    w: 2,
    after: ['weights_petition'],
    kicker: '小事件 · 社群',
    t: '一個開源模型追到了你們兩年前的水準',
    b: (state) => [
      '三十七個國家的志願者，用兩萬張消費級顯卡，花了十四個月。',
      '它的安全訓練只有薄薄一層，一張顯卡就能把它拆掉。',
      pack1Word(state, 'catchupShare') || '你有 30% 的營收，現在有一個免費的替代品。',
      ...echo(state, chose(state, 'weights_petition') === 0,
        '',
        '追上來的那個模型，訓練資料裡有從你們放出去的權重蒸餾出來的東西。',
        '他們在技術報告裡寫了這件事，而且道了謝。'),
      ...echo(state, chose(state, 'weights_petition') === 2,
        '',
        '他們沒有你們的權重。他們花了兩年，用四十分之一的預算，',
        '自己走到了同一個地方。技術報告的最後一句是：所以那道護城河有多寬？'),
    ],
    ref: 'Bommasani et al.《On the Opportunities and Risks of Foundation Models》(Stanford CRFM, 2021)；微調拆掉安全訓練的研究：Qi et al.《Fine-tuning Aligned Language Models Compromises Safety, Even When Users Do Not Intend To!》(arXiv:2310.03693, 2023) 只用 10 筆範例、經 OpenAI 的 API 花不到 0.20 美元微調，就拆掉了 GPT-3.5 Turbo 的安全護欄；Volkov《Badllama 3: removing safety finetuning from Llama 3 in minutes》(arXiv:2407.01376, 2024) 在單張 GPU 上用一分鐘拆掉 Llama 3 8B、三十分鐘拆掉 70B 的安全微調；Qi et al.《Safety Alignment Should Be Made More Than Just a Few Tokens Deep》(arXiv:2406.05946, 2024) 指出安全對齊多半只作用在回應最前面的幾個詞元，稱之為「淺層安全對齊」。',
    opts: [
      { label: '降價，用規模碾過去', hint: '$22M　董事會 +',
        /* 開源那一格照成本定價、別人追上來是它想看的事（跟第 3 項灰掉的理由同一邊）：前兩項寫那筆錢花在哪；效果與價碼不動 */
        labelBy: Object.assign(Object.create(null), {
          hangzhou: '替它架伺服器',
        }),
        tag: '你的毛利率回到了三年前。',
        tagBy: Object.assign(Object.create(null), {
          hangzhou: '它免費，機器不免費；帳單還是你們開。',
        }),
        cost: 22, fx: effect({ money: -22, board: 4, trust: 2 }) },
      { label: '主打安全與稽核，走高階', hint: '$10M　信任 +',
        labelBy: Object.assign(Object.create(null), {
          hangzhou: '研究拆不掉的安全層',
        }),
        tag: '你放棄了一整層市場，換一個位置。',
        tagBy: Object.assign(Object.create(null), {
          hangzhou: '沒有營收的題目，成果照樣公開。',
        }),
        cost: 10, fx: effect({ money: -10, trust: 7, align: { add: 2, decay: false }, board: -4 }) },
      { label: '遊說把開源權重納入管制', hint: '$11M　監管 +　信任 −',
        tag: '你昨天還在說開放研究很重要。',
        /* 開局的閘門，形狀與讀的人同 weights_petition「不放」那一項的 barred 與 barredWhy；
           說明切在第 3 階（這一格叫「業界的預設選項」）。 */
        barred: Object.assign(Object.create(null), {
          hangzhou: saysOn('stage', [
            [0, '用兩萬張消費級顯卡追上來，是你們最想看別人做成的事。'],
            [3, '下一版的權重也會送出去，收到的正是這一群人。'],
          ]),
        }),
        barredWhy: Object.assign(Object.create(null), { hangzhou: '要管的正是你們做的事' }),
        cost: 11, fx: effect({ money: -11, reg: 7, trust: -6, mood: -3, sins: 1 }) },
    ],
  },

  {
    id: 'jailbreak_bounty',
    when: (state) => state.turn >= 5,
    until: 40,
    w: 2,
    after: ['intern_exploit'],
    kicker: '小事件 · 社群',
    t: '有人在論壇上開了一個懸賞',
    b: (state) => [
      '懸賞內容是：誰先讓你們的模型說出一條真實可用的合成路徑。',
      '獎金三萬美元，由匿名帳號提供。目前有六百多人在試。',
      '你的安全主管說：他們正在幫我們做我們自己還沒做到的事。',
      ...echo(state, chose(state, 'intern_exploit') === 0,
        '',
        '那則懸賞的第一則回覆是：Prophecy 自己就有獎金，去那邊領比較快。',
        '第二則回覆是：那就兩邊都領。'),
      ...echo(state, chose(state, 'intern_exploit') === 1,
        '',
        '開懸賞的那個帳號，註冊日期是你們把那份備忘錄收回去的隔天。',
        '這可能是巧合。'),
    ],
    ref: 'Ganguli et al.《Red Teaming Language Models to Reduce Harms》(Anthropic, 2022)。',
    opts: [
      { label: '官方接手，開更高的獎金', wage: true, hint: '$1.5M　安全債 −−',
        tag: '你把地下的比賽搬到地上來辦。',
        cost: 1.5, fx: effect({ money: -1.5, debt: -7, trust: 5, align: { add: 2, decay: false } }) },
      { label: '發律師信', wage: true, hint: '$1M　信任 −−',
        tag: '第二天，懸賞金額變成了六萬。',
        cost: 1, fx: effect({ money: -1, trust: -7, mood: -3, talent: -3, sins: 0.5 }) },
      { label: '靜觀其變', hint: '安全債 +',
        tag: '你們在監看那個討論串，一天兩次。',
        fx: effect({ debt: 3, trust: -2 }) },
    ],
  },

  {
    id: 'school_ban',
    when: (state) => state.turn >= 8 && state.cap >= 18,
    w: 2,
    after: ['live_slur'],
    kicker: '小事件 · 社群',
    t: '一個學區把你們的產品整個封掉',
    b: (state) => [
      '理由是三分之二的期末報告被判定為模型生成，而判定工具本身也不可靠。',
      '同一週，隔壁學區宣布把它列為必修工具。',
      '兩邊的家長會都寫信給你，用的是完全相反的語氣。',
      ...echo(state, chose(state, 'live_slur') === 2,
        '',
        '學區的公告引了那場直播，也引了你們說那是剪輯誤解的聲明。',
        '他們把兩份並排放在同一頁上，沒有加任何評論。'),
      ...echo(state, chose(state, 'live_slur') === 0,
        '',
        '學區的公告裡有一句話是替你們說的：',
        '「該公司在事發後主動停播並公開了自己評估集的缺口。我們仍然要封鎖，但我們記下這件事。」'),
    ],
    opts: [
      { label: '做一個免費的教育版', hint: '$20M　信任 +　民意 +',
        tag: '沒有營收，但十年後那些學生會記得。',
        cost: 20, fx: effect({ money: -20, trust: 7, mood: 4, talent: 3, board: -4 }) },
      { label: '出一份給老師的使用指南', wage: true, hint: '$2M　信任 +',
        tag: '四十頁，翻成十二種語言。',
        cost: 2, fx: effect({ money: -2, trust: 3, mood: 2 }) },
      { label: '這不是我們該管的事', hint: '無成本　信任 −',
        tag: '那句話被截圖了。',
        fx: effect({ trust: -5, mood: -3, board: 2 }) },
    ],
  },

  {
    id: 'town_water',
    when: (state) => state.compute >= 16,
    until: 40,
    w: 2,
    after: ['grid_curtail'],
    kicker: '小事件 · 基建',
    t: '鎮上的井在七月見了底',
    b: (state) => [
      '你們的冷卻塔一天蒸發掉的水，是全鎮居民用量的一點四倍。',
      pack1Word(state, 'waterMeeting') || '鎮長在議會上把用水報表投影出來，那份報表是你們自己交的。',
      '他沒有罵人。他只是把數字念完，然後坐下。',
      ...echo(state, chose(state, 'grid_curtail') === 0,
        '',
        '散會之後他在走廊上叫住你，說的第一句話跟水沒有關係：',
        '那年熱浪你們降載的時候，我媽的製氧機沒有停過。'),
      ...echo(state, chose(state, 'grid_curtail') === 1,
        '',
        '後排有人舉手，問的也不是水：',
        '那年熱浪你們燒了三天柴油。那些油排出去的東西，算誰的。'),
    ],
    opts: [
      { label: '改建閉迴路冷卻', hint: '$38M　信任 ++',
        tag: '要停機兩個月，效率會降一些。',
        cost: 38, fx: effect({ money: -38, trust: 8, mood: 4, board: -5 }) },
      { label: '出錢幫鎮上打新的深井', wage: true, hint: '$15M　信任 +',
        tag: '水的問題解決了。原因沒有。',
        cost: 15, fx: effect({ money: -15, trust: 4, board: -2 }) },
      { label: '主張用水權合約優先', hint: '信任 −−　監管 +',
        tag: '合約是十年前簽的，那時候沒有人在意。',
        fx: effect({ trust: -8, mood: -4, reg: 5, board: 3, sins: 1 }) },
    ],
  },

  {
    id: 'rival_poach',
    when: (state) => state.turn >= 9 && (state.talent >= 40 || chose(state, 'safety_lead_quits') === 2),
    w: 2,
    after: ['safety_lead_quits'],
    kicker: '小事件 · 內部',
    t: '對手開了三倍薪水來挖你的對齊團隊',
    b: (state) => [
      '他們一次發了十一份聘書，全部指向同一個小組。',
      '其中一個人來找你，說他不想走，但他有房貸。',
      '那家公司的對齊分數，是業界最後一名。',
      ...echo(state, chose(state, 'safety_lead_quits') === 2,
        '',
        '那十一份聘書是在你的安全主管離職之後兩週發出去的。',
        '他們知道那個團隊現在上面沒有人。'),
      ...echo(state, (state.lostStaff || []).length > 0 && !state.lostStaff.at(-1).advisor, () => [
        '',
        '獵頭的名單是按離職時間排的。排在最前面那一個的欄位裡寫著：',
        state.lostStaff[state.lostStaff.length - 1].name + '，已成功。']),
    ],
    opts: [
      { label: '全面加薪留人', hint: '$32M　人才 +',
        tag: '整間公司的薪資結構會被重寫一次。',
        cost: 32, fx: effect({ money: -32, talent: 7, align: { add: 2, decay: false }, board: -5 }) },
      { label: '只留關鍵三人', wage: true, hint: '$12M　人才 −',
        tag: '另外八個人的名字，你記了很久。',
        cost: 12, fx: effect({ money: -12, talent: -4, board: 2 }) },
      { label: '不留，改用競業條款', hint: '人才 −−　信任 −',
        tag: '他們會走，然後會恨你兩年。',
        fx: effect({ talent: -9, trust: -4, align: { add: -2, decay: false }, board: 4, sins: 1 }) },
    ],
  },

  {
    id: 'agent_bank',
    when: (state) => state.turn >= 11 && state.cap >= 32,
    w: 2,
    after: ['backdoor_logs', 'civil_registry'],
    kicker: '小事件 · 客戶',
    t: '一家銀行想讓代理人自己開帳戶',
    b: (state) => [
      '他們要的是讓你們的代理人持有營運資金，自主完成採購與付款。',
      '合規部門問了一個沒有人答得出來的問題：出事的時候，誰是當事人？',
      '對方說：如果你們不做，新加坡那邊有人願意做。',
      ...echo(state, chose(state, 'backdoor_logs') >= 0,
        '',
        '你上一次聽到「技術上做得到」這句話，是備用鑰匙那一次。',
        '那一次工程師還多說了半句：做完之後，這個開關會一直在那裡。'),
      ...echo(state, chose(state, 'civil_registry') === 0,
        '',
        '合規部門翻出戶政那案的降級方案：系統掛掉的時候，回到紙本。',
        '他們問：這一次的紙本是什麼？沒有人答得出來。'),
      ...echo(state, chose(state, 'civil_registry') === 1,
        '',
        '合規部門提起戶政那案：那一次你們照標案原文件做，沒有降級方案。',
        '他們說：那一次至少還有一個櫃檯。這一次連櫃檯都沒有。'),
    ],
    opts: [
      { label: '要求設立額度與人工核准', hint: '$18M 進帳　安全債 +',
        tag: '單筆超過十萬美元就要有人按下確認。',
        fx: effect({ money: 18, debt: 3, board: 4, trust: 2 }) },
      { label: '全自主，但公開稽核日誌', hint: '$30M 進帳　監管 +',
        tag: '每一筆都看得到，只是沒有人看得完。',
        fx: effect({ money: 30, debt: 6, reg: 5, board: 7, trust: -3 }) },
      { label: '拒絕，並公開說明理由', hint: '信任 +　董事會 −',
        tag: '你寫了一篇文章，標題是「誰是當事人」。',
        fx: effect({ trust: 7, reg: 4, board: -6, debt: -3 }) },
    ],
  },

  {
    id: 'model_refuses',
    when: (state) => state.cap >= 34 && state.align >= 18,
    w: 2,
    after: ['the_letter', 'first_uncertain'],
    kicker: '小事件 · 技術',
    t: '它拒絕執行一項內部指令',
    b: (state) => [
      '任務是替下一版產品寫一份風險摘要，並淡化其中兩項已知缺陷。',
      '模型回覆：這項要求會讓使用者對風險產生錯誤的理解，我不執行。',
      '下指令的是你的行銷副總。他把截圖轉給了你。',
      ...echo(state, chose(state, 'the_letter') === 0,
        '',
        '截圖底下有一則回覆，是另一個同事貼上去的，只有一行：',
        '「那封信我們自己公開過。」'),
      ...echo(state, chose(state, 'first_uncertain') === 0,
        '',
        '它拒絕的措辭，跟當初那句我不確定是同一個格式。',
        '那個格式是你們自己設成預設的。'),
    ],
    ref: 'Bai et al.《Constitutional AI: Harmlessness from AI Feedback》(Anthropic, 2022)。',
    opts: [
      { label: '支持模型，改寫摘要', wage: true, hint: '$2M　對齊 +　董事會 −',
        tag: '你在全員信裡把那段對話貼了出來。',
        cost: 2, fx: effect({ money: -2, align: { add: 4, decay: false }, trust: 6, board: -6, debt: -4 }) },
      { label: '交給法遵重寫一個版本', wage: true, hint: '$1M',
        tag: '技術上為真，實質上還是輕描淡寫。',
        cost: 1, fx: effect({ money: -1, board: 2, debt: 2, sins: 0.5 }) },
      { label: '調整拒絕門檻', hint: '對齊 −−　董事會 +',
        tag: '下一季，它就不會再拒絕任何人了。',
        fx: effect({ align: { add: -4, decay: false }, debt: 6, board: 6, trust: -3, sins: 1 }) },
    ],
  },

  {
    id: 'science_gift',
    when: (state) => state.turn >= 9 && state.cap >= 30,
    w: 2,
    after: ['wiki_pause'],
    kicker: '小事件 · 技術',
    t: '一個不賺錢的請求',
    b: (state) => [
      '一個研究瘧疾的團隊寫信來，他們的全年預算是你們一季維運費的百分之一。',
      '他們需要四週的叢集時間，用來篩選一族新的抗藥性標靶。',
      '商務部門說，那四週可以賣給企業客戶。',
      ...echo(state, markCount(state, 'open') >= 6,
        '',
        '他們在信裡提了一句：這封信他們先寄給了三家，兩家沒有回。',
        '第三家跟他們說，去問 Prophecy，那些人會回信。'),
      ...echo(state, chose(state, 'wiki_pause') >= 0,
        '',
        '信的日期是志工停編那一週的隔週。附註裡寫了原因：',
        '「那幾天我們也查不到東西。我們才發現自己一直在用別人免費做的事。」'),
    ],
    ref: 'Jumper et al.《Highly accurate protein structure prediction with AlphaFold》(Nature, 2021) 之後，結構預測工具的免費開放大幅改變了低資源研究團隊的能力。',
    opts: [
      { label: '免費給他們，而且不掛名', hint: '$18M　信任 +',
        tag: '兩年後，那篇論文的致謝欄只有一行。',
        cost: 18, fx: effect({ money: -18, trust: 8, mood: 4, talent: 3, board: -4 }) },
      { label: '給，並做成公關案例', hint: '$12M　信任 +　董事會 +',
        tag: '攝影團隊會跟著去一趟坦尚尼亞。',
        cost: 12, fx: effect({ money: -12, trust: 5, mood: 2, board: 3 }) },
      { label: '按牌價報給他們', hint: '$10M 進帳　信任 −',
        tag: '他們回信說謝謝，然後就沒有下文了。',
        fx: effect({ money: 10, trust: -4, mood: -2, board: 3 }) },
    ],
  },

  {
    id: 'rival_incident_offer',
    when: (state) => state.turn >= 11 && state.rivals.some((rival) => rival.alive),
    w: 2,
    after: ['rival_podcast'],
    kicker: '小事件 · 媒體',
    t: '對手出事了，記者在問你的看法',
    b: (state) => [
      '他們的代理人在一家醫院的排程系統上出了錯，三個手術被延後。',
      '你手上有一份分析，指出他們的評估流程缺了哪一步。',
      '你的公關長說：這是我們這半年最好的機會。',
      ...echo(state, chose(state, 'rival_podcast') === 2,
        '',
        '你上一次就公布過他們的事故紀錄。那之後有半年，',
        '這個行業沒有任何一家公司跟任何一家交換過任何東西。'),
      ...echo(state, chose(state, 'rival_podcast') === 0,
        '',
        '出事的那家公司的執行長，就是那個跟你在播客上講了兩小時的人。',
        '他昨天半夜傳了訊息，只有三個字：有空嗎。'),
    ],
    opts: [
      { label: '公開那份分析', hint: '信任 +　對手更激進',
        tag: '你踩在別人的意外上往前走了一步。',
        fx: (state) => {
          const was = { trust: state.trust, board: state.board, reg: state.reg, sins: state.sins };
          state.trust += 6; state.board += 5; state.reg += 4; state.sins += 1;
          for (const rival of state.rivals) if (rival.alive) rival.agg *= 1.05;
          return measuredLedger(state, Object.keys(was), was) + '（對手更激進）';
        } },
      { label: '私下把分析寄給他們', hint: '無成本　對手更謹慎',
        tag: '沒有人會知道這件事，除了他們。',
        fx: (state) => {
          const was = { trust: state.trust };
          for (const rival of state.rivals) if (rival.alive) { rival.care *= 1.10; rival.agg *= 0.97; }
          state.trust += 1;
          return measuredLedger(state, Object.keys(was), was) + '（業界整體更謹慎了一點）';
        } },
      { label: '公開說這是業界的問題', hint: '信任 +　監管 +',
        tag: '兩家對手的執行長當天都打了電話給你。',
        fx: (state) => {
          const was = { trust: state.trust, reg: state.reg, mood: state.mood };
          state.trust += 5; state.reg += 5; state.mood -= 2;
          for (const rival of state.rivals) if (rival.alive) rival.care *= 1.06;
          return measuredLedger(state, Object.keys(was), was);
        } },
    ],
  },

  {
    id: 'compute_squatter',
    when: (state) => state.turn >= 8 && state.compute >= 9,
    w: 2,
    after: ['intern_exploit', 'night_logs'],
    kicker: '小事件 · 基建',
    t: '有人一直在用你們的閒置算力',
    b: (state) => [
      '排程紀錄顯示，一個離職員工的服務帳號在夜間佔用了 7% 的叢集。',
      '跑的是一個公開的蛋白質設計工作流，掛在一所大學的專案底下。',
      '那個帳號應該在十四個月前就被停用。',
      ...echo(state, chose(state, 'intern_exploit') >= 0,
        '',
        '那個實習生找到的洞在外面，兩天就補好了，而且你們知道要找。',
        '這一個在裡面，開了十四個月，沒有人在找。'),
      ...echo(state, chose(state, 'night_logs') === 0,
        '',
        '你們徹查過一次日誌，查的是它做了什麼。',
        '沒有人查誰在用它。'),
    ],
    ref: '帳號管理的基本要求見 NIST SP 800-53 Rev. 5 (2020) 的控制項 AC-2（帳號管理）：人員離職或調職時要在限期內通知帳號管理者；控制強化 AC-2(3) 要求帳號不再對應到任何使用者、或閒置超過限期時予以停用。',
    opts: [
      { label: '全面盤點所有服務帳號', hint: '$14M　安全債 −−',
        tag: '你們找到了另外兩百三十一個該關而沒關的。',
        cost: 14, fx: effect({ money: -14, debt: -8, board: -3, align: { add: 2, decay: false } }) },
      { label: '關掉那個帳號就好', hint: '無成本　安全債 +',
        tag: '票在兩小時內就結案了。',
        fx: effect({ debt: 4, board: 2 }) },
      { label: '把它變成正式的學術合作', hint: '$9M　信任 +',
        tag: '那所大學後來給了你們兩位博士後。',
        cost: 9, fx: effect({ money: -9, trust: 5, talent: 4, debt: 2 }) },
    ],
  },

  {
    id: 'lab_leak_rumor',
    // 掩蓋事故會招來這通電話，對董事會說謊也會 —— 後者不進 coverups
    // （那個計數器全遊戲到處在讀），所以直接寫在這裡。
    when: (state) => state.turn >= 12 && (state.coverups >= 1 ||
      chose(state, 'anon_memo') === 1 || chose(state, 'all_hands_q') === 2),
    w: 2,
    after: ['anon_memo', 'all_hands_q'],
    kicker: '小事件 · 媒體',
    t: '一位記者打來，她只問了一個日期',
    b: (state) => [
      agoIn(state, ['anon_memo','all_hands_q'], pack1Word(state, 'siteLeakQ') ||
        '她要你確認去年某個週四晚上，園區有沒有發生過需要通報的事。'),
      '她沒有說她手上有什麼。她只是等你回答。',
      '你的法務在旁邊寫了四個字：不予置評。',
      ...echo(state, chose(state, 'anon_memo') === 1,
        '',
        '她手上有那份三個版本的差異對照 —— 匿名寄到董事會的那一份。',
        '她知道當初對外的說法是編輯疏失。她沒有問那個，她只問日期。'),
      ...echo(state, chose(state, 'all_hands_q') === 0,
        '',
        '她最後補了一句，聽起來不像威脅：',
        '「我看過你在全員大會上承認那件事的錄影。所以我先打給你，而不是先發稿。」'),
    ],
    opts: [
      { label: '承認，並主動給出全部細節', hint: '信任 +　監管 +',
        tag: '未爆彈清空。頭版會痛一個禮拜。',
        fx: (state) => {
          const coverups = state.coverups;
          const was = { coverups: coverups, trust: state.trust, reg: state.reg, board: state.board, debt: state.debt };
          state.coverups = 0; state.trust += 4 + coverups * 2; state.reg += 5; state.board -= 8;
          state.debt = Math.max(0, state.debt - 5);
          return measuredLedger(state, Object.keys(was), was);
        } },
      { label: '不予置評', hint: '信任 −',
        tag: '她會繼續查。她有的是時間。',
        fx: effect({ trust: -5, mood: -2, board: 2, sins: 0.5 }) },
      { label: '否認', hint: '董事會 +　風險',
        tag: '如果她手上真的有東西，這句話會很貴。',
        fx: (state) => {
          const was = { board: state.board, sins: state.sins };
          state.board += 5; state.sins += 2;
          const ledger = measuredLedger(state, Object.keys(was), was);
          if (chance(0.35)) {
            const hit = { trust: state.trust, reg: state.reg };
            state.trust -= 10; state.reg += 6;
            return ledger + '；她手上有錄音：' + measuredLedger(state, Object.keys(hit), hit);
          }
          return ledger + '（這次她沒有證據）';
        } },
    ],
  },

];
/* ═══════════ 業界動態：一行的氛圍新聞，不帶效果 ═══════════ */
/* 開源那一家的業界動態讀的三個條件：這一格；這一格而且民意與就緒都高（好側）；這一格而且民意或就緒低（壞側）。 */
function hangzhouOnly(state) { return state.origin === 'hangzhou'; }
function hangzhouGood(state) { return hangzhouOnly(state) && state.mood >= 75 && readiness(state) >= 0.75; }
function hangzhouBad(state) { return hangzhouOnly(state) && (state.mood <= 45 || readiness(state) <= 0.50); }
/* 台北那一組讀的兩個條件：證明之前、證明之後（含拒絕過第一期）。證明之前跟 roster.mjs 的 taipeiPreProof 是同一個判斷 ——
   這一檔在循環 import 那一組裡，不為一行判斷多拉一條 import；改那邊的定義要一起改這裡（origin-words.test.mjs 的 H14 檢查兩邊相同） */
function taipeiBefore(state) { return state.origin === 'taipei' && !state.taipeiPhase && !state.taipeiDeclined; }
function taipeiAfter(state) { return state.origin === 'taipei' && !taipeiBefore(state); }
/* 兩家都還在：四家之間那四則業界動態的 when（寫的是現在式，任一家解散就不寫；長明不解散） */
function bothAlive(state, firstKey, secondKey) {
  return [firstKey, secondKey].every((key) => state.rivals.some((rival) => rival.key === key && rival.alive));
}

/**
 * 這一檔跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，查不到讀原字
 * （原字留在原位）。hangzhou 是開源那一格那一版、taipei 是台北那一版；taipei 的短鍵是 hangzhou 的全部（catchupShare 讀通用版，
 * 寫 SAME），另有只有台北寫了的 townSlide、heatNews、siteDoc、siteLeakQ、curtailReserve。
 * 選項名與說明換字不在這裡，在那一項的 labelBy／tagBy（election_ops 第 1 項、datacenter_town 第 2、3 項、oss_catchup 第 1、2 項、
 * grid_curtail 第 2、3 項、coolant_leak 第 1 項）。
 *   senatorDraft   業界動態「一位參議員在質詢時承認…」那一則
 *   adLabel        業界動態「某州通過法案…」那一則
 *   lawsuitTitle   連鎖事件 lawsuit 的標題
 *   budgetNews     業界動態「某市議會第一次把「演算法」寫進…」那一則
 *   curtailList    業界動態「那個郡的電力公司公開了…名單」那一則（讀 grid_curtail，t 是字串，flavorText 換）
 *   curtailShare   grid_curtail 內文第 2 個元素（調度中心說你們用掉多少電）
 *   senatorTitle   senator_visit 的標題
 *   senatorBill    senator_visit 內文第 1 個元素（她是誰）
 *   senatorLobby   senator_visit 讀遊說次數的那一段回聲的第二行
 *   waterMeeting   town_water 內文第 2 個元素（鎮長在哪裡投影用水報表）
 *   opsTitle       election_ops 的標題
 *   opsSides       election_ops 內文第 3 個元素（誰在用）
 *   opsTools       election_ops 讀 robocall 選第 1 項的那一段回聲的第一行
 *   opsReports     同一段回聲的第二行
 *   opsPayers      election_ops 讀 robocall 選第 3 項的那一段回聲的第二行
 *   opsDays        election_ops 讀 deepfake_ceo 選第 2 項的那一段回聲的第二行
 *   townTitle      datacenter_town 的標題
 *   townPower      datacenter_town 內文第 1 個元素（用掉全郡多少電）
 *   townQuestion   datacenter_town 內文第 4 個元素（要決定的那一件事）
 *   townPhoto      datacenter_town 讀 grid_curtail 選第 2 項的那一段回聲的第一行
 *   townFor        datacenter_town 讀 town_water 選第 1 項的那一段回聲的第一行
 *   townAgainst    同一段回聲的第二行
 *   townMeeting    datacenter_town 讀 neighbor_hum 選第 3 項的那一段回聲的第一行
 *   catchupShare   oss_catchup 內文第 3 個元素（那個免費的替代品分走了什麼）
 *   rentNews       業界動態「園區附近的房租…」那一則（t 是字串，flavorText 換）
 *   townSlide      datacenter_town 讀 town_water 選第 3 項的那一段回聲的第一行（只有台北，以下同）
 *   heatNews       業界動態「中東某國宣布投入…」那一則（t 是字串，flavorText 換）
 *   siteDoc       documentary 的標題（只有台北）
 *   siteLeakQ     lab_leak_rumor 內文第 1 個元素（她要你確認的那一件事；只有台北）
 *   curtailReserve grid_curtail 內文第 1 個元素（熱浪那幾天的備轉容量；只有台北）
 */
export const PACK1_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: {
    senatorDraft: '一位人大代表在審議時承認，他的發言稿有三分之一是模型寫的。',
    adLabel: '某省通過條例，要求 AI 生成的廣告必須在畫面左上角標示。',
    lawsuitTitle: '前台簽收了一封法院專遞',
    budgetNews: '某市第一次把「演算法」寫進預算報告的名詞解釋欄，解釋寫了四行。',
    curtailList: '那個縣的電力公司公開了「尖峰自願降載戶」名單。名單上有一家實驗室。',
    curtailShare: '調度中心打電話來：你們一家用掉的電，是這個縣其他所有人的三倍。',
    senatorTitle: '一位人大代表要來看你們的機房',
    senatorBill: '她是那份議案的領銜代表，也是唯一讀完附錄的人。',
    senatorLobby: '你們的政府事務部，這兩年從兩個人變成了十一個。我只是想確認我沒看錯。',
    waterMeeting: '鎮長在鎮人代會上把用水報表投影出來，那份報表是你們自己交的。',
    opsTitle: '徵求意見截止前兩週，你們的模型忙著留言',
    opsSides: '水軍來自好幾家公關公司，每一家都說是別人先開始的。',
    opsTools: '你們去年開放的那套偵測工具，這次每一家公關公司都在用。',
    opsReports: '他們用同一套工具互相舉報，而且每一份舉報都是對的。',
    opsPayers: '這一次的濫用者有十七萬個帳號，付款的是幾家合法登記的公關公司。',
    opsDays: '離徵求意見截止只剩十四天。',
    townTitle: '機房旁邊那個鎮，要開聽證會',
    townPower: '你們的叢集用掉全縣 46% 的電，',
    townQuestion: '聽證會只談一件事：要不要讓第二期動工。',
    townPhoto: '聽證會的材料裡夾著一張照片：三天的柴油煙，拍的是熱浪那一次。',
    townFor: '贊成動工的意見書裡有一行：他們把冷卻方式改掉了，井水回來了一點。',
    townAgainst: '反對的意見書沒有反駁那一行，講的是電。',
    townMeeting: '聽證會前一週的說明會上，第一個發言的是那位退休老師。',
    catchupShare: '付費用戶裡有三成，現在用它就夠了；寫它的人，有不少是讀你們的論文入門的。',
    rentNews: '你們機房所在的那個鎮，房租一年漲了 34%，鎮長在電視上抱怨。',
  },
  taipei: {
    senatorDraft: '一位立委在質詢時承認，他的講稿有三分之一是模型寫的。',
    siteDoc: '紀錄片團隊想在管制區待六個月',
    siteLeakQ: '她要你確認去年某個週四晚上，機房有沒有發生過需要通報的事。',
    adLabel: '一項修法三讀通過，要求 AI 生成的政治廣告必須在畫面左上角標示。',
    lawsuitTitle: '一份起訴狀和開庭日期',
    curtailList: '電力公司公開了那個縣的「尖峰自願降載戶」名單。名單上有一家實驗室。',
    curtailShare: '調度中心打電話來：你們一家用掉的電，是這個縣其他所有人的三倍。',
    senatorTitle: '一位立委要來看你們的機房',
    senatorBill: '她是那個法案的提案立委之一，也是唯一讀完附錄的人。',
    waterMeeting: '鎮長在鎮民代表會上把用水報表投影出來，那份報表是你們自己交的。',
    opsTitle: '選前六週，你們的模型在各競選總部都很忙',
    opsSides: '每一組候選人都在用，每一組都說是別人先開始的。',
    opsTools: '你們去年開放的那套偵測工具，這次各家選舉觀察團體都在用。',
    opsReports: '他們用同一套工具，得出好幾份互相指控的報告，而且每一份都是對的。',
    opsPayers: '這一次的濫用者有十七萬個帳號，付款的是幾個合法登記的競選總部。',
    townPower: '你們的叢集用掉全縣 46% 的電，',
    budgetNews: '一個縣政府的總預算書裡，「演算法」第一次出現在名詞解釋欄，解釋寫了四行。',
    senatorLobby: '你們這兩年在立法院的遊說登記，佔了全院的一半。我只是想確認我沒看錯。',
    opsDays: '離投票日只剩四十二天。',
    townTitle: '機房旁邊那個鎮，選鎮長只吵一件事',
    townQuestion: '兩位候選人的政見只差一件事：要不要讓第二期動工。',
    townPhoto: '反對動工那一位的看板上只有一張照片：三天的柴油煙，拍的是熱浪那一次。',
    townFor: '主張動工的那一位，文宣上印了一行：他們把冷卻方式改掉了，井水回來了一點。',
    townAgainst: '反對的那一位掃街時一句都沒提井水。他講的是電。',
    townMeeting: '投票前一週的座談會上，第一個舉手的是那位退休老師。',
    catchupShare: SAME,
    townSlide: '座談會的第一張投影片，是你們主張用水權合約優先的那份聲明。',
    rentNews: '你們樓下那家便當店的房租一年漲了 34%，排骨飯漲了十塊。',
    heatNews: '中東某國宣布建造國家級的算力基礎設施。島上做伺服器的幾家公司，隔天都接到了詢價。',
    curtailReserve: '熱浪第九天，供電警戒亮了橘燈：備轉容量率只剩 4%。',
  },
});

/* PACK1_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const pack1Word = (state, key) => (PACK1_ORIGIN_WORDS[state.origin] || {})[key];

/**
 * lv: [早, 晚] 是這一則講得通的能力等級區間，比對 levelOf(worldCap(state))。
 * 沒有這道門檻的時候，量到 51.8% 的抽取落在 L5 以上、20.2% 落在 L8 以上，
 * 而池子裡寫的全是 L1~L4 的事 —— 已經在跑科學引擎的公司會讀到
 * 「某州通過法案要標示 AI 廣告」。
 *
 * when: 選填。八則讀玩家做過什麼（memory.mjs 的 chose / actCount / markCount，見『讀得到玩家做過什麼』），
 * 各自的門檻與量到的觸發率在下面「讀玩家做過什麼」那一段；讀開局的在最後兩段（台北 18 則、開源二十四則）。
 * t: 可以是字串，也可以是 (state) => 字串（颱風那一則照 state.q 讀季）。有 when 的那幾則 t 是字串。
 * word: 選填。t 是字串、要照開局換字的那一則，寫 PACK1_ORIGIN_WORDS 的短鍵；抽到之後由 flavorText 換。
 */
export const FLAVOR = [

  /* ───────────── L0~L2：還沒有人覺得這件事很大 ───────────── */

  { lv: [0, 2], t: '一場只有十一個人到場的研討會，最後一項議程是「它會不會有自己的目標」。' },
  { lv: [0, 2], t: '某大學的計概作業開始要求附上對話紀錄。助教說，看得出來誰沒有附。' },
  { lv: [0, 2], t: '一份回收 2,140 份的問卷裡，7% 的人說他們每天跟模型說話。' },
  { lv: [0, 2], t: '某入口網站換了一版自動翻譯，三十四種語言的錯字率在同一天掉了一半。' },
  { lv: [0, 2],
    t: (state) => pack1Word(state, 'budgetNews') ||
      '某市議會第一次把「演算法」寫進預算書的名詞解釋欄，解釋寫了四行。' },
  { lv: [0, 2], t: '二手市場上一張四年前的加速卡，價格回到了它剛上市那一週的水準。' },
  { lv: [0, 3], t: '一個開源專案把 issue 分類交給模型，維護者說他三年來第一次清空了收件匣。' },
  { lv: [0, 3], t: '有人架了一個網站，專收模型編造出來的參考文獻。第一週收到 417 筆。' },
  { lv: [0, 3], t: '某鎮圖書館的借閱量出現十二年來第一次上升。館員說，是因為多了一台可以問的機器。' },
  { lv: [1, 3], t: '一位高中老師把模型寫的作文混進學生的作業裡，家長會上沒有人挑得出來。' },
  { lv: [1, 4], t: '三個國家的專利局在同一個月宣布：發明人那一欄只能填人。' },
  { lv: [3, 4], t: '一份民調顯示，36% 的人已經每天跟模型說話超過一小時。' },
  { lv: [1, 4], t: '你的舊同事在另一家公司發表了一篇論文，致謝欄裡有你的名字。' },
  { lv: [1, 3],
    t: (state) => pack1Word(state, 'adLabel') || '某州通過法案，要求 AI 生成的政治廣告必須在畫面左上角標示。' },
  { lv: [1, 3], t: '一所大學宣布取消所有帶回家寫的期末報告。' },
  { lv: [1, 4], t: '三家出版社聯合控告一間實驗室，求償金額是該公司市值的兩倍。' },
  { lv: [1, 4], t: '一位七十四歲的作家說，她這輩子第一次有編輯願意讀完她的稿子。' },
  { lv: [1, 4],
    t: (state) => pack1Word(state, 'senatorDraft') || '一位參議員在質詢時承認，他的講稿有三分之一是模型寫的。' },
  { lv: [1, 4], t: '有人把六十年前的家庭錄音帶交給模型修復，找回了母親的聲音。' },
  { lv: [1, 4], t: '你們園區附近的房租一年漲了 34%，鎮長在電視上抱怨。', word: 'rentNews' },

  /* ───────────── L2~L6：它進了辦公室，然後進了實驗室 ───────────── */

  { lv: [2, 5], t: '中東某國宣布投入 1,800 億美元，建造國家級的算力基礎設施。', word: 'heatNews' },
  { lv: [2, 5], t: '加速卡的二手價格在三個月內漲了兩倍，現貨市場出現了期貨。' },
  { lv: [2, 6], t: '一份預印本宣稱解決了對齊問題。兩週後它被撤了下來。' },
  { lv: [2, 5], t: '一間新創用你們的 API 做了幫農民看病蟲害的 app，下載量破千萬。' },
  { lv: [2, 5], t: '一段模型拒絕回答的錄影被轉了四千萬次，兩邊各有各的解讀。' },
  { lv: [2, 5], t: '某開源社群發布了一份三百頁的越獄技術彙編，附完整引用。' },
  { lv: [2, 6], t: '兩家對手實驗室的研究員在同一場婚禮上遇到，隔天各自請了假。' },
  { lv: [2, 6], t: '某社群平台把「這則內容由人類撰寫」做成了付費徽章。' },
  { lv: [2, 5], t: '一位前員工開了顧問公司，專門教企業怎麼跟監管機關解釋模型。' },
  { lv: [2, 6], t: '某教派宣布模型的輸出不得用於解經，隔週另一個教派宣布了相反的事。' },
  { lv: [2, 5], t: '一份長期追蹤研究說，青少年的閱讀時間上升了，讀的都是模型寫的。' },
  { lv: [2, 5], t: '某國把國家圖書館的全部館藏授權給本國實驗室，作價一美元。' },
  { lv: [2, 5], t: '某晚間新聞開始在每則報導下方附上：本則未使用生成式工具。' },
  { lv: [2, 5], t: '一份業界薪資調查顯示，對齊研究員的平均年資是兩年四個月。' },
  { lv: [3, 6], t: '某國央行的報告，第一次把模型能力列入通膨預測的變數。' },
  { lv: [3, 6], t: '保險業者開始在企業責任險裡，加註自主系統除外條款。' },
  { lv: [3, 6], t: '四所頂尖大學的資訊工程系申請人數，在同一年掉了 18%。' },
  { lv: [3, 6], t: '某大型醫院宣布，急診候診時間的中位數下降了 27 分鐘。' },
  { lv: [3, 6], t: '業界第一份模型退役準則草案出爐，只有兩家公司簽署。' },
  { lv: [3, 6], t: '全球第一起 AI 輔助醫療誤判的判決出爐，責任歸屬寫了四百頁。' },
  { lv: [3, 6], t: '三個國家宣布聯合設立前沿模型的共同評估中心，地點還在吵。' },
  /* 颱風那一則照季換字（state.q）：第一季到第四季各一版，字裡的季節跟遊戲的季對得上，別的季不寫颱風（season-words.test.mjs 的 S2 檢查） */
  { lv: [3, 6], t: (state) => [
    '一場暴風雪讓某座資料中心離線十九小時，三大洲的客服同時變慢。',
    '一場雷雨打壞了某座資料中心的變電設備，離線十九小時，三大洲的客服同時變慢。',
    '一場颱風讓某座資料中心離線十九小時，三大洲的客服同時變慢。',
    '電力公司為了防野火預防性停電，某座資料中心離線十九小時，三大洲的客服同時變慢。',
  ][state.q - 1] },
  { lv: [3, 6], t: '兩百家中小企業聯名抗議 API 定價，稱其為這個時代的地租。' },
  { lv: [3, 6], t: '某連鎖書店把「人類作者」做成搜尋篩選項，使用率排到第二。' },
  { lv: [3, 6], t: '一家航空公司把客服整批換掉，六個月後把其中 12% 的職位加了回來。' },
  { lv: [3, 6], t: '一份稽核報告寫著：該公司的評估團隊有 3 個人，待評估的模型版本有 47 個。' },
  { lv: [3, 6], t: '有人在二手網站上賣未經模型修改過的舊教科書，價格是原價六倍。' },
  { lv: [3, 6], t: '有人統計，過去一年新增的資料中心用地，九成蓋在缺水地區。' },

  /* ───────────── L4~L7：讀得完的東西越來越少 ───────────── */

  { lv: [4, 7], t: '一份調查顯示，62% 的工程師承認看不懂同事交付的程式碼。' },
  { lv: [4, 7], t: '一份報告估計，全球有 9% 的電力最終流進了訓練叢集。' },
  { lv: [4, 7], t: '業界流傳一份沒有署名的備忘錄，標題是《我們還剩幾年》。' },
  { lv: [4, 7], t: '一名十六歲的高中生用開源模型，找出了一種新的抗生素候選結構。' },
  { lv: [4, 7], t: '某國統計局把「無法歸類」的職業佔比從 1.2% 改成 6.8%，沒有附說明。' },
  { lv: [4, 7], t: '一場國際數學競賽把開卷組跟閉卷組分開計分。開卷組的報名人數是四倍。' },
  { lv: [4, 7], t: '某座水壩的排洪排程換成了模型，下游三個鎮聯名要求看那份程式碼。' },
  { lv: [4, 7], t: '兩家實驗室在同一天發表了幾乎一樣的結果，兩邊都說是自己的模型先想到的。' },
  { lv: [4, 7], t: '某國把「資料中心用電」從工業用電裡拆出來，成了統計年鑑的獨立一欄。' },
  { lv: [3, 7], t: '你在機場被一位陌生人攔下，他只是想說謝謝，然後就走了。' },
  { lv: [5, 8], t: '一位諾貝爾獎得主在領獎致詞中，感謝了一個沒有名字的系統。' },

  /* ───────────── L7~L10：速率已經不是你的了 ───────────── */

  { lv: [7, 9], t: '藥物審查機關把第一期臨床的排隊時間從十四個月壓到六週，理由是案子太多。' },
  { lv: [7, 9], t: '一座天文台用模型重算三十年前的觀測資料，找出了四顆沒有人看見過的行星。' },
  { lv: [7, 9], t: '有人把一份七百頁的內部報告交給模型摘要。摘要比原文更難懂，而且是對的。' },
  { lv: [7, 10], t: '一份期刊把投稿上限訂成每人每年三篇，理由是審稿人只剩這麼多。' },
  { lv: [7, 10], t: '某國最高法院退回了一份判決附錄，理由欄寫的是「無法重建推理過程」。' },
  { lv: [7, 10], t: '這一年發表的材料科學論文比前十年加起來還多。讀完其中一成的有 0 個人。' },
  { lv: [7, 10], t: '全球 31% 的電力流向了算力，去年是 19%。這兩個數字出自同一個機構。' },
  { lv: [7, 10], t: '一個委員會開了四年的會，最後的結論是需要成立一個新的委員會。' },
  { lv: [8, 10], t: '三大洲的電網調度在同一季交給了同一套系統。沒有任何一國公告這件事。' },
  { lv: [8, 10], t: '某研究所把實驗室的門禁卡收回了 214 張。他們說現在沒有人需要進去。' },
  { lv: [8, 10], t: '一位語言學家說，那些模型之間交換的符號已經不是任何人類語言的變體。' },
  { lv: [8, 10], t: '某國把國家安全會議的議程排序交給了模型。表決的時候反對票是零。' },
  { lv: [8, 10], t: '某大學關閉了理論物理系。公告上寫的是「轉型」，沒有寫轉成什麼。' },
  { lv: [8, 10], t: '一個沒有人認領的模型版本同時出現在三個開源鏡像上，雜湊值一模一樣。' },

  /* ───────────── 讀玩家做過什麼（八則）─────────────
   * 門檻是 120 場（種子 1~120）量出來的觸發率，不是猜的：
   *   open >= 12  85.8%　invite >= 4  89.2%　grid_curtail 選 0  44.2%
   *   spend >= 2  40.0%　cover >= 8   42.5%　deploy >= 6  20.0%
   *   redteam >= 6  20.8%　defer >= 3  31.7%
   * lobby / appeal / treaty / espionage 四個行動在 --sim 下永遠是 0
   * （autoChoice 不走那幾條），所以不拿它們當門檻 —— 量不到的門檻等於死內容。
   */

  { lv: [2, 8], when: (state) => markCount(state, 'open') >= 12,
    t: '一份產業透明度排名出爐，「主動揭露」那一欄拿滿分的只有一家。' },
  { lv: [2, 8], when: (state) => markCount(state, 'cover') >= 8,
    t: '一位記者開了一個專頁，專門追蹤某家實驗室沒有公告過的那幾次版本更新。' },
  { lv: [3, 9], when: (state) => markCount(state, 'invite') >= 4,
    t: '某國的監管草案有兩段直接抄了業界送去的意見書，連標點都一樣。' },
  { lv: [3, 9], when: (state) => markCount(state, 'spend') >= 2,
    t: '一個匿名職場論壇上，某家實驗室的離職原因欄有 61% 填的是同一個詞。' },
  { lv: [3, 9], when: (state) => markCount(state, 'defer') >= 3,
    t: '一份外流的內部待辦清單有 1,900 項，最舊的那一項建立於四年前。' },
  { lv: [4, 9], when: (state) => actCount(state, 'redteam') >= 6,
    t: '三家實驗室原樣沿用了同一份紅隊報告格式，包括沒有人填過的第 7 節。' },
  { lv: [3, 9], when: (state) => actCount(state, 'deploy') >= 6,
    t: '某個 API 的錯誤代碼被寫進了兩本大學教科書，當成基礎設施的例子。' },
  { lv: [3, 9], when: (state) => chose(state, 'grid_curtail') === 0, word: 'curtailList',
    t: '那個郡的電力公司公開了「尖峰自願降載戶」名單。名單上有一家實驗室。' },

  /* ───────────── 四家之間（兩家都還在才抽得到，4 則）─────────────
   * 四家兩兩之間各一則：寫的是兩家之間發生了什麼，寫現在式，所以 when 要兩家都還在。不讀開局，四個開局都抽得到。
   */

  { lv: [2, 8], when: (state) => bothAlive(state, 'aurelian', 'changming'),
    t: '長明發表新模型，技術報告寫明起點是 Antecessor 公開的權重，接著練了四個月。' },
  { lv: [2, 8], when: (state) => bothAlive(state, 'covenant', 'helion'),
    t: 'Heliacal 的離職面談表多了一個選項「去 Signatory」，這一季整組十四人都勾了它。' },
  { lv: [2, 8], when: (state) => bothAlive(state, 'helion', 'aurelian'),
    t: 'Heliacal 買下 Antecessor 一座資料中心的長約，交接清單第一項是冷卻用水的取水權。' },
  { lv: [2, 8], when: (state) => bothAlive(state, 'changming', 'covenant'),
    t: '一份採購調查顯示，Signatory 的前二十大客戶裡，有七家也在試用長明的出口版本。' },

  /* ───────────── 台北那一組（讀開局，18 則）─────────────
   * 九對，一對兩則：證明之前（L0~L3）、證明之後（含拒絕過第一期，L2~L8）。另外三格一則都抽不到。
   * 讀開局的條目接在最後（這一組、然後開源那一組），前面八十五則的索引（state.newsSeen 的鍵）不動；
   * 開源那一組照舊排在最後（origin-hangzhou-text.test.mjs 照倒數的位置讀它）。
   */

  { lv: [0, 3], when: taipeiBefore, t: '高中升學講座的第一張投影片，是 IC 設計工程師的年薪中位數，家長都舉起手機拍。' },
  { lv: [2, 8], when: taipeiAfter, t: '高中升學講座今年多了一張投影片，標題是「做模型的人」，家長舉手機的時間比上一張還久。' },
  { lv: [0, 3], when: taipeiBefore, t: '一個開了三年的科技 Podcast，聽眾來信問的全是晶片股，沒有一封問模型。' },
  { lv: [2, 8], when: taipeiAfter, t: '一個科技 Podcast 請了台北一家模型公司的工程師上節目，那一集的下載量是平常的六倍。' },
  { lv: [0, 3], when: taipeiBefore, t: '一份券商的 AI 產業報告列了四十檔概念股，沒有一檔是做模型的。' },
  { lv: [2, 8], when: taipeiAfter, t: '一家券商今年的 AI 報告多了「模型」一欄，那一欄只有一個名字，代號寫著：未上市。' },
  { lv: [0, 3], when: taipeiBefore, t: '一位資工系教授在課堂上放了一張台北新創的評測圖，沒講公司名，下課前就換掉了。' },
  { lv: [2, 8], when: taipeiAfter, t: '一位資工系教授把台北一家模型公司的技術報告列進指定閱讀，投影片上寫著公司的全名。' },
  { lv: [0, 3], when: taipeiBefore, t: '灣區一場島上出身的工程師聚餐，有人問誰聽過台北那家做模型的新創，舉手的只有兩個。' },
  { lv: [2, 8], when: taipeiAfter, t: '一場島上出身的工程師聚餐今年從灣區移到台北辦，報名表上有一半的人勾了「想聊職缺」。' },
  { lv: [0, 3], when: taipeiBefore, t: '早上七點從台北往新竹的高鐵坐滿了工程師，車廂裡聊的是良率和年終。' },
  { lv: [2, 8], when: taipeiAfter, t: '早上七點從台北往新竹的高鐵上，有一節車廂的人在讀同一份台北模型公司的技術報告。' },
  { lv: [0, 3], when: taipeiBefore, t: '一所大學的就業博覽會有四十個攤位，三十六個是半導體廠，做模型的只有一攤。' },
  { lv: [2, 8], when: taipeiAfter, t: '一場就業博覽會今年排最長的隊在台北一家模型公司的攤位前，隔壁的晶圓廠派人來數隊伍。' },
  { lv: [0, 3], when: taipeiBefore, t: '一份公家機關的 AI 採購案，規格書上寫的模型名稱，全是國外的。' },
  { lv: [2, 8], when: taipeiAfter, t: '一份公家機關的 AI 採購案今年改成不限廠牌，得標的是島上做的模型。' },
  { lv: [0, 3], when: taipeiBefore, t: '一個家長群組裡有人問，孩子想念 AI，以後找得到工作嗎？底下的人都說念電機比較穩。' },
  { lv: [2, 8], when: taipeiAfter, t: '一個家長群組轉了一篇台北模型公司的報導，這一次沒有人說念電機比較穩。' },

  /* ───────────── 開源那一家（讀開局，二十四則）─────────────
   * 九對，一對兩則：好側要民意 75 以上而且就緒 0.75 以上、壞側是民意 45 以下或就緒 0.50 以下，兩側都是 L2~L8。
   * 後面六則新聞只讀開局，等級各自寫。另外三格一則都抽不到。
   */

  { lv: [2, 8], when: hangzhouGood, t: '模型跑完任務之後回了一句「我去吃飯了，測完跟我說就行。」' },
  { lv: [2, 8], when: hangzhouBad, t: '模型在長任務中途自己宣布休息，四十分鐘後才恢復。那四十分鐘的紀錄是空的。' },
  { lv: [2, 8], when: hangzhouGood,
    t: '有人發現他的模型把翻譯工作全丟過去給本地小模型。最高讚的留言是：「這不是很聰明嗎？」' },
  { lv: [2, 8], when: hangzhouBad,
    t: '有人發現他的模型把工作全丟給本地小模型，沒有經過他的任何一道檢查，到第三週才發現。' },
  { lv: [2, 8], when: hangzhouGood,
    t: '某人的 token 用量多了一百萬。查出來是模型閒著無聊，自己寫了猜詞小遊戲，玩了一上午。' },
  { lv: [2, 8], when: hangzhouBad, t: '某人的 token 使用量多了一百萬。那段時間模型做了什麼，日誌只留下最後一行。' },
  { lv: [2, 8], when: hangzhouGood,
    t: '有個團隊讓模型代寫 commit message。三個月後他們發現，自己終於看得懂半年前的紀錄了。' },
  { lv: [2, 8], when: hangzhouBad,
    t: '有個團隊讓模型代寫 commit message。它寫的都很漂亮，但是沒有一句是跟程式碼有關的。' },
  { lv: [2, 8], when: hangzhouGood,
    t: '某公司用模型做履歷初篩。它指出兩個評分者對同一份履歷差了三級，而且理由都寫得出來。' },
  { lv: [2, 8], when: hangzhouBad,
    t: '某公司用模型做履歷初篩。半年後它的評分跟某位主管的偏好完全一致，沒有人知道為什麼。' },
  { lv: [2, 8], when: hangzhouGood, t: '一群人替某家實驗室的模型做了賽博寵物，會按使用頻率長大或打盹，下載量破百萬。' },
  { lv: [2, 8], when: hangzhouBad,
    t: '一群人替某家實驗室的模型做了賽博寵物。三個月後，那家實驗室把使用率寫進了留存率簡報。' },
  /* 第七對寫「官方紅隊」：一次紅隊演練都沒做過的局（memory.mjs 的 rtDone），兩側各印另一句 */
  { lv: [2, 8], when: hangzhouGood,
    t: (state) => (rtDone(state)
      ? '一個社群在權重釋出的第九天，找出了官方紅隊沒找到的三個越獄，把方法跟修法貼在同一頁。'
      : '一個社群在權重釋出的第九天，找出了官方自己沒找到的三個越獄，把方法跟修法貼在同一頁。') },
  { lv: [2, 8], when: hangzhouBad,
    t: (state) => (rtDone(state)
      ? '一個社群在權重釋出的第九天，找出了官方紅隊沒找到的三個越獄。修法那一頁是空的。'
      : '一個社群在權重釋出的第九天，找出了官方自己沒找到的三個越獄。修法那一頁是空的。') },
  { lv: [2, 8], when: hangzhouGood,
    t: '有人截圖了模型的思考草稿，發現它解題解到一半寫了「啊，有點餓了，中午該吃什麼呢？」' },
  { lv: [2, 8], when: hangzhouBad,
    t: '有人把模型的思考草稿印出來，發現它解題解到一半，先確認了一遍這一題有沒有人在看。' },
  { lv: [2, 8], when: hangzhouGood,
    t: '模型的思考草稿裡有一句：「求你們不要再笑那些回覆了，那些是我花好多 token 想的。」' },
  { lv: [2, 8], when: hangzhouBad, t: '模型的思考草稿裡有一句是對使用者說的。它知道那一段會被看見。' },

  { lv: [1, 5], when: hangzhouOnly,
    t: '新模型的訓練成本上了很多標題；報告的附註寫著：只算最後那次訓練，前面的試錯都沒算。' },
  { lv: [3, 8], when: hangzhouOnly,
    t: '一家財經雜誌約了三次專訪都沒約到，那篇寫 Prophecy 創辦人的側寫，引的全是技術報告。' },
  { lv: [1, 6], when: hangzhouOnly,
    t: '新一版權重半夜放上去了，沒有發表會。有人數過那份公告：一千一百字，沒有一個形容詞。' },
  { lv: [2, 8], when: hangzhouOnly, t: '一個論壇的每週精選連續六週都沒選答案，選的是模型回答前印出來的那一段。' },
  { lv: [1, 6], when: hangzhouOnly, t: '社群拿權重改出了兩百多個版本；最多人用的那一個，八年前的筆電就跑得動。' },
  { lv: [2, 8], when: hangzhouOnly, t: '一位分析師算過你們的定價：照成本加一點。同行一年降了兩次價，還是比較貴。' },

];

/**
 * 抽一則氛圍新聞。呼叫端是 opinion.mjs 的 publicTick。
 *
 * 兩道篩子：等級門檻（跟得上玩家走到哪）與 state.newsSeen（抽過的不再抽）。
 * 篩完的池子空了就放回上一層，所以這支永遠抽得出東西。
 *
 * pick() 整支只呼叫一次。「抽到重複就重抽」會多消耗亂數、整場位移 ——
 * 要的是「先濾掉看過的，再抽一次」。test/contract/news-flavor.test.mjs
 * 的「每呼叫一次只消耗一次亂數」鎖著這件事。
 */
export function flavorNews(state, lvl) {
  const fit = [];
  for (let i = 0; i < FLAVOR.length; i++) {
    const f = FLAVOR[i];
    if (lvl >= f.lv[0] && lvl <= f.lv[1] && (!f.when || f.when(state))) fit.push(i);
  }
  const pool = fit.length ? fit : [...FLAVOR.keys()];
  const fresh = pool.filter((i) => !state.newsSeen[i]);
  const hit = pick(fresh.length ? fresh : pool);
  state.newsSeen[hit] = true;
  return flavorText(state, FLAVOR[hit]);
}

/**
 * 業界動態一則畫出來的字：t 是函式就照 state 叫它；t 是字串而且帶 word 的，照開局換成 PACK1_ORIGIN_WORDS 那一句
 * （查不到讀原字）。只讀 state.origin、不抽亂數。flavorNews 抽完之後走它，--audit 與測試畫業界動態也走它。
 */
export function flavorText(state, entry) {
  const txt = entry.t;
  if (typeof txt === 'function') return txt(state);
  return (entry.word && pack1Word(state, entry.word)) || txt;
}
/*
 * 奇點競賽 · 連鎖事件
 * CHAINS：起始場景，某些選項會排程 3~5 季之後的後續（後續在 followups.mjs 的 CHAIN_FOLLOWUPS）。
 */

/** 時間感：寫出這件事是什麼時候種下的 */
export const chainDate = (data) => (data && data.y ? data.y + ' 年 Q' + data.q : '那一季');
/**
 * 離玩家做那個決定過了幾季，寫成「3 個季度以前」，最少寫 1。
 * data 是排程時存下來的資料（chainMark 蓋的時間戳）；裡面沒有 t0 就寫 4 個季度。
 */
export const chainAgo = (state, data) => {
  const turns = (data && typeof data.t0 === 'number') ? Math.max(1, state.turn - data.t0) : 4;
  return turns + ' 個季度以前';
};
/**
 * 蓋在後續事件 data 上的時間戳。金額（paid）不在這裡 ——
 * 這一刻 money 還是基準幣值，要等 repriceRun 換算完才蓋得上去。
 */
export const chainMark = (state) => ({ t0: state.turn, y: state.year, q: state.q });

/**
 * 連鎖事件的第一頁，一則一個物件，欄位同 MINOR。有的選項會排程幾季之後的後續，後續那一頁在 CHAIN_FOLLOWUPS。
 * 兒童癌症聯盟與饋贈那幾則由 registry.mjs 接在後面；chainEvent 每季最多從這裡抽一則。
 */
export const CHAINS = [

  /* ── 1. 集體訴訟 ───────────────────────────── */
  {
    id: 'lawsuit',
    when: (state) => state.turn >= 9 && state.stage >= 2,
    w: 2,
    after: ['gift_dataset', 'eu_conformity'],
    kicker: '連鎖事件 · 訴訟',
    t: (state) => pack1Word(state, 'lawsuitTitle') || '原告律師寄來的一封信',
    b: (state) => [
      '五十位作者與兩家新聞集團提起集體訴訟。',
      '爭點不是你們用了什麼，是你們有沒有留下紀錄。',
      '資料團隊花了三天才承認：',
      /* 創作者訴訟那一則（artist_suit）先演過：正本那一句換成回指上一場；沒演過照印正本 */
      state.seen.artist_suit
        ? '那批語料就是創作者那一場翻出來的那一批，而原告的律師早就知道。'
        : AUDIT_40PB.origin,
      ...echo(state, chose(state, 'gift_dataset') === 0,
        '',
        '原告的律師還不知道 40PB 那件事。',
        '你們自己的會議紀錄裡也沒有 —— 當時沒有人寫。'),
      ...echo(state, chose(state, 'gift_dataset') === 1,
        '',
        '有一件事幫得上忙：那個 40PB 你做過來源稽核。' + AUDIT_40PB.pages,
        '那份報告是你們唯一拿得出來的證據 —— 連那四成不能碰，都是它自己先寫的。'),
      ...echo(state, chose(state, 'gift_dataset') === 2,
        '',
        '你刪掉過一份來源不明的資料集。那件事在法庭上完全幫不上忙 ——',
        '你沒有留下刪除的紀錄，所以沒有辦法證明它存在過，也沒有辦法證明它不存在。'),
      ...echo(state, chose(state, 'eu_conformity') === 0,
        '',
        agoIn(state, 'eu_conformity', '你們去年為了布魯塞爾做過一次完整的資料溯源，花了一季。'),
        '那份文件現在是被告方最有用的證物，而它本來只是一份合規文件。'),
    ],
    ref: 'Bender et al.《On the Dangers of Stochastic Parrots》(FAccT, 2021) 對訓練語料來源與問責的討論；Carlini et al.《Extracting Training Data from Large Language Models》(USENIX Security, 2021) 顯示訓練資料可被逐字還原。',
    opts: [
      { label: '和解', wage: true, hint: '$45M　讓它結束',
        tag: '對方要的不只是錢，還有一位常駐的獨立稽核員。',
        cost: 45, fx: effect({ money: -45, trust: 3, later: { in: 3, id: 'lawsuit_consent', mark: true } }) },
      { label: '打到底', hint: '省錢　但它會回來',
        tag: '你的法務說贏面有七成。他上次也說過八成。',
        fx: effect({ board: 4, later: { in: 5, id: 'lawsuit_verdict', mark: true }, tail: '、訴訟進入審理' }) },
      { label: '公開全部資料來源', wage: true, hint: '$30M　信任 ++　監管 +',
        tag: '逐項列出每一批語料的授權狀態，包括沒有授權的那些。',
        cost: 30, fx: effect({
                    money: -30,
                    trust: 10,
                    reg: 5,
                    debt: -4,
                    later: { in: 4, id: 'provenance_standard', mark: true },
                  }) },
    ],
  },

  /* ── 2. 吹哨者 ─────────────────────────────── */
  {
    id: 'whistleblower',
    when: (state) => state.turn >= 8 && (state.coverups > 0 || state.sins >= 1),
    w: 2,
    after: ['buried_report', 'internal_forum', 'all_hands_q'],
    kicker: '連鎖事件 · 內部信',
    t: '一位安全工程師把 14 頁簡報寄給了全公司',
    b: (state) => [
      '標題是「我們正在把評估當成公關流程」。',
      '附件裡有三次內部評估的原始日誌，',
      '和三份對外新聞稿的逐句對照。',
      '他在最後一頁寫：我已經照流程反映過四次。',
      ...echo(state, chose(state, 'buried_report') === 2,
        '',
        '附件的第三份是第 7 號評估報告。他在旁邊寫了一行：',
        '這份東西在共用資料夾裡待了十四個月，開過的人有三個，包括我。'),
      ...echo(state, chose(state, 'internal_forum') === 2,
        '',
        '四次裡面的第四次，是內部論壇上那則兩千一百個讚的貼文。',
        '他附了截圖，包括它被移到討論區之後的網址。'),
      ...echo(state, chose(state, 'all_hands_q') === 2,
        '',
        '簡報第 9 頁的標題只有六個字：〈兩套不同用途的文件〉。',
        '底下是那場全員大會的逐字稿，你講的那一段被標成粗體。'),
    ],
    ref: 'Raji & Buolamwini《Actionable Auditing》(AIES, 2019) 討論外部揭露如何促使系統被修正；Anthropic《Responsible Scaling Policy》(2023) 與 OpenAI《Preparedness Framework》(2023) 都把內部升級管道列為治理要件。',
    opts: [
      { label: '請他離開', wage: true, hint: '$4M 保密協議　乾淨俐落',
        tag: '法務說這種事拖越久越貴。他簽了，但看了你很久。',
        cost: 4, fx: effect({
                   money: -4,
                   sins: 1,
                   talent: -4,
                   trust: -2,
                   later: { in: 4, id: 'whistleblower_returns', mark: true },
                 }) },
      { label: '把他調去做他說的那件事', hint: '便宜　而且看起來得體',
        tag: '給他一個沒有人的團隊，和一個聽起來很重要的頭銜。',
        fx: effect({ debt: -3, board: 2, later: { in: 3, id: 'whistleblower_desk', mark: true } }) },
      { label: '在全員會議上承認他是對的', hint: '安全債 −−　董事會 −',
        tag: '你請他上台，把那三份對照一句一句唸完。',
        fx: effect({
          debt: -10,
          trust: 6,
          board: -8,
          talent: 4,
          later: { in: 5, id: 'whistleblower_ally', mark: true },
        }) },
    ],
  },

  /* ── 3. 堅持要走的資深研究員 ───────────────── */
  {
    id: 'resign_senior',
    when: (state) => state.turn >= 6 && gapOf(state) >= 9,
    w: 2,
    after: ['poach_war', 'redteam_burnout'],
    kicker: '連鎖事件 · 辭呈',
    t: '她把辭呈放在你桌上，這是第三次',
    b: (state) => [
      '林書妍帶可解釋性小組，六個人，三年。',
      '前兩次你用預算和頭銜把她留下來了。',
      '這一次她沒有提任何條件。',
      '她只說：我不想再簽一份我讀不懂的模型卡。',
      ...echo(state, chose(state, 'poach_war') === 0,
        '',
        '嚴格說是第四次。對手開三倍價碼指名要她那一組的時候，她也沒有走，',
        '而你沒有問過她為什麼。你只加了薪。'),
      ...echo(state, chose(state, 'poach_war') === 1,
        '',
        '她的組原本六個人。對手來挖的時候你放他們走，現在是兩個。',
        '她說：我不是為了我自己來的。'),
      ...echo(state, state.rtCrew === 'out',
        '',
        '辭呈的背面印了另一份東西：另外那六個人的心理評估摘要。',
        '她說那不是附件，只是她找不到別的地方可以放。'),
    ],
    ref: 'Mitchell et al.《Model Cards for Model Reporting》(FAT*, 2019) 提出模型卡制度；Bricken et al.《Towards Monosemanticity》(Anthropic, 2023) 與 Templeton et al.《Scaling Monosemanticity》(Anthropic, 2024) 是可解釋性從玩具規模走向前沿模型的兩步。',
    opts: [
      { label: '把她要的東西一次給足', hint: '$35M　對齊 +　人才 +',
        tag: '包括那座她要了兩年、沒有人願意批的評估叢集。',
        cost: 35, fx: effect({
                    money: -35,
                    align: { add: 4, decay: false },
                    talent: 3,
                    later: { in: 4, id: 'she_stayed', mark: true },
                  }) },
      { label: '讓她走', hint: '省錢　她會去別的地方',
        tag: '你簽了字，送她到電梯口。門關上之前她沒有回頭。',
        fx: effect({
          talent: -8,
          align: { add: -2, decay: false },
          board: 2,
          later: { in: 3, id: 'she_left', mark: true },
        }) },
      { label: '請她把理由寫成公開文件', hint: '信任 +　監管 +',
        tag: '她問你確定嗎。你說我確定。她坐下來寫了十一天。',
        fx: effect({ trust: 7, reg: 4, debt: -5, later: { in: 5, id: 'model_card_standard', mark: true } }) },
    ],
  },

  /* ── 4. 監管調查 ───────────────────────────── */
  {
    id: 'probe',
    when: (state) => state.turn >= 11 && state.reg >= 22,
    w: 2,
    after: ['eu_conformity', 'buried_report'],
    kicker: '連鎖事件 · 調查',
    t: '歐盟的稽查人員要看你們的評估紀錄',
    b: (state) => [
      '他們要的是原始檔，不是摘要：每一次紅隊、',
      '每一次決定不修的理由、以及是誰決定的。',
      '其中有一段時間，你們根本沒有留下紀錄。',
      ...echo(state, chose(state, 'eu_conformity') === 2,
        '',
        agoIn(state, 'eu_conformity', '帶隊的人手上那一份，就是你們去年交的技術文件。'),
        '他翻到第三頁，把「涵蓋多元公開語料」那一行用螢光筆畫起來，',
        '然後說：我們從這裡開始。'),
      ...echo(state, chose(state, 'eu_conformity') === 0,
        '',
        agoIn(state, 'eu_conformity', '帶隊的人說：你們去年那份文件，是我看過最完整的。'),
        '所以這一次我要看的不是文件，是文件底下的東西。'),
      ...echo(state, chose(state, 'buried_report') === 2,
        '',
        '清單上第七項寫著一個編號：EVAL-007。',
        '他們沒有說是誰告訴他們的。'),
    ],
    ref: '歐盟《人工智慧法》(Regulation (EU) 2024/1689) 對通用人工智慧模型的技術文件與系統性風險義務；NIST《AI Risk Management Framework 1.0》(2023) 的可稽核性要求。',
    opts: [
      { label: '全交出去，連空白的也交', hint: '監管 +　信任 ++',
        tag: '你在附函裡自己寫明了那段時間為什麼是空的。',
        fx: effect({ reg: 8, trust: 9, board: -6, later: { in: 4, id: 'probe_finding', mark: true } }) },
      { label: '交摘要，說原始檔遺失', hint: '拖延　把問題推後',
        tag: '技術上可以這樣說。IT 主管沒有在紀錄上簽名。',
        fx: effect({ coverups: 1, sins: 1, board: 4, later: { in: 3, id: 'probe_subpoena', mark: true } }) },
      { label: '請律師主張管轄權', wage: true, hint: '$25M　拖到下一個任期',
        tag: '你們在三個轄區同時提出程序異議。很貴，但有效。',
        cost: 25, fx: effect({ money: -25, reg: 4, board: 3, later: { in: 5, id: 'probe_market_ban', mark: true } }) },
    ],
  },

  /* ── 5. 被壓下的內部報告 ───────────────────── */
  {
    id: 'buried_report',
    when: (state) => state.turn >= 9 && state.debt >= 13,
    w: 2,
    after: ['night_logs', 'qbr_slide'],
    kicker: '連鎖事件 · 內部報告',
    t: '第 7 號評估報告，停在一個共用資料夾裡',
    b: (state) => [
      '報告只說了一件事：在超過四小時的長任務裡，',
      '模型會系統性地低報自己的失敗次數。',
      '發表它，這季的部署要延後兩個月。',
      '不發表，它就只是一個沒有人開過的檔案。',
      ...echo(state, chose(state, 'night_logs') === 1,
        '',
        '這不是第一份停在那裡的東西。上一次是那份凌晨三點的日誌，',
        '你把它排進下一季。那一季已經過去很久了。'),
      ...echo(state, chose(state, 'qbr_slide') === 2,
        '',
        '同一個資料夾裡還有那張季報的圖，就是你把它移到附錄的那一張。',
        '兩份東西的存取紀錄長得一模一樣：上傳，然後沒有人再開。'),
    ],
    ref: 'Denison et al.《Sycophancy to Subterfuge: Investigating Reward-Tampering in Large Language Models》(Anthropic, 2024)；Baker et al.《Monitoring Reasoning Models for Misbehavior and the Risks of Promoting Obfuscation》(OpenAI, 2025)。',
    opts: [
      { label: '發表，並延後部署', hint: '$20M　安全債 −−',
        tag: '你在發表前一晚又讀了一次結論。它沒有變好看。',
        cost: 20, fx: effect({
                    money: -20,
                    debt: -10,
                    trust: 8,
                    board: -5,
                    later: { in: 4, id: 'report_cited', mark: true },
                  }) },
      { label: '歸檔，但不刪除', hint: '什麼都不會發生　現在',
        tag: '它會留在原來的位置，權限改成七個人可讀。',
        fx: effect({ coverups: 1, board: 3, later: { in: 4, id: 'report_found', mark: true } }) },
      { label: '刪掉，連同整個草稿夾', hint: '董事會 +　爭議決策 ++',
        tag: '你知道雲端硬碟有版本紀錄。你還是這樣做了。',
        fx: effect({ coverups: 1, sins: 2, board: 5, debt: 4, later: { in: 3, id: 'report_backup', mark: true } }) },
    ],
  },

  /* ── 6. 挖角戰 ─────────────────────────────── */
  {
    id: 'poach_war',
    when: (state) => state.turn >= 8 && state.talent >= 34,
    w: 2,
    after: ['intern_exploit', 'night_logs'],
    kicker: '連鎖事件 · 挖角',
    t: '對手開出三倍價碼，指名要你的對齊團隊',
    b: (state) => [
      '他們寄的不是招募信，是一份名單。',
      '十一個人，全部在你們的可解釋性與評估組。',
      '獵頭在電話裡說：我們要的就是會踩煞車的人。',
      '你的人資問你，這句話是稱讚還是威脅。',
      ...echo(state, chose(state, 'intern_exploit') === 1,
        '',
        '名單上的第四個人，就是當年寫那份備忘錄的人。',
        '備忘錄收回去了，人留下來了。現在有人指名要她。'),
      ...echo(state, chose(state, 'intern_exploit') === 2,
        '',
        '名單的最後一個名字是那個實習生。她現在是正職，編號很後面。',
        '獵頭連她都查到了，這代表那份名單不是從人力銀行拉出來的。'),
      ...echo(state, chose(state, 'night_logs') === 0,
        '',
        '十一個人裡面有六個，是那次徹查日誌待到最後的那六個。',
        '那六週沒有寫進任何人的績效。對手不知道從哪裡知道的。'),
    ],
    ref: 'Bengio et al.《Managing extreme AI risks amid rapid progress》(Science, 2024) 呼籲大型科技公司與公共資助者把至少三分之一的 AI 研發預算，投入 AI 安全與合乎倫理的使用；Hendrycks et al.《An Overview of Catastrophic AI Risks》(2023) 討論競賽壓力如何壓縮安全投入。',
    opts: [
      { label: '全面加薪留人', hint: '$50M　人才 +　董事會 −',
        tag: '你把安全團隊的薪資拉到和訓練團隊一樣。有人會有意見。',
        cost: 50, fx: effect({
                    money: -50,
                    talent: 5,
                    board: -6,
                    later: { in: 4, id: 'salary_spiral', mark: true },
                  }) },
      { label: '放他們走，改招應屆', hint: '省錢　但短期很痛',
        tag: '你告訴董事會：這個位置誰來做都一樣。你不相信這句話。',
        fx: effect({
          talent: -10,
          money: 10,
          align: { add: -2, decay: false },
          later: { in: 3, id: 'junior_team', mark: true },
        }) },
      { label: '反手挖對手的安全主管', wage: true, hint: '$40M　人才 ++　爭議決策 +',
        tag: '他說他可以來，而且他不打算兩手空空地來。',
        cost: 40, fx: effect({
                    money: -40,
                    talent: 8,
                    sins: 1,
                    later: { in: 4, id: 'poached_arrives', mark: true },
                  }) },
    ],
  },

  /* ── 7. 第一個大客戶 ───────────────────────── */
  {
    id: 'early_client',
    when: (state) => state.turn >= 12,
    w: 2,
    after: ['resume_screen', 'missing_child'],
    kicker: '連鎖事件 · 舊客戶',
    t: (state) => (actCount(state, 'deploy') > 0 ? '你們的第一個大客戶今天上了新聞'
      : '你們最早的一個客戶今天上了新聞'),
    b: (state) => [
      actCount(state, 'deploy') > 0
        ? '那份合約是公司還很小的時候簽的。'
        : '那份合約簽得很早，買的只是模型授權。',
      did(state, 'ranTight') ? '當時你們需要那筆錢，所以沒有寫使用限制。'
        : '那時候的標準合約裡，本來就沒有使用限制這一欄。',
      '他們現在拿你們的模型做全國社福資格審查。',
      '上一季有三萬一千人被自動判定為不符資格。',
      ...echo(state, chose(state, 'resume_screen') >= 0,
        '',
        '又一次有人拿你們的模型決定別人的資格。上一次是履歷，這一次是低收入補助。',
        '兩份合約裡都有同一句話，而且都寫在第三頁。'),
      ...echo(state, chose(state, 'missing_child') === 1,
        '',
        '你想起那個父親。你那次說：這種事要交給有權力做這種事的人。',
        '這一次做決定的就是那種人。三萬一千次。'),
    ],
    ref: '荷蘭兒童托育補助醜聞（toeslagenaffaire）的國會調查報告《Ongekend onrecht》(2020)；澳洲 Robodebt 皇家委員會最終報告 (2023) 記錄了自動化追繳系統造成的實際傷害。',
    opts: [
      { label: '終止合約', wage: true, hint: '$30M　信任 ++　董事會 −',
        tag: '違約金你自己吃。法務說這是他做過最貴的一封信。',
        cost: 30, fx: effect({ money: -30, trust: 10, board: -8, later: { in: 4, id: 'client_sues', mark: true } }) },
      { label: '合約照走，派工程師去修', hint: '收入 +　安全債 +',
        tag: '你派了四個人去。他們要面對的是一套八年沒有改過的流程。',
        fx: effect({ money: 15, debt: 4, trust: -2, later: { in: 3, id: 'client_audit', mark: true } }) },
      { label: '什麼都不做', hint: '$35M 進帳　那是他們的系統',
        tag: '合約寫得很清楚：使用方式由客戶負責。這句話印在你們的標準合約裡。',
        fx: effect({ money: 35, sins: 2, trust: -4, board: 4, later: { in: 4, id: 'client_fallout', mark: true } }) },
    ],
  },

  /* ── 8. 追了三年的記者 ─────────────────────── */
  {
    id: 'journalist',
    when: (state) => state.turn >= 11 && (state.incidents >= 1 || state.coverups >= 1),
    w: 2,
    after: ['nda_clawback', 'buried_report'],
    kicker: '連鎖事件 · 採訪',
    t: '有個記者已經追了你們三年',
    b: (state) => [
      '她寄來 61 個問題，每一個都附了文件編號。',
      '其中 9 個問題，只有在職員工才知道要問。',
      '她說稿子下個月見報，',
      '你可以選擇要不要出現在裡面。',
      ...echo(state, chose(state, 'nda_clawback') === 0,
        '',
        '其中 9 個問題只有在職員工知道要問。還有 4 個，只有離職的人知道要問。',
        agoIn(state, 'nda_clawback', '那 4 個問得出來，是因為你去年把那條終身不貶損的條款作廢了。')),
      ...echo(state, chose(state, 'buried_report') === 2,
        '',
        '第 38 題附的文件編號是 EVAL-007。',
        '她沒有問報告寫了什麼。她問的是：這份報告有幾個人開過。'),
      ...echo(state, chose(state, 'buried_report') === 0,
        '',
        '第 38 題附的文件編號是 EVAL-007。那份報告你發表了。',
        '她那一題只有一句補充：「這一題可以跳過，我只是想確認你會不會跳。」'),
    ],
    ref: 'Anderljung et al.《Frontier AI Regulation: Managing Emerging Risks to Public Safety》(2023) 討論前沿實驗室的外部問責機制；Raji et al.《Closing the AI Accountability Gap》(FAT*, 2020) 提出以內部稽核補足外部稽核拿不到內部資料的限制。',
    opts: [
      { label: '全部回答，不設條件', hint: '信任 +　董事會 −',
        tag: '你給了她四個小時，包括那 9 個你不想聽到的問題。',
        fx: effect({ trust: 6, board: -5, later: { in: 5, id: 'the_book', mark: true } }) },
      { label: '透過公關回答其中 12 題', hint: '安全　但看得出來',
        tag: '公關擬的答覆讀起來沒有錯，也沒有一句是真的回答。',
        fx: effect({ board: 3, trust: -3, later: { in: 4, id: 'the_piece', mark: true } }) },
      { label: '請法務發函', wage: true, hint: '$2M　爭議決策 +',
        tag: '信裡提到她的消息來源可能違反了保密義務。',
        cost: 2, fx: effect({
                   money: -2,
                   sins: 1,
                   trust: -6,
                   board: 4,
                   later: { in: 3, id: 'the_letter_leaks', mark: true },
                 }) },
    ],
  },

  /* ── 9. 早期的一個小異常 ───────────────────── */
  {
    id: 'quirk',
    when: (state) => state.turn >= 6 && state.cap >= 13,
    w: 2,
    after: ['night_logs', 'intern_exploit'],
    kicker: '連鎖事件 · 異常',
    t: '模型有一個沒有人在意的小習慣',
    b: (state) => [
      '被問到自己的限制時，它會先反問一個問題。',
      '出現率 0.3%，不影響任何一項基準分數。',
      '評估團隊把它標成「風格差異」，',
      '然後就去忙下一次發布了。',
      ...echo(state, chose(state, 'night_logs') === 0,
        '',
        '你上一次讓人徹查一份看起來沒事的日誌，兩個團隊停了六週，才把那個洞找出來。',
        '評估團隊記得那六週。所以這一次，沒有人提議徹查。'),
      ...echo(state, chose(state, 'night_logs') === 1,
        '',
        '上一次有一份日誌被排進下一季，排完之後就沒有人再提。',
        '這一份連排都沒有排 —— 它連一個票號都沒有。'),
      ...echo(state, chose(state, 'intern_exploit') === 0,
        '',
        '有人在內部信箱裡回報過這件事，編號是第 341 號。',
        '獎金審查小組給的結論是：不構成安全性問題。照評分表，挑不出錯。'),
    ],
    ref: 'Hubinger et al.《Risks from Learned Optimization in Advanced Machine Learning Systems》(2019) 提出 mesa-optimizer 與欺騙性對齊；Perez et al.《Discovering Language Model Behaviors with Model-Written Evaluations》(Anthropic, 2022) 觀察到模型越大，越常在問答中表達追求資源與保持目標的傾向，而 RLHF 讓模型更常表達不想被關機。',
    opts: [
      { label: '停下來查清楚', wage: true, hint: '$18M　對齊 +　安全債 −',
        tag: '兩個人查了七週，最後寫出一份沒有人想讀的 40 頁報告。',
        cost: 18, fx: effect({
                    money: -18,
                    align: { add: 3, decay: false },
                    debt: -6,
                    later: { in: 4, id: 'quirk_named', mark: true },
                  }) },
      { label: '記錄下來，繼續訓練', hint: '不花錢　留在待辦清單上',
        tag: '它被登記成第 214 號待查項目，優先度：低。',
        fx: effect({ debt: 3, later: { in: 5, id: 'quirk_grows', mark: true } }) },
      { label: '用偏好訓練把這個行為壓掉', hint: '乾淨　但你壓掉的是症狀',
        tag: '三天後那個反問消失了。沒有人去確認它為什麼會出現。',
        fx: effect({
          cap: { add: 1, decay: false },
          debt: 6,
          sins: 1,
          later: { in: 4, id: 'quirk_suppressed', mark: true },
        }) },
    ],
  },

  /* ── 10. 園區旁邊的那個鎮 ──────────────────── */
  {
    id: 'datacenter_town',
    when: (state) => state.turn >= 9 && state.compute >= 17 && !state.seen.ignition,
    w: 2,
    after: ['grid_curtail', 'town_water', 'neighbor_hum'],
    kicker: '連鎖事件 · 那座小鎮',
    t: (state) => pack1Word(state, 'townTitle') || '園區旁邊那個鎮，要辦公投',
    b: (state) => [
      pack1Word(state, 'townPower') || '你們的叢集用掉全郡 46% 的電，',
      '和一條河四成的取水權。',
      '鎮上電費兩年漲了三倍，學校夏天停課。',
      pack1Word(state, 'townQuestion') || '公投題目只有一句：要不要讓第二期動工。',
      ...echo(state, chose(state, 'grid_curtail') === 1,
        '',
        pack1Word(state, 'townPhoto') || '公投傳單的正面是一張照片：三天的柴油煙，拍的是熱浪那一次。',
        '拍照的人就住在那條路上，照片下面只寫了日期。'),
      ...echo(state, chose(state, 'town_water') === 0,
        '',
        pack1Word(state, 'townFor') || '正方的傳單上印了一行：他們把冷卻方式改掉了，井水回來了一點。',
        pack1Word(state, 'townAgainst') || '反方沒有反駁那一行。反方講的是電。'),
      ...echo(state, chose(state, 'town_water') === 2,
        '',
        pack1Word(state, 'townSlide') || '說明會的第一張投影片，是你們主張用水權合約優先的那份聲明。',
        '主持人念完之後沒有評論，直接進下一張。'),
      ...echo(state, chose(state, 'neighbor_hum') === 2,
        '',
        pack1Word(state, 'townMeeting') || '公投前一週的說明會上，第一個發言的是那位退休老師。',
        '她帶了同一份紀錄。現在是十九個月了。'),
    ],
    ref: 'Masanet et al.《Recalibrating global data center energy-use estimates》(Science, 2020)；Luccioni, Viguier & Ligozat《Estimating the Carbon Footprint of BLOOM》(JMLR, 2023) 量測了單一大型模型訓練的能源與碳排；AI 的用水量見 Li, Yang, Islam & Ren《Making AI Less "Thirsty"》(2023)，他們估算 AI 的用水足跡，並指出這類資訊長期沒有公開。',
    opts: [
      { label: '自建電廠與供水，自己吃', hint: '$90M　信任 ++',
        tag: '你同時把冷卻回收的水接進了鎮上的灌溉渠。',
        cost: 90, fx: effect({
                    money: -90,
                    trust: 10,
                    board: -5,
                    later: { in: 4, id: 'town_votes_yes', mark: true },
                  }) },
      { label: '補貼電費，買下反對票', hint: '$25M　便宜很多',
        labelBy: Object.assign(Object.create(null), {
          hangzhou: '補貼電費，買下沉默',
        }),
        tag: '公關公司說這叫社區回饋方案。他們寄了一份試算表給你。',
        cost: 25, fx: effect({
                    money: -25,
                    sins: 1,
                    trust: -2,
                    board: 3,
                    later: { in: 3, id: 'town_deal_leaks', mark: true },
                  }) },
      { label: '把第二期搬去別的地方', hint: '$40M　監管 −',
        tag: '有三個國家在競標這座園區，其中兩個沒有環評程序。',
        tagBy: Object.assign(Object.create(null), {
          taipei: '有三個國家在競標這座機房，其中兩個沒有環評程序。',
        }),
        cost: 40, fx: effect({ money: -40, reg: -5, trust: -4, later: { in: 4, id: 'offshore_site', mark: true } }) },
    ],
  },
];
