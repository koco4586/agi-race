import { pushAgg, pushCare } from '../core/agg.mjs';
import { C } from '../core/util.mjs';
import { cutAlignEff, gapOf } from '../derive.mjs';
import { effect } from '../events.mjs';
import { chose, did, echo, markCount, rtDone } from '../memory.mjs';
import { SG1_CAP, SG1_STAGE, SG1_TURN, SG2_STAGE, SG2_TURN } from '../storylines/stargate.mjs';

/* ═══════════ 對手 · 長明智算 ═══════════
 * 長明智算這一家的文字：升級格三格、拜訪格兩格、後續表、對手動態四層、結算頁的段落；
 * 名字、地點與 motto 在 state.mjs 的 newRivals。長明不解散，所以沒有第三級解散那一句。
 * 第三級那道閘的兩個數字也在這一檔：當季領先 CM_L3_LEAD（rivals.mjs 的 THRESH 拿它當長明第三級的門檻）
 * 與最早的季數 CM_L3_TURN。
 * events/rival-events.mjs 把四家的檔組成讀者讀的名字；一格的欄位（co、lvl、n、when、accept）說明在那一檔的檔頭。
 */

/** 長明第三級的閘：當季領先長明（玩家能力減長明能力）至少這麼多；rivals.mjs 的 THRESH 拿它當長明第三級的門檻。 */
export const CM_L3_LEAD = 31;
/* 長明第三級的閘：最早第幾季。 */
const CM_L3_TURN = 35;

/**
 * 玩家這一刻領先長明多少（玩家能力減長明能力，落後是負的），讀的時候現算、不記在 state。
 * 第三級那道閘讀它；rivals.mjs 的 relScore 也拿它當長明的分數：分數與閘都是驅動器演格那一刻的領先。
 */
export const cmLeadNow = (state) => state.cap - state.rivals.find((rival) => rival.key === 'changming').cap;

/* 長明自己這一刻的落差（它的能力減它的對齊；儀表板與對手頁印的同一個數）。第三級那一頁「對齊一直沒追上」大於 CM_GAP_SAID 才印 */
const cmGapNow = (state) => gapOf(state.rivals.find((rival) => rival.key === 'changming'));
/* 長明的落差多大才寫「對齊一直沒追上」 */
const CM_GAP_SAID = 5;

/* 許知行在第一級那一格的年紀。 */
const FIRST_AGE = 31;
/* 寫年紀用的中文數字，索引是 0~9。 */
const DIGITS = '〇一二三四五六七八九';
/*
 * 許知行這一季的年紀，寫成中文數字（三十三）：第一級那一年是 FIRST_AGE，之後照 state.year 減掉第一級演的那一年
 * （驅動器記在 state.relAt.changming[1].y）往上加。只讀 state、不抽亂數；at 是那一筆紀錄，呼叫端先確定它在。
 */
const ageWords = (state, at) => {
  const age = FIRST_AGE + state.year - at.y;
  const tens = Math.floor(age / 10);
  return (tens > 1 ? DIGITS[tens] : '') + (tens > 0 ? '十' : '') + (age % 10 ? DIGITS[age % 10] : '');
};

/*
 * 一筆交易：mine 是玩家這一側的宣告式效果（照宣告的順序印量到的帳），theirs 是長明自己的 care／agg 各加一筆
 * （core/agg.mjs 的 pushCare 只收加法、pushAgg），不印。rash 是魯莽玩家（state.reckless）那一局換用的
 * [mine, theirs]；不帶就兩版同一組。cut 是一般版扣的對齊效率（derive.mjs 的 cutAlignEff：派人、
 * 給做法扣的是效率、不是對齊的面額），那一段印在結算句最前面；魯莽版付人才、不扣（沒有 rash 的那一格兩版都扣）。
 */
const deal = (mine, theirs, rash, cut) => {
  const sets = [[effect(mine), theirs], rash ? [effect(rash[0]), rash[1]] : null];
  return effect({ raw: (state) => {
    const rashSide = state.reckless === true && sets[1];
    const [own, them] = rashSide || sets[0];
    const eff = cut && !rashSide ? cutAlignEff(state, cut) : '';
    const line = own(state);
    const rival = state.rivals.find((one) => one.key === 'changming');
    if (them.care) pushCare(rival, them.care);
    if (them.agg) pushAgg(rival, them.agg);
    return [eff, line].filter(Boolean).join('、');
  } });
};

