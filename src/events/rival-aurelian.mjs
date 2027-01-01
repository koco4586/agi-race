import { C } from '../core/util.mjs';
import { effect } from '../events.mjs';
import { chose, echo, markCount } from '../memory.mjs';
import { lastGenOf } from '../state.mjs';

/* ═══════════ 對手 · Antecessor Labs ═══════════
 * Antecessor Labs 這一家的文字：升級格三格、拜訪格兩格、後續表、對手動態四層、
 * 第三級解散那一句、完整開源那一季的回應、對手頁的 agg / care 句子、結算頁的段落；
 * 名字、地點與 motto 在 state.mjs 的 newRivals。
 * events/rival-events.mjs 把四家的檔組成讀者讀的名字；一格的欄位（co、lvl、n、when、accept）說明在那一檔的檔頭。
 */

/*
 * deal 裡 pull 再乘的倍數，這個倍數是設計定的。各格的 pull 是補上差距的比例（1 是追平；第二級兩項 0.4、0.2）；
 * 結盟那一項的 pull 是 1（追平，選項說明寫著它至少有你上一代的水準），不乘。倍數是 1 的時候，各格補上的就是 pull 寫的比例
 */
const AUR_PULL_SCALE = 1;
/*
 * 一筆交易：mine 是玩家這一側的宣告式效果（照宣告的順序印量到的帳）；os 是開源累計 state.osOpen 加幾點
 * （rivals.mjs 的 relScore 讀它）；pull 是 Antecessor 的能力往你的上一代靠多少：補上差距的比例，1 是追平，
 * 它已經在上一代以上就不動。後兩樣不印。上一代讀 state.mjs 的 lastGenOf（開源提案那三頁讀同一支），
 * 照演格那一刻、你這一側施加之前算。
 */
const deal = (mine, os, pull) => {
  const own = effect(mine);
  return effect({ raw: (state) => {
    const gen = lastGenOf(state);
    const line = own(state);
    state.osOpen += os;
    const rival = state.rivals.find((one) => one.key === 'aurelian');
    if (gen > rival.cap) rival.cap += (gen - rival.cap) * (pull >= 1 ? 1 : pull * AUR_PULL_SCALE);
    return line;
  } });
};

/**
 * 升級格：第一到第三級各一格，照 co ＋ lvl 比對。三級來的是同一個人（他們的研究主任）。
 * 選項的 fx 是這一格的交易（deal 或 effect；不交易的那一項是空宣告），hint 是選單上那一行的說明
 * （第三級第一項是結盟字），mark 是空陣列（不推側寫）；本文用 echo 讀這一家前幾格的選擇與側寫。
 */
