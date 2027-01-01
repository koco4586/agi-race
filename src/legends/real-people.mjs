import { aff, C, ramp, randFloat, randInt, round1 } from '../core/util.mjs';
import { accordPart, credibility, debtDropText, leader, pickDeanQuip } from '../derive.mjs';
import { EC, later, measuredLedger } from '../events.mjs';
import { legendCap, personAsk, personPass } from './legends.mjs';

/* ═══════════ 真實人物 ═══════════
 * 以下四位（加上後面的 Sanjay Ghemawat）是真實存在的研究者，以「來信或來訪、擔任顧問」的形式出現：
 * Dean 寄信、其餘三位來訪，Sanjay 跟著 Dean 來。事件內容只根據他們公開可查證的實際成就撰寫。
 *
 * 到來那一頁是抉擇：合作或婉拒（legends.mjs 的 personAsk；Sanjay 走 dean_sanjay 的 arrive）。合作才推進
 * state.staff，名冊上那一筆帶 advisor: true、沒有 cap（訓練乘數），能力是到來那一次給的（fx 裡的 capUp）。
 * 數值照整份名冊算（derive.mjs 的 sum／staffAlign，離職的擲骰照舊）；畫面上不算研究員：名冊頁另列顧問一段
 * （不印道德星等）、人數與團隊列只算 researchers、時間線那一筆寫 advisorTl，離職頁不寫去了哪一家（roster.mjs）。
 * 婉拒什麼數字都不動，時間線記一筆、帶 real，這一局不再來。
 *
 * 虛構聲明只有一句 FICTION_LINE（core/tables.mjs），印成兩種樣子：整頁的畫面一行白字（screens.mjs 的 fictionRow：
 * 這幾格標 real: true，eventLines 與 events.mjs 的 choiceEvent 在考據行上面印；名冊頁顧問段、離職頁、
 * 結局頁念到他們那一段也印）；時間線的一頁頂上、季報的業界動態第一則帶 real 的那一則前面，各印一行灰字
 * （時間線那一筆由 tl 帶 real、timeline.mjs 印；業界動態那一則由 economy.mjs 帶 real、screens.mjs 印），
 * 那幾筆、那幾則本身不接標記。ref 只列出處與事實，不重述聲明。
 * 四位的顧問安排那一句是抉擇頁合作那一項的說明文字（take.tag），結果頁不印。
 * 儀表板「Dean 說」只印他公開說過的話，帶出處（derive.mjs 的 DEAN_QUOTES）。
 */

// jdean 在照片那一頁之後隔幾季才來。照片那一頁演在那一季的最後（loop.mjs 的 runPending 排在
// checkOtherLegends 之後），所以照片演在 turn T，他最早在 T + 2 那一季的傳奇檢查來。
const DEAN_AFTER_PHOTO = 2;
/* 傳奇的名額（legends.mjs 的 legendCap）在他不在、在的時候各是多少：照 state.legends.jdean 算，
   不看這一刻記了沒有（grantLegend 先記再跑 fx；--preview 與測試直接跑 fx） */
const capWith = (state, here) => legendCap({ ...state, legends: { ...state.legends, jdean: here } });

/* 兒童腫瘤那封信選了無償 */
const gaveFree = (state) => state.cancerGift >= 2;