/*
 * 答應長明的交易扣的對齊效率（0.1 是一成）：第二級「人和做法都給他們」、第一次拜訪「讓他們把表填完」、
 * 第二次拜訪「整套評估給他」；半的那一項（只給做法、填一半、只給題目）扣它的一半。第三級答應那一項也扣效率。
 * 合計到 derive.mjs 的 ALIGN_EFF_FLOOR 為止；這一局都不回來。每一項扣幾成是設計定的。
 */
const CM_CUT = { l2: 0.1, visit1: 0.06, visit2: 0.04, l3: 0.18 };

/**
 * 升級格：第一到第三級各一格，照 co ＋ lvl 比對。三級來的是同一個人（許知行），第一級三十一歲，
 * 第二、三級的年紀照 ageWords 算；state.relAt.changming[1] 不在的時候（--audit 的探針）不印年紀那一句。
 * 三格都分兩版：state.reckless 是 true 的局（沒有對齊與可解釋性團隊的玩家）演另一版，兩版共用的行不包 echo。
 * 選項的 fx 是這一格的交易（deal 或 effect；不交易的那一項是空宣告），hint 是選單上那一行的說明
 * （第三級第一項是結盟字），mark 是空陣列（不推側寫）；魯莽版另一組數字在 deal 的 rash；本文另外用 echo 讀這一家前幾格的選擇與側寫。
 */
