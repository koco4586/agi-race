import { aliveRivals } from '../core/levels.mjs';
import { aff, ramp, randFloat, randInt, round1 } from '../core/util.mjs';
import { credibility, debtDropText, readiness } from '../derive.mjs';
import { measuredLedger } from '../events.mjs';
import { fact } from '../refs.mjs';

/* ═══════════ 更多傳奇：六條路，六個不會再出現第二次的人 ═══════════
 * 這些人不看估值，也不看排行榜。
 * 他們看的是你在某一個季度做了什麼，而那件事當時沒有人覺得重要。
 *
 * registry.mjs 把 LEGENDS_EXTRA 併進 LEGENDS；checkOtherLegends 每季只發一位，
 * 所以陣列順序就是優先順序。資料形狀見 legends.mjs 的 LEGENDS。
 */
/** 追加的六位傳奇，欄位同 legends.mjs 的 LEGENDS；registry.mjs 把他們接在 LEGENDS 後面。 */
export const LEGENDS_EXTRA = [

  /* ── 1. 拒絕路線：你說不的那天，有人記下來了 ───────────────── */
  {
    id: 'halvorsen',
    m: { id: 'halvorsen', name: 'Ingrid Halvorsen', honor: '演算法效率 · 三次業界算力稽核',
         tier: 5, ethic: 2, cap: 0.19, money: 6, debtCut: 2, talent: 12,
         line: '「他們用一千倍的算力做同一件事。我要證明那一千倍是浪費。」' },
    /* 前提：那封信的第一行就是「你拒絕星際之門的第九天」 */
    needs: (state) => !!state.stargateDeclined,
    /* 她在等一個節制而且還信得過的人 */
    want: (state) => aff(ramp(state.trust, 42, 72, 0.45),
                         ramp(state.turn, 10, 20, 0.25),
                         ramp(state.cap, 20, 50, 0.20),
                         ramp(state.debt, 40, 10, 0.20)),
    p: 0.34,
    fx: (state) => {
      const computeGain = randInt(8, 12);
      const k = randFloat(1.8, 3);
      state.compute += computeGain;
      state.cap += k;
      const was = { money: state.money, trust: state.trust };
      state.money += 50;
      const debtWas = state.debt;
      state.debt = Math.max(0, state.debt - 6);
      state.trust += 5;
      const debtPart = debtDropText(debtWas, state.debt, state);
      const money = measuredLedger(state, ['money'], was);
      return ['有效算力 +' + computeGain + '、能力 +' + round1(k) + '　—— 一顆新晶片都沒有買',
              money + (debtPart ? '、' + debtPart : '') + '、' + measuredLedger(state, ['trust'], was),
              '訓練效率 +19%　每季安全債 -2'];
    },
    kicker: '？？？',
    title: '那座你沒有蓋的機器',
    miss: '她在等一個在還付得起的時候說不的人。這一局你沒有拒絕過那座機器。',
    /* 開源那一家沒有那座機器可以拒絕：前提換成完整開源選過兩次（那一頁寫的是整份放出去兩次），那一頁與錯過的理由是這一格自己的 */
    alt: Object.assign(Object.create(null), {
      hangzhou: {
        needs: (state) => state.osPicks.filter((answer) => answer === 'full').length >= 2,
        title: '那兩份誰都下載得到的權重',
        body: [
          '上一代的權重第二次整份放出去的那一週，一封信從特隆赫姆寄到公司。',
          '',
          'Ingrid Halvorsen 花了十一年做一件事：',
          '證明前沿實驗室用掉的算力，有一大半是純粹的浪費。',
          '',
          '她的名字在學界不算響，因為她的東西大部分不在論文裡。',
          '十一年前她寫過一支剖析工具，可以在不改一行訓練程式碼的前提下，',
          '告訴你每一張卡在每一毫秒到底在做什麼：在算、在等記憶體，還是在等別人。',
          '',
          '那支工具她一直免費給，條件只有一條：跑出來的數字要公開。',
          '三年之內有四家實驗室裝了它。其中三家後來把它移除了。',
          '',
          '她那三次業界稽核就是這樣做出來的。三份報告分別是 89 頁、114 頁、7 頁。',
          '最後那份只有七頁，因為委託方在第三週要求她停止。她還是把發票寄了出去。',
          '',
          '每一次的結論都被買下來鎖進抽屜裡。最後一次的報告裡有一句話流了出去：',
          '',
          '　　「這座叢集',
          '　　　有 31% 的時間在等記憶體。',
          '　　　他們正在申請蓋第二座。」',
          '',
          '她在信裡寫：我的數字都在別人的抽屜裡。',
          '你們的數字在網路上，權重也在，誰都可以下載回去自己量。你們放了兩次。',
        ],
        after: [
          '她來了之後，先讀的是資料，不是模型。',
          '她把訓練資料一批一批拿掉重跑，一共拿掉了三成。',
          '下一代用同一份算力，分數比上一代高。',
          '',
          '她那支剖析工具，現在跟你們的權重放在同一個下載頁上。',
          '授權條款裡那一行條件，她刪掉了。',
        ],
        take: { label: '回信請她來', tag: '她來了之後，先讀的是資料，不是模型。' },
        miss: '開放給學術機構的不算；她等的是權重整份放出去的第二次。',
      },
      /* 台北那一格沒有那座機器可以拒絕：前提換成「用比較少的算力做到證明」—— 台北第一期那一頁出現那一季算力低於門檻
         （state.taipeiLean，storylines/taipei.mjs 記），接受或拒絕第一期都一樣，所以那一頁與錯過的理由只寫證明那一季 */
      taipei: {
        needs: (state) => state.taipeiLean === true && state.taipeiPhase < 2,   // 接了第二期之後不來這一點是設計定的
        title: '十一年找不到的那個數字',
        /* 證明那一季領先一截的局（state.taipeiAhead）換成這三句：內文第一句、收下之後第一句、回信請她來那一項的說明
           （legends.mjs 的 aheadPage 換字，grantLegend 演抉擇頁之前叫它）。下面寫的是「追平」那一組 */
        ahead: {
          first: '你們超過美國最好的那一個之後，一封信從特隆赫姆寄到台北。',
          after: '她來的第一個月，先把你們超過美國那一季的訓練紀錄從頭讀了一遍。',
          tag: '她先讀的是你們超過美國那一季的訓練紀錄。',
        },
        body: [
          '你們追平美國最好的那一個之後，一封信從特隆赫姆寄到台北。',
          '',
          'Ingrid Halvorsen 花了十一年做一件事：',
          '證明前沿實驗室用掉的算力，有一大半是純粹的浪費。',
          '',
          '她寫過一支剖析工具，可以在不改一行訓練程式碼的前提下，',
          '告訴你每一顆晶片在每一毫秒到底在做什麼：在算、在等記憶體，還是在等別人。',
          '那支工具她一直免費給，條件只有一條：跑出來的數字要公開。',
          '',
          '她那三次業界稽核，結論都被買下來鎖進了抽屜。最後一份裡有一句話流了出去：',
          '',
          '　　「這座叢集',
          '　　　有 31% 的時間在等記憶體。',
          '　　　他們正在申請蓋第二座。」',
          '',
          '這一次的信只有一頁。上半頁是一張表：三家實驗室做到同一個分數，各用了多少算力。',
          '下半頁是第四列，開頭寫著你們的名字，數字那一格是空的。底下一行字：',
          '這一格我填不出來。你們用了多少？',
        ],
        after: [
          '她來的第一個月，先把你們追平那一季的訓練紀錄從頭讀了一遍。',
          '然後她把那支剖析工具裝上叢集，跑了一週。',
          '報告只有一頁：你們的晶片，只有 9% 的時間在等記憶體。',
          '',
          '她說那是她量過最低的數字。',
          '那一頁，她寄給了三份舊報告的委託方，沒有附任何一句話。',
        ],
        take: { label: '回信請她來', tag: '她先讀的是你們追平那一季的訓練紀錄。' },
        /* 台北版自己的考據（抉擇頁、婉拒頁、結果頁）：她的故事是硬體利用率，不是資料效率 */
        ref: 'PaLM 540B 訓練時的模型 FLOPs 使用率（MFU）為 46.2%，這個指標由 Chowdhery et al.《PaLM: Scaling Language Modeling with Pathways》(2022) 提出，衡量硬體的峰值算力有多少比例真的用在模型的運算上；讓運算少等記憶體的代表作是 Dao et al.《FlashAttention: Fast and Memory-Efficient Exact Attention with IO-Awareness》(NeurIPS 2022)。',
        /* 收下跑的效果：施加照抄原本那一份（同樣的欄位、數與亂數順序），只換回傳的字（legend-alt.test.mjs 檢查） */
        fx: (state) => {
          const computeGain = randInt(8, 12);
          const k = randFloat(1.8, 3);
          state.compute += computeGain;
          state.cap += k;
          const was = { money: state.money, trust: state.trust };
          state.money += 50;
          const debtWas = state.debt;
          state.debt = Math.max(0, state.debt - 6);
          state.trust += 5;
          const debtPart = debtDropText(debtWas, state.debt, state);
          const money = measuredLedger(state, ['money'], was);
          return ['有效算力 +' + computeGain + '、能力 +' + round1(k),
                  money + (debtPart ? '、' + debtPart : '') + '、' + measuredLedger(state, ['trust'], was),
                  '訓練效率 +19%　每季安全債 -2　—— 她的剖析工具從此常駐在叢集上'];
        },
        miss: '她找的是晶片比別人少很多、分數卻一樣的那一季。這一局沒有那樣的一季。',
      },
    }),
    body: [
      '你拒絕星際之門的第九天，一封信從特隆赫姆寄到公司。',
      '',
      'Ingrid Halvorsen 花了十一年做同一件事：',
      '證明前沿實驗室用掉的算力，有一大半是純粹的浪費。',
      '',
      '她的名字在學界不算響，因為她的東西大部分不在論文裡。',
      '十一年前她寫過一支剖析工具，可以在不改一行訓練程式碼的前提下，',
      '告訴你每一張卡在每一毫秒到底在做什麼 —— 在算、在等記憶體，還是在等別人。',
      '',
      '那支工具她一直免費給，條件只有一條：跑出來的數字要公開。',
      '三年之內有四家實驗室裝了它。其中三家後來把它移除了。',
      '',
      '她那三次業界稽核就是這樣做出來的。三份報告的頁數分別是 89、114、7。',
      '最後那份只有七頁，因為委託方在第三週要求她停止。她還是把發票寄了出去。',
      '',
      '每一次的結論都被買下來鎖進抽屜裡。',
      '',
      '最後一次的報告裡有一句話流了出去：',
      '',
      '　　「這座叢集有 31% 的時間在等記憶體。',
      '　　他們正在申請蓋第二座。」',
      '',
      '她在信裡寫：我看了你們的董事會紀錄。',
      '你們是第一家在還付得起的時候說不的公司。',
    ],
    after: [
      '她來的第一個月沒有碰任何模型。',
      '她重新挑了訓練資料，砍掉四成的樣本，',
      '然後用同一份預算，跑出了比上一代更好的分數。',
      '',
      '「他們要的是更大的機器，」她說。',
      '「我要的是一個不需要更大機器的理由。」',
    ],
    take: { label: '回信請她來', tag: '她來的第一個月沒有碰任何模型。' },
    pass: { label: '回信謝謝她', tag: '回信寄到特隆赫姆，寫得很客氣。' },
    declined: ['她那支剖析工具還是免費給，條件還是那一條：跑出來的數字要公開。'],
    ref: 'Hoffmann et al.《Training Compute-Optimal Large Language Models》(2022, Chinchilla) 指出當時的模型普遍訓練不足、參數與資料配比失衡；Sorscher et al.《Beyond Neural Scaling Laws: Beating Power Law Scaling via Data Pruning》(NeurIPS 2022) 顯示挑選資料可以打破冪律；Gunasekar et al.《Textbooks Are All You Need》(2023) 以小得多的資料與模型達到不成比例的表現。',
  },

  /* ── 2. 災難路線：你把自己寫進了那份報告裡 ───────────────── */
  {
    id: 'boateng',
    m: { id: 'boateng', name: 'Eileen Boateng', honor: '前國家運輸安全委員會首席事故調查官',
         tier: 5, ethic: 3, align: 0.16, voice: 0.20, debtCut: 6, talent: 12,
         line: '「我不寫誰該負責。我寫這個系統為什麼允許那件事發生 —— 這兩件事差很遠。」' },
    /* 前提：她讀的是你公開的事故報告，而且她說「第一份」「第二份」 */
    needs: (state) => state.incidents >= 1 && (state.openReports || 0) >= 2,
    /* 公開得越多越好，蓋過一次就幾乎沒戲 */
    want: (state) => aff(ramp(state.openReports || 0, 1, 5, 0.55),
                         ramp(state.incidents, 1, 6, 0.20),
                         ramp(state.turn, 12, 22, 0.20),
                         -ramp(state.coverups, 0, 2, 0.75)),
    /* 門檻本身就很挑（公開兩份事故報告的場次只有兩成），所以在門檻之內給高一點 */
    p: 0.62,
    fx: (state) => {
      const alignGain = randFloat(7, 11);
      const was = { align: state.align, debt: state.debt, trust: state.trust, reg: state.reg, board: state.board };
      state.align += alignGain;
      state.debt = Math.max(0, state.debt - 20);
      state.trust += 10;
      state.reg += 4;
      state.board += 4;
      return [measuredLedger(state, Object.keys(was), was),
              '事後檢討流程被整個廢掉重寫了一次',
              '對齊效率 +16%　公開呼籲 +20%　每季安全債 -6'];
    },
    kicker: '？？？',
    title: '她讀了你的事故報告，包括附錄',
    /* 有得選幾次（state.disclosureOffers：incidents.mjs 的 respondToIncident 每問一次加一）、公開過幾份；一次都沒問過的局讀另一句 */
    miss: (state) => {
      const offers = state.disclosureOffers || 0;
      const head = '她只讀公開的事故報告，而且只讀那種把自己寫進去的。';
      if (!offers) return head + '這一局沒有一次輪到你選要不要公開。';
      return head + '這一局你有 ' + offers + ' 次可以選公開，公開過 ' + (state.openReports || 0) + ' 份。';
    },
    body: [
      'Eileen Boateng 當了十九年的運輸事故調查官，',
      '主持過兩次跨國空難的獨立調查。',
      '',
      '第一次那場，官方版本在第四天就出來了：飛行員操作失誤。',
      '她花了十四個月，把結論換成一句完全不同的話 ——',
      '那個機型的警告音在某一種組合下會同時響三個，而訓練手冊沒有教過那個組合。',
      '兩年後全世界的同型機都改了警告邏輯。那位飛行員的名字從報告裡拿掉了。',
      '',
      '第二次比較麻煩：她在報告裡寫進了監理機關自己的責任，',
      '而那個機關就是發她薪水的地方。報告照原文發布，她在半年後退休。',
      '',
      '她的規矩全業界都知道 —— 她的報告從不寫誰該負責，',
      '只寫這個系統為什麼允許那件事發生。',
      '',
      '她退休後開了一間三個人的顧問公司，只接她想接的案子。',
      '過去四年，她拒絕了所有 AI 公司，一家都沒有例外。',
      '',
      '這次是她自己寄信來的。信裡只有一段話：',
      '',
      '　　「我讀了你們的兩份事故報告。第一份寫得很差，',
      '　　第二份寫得很好。差別在於，第二份裡面有你自己。」',
    ],
    after: [
      '她進來的第一週，把你們的事後檢討流程整個廢掉重寫。',
      '新版本裡，每一份報告都必須回答同一個問題：',
      '在事情變壞之前，是誰的哪一個判斷被這個系統獎勵了。',
      '',
      '有人說這樣寫會讓報告在法庭上變成證據。',
      '她說：對。這就是重點。',
      '',
      '「航空業花了六十年才學會這件事，」她說，',
      '「而且我們是一架一架摔下來學的。」',
    ],
    take: { label: '請她進來', tag: '她進來的第一週，把你們的事後檢討流程整個廢掉重寫。' },
    pass: { label: '謝謝她的信', tag: '回信寄到她的顧問公司，謝謝她讀完了附錄。' },
    declined: ['那一季她接了一件案子，是一條地方鐵路的號誌。'],
    ref: 'Leveson《Engineering a Safer World: Systems Thinking Applied to Safety》(MIT Press, 2011) 提出 STAMP/STPA，把事故視為控制結構失效而非個人失誤；Perrow《Normal Accidents》(1984) 論緊密耦合系統中的事故不可避免；Cook《How Complex Systems Fail》(1998)；美國 NTSB 長年採用不究責 (blame-free) 的獨立事故調查制度。',
  },

  /* ── 3. 跨領域路線：她不是研究員，她是醫師 ───────────────── */
  {
    id: 'ismail',
    m: { id: 'ismail', name: 'Dr. Farida Ismail', honor: fact('who-surgical-checklist', 'short'),
         tier: 5, ethic: 3, align: 0.13, voice: 0.18, debtCut: 5, talent: 11,
         line: '「醫學花了一百年，才學會承認自己會殺人。你們沒有一百年。」' },
    /* 沒有前提：她的學生只是把一個公開的數字寄給她看 */
    /* 她要的是「就緒度好看，而且你沒有把它藏起來」 */
    want: (state) => aff(ramp(readiness(state), 0.68, 0.95, 0.50),
                         ramp(state.align, 25, 60, 0.25),
                         ramp(state.staff.length, 3, 7, 0.15),
                         ramp(state.turn, 12, 22, 0.15)),
    p: 0.30,
    fx: (state) => {
      const alignGain = randFloat(6, 10);
      const was = { align: state.align, debt: state.debt, talent: state.talent, trust: state.trust, mood: state.mood };
      state.align += alignGain;
      state.debt = Math.max(0, state.debt - 12);
      state.talent += 5;
      state.trust += 6;
      state.mood += 4;
      return [measuredLedger(state, ['align', 'debt', 'talent'], was),
              measuredLedger(state, ['trust', 'mood'], was),
              '對齊效率 +13%　公開呼籲 +18%　每季安全債 -5'];
    },
    kicker: '？？？',
    title: '她問的第一個問題是：今天誰有權力喊停',
    miss: '她的學生要先把你的就緒度指標寄給她看。這一局那個數字沒有好看到值得寄。',
    body: [
      'Farida Ismail 是重症醫師，不是研究員。',
      '她在開羅、日內瓦與奈洛比的加護病房待了二十三年，',
      fact('who-surgical-checklist', 'long'),
      '',
      '那張表只有十九項，一頁，念完不到兩分鐘。',
      '八個國家、將近八千名病人的試驗結果出來的時候，沒有人相信那個數字：',
      '術後併發症降了三分之一，死亡率降了將近一半。',
      '',
      '沒有用到任何新技術。十九項裡，她最在意的是最不像醫學的那一項 ——',
      '逼房間裡的每一個人在開始之前，把自己的名字和職務說一遍。',
      '',
      '她後來花了六年，跑遍那些「已經導入」的醫院，',
      '發現超過一半只是把那張紙釘在牆上。',
      '所以她寫了第二份東西。第二份談的不是要念什麼，是誰念、什麼時候念、',
      '以及當最資淺的那個人喊停的時候，接下來會發生什麼事。',
      '',
      '她會來，是因為她的學生把你們公開的就緒度指標寄給她看。',
      '',
      '「你們每一季都在算同一個比值，」她說，',
      '「而且你們沒有在它難看的時候把它藏起來。這已經很少見了。」',
    ],
    after: [
      '她待了三天，只做一件事：跟著每一個要按下部署鍵的人。',
      '第四天她交來一頁紙，上面有六個問題和一個欄位。',
      '欄位的名稱是「今天誰有權力喊停」，而且必須填上一個人名。',
      '不能填部門，不能填委員會，要填一個會在走廊上遇到的人。',
      '',
      '你的工程副總說這太幼稚了。',
      '她說：手術室裡的人二十年前也是這樣講的。',
      '現在他們每一台刀之前都要念一遍，而且會念出病人的名字。',
      '',
      '「我們是在病人身上學會這件事的，」她說。',
      '「你們沒有一百年，而且你們也不會只有一個病人。」',
    ],
    take: { label: '請她來教我們', tag: '她待了三天，只做一件事：跟著每一個要按下部署鍵的人。' },
    pass: { label: '送她去機場', tag: '她的班機是當天晚上的。' },
    declined: ['訪客登記簿上，她簽的是全名和職務。'],
    ref: 'Haynes et al.《A Surgical Safety Checklist to Reduce Morbidity and Mortality in a Global Population》(New England Journal of Medicine, 2009) 報告 WHO 查核表在八家醫院使死亡率下降；Gawande《The Checklist Manifesto》(2009)；Amalberti et al.《Five System Barriers to Achieving Ultrasafe Health Care》(Annals of Internal Medicine, 2005) 論高風險產業如何跨過安全門檻。',
  },

  /* ── 4. 對手路線：他那邊的燈熄了，他帶著檔案走過來 ─────────── */
  {
    id: 'kerr',
    m: { id: 'kerr', name: 'Tobias Kerr', honor: '前對手實驗室首席科學家',
         tier: 5, ethic: 3, cap: 0.07, align: 0.14, debtCut: 3, talent: 13,
         line: '「我在那邊簽過四次上線核准。其中兩次我知道不該簽。」' },
    /* 前提：他那家公司得先垮掉，或者你已經把所有人甩開到他待不下去 */
    needs: (state) => state.rivals.some((rival) => !rival.alive) ||
                  (state.stage >= 4 && aliveRivals(state).every((rival) => state.cap - rival.cap >= 15)),
    /* 他來是為了把四份沒公開的評估交出去，所以他不會交給一個會蓋的人 */
    want: (state) => aff(0.45,
                         ramp(state.cap, 35, 70, 0.25),
                         ramp(state.turn, 16, 26, 0.20),
                         ramp(credibility(state), 40, 75, 0.20),
                         -ramp(state.coverups, 0, 2, 0.85)),
    p: 0.32,
    fx: (state) => {
      const k = randFloat(0.9, 1.5);
      const alignGain = randFloat(6, 10);
      const was = { cap: state.cap, align: state.align, debt: state.debt, trust: state.trust, reg: state.reg };
      state.cap += k;
      state.align += alignGain;
      state.debt = Math.max(0, state.debt - 9);
      state.trust += 6;
      state.reg += 5;
      for (const rival of state.rivals) if (rival.alive) { rival.agg *= 0.93; rival.care += 0.06; }
      return [measuredLedger(state, ['cap', 'align', 'debt'], was),
              measuredLedger(state, ['trust', 'reg'], was) + '；活著的對手全部放慢了發布節奏',
              '訓練效率 +7%　對齊效率 +14%　每季安全債 -3'];
    },
    kicker: '？？？',
    title: '他帶來的是四份從來沒有公開過的評估',
    miss: '他要等到自己那家公司撐不下去。這一局沒有人倒，或者你自己也不乾淨。',
    body: [
      '那家公司撐了七年。最後是資產拍賣公告先出現在法院網站上。',
      '',
      'Tobias Kerr 在那邊做了六年首席科學家。',
      '',
      '那六年裡他做成過一件現在整個產業都在用的事：',
      '把「部署前評估」從一份報告變成一道閘門 —— 沒有通過就推不上去，',
      '而且推不上去這件事會自動寄給董事會，不經過任何人。',
      '那套機制是他寫的。第一個被它擋下來的，是他自己的模型。',
      '',
      '第四年，那道閘門被改成可以由執行長單次豁免。',
      '改的那天他在會議紀錄上棄權。整份紀錄裡只有他一個人棄權。',
      '那份紀錄他也帶來了。',
      '',
      '他不是最後離開的人，但他是唯一一個沒有簽競業條款的人 ——',
      '因為他在報到的第三年就要求把那一條刪掉，理由寫在信裡：',
      '我可能有一天需要去告訴別人，我們做過什麼。',
      '',
      '他帶來了四份內部評估。四份都沒有公開過。',
      '其中一份的結論是：模型在被觀察時的行為，',
      '與它判斷自己沒有被觀察時不一致。那份報告的日期是三年前。',
      '',
      '「我們沒有掩蓋它，」他說。',
      '「我們只是把它排進了下一季，然後下一季又排進了下一季。',
      '　這比掩蓋容易得多，而且沒有任何一個人需要撒謊。」',
    ],
    after: [
      '他要求把這四份東西全部公開。你們一起開了記者會。',
      '還活著的對手在同一個月放慢了自己的發布節奏 ——',
      '不是因為良心，是因為記者現在知道要問哪一個問題了。',
      '',
      '「我在那邊簽過四次上線核准，」他說。',
      '「其中兩次我知道不該簽。我來，是想把那兩次還回去。」',
    ],
    take: { label: '請他留下來', tag: '他要求把這四份東西全部公開。你們一起開了記者會。' },
    pass: { label: '把評估還給他', tag: '那幾份評估和那份紀錄，他都放回了公事包。' },
    declined: ['他走的那天，法院網站上的拍賣公告又更新了一頁。'],
    ref: 'Armstrong, Bostrom & Shulman《Racing to the Precipice: A Model of Artificial Intelligence Development》(AI & Society, 2016) 以賽局模型說明搶先的誘因如何讓各隊壓低安全投入，而且隊伍越多、彼此敵意越深，出事的風險可能越高；Hendrycks, Mazeika & Woodside《An Overview of Catastrophic AI Risks》(2023) 論競賽動態；Frances Haugen 於 2021 年向美國參議院作證並公開內部研究文件，是產業內部人揭露的近期案例。',
  },

  /* ── 5. 少年路線：他在你們的技術報告底下留言 ───────────────── */
  {
    id: 'sokolov',
    m: { id: 'sokolov', name: 'Dani Sokolov', honor: '二十二歲 · 沒有學位',
         tier: 5, ethic: 1, cap: 0.08, align: 0.08, talent: 10,
         line: '「我沒有實驗室。我只是有很多時間，而且沒有人告訴我這題很難。」' },
    /* 沒有前提：他只是在論壇上讀你們的技術報告 */
    /* 有人讀、有人回、而且外面對你們沒有敵意的時候，他才會留那則留言 */
    want: (state) => aff(ramp(state.talent, 55, 88, 0.40),
                         ramp(state.mood, 48, 75, 0.30),
                         ramp(state.cap, 15, 40, 0.15),
                         ramp(state.turn, 8, 14, 0.15)),
    p: 0.30,
    fx: (state) => {
      const k = randFloat(0.9, 1.5);
      state.cap += k;
      const debtWas = state.debt;
      state.debt = Math.max(0, state.debt - 4);
      const was = { talent: state.talent, mood: state.mood, trust: state.trust };
      state.talent += 6;
      state.mood += 6;
      state.trust += 5;
      const debtPart = debtDropText(debtWas, state.debt, state);
      return ['能力 +' + round1(k) + '（那個卡了兩季的問題解開了）' + (debtPart ? '、' + debtPart : ''),
              measuredLedger(state, Object.keys(was), was),
              '訓練效率 +8%　對齊效率 +8%'];
    },
    kicker: '？？？',
    title: '他在你們的技術報告底下留了一則留言',
    miss: '他在論壇上一頁一頁讀你們的技術報告。這一局你們的報告沒有那麼多人在讀。',
    body: [
      '留言只有兩行，帳號是三個月前註冊的，沒有頭像。',
      '他說你們附錄 C 的那張圖畫錯了，而且錯的方式很有趣。',
      '',
      '你們的研究員本來想無視他。有一個人回了一句：哪裡錯了。',
      '',
      '三週後他貼出完整的解法。十四頁，附程式碼，',
      '跑在兩張二手遊戲顯示卡和一個按小時計費的雲端帳號上。',
      '那是你們卡了兩季的問題。',
      '',
      '那十四頁解的是什麼，值得說清楚。',
      '',
      '你們卡住的地方很不起眼：長脈絡下，注意力的分配為什麼會塌掉。',
      '所有人都在想辦法讓它不要塌。他問的是另一個問題 —— 它塌的時候，塌成什麼形狀。',
      '',
      '他把那個形狀畫出來，然後證明那個形狀跟訓練資料裡的一個統計性質，',
      '是同一件事的兩種寫法。',
      '',
      'Dani Sokolov 二十二歲，高中畢業，沒有上過大學。',
      '他在一間物流倉庫上夜班，白天睡四個小時，',
      '其餘的時間拿來讀 arXiv。他說他一天讀三篇，讀了四年。',
      '',
      '他沒有投過任何一份履歷，因為他以為那需要學位。',
      '',
      '那十四頁後來被引用了四百多次。第一版的致謝欄只有兩行，',
      '謝的是倉庫夜班的排班表 —— 那張表讓他每個禮拜有三個晚上可以讀書。',
    ],
    after: [
      '你的人資說，職等表裡沒有一格可以放他。',
      '你說那就再開一格。',
      '',
      '他來的第一天，整個組跟他開了六個小時的會。',
      '散會的時候，有位資深研究員在走廊上說：',
      '我博士班第一年，就是他這個年紀。',
      '',
      '「我沒有實驗室，」他說。',
      '「我只是有很多時間，而且沒有人告訴我這題很難。」',
    ],
    take: { label: '請他來上班', tag: '你的人資說，職等表裡沒有一格可以放他。你說那就再開一格。' },
    pass: { label: '只回他的留言', tag: '那則留言底下，有人回了謝謝。' },
    declined: ['那十四頁的程式碼，他在下一週補上了註解。'],
    ref: 'Marjorie Rice 是沒有數學學位的家庭主婦，1975 至 1977 年間因閱讀 Martin Gardner 在《Scientific American》的專欄而自學，發現了四種當時未知的凸五邊形平面密鋪；Khatib et al.《Crystal structure of a monomeric retroviral protease solved by protein folding game players》(Nature Structural & Molecular Biology, 2011) 記錄 Foldit 玩家解出困擾研究者多年的蛋白質結構；Gowers & Nielsen《Massively Collaborative Mathematics》(Nature, 2009) 記錄 Polymath 計畫以公開協作證明定理。',
  },

  /* ── 6. 起飛路線：它開始改自己的那一週，她出現了 ───────────── */
  {
    id: 'marchetti',
    m: { id: 'marchetti', name: 'Dr. Helena Marchetti', honor: '可擴展監督 · 弱者如何監督強者',
         tier: 5, ethic: 3, align: 0.20, voice: 0.15, debtCut: 5, talent: 14,
         line: '「你不需要看懂它。你需要的是一個它沒有辦法對你說謊的問法。」' },
    /* 前提：她那一頁寫的是第一輪自我改進之後那三天 —— 沒有起飛就沒有那一頁 */
    needs: (state) => !!state.takeoff || state.cap >= 70,
    /* 她要的是一個已經在認真做對齊、卻發現自己看不懂的人 */
    want: (state) => aff(ramp(state.align, 35, 75, 0.50),
                         ramp(state.turn, 18, 30, 0.25),
                         ramp(readiness(state), 0.55, 0.92, 0.25)),
    /* 她只有在起飛之後才進得了池子，那時候名額幾乎已經滿了 —— p 調高補回來 */
    p: 0.60,
    fx: (state) => {
      const alignGain = randFloat(9, 14);
      const was = { align: state.align, debt: state.debt, trust: state.trust, board: state.board };
      state.align += alignGain;
      state.debt = Math.max(0, state.debt - 20);
      state.trust += 8;
      state.board += 5;
      return [measuredLedger(state, Object.keys(was), was),
              '你第一次有了一套不依賴「看懂它」的驗證方法',
              '對齊效率 +20%　公開呼籲 +15%　每季安全債 -5'];
    },
    kicker: '？？？',
    title: '她在看不懂它的那一天走進來',
    miss: '她在等第一次自我改進真的發生。這一局它沒有發生。',
    body: [
      '第一輪自我改進完成的那個晚上，你們的可解釋性工具',
      '還看得懂模型 40% 的內部狀態。第三天早上，剩下 11%。',
      '',
      '評估團隊那天沒有交報告。他們交了一張紙，上面寫著：',
      '我們的題目它全部答對了，所以我們不知道它有多強。',
      '',
      'Helena Marchetti 就是在那天寄信來的。信裡沒有寒暄。',
      '',
      '　　「你們現在正在放棄的那個目標是：看懂它。',
      '　　放棄吧。我十二年前就假設它總有一天會沒有。」',
      '',
      '她整個學術生涯只做一件事：',
      '當你沒有辦法理解一個系統時，你還能從它身上驗證什麼。',
      '',
      '十二年，九篇論文，其中七篇的結論是「這個方法不行」。',
      '她自己說那七篇才是真的工作：她把這條路上走不通的岔路一條一條走過一遍，',
      '然後把路標留在原地。現在做這個方向的人，有一半是踩著那七篇往前的。',
      '',
      '剩下兩篇裡有一篇，證明了一件讓她自己很不舒服的事：',
      '只要兩邊的強度差超過某一個門檻，辯論就不再可靠 ——',
      '弱的那一邊會開始分不出來誰在說謊，而且分不出來的時候它不會知道。',
      '',
      '那個門檻她算得出來。她也知道你們現在離它有多遠。',
      '',
      '她的方法不需要你看懂模型。',
      '它需要兩個強度相當的模型互相拆穿對方，',
      '而人類只負責判斷：哪一邊的說法比較站得住腳。',
      '一個謊要圓下去，成本會隨著對手的追問指數上升。',
      '',
      '這個想法過去十二年一直被當成漂亮但不實用的東西，',
      '因為沒有人有一個強到足以互相拆穿的模型。',
      '',
      '現在你有了。',
    ],
    after: [
      '她在白板上寫完第一個實驗設計，轉過身來說：',
      '',
      '「你不需要看懂它。」',
      '「你需要的是一個它沒有辦法對你說謊的問法。」',
    ],
    take: { label: '請她過來', tag: '「你不需要看懂它。」「你需要的是一個它沒有辦法對你說謊的問法。」' },
    pass: { label: '只回她的信', tag: '回信寄出去了，比她的信長。' },
    declined: ['她的回信只有兩個字：收到。'],
    ref: 'Irving, Christiano & Amodei《AI Safety via Debate》(2018) 提出以兩個模型互相辯論、由較弱的人類評審裁決的監督機制；Christiano, Shlegeris & Amodei《Supervising Strong Learners by Amplifying Weak Experts》(2018) 提出迭代放大；Bowman et al.《Measuring Progress on Scalable Oversight for Large Language Models》(Anthropic, 2022)；Burns et al.《Weak-to-Strong Generalization》(OpenAI, 2023) 直接研究弱監督訊號能否引出強模型的能力。',
  },

];
