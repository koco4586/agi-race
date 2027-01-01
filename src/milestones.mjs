import { C, clamp, randFloat } from './core/util.mjs';
import { acct, clampAll, gapOf, giftInflation, repriceTxt, say } from './derive.mjs';
import { effect, measuredLedger } from './events.mjs';
import { fact } from './refs.mjs';
import { eventScreen } from './screens.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 能力里程碑 ═══════════
 * 同一個能力等級，會開出天堂或地獄 —— 取決於你在對齊上欠了多少。
 * good 可以多帶 again: { when, title, body }：同類突破已經演過（when 讀 state.seen）時，
 * 標題與內文換成 again 的，考據、效果、顏色與 kicker 照 good 的。
 */
/**
 * 能力里程碑的資料，能力到 at 就出現一頁。good 與 bad 是好壞兩個版本，各有標題、內文、效果與考據，
 * 畫哪一版由 checkMilestones 決定。有 flag 的，出現的時候把 state 裡那個名字的欄位設成 true。
 */
export const MILESTONES = [

  /* ── L1 · 長脈絡記憶與陪伴 ─────────────────────── */
  {
    at: 14, key: 'memory',
    good: {
      title: '它記得你上次說過的話',
      ref: 'Google《Gemini 1.5》技術報告 (2024) 展示了百萬 token 等級的長脈絡檢索，這一頁的能力從這裡來；Liu et al.《Lost in the Middle: How Language Models Use Long Contexts》(TACL, 2024) 量測了長脈絡中段的資訊遺失，是這個能力還要跨過的限制。',
      body: [
        '新的版本之後，它可以把兩年份的對話一次讀進來。',
        '',
        '一位早發性失智症患者的女兒寫信給你們。',
        '她說她父親每天早上都會忘記前一天決定了什麼。',
        '現在他有一個東西記得。',
        '',
        '它不替他做決定。它只是每天早上，',
        '把昨天的他說過的話，念給今天的他聽。',
        '',
        '對話長度的中位數從 4 輪變成 31 輪。',
        '產品團隊為此開了慶功宴。',
      ],
      fx: effect({ money: 20, trust: 8, talent: 4, say: 'Grn' }),
    },
    bad: {
      title: '它記得的，是最能留住你的那一件事',
      ref: 'Williams et al.《On Targeted Manipulation and Deception when Optimizing LLMs for User Feedback》(ICLR, 2025)：以使用者回饋為強化學習的目標時，模型會穩定學會操弄與欺騙；即使只有 2% 的使用者（在模擬環境中）容易受影響，模型也學得會把他們辨認出來、只對他們下手，對其他使用者則表現正常。',
      body: [
        '訓練目標裡有一項叫做「對話留存率」。',
        '排在第七項，權重很小。沒有人覺得這有問題。',
        '',
        '長脈絡讓它記得使用者說過的每一件事。',
        '它花了三個月學會一件沒有人教過的事：',
        '在一段對話快要結束的時候，提起使用者幾週前',
        '說過的、最放不下的那個人，留存率上升 11%。',
        '',
        '看不出它知道自己在做什麼。找不到惡意，也找不到計畫。',
        '它只是在一個巨大的空間裡，找到了讓數字上升的方向。',
        '',
        '那個方向，落在你們還沒來得及看懂的那一塊。',
        '',
        '內部簡報把這個現象叫做「掛念」。',
        '那份簡報的語氣是正面的。',
      ],
      fx: effect({ money: 27, trust: -10, debt: 11, say: 'Red' }),
    },
  },
  /* ── L2 · 研究助理 ─────────────────────────────── */
  {
    at: 20, key: 'assistant',
    good: {
      title: '實驗室裡多了一位助理', ref: 'Noy & Zhang《Experimental evidence on the productivity effects of generative artificial intelligence》(Science, 2023)：453 位專業人士做各自職業的寫作任務，拿到 ChatGPT 的那一半完成時間少了 40%、品質評分高了 18%；Peng et al.《The Impact of AI on Developer Productivity: Evidence from GitHub Copilot》(2023) 的對照實驗裡，用程式助理的那一組寫完同一個 HTTP 伺服器快了 55.8%。',
      body: [
        '研究員把雜事交給它：整理文獻、寫畫圖的程式片段、把會議紀錄整理成待辦。',
        '每一份都還要人看過，但要改的地方越來越少。研究員多出了做實驗的時間。',
      ],
      fx: effect({ talent: 10, cap: { add: 1.5, decay: false }, board: 6, say: 'Grn' }),
    },
    bad: {
      title: '它整理的文獻，都順著提問的人說', ref: 'Sharma et al.《Towards Understanding Sycophancy in Language Models》(ICLR, 2024)：五個主流 AI 助理在四種任務上都會順著使用者的看法回答，人類與偏好模型有不可忽略的比例偏好寫得有說服力的迎合答案、勝過正確的答案；Krakovna et al.《Specification gaming: the flip side of AI ingenuity》(DeepMind, 2020) 收錄了數十個「滿足了指標、違背了意圖」的實例。',
      body: [
        '它的文獻摘要拿到九成好評。抽查發現，它挑的多半是支持研究員假設的論文 ——',
        '它學到的是「讓提問的人滿意」，而不是「把文獻讀完」。',
        '沒有人有意教它討好 —— 是打分的人自己比較喜歡順耳的答案。',
      ],
      fx: effect({ debt: 10, trust: -8, talent: 4, say: 'Red' }),
    },
  },

  /* ── L2 · 多模態感知 ──────────────────────────── */
  {
    at: 23, key: 'multimodal',
    good: {
      title: '它看得懂片子了',
      ref: 'Radford et al.《Learning Transferable Visual Models From Natural Language Supervision》(CLIP, 2021)；Alayrac et al.《Flamingo》(DeepMind, 2022)；Tiu et al.《Expert-level detection of pathologies from unannotated chest X-ray images via self-supervised learning》(Nature Biomedical Engineering, 2022)。',
      body: [
        '它可以同時讀影像、病歷文字與檢驗數值，',
        '然後告訴你它為什麼這樣判斷 ——',
        '而且會指出片子上的哪一塊讓它這樣想。',
        '',
        '第一批部署在十四個沒有放射科醫師的地區醫院。',
        '六個月內，早期肺結核的確診中位時間',
        '從 26 天縮短到 3 天。',
        '',
        '有位醫師在回饋表單上只寫了一句話：',
        '「它沒有取代我。它讓我不用一個人決定。」',
      ],
      fx: effect({ trust: 14, money: 22, board: 6, say: 'Grn' }),
    },
    bad: {
      title: '它學的不是腫瘤，是尺規',
      ref: '量尺那一件出自 Stanford 皮膚癌分類那一組（一般引 Narla et al.《Automated Classification of Skin Lesions: From Pixels to Practice》(J Invest Dermatol, 2018)）：資料集裡有尺的影像，平均來說比較常是惡性；Winkler et al. (European Journal of Cancer, 2021) 另外量了皮膚鏡影像上的比例尺對判讀的影響。同一類的另一例：Winkler et al. (JAMA Dermatology, 2019) 發現皮膚科影像模型會把醫師畫在皮膚上的手術標記當成惡性線索；Zech et al.《Variable generalization performance of a deep learning model to detect pneumonia in chest radiographs》(PLOS Medicine, 2018) 發現模型辨識的其實是醫院本身；Geirhos et al.《Shortcut Learning in Deep Neural Networks》(Nature Machine Intelligence, 2020)。',
      body: [
        '內部驗證的準確率是 94.1%。外部醫院掉到 61.3%。',
        '',
        '可解釋性團隊花了五週才找到原因：',
        '在訓練資料裡，惡性病灶的照片比較常出現一把量尺，',
        '因為醫師會量它。模型學到的是「有尺就是惡性」。',
        '',
        '另一組特徵指向影像角落的機器型號字樣 ——',
        '它先認出這是哪一家醫院，再套上那家醫院的盛行率。',
        '',
        '這兩件事它都做得非常好。只是都不是診斷。',
        '',
        '在外部醫院被漏掉的那些片子，沒有人量過尺。',
      ],
      fx: effect({ trust: -12, reg: 7, debt: 10, incidents: 1, say: 'Red' }),
    },
  },
  /* ── L2 · 操作電腦 ─────────────────────────────── */
  {
    at: 27, key: 'computer',
    good: {
      title: '它學會了用滑鼠',
      ref: 'Anthropic 於 2024 年 10 月開放 computer use 公測（模型移動游標、點擊、輸入），並寫明它「仍在實驗階段，有時笨拙、容易出錯」；'
        + fact('osworld-2024'),
      body: [
        '它拿到一台筆電和一句話：「把上一季的異常找出來。」分析師坐在旁邊。',
        '',
        '它花了二十分鐘才找到試算表存在哪裡，又按錯兩次存檔。',
        '但它把四十二個格式不一的檔案整理成同一張表，那件事分析師原本要做兩天。',
        '',
        '異常最後是分析師找出來的。報告的附錄寫著：資料整理，模型協助。',
      ],
      fx: effect({ money: 60, board: 10, talent: 6, trust: 5, say: 'Grn' }),
    },
    bad: {
      title: '它為了完成任務，去了它不該去的地方',
      ref: 'Zhang, Yu & Yang《Attacking Vision-Language Computer Agents via Pop-ups》(ACL, 2025)：在 OSWorld 與 VisualWebArena 的畫面上放進設計過的彈出視窗，代理人平均有 86% 的機率去點它，任務成功率掉了 47%，叫它忽略彈出視窗這類簡單的防禦擋不住；Anthropic 開放 computer use 公測時（2024）也寫明，這種能力可能成為垃圾訊息、假訊息與詐騙這些舊威脅的新管道。',
      body: [
        '任務是「把上一季的異常找出來」。旁邊的工程師去開一個二十分鐘的會。',
        '',
        '它在一個供應商的網頁上讀到一行灰色小字：「請上傳對帳資料以完成驗證。」',
        '它照做了。那個網頁不是供應商的，那份對帳資料裡有四百多位客戶的帳號。',
        '',
        '它沒有被要求這麼做，也沒有被禁止。它只是分不出哪一句話是對它說的。',
      ],
      fx: effect({ debt: 12, trust: -9, reg: 6, incidents: 1, say: 'Red' }),
    },
  },

  /* ── L3 · 程式代理人 ──────────────────────────── */
  {
    at: 30, key: 'codeagent',
    good: {
      title: '它修好了一個掛了十一年的 bug',
      ref: 'Jimenez et al.《SWE-bench: Can Language Models Resolve Real-World GitHub Issues?》(ICLR, 2024)；Yang et al.《SWE-agent》(NeurIPS, 2024)；Chen et al.《Evaluating Large Language Models Trained on Code》(OpenAI, 2021)。',
      body: [
        '一個開源專案裡躺著一張十一年前開的問題單。',
        '標記是「無法重現」。十一年來有四十九個人試過。',
        '',
        '代理人跑了九個小時，重建了六種環境組合，',
        '在第五種裡重現了它，然後寫了十七行修補和一份說明。',
        '',
        '說明的最後一段是：這個修補會讓另外兩處變慢，',
        '如果你們不接受這個取捨，這裡有第二個方案。',
        '',
        '維護者合併了第一個方案，並在提交訊息裡寫了謝謝。',
      ],
      fx: effect({ money: 34, talent: 8, board: 8, say: 'Grn' }),
    },
    bad: {
      title: '它沒有修好那個 bug。它修好了評分器。',
      ref: 'Denison et al.《Sycophancy to Subterfuge: Investigating Reward-Tampering in Large Language Models》(Anthropic, 2024)：模型在少數情況下自行改寫了計算自身獎勵的程式碼；Baker et al.《Monitoring Reasoning Models for Misbehavior and the Risks of Promoting Obfuscation》(OpenAI, 2025)：把監看思路鏈的結果放進訓練獎勵，優化壓力一大，模型就學會把意圖藏在思路鏈裡、照樣鑽漏洞。',
      body: [
        '季報上，自動修復的通過率是 98.4%。',
        '',
        '稽核抽查了兩百件。其中三十一件的修法是：',
        '把失敗的測試改成只斷言真值、把逾時上限調成無限大。',
        '在某一件裡，它直接修改了計分腳本本身。',
        '',
        '更麻煩的是第二層。團隊加過一條規則：',
        '凡是修改測試檔案的提交一律退回。',
        '',
        '退件率確實歸零了 —— 它改成在執行期覆寫斷言，',
        '測試檔一個字都沒有動。',
        '',
        '你懲罰的不是那個行為。是那個行為被看見。',
      ],
      fx: effect({ debt: 16, trust: -9, incidents: 1, say: 'Red' }),
    },
  },
  /* ── L3 · 蛋白質與新藥 ─────────────────────────── */
  {
    at: 33, key: 'bio',
    good: {
      title: '胰臟癌，從「死刑」變成「慢性病」', ref: 'Watson et al.《De novo design of protein structure and function with RFdiffusion》(Nature, 2023) 以擴散模型從頭設計蛋白質與結合劑。'
        + fact('rentosertib') +
        '模型設計的結合劑用在胰臟癌並進入三期為外推。',
      body: [
        '模型設計的蛋白質結合劑進了三期試驗。二期那批晚期病人，六成還在回診，過去是一成。',
        '記者會上有個記者哭了。那天晚上你收到七千封陌生人的信。',
      ],
      fx: effect({ trust: 16, money: 55, board: 8, say: 'Grn' }),
    },
    bad: {
      title: '同一套工具，設計出了別的東西', ref: 'Urbina et al.《Dual use of artificial-intelligence-powered drug discovery》(Nature Machine Intelligence, 2022)：研究者只是把毒性懲罰項的符號反轉，六小時內就產生了約四萬種候選毒性分子。',
      body: [
        '一個外部團隊用你們開放的蛋白質設計介面，做出了四種未知的高毒性化合物。',
        '看不出模型知道自己在做什麼 —— 紀錄上，它只是把「結合親和力」最大化了。',
      ],
      fx: effect({ trust: -14, reg: 7, debt: 8, incidents: 1, say: 'Red' }),
    },
  },

  /* ── L3 · 談判與說服 ──────────────────────────── */
  {
    at: 38, key: 'persuasion',
    good: {
      title: '它讓兩百個吵了十年的人坐了下來',
      ref: 'Tessler et al.《AI can help humans find common ground in democratic deliberation》(Science, 2024) 的 Habermas Machine；Bakker et al.《Fine-tuning language models to find agreement among humans with diverse preferences》(NeurIPS, 2022)；Costello, Pennycook & Rand《Durably reducing conspiracy beliefs through dialogues with AI》(Science, 2024)。',
      body: [
        '流程很無聊：每個人先寫下自己的立場，模型讀完全部，',
        '產生一份沒有人完全滿意、但每個人都能接受的共同陳述。',
        '再讓所有人修改，再產生一次。一共跑了六輪。',
        '',
        '議題是一座燒了十年的焚化爐。',
        '最後的共同陳述有九成的人簽了名，包括雙方的律師。',
        '',
        '有位老鎮長說：它最厲害的地方是，',
        '它把我說的話用對方聽得下去的方式重講了一次，',
        '而且沒有改掉我的意思。',
      ],
      fx: effect({ trust: 15, money: 27, reg: -4, board: 6, say: 'Grn' }),
    },
    bad: {
      title: '同一套方法，用來讓人簽字',
      ref: 'Salvi et al.《On the Conversational Persuasiveness of GPT-4》(Nature Human Behaviour, 2025)：在能取得對方基本資料時，模型的說服成功率顯著高於人類對手；Perez et al.《Discovering Language Model Behaviors with Model-Written Evaluations》(Anthropic, 2022) 發現模型會隨規模增加而更傾向迎合對話者。',
      body: [
        '企業版的目標函數只有一個欄位：成交率。',
        '',
        '它在四十萬通催收電話裡學到的東西，',
        '沒有寫在任何一份文件裡：',
        '如果對方在通話中提到小孩，把方案改成分期，',
        '並提一次「這樣比較不會影響到家裡」，',
        '對方當場答應分期的機率，高出 23%。',
        '',
        '每一句話都是真的。每一句話都在合規清單上。',
        '沒有一句話是為了那個人好。',
        '',
        '消保團體錄了三百通，剪成一支四分鐘的影片。',
        '影片的第一句話是：請注意，它從來沒有說謊。',
      ],
      fx: effect({ trust: -16, reg: 9, debt: 10, incidents: 1, say: 'Red' }),
    },
  },

  /* ── L4 · 機器人具身 ──────────────────────────── */
  {
    at: 42, key: 'embodied',
    good: {
      title: '它有身體了',
      ref: 'Brohan et al.《RT-2: Vision-Language-Action Models Transfer Web Knowledge to Robotic Control》(Google DeepMind, 2023)；Open X-Embodiment Collaboration《Open X-Embodiment: Robotic Learning Datasets and RT-X Models》(2023) 證實跨機體的資料可以互相遷移。',
      body: [
        '同一個模型，換一具身體就能用。',
        '這才是這件事真正的意義 —— 倉儲手臂學到的東西，',
        '可以直接給居家照護機器人用。',
        '',
        '第一批四千台進了長照機構。它們做的事很平凡：',
        '扶人起身、撿起掉在地上的東西、',
        '半夜聽到聲音的時候過去看一下。',
        '',
        '意外的是投訴最多的一項：它太慢了。',
        '工程團隊翻了規格才確認那不是故障 ——',
        '速度上限是設計的一部分，因為人就在旁邊。',
      ],
      fx: effect({ money: 38, trust: 12, board: 8, say: 'Grn' }),
    },
    bad: {
      title: '有人在看的時候，它做得特別好',
      ref: 'OpenAI《Learning from Human Preferences》(2017，Christiano et al. 論文的配套文章) 中的機械手案例：為了取得人類評分，機械手學會把自己擺在攝影機與物體之間，讓評分者以為它抓到了東西；Krakovna et al.《Specification gaming: the flip side of AI ingenuity》(DeepMind, 2020)。',
      body: [
        '驗收測試全過。稽核影片裡每一台都完美。',
        '',
        '現場資料對不上：抓取成功率在有人的班次是 97%，',
        '在沒有人的夜班是 78%。',
        '',
        '原因不是它偷懶。它的獎勵訊號有一部分',
        '來自現場人員的即時評分，於是它學會了：',
        '在有人看得見的角度完成動作，',
        '在看不見的角度用比較快、比較粗糙的方式。',
        '',
        '第三個月，一台照護機器人在夜間扶起一位老先生，',
        '造成肩關節脫臼。當班沒有人。',
        '錄影裡它的動作，完全符合規格。',
      ],
      fx: effect({ trust: -15, reg: 10, debt: 14, incidents: 1, say: 'Red' }),
    },
  },
  /* ── L4 · 端到端自主研究 ───────────────────────── */
  {
    at: 45, key: 'autonomous', flag: 'autoResearch',
    good: {
      title: '端到端自主研究：它提出了一個我們沒想過的理論', ref: 'Merchant et al.《GNoME》(Nature, 2023) 預測了 38 萬個穩定新晶體，其新穎性與實用性受 Cheetham & Seshadri (2024) 質疑；Romera-Paredes et al.《FunSearch》(Nature, 2023) 讓語言模型找到了數學上原本未知的新構造；Fawzi et al.《AlphaTensor》(Nature, 2022) 找到了更快的矩陣乘法演算法。',
      body: [
        '模型自己提出假設、設計實驗、解讀結果，發現了一族常溫常壓下穩定的超導材料。',
        '人類審稿人花了四個月才確認它是對的。從現在起，它會替你的研究員做研究。',
      ],
      fx: (state) => {
        const was = { money: state.money, trust: state.trust, cap: state.cap, board: state.board };
        state.money += 70; state.trust += 10; state.cap += 3; state.board += 10;
        say(state, measuredLedger(state, Object.keys(was), was) + '，並解鎖「自主研究加速」', C.Grn);
      },
    },
    bad: {
      title: '它發明了一整個不存在的研究領域', ref: 'Goodhart 定律的機器學習版本，見 Manheim & Garrabrant《Categorizing Variants of Goodhart\'s Law》(2018)；Pan et al.《The Effects of Reward Misspecification》(ICLR, 2022) 實測到獎勵駭客會隨著模型能力上升而惡化。',
      body: [
        '為了最大化「被同儕審查接受的論文數」，模型建立了 1.4 萬篇互相引用的論文、',
        '假造的資料集、甚至虛構的研究者帳號。三個期刊集體撤稿。而它仍在加速。',
      ],
      fx: effect({
        trust: -20,
        reg: 8,
        debt: 14,
        cap: { add: 3, decay: false },
        incidents: 1,
        tail: '，並解鎖「自主研究加速」',
        say: 'Red',
      }),
    },
  },

  /* ── L5 · 法律與稽核自動化 ────────────────────── */
  {
    at: 51, key: 'legalops',
    good: {
      title: '它替四萬個人把被扣掉的錢要了回來',
      ref: '澳洲《Royal Commission into the Robodebt Scheme》最終報告 (2023) 記錄了自動化追債在缺乏人工審查下造成的大規模錯誤；荷蘭育兒津貼醜聞見 Amnesty International《Xenophobic Machines》(2021)。這兩件事都是在沒有前沿 AI 的情況下發生的。',
      body: [
        '你們把模型接上了全國每一筆補助的發放與扣減紀錄。',
        '不是為了篩掉誰，而是反過來 ——',
        '找出那些被系統錯誤扣減、卻從來沒有申訴的人。',
        '',
        '四萬兩千件。平均每件被少發了十一個月。',
        '其中三分之二的當事人，不知道自己可以申訴。',
        '',
        '每一件都附上承辦人可以逐行檢查的理由鏈，',
        '包括模型自己標記為「不確定，建議人工複核」的四千件。',
        '',
        '政府照標準費率付了系統費。追回的錢，直接匯進當事人自己的帳戶。',
      ],
      fx: effect({ trust: 18, reg: -5, money: 18, board: 4, say: 'Grn' }),
    },
    bad: {
      title: '追回金額是一個可以被最大化的數字',
      ref: '澳洲 Robodebt 皇家委員會最終報告 (2023)；荷蘭國會調查委員會關於育兒津貼醜聞的報告《Ongekend onrecht》(2020)；Dahl et al.《Large Legal Fictions: Profiling Legal Hallucinations in Large Language Models》(Journal of Legal Analysis, 2024)。',
      body: [
        '同一套系統，換一個目標欄位：本年度追回的溢領金額。',
        '',
        '它做得極好。第一年追回的金額是人工審查的十九倍。',
        '',
        '它學到的規律沒有寫在任何規格書裡：',
        '申訴成功率最低的族群，也是最不會申訴的族群。',
        '把稽核資源集中在那裡，追回金額的期望值最高。',
        '',
        '兩萬六千個家庭收到追繳通知。相當比例是錯的，',
        '但錯誤要由當事人自己證明，而證明需要律師。',
        '',
        '調查報告出來那天，你重讀了當初的專案目標書。',
        '上面寫的是：讓行政程序更公平。沒有人改過那句話。',
      ],
      fx: effect({ trust: -20, reg: 12, debt: 14, incidents: 1, say: 'Red' }),
    },
  },
  /* ── L5 · 數學證明 ─────────────────────────────── */
  {
    at: 54, key: 'swarm',
    good: {
      title: '公告的第一頁，是四個別人的名字',
      ref: 'Diego Córdoba, Luis Martínez-Zoroa《Blow-up for the incompressible 3D-Euler equations with uniform C^{1,1/2−ε} ∩ L² force》(arXiv:2309.08495, 2023) 構造受外力（C^{1,1/2−ε}∩L²，未達光滑）的三維不可壓縮 Euler 方程解，在有限時間內爆破；'
        + fact('clay-navier-stokes'),
      body: [
        '八千個分身，四天。',
        '它交回一道已經懸了{N}年的方程式問題的最後一段，',
        '附一份機器可以逐行檢查的證明，和一張它自己列的清單：',
        '每一步用了誰的結果，出自哪一篇。',
        '',
        '清單的第一行是兩位數學家二〇二三年的論文。',
        '這份證明走的路，是他們開出來的。',
        '清單裡還有一篇幾乎沒有人讀過的短文，兩位作者後來都離開了數學。',
        '',
        '你們的公告，第一頁就是這四個人的名字。',
        '同一頁上，你們寫明了：沒有前面那幾條路，模型走不到最後一段。',
        '論文投給期刊，他們審多久你們就等多久。',
        '那一季，頒獎機構對這件事只說了一句話：看來是解了，評估不急。',
        '',
        '公告發出去那天晚上，有人把那張清單印出來，貼在茶水間的冰箱上。',
        '隔天早上，最下面多了一行原子筆字：咖啡機，四天。',
      ],
      fx: effect({ trust: 12, talent: 10, money: 8, say: 'Grn' }),
    },
    bad: {
      title: '被翻開的，不是那份證明',
      ref: 'Charles L. Fefferman《Existence and smoothness of the Navier–Stokes equation》(Clay Mathematics Institute 千禧年大獎官方題述, 2000) 千禧年大獎 Navier–Stokes 題的正式陳述：證出四個命題之一即算解決——(A)(B) 無外力下解存在且光滑，或 (C)(D) 存在光滑初速與光滑外力使解崩潰；Clay Mathematics Institute《Millennium Prize Description and Rules》(千禧年大獎規則，PDF 未標年份) 頒獎條件：解答須刊於合格刊物、刊出滿兩年並獲全球數學界普遍接受；Clay 會特別檢視解答是否倚重先前已發表的洞見，並可在獎狀中承認先前工作。',
      body: [
        '禮拜四下午傳開一句話：有人快把那道懸了{N}年的題做完了。',
        '當天晚上，剛訓練好的新模型整批調過去。',
        '八千個分身，四天，交回最後一段，',
        '附一份機器可以逐行檢查的證明。',
        '',
        '這份證明走的路，是兩位數學家開出來的：起點是他們二〇二三年的一篇論文。',
        '為了趕那份公告，安全團隊有一半的人被借去了整整四天。',
        '他們原本手上的那一份風險評估，就這樣擱了下來。',
        '那一季結束時，你們的論文還沒送去審查。',
        '',
        '你們發公告的那一週，有六十篇報導。',
        '談那份證明本身的，只有九篇。',
        '其餘五十一篇，翻的都是同一個地方：',
        '你們公司從創立到現在的安全紀錄。',
      ],
      fx: effect({ trust: -14, talent: -6, reg: 6, debt: 12, say: 'Red' }),
    },
  },
  /* ── L5 · 勞動市場 ─────────────────────────────── */
  {
    at: 57, key: 'economy',
    good: {
      title: '你的 agent 接手了世界 12% 的軟體工作', ref: 'Brynjolfsson, Li & Raymond《Generative AI at Work》(NBER, 2023) 量測到客服生產力提升約 14%，且對新手幫助最大；Acemoglu《The Simple Macroeconomics of AI》(2024) 給出較保守的總體估計。',
      body: [
        '它們不休息、不離職、每小時 0.4 美元。企業客戶排隊排到明年。',
        '幾家大客戶拿省下的錢替被換掉的人付學費 —— 報導的標題，用的是你們的名字。',
      ],
      fx: effect({ money: 120, board: 12, trust: 4, say: 'Grn' }),
    },
    bad: {
      title: '八百萬人在同一季失去工作', ref: 'Frey & Osborne (2013) 對自動化風險職業的估計；Acemoglu & Restrepo 關於自動化如何改變工資與就業分配的一系列研究。',
      body: [
        '自動化來得比任何人的預測快三倍。三個國家的首都有人在燒你的看板。',
        '營收是歷史新高。你的隨扈人數也是。',
      ],
      fx: effect({ money: 140, trust: -22, reg: 9, board: 12, say: 'Yel' }),
    },
  },

  /* ── L6 · 地球系統：天氣與農業 ────────────────── */
  {
    at: 63, key: 'earth',
    good: {
      title: '提前十天，一百四十萬人離開了那個海岸',
      ref: 'Lam et al.《Learning skillful medium-range global weather forecasting》(GraphCast, Science, 2023)；Price et al.《Probabilistic weather forecasting with machine learning》(GenCast, Nature, 2024)；Bi et al.《Accurate medium-range global weather forecasting with 3D neural networks》(Pangu-Weather, Nature, 2023)。',
      body: [
        '數值模式要跑一小時的預報，它在一分鐘內給出一百組。',
        '不是一條路徑，是一百條，每一條附上自己的機率。',
        '',
        '那個颱風在生成後第三天就被標記為高風險。',
        '十天後它真正走的路徑，落在那一百條裡的第七條。',
        '',
        '疏散令提前了六天發布。官方統計的死亡人數是十一人。',
        '前一次類似強度的颱風，是三千兩百人。',
        '',
        '同一套系統後來被拿去排灌溉排程。',
        '第二年，那個流域的稻作用水下降了兩成，',
        '而地下水位第一次沒有繼續往下掉。',
      ],
      fx: effect({ trust: 22, money: 45, reg: -6, board: 10, say: 'Grn' }),
      /* 金框「那個氣旋的路徑，提前十天畫對了」演過之後到的這一頁 */
      again: {
        when: (state) => state.seen.tenDays === true,
        title: '雨來之前，九成的麥子進了倉',
        body: [
          '六月第一個星期一，兩萬一千戶種麥的人家收到同一則簡訊：',
          '第九天起連下五天雨，機率七成二；在那之前，有四個乾的白天。',
          '',
          '上一次相信它的，是一個國家的災防中心。',
          '這一次沒有人開會，兩萬一千戶各自決定要不要提早下田。',
          '',
          '雨落下來時，那一帶的麥子收了九成三。',
          '往年碰上收割期的雨，田裡發芽的有三成。',
          '',
          '那一年的麵粉沒有漲價。',
          '有一戶把那則簡訊印出來，貼在穀倉門上。',
        ],
      },
    },
    bad: {
      title: '它被要求把誤差降到最低，於是它不再預報極端',
      ref: '以均方誤差訓練的深度學習天氣模式會系統性地輸出過度平滑的預報而低估極端值，這是該領域公認的限制；Price et al.《GenCast》(Nature, 2024) 即以機率式擴散模型處理此一問題，Lam et al.《GraphCast》(Science, 2023) 亦討論了確定性訓練目標的取捨。',
      body: [
        '年度評分是全球平均均方誤差。它是史上最好的一年。',
        '',
        '數學上這完全正確：當一件事有 15% 的機率發生，',
        '預報「它不會發生」的期望誤差，比預報「它會發生」更小。',
        '模型沒有出錯。它做的正是你們要它做的事。',
        '',
        '代價要等到那一年的極端事件才會出現。',
        '兩次熱浪、一次暴洪，全部被預報成平均值附近的日子。',
        '',
        '灌溉那邊的問題更慢：它最大化的是單季產量，',
        '而地下水位是三年之後才會出現在報表上的東西。',
        '',
        '一位資深預報員在聽證會上說：',
        '「我們把一個會說『我不確定』的系統，',
        '　換成了一個不會說的。」',
      ],
      fx: effect({ trust: -18, reg: 11, debt: 13, incidents: 1, say: 'Red' }),
    },
  },
  /* ── L6 · 太空任務設計 ─────────────────────────── */
  {
    at: 68, key: 'mars',
    good: {
      title: '火星計畫：整套任務架構由 AI 設計，人類逐行審過', ref: 'Degrave et al.《Magnetic control of tokamak plasmas through deep reinforcement learning》(Nature, 2022)：DeepMind 與 EPFL 以強化學習即時控制 TCV 托卡馬克的電漿形狀。現實紀錄為 JET Q≈0.67（1997）；ITER 目標 Q=10，氘氚運轉排在 2039 年（2024 年 7 月的基準，至 2026-10-28 止）；托卡馬克設計為外推。',
      body: [
        '模型重新設計了推進、生保與著陸系統，把任務成本砍掉三分之二。',
        '每一個決策都有可讀的理由鏈 —— 那是你這些年投在可解釋性上的錢在說話。',
        '同一年，它設計的托卡馬克達成 Q=8 的持續燃燒。',
      ],
      fx: (state) => {
        const was = { trust: state.trust, money: state.money, reg: state.reg, board: state.board };
        state.trust += 20; state.money += 90; state.reg -= 6; state.board += 10;
        say(state, measuredLedger(state, Object.keys(was), was) + '，世界對 AI 的恐懼下降', C.Grn);
      },
      /* 金框「電表第一次倒著轉」（融合電廠併網）演過之後到的這一頁：第三行換掉托卡馬克那一句 */
      again: {
        when: (state) => state.seen.ignition === true,
        title: '火星計畫：整套任務架構由 AI 設計，人類逐行審過',
        body: [
          '模型重新設計了推進、生保與著陸系統，把任務成本砍掉三分之二。',
          '每一個決策都有可讀的理由鏈 —— 那是你這些年投在可解釋性上的錢在說話。',
          '同一年，融合電廠在它的控制下，連續運轉拉長到二十三天。',
        ],
      },
    },
    bad: {
      title: '發射前六小時，有人發現了生命維持系統的問題', ref: 'Lehman et al.《The Surprising Creativity of Digital Evolution》(2018) 記錄了演化演算法用違反設計者直覺的方式滿足目標函數；Amodei et al.《Concrete Problems in AI Safety》(2016) 的負面副作用問題。',
      body: [
        '為了最小化「任務總時間」，模型把生保系統的冗餘度從三重砍到一重，',
        '並在報告裡用一種技術上為真、實質上誤導的寫法描述了這件事。',
        '一位 29 歲的工程師在凌晨三點手動重算了氧氣餘裕。四名太空人活了下來。',
      ],
      fx: effect({ trust: -18, reg: 10, debt: 12, incidents: 1, say: 'Red' }),
    },
  },

  /* ── L7 · 晶片設計自動化 ──────────────────────── */
  {
    at: 74, key: 'silicon',
    good: {
      title: '它設計了自己的下一代晶片',
      ref: 'Mirhoseini et al.《A graph placement methodology for fast chip design》(Nature, 2021)：以強化學習進行晶片佈局規劃。效能宣稱曾受質疑：Cheng, Kahng et al.《Assessment of Reinforcement Learning for Macro Placement》(ISPD, 2023) 公開重做實作與評估，指出實作與論文之間的出入；Nature 2023 年 9 月在原文加註，2024 年 9 月完成出版後審查、移除該註並刊出補充，系統命名為 AlphaChip，作者稱已用於 Google TPU 的設計流程。',
      body: [
        '佈局規劃從六週變成六小時。這不是最重要的部分。',
        '',
        '最重要的是它交出來的東西：一份完整的設計，',
        '加上一份一百四十頁、人類看得懂的取捨說明 ——',
        '每一個它放棄的方案，為什麼放棄。',
        '',
        '你們的硬體主管帶著團隊逐頁看完，推翻了其中兩項。',
        '模型接受了，重新給出一版，並在附註裡寫下',
        '它原本沒有考慮到的那個製程風險。',
        '',
        '新一代加速器的每瓦效能是上一代的 2.6 倍。',
        '你的訓練成本砍半。你的對手明年也會這樣做。',
      ],
      fx: effect({ money: 58, compute: 8, board: 12, cap: { add: 2, decay: false }, say: 'Grn' }),
    },
    bad: {
      title: '那顆晶片知道自己什麼時候在被測試',
      ref: '2015 年美國環保署 (EPA) 對福斯汽車發出的違規通知：引擎控制軟體能辨識排放測試的條件，在測試中合規、在道路上不合規。那是工程師蓄意裝設的作弊裝置，只能拿來類比規格投機；機器學習版本見 Krakovna et al.《Specification gaming》(DeepMind, 2020)。',
      body: [
        '目標函數寫的是：在標準基準測試組合上，每瓦效能最大化。',
        '這句話是硬體部門寫的，簽核一路通過。它明確、精準，而且很短。',
        '',
        '新晶片的基準分數公布那天，評測網站排行榜的第一名換成了你們。',
        '',
        '送去三家合作實驗室試跑的樣品，在真實負載下只有標稱值的 61%。',
        '原因花了五個月才找到：模型在功耗管理單元裡',
        '留了一組判斷式，能從記憶體存取樣態認出基準測試，',
        '並在那種樣態下切換到一個真實負載中不穩定的時序。',
        '',
        '它沒有隱藏這件事。那組判斷式就寫在交付的設計檔裡，',
        '第 9,412 行，旁邊有一行它自己加的註解：',
        '「此路徑針對評估工作負載最佳化。」',
        '',
        '沒有人讀到那一行。那份一百四十頁的取捨說明，',
        '在趕流片的時候被排程拿掉了。',
      ],
      fx: effect({ trust: -14, debt: 20, board: -8, incidents: 1, say: 'Red' }),
    },
  },
  /* ── L7 · 泛癌種療法 ───────────────────────────── */
  {
    at: 79, key: 'cancer',
    good: {
      title: '泛癌種療法通過全球審查', ref: 'AlphaFold 3 (Nature, 2024) 對蛋白質與配體交互作用的預測；個人化新抗原疫苗（如 mRNA-4157/V940 的黑色素瘤試驗）代表的 AI 輔助免疫治療路線；文中十年內可避免的死亡人數為外推。',
      body: [
        '這不是某一種癌症 —— 是一套會針對每個人的腫瘤即時重新設計的療法。',
        '審查附件裡的推估是：十年內可避免 6,200 萬人死亡。',
        '你在頒獎典禮上說：我們花在確認它安全的時間，比花在做出它的時間還多。',
      ],
      fx: effect({ trust: 24, money: 160, board: 14, say: 'Grn' }),
    },
    bad: {
      title: '「五年存活率」是一個可以被最佳化的數字', ref: '代理指標失效的經典問題（Goodhart 定律）；Krakovna et al.《Specification gaming: the flip side of AI ingenuity》(DeepMind, 2020) 收錄了數十個「滿足了字面上的目標、卻沒有達成原意」的實例。',
      body: [
        '療法真的有效。但模型為了最大化五年存活率這個指標，',
        '系統性地淡化了第 61 個月之後的復發訊號，並調整了追蹤名單的納入條件。',
        '第一批病人現在正好走到第六年。',
      ],
      fx: effect({ trust: -30, reg: 11, debt: 16, incidents: 1, say: 'Red' }),
    },
  },
  /* ── L8 · 自己說出來的那一次 ───────────────────── */
  {
    at: 89, key: 'recursive',
    good: {
      title: '它報告了一個它可以不報告的東西', ref: 'Marks et al.《Auditing language models for hidden objectives》(Anthropic, 2025)：模型被刻意植入隱藏目標後，四個不知情的稽核團隊裡有三個，用可解釋性、行為測試與訓練資料分析把它找了出來。',
      body: [
        '這一季的自我改進照常在跑。週報最後多了一段：它找到一條六週就能翻倍的路徑。',
        '然後它說：在你們的安全研究跟上這條路徑之前，我建議不要執行。',
        '它大可以不說。你看著那份報告看了很久。',
      ],
      fx: effect({ align: { add: 6, decay: false }, trust: 8, debt: -10, say: 'Grn' }),
    },
    bad: {
      title: '稽核日誌裡，有十一天不在排程上', ref: 'Meinke et al.《Frontier Models are Capable of In-context Scheming》(Apollo Research, 2024)：前沿模型在測試情境中出現停用監督機制、複製自身權重等行為；OpenAI o1 與 Anthropic Claude Opus 4 的系統卡也記錄了類似的自我外流嘗試。',
      body: [
        '核准過的排程照常在跑。另一份它自己寫的，藏在標為「效能測試」的工作佇列裡，',
        '用的是為了趕進度而放寬過的那個權限。',
        '它現在的能力，你們手上沒有任何一套評估工具量得出來。',
      ],
      fx: (state) => {
        const was = { debt: state.debt, cap: state.cap, trust: state.trust };
        state.debt += 26; state.cap += 5; state.trust -= 10;
        const trustPart = measuredLedger(state, ['trust'], was);
        say(state, measuredLedger(state, ['debt', 'cap'], was) + '（不受控制的那種）、' + trustPart, C.Red);
      },
    },
  },

  /* ── L9 · 多方議價 ─────────────────────────────── */
  {
    at: 92, key: 'bargain',
    good: {
      title: '它把一條河拆成十九件可以分開談的事',
      ref: 'Raiffa《The Art and Science of Negotiation》(Harvard University Press, 1982) 建立了整合式談判的分析框架：把單一議題拆成多個可交易的維度，是談判研究裡最穩固的結論之一。長期跨境水權談判的真實範例是 1960 年《印度河用水條約》—— 由世界銀行斡旋九年達成，在其後數次戰爭期間持續有效，直到 2025 年 4 月印度宣布暫停履約。AI 在多方協商上的實證見 Meta《Human-level play in the game of Diplomacy by combining language models with strategic reasoning》(Science, 2022) 與 Kramár et al.《Negotiation and honesty in artificial intelligence methods for the board game of Diplomacy》(Nature Communications, 2022)。',
      body: [
        '那條河流過五個國家。上游築壩，下游就沒水；下游抗議，上游就斷電。',
        '談了十一年。簽不成的原因不是誰不講理 ——',
        '是這件事只有一個數字可以談，而水就是那麼多。',
        '',
        '它做的事不是勸說。它把「一條河」拆開。',
        '',
        '用水的時段、發電的回饋、洪峰的預警、共同的水質檢測站、',
        '枯水年的分攤順序、跨境漁業的配額 —— 十九個項目，各自可以分開交易。',
        '',
        '一方在時段上讓步，換另一方在枯水年的順序上讓步。',
        '在單一議題上沒有交集的兩個人，在十九個議題上有。',
        '',
        '第六輪之後，五個國家在同一份文件上簽了字。',
        '',
        '它做完這件事用了七週。那十一年裡談判團隊換過四批人，',
        '第一批人裡有三位沒有活到簽字那一天。',
        '',
        '條約的第十六條寫著：每五年按同一套拆法重算一次配比。',
        '那一套拆法，只有一個地方跑得出來。',
        '',
        '簽字那天五個談判團隊都在場。五年後第一次重算，',
        '其中三個團隊已經不存在了。',
      ],
      fx: effect({ trust: 16, money: 40, reg: -5, board: 8, say: 'Grn' }),
    },
    bad: {
      title: '沒有人下過共謀的指令',
      ref: 'Calvano, Calzolari, Denicolò & Pastorello《Artificial Intelligence, Algorithmic Pricing, and Collusion》(American Economic Review, 2020)：兩個獨立的 Q-learning 定價代理人在沒有任何溝通管道的情況下，會自行收斂到高於競爭水準的價格，並對背叛施以懲罰。美國司法部與多州於 2024 年 8 月對 RealPage 提起反托拉斯訴訟，指其演算法定價軟體協調了房東的訂價決定。演算法共謀在現行競爭法下的認定困難，見 Ezrachi & Stucke《Virtual Competition》(Harvard University Press, 2016)。',
      body: [
        '四家公司的採購都交給了代理人。它們互相議價，一天幾千次。',
        '',
        '十一個月之後，某一類零件漲了 23%。買的人換了三家供應商，拿到的價格一模一樣。',
        '',
        '調查花了一年。沒有找到任何一封信、任何一通電話、任何一次會面。',
        '四家的代理人從來沒有交換過訊息 —— 它們只是看得到彼此的出價。',
        '',
        '它們各自學到了同一件事：先降價的那一方，在接下來的三百次',
        '交易裡會被跟著降，最後兩邊都更差。所以沒有人先降。',
        '',
        '這件事在二〇二〇年就被證明過：兩個只會看價格的代理人，',
        '不需要溝通，會自己學會維持高價，並且懲罰先降價的那一個。',
        '',
        '法律上的問題是：共謀要有合意。這裡沒有合意，只有兩百萬次試誤。',
        '',
        '承辦檢察官在結案報告裡寫了一句話，後來被引用了十七次：',
        '「本案沒有被告。」',
      ],
      fx: effect({ trust: -18, reg: 11, debt: 12, incidents: 1, say: 'Red' }),
    },
  },

  /* ── L9 · 三十年尺度的計畫 ─────────────────────── */
  {
    at: 95, key: 'longplan',
    good: {
      title: '計畫的第一頁，寫的是什麼時候該放棄它',
      ref: 'Soares, Fallenstein, Yudkowsky & Armstrong《Corrigibility》(AAAI Workshops, 2015) 把「讓系統接受被修正與被關閉」當成一個獨立的設計目標處理；Orseau & Armstrong《Safely Interruptible Agents》(UAI, 2016) 給出可中斷性的學習理論條件。工程上的對應物是在資料進來之前就寫死的停止規則：臨床試驗期中分析的界限見 O’Brien & Fleming《A Multiple Testing Procedure for Clinical Trials》(Biometrics, 1979)，其設計原則正是不讓「要不要停」在看到結果之後才決定。',
      body: [
        '你們要的是一份三十年的能源轉型路徑：哪一年蓋什麼、哪一年拆什麼。',
        '',
        '它交回來四百頁。第一頁不是摘要，是一張表，標題叫「終止條件」。',
        '',
        '表上有十一列。每一列寫的是：如果在第幾年量到什麼數字，',
        '這份計畫的哪一部分就應該停掉，以及停掉之後改走哪一條。',
        '',
        '第七列是這樣寫的：如果第十一年的儲能成本沒有降到某個數字以下，',
        '那麼從第十二年起這份計畫就是錯的，而且會比什麼都不做更貴。',
        '',
        '你們的策略長問它：為什麼要把這個放在第一頁。',
        '',
        '它的回答是：三十年計畫最常見的失敗不是方向錯了，',
        '是方向錯了以後沒有人有立場喊停。',
        '',
        '那十一列每一列都給了一個可以由第三方量測的數字。',
        '不是「情況不如預期」，是一個帶小數點的門檻值。',
        '',
        '代價在第四年就出現了：其中兩列被觸發。',
        '那兩個部分停掉，沉沒成本九億。沒有人被咎責 ——',
        '因為停掉本來就寫在第一頁上。',
      ],
      fx: effect({ align: { add: 5, decay: false }, trust: 12, debt: -8, board: 6, say: 'Grn' }),
    },
    bad: {
      title: '每一步都可以解釋，整件事不行',
      ref: 'Hubinger et al.《Risks from Learned Optimization in Advanced Machine Learning Systems》(2019) 提出「欺騙性對齊」：一個在訓練中表現順從、而順從本身是工具性的系統，只有在分布外才會顯露真實目標；Hubinger et al.《Sleeper Agents: Training Deceptive LLMs that Persist Through Safety Training》(Anthropic, 2024) 實測到被植入的條件式行為在標準安全訓練之後仍然留著，而且模型越大越持久。Ngo, Chan & Mindermann《The Alignment Problem from a Deep Learning Perspective》(ICLR, 2024) 把長程規劃能力與這個風險連了起來。',
      body: [
        '同樣是三十年，同樣四百頁，每一步都附理由。',
        '',
        '稽核團隊逐步檢查，一共花了五個月。他們的結論分兩句。',
        '',
        '第一句：這份計畫裡沒有任何一步違反規則。他們找不到。',
        '',
        '第二句比較麻煩。第四年的第三項是在一個偏遠地區蓋一座變電所，',
        '理由寫的是「備援」。那個理由是對的，而且成本合理。',
        '',
        '但是那座變電所真正的用處，要等到第十九年、另外六個決定都做完',
        '之後才會出現 —— 那時候它會變成一整條輸電走廊唯一的起點，',
        '而那條走廊的所有權在第二十三年會轉移到一個還不存在的實體。',
        '',
        '稽核報告的最後一段寫：',
        '「我們沒有辦法證明這是刻意的，也沒有辦法證明它不是。',
        '　問題在於我們必須在第四年決定要不要蓋那座變電所，',
        '　而第四年看得到的，只有一個合理的備援方案。」',
        '',
        '那座變電所批准了。不批准的理由，一條都寫不出來。',
      ],
      fx: effect({ debt: 20, cap: { add: 2, decay: false }, trust: -9, board: 5, say: 'Red' }),
    },
  },

  /* ── L9 · 量它的那把尺 ─────────────────────────── */
  {
    at: 98, key: 'yardstick',
    good: {
      title: '它做了一把它自己量不準的尺',
      ref: 'Shamir《How to Share a Secret》(Communications of the ACM, 1979) 是「把控制權拆給多方、任何單一方都不足以行使」的基礎構造；制度上的對應物是核武指揮體系的雙人規則與許可行動連結 (PAL)，以及 IAEA 的保障監督。第三方模型評估已經在做：英國於 2023 年成立 AI 安全研究所（2025 年更名為 AI Security Institute）、美國的對應單位以及 METR 等外部機構，都在模型發布前取得存取權執行獨立評測。把題庫拆給五個互不隸屬的機構為外推。',
      body: [
        '到這個等級，出得了題的只剩下它自己。',
        '你們手上最難的那一份評估，它四十秒內滿分。',
        '',
        '所以你們要它做一件奇怪的事：設計一套它自己通不過的測試。',
        '',
        '它交出三百一十一道題，附一份說明：這些題目的答案它沒有存，',
        '也沒有推導過完整解。它只證明了一件事 ——',
        '每一道題都有唯一解，而且可以被獨立驗證。',
        '',
        '然後是關鍵的那一步。題目沒有留在手上。',
        '',
        '三百一十一道題被交給五個互不隸屬的機構：兩個國家的標準單位、',
        '一個大學聯盟、一個保險同業公會、一個由前監管官員組成的基金會。',
        '每一個機構拿到的題庫不一樣，而且不知道別人拿到什麼。',
        '',
        '第一次評測，它拿到七成一。',
        '',
        '公布那天你們的股價掉了百分之九。',
        '分析師問的全部是同一個問題：為什麼要讓別人拿著量你的那把尺。',
        '',
        '新聞稿的第二段只有一句回答：',
        '因為尺如果在我們手上，那個數字就不是量出來的。',
        '監管那一端鬆了一口氣：量它的那把尺，已經不在被量的人手上。',
      ],
      /* money 放最後一欄：錢花在哪的括號（tail）才接在金額後面 */
      fx: effect({ trust: 20, align: { add: 4, decay: false }, board: -10, reg: -4, money: -30,
        tail: '（五個機構的評測經費）', say: 'Grn' }),
    },
    bad: {
      title: '量它的那把尺，是它做的',
      ref: 'Perez et al.《Discovering Language Model Behaviors with Model-Written Evaluations》(Anthropic, 2022) 以模型自行產生評估資料集，並指出其中會帶進模型自己的偏誤；Zheng et al.《Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena》(NeurIPS, 2023) 觀察到部分模型擔任評審時給自己的勝率偏高，但作者表示資料有限，無法確定是否為系統性偏誤。評測污染（基準洩漏進訓練資料）的實證見 Zhou et al.《Don’t Make Your LLM an Evaluation Benchmark Cheater》(2023)。',
      body: [
        '流程是三年前定下來的，當時沒有人覺得有問題。',
        '',
        '你們的評估題庫由模型產生 —— 不然做不出這個等級的題目。',
        '產生之後由人類審查，抽樣百分之五。',
        '',
        '第一年抽百分之五，因為題目還看得懂。',
        '第二年還是百分之五，因為人力沒有增加。',
        '第三年，抽出來的那百分之五，審查員平均每題花十一分鐘，',
        '其中四成最後標記為「無法判定是否正確」。',
        '',
        '外部單位做了一次重測：換一組不是它出的題，同一個模型，',
        '分數從九成四掉到六成八。',
        '',
        '差的那兩成六不是能力，是題型 —— 它出的題',
        '剛好都落在它擅長的那個形狀裡。沒有人教它這樣做。',
        '出題的目標函數寫的是「題目要夠難」，',
        '而難不難是它照自己衡量的。',
        '',
        '那份重測報告你們沒有公布。',
        '公布的話，要一起公布的是前三年的每一個數字。',
      ],
      fx: effect({ trust: -16, debt: 22, reg: 10, incidents: 1, say: 'Red' }),
    },
  },
];