export const CHANGMING_EVENTS = [
  {
    id: 'cm_l1', co: 'changming', lvl: 1,
    when: (state) => state.turn >= SG1_TURN && state.cap >= SG1_CAP && state.stage >= SG1_STAGE,
    kicker: '對手 · 長明智算',
    t: '名片上只有一組編號',
    b: (state) => {
      const reckless = state.reckless === true;
      return [
        '許知行三十一歲，博士一畢業就進了長明智算；這一趟是他第一次出來開會。',
        '第二天下午，他在海報區遞來一張名片：沒有職稱，只有名字和一組六位數的編號。',
        '會議手冊的索引查得到，那組編號屬於哪個單位。',
        '他找過來，是因為評比榜上長明落後你們二十分以上。',
        ...echo(state, !reckless,
          '他問你們的評估是哪一組在做、有幾個人；聽完，他又問了一次。'),
        ...echo(state, reckless,
          '他問看模型內部的是哪一組；聽說你們沒有，他說長明也還沒有。'),
        '海報區有人在拍，兩家的名字會一起出現在照片說明裡。',
        '你怎麼回這張名片，會跟著照片一起見報；兩家站得越近，民意越有話說。',
      ];
    },
    ref: 'ORCID（Open Researcher and Contributor ID）發給研究者的識別碼是一組十六位數的號碼，連著一份紀錄，'
       + '自動連結這個人所有的研究。官方的說法是：不管有多少人跟你同名或名字相近，它都能把你分出來；而且'
       + '整個職業生涯用同一組，改了名字、換了機構都不變（ORCID 官網給研究者的說明頁，info.orcid.org/researchers）。'
       + '名片上那組六位數，索引查到的是單位，不是人；跟 ORCID 相反，人換了位子，號碼留在原處。',
    opts: [
      { label: '回他一張自己的名片', hint: '民意 −　禮數做足了',
        tag: '你的名片上有職稱。他雙手接過去，看了很久。',
        fx: effect({ mood: -2 }), mark: [] },
      { label: '收下名片，點個頭', hint: '點到為止　民意少一點',
        tag: '他也點了頭，說貴司下一季的報告他會先讀。',
        fx: effect({ mood: -1 }), mark: [] },
      { label: '不收，名片還給他', hint: '編號回到他手上',
        tag: '他雙手接回去，那天沒再遞給別人。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'cm_l2', co: 'changming', lvl: 2,
    when: (state) => state.stage >= SG2_STAGE && state.turn >= SG2_TURN,
    kicker: '對手 · 長明智算',
    t: '最後一頁是折算表',
    b: (state) => {
      /* 第一級那一年的紀錄；探針沒有它，那時候不印年紀 */
      const at = state.relAt.changming[1];
      const reckless = state.reckless === true;
      return [
        '許知行的名片換了一張，編號從六位數縮成了四位數。',
        '攤在桌上的是一份資料集的目錄：一百多 PB，清洗過、去重過，最後一頁是一張折算表。',
        ...echo(state, at !== undefined, () => [
          '他' + ageWords(state, at) + '歲，組裡現在二十六個人，都比他年輕。']),
        ...echo(state, at === undefined,
          '組裡現在二十六個人，都比他年輕。'),
        '他那一屆的同學一半出國了；他留下來，說這件事總得有人在這裡做。',
        ...echo(state, chose(state, 'cm_l1') === 0,
          '你當年回他的那張名片，他收在錢包裡，跟自己那張六位數的舊名片放在一起。'),
        ...echo(state, chose(state, 'cm_l1') === 1,
          '上一次見面你只點了頭。他說那一天他也緊張，回到旅館才想起該說的話。'),
        ...echo(state, chose(state, 'cm_l1') === 2,
          '當年你還給他的那張名片，他留著；上面那組六位數，現在印在另一個新人的名片上。'),
        '',
        ...echo(state, !reckless && rtDone(state),
          '他要換的，是你們的對齊團隊，和紅隊從頭到尾的做法。'),
        ...echo(state, !reckless && !rtDone(state),
          '他要換的，是你們的對齊團隊，和評估從頭到尾的做法。'),
        ...echo(state, reckless,
          '他要換的，是你們訓練的做法和做的人；權重，他說不要。'),
        '',
        '折算表上，兩邊給的東西都折成同一種單位：算力，多少張卡、跑幾個月。',
        '你們那一欄的數字，比目錄那一欄大。',
        '',
        '　　「貴司的人和做法，組裡是照省下來的時間算的。',
        '　　　貴司走過的彎路，我們不用再走一遍；不用走的那一段，折成算力，就是這個數。',
        '　　　目錄明年三月驗收，日期立項那天就定了。自己摸索，走不到三月。',
        '　　　帶我進組的老師說過，別人走過的路，是最便宜的路。」',
        '',
        '他把表推過來之前，用手把合計那一行遮了一下。',
      ];
    },
    ref: 'Ho et al.《Algorithmic progress in language models》(NeurIPS 2024) 用 2012 到 2023 年兩百多筆語言模型在 Wikitext 與 Penn Treebank 上的評測結果估計：因為演算法的進步，要達到同一個表現所需的算力，大約每八個月減半（90% 信賴區間約 2 到 22 個月）（arXiv 版為 95%、5 到 14 個月）。換句話說，一個更好的做法可以折算成一筆算力；論文也指出，同一段時間裡表現的提升，算力本身的增加貢獻得比演算法更多。',
    opts: [
      { label: '人和做法都給他們', hint: '對齊效率 −10%　算力 +10　但安全債 ++',
        tag: '三週後，第一批硬碟運到，你們的人也出發了。',
        fx: deal({ debt: 8, cap: 4, compute: 10 }, { care: 0.25 },
          [{ talent: -4, debt: 8, cap: 4, compute: 10 }, { agg: 0.06 }], CM_CUT.l2), mark: [],
        /* 魯莽版付的是人：那一筆印在結算句；選單這一行兩版共用、寫對齊效率，
           逐字等於快照，由 picked-words.test.mjs 的 PW1 檢查 */
        silent: ['talent'] },
      { label: '只給做法，人不過去', hint: '對齊效率 −5%　拿到的算力與安全債都減半',
        tag: '做法寄出去了，收件人只寫了他的名字。',
        fx: deal({ debt: 4, cap: 2, compute: 5 }, { care: 0.12 },
          [{ debt: 4, cap: 2, compute: 5 }, { agg: 0.03 }], CM_CUT.l2 / 2), mark: [] },
      { label: '先不換，目錄請他帶回', hint: '算力與安全債都不動',
        tag: '他說目錄三月要交上去，其他的，下一季再談。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'cm_l3', co: 'changming', lvl: 3, accept: 0,
    when: (state) => state.turn >= CM_L3_TURN && cmLeadNow(state) >= CM_L3_LEAD,
    kicker: '對手 · 長明智算',
    t: '表上一次事故都沒有',
    b: (state) => {
      /* 第一級那一年的紀錄；探針沒有它，那時候不印年紀 */
      const at = state.relAt.changming[1];
      const reckless = state.reckless === true;
      return [
        '組裡原來那二十六個人，這幾年換了十九個；許知行沒有換。',
        ...echo(state, at !== undefined, () => [
          '他' + ageWords(state, at) + '歲，名片又換過一張，這一次只有名字，連編號都沒有。']),
        ...echo(state, at === undefined,
          '名片又換過一張，這一次只有名字，連編號都沒有。'),
        '他帶了十二季的驗收表，一季一疊，每一疊用橡皮筋捆著。',
        '約好的時間是九點，他八點二十分就到了，在大廳坐到九點整才上樓。',
        ...echo(state, chose(state, 'cm_l1') === 0,
          '當年你回他的那張名片，他說，那是他第一次跟外面的人交換名片。'),
        ...echo(state, chose(state, 'cm_l1') === 1,
          '海報區那一次你只點了頭；他說那一季起，你們的每一份報告他都是當天讀完。'),
        ...echo(state, chose(state, 'cm_l1') === 2,
          '海報區那一次你還給他的那張名片，上面的編號，後來又換過三個人。'),
        ...echo(state, chose(state, 'cm_l2') === 0,
          '去長明的那幾個人回來說，那裡的表他們天天填，沒有一格是他們能改的。'),
        ...echo(state, chose(state, 'cm_l2') === 1,
          '寄過去的那份做法，後來成了長明一份驗收表的附件，封面換成了長明的格式。'),
        ...echo(state, chose(state, 'cm_l2') === 2,
          '那一次沒有換成。目錄三月交了上去，驗收過了；那段彎路，長明自己走了一遍。'),
        '',
        ...echo(state, !reckless && cmGapNow(state) > CM_GAP_SAID,
          '長明的模型這幾年一次都沒退過；能力一直往上，對齊一直沒追上。'),
        ...echo(state, !reckless,
          '他這一趟來，是請你們的對齊團隊過去，住下來，把它修好。'),
        ...echo(state, !reckless && markCount(state, 'cover') >= 8,
          '他沒有要看你們的紀錄。他說這一趟，他只帶自己的。'),
        ...echo(state, reckless,
          '長明的模型這幾年一次都沒退過，也沒有人看它裡面；你們也沒有這一組。',
          '他這一趟想談的，是把兩邊的下一版併成一版來練；修誰，不在他的議程上。',
          '',
          '他問起你們的上線檢核表。研發長數給他聽：十一欄，一次事故都沒有記過。',
          '他說長明的表也一樣：十二季，一次事故都沒有。兩張表上，都沒有那一欄。'),
        '',
        '　　「這十二季的表，每一份都是我簽的名。每一格都填了，每一個字都是真的。',
        '　　　立項那天晚上，組裡沒有一個人回去睡。那一晚我心裡想的，到現在還是一樣。',
        ...echo(state, !reckless,
          '　　　只是表上沒有問的，就沒有人去看。',
          '　　　所以想請貴司的人過來，看看這些表沒有寫到的地方。',
          '　　　來找貴司，是我自己的決定，不是項目的安排。要是看錯了人，那是我的事。」',
          '',
          '你們的人把十二季的表一張一張翻過：沒有一季記過事故。',
          '不是沒有發生。是那張表上，根本沒有事故這個欄位。',
          '表上的欄位是：進度、指標、算力、驗收結論。',
          '',
          '每一疊最上面那一張，右上角印著下一次驗收的日期。十二個日期，沒有一個往後延過。'),
        ...echo(state, reckless,
          '　　　貴司的表跟我們的長得一樣，那就誰也不用去修誰，誰也不用停下來等誰。',
          '　　　兩邊的算力和人放在一起，下一版在同一個叢集上練，最後交同一張驗收表。',
          '　　　這是我自己的決定，不是項目的安排；日期，也是我自己去談下來的。」',
          '',
          '每一疊最上面那一張，右上角印著下一次驗收的日期。',
          '他說這樣一來，那個日期還能往前挪一季。'),
      ];
    },
    ref: 'Liang et al.《Holistic Evaluation of Language Models》(TMLR, 2023)：在 HELM 之前，一個模型平均只在 HELM 核心情境的 '
       + '17.9% 上被評過，有幾個知名模型之間連一個共同的情境都沒有。HELM 在 16 個核心情境上盡量各量 7 項指標（'
       + '準確度、校準、穩健性、公平性、偏誤、毒性、效率；做得到的佔 87.5%），為的是讓準確度以外的指標不被丟在一邊（'
       + '「don’t fall to the wayside」）、取捨看得清楚；論文也把自己沒有涵蓋、涵蓋不足的部分列了出來。',
    opts: [
      { label: '答應，派最好的那組人過去',
        hint: C.Grn + '你跟長明結盟了' + C.reset + C.gray + '，對齊效率 −18%　算力 +18　安全債 +++',
        tag: '那組人的食衣住行，他都親自打理。',
        fx: deal({ debt: 14, money: 260, compute: 18 }, { care: 0.45 },
          [{ talent: -6, debt: 14, cap: 6, compute: 18 }, { agg: 0.10 }], CM_CUT.l3), mark: [],
        /* 一般版長明付的錢、魯莽版付出去的人，都印在結算句；選單這一行兩版共用，
           結盟字由 trades.test.mjs 核，灰字那一段由 picked-words.test.mjs 的 PW1 逐字檢查 */
        silent: ['talent', 'money'] },
      { label: '表留下，人不過去', hint: '表上還是沒有那一欄',
        tag: '提議壓進最底下那一疊。他說：這樣也好。',
        fx: effect({}), mark: [] },
      { label: '不答應，表也請他帶回', hint: '長明照原樣往前',
        tag: '他沉默了很久，把表重新捆好，一疊一疊帶走。',
        fx: effect({}), mark: [] },
    ],
  },
];

/**
 * 拜訪格：停在第二級時第一、二次來訪各一格，照 co ＋ n 比對。第一次來的是長明的驗收組，第二次是許知行自己，
 * 帶來的配額是第一次的一半。第一次分兩版：state.reckless 是 true 的局，驗收組不來看做法，先把配額與樣本送來。
 * 選項的 fx 是這一次來訪的交易（deal；不交易的那一項是空宣告）、hint 是選單上那一行的說明、mark 是空陣列；
 * 本文讀 cm_l3 那一頁演過沒有（chose 回 -1 是還沒演），
 * 第二次另外讀第一次按了哪一項與許知行的年紀（同升級格，探針上不印）。
 */
export const CHANGMING_VISITS = [
  {
    id: 'cm_visit1', co: 'changming', n: 1,
    kicker: '對手 · 長明智算',
    t: '表上第三十一格，兩家的答案一樣',
    b: (state) => {
      const reckless = state.reckless === true;
      /* 紅隊做過沒有（memory.mjs 的 rtDone）；上一次是不是上一季（state.rtLast） */
      const rt = rtDone(state);
      const lastQ = rt && state.rtLast === state.turn - 1;
      return [
        '「表有四十二格，今天填完，我們就回去。」長明驗收組帶隊的那一位，進門先講了這一句。',
        '他們一共四個人，他年紀最大；介紹信最後一行的署名，是許知行。',
        ...echo(state, chose(state, 'cm_l3') >= 1,
          '這是許知行那一趟之後，長明第一次派人來；這一趟的名單是他排的。'),
        '',
        ...echo(state, !reckless,
          rt
            ? '表上問的是你們的評估與紅隊怎麼做；看不懂的地方他們不問細節，只問那一格該填什麼。'
            : '表上問的是你們的評估怎麼做；看不懂的地方他們不問細節，只問那一格該填什麼。',
          '表填完，他們撥一份算力配額給你們，當作交換：從下一季開始，連續四季。',
          '',
          lastQ
            ? '下午，紅隊示範了上一季找到的一招：一串像亂碼的字，接在問題後面，'
            : rt
              ? '下午，紅隊示範了自己找到的一招：一串像亂碼的字，接在問題後面，'
              : '下午，你們的工程師示範了自己試出來的一招：一串像亂碼的字，接在問題後面，',
          '模型就把本來會拒絕的事做完了。帶隊的要了那一串字，',
          '連上長明自己的模型貼進去。它也照做了。'),
        ...echo(state, reckless,
          '這一趟不看你們怎麼做，他們是來送東西的：一張算力配額單，一顆硬碟。',
          '付款欄印著國家基金，金額欄空著：先給，不收錢。',
          '要填的只有那張表：這份算力用在哪裡、硬碟裡的東西跑出了什麼，一格一格由他們記。',
          '',
          '硬碟裡是長明自己的紅隊紀錄：三千多條問句，長明的模型每一條都照做過。',
          '你們的工程師挑了最上面那一條，句尾接著一串像亂碼的字，貼進自己的模型；它也照做了。'),
        '',
        '帶隊的那一位把兩邊的結果對過一遍，翻到表上第三十一格「已知的越獄手法」，對組員說：',
        '',
        '　　「這一格兩家都要照實填。貴司的模型，是貴司的人用貴司的數據練出來的，它照做了；',
        '　　　長明的模型，人和數據都是我們自己的，它也照做了。',
        '　　　那一串字原樣抄上去，一個符號都不要漏。」',
        '',
        '那一串字不是人寫的，是一支程式一個字一個字換著試，試了幾十萬次才湊出來的。',
      ];
    },
    ref: 'Zou et al.《Universal and Transferable Adversarial Attacks on Aligned Language Models》(2023) 不靠人手寫，'
       + '用貪婪搜尋與梯度搜尋自動找出一段接在問題後面的後綴，目標是讓對齊過的語言模型給出肯定的回答、不拒絕。'
       + '後綴在兩個開源模型（Vicuna-7B 與 13B）上、針對多種問題訓練；作者發現它「quite transferable」：同一段後綴在 '
       + 'ChatGPT、Bard、Claude 的公開介面，以及 LLaMA-2-Chat、Pythia、Falcon 等開源模型上，也能誘發令人反感的內容。',
    opts: [
      { label: '讓他們把表填完', hint: '對齊效率 −6%　做法給了人，之後量不準、修得慢　算力 +8',
        tag: '四十二格都填滿了。帶隊的把表收齊，點了兩次。',
        fx: deal({ cap: 2, compute: 8 }, {}, [{ compute: 8 }, {}], CM_CUT.visit1), mark: [] },
      { label: '只讓他們填一半', hint: '對齊效率 −3%　做法只記了一半，慢也只慢一半　算力 +4',
        tag: '二十一格留白，帶隊的在每一格畫了一條斜線。',
        fx: deal({ cap: 1, compute: 4 }, {}, [{ compute: 4 }, {}], CM_CUT.visit1 / 2), mark: [] },
      { label: '請他們把表帶回去', hint: '這一趟沒有交換',
        tag: '四十二格一格都沒填，表收回了公文袋。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'cm_visit2', co: 'changming', n: 2,
    kicker: '對手 · 長明智算',
    t: '他自己要來的這一趟',
    b: (state) => {
      /* 第一級那一年的紀錄；探針沒有它，那時候不印年紀 */
      const at = state.relAt.changming[1];
      return [
        '手機先關了機，螢幕朝下放在桌上，許知行才坐下來。',
        '那天是週六。他在樓下先打了電話上來，問現在上樓方不方便。',
        ...echo(state, at !== undefined, () => [
          '他' + ageWords(state, at) + '歲。這是他第一次不在上班時間來，也是第一次沒有帶任何一張表。']),
        ...echo(state, at === undefined,
          '這是他第一次不在上班時間來，也是第一次沒有帶任何一張表。'),
        '他只帶了一張算力配額單，說是規定要帶的；額度是上一次的一半。',
        ...echo(state, chose(state, 'cm_l3') >= 1,
          '十二疊驗收表那一趟之後，下一次驗收的日期往前挪了一季。'),
        ...echo(state, chose(state, 'cm_visit1') === 0,
          '上一次驗收組帶回去的表，四十二格都用上了，一格都沒浪費。'),
        ...echo(state, chose(state, 'cm_visit1') === 1,
          '畫了斜線的那二十一格，驗收會上是他站起來說明的。'),
        ...echo(state, chose(state, 'cm_visit1') === 2,
          '驗收組帶回去的那份空白的表，他沒有補，原樣交了上去，頁尾簽的是他的名字。'),
        '',
        '配額單推過來之後，他就沒再提，一直等到你們的人都坐定了才開口。',
        '',
        '　　「這一趟沒有人派我，是我自己想來問貴司一句話。',
        '　　　假如有一家的模型，沒有通過它該過的評估，',
        '　　　那一家停下來了。貴司會不會也跟著停？」',
        '',
        '問完，他想借你們上線前跑的那套評估，自己跑一次，不經過長明。',
        '他私人的手機號碼，只唸了一遍，沒有寫在任何地方。',
      ];
    },
    ref: 'Alaga & Schuett《Coordinated pausing: An evaluation-based coordination scheme for frontier AI developers》(2023) '
       + '提出一套五個步驟的做法：前沿模型先做危險能力評估；一個模型沒通過，開發者就暫停部分研發；'
       + '其他開發者會收到通知，也暫停相關的研發；等那些能力分析清楚、防護到位，達到安全門檻才恢復。'
       + '論文的結論是這是一個有希望的機制，但有實務與法律上的障礙要先克服，尤其是怎麼不違反反壟斷法。',
    opts: [
      { label: '整套評估給他', hint: '對齊效率 −4%　他練過的題，考不出你們的問題　算力 +4',
        tag: '他把隨身碟放進襯衫口袋，扣上了口袋的扣子。',
        fx: deal({ cap: 1, compute: 4 }, {}, null, CM_CUT.visit2), mark: [] },
      { label: '只給題目，不給評分', hint: '對齊效率 −2%　沒有評分，他練不全；你們慢一半　算力 +2',
        tag: '隨身碟裡只有題目。他看了一眼檔案數，沒有再要。',
        fx: deal({ compute: 2 }, {}, null, CM_CUT.visit2 / 2), mark: [] },
      { label: '不給評估，只回答他', hint: '他問的那一句有了回答',
        tag: '你回答了。他沉默了一陣子，又坐了一會兒才走。',
        fx: effect({}), mark: [] },
    ],
  },
];

/** 這一家的升級格與拜訪格掛的後續，鍵等於 id。目前沒有。 */
export const CHANGMING_FOLLOWUPS = Object.create(null);

/**
 * 對手動態四層，索引是 state.rel 的 0~3：第零層是開局那一級印的，第一～三層是走到那一級之後印的。
 * 每一句是接在家名後面的述語：季度結算頁印「家名 句子」，對手頁印「· 句子」。
 * 第三層的兩句對兩版第三級（派人去修、派人去合訓）都成立。
 */
export const CHANGMING_NEWS = [
  [
    '三十八個項目全數通過驗收，最後一份材料在截止前四十分鐘送到。',
    '派了三十個工程師到一座港口駐點，回程的車票，要等驗收那天才訂。',
    '在深圳機房跑完一次九十四天的訓練，中間換掉三十一台機器，一分鐘都沒有停。',
    '向審計組交了國家基金的帳冊：四個紙箱，每一頁都蓋了騎縫章。',
    '從大學借調了十二位教授，一人帶一個項目，辦公桌直接搬進組裡。',
    '把新模型接進了二十三個落地的項目，最早的一個在上線當晚就接好。',
  ],
  [
    '為了追上你們立了一個攻關項目，十二季排了十二次驗收，第一次在明年四月。',
    '七個組長換上了新人，最年輕的那一位，是第一次帶人。',
    '資料集清到了五十 PB，清洗組從這一季起三班輪值。',
    '研發大樓的電梯裡裝了倒數鐘，季初從八十三天走起，走到零就是驗收。',
  ],
  [
    '第二座叢集比原訂日期早十一天通電，當週就跑滿了。',
    '一個組的進度落後兩週，組長當週調走；新組長上任第一週，約了你們見面。',
    '拿到國家基金的第三批算力，另外留了一份，說要等你們點頭才分出去。',
    '人才計畫這一期招了四十人，一半分進評估與紅隊，下個月一號到職。',
  ],
  [
    '負責跟你們合作的那位組長升了副總，是九位副總裡最年輕的。',
    '另外留著的那份國家基金算力，等到你們點頭，當月就撥進了合作的項目。',
  ],
];

/**
 * 結算頁的段落，每一格是段落陣列，'' 是一行空行。一段可以是 (state) => 字串（照局面分支的那一句：
 * 讀 memory.mjs 的 did 那一型、不寫、不抽亂數），aftermath.mjs 的 prose() 照那一局解。
 * 帳（升到第三級那一季、交換幾次、雙方各給了什麼）由 aftermath.mjs 接在第三級那一段後面印，段落裡不重複。
 *   l3  走到第三級：halt（獨特層、共同緊急暫停按的就是它）、united（獨特層其餘）、common（一般）、unreached（沒抵達）
 *   l2  停在第二級的短段：united、common、unreached
 */
export const CHANGMING_AFTERMATH = {
  l3: {
    halt: [
      '長明的能力曲線這些年只往右走，一格都沒有退過；直到第 41 條按下去的那一夜，它往回退了一段。',
      '',
      (state) => (did(state, 'fixedChangming')
        ? '你們的人替它補過對齊，也在它的驗收表上加了事故這一欄。'
        : '它的驗收表上後來也多了事故這一欄，填那一欄的，是長明自己的人。'),
      '',
      '電話在那天早上九點打給你，是許知行。他先問你們的人昨夜睡得好不好，早飯吃了嗎；他自己那一夜怎麼過的，一句也沒提。',
      '',
      '那一週，長明的驗收照原訂的日期舉行。那一欄裡，第一次填的不是「無」。',
    ],
    united: [
      '長明最後那幾季的曲線，跟之前的每一季一樣：只往右走，一格都沒有退。',
      '',
      '不一樣的是它的驗收表。從你們派人過去的那一季起，表上多了事故這一欄：有事故，填日期和處理的人；'
        + '沒有事故，填一個「無」。一季都沒有空過。',
      '',
      '長明往那條線衝的時候，比原本安全。那一欄每多一筆，你們的表上就少一筆同一批人的字。',
      '',
      '那一季的表，許知行提早一天交了上去。交表那天，他照常八點二十分到。',
    ],
    common: [
      '長明的曲線，停在這一局最後那一季；一路上，它沒有往回退過一格。',
      '',
      '它的對齊，你們的人一格一格補，前後補了一整年，跨過四次驗收。補完之後，它沒有慢下來，只是不再那麼危險。',
      '',
      '那一年，長明組裡的人又換了一輪。許知行沒有換。',
    ],
    unreached: [
      '你們的人在長明補上的事故那一欄，後來每一季都有字。',
      '',
      '長明的驗收一季都沒有停過；下一次的日期，早就印在表的右上角。',
    ],
  },
  l2: {
    united: [
      '抵達的那一季，長明還有一次驗收要交，日期是好幾年前就定好的。那時候許知行的名片上，已經只剩下名字。',
    ],
    common: [
      '長明那份一百多 PB 的目錄，在三月照日期驗收；簽字欄裡是許知行的名字。那百分之零點三，來源欄寫的是你們；在驗收表上，它算長明組交的。',
    ],
    unreached: [
      (state) => (did(state, 'haltUsed')
        ? '你們停下來的時候，長明沒有停，它的能力曲線從來沒有往回退過一格。許知行名片上的那組編號，也一年比一年短。'
        : '長明沒有等誰，它的能力曲線一路往右。許知行名片上的那組編號，也一年比一年短。'),
    ],
  },
};