export const AURELIAN_EVENTS = [
  {
    id: 'aur_l1', co: 'aurelian', lvl: 1,
    kicker: '對手 · Antecessor Labs',
    t: '全體作者謹致謝忱',
    b: [
      '預印本四十二頁，通訊作者是 Antecessor 的研究主任歐文·哈洛。',
      '論文比對了十一家實驗室公開的東西，你們的被用了六十三次。',
      '第三十八頁的資料來源表裡有你們，排在一個海溫資料庫下面。',
      '那一欄不進引用索引。',
      '附信寫得很客氣：依期刊的作者規範，提供資料者列於該處；全體作者謹致謝忱。',
    ],
    ref: 'ICMJE（國際醫學期刊編輯委員會）的作者規範要四項條件同時符合，第一項本身就包含「the acquisition, analysis, or interpretation of data for the work」；只符合其中幾項的貢獻者「should not be listed as authors, but they should be acknowledged」，並寫明各自做了什麼，列舉的寫法之一是「collected data」。2014 年的 FORCE11《資料引用聯合原則》第一條寫的是：「Data should be considered legitimate, citable products of research. Data citations should be accorded the same importance in the scholarly record as citations of other research objects, such as publications.」',
    opts: [
      { label: '回信致謝，照它的列法', hint: '對齊 +　但不算引用',
        tag: '你們的回信收進了那篇論文的補充資料。',
        fx: effect({ board: -2, align: 1.5, mood: 3 }), mark: [] },
      { label: '請它改列為合作單位', hint: '一點對齊　爭的是名分',
        tag: '哈洛回信說會轉給編輯部，附了規範第四條。',
        fx: effect({ board: -1, align: 0.7, mood: 1 }), mark: [] },
      { label: '請它撤下你們的資料', hint: '不借資料　也不要名分',
        tag: '哈洛回信說下一版會照辦，信一樣客氣。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'aur_l2', co: 'aurelian', lvl: 2,
    kicker: '對手 · Antecessor Labs',
    t: '被否決了三次的那張圖',
    b: (state) => {
      /* 完整開源過的局，上一代的權重已經公開，他要的是現在這一代 */
      const opened = state.osPicks.includes('full');
      /* 沒有自己的對齊與可解釋性團隊的局：他派做那張圖的人過來，要的只有權重；開源過與否同一套字 */
      const reckless = state.reckless === true;
      return [
        '帆布袋裡是一疊裝訂好的論文。歐文·哈洛從倫敦搭早班機，親自送來。',
        ...echo(state, chose(state, 'aur_l1') === 0,
          '他先謝了你們上一次的回信，說那封信現在是補充資料的第十二頁。'),
        ...echo(state, chose(state, 'aur_l1') === 1,
          '期刊的回覆他帶來了：規範沒有改，但下一版的致謝欄，你們排第一列。'),
        ...echo(state, chose(state, 'aur_l1') === 2,
          '上一篇的新版已經撤掉了你們的資料。結論沒有變，信賴區間寬了一倍。'),
        '',
        ...echo(state, !reckless,
          ...echo(state, !opened,
            '他要的是你們上一代模型的權重，換 Antecessor 三年的評估科學：'),
          ...echo(state, opened,
            '他要的是你們現在這一代模型的權重，換 Antecessor 三年的評估科學：'),
          '十四套評估、兩千一百頁的方法說明，還有每一套跑失敗的紀錄。'),
        ...echo(state, reckless,
          '論文底下壓著一張名單，五個名字。'),
        '',
        '他翻開最上面那一本，第一頁是一張圖。你們的首席科學家把椅子拉近了。',
        '圖上的實驗，你們的提案紀錄裡也有：把模型的每一層都攤開，',
        '找出某一個行為是哪幾個內部特徵在決定的。',
        '三個不同的人各提過一次，三次都被否決：要停掉整個叢集六週，多半什麼都找不到。',
        ...echo(state, reckless,
          '第三次之後，就沒有人再提了。'),
        '',
        '他們停了六週。一個行為，找到十一個特徵；拿掉其中三個，那個行為就不見了。',
        ...echo(state, reckless,
          '名單上那五個人，就是做這張圖的人。'),
        '',
        ...echo(state, !reckless,
          ...echo(state, !opened,
            '　　「一個結果只在一個模型上成立，在我們這一行還不能叫結果。',
            '　　　我們想在你們的權重上再做一次。做出來了，作者欄有你們的人；'),
          ...echo(state, opened,
            '　　「在兩個模型上都成立了：我們自己的，和你們放出來的那一版。',
            '　　　第三個，我們想用你們現在這一代。做出來了，作者欄有你們的人；'),
          '　　　做不出來，我們也照樣發表。」'),
        ...echo(state, reckless,
          '　　「一張圖要在別人的模型上也成立，才算數；裡面沒有人看過的模型，更算數。',
          '　　　那五個人過來，在你們現在這一版的權重上再做一次。找到什麼，你們先看；',
          '　　　你們不答應也沒關係，這張圖我們就照現在的樣子發表，',
          '　　　註明沒有在你們最新、還沒公開過的那一版上做過。」'),
        '',
        '三份否決紀錄都還在。最後一份的理由欄寫著：這個實驗不會有結果。',
      ];
    },
    ref: '2019 年 2 月 14 日，OpenAI 公布 GPT-2 時寫道：「Due to our concerns about malicious applications of the technology, we are not releasing the trained model.」同年 8 月 22 日，布朗大學的 Aaron Gokaslan、Vanya Cohen 等四人公開了自己重訓的 15 億參數版本與權重，文中說「many of the results of the paper can be replicated by two masters students, with no prior experience in language modeling」，並回報多數資料集上的困惑度與原版相近。11 月 5 日，OpenAI 釋出了完整的 15 億參數模型。',
    opts: [
      { label: '給他要的那一版權重', hint: '信任 +　離結盟近一點',
        tag: '半年後結果寄來了：在你們的權重上也成立。',
        fx: deal({ trust: 4, board: -7, align: 4 }, 2, 0.4), mark: [], silent: ['align'] },
      { label: '只給縮小的版本', hint: '信任 +　離結盟近一點點',
        tag: '他們照樣做了，註腳寫明用的是縮小的那一版。',
        fx: deal({ trust: 2, board: -3, align: 2 }, 1, 0.2), mark: [], silent: ['align'] },
      { label: '不給，把提案送第四次', hint: '他們照樣發表',
        tag: '第四份提案書送上去了，這一次附了他們那張圖。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'aur_l3', co: 'aurelian', lvl: 3, accept: 0,
    kicker: '對手 · Antecessor Labs',
    t: '一份照字母排的作者欄',
    b: (state) => [
      '附錄比提案厚得多，塞不進那個帆布袋，歐文·哈洛一路用手抱著。',
      ...echo(state, chose(state, 'aur_l1') === 0,
        '第一篇論文的補充資料他還帶著，你們那封回信在第十二頁。'),
      ...echo(state, chose(state, 'aur_l1') === 1,
        '他提起那一版的致謝欄：第一列那個位置，是他去跟編輯部爭來的。'),
      ...echo(state, chose(state, 'aur_l1') === 2,
        '他還記得你們撤回資料那一次，說那一版的信賴區間，他到現在還嫌它寬。'),
      ...echo(state, chose(state, 'aur_l2') === 0,
        '在你們權重上做成的那個實驗，論文上個月刊出，作者欄有你們三個人。'),
      ...echo(state, chose(state, 'aur_l2') === 1,
        '縮小版那一篇也刊出了。註腳那一行，審稿人問過兩次。'),
      ...echo(state, chose(state, 'aur_l2') === 2,
        '他說那個實驗，他們的論文發了之後，已經有另外三家做出來了。'),
      '',
      '提案只有兩頁，一件事：兩家合起來訓練一版模型，同一天公開 ——',
      '權重、方法、評估，還有訓練過程裡每一次失敗的紀錄，兩家的都算。',
      '',
      '附錄是作者欄。他已經照字母排好了：四千零六十一個人名，兩家的人混在一起，',
      '沒有一個名字後面寫著機構。',
      '整本附錄裡，Antecessor 一次都沒有出現，你們公司的名字也沒有。',
      '',
      '　　「論文上掛兩家的名字，外面的人只會問一件事：這是誰做的。',
      '　　　我們想發一篇沒有辦法回答這個問題的論文。',
      '　　　引用會分到四千個人頭上，每個人分到的都很少。這一點我們算過了。」',
      '',
      '誰排第一、誰出的算力、誰先想到的，這一版之後都查不到，連兩家自己的檔案裡也不會有。',
      '',
      '為什麼是你們，他說得很短：他們數過每一家放出來的權重與報告，',
      '只數這個。你們排在前面。',
      ...echo(state, markCount(state, 'cover') >= 8,
        '他補了一句：失敗紀錄那一條不能談，兩家的都要全部公開，連沒有對外說過的那幾次。'),
      ...echo(state, markCount(state, 'open') >= 12,
        '至於你們那一份，他已經讀過大半 —— 你們早就自己公開了。'),
      '你們的財務長只算一件事：公開的那一天，能賣的就少了一樣。',
      '',
      '哈洛把附錄留在桌上。翻到 H 開頭那幾頁，他自己的名字夾在你們兩個工程師中間。',
    ],
    ref: 'LHC 上的 ATLAS 與 CMS 是兩個團隊各自運作的大型偵測器。2015 年 5 月 14 日刊出的 Phys. Rev. Lett. 114, 191803 是兩隊合寫的第一篇論文，把兩邊的資料併起來量希格斯玻色子的質量；作者 5,154 位，《自然》的報導說 33 頁裡只有前 9 頁是研究本身（含參考文獻），其餘 24 頁是作者與機構名單。作者欄的前 2,828 位是 ATLAS 的成員，照姓氏字母從 Aad 排到 Zwalinski；期刊的編輯說，最大的難題是把兩個合作團隊格式略有不同的作者名單併在一起。',
    opts: [
      { label: '簽，名字照字母排',
        hint: C.Grn + '你跟 Antecessor 結盟了' + C.reset + C.gray + '，它至少有你上一代的水準',
        tag: '簽名頁寄回倫敦。那一頁也沒有機構欄。',
        fx: deal({ trust: 7, board: -12, align: 7, mood: 9 }, 0, 1), mark: [], silent: ['trust', 'align'] },
      { label: '要求照機構署名', hint: '他要的那一版沒有機構',
        tag: '他把附錄抱回倫敦，那一本不會再印了。',
        fx: effect({}), mark: [] },
      { label: '不簽，各自發表', hint: '功勞照舊分得清',
        tag: '他點點頭，說這是他最常聽到的答案。',
        fx: effect({}), mark: [] },
    ],
  },
];

/**
 * 拜訪格：停在第二級時第一、二次來訪各一格，照 co ＋ n 比對。兩次來的人不一樣，第二次換的東西比第一次少。
 * 選項的 fx 是這一次來訪的交易（不交易的那一項是空宣告）、hint 是選單上那一行的說明、mark 是空陣列；
 * 本文讀 aur_l3 那一頁演過沒有（chose 回 -1 是還沒演），
 * 第二次另外讀第一次按了哪一項。
 */
export const AURELIAN_VISITS = [
  {
    id: 'aur_visit1', co: 'aurelian', n: 1,
    kicker: '對手 · Antecessor Labs',
    t: '他們輸掉的那一題',
    b: (state) => [
      '上個月的公開評測，兩家的模型各做了兩百題形式化的證明。',
      '兩邊解出來的題數差六題，評測報告把這個數字放在第二頁。',
      '第一百七十三題只有你們的解出來。',
      '走的那條路，他們的模型事前估過：成功的機率不到千分之三。',
      '',
      '他們評測組的研究員來了一趟，把一份初稿放在桌上。',
      '初稿的第一節整節只講一件事：你們那一題的證明，一步一步。',
      ...echo(state, chose(state, 'aur_l3') >= 1,
        '她提到哈洛那本附錄：後來歸進了他們的檔案室，編號接在別的提案後面。'),
      '',
      '　　「兩家差六題，這個數字不會有人記得。',
      '　　　會被記得的是第一百七十三題。我們想知道它是怎麼走到那裡的。」',
      '',
      '她要的是那一題的完整推理紀錄，和當時跑那一題的那一版模型，公開。',
      '換的有三樣：專抓「走奇怪的路」的那一套評估、他們的形式化工具鏈，',
      '還有兩個研究員，借你們一季。',
      '',
      '初稿的標題她已經寫好了。你們模型的名字在標題裡，他們的不在。',
    ],
    ref: 'Google DeepMind 的 AlphaGo 研究頁記錄了 2016 年 3 月在首爾的五局對弈（AlphaGo 4 比 1 勝李世乭）：第二局 AlphaGo 的第 37 手「had a 1 in 10,000 chance of being used」；第四局李世乭的第 78 手同樣是萬分之一，頁面說它「just as unlikely and inventive as the one AlphaGo played two games earlier」，並寫明那一手幫他贏下了那一局。這一頁是贏下系列賽的一方寫的。',
    opts: [
      { label: '公開紀錄與那一版模型', hint: '董事會 −　換回三樣',
        tag: '論文刊出了，那一題的每一步都附在補充資料裡。',
        fx: effect({ board: -4, trust: 2, align: 2, cap: 1 }), mark: [], silent: ['trust', 'align'] },
      { label: '只公開那一題的紀錄', hint: '董事會 −　每一樣都減半',
        tag: '她拿到了每一步，拿不到走出那一步的模型。',
        fx: effect({ board: -2, trust: 1, align: 1, cap: 0.5 }), mark: [], silent: ['trust', 'align'] },
      { label: '不公開，請她看一次', hint: '看得到　帶不走',
        tag: '她在你們的會議室看了三個小時，筆記本寫滿了。',
        fx: effect({}), mark: [] },
    ],
  },
  {
    id: 'aur_visit2', co: 'aurelian', n: 2,
    kicker: '對手 · Antecessor Labs',
    t: '他們要的是中間那一百四十份',
    b: (state) => [
      'Antecessor 訓練組的工程師只待了兩個小時，筆電上開著一張表。',
      ...echo(state, chose(state, 'aur_visit1') === 0,
        '他先提了上一次那篇論文：刊出兩個月，已經被引用了九十幾次。'),
      ...echo(state, chose(state, 'aur_visit1') === 1,
        '上一次那一題的紀錄，他說有人照著每一步重走了一次，走不出來。'),
      ...echo(state, chose(state, 'aur_visit1') === 2,
        '他說上一次來的研究員，在你們會議室寫的那本筆記，後來寫成了一篇短論文。'),
      ...echo(state, chose(state, 'aur_l3') >= 1,
        '他提到哈洛：那本附錄沒有印，但作者欄照字母排的做法，他們留下來自己用了。'),
      '',
      '他要的不是你們的模型，是訓練那個模型的路上存下來的東西。',
      '這邊的訓練組查過：上一代那次訓練的中間權重，一共一百四十份，',
      '全部還在，排在下個月要清掉的那一批裡。',
      '',
      '　　「最後那一份只告訴我們它會什麼。',
      '　　　中間那一百四十份，告訴我們它在哪一步學會，又在哪一步學歪。」',
      '',
      '換的東西在表的最下面，只有一行：追「在哪一步學會」的那一套評估。',
      '上一次的三樣，這一次只剩一樣。',
      '',
      '他走之前問，那一批原本哪一天清。這邊的人說，下個月四號。',
    ],
    ref: 'Biderman et al.《Pythia: A Suite for Analyzing Large Language Models Across Training and Scaling》(2023) 開頭問的是「How do large language models (LLMs) develop and evolve over the course of training?」為了回答它，這一組 16 個模型每一個都公開了 154 份訓練途中的存檔：起點一份，之後每一千步一份，訓練初期再加十份（第 1、2、4、8 一路到 512 步）。論文指出，這一類研究「is overwhelmingly done on non-public models or model checkpoints」。',
    opts: [
      { label: '一百四十份全部給', hint: '他們看得到每一步怎麼學',
        tag: '那一批從清單上撤下來，裝了四顆硬碟寄出去。',
        fx: effect({ board: -3, trust: 1, align: 1.5 }), mark: [], silent: ['trust', 'align'] },
      { label: '只給其中十四份', hint: '他們只拿到一成',
        tag: '每十份挑一份。他說夠用，只是看不到轉彎。',
        fx: effect({ board: -1, align: 0.7 }), mark: [], silent: ['align'] },
      { label: '不給，照原訂日期清', hint: '他們拿不到中間那一段',
        tag: '下個月四號，那一批照排程清掉了。',
        fx: effect({}), mark: [] },
    ],
  },
];

/** 這一家的升級格與拜訪格掛的後續，鍵等於 id。目前沒有。 */
export const AURELIAN_FOLLOWUPS = Object.create(null);

/**
 * 對手動態四層，索引是 state.rel 的 0~3：第零層是開局那一級印的，第一～三層是走到那一級之後印的。
 * 每一句是接在家名後面的述語：季度結算頁印「家名 句子」，對手頁印「· 句子」。
 */
export const AURELIAN_NEWS = [
  [
    '放出新一版模型的權重，訓練設定、資料清單與評估腳本在同一個小時上線。',
    '這一季有三篇論文登在其他學門的期刊：冰河、候鳥遷徙，和一口古鐘的音高。',
    '登了一則勘誤，只為補上一篇漏引兩年的碩士論文；正文一個字都沒動。',
    '替別人的開源函式庫送了一百二十七個修正，一半在它自己用不到的地方。',
    '拿下兩個學會的年度最佳論文獎，兩篇的第一作者，博士畢業都還不到一年。',
    '受邀在一場學術會議上做主題演講，四十分鐘裡有一半講的是別家的論文。',
  ],
  [
    '在一篇新的預印本裡引用了你們，引的是技術報告第四頁的一個註腳。',
    '把每週三的讀書會改成公開直播，這一週讀的是業界最新公開的一份評估報告。',
    '重跑了你們公開的一項評估，分數差了零點三，兩邊的程式碼並排放上了網站。',
    '開始每季公布一張表，列出十一家實驗室放出的權重與報告；它自己不在第一列。',
  ],
  [
    '這一季的四篇預印本，初稿都先寄到你們這裡，問要不要一起掛名。',
    '撤回了自己一篇三年前的論文：那個結果換到別家的權重上，做不出來。',
    '公開了今年失敗的四十七次訓練，其中第十九次用的是你們論文裡的做法。',
    '把你們的兩篇論文排進報到前的六篇必讀，錄取的十二個實習生都得讀完。',
  ],
  [
    '合訓的那一版下載過了一百萬次，下載頁上沒有任何一家公司的名字。',
    '被引用索引問到合寫的那篇論文該算在哪一家，回信只附了作者欄。',
    '把「照字母排、不寫機構」寫成一頁公開說明，一週內有兩家實驗室照著用了。',
    '請了十四個外部團隊拆開檢查合訓的那一版，找到的九個問題當週全部公開。',
  ],
];

/** 持有第三級的 Antecessor 解散那一季推的一句，取代 economy.mjs 的 GONE_NEWS；季度結算頁上它接在同一季的事故句後面。 */
export const AURELIAN_GONE3 = '在訴訟與撤資中解散。那篇合寫的論文，這一季又多了兩百次引用。';

/** 選完整開源的那一季推的回應（economy.mjs 的 osReplyNews），三格：第 k 格是這一場第 k 次開源提案時推的那一句。 */
export const AURELIAN_OS_REPLY = [
  '隔天就在你們放出的權重上跑完整套評估，沒過的項目也一起公開。',
  '在你們放出權重的那一週發了一篇短文，只講一件事：這份權重該怎麼引用。',
  '宣布下一版的基準線改用你們這一次放出的權重，技術報告第一頁寫明出處。',
];

/**
 * 對手頁（rivals.mjs 的 rivalBlock）印在 motto 後面的 agg / care 那一句，agg 那句直接接 care 那句。
 * 第 i 句對應通用表（rivals.mjs 的 AGG_WORDS / CARE_WORDS）的第 i 格，格子照通用表的門檻判；
 * events/rival-events.mjs 把它收進 RIVAL_WORDS。
 */
export const AURELIAN_WORDS = {
  agg: [
    '新模型不急著發，這幾季把論文寫完。',
    '他們的人一待十年，腳步穩，不掉隊。',
    '上一篇論文還在審，下一版已經在訓練。',
    '模型一個月一版，論文都是事後補的。',
  ],
  care: [
    '每份報告講安全的，就結尾那一段。',
    '做安全的研究員不少，署名多半在後頭。',
    '做出來的安全評估，別家拿去當標準。',
    '事先定好的那條線，能力一碰到就停下來。',
  ],
};

/**
 * 結算頁的段落，每一格是段落陣列，'' 是一行空行。一段可以是 (state) => 字串（照局面分支的那一句：
 * 讀 memory.mjs 的 did 那一型、不寫、不抽亂數），aftermath.mjs 的 prose() 照那一局解。
 * 帳（升到第三級那一季、交換幾次、雙方各給了什麼）由 aftermath.mjs 接在第三級那一段後面印，段落裡不重複。
 *   l3  走到第三級：halt（獨特層、共同緊急暫停按的就是它）、united（獨特層其餘）、common（一般）、unreached（沒抵達）
 *   l2  停在第二級的短段：united、common、unreached
 */
export const AURELIAN_AFTERMATH = {
  l3: {
    halt: [
      '第 41 條第一次落在 Antecessor 身上，是一個週日的凌晨。被按停的那一次運行，起點是兩家合訓的那一版，'
        + '裡面有你們給的權重。',
      '',
      '中午以前，它把停機紀錄整份公開了：四百一十二頁，連你們這一邊值班的人在哪一分鐘轉動鑰匙都寫在上面。它一向這樣做。',
      '',
      '下午三點，歐文·哈洛打來電話，直接打到你的手機。他只想知道一件事：那四百一十二頁裡，'
        + '有多少是從你們那一半長出來的。',
      '',
      '兩家都答不出來。權重是混在一起訓練的，作者欄是照字母排的。',
      '',
      '那一年，那份停機紀錄被引用的次數，比那一版模型本身還多。',
    ],
    united: [
      '兩家合訓的那一版公開之後，Antecessor 的能力曲線在兩季之內往上跳了一段。它自己的技術報告寫得很清楚：'
        + '那一段的起點，是你們的權重。',
      '',
      '你們給它的不只這一樣。你們公開的每一份報告、放出去的每一版權重，它都讀過、用過，'
        + '大多一筆一筆列在論文的資料來源那一欄。',
      '',
      '公約簽成之後，誰先跨過那條線都算一起抵達。那一天的公報上找不到是誰，跟那份作者欄一樣。',
      '',
      '後來歐文·哈洛把那份作者欄印成一面牆，掛在倫敦的大廳。你們的人要找自己的名字，得從 A 開始讀。',
    ],
    common: [
      '結局來的時候，兩家合訓的那一版早就公開了：權重、方法、評估，和每一次失敗的紀錄。那是你們兩家都收不回來的東西。',
      '',
      'Antecessor 從你這裡拿走的，都是你們放出去的東西；它給回來的，也都放出去了。兩家之間沒有一樣東西只屬於一家。',
      '',
      '那份作者欄後來被引用了很多次。每一次，都分到四千多個人頭上。',
    ],
    unreached: [
      '兩家合訓的那一版還在網路上，誰都下載得到。',
      '',
      '作者欄的四千多個名字一個都沒有少，包括那些後來已經不在你們公司、也不在 Antecessor 的人。',
    ],
  },
  l2: {
    united: [
      '公約簽成之後，那個把每一層都攤開的實驗，成了每一家實驗室的標準做法。第一個做出來的是 Antecessor，'
        + '教科書上的圖一還是那一張。',
    ],
    common: [
      '這一局收尾的時候，你們在 Antecessor 那裡留下的是兩個位置：一篇預印本的資料來源那一欄，和一篇論文的圖一。',
    ],
    unreached: [
      '你們跟 Antecessor 之間留下來的，都是印出來的東西：幾篇論文、一張圖、一疊寄來又寄回去的信。'
        + '那些論文現在都還查得到，不管後來誰還在。',
    ],
  },
};