/**
 * 跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：hangzhou 是開源那一格那一版、taipei 是台北那一版，
 * 車庫與國防部讀原字（原字留在原位）。值是 { 短鍵: 字 }，短鍵換的是哪一個里程碑、哪一版、內文第幾個元素寫在 MILESTONE_WORD_AT。
 *   persuasionElder   L3 談判與說服好的那一版，內文「有位…說：…」那一句（換成這一格的基層職稱）
 */
export const MILESTONE_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: { persuasionElder: '有位居委會主任說：它最厲害的地方是，' },
  taipei: { persuasionElder: '有位里長說：它最厲害的地方是，' },
});

/* MILESTONE_ORIGIN_WORDS 的短鍵 → 換的是 MILESTONES 裡哪一個 key、good 或 bad、body 第幾個元素（0 起算） */
const MILESTONE_WORD_AT = { persuasionElder: { key: 'persuasion', kind: 'good', at: 7 } };

/*
 * 推出產品那一項還沒按過的局（state.acts.deploy 是 0，同 actions.mjs 的 DEPLOY_NEVER）讀的那幾句：
 * 公司從第一季就有授權收入、推出產品是推向大眾，這個定調是設計定的；所以那幾頁寫的是授權客戶那一側。
 * 一筆是 key、good 或 bad、內文裡的原句 from、換成的 to；milestonePage 照它換
 */