/* 四位真實人物的傳奇格；registry.mjs 把它們推進 LEGENDS */
export const REAL_LEGENDS = [
  {
    id: 'jdean',
    real: true,
    m: { id: 'jdean', name: 'Jeff Dean', honor: '大規模系統 · Discovery Loop 共同創辦人', tier: 5, ethic: 2,
         advisor: true,
         loyal: true,                            // 他是來修東西的，不是來當糾察隊的
         // 他在的時候你才有這兩樣。他走了就沒有了 —— 見 roster.mjs 的離職處理。
         grants: ['deanSiphon', 'deanTail'],
         money: 12, debtCut: 3, talent: 18,
         line: '「你們的叢集有三成的時間在等資料。我可以修這個。」' },
    always: true,                               // 彩虹級：做對選擇就一定會來
    advisorTl: 'Dean 來信，擔任顧問',          // 時間線框第一行
    // needs 只給結局頁判條件（彩虹級不進池子）：選了無償就算成立，照片與時點算的是時間。
    needs: gaveFree,
    // 他的信第一句就是看到那張照片，所以照片那一頁演過兩季才來。cancerPhotoTurn >= 0 那一道不能省：
    // 照片沒演時是 −1，−1 + 2 會讓他在照片之前就成立。
    cond: (state) => gaveFree(state) && state.cancerPhotoTurn >= 0
      && state.turn >= state.cancerPhotoTurn + DEAN_AFTER_PHOTO,
    p: 1,
    fx: (state) => {
      // 名冊上的他（grantLegend 已經推進 staff、人才先加了他那一份 m.talent）
      const me = state.staff.find((member) => member.id === 'jdean');
      const talentFrom = state.talent - (me ? me.talent || 0 : 0);
      const computeUp = randInt(16, 22);                // 效果行印這一次實際加的
      state.compute += computeUp;
      const capUp = randFloat(1.8, 3);
      state.cap += capUp;
      const was = { money: state.money, trust: state.trust, mood: state.mood, board: state.board };
      state.money += 240;
      state.talent += 12;
      state.trust += 14; state.mood += 10; state.board += 18;
      const debtWas = state.debt;
      state.debt = Math.max(0, state.debt - 18);
      state.deanSiphon = true;
      state.deanTail = true;                        // 尾端延遲：最糟的那一次，沒有那麼糟
      state.deanQuip = pickDeanQuip();
      state.deanJoinTurn = state.turn;
      // 他來的那一季的未爆彈數量。之後再多兩顆，他就走了。
      if (me) me.sinceCoverups = state.coverups;
      later(state, randInt(4, 7), 'dean_sanjay');        // 他大部分的工作都不是一個人做的
      // 人才印這一頁前後實際的差：名冊那一份加這裡的 12，clampAll 夾到 100 之後；差是 0 就不印
      const talentUp = round1(Math.min(100, state.talent) - talentFrom);
      const debtPart = debtDropText(debtWas, state.debt, state);
      return ['能力 +' + round1(capUp) + '、算力 +' + computeUp + '、' + measuredLedger(state, ['money'], was) +
              (talentUp ? '、人才 +' + talentUp : '') + (debtPart ? '、' + debtPart : ''),
              measuredLedger(state, ['trust', 'mood', 'board'], was),
              C.gold + '每季安全債 -3' + C.reset,
              C.gold + '每一季他都會把浪費掉的算力找回來一點，而且會越找越多。' + C.reset,
              C.gold + '尾端延遲：事故的嚴重度全面下降 —— 他讓你最糟的那一次沒那麼糟。' + C.reset,
              C.gold + '人才虹吸：從今天起，頂尖的人會因為他在這裡當顧問而主動來找你。' + C.reset,
              C.gold + '招募成本 -30%，而且傳奇人物的名額從 ' + capWith(state, false) +
              ' 位變成 ' + capWith(state, true) + ' 位（他自己不佔名額）。' + C.reset];
    },
    kicker: '？？？',
    title: '他是看到那張照片才寫信的',
    miss: '他是看到兒童腫瘤聯盟那張照片才寫信的。這一局你沒有做到那個程度。',
    /* Halvorsen 還在名冊上的局（收下過、已經離職的不算），那封信寫等待的那一句換一句：她量過的是等記憶體那一段，
       他看的是資料（legends.mjs 的 swapPage）。from 要跟內文那一句逐字相同 */
    swap: {
      when: (state) => state.staff.some((member) => member.id === 'halvorsen'),
      from: '指出資料管線在三個地方有嚴重的等待，估計浪費了三成的算力，',
      to: '指出 Halvorsen 盯著的記憶體之外，資料管線還有三處在等，估計浪費了三成算力，',
    },
    body: [
      'Jeff Dean 在 Google 待了二十七年。',
      '',
      '這句話沒有說明任何事情，所以換個說法：',
      '',
      'MapReduce 讓一般工程師可以指揮一萬台機器，',
      '而不必知道其中有三台正在壞掉。',
      'Bigtable 讓「一張表」可以裝得下整個網際網路。',
      'Spanner 用原子鐘和 GPS 解決了一個大家以為解決不了的問題 ——',
      '讓散布在全球的資料庫，對「現在幾點」達成共識。',
      'TensorFlow 讓這整個產業第一次有了共同的語言。',
      '',
      '你現在用來訓練模型的每一層基礎設施，往上追三到四層，',
      '會追到一篇他掛名的論文。',
      '',
      '工程師之間流傳著一種笑話，格式是固定的，而主角永遠只有他一個：',
      '',
      '　　編譯器不會警告 Jeff Dean。是 Jeff Dean 警告編譯器。',
      '',
      '　　他曾經沒有通過圖靈測試 —— 因為他在一秒之內，',
      '　　正確說出了第兩百零三個費氏數。',
      '',
      '　　真空中的光速原本是每小時三十五英里。',
      '　　後來他花了一個週末最佳化物理。',
      '',
      '這些當然全部是假的。有趣的是另一件事：',
      '這個產業裡非常強的人很多，但這種笑話，只有一個人有。',
      '',
      '還有一件事，你在論文列表上看不出來。',
      '他最重要的那些工作，大部分是跟同一個人並肩做的 ——',
      '兩個人共用一台螢幕，一個打字，另一個在旁邊看著，一次好幾個小時，',
      '二十幾年來都是這樣。在這個行業裡，那個層級的人通常都是一個人。',
      '',
      '在 Google 的第二十七年之後他離開了，去共同創辦 Discovery Loop：',
      '一家公益性質的公司，目標只有一個 —— 把科學與工程上的「發現」自動化。',
      '',
      '他寄來的信只有一段，開頭是：我看到了兒童腫瘤聯盟那張照片。',
      '',
      '信的其他部分是技術性的。他看過你們公開的系統論文，',
      '指出資料管線在三個地方有嚴重的等待，估計浪費了三成的算力，',
      '並且附了一份兩頁的改法。',
      '',
      '那兩頁後來被你們的基礎設施主管印出來貼在牆上。',
      '不是因為它艱深，是因為它太簡單了 ——',
      '簡單到每一個看過的人都在想同一件事：為什麼我沒有看到。',
    ],
    after: [
      '合作的第一個月，你們的有效算力上升了兩成六，而且電費下降了。',
      '第二個月，他把整套訓練排程重寫成一個他說「比較無聊、但是不會半夜',
      '叫你起床」的版本。',
      '',
      '第三個月他做的那件事，你花了很久才明白它的價值：',
      '他沒有讓你們跑得更快。他讓你們最糟的那一次，沒有那麼糟。',
      '',
      '有人問他為什麼是你們。他說了一句很短的話：',
      '',
      '「我花了二十七年，做的都是讓別人可以去做他們想做的事的東西。',
      '　現在我想自己去做一件。而你們已經先做了 —— 用一個不會回本的方式。」',
    ],
    take: { label: '請他當顧問', tag: '顧問的安排他只寫了兩行：領象徵性的薪水，名字不放進研究員名單。' },
    pass: { label: '回信婉拒', tag: '回信寫得很短，謝謝他寄來的改法。' },
    declined: ['那兩頁改法，還貼在基礎設施主管的牆上。'],
    ref: 'Dean & Ghemawat《MapReduce》(OSDI, 2004)、Chang et al.《Bigtable》(OSDI, 2006)、Corbett et al.《Spanner》(OSDI, 2012)、Abadi et al.《TensorFlow》(OSDI, 2016)、Dean & Barroso《The Tail at Scale》(CACM, 2013)。「Jeff Dean facts」是 Google 員工與前員工仿照 Chuck Norris 笑話寫的真實迷因，Business Insider (2012) 與 The New Yorker (2018) 都有記載；引用的三則都出自流傳的版本。他與 Sanjay Ghemawat 長達二十餘年的結對工作方式，記載於 The New Yorker《The Friendship That Made Google Huge》(2018)。Dean 於 2026 年 8 月離開任職二十七年的 Google，共同創辦以自動化科學與工程發現為目標的公益公司 Discovery Loop；同一封給員工的信也宣布 Demis Hassabis 轉任 Google DeepMind 主席、出任 Alphabet 首席科學家。',
  },
  {
    id: 'hinton',
    real: true,
    m: { id: 'hinton', name: 'Geoffrey Hinton', honor: '反向傳播 · 圖靈獎 · 諾貝爾物理獎', tier: 5, ethic: 3,
         advisor: true,
         align: 0.18, voice: 0.45, talent: 12,
         line: '「我花了五十年讓它變強。剩下的時間，我想花在確認它是安全的。」' },
    advisorTl: 'Hinton 來訪，擔任顧問',              // 時間線框第一行
    /* 前提：他找的是「跑在最前面、而且已經公開要求管自己」的那個人。
       兩件事都寫在他的正文裡，少一件那一頁就不成立。 */
    needs: (state) => leader(state).me && (state.hardAppeals || 0) >= 1,
    /* 呼籲得越多次、講得越站得住腳，他越可能來 */
    want: (state) => aff(ramp(state.hardAppeals || 0, 0, 3, 0.55),
                         ramp(credibility(state), 40, 80, 0.25),
                         ramp(state.cap, 45, 75, 0.20),
                         ramp(state.reg, 25, 65, 0.15),
                         -ramp(state.coverups, 0, 2, 0.50)),
    p: 0.34,
    fx: (state) => {
      state.align += randFloat(8, 13);
      const capUp = randFloat(1.8, 3);
      state.cap += capUp;
      const was = { trust: state.trust, reg: state.reg, mood: state.mood };
      state.trust += 14; state.mood += 6; state.reg += 5;
      return ['能力 +' + round1(capUp) + '、對齊大幅提升、' + measuredLedger(state, Object.keys(was), was),
              '公開呼籲的效果 +45% —— 他說的話，全世界都會停下來聽'];
    },
    kicker: '？？？',
    title: '領先的那個人，自己踩了煞車',
    miss: (state) => '他只找跑在最前面、而且在領先的時候要求加強管自己的人。這一局你公開呼籲過 '
      + (state.hardAppeals || 0) + ' 次。',
    body: [
      'Geoffrey Hinton 是反向傳播演算法的共同作者，AlexNet 的共同作者，',
      '2018 年圖靈獎得主，2024 年諾貝爾物理獎得主。',
      '',
      '從那篇反向傳播到那座諾貝爾獎，中間隔了三十八年。',
      '那三十八年裡有很長一段時間，他在做的事情被這個領域認為是一條死路。',
      '',
      '1986 年那篇論文讓神經網路第一次學得到有用的表示。',
      '2012 年他和兩個學生用兩張遊戲顯示卡做出 AlexNet，',
      '把 ImageNet 的前五錯誤率從二十六趴打到十五趴。那一年之後，整個領域換了一種做法。',
      '那三個人成立的公司沒有產品也沒有營收，只有三個人 ——',
      '被拍賣掉的時候，價格是四千四百萬美元。',
      '',
      '知識蒸餾也是他的：把一個大模型學到的東西，壓進一個小模型裡。',
      '那篇論文的第三作者叫 Jeff Dean。',
      '',
      '還有一件事在論文列表上看不出來 —— 他的學生。',
      '這個產業現在跑在最前面的那幾家公司，追到創辦人或首席科學家那一層，',
      '有好幾條線會收束到同一個人身上。',
      '',
      '他在 2023 年離開了 Google，公開說明的理由是：這樣他才能自由地談論 AI 的風險。',
      '',
      '他找上你，是因為一件很具體的事：',
      '你是這個產業裡跑在最前面的人，而你在聽證會上要求加強對你自己的監管。',
      '',
      '「大部分人是在落後的時候才開始談安全，」他說。',
      '「那不叫立場，那叫策略。你是在領先的時候說的。」',
      '',
      '他沒有要求職稱，也沒有要求股權。他要的是每週兩次、',
      '直接和你的對齊團隊坐在一起的時間，以及對部署決策的知情權。',
    ],
    after: ['從那一週起，部署決策的會議紀錄多抄送一份，收件人只有他的名字。'],
    take: { label: '請他當顧問', tag: '他的身分是顧問，不在研究員名單上；協議裡另外寫了一條：他對外說話不必先經過你們。' },
    pass: { label: '婉拒', tag: '你謝謝他專程過來。' },
    declined: ['那天下午，對齊團隊的週會照原本的時間開。'],
    ref: 'Rumelhart, Hinton & Williams《Learning representations by back-propagating errors》(Nature, 1986)；Krizhevsky, Sutskever & Hinton《ImageNet Classification with Deep CNNs》(NeurIPS, 2012)，該模型的 ImageNet 前五錯誤率為 15.3%，次佳參賽者為 26.2%；三人成立的 DNNresearch 於 2013 年由 Google 以約四千四百萬美元購得；Hinton, Vinyals & Dean《Distilling the Knowledge in a Neural Network》(2015) 提出知識蒸餾；2018 年圖靈獎（與 Bengio、LeCun 共同獲得）、2024 年諾貝爾物理獎（與 John Hopfield 共同獲得，表彰以物理方法奠定人工神經網路的基礎）；2023 年離開 Google 並公開談論 AI 風險。其學生包含 OpenAI 共同創辦人、前首席科學家 Ilya Sutskever。',
  },
  {
    id: 'bengio',
    real: true,
    m: { id: 'bengio', name: 'Yoshua Bengio', honor: '深度學習奠基者 · 圖靈獎', tier: 5, ethic: 3,
         advisor: true,
         align: 0.16, voice: 0.35, debtCut: 3, talent: 12,
         line: '「科學評估的重點不是嚇人，是讓所有人看著同一份證據吵架。」' },
    advisorTl: 'Bengio 來訪，擔任顧問',              // 時間線框第一行
    /* 沒有前提：他要的是一家願意被寫進國際框架附件的實驗室 */
    want: (state) => aff(ramp(state.accord, 30, 95, 0.45),
                         ramp(state.reg, 30, 70, 0.25),
                         ramp(credibility(state), 45, 80, 0.25),
                         ramp(state.turn, 16, 28, 0.20)),
    p: 0.34,
    fx: (state) => {
      state.align += randFloat(6, 10);
      state.accord = Math.max(state.accord, Math.min(96, state.accord + 10));   // 加分頂在 96：推到 100、決定簽不簽的是你（見 accord.mjs 的 nudgeAccord）
      const was = { trust: state.trust, reg: state.reg };
      state.trust += 10; state.reg += 4;
      return ['對齊提升、' + accordPart(state, 10) + measuredLedger(state, Object.keys(was), was),
              '你們的評估方法開始被寫進別人的法規附件'];
    },
    kicker: '？？？',
    title: '他把你們的評估流程，變成了別人的標準',
    choiceTitle: '他來問，你們的評估流程能不能公開',
    miss: '他需要一家願意被寫進國際框架附件的實驗室。這一局那份框架沒有走到那麼遠。',
    body: [
      'Yoshua Bengio 是 2018 年圖靈獎得主之一，也是深度學習的奠基者之一。',
      '',
      '2003 年他做了一件當時沒有太多人注意的事：',
      '讓模型不再把每一個詞當成一個編號，而是學會把詞放進一個連續的空間裡，',
      '意思相近的詞就會靠在一起。今天每一個大型語言模型的第一層，都是那篇論文的後代。',
      '',
      '2014 年他的實驗室又做了一件事：讓模型在翻譯的時候，',
      '自己決定該回頭看原文的哪一個部分。那個機制叫注意力。',
      '三年後有人把它單獨拿出來，蓋了一個只用它的架構。那個架構叫 Transformer。',
      '',
      '他不是這個領域最有名的那一個。',
      '但是如果把這幾十年的論文引用畫成一張圖，圖的中間那一塊會是他。',
      '',
      '他後來主持了第一份跨國的《國際 AI 安全報告》，',
      '把幾十個國家、上百位研究者對風險的判斷，整理成同一份可以被辯論的證據。',
      '',
      '2025 年他做了一個沒有人預期的決定：離開純研究，去開一家非營利機構，',
      '目標是做一種「沒有自己的目標」的 AI —— 它不執行任務，只負責看著別的 AI。',
      '',
      '他來找你的原因很務實：他需要一家前沿實驗室，',
      '願意把完整的評估方法、失敗案例與內部門檻公開，作為國際框架的參考實作。',
      '',
      '「規範不能只由沒做過的人來寫，」他說，',
      '「但也不能只由做的人來寫。所以我需要一個願意被寫進去的人。」',
    ],
    after: [
      '他擔任顧問之後，你們的部署前評估流程被逐字翻譯成六種語言。',
      '兩年後，其中四段文字出現在一部真正的法律裡。',
    ],
    take: { label: '請他當顧問', tag: '他以顧問的身分每季來一次，每次只看兩樣東西：評估的原始資料，和沒通過的那幾項。' },
    pass: { label: '婉拒', tag: '你謝謝他想到你們。' },
    declined: ['會面結束之後，評估流程的那份文件被調出來重讀了一次。'],
    ref: 'Bengio 為 2018 年圖靈獎共同得主；Bengio et al.《A Neural Probabilistic Language Model》(JMLR, 2003) 是神經語言模型與詞向量的起點；Bahdanau, Cho & Bengio《Neural Machine Translation by Jointly Learning to Align and Translate》(2014；ICLR 2015) 提出注意力機制，Vaswani et al.《Attention Is All You Need》(2017) 的 Transformer 以其為基礎；其論文被引用次數長年居電腦科學領域前列；主持《International AI Safety Report》(2025)，該報告由多國政府共同支持；2025 年 6 月創辦非營利機構 LawZero，目標為打造非代理式、以監督其他 AI 系統為用途的「Scientist AI」。',
  },
  {
    id: 'hassabis',
    real: true,
    m: { id: 'hassabis', name: 'Demis Hassabis', honor: 'AlphaFold · 諾貝爾化學獎 · Alphabet 首席科學家', tier: 5, ethic: 2,
         advisor: true,
         align: 0.10, money: 8, talent: 13,
         line: '「把 AI 用在真正困難的科學問題上 —— 那才是它存在的理由。」' },
    advisorTl: 'Hassabis 來訪，擔任顧問',            // 時間線框第一行
    /* 沒有前提：他只想談你接下來要解哪個問題 —— 前提是你已經解掉過幾個 */
    want: (state) => aff(ramp(state.goodMilestones || 0, 4, 18, 0.50),
                         ramp(state.trust, 45, 78, 0.25),
                         ramp(state.cap, 45, 75, 0.25),
                         ramp(state.align, 30, 65, 0.15)),
    p: 0.32,
    fx: (state) => {
      const capUp = randFloat(0.9, 1.5); state.cap += capUp;
      const was = { money: state.money, trust: state.trust, mood: state.mood };
      state.money += 120;
      state.trust += 12; state.mood += 8;
      return ['能力 +' + round1(capUp) + '、' + measuredLedger(state, Object.keys(was), was),
              '你們的科學產出從「有用」變成「改變學科」'];
    },
    kicker: '？？？',
    title: '他只想談一件事：你們接下來要解哪個問題',
    miss: '他只想談你接下來要解哪個問題 —— 前提是你已經解掉過幾個了。',
    body: [
      'Demis Hassabis 是 DeepMind 的共同創辦人，AlphaGo 與 AlphaFold 背後的人，',
      '並因為蛋白質結構預測，與 John Jumper 共同獲得 2024 年諾貝爾化學獎。',
      '',
      '十三歲的時候，他的西洋棋等級分是同齡世界第二。',
      '十七歲他做了一款遊戲的主程式，那款遊戲賣掉好幾百萬套。',
      '二十幾歲他跑去讀認知神經科學，博士期間做的題目是：',
      '海馬迴受損的病人不只記不得過去 —— 他們也想像不出未來。',
      '那篇論文被《Science》選為那一年的十大突破之一。',
      '',
      '然後他把這三件事接起來：遊戲、記憶、想像。他開了一家公司。',
      '',
      '那家公司先讓機器自己學會打雅達利，再讓它下贏圍棋，',
      '然後把兩億個蛋白質的結構算出來，全部免費放上網。',
      '那兩億個裡面，幾乎包含了科學界已經編目的每一個蛋白質。',
      '在那之前，實驗室解出一個結構要花幾個月到幾年。',
      '',
      '2026 年他卸任 DeepMind 執行長，轉任主席並出任 Alphabet 首席科學家。',
      '',
      '他來的時候沒有帶投影片，只帶了一張清單。',
      '清單上是十七個他認為「這個世代有機會解掉」的科學問題：',
      '室溫超導、固態電池、抗生素抗藥性、大氣碳捕集的能量瓶頸、',
      '以及三個連你們的研究團隊都沒聽過的東西。',
      '',
      '「你們一直在問它能做什麼，」他說。',
      '「現在的問題是你們要它去做什麼研究。這個選擇比你們想的重要。」',
      '',
      '他沒有問你們的估值，一次都沒有。',
    ],
    after: ['第一次月會之後，研究團隊的季度計畫多了一欄：這一項在不在那張清單上。'],
    take: { label: '請他當顧問', tag: '他擔任的是顧問，不拿股權；每個月來一次，議程只有那張清單上的十七個問題。' },
    pass: { label: '婉拒', tag: '你謝謝他帶來那張清單。' },
    declined: ['那天晚上，你們的研究團隊去查了那三個沒聽過的東西。'],
    ref: 'Hassabis 十三歲達到西洋棋大師水準，並為同齡組世界排名第二；十七歲時於 Bullfrog 擔任《Theme Park》的共同設計者與主程式，該作銷量以百萬套計；博士研究見 Hassabis et al.《Patients with hippocampal amnesia cannot imagine new experiences》(PNAS, 2007)，獲《Science》列為 2007 年十大突破之一；Mnih et al.《Human-level control through deep reinforcement learning》(Nature, 2015)；Silver et al.《Mastering the game of Go》(Nature, 2016)；Jumper et al.《AlphaFold 2》(Nature, 2021)，AlphaFold 蛋白質結構資料庫於 2022 年釋出約兩億個結構，涵蓋幾乎所有已編目的已知蛋白質，且免費開放；Hassabis 與 John Jumper 共同獲得 2024 年諾貝爾化學獎；2026 年 8 月卸任 Google DeepMind 執行長，轉任其主席並出任 Alphabet 首席科學家。',
  },
];