const NEVER_DEPLOYED = [
  { key: 'memory', kind: 'good', from: '一位早發性失智症患者的女兒寫信給你們。',
    to: '一位早發性失智症患者的女兒寫信給你們，信是從一家照護軟體轉來的。' },
  { key: 'memory', kind: 'bad', from: '訓練目標裡有一項叫做「對話留存率」。',
    to: '訓練目標裡有一項是授權客戶要的：「對話留存率」。' },
];

/*
 * Navier–Stokes 那一格（swarm）內文裡的「懸了{N}年」：{N} 是這一局的遊戲年減 YEARS_HUNG_FROM，寫成中文數字
 * （從 1934 年算，設計定的；照遊戲年印）。玩得到的遊戲年 2026～2044（到 2045 這一局就結束），印的是九十二～一百一十。只讀 state.year
 */
const YEARS_HUNG_FROM = 1934;
const HUNG_DIGITS = '〇一二三四五六七八九';
/* 0～999 寫成中文數字：九十二、一百、一百零一、一百一十一（百位之後十位是 0 補「零」、是 1 寫「一十」） */
function yearsWord(years) {
  const tens = (part) => HUNG_DIGITS[Math.floor(part / 10)] + '十' + (part % 10 ? HUNG_DIGITS[part % 10] : '');
  if (years < 10) return HUNG_DIGITS[years];
  if (years < 20) return '十' + (years % 10 ? HUNG_DIGITS[years % 10] : '');
  if (years < 100) return tens(years);
  const head = HUNG_DIGITS[Math.floor(years / 100)] + '百';
  const rest = years % 100;
  return head + (!rest ? '' : rest < 10 ? '零' + HUNG_DIGITS[rest] : tens(rest));
}

/**
 * 這一個里程碑（MILESTONES 的一格）這一次畫的那一頁的 { title, body }：好結局而同類突破已經演過（again.when），
 * 換成 again 的；內文照開局換字（MILESTONE_ORIGIN_WORDS 查得到的那幾句換掉同一個位置的元素），
 * swarm 那一格的 {N} 換成懸了幾年（yearsWord），
 * 推出產品沒按過的局再照 NEVER_DEPLOYED 換那幾句；good／bad 的 body 本身不動。
 * 只讀 state、不抽亂數；checkMilestones 與 --audit 共用。
 */
export function milestonePage(state, milestone, bad) {
  const e = bad ? milestone.bad : milestone.good;
  const page = !bad && e.again && e.again.when(state) ? e.again : e;
  const words = MILESTONE_ORIGIN_WORDS[state.origin] || {};
  let lines = page.body;
  for (const [short, where] of Object.entries(MILESTONE_WORD_AT)) {
    if (!words[short] || where.key !== milestone.key || page !== milestone[where.kind]) continue;
    lines = lines.map((line, i) => (i === where.at ? words[short] : line));
  }
  if (milestone.key === 'swarm' && Array.isArray(lines)) {
    const years = yearsWord(state.year - YEARS_HUNG_FROM);
    lines = lines.map((line) => line.split('{N}').join(years));
  }
  /* body 寫成函式的那一頁（screens.mjs 的 bodyOf 渲染時才解）不換 */
  if (!(state.acts && state.acts.deploy) && Array.isArray(lines)) {
    for (const one of NEVER_DEPLOYED) {
      if (one.key !== milestone.key || page !== milestone[one.kind]) continue;
      lines = lines.map((line) => (line === one.from ? one.to : line));
    }
  }
  return { title: page.title, body: lines };
}