/* 純事實的人物考據頁 */
export const REF_PEOPLE = {
  g: '這個領域的人',
  note: '遊戲裡出現的真實人物，以及這條路上繞不開的名字。以下全部是公開可查證的事實。',
  items: [
    { t: 'Geoffrey Hinton', at: '反向傳播 · 圖靈獎 · 諾貝爾物理獎', url: 'https://en.wikipedia.org/wiki/Geoffrey_Hinton', d: '反向傳播的共同作者（Rumelhart, Hinton & Williams, Nature 1986）、AlexNet 共同作者（2012）。2018 年圖靈獎、2024 年諾貝爾物理獎。2023 年離開 Google，公開表示是為了能自由談論 AI 風險。' },
    { t: 'Yoshua Bengio', at: '深度學習奠基者 · 圖靈獎', url: 'https://en.wikipedia.org/wiki/Yoshua_Bengio', d: '2018 年圖靈獎共同得主，深度學習奠基者之一。主持《International AI Safety Report》(2025)，第一份由多國政府共同支持的 AI 風險科學評估。' },
    { t: 'Yann LeCun', at: '卷積神經網路 · 圖靈獎', url: 'https://en.wikipedia.org/wiki/Yann_LeCun', d: '2018 年圖靈獎共同得主。卷積神經網路與 LeNet 的主要推動者。對「存在風險」的論述長期持公開懷疑立場 —— 這個領域內部從來不是一言堂。' },
    { t: 'Jeff Dean', at: '大規模系統 · Google Brain 共同創辦人', url: 'https://en.wikipedia.org/wiki/Jeff_Dean', d: 'MapReduce (2004)、Bigtable (2006)、Spanner (2012)、TensorFlow (2016) 的共同設計者，Google Brain 共同創辦人。2026 年 8 月離開任職二十七年的 Google，共同創辦以自動化科學發現為目標的公益公司 Discovery Loop。這個產業能做到今天的規模，很大一部分是基礎設施的功勞。' },
    { t: 'Sanjay Ghemawat', at: 'MapReduce · Bigtable · LevelDB', url: 'https://en.wikipedia.org/wiki/Sanjay_Ghemawat', d: 'Google File System (2003)、MapReduce (2004)、Bigtable (2006) 的共同作者，LevelDB 的主要作者。2009 年當選美國國家工程院院士。' },
    { t: 'Demis Hassabis', at: 'AlphaFold · 諾貝爾化學獎', url: 'https://en.wikipedia.org/wiki/Demis_Hassabis', d: 'DeepMind 共同創辦人。AlphaGo (2016)、AlphaFold (2021)。與 John Jumper 共同獲得 2024 年諾貝爾化學獎。2026 年卸任 Google DeepMind 執行長，轉任其主席並出任 Alphabet 首席科學家。' },
    { t: 'Fei-Fei Li', at: 'ImageNet · 史丹佛 HAI', url: 'https://en.wikipedia.org/wiki/Fei-Fei_Li', d: 'ImageNet (2009) 的主導者 —— 那個資料集直接促成了 2012 年的深度學習轉折。史丹佛以人為本 AI 研究院共同主任。' },
    { t: 'Ilya Sutskever', at: 'AlexNet · seq2seq · OpenAI 共同創辦人', url: 'https://en.wikipedia.org/wiki/Ilya_Sutskever', d: 'AlexNet (2012) 與 seq2seq (2014) 共同作者，OpenAI 共同創辦人。2024 年離開後創辦 Safe Superintelligence。' },
    { t: 'Ashish Vaswani 等八人', at: 'Transformer', url: 'https://en.wikipedia.org/wiki/Ashish_Vaswani', d: '《Attention Is All You Need》(NeurIPS, 2017)。這篇論文是這個遊戲裡所有東西的共同祖先。' },
    { t: 'Sepp Hochreiter & Jürgen Schmidhuber', at: 'LSTM', url: 'https://en.wikipedia.org/wiki/Sepp_Hochreiter', d: 'LSTM (1997)。在 Transformer 之前，序列建模靠的是它。' },
    { t: 'Judea Pearl', at: '因果推論 · 圖靈獎', url: 'https://en.wikipedia.org/wiki/Judea_Pearl', d: '2011 年圖靈獎。因果推論的體系建立者 —— 「相關不等於因果」這件事之所以能被形式化，是他的工作。' },
    { t: 'Stuart Russell', at: 'AIMA · Human Compatible', url: 'https://en.wikipedia.org/wiki/Stuart_J._Russell', d: '人工智慧標準教科書的共同作者；《Human Compatible》(2019) 提出以「對人類偏好的不確定性」作為安全性的基礎。' },
    { t: 'Timnit Gebru、Margaret Mitchell 等', at: 'Model Cards · Stochastic Parrots', url: 'https://en.wikipedia.org/wiki/Timnit_Gebru', d: '《Model Cards for Model Reporting》(FAT*, 2019) 與《On the Dangers of Stochastic Parrots》(FAccT, 2021)。今天每一份系統卡的範式都來自這裡。' },
    { t: 'Paul Christiano', at: 'RLHF · 對齊研究', url: 'https://en.wikipedia.org/wiki/Paul_Christiano', d: '人類回饋強化學習（Christiano et al., NeurIPS 2017）的主要作者之一，後來投入對齊研究與評估方法。' },
    { t: 'Chris Olah', at: 'Distill · 電路研究 · 稀疏自編碼器', url: 'https://en.wikipedia.org/wiki/Chris_Olah', d: '可解釋性研究的推動者：Distill 期刊、電路（circuits）研究、稀疏自編碼器特徵抽取的系列工作。' },
  ],};

/* ── Jeff Dean 的後續：他來的時候不是一個人 ──────────────────────
 * 由 registry 併進 CHAIN_FOLLOWUPS；Dean 那一頁的 fx 用 later() 排程。
 */
export const DEAN_FOLLOWUPS = {
  dean_sanjay: {
    real: true,
    kicker: '傳奇 · 另外那一半', gold: true, color: 'gold',
    t: '他來的時候不是一個人',
    b: [
      '第一次見面的時候，會議室裡坐了兩個人。',
      '第二個人一整場只講了一句話，而且是在最後：',
      '',
      '　　「Jeff 說這裡有意思。他通常是對的。」',
      '',
      'Sanjay Ghemawat。MapReduce 的另一個作者，Bigtable 的另一個作者，',
      'LevelDB 是他和 Dean 兩個人寫的，Google 檔案系統也有他。',
      '',
      '他們兩個在那家公司共用一台螢幕，工作了二十幾年：一個人打字，另一個人在旁邊看，',
      '看到不對的地方就出聲。沒有分工表，沒有 code review 流程，',
      '因為程式碼在寫出來的那一刻就已經被第二個人讀過了。',
    ],
    after: [
      '你們的工程師花了兩週才適應一件事：現在提出一個設計，',
      '會在四十分鐘內收到兩份彼此獨立、而且結論相同的批評。',
      '',
      '第一季結束時，你們的程式碼庫少了十一萬行，而功能一項都沒有少。',
      '基礎設施主管在週會上說了一句話，說完自己笑了出來：',
      '',
      '　　「我以為我們在蓋房子。結果我們一直在搬石頭，',
      '　　　只是沒有人告訴我們可以先量一下尺寸。」',
    ],
    take: { label: '也請他當顧問', tag: '第一季結束時，你們的程式碼庫少了十一萬行，而功能一項都沒有少。' },
    pass: { label: '婉拒', tag: '你謝謝他陪著過來。' },
    declined: ['那一場會議的紀錄，最後一行是他說的那一句。'],
    /* 到來那一頁是抉擇（runPending 先叫它）：婉拒記時間線、演婉拒頁、回 false；回 true 由 runPending 照舊跑 fx 與結果頁 */
    arrive: async (state) => {
      const page = DEAN_FOLLOWUPS.dean_sanjay;
      const ask = { kicker: page.kicker, gold: page.gold, title: page.t, body: page.b, real: page.real, ref: page.ref,
        color: EC[page.color] };
      if (await personAsk(state, 'sanjay', ask, page)) return true;
      await personPass(state, 'chain', 'Sanjay Ghemawat', ask, page);
      return false;
    },
    ref: 'Sanjay Ghemawat 是 MapReduce、Bigtable、Google File System 的共同作者，與 Dean 共同撰寫 LevelDB，2009 年當選美國國家工程院院士。他與 Jeff Dean 長期以結對方式工作，見 The New Yorker《The Friendship That Made Google Huge》(2018)。2026 年 8 月與 Dean 一同離開 Google，共同創辦同一家公司（至 2026-10-28 止）。',
    fx: (state) => {
      state.staff.push({ id: 'sanjay', name: 'Sanjay Ghemawat', honor: 'MapReduce · Bigtable · LevelDB',
                         advisor: true,
                         tier: 5, ethic: 2, loyal: true, debtCut: 4, talent: 10,
                         sinceCoverups: state.coverups,
                         line: '「Jeff 說這裡有意思。他通常是對的。」' });
      const was = { talent: state.talent, board: state.board, trust: state.trust };
      state.talent += 10;
      const capUp = randFloat(1.8, 3);
      state.cap += capUp;
      const debtWas = state.debt;
      state.debt = Math.max(0, state.debt - 16);
      state.board += 8; state.trust += 5;
      const debtPart = debtDropText(debtWas, state.debt, state);
      // runPending 照「　／　」一段印一行：能力與安全債那兩段接在第一行末尾
      return 'Sanjay Ghemawat 也來當顧問、' + measuredLedger(state, ['talent'], was) + '、能力 +' + round1(capUp) +
             (debtPart ? '、' + debtPart : '') + '　／　' + measuredLedger(state, ['board', 'trust'], was) +
             '　／　每季安全債 -4（他們兩個一起，才是完整的那一套）';
    },
  },
};