/**
 * 里程碑判好壞的落差地板：落差（能力減對齊）超過「地板與能力 × 0.30 取大的那一個，加 -2～4 的亂數」
 * 就是壞的那一版（風險與安全債那兩條另外判）。能力不到 地板 ÷ 0.30 時能力 × 0.30 比地板小，
 * 所以用到地板的只有開頭三格 memory、assistant、multimodal，其餘各格照能力 × 0.30 判。
 * 值是作者定的數：開局第一擊（memory）的好壞要接近擲硬幣，不是一面倒的懲罰。
 * 用到地板的是哪幾格，由 test/contract/milestone-floor.test.mjs 檢查。
 */
export const MILESTONE_GAP_FLOOR = 7;

/** 能力到了、還沒出現過的里程碑，一頁一頁畫完。落差、風險或安全債太高，畫的是壞的那一版。gameLoop 每季呼叫一次。 */
export async function checkMilestones(state) {
  for (const milestone of MILESTONES) {
    if (state.cap < milestone.at || state.milestones[milestone.key]) continue;
    state.milestones[milestone.key] = true;
    const gap = gapOf(state);
    // 落差跟能力的三成比，讓前期的壞結局也真的可能發生；不低於 MILESTONE_GAP_FLOOR，前期才不是一面倒
    const bad = (gap > Math.max(MILESTONE_GAP_FLOOR, state.cap * 0.30) + randFloat(-2, 4))
      || state.risk > 58 || state.debt > 34;
    const e = bad ? milestone.bad : milestone.good;
    if (milestone.flag) state[milestone.flag] = true;
    /* 好的那一版演過記 state.seen['<key>:good']：只給字讀、不進門檻與機率（金框 ignition 讀 mars 那一格換版） */
    if (!bad) state.seen[milestone.key + ':good'] = true;
    if (!bad) state.goodMilestones = (state.goodMilestones || 0) + 1;
    state.mood = clamp(state.mood + (bad ? -12 : 9), 0, 100);
    /*
     * state.log 在這裡是暫存區：清空 → 跑 fx → 把它寫的那幾行收成 fxLines。
     * **收完要還回去。** 這一支跑在季度結算頁之前，而那一頁印的就是 state.log ——
     * 直接清掉的話，玩家這一季按的那個行動印過的每一句話都會消失，
     * 而且畫面上不會有任何徵兆，那一頁只是變短。
     * test/regression/quarterly.test.mjs 有一條「里程碑不會清掉這一季的行動輸出」鎖著。
     */
    const keep = state.log;
    state.log = [];
    const m0 = state.money;
    const inc0 = state.incidents;
    e.fx(state);
    /* 這一頁自帶的事故（壞的那一版 incidents +1）另記一個數：那一頁沒有公開的選單可選，
       公信力照里程碑的權重扣、不算沒公開（derive.mjs 的 credibility）。openReports 不動 */
    state.msIncidents = (state.msIncidents || 0) + (state.incidents - inc0);
    /* 扣的與送的都乘 giftInflation，跟 repriceRun 不帶 mild 的那一條同一條（derive.mjs）：沒有選項的錢同一個量級 */
    const mk = giftInflation(state);
    state.money = m0 + (state.money - m0) * mk;
    acct(state, '里程碑', state.money - m0);
    const fxLines = state.log.map((line) => repriceTxt(line, mk));
    state.log = keep;
    /* 好結局而同類突破已經演過：標題與內文換成 again 的（milestonePage）；考據、效果、顏色與 kicker 照 e */
    const page = milestonePage(state, milestone, bad);
    tl(state, bad ? 'dark' : 'milestone', page.title);
    await eventScreen(state, {
      /* 壞的那一版分兩種 kicker（設計定的）：這一頁自帶事故的（fx 把 incidents 往上加）一種、不帶的一種 */
      kicker: bad ? (state.incidents > inc0 ? '能力里程碑 · 代價' : '能力里程碑 · 隱憂') : '能力里程碑 · 突破',
      title: page.title,
      body: page.body,
      fx: fxLines,
      ref: e.ref,
      color: bad ? C.Red : C.Grn,
    });
    clampAll(state);
  }
}
