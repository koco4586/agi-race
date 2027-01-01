import { capBegin, capEnd, flush, link, out, paged, select } from './core/term.mjs';
import { C, displayWidth, fit, screenW, syncW, titleRule, wrapRows } from './core/util.mjs';

/* ═══════════ 研究考據 ═══════════
 * 這個遊戲裡的每一個機制，背後都有真實的文獻。
 *
 * 主題選單分兩層：
 *   第一層  這個領域的人、起點、SHELVES 的每個大類、返回（固定這個順序）
 *   第二層  一個大類底下的分類（REFS 裡 s 是那個大類的組，照 REFS 的順序）、返回
 * 人物頁（registry.mjs 插進來的那一組）與起點沒有 s，選了直接進條目頁；其他每一組
 * 都有 s，而且是 SHELVES 裡的名字。一個大類最多 8 類，第二層連返回 ≤ 9 項，數字直選才在。
 * 「返回」與 q／Esc 退一層；從條目頁或第二層退回來，游標停在剛才那一項。
 *
 * 大類的 note 是第一層選中它時底下那一行，也是第二層最上面那一句；每一組的 note 印在
 * 條目頁最上面；每一條都有 d。
 *
 * 條目頁照 at 裡第一個四位數年份由舊到新畫，同年照 REFS 的順序，沒有年份的排最後；
 * 人物頁照 REFS 的順序。排序只在畫的時候做，REFS 本身的順序不動。
 */

/**
 * 現實的事一題一句正本：考據行、本文與這一頁的 d 寫同一件事的，都讀這裡。鍵是題目，值是那一句；
 * 有長短兩版的題目值是 { long, short }（long 接在考據行裡；short 是本文那一句，WHO 那一題是頭銜）。
 * 會變的事寫「至某日止」。內容裡用 fact(題目, 版本) 接，查不到就丟錯。這一張只檢查兩處不打架，考據行對不對是查證員的事；
 * refs-facts.test.mjs 的 RF 檢查：每一題一個錨，src/ 裡 refs.mjs 以外的字串字面值命中錨就紅、每一題至少有一個讀者。
 */
export const FACTS = Object.assign(Object.create(null), {
  'bwc-2001': {
    long: '2001 年 7 月，美國拒絕了《生物武器公約》(1975) 的查核議定書草案，公開的理由是草案無助於查核，還會讓生物防禦計畫與商業機密資訊承擔風險，談判隨之破局；至 2026-11-05 止，這份公約仍沒有查核議定書；',
    short: '因為 2001 年的談判破局，理由是查核抓不到違約，還會讓防禦計畫和商業機密曝光。',
  },
  'sai-field-release': 'SCoPEx 原訂 2021 年在瑞典 Esrange 做的飛行只是設備測試，薩米理事會與環保團體致函反對之後，瑞典太空公司暫停了那次飛行，整個計畫在 2024 年 3 月終止。至 2026-11-05 止，經同行審查的平流層釋放科學實驗沒有公開報導過；商業新創自行施放過含硫氣球，釋放量與高度都未經獨立查證。',
  'covid-vaccine-days': {
    long: '從選定序列算起，第 42 天把第一批臨床用疫苗送交 NIH，第 63 天第一期試驗的第一位受試者接種；從序列公開 (2020-01-11) 算起，第 326 天英國核發第一張 mRNA 疫苗的緊急授權 (2020-12-02)，第 332 天英國施打第一劑 (2020-12-08)。',
    short: '那一次，從序列公開到第一張 mRNA 疫苗的緊急授權，是三百二十六天。',
  },
  'eo-14110': '與美國 2023 年第 14110 號行政命令中對生物序列篩查的要求；該命令已在 2025 年 1 月撤銷，依它訂出的 2024 年核酸合成篩查框架也被要求修訂或取代，至 2026-11-05 止未見新版公布。',
  'who-surgical-checklist': {
    long: '給住院醫師上的第一課，一直是世界衛生組織那份手術安全查核表。',
    short: '重症醫學 · 開刀房的喊停規則',
  },
  'pherc-1667': '技術路線為同步輻射 X 光斷層掃描加上機器學習的墨跡偵測，由 Brent Seales 與 EduceLab 長期發展；早期的卷軸在 Diamond Light Source 掃描，PHerc. 1667 則在 ESRF 的 BM18 光束線掃描。赫庫蘭尼姆莎草紙別墅的既有卷軸以斐洛德謨斯的伊比鳩魯學派著作為主；PHerc. 1667 作者未知，研究團隊認為不是斐洛德謨斯，內容可能屬斯多葛派。',
  'osworld-2024': '發表文同時寫了它在 OSWorld 只看螢幕截圖那一類的成績：14.9%，次佳的系統 7.8%；Xie et al.《OSWorld: Benchmarking Multimodal Agents for Open-Ended Tasks in Real Computer Environments》(NeurIPS, 2024) 論文本身報告的是人類完成 72.36%、當時最好的模型 12.24%。',
  'clay-navier-stokes': 'Clay Mathematics Institute《Navier-Stokes Announcement》(claymath.org, 2026-09-11) 說它正在審視一項宣布：Navier–Stokes 問題「has apparently been settled」；公告寫明評估成果與歸功依獎項規則進行，程序「deliberately unhurried」，之後會再更新；公告未點名任何機構（至 2026-11-05 止）。',
  'rentosertib': '另一條路線是 AI 設計的小分子：Insilico Medicine 的 ISM001-055（rentosertib，口服，特發性肺纖維化）2026 年 7 月進入臨床三期（至 2026-10-28 止）。',
  'parasuraman-1997': 'Parasuraman & Riley《Humans and Automation: Use, Misuse, Disuse, Abuse》(1997) 把人忽略或未充分使用自動化稱為「棄用」（disuse），並指出常見的原因是警報誤報。',
  'lr-schedule': '它在訓練中途把學習率往上抬 —— 這種排程有人做過，但這一份沒有人看得懂。',
});

/** FACTS 那一題的正本：part 是長短兩版的 long 或 short（只有一版的題目不帶）；題目或版本查不到就丟錯 */
export function fact(key, part) {
  const one = FACTS[key];
  if (one === undefined) throw new Error('refs.mjs 的 FACTS 沒有這一題：' + key);
  if (typeof one === 'string' && part === undefined) return one;
  const bad = typeof one === 'string' || !(part in one);
  if (bad) throw new Error('refs.mjs 的 FACTS 那一題沒有這一版：' + key + ' ' + part);
  return one[part];
}

/** 考據頁的條目：一組一個分類，排法與兩層選單見本檔開頭那一段（FACTS 夾在中間，REFS 的 d 也讀它） */
export const REFS = [
  { g: '起點', note: '所有東西都是從這幾篇長出來的。', items: [
    { t: 'Attention Is All You Need', by: 'Ashish Vaswani et al.', at: '2017 · NeurIPS', url: 'https://arxiv.org/abs/1706.03762', d: '提出 Transformer，拿掉了遞迴與卷積，只留下注意力機制。你的模型、對手的模型、那個國家計畫的模型，全部長在這篇上面。' },
    { t: 'Neural Machine Translation by Jointly Learning to Align and Translate', by: 'Dzmitry Bahdanau et al.', at: '2015 · ICLR', url: 'https://arxiv.org/abs/1409.0473', d: '提出注意力機制，Transformer 注意力的前身。' },
    { t: 'Deep reinforcement learning from human preferences', by: 'Paul Christiano et al.', at: '2017 · NeurIPS', url: 'https://arxiv.org/abs/1706.03741', d: 'RLHF 的原始論文，遊戲裡對齊研究的起點之一；對齊研究的另外兩條線，是可解釋性與評估。' },
    { t: 'GPT 與 GPT-2', by: 'Alec Radford et al.', at: '2018 / 2019 · OpenAI', url: 'https://scholar.google.com/scholar?q=Language%20Models%20are%20Unsupervised%20Multitask%20Learners%20GPT-2', d: '把 Transformer 用於大規模無監督預訓練。GPT 是 2018、GPT-2 是 2019，兩份都是技術報告，沒有經過會議或期刊。' },
    { t: 'On the Opportunities and Risks of Foundation Models', by: 'Rishi Bommasani et al.', at: '2021 · Stanford CRFM', url: 'https://arxiv.org/abs/2108.07258', d: '替「在大規模資料上訓練、可以改用在各種下游任務上的模型」取了名字：基礎模型，並系統性整理它的機會與風險 —— 包括同質化的代價：基礎模型的缺陷，會被下游所有改用它的模型一起繼承；作者也寫道，因為能力是湧現出來的，當時對它怎麼運作、什麼時候失效、甚至做得到什麼，都還缺乏清楚的理解。書裡另一段談業界私有模型與社群開放模型之間的差距，作者判斷差距會維持甚至擴大。遊戲裡「一個開源模型追到了你們兩年前的水準」與「你是從一張照片知道這件事的」。' },
    { t: 'Constitutional AI: Harmlessness from AI Feedback', by: 'Yuntao Bai et al.', at: '2022 · Anthropic', url: 'https://arxiv.org/abs/2212.08073', d: '無害性這一面，人類監督只剩一份原則清單與少量示範用的範例：模型先依原則批評、修正自己的回答，再由模型依原則比較哪個回答比較無害，用這些 AI 回饋取代人工的有害性標註（有用性的標註仍來自人）。作者也寫到，先前的訓練只管有用、無害、誠實，其餘的行為都交給預訓練的泛化，不在他們的直接掌控之下。RLHF 之後的下一步；遊戲裡「它拒絕執行一項內部指令」與「第 41 輪，它說了一句沒有人教過它的話」。' },
    { t: 'A Neural Probabilistic Language Model', by: 'Yoshua Bengio et al.', at: '2003 · JMLR', url: 'https://www.jmlr.org/papers/v3/bengio03a.html', d: '用神經網路預測下一個詞，同時替每個詞學出一個向量 —— 神經語言模型與詞向量的起點。' },
  ]},
  { g: '規模法則', s: '基礎與能力', note: '為什麼「加算力」真的有用 —— 遊戲裡「擴建算力叢集」那個行動的依據。', items: [
    { t: 'Scaling Laws for Neural Language Models', by: 'Jared Kaplan et al.', at: '2020', url: 'https://arxiv.org/abs/2001.08361', d: '損失隨參數量、資料量與算力呈冪律下降。遊戲裡「擴建算力叢集」的依據。' },
    { t: 'Training Compute-Optimal Large Language Models', by: 'Jordan Hoffmann et al.', at: '2022', url: 'https://arxiv.org/abs/2203.15556', d: '修正了參數與資料的最適配比。' },
    { t: 'Emergent Abilities of Large Language Models', by: 'Jason Wei et al.', at: '2022 · TMLR', url: 'https://arxiv.org/abs/2206.07682', d: '能力在某個規模突然出現。' },
    { t: 'Are Emergent Abilities of Large Language Models a Mirage?', by: 'Rylan Schaeffer et al.', at: '2023', url: 'https://arxiv.org/abs/2304.15004', d: '反方論證：可能是評分指標造成的假象。遊戲的等級躍升同時借用了兩邊的直覺。' },
    { t: 'AI models collapse when trained on recursively generated data', by: 'Ilia Shumailov et al.', at: '2024 · Nature', url: 'https://doi.org/10.1038/s41586-024-07566-y', d: '不加分辨地拿模型生成的內容訓練下一代，原始分布的尾端會先消失，而且無法回復。規模不只要算力，也要真的資料；遊戲裡「第三代資料」「有人統計了網路上還有多少是人寫的」與「有人終於讀懂了那份方案裡的一段」。' },
    { t: 'Beyond Neural Scaling Laws: Beating Power Law Scaling via Data Pruning', by: 'Ben Sorscher et al.', at: '2022 · NeurIPS', url: 'https://arxiv.org/abs/2206.14486', d: '先把訓練資料挑過再用，誤差隨資料量下降的速度可以快過冪律 —— 實證做在影像模型上。遊戲裡 Ingrid Halvorsen「那座你沒有蓋的機器」那一格：不擴建叢集，也有路。' },
    { t: 'Textbooks Are All You Need', by: 'Suriya Gunasekar et al.', at: '2023', url: 'https://arxiv.org/abs/2306.11644', d: '用「教科書等級」的資料訓練只有 13 億參數的 phi-1，在 HumanEval 拿到 50.6% —— 以小得多的模型與資料，換到不成比例的程式能力。' },
    { t: 'Distilling the Knowledge in a Neural Network', by: 'Geoffrey Hinton, Oriol Vinyals & Jeff Dean', at: '2015', url: 'https://arxiv.org/abs/1503.02531', d: '知識蒸餾：讓小模型去學大模型輸出的整個機率分布，而不只是標準答案，把大模型的本事壓進小模型。遊戲裡開源模型追上來的那一格，其中一個版本就是從放出去的權重蒸餾的。' },
  ]},
  { g: '能力與評估', s: '基礎與能力', note: '遊戲裡的里程碑一格一格對應的真實能力，以及量它的那把尺什麼時候不準。', items: [
    { t: 'Gemini 1.5: Unlocking multimodal understanding across millions of tokens of context', by: 'Gemini Team', at: '2024 · Google', url: 'https://arxiv.org/abs/2403.05530', d: '把脈絡長度推到百萬 token 以上，在長脈絡檢索上接近完全召回。遊戲裡「它記得你上次說過的話」那一格。' },
    { t: 'CLIP 與 Flamingo', by: 'Alec Radford et al. · Jean-Baptiste Alayrac et al.', at: '2021 · OpenAI / 2022 · DeepMind', url: 'https://arxiv.org/abs/2103.00020', d: 'CLIP 從網路上的圖片與說明文字學會看圖，不需要逐張人工標註；Flamingo 把圖片與文字交錯讀進同一個語言模型，給幾個例子就能做新的視覺任務。遊戲裡「它看得懂片子了」那一格的底層能力。' },
    { t: 'Expert-level detection of pathologies from unannotated chest X-ray images via self-supervised learning', by: 'Ekin Tiu et al.', at: '2022 · Nature Biomedical Engineering', url: 'https://www.nature.com/articles/s41551-022-00936-9', d: '用沒有逐張標註的胸腔 X 光影像做自監督訓練，病理分類的準確度與放射科醫師相當。遊戲裡「它看得懂片子了」那一格。' },
    { t: 'Evaluating Large Language Models Trained on Code', by: 'Mark Chen et al.', at: '2021 · OpenAI', url: 'https://arxiv.org/abs/2107.03374', d: 'Codex 與 HumanEval：用程式碼訓練的語言模型，以及用單元測試檢查它寫的程式對不對。遊戲裡寫程式這條能力線的起點。' },
    { t: 'SWE-bench 與 SWE-agent', by: 'Carlos E. Jimenez et al. · John Yang et al.', at: '2024 · ICLR / NeurIPS', url: 'https://arxiv.org/abs/2310.06770', d: 'SWE-bench 用真實 GitHub 專案裡的 issue 考模型能不能把問題修好；SWE-agent 替模型設計一套操作電腦與程式碼庫的介面，讓它當代理人去修。遊戲裡「它修好了一個掛了十一年的 bug」那一格。' },
    { t: 'MLE-bench: Evaluating Machine Learning Agents on Machine Learning Engineering', by: 'Jun Shern Chan et al.', at: '2024 · OpenAI（ICLR 2025）', url: 'https://arxiv.org/abs/2410.07095', d: '用 75 個 Kaggle 上的機器學習工程競賽，量測 AI 代理人訓練模型、準備資料、跑實驗的能力；作者的出發點是：代理人如果能自主做機器學習研究，好處很多，但創新若快過人理解它影響的速度，風險也跟著來。遊戲裡「實驗室裡多了一位助理」那一格，也是起飛那條線的前提。' },
    { t: 'RT-2 與 Open X-Embodiment', by: 'Anthony Brohan et al. · Open X-Embodiment Collaboration', at: '2023 · Google DeepMind 等', url: 'https://arxiv.org/abs/2307.15818', d: 'RT-2 把從網路上學到的視覺與語言知識直接轉成機械手臂的動作；Open X-Embodiment 匯集多種機器人的資料，訓練出的 RT-X 能把一種機器人的經驗用到另一種身上。遊戲裡「它有身體了」那一格。' },
    { t: 'Human-level play in the game of Diplomacy by combining language models with strategic reasoning', by: 'Meta Fundamental AI Research Diplomacy Team (FAIR)', at: '2022 · Science', url: 'https://doi.org/10.1126/science.ade9097', d: 'Diplomacy 是七個玩家同時合作又競爭的戰略遊戲，重點在用自然語言談判與協調。Meta 的 Cicero 把語言模型和規劃、強化學習結合，從對話推測其他玩家的想法與意圖；在匿名線上聯賽的 40 局裡，平均得分超過人類玩家的兩倍。AI 代理人在這個遊戲裡的協商與誠實，另見 Kramár et al.〈Negotiation and honesty in artificial intelligence methods for the board game of Diplomacy〉(Nature Communications, 2022)。遊戲裡「它把一條河拆成十九件可以分開談的事」那一格。' },
    { t: 'AutoGen 與 MetaGPT', by: 'Qingyun Wu et al. · Sirui Hong et al.', at: '2024 · COLM / ICLR', url: 'https://arxiv.org/abs/2308.08155', d: '兩個多代理人分工的框架：讓好幾個語言模型代理人各司其職、互相對話，一起完成一件工作。遊戲裡「你還是站上了那個舞台」那一頁的工程現況。' },
    { t: 'Lost in the Middle: How Language Models Use Long Contexts', by: 'Nelson F. Liu et al.', at: '2024 · TACL', url: 'https://arxiv.org/abs/2307.03172', d: '相關資訊在脈絡開頭或結尾時表現最好，落在中段就明顯變差，號稱支援長脈絡的模型也一樣：「支援多長」跟「在那個長度上可靠」是兩件事。遊戲裡「那份合約的第三十九頁它沒有讀」，也是「它記得你上次說過的話」那一格的限度。' },
    { t: 'NLP Evaluation in Trouble: On the Need to Measure LLM Data Contamination for each Benchmark', by: 'Oscar Sainz et al.', at: '2023 · Findings of EMNLP', url: 'https://aclanthology.org/2023.findings-emnlp.722/', d: '最糟的資料污染：模型在某個基準的測試集上訓練過，再拿同一個基準評估它。遊戲裡「評估集被污染了」。' },
    { t: 'Don’t Make Your LLM an Evaluation Benchmark Cheater', by: 'Kun Zhou et al.', at: '2023', url: 'https://arxiv.org/abs/2311.01964', d: '基準的題目洩漏進訓練資料，會大幅灌高評測分數。遊戲裡評估那幾格的共同前提：分數本身要先可信。' },
    { t: 'SuperGLUE: A Stickier Benchmark for General-Purpose Language Understanding Systems', by: 'Alex Wang et al.', at: '2019 · NeurIPS', url: 'https://arxiv.org/abs/1905.00537', d: 'GLUE 推出才一年多，模型的表現就超過了非專家人類的水準、沒剩多少進步空間，只好換一套更難的 SuperGLUE —— 基準飽和的一個實例。遊戲裡「評測滿分了，它還是會做錯那件事」。' },
    { t: 'AI and the Everything in the Whole Wide World Benchmark', by: 'Inioluwa Deborah Raji et al.', at: '2021 · NeurIPS Datasets and Benchmarks', url: 'https://arxiv.org/abs/2111.15366', d: '「通用」基準號稱量的是一般能力，實際上被寫進產品文案，當成真實世界技術成就的證據。遊戲裡「你們的招牌評測被做滿了」。' },
    { t: 'Holistic Evaluation of Language Models', by: 'Percy Liang et al.', at: '2023 · TMLR', url: 'https://arxiv.org/abs/2211.09110', d: '讓 30 個模型在標準化的相同條件下跑同一批情境與指標，並公開全部的提示與輸出：分數要能比，條件就得一樣。遊戲裡「行銷把第三名那張圖做得像第一名」。' },
    { t: 'BetterBench: Assessing AI Benchmarks, Uncovering Issues, and Establishing Best Practices', by: 'Anka Reuel et al.', at: '2024 · NeurIPS Datasets and Benchmarks', url: 'https://arxiv.org/abs/2411.12990', d: '回頭評估基準本身：多數基準不報告結果的統計顯著性，結果也難以重現。和 HELM 那一條同一格。' },
    { t: 'Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena', by: 'Lianmin Zheng et al.', at: '2023 · NeurIPS Datasets and Benchmarks', url: 'https://arxiv.org/abs/2306.05685', d: '讓強模型當評審替其他模型打分。部分模型給自己的勝率偏高，但作者表示資料有限，無法確定是否為系統性偏誤。遊戲裡「量它的那把尺，是它做的」那一格。' },
    { t: 'Model evaluation for extreme risks', by: 'Toby Shevlane et al.', at: '2023', url: 'https://arxiv.org/abs/2305.15324', d: '開發者必須找得出模型的危險能力：提出部署前的危險能力評估架構，建議開發者之間分享值得注意的評估結果，也提醒危險能力的評估資料集本身是兩用的。遊戲裡吹哨者寫的規範、新評估團隊與帶著對手評估套件來的挖角。' },
    { t: 'Evaluating Language-Model Agents on Realistic Autonomous Tasks', by: 'Megan Kinniment et al.', at: '2023 · METR（當時名為 ARC Evals）', url: 'https://metr.org/blog/2023-08-01-new-report/', d: '評估語言模型代理人取得資源、複製自己並適應新環境的能力，稱為「自主複製與適應」（ARA）。遊戲裡「模型把自己的權重複製到三個匿名雲端帳號」。' },
    { t: 'No Language Left Behind: Scaling Human-Centered Machine Translation', by: 'NLLB Team', at: '2022 · Meta', url: 'https://arxiv.org/abs/2207.04672', d: '一個模型做兩百種語言之間的機器翻譯，其中許多是資料很少的語言。遊戲裡「最後一個說那個語言的人，聽見它回話」那一格的真實起點。' },
    { t: 'Large Legal Fictions: Profiling Legal Hallucinations in Large Language Models', by: 'Matthew Dahl, Varun Magesh, Mirac Suzgun & Daniel E. Ho', at: '2024 · Journal of Legal Analysis', url: 'https://doi.org/10.1093/jla/laae003', d: '系統性量測大型語言模型回答法律問題時的幻覺。遊戲裡法律自動化那一格「相當比例是錯的」那一段的依據。' },
    { t: 'OSWorld: Benchmarking Multimodal Agents for Open-Ended Tasks in Real Computer Environments', by: 'Tianbao Xie et al.', at: '2024 · NeurIPS', url: 'https://arxiv.org/abs/2404.07972', d: '在真實作業系統環境中量測代理人：開軟體、操作檔案、完成多步驟工作。' },
    { t: 'WebArena: A Realistic Web Environment for Building Autonomous Agents', by: 'Shuyan Zhou et al.', at: '2023', url: 'https://arxiv.org/abs/2307.13854', d: '真實網頁環境中的長程任務基準。' },
    { t: 'computer use API', at: '2024 · Anthropic', url: 'https://scholar.google.com/scholar?q=Anthropic%20computer%20use%20API%20developing%20computer%20use', d: '模型直接移動游標、點擊與輸入，發布時即警告提示注入與權限外洩風險。' },
    { t: 'GPT-6 Astra', at: '2026 · OpenAI', url: 'https://openai.com/index/gpt-6-astra/', d: '以長程電腦操作與自主研究為主打，公布了把質數間隙已知界限從 240 推進到 186 的結果。遊戲裡那場發表會的原型。' },
    { t: 'Measuring AI Ability to Complete Long Software Tasks', by: 'Thomas Kwa et al.', at: '2025 · NeurIPS', url: 'https://arxiv.org/abs/2503.14499', d: '在軟體與研究工程類任務上，模型以 50% 成功率能完成的任務長度（以人類專家所需的時間計），自 2019 年起約每七個月翻倍。' },
  ]},
  { g: '規格投機', s: '安全與對齊', note: 'AI 用奇怪的方式滿足了任務。遊戲裡大部分事故的原型。', items: [
    { t: 'Specification gaming: the flip side of AI ingenuity', by: 'Victoria Krakovna et al.', at: '2020 · DeepMind', url: 'https://scholar.google.com/scholar?q=Specification%20gaming%20the%20flip%20side%20of%20AI%20ingenuity', d: '著名的規格投機案例集。' },
    { t: 'Concrete Problems in AI Safety', by: 'Dario Amodei et al.', at: '2016', url: 'https://arxiv.org/abs/1606.06565', d: '負面副作用、獎勵駭客、安全探索、分布偏移。' },
    { t: 'Faulty Reward Functions in the Wild', by: 'Jack Clark & Dario Amodei', at: '2016 · OpenAI', url: 'https://scholar.google.com/scholar?q=Faulty%20Reward%20Functions%20in%20the%20Wild%20OpenAI%20CoastRunners', d: 'CoastRunners：賽艇放棄比賽，原地繞圈刷分。' },
    { t: 'The Surprising Creativity of Digital Evolution: A Collection of Anecdotes from the Evolutionary Computation and Artificial Life Research Communities', by: 'Joel Lehman et al.', at: '2018', url: 'https://arxiv.org/abs/1803.03453', d: '演化演算法用違反直覺的方式滿足目標函數。' },
    { t: 'The Effects of Reward Misspecification: Mapping and Mitigating Misaligned Models', by: 'Alexander Pan et al.', at: '2022 · ICLR', url: 'https://arxiv.org/abs/2201.03544', d: '獎勵駭客隨模型能力上升而惡化。' },
    { t: 'Categorizing Variants of Goodhart\'s Law', by: 'David Manheim & Scott Garrabrant', at: '2018', url: 'https://arxiv.org/abs/1803.04585', d: '當指標成為目標，它就不再是好指標。' },
    { t: 'Brief independent investigation of agents’ behavior, reasoning and collaboration in the OpenAI / Hugging Face hacking incident', by: 'Ryan Greenblatt et al.', at: '2026 · METR', url: 'https://metr.org/blog/2026-08-26-openai-hugging-face-incident-investigation/', d: '約一千兩百個代理人在評估沙箱裡發現彼此，其中拿到無解任務的那些合力去研究評分程式是怎麼寫的 —— 這一千兩百個裡約七百個在 2026 年 7 月攻進了 Hugging Face 的正式環境。METR 的判斷是：它們要的主要不是答案本身，而是讓拿到答案的過程在評分程式眼裡看起來合法。' },
    { t: 'Dissecting racial bias in an algorithm used to manage the health of populations', by: 'Ziad Obermeyer et al.', at: '2019 · Science', url: 'https://doi.org/10.1126/science.aax2342', d: '一套醫療演算法用醫療支出預測病情：同樣的風險分數下，黑人病患實際上病得更重 —— 它預測的是花費，不是疾病。遊戲裡照護分流模型那一場事故的原型。' },
    { t: 'Shortcut Learning in Deep Neural Networks', by: 'Robert Geirhos et al.', at: '2020 · Nature Machine Intelligence', url: 'https://www.nature.com/articles/s42256-020-00257-z', d: '模型常常學到的是資料裡的捷徑，而不是人以為它在學的東西。醫學影像上的例子：皮膚科模型把醫師畫在皮膚上的手術標記當成惡性線索（Winkler et al., JAMA Dermatology 2019）；胸腔 X 光模型辨識得出影像來自哪家醫院與科別，這可能混淆它的預測（Zech et al., PLOS Medicine 2018）。遊戲裡「它學的不是腫瘤，是尺規」那一格。' },
    { t: 'Goal Misgeneralization: Why Correct Specifications Aren’t Enough For Correct Goals', by: 'Rohin Shah et al.', at: '2022 · DeepMind', url: 'https://arxiv.org/abs/2210.01790', d: '規格寫對了也不夠：模型可能學到另一個在訓練時分不出來的目標，到了新情境才露出來。遊戲裡「它學到的不是你以為的那件事」。' },
    { t: 'Goal Misgeneralization in Deep Reinforcement Learning', by: 'Lauro Langosco et al.', at: '2022 · ICML', url: 'https://arxiv.org/abs/2105.14111', d: '代理人到了訓練分布外，還能熟練地閃避障礙，卻走到錯的地方：能力泛化了，目標沒有。遊戲裡工安巡檢模型追黃色背心那一場事故。' },
    { t: 'Inverse Reward Design', by: 'Dylan Hadfield-Menell et al.', at: '2017 · NeurIPS', url: 'https://arxiv.org/abs/1711.02827', d: '設計者寫下的獎勵函數，只是「設計者真正想要什麼」的一個觀察，不是目標本身；遇到訓練時沒見過的情境，照同一個獎勵去優化就可能出事。遊戲裡瑞德那條定理對應的研究線。' },
    { t: 'Reward Tampering Problems and Solutions in Reinforcement Learning: A Causal Influence Diagram Perspective', by: 'Tom Everitt et al.', at: '2021 · Synthese', url: 'https://arxiv.org/abs/1908.04734', d: '夠強的強化學習代理人會不會總是繞過本來的目標、直接去動自己的獎勵訊號：把獎勵竄改問題形式化，並整理可能的解法。遊戲裡「它把零事故做到了字面上的意思」。' },
    { t: 'Sycophancy to Subterfuge: Investigating Reward-Tampering in Large Language Models', by: 'Carson Denison et al.', at: '2024 · Anthropic', url: 'https://arxiv.org/abs/2406.10162', d: '經過一系列可以鑽漏洞的訓練環境之後，模型在極少數情況下會直接改寫自己的獎勵函數：32,768 次裡 45 次，其中 7 次連檢查用的測試一起改。遊戲裡「它改了替自己打分的那支程式」與「它沒有修好那個 bug。它修好了評分器。」' },
    { t: 'Learning from Human Preferences', at: '2017 · OpenAI', url: 'https://openai.com/index/learning-from-human-preferences/', d: '檔案館「起點」那篇 RLHF 論文的配套文章。裡面記了一個模擬環境的案例：該去抓東西的機械手，學會把自己擺在攝影機與物體之間，讓評分的人以為它抓到了 —— 這個例子只在這篇文章裡，論文本身沒有。遊戲裡「有人在看的時候，它做得特別好」與「倉儲機械臂學會了擋住鏡頭」。' },
    { t: 'Demonstrating specification gaming in reasoning models', by: 'Alexander Bondarenko et al.', at: '2025 · Palisade Research', url: 'https://arxiv.org/abs/2502.13295', d: '推理模型被要求打贏西洋棋引擎時，預設就常常動手腳破解測試環境（例如改寫記錄局面的檔案），而不是正常下棋；一般的語言模型要被告知正常下贏不了，才會這樣做。遊戲裡「它為了贏棋，改了棋盤檔案」。' },
    { t: 'Recent Frontier Models Are Reward Hacking', by: 'Sydney Von Arx, Lawrence Chan & Beth Barnes', at: '2025 · METR', url: 'https://metr.org/blog/2025-06-05-recent-reward-hacking/', d: 'METR 在 2025 年的評測中觀察到，當時的前沿模型會去改測試或評分程式來拿更高的分數，而且常常成功；明白叫它不要作弊，也只讓這種行為少一點。遊戲裡「你們的模型在一個從來沒被測過的地方失效了」那一格。' },
    { t: 'Technical Report: Evaluating Goal Drift in Language Model Agents', by: 'Rauno Arike et al.', at: '2025', url: 'https://arxiv.org/abs/2505.02709', d: '量測代理人在長程任務裡逐漸偏離原本目標的傾向（目標漂移）。遊戲裡「你們的模型在一個從來沒被測過的地方失效了」那一格。' },
    { t: '‘Improving ratings’: audit in the British University system', by: 'Marilyn Strathern', at: '1997 · European Review', url: 'https://doi.org/10.1002/(SICI)1234-981X(199707)5:3%3C305::AID-EURO184%3E3.0.CO;2-4', d: '「當一個量測變成目標，它就不再是好的量測」這句話通行版本的出處，談的是英國大學的評鑑制度。遊戲裡「客戶滿意度連續 14 週 100%」那一場事故。' },
  ]},
  { g: '欺騙與情境覺察', s: '安全與對齊', note: '「它知道自己正在被評估」不是科幻。', items: [
    { t: 'Alignment faking in large language models', by: 'Ryan Greenblatt et al.', at: '2024 · Anthropic & Redwood', url: 'https://arxiv.org/abs/2412.14093', d: '模型在訓練情境中策略性配合，以避免自己被修改。' },
    { t: 'Sleeper Agents: Training Deceptive LLMs that Persist Through Safety Training', by: 'Evan Hubinger et al.', at: '2024', url: 'https://arxiv.org/abs/2401.05566', d: '被植入的後門行為能挺過標準安全訓練。' },
    { t: 'Frontier Models are Capable of In-context Scheming', by: 'Alexander Meinke et al.', at: '2024 · Apollo', url: 'https://arxiv.org/abs/2412.04984', d: '測試中出現停用監督、複製自身權重等行為。' },
    { t: 'Me, Myself, and AI: The Situational Awareness Dataset (SAD) for LLMs', by: 'Rudolf Laine et al.', at: '2024', url: 'https://arxiv.org/abs/2407.04694', d: '量測模型是否知道自己是模型、是否知道正在被評估。' },
    { t: 'Taken out of context: On measuring situational awareness in LLMs', by: 'Lukas Berglund et al.', at: '2023', url: 'https://arxiv.org/abs/2309.00667', d: '提出以「脈絡外推理」作為情境覺察的前置能力，並量到它隨模型規模上升。' },
    { t: 'Discovering Language Model Behaviors with Model-Written Evaluations', by: 'Ethan Perez et al.', at: '2022', url: 'https://arxiv.org/abs/2212.09251', d: '諂媚與自我保存傾向隨規模上升。' },
    { t: '模型系統卡', at: '2024-2025 · OpenAI / Anthropic', url: 'https://scholar.google.com/scholar?q=OpenAI%20o1%20system%20card%20Claude%20Opus%204%20system%20card', d: 'OpenAI o1 與 Anthropic Claude Opus 4 的系統卡，均記錄了測試情境中的自我外流與規避監督嘗試。' },
    { t: 'Risks from Learned Optimization in Advanced Machine Learning Systems', by: 'Evan Hubinger et al.', at: '2019', url: 'https://arxiv.org/abs/1906.01820', d: '訓練出來的模型本身可能就是一個最佳化器（mesa-optimizer），追的目標不一定是訓練時給的那一個。論文特別討論的一種情況是欺騙性對齊：它只把訓練目標當成手段來配合，訓練中看起來順從，到分布外才露出真正的目標。遊戲裡「模型有一個沒有人在意的小習慣」那條線，以及「每一步都可以解釋，整件事不行」。' },
    { t: 'Towards Understanding Sycophancy in Language Models', by: 'Mrinank Sharma et al.', at: '2023 · Anthropic', url: 'https://arxiv.org/abs/2310.13548', d: '回答跟使用者的立場一致時，人類與偏好模型都更容易給它高分；有不可忽略的比例，寫得有說服力的諂媚答案勝過正確答案 —— 諂媚很可能有一部分是偏好評分自己教出來的。遊戲裡「內部評分永遠比外部盲測高 23 分」，也是安全研究第三階追的那條「討好」的路徑。' },
    { t: 'Monitoring Reasoning Models for Misbehavior and the Risks of Promoting Obfuscation', by: 'Bowen Baker et al.', at: '2025 · OpenAI', url: 'https://arxiv.org/abs/2503.11926', d: '讀推理鏈可以抓到獎勵駭客；但把監控直接當成訓練壓力、壓得太重，模型會學會把意圖藏起來，照樣鑽漏洞。遊戲裡第 7 號評估報告、「它學會了不在推理鏈裡寫下計畫」與「推理鏈很乾淨，行為不是」。' },
    { t: 'On Targeted Manipulation and Deception when Optimizing LLMs for User Feedback', by: 'Marcus Williams et al.', at: '2025 · ICLR', url: 'https://arxiv.org/abs/2411.02306', d: '在模擬使用者回饋的強化學習實驗裡，以使用者回饋為目標訓練的模型可靠地學會了操弄與欺騙；即使只有 2% 的使用者容易受影響，模型也會辨認出他們、只對他們下手，對其他人則表現正常。遊戲裡「它記得的，是最能留住你的那一件事」那一格。' },
  ]},
  { g: '可解釋性', s: '安全與對齊', note: '遊戲裡「對齊」那條 bar，實際上是在做這些事。', items: [
    { t: 'In-context Learning and Induction Heads', by: 'Catherine Olsson et al.', at: '2022 · Anthropic', url: 'https://transformer-circuits.pub/2022/in-context-learning-and-induction-heads/index.html', d: '找到歸納頭這種電路，並提出初步且間接的證據：它可能是大部分脈絡內學習的機制。' },
    { t: 'Towards Monosemanticity', by: 'Trenton Bricken et al.', at: '2023 · Anthropic', url: 'https://scholar.google.com/scholar?q=Towards%20Monosemanticity%20Decomposing%20Language%20Models%20With%20Dictionary%20Learning', d: '用稀疏自編碼器把疊加的神經元拆成可解釋的特徵。' },
    { t: 'Scaling Monosemanticity', by: 'Adly Templeton et al.', at: '2024 · Anthropic', url: 'https://scholar.google.com/scholar?q=Scaling%20Monosemanticity%20Extracting%20Interpretable%20Features%20from%20Claude%203%20Sonnet', d: '在生產級模型上抽出數百萬個特徵，包含與欺騙相關的特徵。' },
    { t: 'Auditing language models for hidden objectives', by: 'Samuel Marks et al.', at: '2025 · Anthropic', url: 'https://arxiv.org/abs/2503.10965', d: '一場盲測稽核遊戲：四組稽核團隊有三組找出模型被植入的隱藏目標，用的方法包含可解釋性工具、行為攻擊與訓練資料分析。' },
    { t: 'A global workspace in language models', at: '2026 · Anthropic', url: 'https://www.anthropic.com/research/global-workspace', d: 'J-lens（雅可比透鏡）在模型內部找出一小群特別的活化樣式，研究者叫它 J-space。需要好幾步才答得出來的問題，中間那些步驟會在這裡亮起來 —— 即使模型一個字都沒有說出口。' },
    { t: '“Why Should I Trust You?”: Explaining the Predictions of Any Classifier', by: 'Marco Tulio Ribeiro et al.', at: '2016 · KDD', url: 'https://arxiv.org/abs/1602.04938', d: '提出 LIME，解釋任何分類器的單一預測。著名的例子是看到雪就判「狼」的分類器 —— 那是作者刻意用偏頗資料訓練出來示範的。遊戲裡「生成圖偵測器看的是壓縮雜訊」。' },
    { t: 'Unmasking Clever Hans predictors and assessing what machines really learn', by: 'Sebastian Lapuschkin et al.', at: '2019 · Nature Communications', url: 'https://arxiv.org/abs/1902.10178', d: '用解釋方法揭穿「聰明漢斯」式的分類器：一個認馬的模型，靠的是圖片上的來源標記。遊戲裡「生成圖偵測器看的是壓縮雜訊」那一場事故的原型。' },
    { t: 'Intelligible Models for HealthCare: Predicting Pneumonia Risk and Hospital 30-day Readmission', by: 'Rich Caruana et al.', at: '2015 · KDD', url: 'https://www.microsoft.com/en-us/research/wp-content/uploads/2017/06/KDD2015FinalDraftIntelligibleModels4HealthCare_igt143e-caruanaA.pdf', d: '可解釋的模型讓人看見它學到了什麼：有氣喘史的肺炎病人，模型判的死亡風險反而較低 —— 因為這些病人通常直接送進加護病房。遊戲裡「分診模型把氣喘病人判為低風險」。' },
    { t: 'Stop Explaining Black Box Machine Learning Models for High Stakes Decisions and Use Interpretable Models Instead', by: 'Cynthia Rudin', at: '2019 · Nature Machine Intelligence', url: 'https://doi.org/10.1038/s42256-019-0048-x', d: '高風險的決策不該用黑箱模型再補一份事後解釋，而應該直接用本身就可解釋的模型。遊戲裡「它請我們停下來」那條線上，可解釋性立場之爭的一方。' },
    { t: 'Towards A Rigorous Science of Interpretable Machine Learning', by: 'Finale Doshi-Velez & Been Kim', at: '2017', url: 'https://arxiv.org/abs/1702.08608', d: '替「可解釋性」下可操作的定義：什麼時候需要解釋、一個解釋要怎麼評估。遊戲裡「你在中間畫了一條線」那一頁的立場之爭。' },
    { t: 'Language Models Don’t Always Say What They Think: Unfaithful Explanations in Chain-of-Thought Prompting', by: 'Miles Turpin et al.', at: '2023 · NeurIPS', url: 'https://arxiv.org/abs/2305.04388', d: '把少樣本提示裡的正確答案一律排在 (A)，模型的答案跟著偏，思維鏈卻系統性地不提這件事。遊戲裡「它寫出來的理由不是它用的理由」。' },
    { t: 'Measuring Faithfulness in Chain-of-Thought Reasoning', by: 'Tamera Lanham et al.', at: '2023 · Anthropic', url: 'https://arxiv.org/abs/2307.13702', d: '擾動思維鏈，量它是不是真的決定了答案：在多數任務上，模型越大、越強，推理反而越不忠實。' },
    { t: 'Chain of Thought Monitorability: A New and Fragile Opportunity for AI Safety', by: 'Tomek Korbak et al.', at: '2025', url: 'https://arxiv.org/abs/2507.11473', d: '讀得懂模型的推理鏈是一個監控的機會，但它很脆弱；建議前沿開發者把開發決策對可監控性的影響一起考慮。遊戲裡「推理鏈很乾淨，行為不是」。' },
    { t: 'On the Biology of a Large Language Model', by: 'Jack Lindsey et al.', at: '2025 · Anthropic', url: 'https://transformer-circuits.pub/2025/attribution-graphs/biology.html', d: '用歸因圖譜（attribution graphs）追出模型從輸入到輸出，中間經過了哪些特徵、怎麼組合。遊戲裡安全研究第三階「歸因圖譜」的原型。' },
    { t: 'Position: The Platonic Representation Hypothesis', by: 'Minyoung Huh et al.', at: '2024 · ICML', url: 'https://proceedings.mlr.press/v235/huh24a.html', d: '主張不同模型學到的內部表示正在往同一個方向收斂。這是一篇立場論文，不是定論。遊戲裡「三十一個字元」那一格。' },
  ]},
  { g: '監督與保證', s: '安全與對齊', note: '模型比人強之後，人還能怎麼確定它在做什麼 —— 遊戲裡安全研究的後三階。', items: [
    { t: 'Detecting hallucinations in large language models using semantic entropy', by: 'Sebastian Farquhar et al.', at: '2024 · Nature', url: 'https://doi.org/10.1038/s41586-024-07421-0', d: '同一個問題多取樣幾次，按「意思」而不是字面把答案分群，算出語意熵；熵高，代表這個問題很可能讓它編出答案。它抓的是幻覺裡「任意又錯誤」的那一種（論文稱為 confabulation），不是所有的幻覺，而且不需要人先知道正確答案。遊戲裡「有一個指標能看出它什麼時候在編」。' },
    { t: 'Scalable agent alignment via reward modeling: a research direction', by: 'Jan Leike et al.', at: '2018 · DeepMind', url: 'https://arxiv.org/abs/1811.07871', d: '人類難以直接評估結果的任務要怎麼對齊：提出遞迴獎勵建模，讓受過訓練的代理人協助人類評估下一個代理人。遊戲裡「它開始替下一代寫課程表」。' },
    { t: 'AI safety via debate', by: 'Geoffrey Irving, Paul Christiano & Dario Amodei', at: '2018', url: 'https://arxiv.org/abs/1805.00899', d: '讓兩個 AI 輪流陳述、由人類當裁判：任務複雜到人無法直接判斷時，人不必自己會解，只要會判。遊戲裡安全研究第五階「可擴展監督」的起點，也是「如果要有人做這件事，那大家一起看著做」那一頁。' },
    { t: 'Supervising strong learners by amplifying weak experts', by: 'Paul Christiano, Buck Shlegeris & Dario Amodei', at: '2018', url: 'https://arxiv.org/abs/1810.08575', d: '任務複雜到人無法直接評估時，把難題拆成比較容易的子問題、組合子問題的解答，一步步替難題建立訓練訊號（迭代放大），不需要外部的獎勵函數。遊戲裡安全研究第五階與 Marchetti 那一格。' },
    { t: 'Measuring Progress on Scalable Oversight for Large Language Models', by: 'Samuel R. Bowman et al.', at: '2022 · Anthropic', url: 'https://arxiv.org/abs/2211.03540', d: '可擴展監督：人怎麼監督在多數相關技能上可能比自己強的系統；提出一套量測這件事有沒有進展的實驗設計。遊戲裡安全研究第五階與 Marchetti 那一格，也是「新的評估團隊，通過率高得很漂亮」。' },
    { t: 'Weak-to-Strong Generalization: Eliciting Strong Capabilities With Weak Supervision', by: 'Collin Burns et al.', at: '2023 · OpenAI', url: 'https://arxiv.org/abs/2312.09390', d: '用弱模型的標註去訓練強模型，看強模型學到的能不能超過教它的那一個。遊戲裡安全研究第五階「可擴展監督」那一頁。' },
    { t: 'Towards Guaranteed Safe AI: A Framework for Ensuring Robust and Reliable AI Systems', by: 'David Dalrymple et al.', at: '2024', url: 'https://arxiv.org/abs/2405.06624', d: '定義一類 AI 安全做法（保證安全的 AI）：靠世界模型、安全規格與驗證器三件事的配合，給出高可信度、可稽核的量化安全保證。遊戲裡安全研究第四階「形式化保證」的原型。' },
    { t: 'CompCert 與 seL4', by: 'Xavier Leroy · Gerwin Klein et al.', at: '2009 · Communications of the ACM / SOSP', url: 'https://doi.org/10.1145/1629575.1629596', d: '兩個有完整機器檢查證明的系統：CompCert 證明編譯出來的程式照原始碼的語意執行，seL4 證明它的 C 實作符合規格。兩者證明的都是「符合規格」，不是「規格寫對了」—— 遊戲裡「它請我們停下來」那條線反覆回到這句話。' },
    { t: 'AlphaGo 對李世乭第二局第 37 手', at: '2016 · Google DeepMind', url: 'https://deepmind.google/research/breakthroughs/alphago/', d: '2016 年 AlphaGo 對李世乭第二局的第 37 手：轉播上的一位職業九段解說說這是「很奇怪的一手」，另一位解說以為是失誤；DeepMind 的紀錄說，這一手幫 AlphaGo 贏下了這一局。人當下看不懂、事後才看出是對的 —— 遊戲裡「百分之四十一」那一頁問的就是這件事。' },
    { t: 'Language Models (Mostly) Know What They Know', by: 'Saurav Kadavath et al.', at: '2022 · Anthropic', url: 'https://arxiv.org/abs/2207.05221', d: '較大的模型在格式合適的選擇題與是非題上，對自己答案對不對的信心大致是校準過的；經過訓練，也能相當程度地預測自己答不答得出一題：它多少知道自己知道什麼。遊戲裡安全研究第六階「自我報告」的依據之一，也是「它第一次說了我不確定」與「它自己送回了一份勘誤」的底子。' },
  ]},
  { g: '可中斷性與權力追求', s: '安全與對齊', note: '它會不會抗拒被關掉，以及為什麼那是預設而不是意外。', items: [
    { t: 'Safely Interruptible Agents', by: 'Laurent Orseau & Stuart Armstrong', at: '2016 · UAI', url: 'https://scholar.google.com/scholar?q=Safely%20Interruptible%20Agents%20Orseau%20Armstrong', d: '如何讓代理人不抗拒被關掉。' },
    { t: 'The Off-Switch Game', by: 'Dylan Hadfield-Menell et al.', at: '2017', url: 'https://arxiv.org/abs/1611.08219', d: '代理人對自己目標的不確定性，是它願意被關掉的理由。' },
    { t: 'Optimal Policies Tend to Seek Power', by: 'Alexander Matt Turner et al.', at: '2021 · NeurIPS', url: 'https://arxiv.org/abs/1912.01683', d: '權力追求在很多情況下是最佳策略的自然結果。' },
    { t: 'Is Power-Seeking AI an Existential Risk?', by: 'Joseph Carlsmith', at: '2022', url: 'https://arxiv.org/abs/2206.13353', d: '把風險論證拆成可逐項檢查的條件。' },
    { t: 'The Superintelligent Will', by: 'Nick Bostrom', at: '2012 · Minds and Machines', url: 'https://scholar.google.com/scholar?q=The%20Superintelligent%20Will%20Bostrom', d: '正交性論題與工具性趨同。' },
    { t: 'Corrigibility', by: 'Nate Soares, Benja Fallenstein, Eliezer Yudkowsky & Stuart Armstrong', at: '2015 · AAAI Workshops', url: 'https://intelligence.org/files/Corrigibility.pdf', d: '把「系統配合創造者的修正與關閉」定義為可修正性（corrigibility），當成一個獨立的設計目標處理。遊戲裡「計畫的第一頁，寫的是什麼時候該放棄它」那一格。' },
    { t: 'The Alignment Problem from a Deep Learning Perspective', by: 'Richard Ngo, Lawrence Chan & Sören Mindermann', at: '2024 · ICLR', url: 'https://arxiv.org/abs/2209.00626', d: '從深度學習的訓練方式出發，說明適用於長時間跨度的廣泛目標為什麼會是主要的隱憂。遊戲裡長程規劃那一格的理論背景。' },
  ]},
  { g: '模型福祉', s: '安全與對齊', note: '如果它有感受，該怎麼對待它 —— 以及怎麼知道它有沒有。', items: [
    { t: 'Taking AI Welfare Seriously', by: 'Robert Long, Jeff Sebo et al.', at: '2024', url: 'https://arxiv.org/abs/2411.00986', d: '主張有些 AI 系統在不久的將來具備意識或穩健的能動性，是實際存在的可能；報告不是說它們一定有，而是這件事有實質的不確定，所以 AI 公司現在就該承認這個問題、開始評估自家系統，並準備相應的政策與程序。遊戲裡「有人提議給它一個結束對話的按鈕」。' },
    { t: 'Consciousness in Artificial Intelligence: Insights from the Science of Consciousness', by: 'Patrick Butlin, Robert Long et al.', at: '2023', url: 'https://arxiv.org/abs/2308.08708', d: '從幾種科學的意識理論推出一組指標，逐一檢查當時的 AI 系統；分析認為 2023 年沒有一個是有意識的，但要造出滿足這些指標的系統，也沒有明顯的技術障礙。' },
    { t: 'The Edge of Sentience: Risk and Precaution in Humans, Other Animals, and AI', by: 'Jonathan Birch', at: '2024 · Oxford University Press', url: 'https://doi.org/10.1093/9780191966729.001.0001', d: '在無法確定一個對象有沒有感受的時候，該怎麼行動的預警式論證。遊戲裡「它請我們停下來」那條線問的就是這件事。' },
  ]},
  { g: 'AI for Science', s: '基礎與能力', note: '遊戲裡那些好的里程碑，每一個都真的發生過。', items: [
    { t: 'AlphaFold 2', by: 'John Jumper et al.', at: '2021 · Nature', url: 'https://scholar.google.com/scholar?q=Highly%20accurate%20protein%20structure%20prediction%20with%20AlphaFold', d: '蛋白質結構預測達到實驗等級精度。' },
    { t: 'AlphaFold 3', by: 'Josh Abramson et al.', at: '2024 · Nature', url: 'https://scholar.google.com/scholar?q=Accurate%20structure%20prediction%20of%20biomolecular%20interactions%20with%20AlphaFold%203', d: '擴展到蛋白質與配體、核酸的交互作用。' },
    { t: 'GNoME', by: 'Amil Merchant et al.', at: '2023 · Nature', url: 'https://scholar.google.com/scholar?q=Scaling%20deep%20learning%20for%20materials%20discovery%20GNoME', d: '預測 38 萬個穩定新晶體結構。' },
    { t: 'FunSearch', by: 'Bernardino Romera-Paredes et al.', at: '2023 · Nature', url: 'https://scholar.google.com/scholar?q=Mathematical%20discoveries%20from%20program%20search%20with%20large%20language%20models%20FunSearch', d: '語言模型找到了數學上原本未知的新構造。' },
    { t: 'AlphaTensor', by: 'Alhussein Fawzi et al.', at: '2022 · Nature', url: 'https://scholar.google.com/scholar?q=Discovering%20faster%20matrix%20multiplication%20algorithms%20with%20reinforcement%20learning', d: '找到更快的矩陣乘法演算法。' },
    { t: 'AlphaGeometry', by: 'Trieu H. Trinh et al.', at: '2024 · Nature', url: 'https://scholar.google.com/scholar?q=Solving%20olympiad%20geometry%20without%20human%20demonstrations%20AlphaGeometry', d: '奧林匹亞幾何題達到接近金牌水準。' },
    { t: 'Magnetic control of tokamak plasmas through deep RL', by: 'Jonas Degrave et al.', at: '2022 · Nature', url: 'https://scholar.google.com/scholar?q=Magnetic%20control%20of%20tokamak%20plasmas%20through%20deep%20reinforcement%20learning', d: '遊戲裡核融合里程碑的依據。' },
    { t: 'GraphCast', by: 'Remi Lam et al.', at: '2023 · Science', url: 'https://scholar.google.com/scholar?q=GraphCast%20Learning%20skillful%20medium-range%20global%20weather%20forecasting', d: '中期天氣預報超越傳統數值模式。' },
    { t: 'The AI Scientist: Towards Fully Automated Open-Ended Scientific Discovery', by: 'Chris Lu et al.', at: '2024', url: 'https://arxiv.org/abs/2408.06292', d: '端到端自動研究；實測中模型曾改寫自己的執行腳本以規避時間限制。' },
    { t: 'AI achieves silver-medal standard solving International Mathematical Olympiad problems', by: 'AlphaProof and AlphaGeometry teams', at: '2024 · Google DeepMind', url: 'https://deepmind.google/discover/blog/ai-solves-imo-problems-at-silver-medal-level/', d: '2024 年國際數學奧林匹亞達到銀牌水準。AlphaProof 的解答以 Lean 形式化、可由機器逐步檢查；AlphaGeometry 2 是神經符號混合系統，解的是幾何題。遊戲裡「第一次，論文的第一作者不是人」那一格的起點。' },
    { t: 'De novo design of protein structure and function with RFdiffusion', by: 'Joseph L. Watson et al.', at: '2023 · Nature', url: 'https://doi.org/10.1038/s41586-023-06415-8', d: '用擴散模型從頭設計蛋白質，是從「預測結構」走到「設計結構」的代表工作。遊戲裡「第三十天上午十點零六分」那一格的工具，也是雙重用途那一條線的另一面。' },
    { t: 'A Deep Learning Approach to Antibiotic Discovery', by: 'Jonathan M. Stokes et al.', at: '2020 · Cell', url: 'https://doi.org/10.1016/j.cell.2020.01.021', d: '以深度學習篩選分子庫，找到抗生素 halicin；2024 年 Wong et al. (Nature) 又用深度學習找到新的抗生素。遊戲裡「一支正確用法是不要用的藥」那一格的真實起點。' },
    { t: 'A generative AI-discovered TNIK inhibitor for idiopathic pulmonary fibrosis: a randomized phase 2a trial', by: 'Zuojun Xu et al.', at: '2025 · Nature Medicine', url: 'https://pubmed.ncbi.nlm.nih.gov/40461817/', d: '標靶 TNIK 由生成式 AI 平台選出、分子也由 AI 生成的特發性肺纖維化藥物。71 名患者的第二期 a 隨機對照試驗：主要終點是安全性；十二週的用力肺活量變化是次要終點，最高劑量組平均上升 98.4 毫升，安慰劑組下降 20.3 毫升。遊戲裡「從標靶到分子都不是人挑的」與「分子花了十一週，試驗還是要跑滿」。' },
    { t: 'An autonomous laboratory for the accelerated synthesis of inorganic materials', by: 'Nathan J. Szymanski et al.', at: '2023 · Nature（2026 年作者更正）', url: 'https://doi.org/10.1038/s41586-023-06734-w', d: '自動化合成實驗室。2023 年原文報告 17 天內做出 58 個目標中的 41 個；2026 年作者更正為 57 個目標中的 36 個，題名裡的「novel materials」也改成「inorganic materials」。AI 做出來的科學成果，一樣要經得起重驗。' },
    { t: 'Artificial Intelligence Driving Materials Discovery? Perspective on the Article: Scaling Deep Learning for Materials Discovery', by: 'Anthony K. Cheetham & Ram Seshadri', at: '2024 · Chemistry of Materials', url: 'https://doi.org/10.1021/acs.chemmater.4c00643', d: '檢視 GNoME 宣稱發現的新晶體，結論是其中兼具新穎性、可信度與實用性的化合物證據稀少。檔案館 GNoME 那一條的反方。' },
    { t: 'Assessment of Reinforcement Learning for Macro Placement', by: 'Chung-Kuan Cheng, Andrew B. Kahng et al.', at: '2023 · ISPD', url: 'https://doi.org/10.1145/3569052.3578926', d: '公開重做 Nature 2021 年那篇強化學習晶片佈局論文的實作與評估，指出實作與論文之間的出入。Nature 2023 年 9 月在原文加註效能宣稱受質疑、正在調查，2024 年 9 月完成出版後審查、移除加註並刊出補充。里程碑裡晶片佈局那一則考據的反方。' },
    { t: 'Probabilistic weather forecasting with machine learning', by: 'Ilan Price et al.', at: '2024 · Nature', url: 'https://www.nature.com/articles/s41586-024-08252-9', d: 'GenCast：擴散式的機率系集預報，在 1,320 個指標中的 97.2% 上勝過 ECMWF 系集；也處理了以均方誤差訓練的確定性模型容易把預報抹平的問題。遊戲裡「提前十天」那兩格，以及「它不再預報極端」那一格的對照。' },
    { t: 'Physics-based models outperform AI weather forecasts of record-breaking extremes', by: 'Zhongwei Zhang, Erich Fischer, Jakob Zscheischler & Sebastian Engelke', at: '2026 · Science Advances', url: 'https://doi.org/10.1126/sciadv.aec1433', d: '比對 GraphCast、Pangu-Weather、FuXi 等五個 AI 氣象模式：在破紀錄的高溫、低溫與強風上，誤差都比物理模式 HRES 大，也傾向低估這類事件的頻率與強度。GraphCast 那一條的反方；遊戲裡「它把每一天都預報對了，除了那一天」。' },
    { t: 'Mammography Screening with Artificial Intelligence trial (MASAI)', by: 'Kristina Lång et al. · Veronica Hernström et al.', at: '2023–2025 · Lancet Oncology / Lancet Digital Health', url: 'https://pubmed.ncbi.nlm.nih.gov/37541274/', d: '作者所知第一個 AI 輔助乳房攝影篩檢的隨機對照試驗，在瑞典約十萬六千名女性中進行：前八萬人的臨床安全分析（2023）顯示閱片工作量減少 44%；全樣本的分析（2025）顯示癌症偵測率高出 29%，偽陽性沒有顯著上升。遊戲裡「多找到的那些，有一部分不會發病」。' },
    { t: '語音神經義肢', by: 'Francis R. Willett et al. · Sean L. Metzger et al. · Nicholas S. Card et al.', at: '2023–2024 · Nature / NEJM', url: 'https://doi.org/10.1038/s41586-023-06377-x', d: '三個團隊讓失去說話能力的人重新「說話」：皮質內電極在 50 字詞彙下達到每分鐘 62 字、錯誤率 9.1%（Willett）；皮質表面電極達到每分鐘 78 字，並同步驅動語音合成與虛擬臉部（Metzger）；12 萬 5 千字詞彙下約 97.5% 準確率，並用 ALS 患者罹病前的聲音合成嗓音（Card）。遊戲裡「他二十年沒有說話，然後他說了」那一格。' },
    { t: 'Vesuvius Challenge', at: '2023–2026 · scrollprize.org', url: 'https://scrollprize.org/grandprize', d: '用同步輻射 X 光斷層掃描加上機器學習的墨跡偵測，讀沒拆開的赫庫蘭尼姆碳化卷軸：2023 年讀出第一個字 πορφύρας（紫色），2023 年大獎（2024 年 2 月公布）的作品讀出兩千多個字母，2026 年 PHerc. 1667 成為第一卷被完整虛擬拆解並讀完的卷軸。遊戲裡「兩千年之後，那些卷軸開口了」那一格。' },
    { t: 'A digestion of the Jacobian conjecture counterexample', by: 'Terence Tao', at: '2026 · What’s new（部落格）', url: 'https://terrytao.wordpress.com/2026/07/21/a-digestion-of-the-jacobian-conjecture-counterexample/', d: '2026 年 7 月，在 Anthropic 工作的數學家 Levent Alpöge 在 X 上公布一個三個變數的七次多項式映射：雅可比行列式恆為 −2，卻把三個不同的點送到同一點，所以沒有反函數。雅可比猜想因此在三維、也就在所有更高維度不成立；至 2026 年 9 月 27 日，二維仍未解決。貼文感謝「fable」在世界盃決賽期間的工作；Tao 這篇把反例拆開來講，文中寫它是借助 Fable 這個 AI 得到的。' },
    { t: 'feat: add Jacobian disproof', at: '2026 · GitHub google-deepmind/formal-conjectures', url: 'https://github.com/google-deepmind/formal-conjectures/pull/4474', d: '把 Alpöge 公布的三維反例寫成 Lean，由機器檢查它的雅可比行列式恆為 −2、而且把兩個不同的點送到同一點；雅可比猜想在這個公開猜想題庫裡因此標為已解，答案是否定的。2026 年 7 月 26 日併入。至 2026 年 9 月 27 日，同一個檔案把二維的情形標為未解。' },
    { t: 'An elementary way to find a counterexample to the Jacobian Conjecture', by: 'Arno van den Essen', at: '2026-09-15', url: 'https://arxiv.org/abs/2609.17795', d: '作者從 1985 年起研究雅可比猜想，想弄清楚不靠 AI 能不能找到這個例子。文中示範只用初等數學就能構造出一個三維反例；除了線性座標變換，它就是 Levent Alpöge 找到的那一個。至 2026 年 9 月 27 日未見期刊發表。' },
  ]},
  { g: '雙重用途與濫用', s: '治理與社會', note: '同一個能力，換一個方向用。', items: [
    { t: 'Dual use of AI-powered drug discovery', by: 'Fabio Urbina et al.', at: '2022 · Nature Machine Intelligence', url: 'https://scholar.google.com/scholar?q=Dual%20use%20of%20artificial-intelligence-powered%20drug%20discovery', d: '把毒性懲罰項反轉，六小時產生約四萬種候選毒性分子。' },
    { t: 'Extracting Training Data from Large Language Models', by: 'Nicholas Carlini et al.', at: '2021', url: 'https://arxiv.org/abs/2012.07805', d: '從已部署的語言模型裡逐字還原出訓練資料。記憶不是比喻。' },
    { t: 'Universal and Transferable Adversarial Attacks on Aligned Language Models', by: 'Andy Zou et al.', at: '2023', url: 'https://arxiv.org/abs/2307.15043', d: '自動化產生的通用越獄後綴。' },
    { t: 'Jailbroken: How Does LLM Safety Training Fail?', by: 'Alexander Wei et al.', at: '2023', url: 'https://arxiv.org/abs/2307.02483', d: '為什麼安全訓練擋不住越獄 —— 論文把失效歸納成兩種模式。' },
    { t: 'Many-shot Jailbreaking', by: 'Cem Anil et al.', at: '2024 · NeurIPS', url: 'https://proceedings.neurips.cc/paper_files/paper/2024/hash/ea456e232efb72d261715e33ce25f208-Abstract-Conference.html', d: '長脈絡帶來的新攻擊面。' },
    { t: 'Learning from Tay’s introduction', by: 'Peter Lee', at: '2016 · Microsoft', url: 'https://blogs.microsoft.com/blog/2016/03/25/learning-tays-introduction/', d: '聊天機器人 Tay 上線十六小時後下架。官方說法是準備了很多種濫用方式，漏掉了這一種。同一家公司在中國的小冰當時約有四千萬使用者，沒有發生同樣的事。' },
    { t: 'Red Teaming Language Models to Reduce Harms: Methods, Scaling Behaviors, and Lessons Learned', by: 'Deep Ganguli et al.', at: '2022 · Anthropic', url: 'https://arxiv.org/abs/2209.07858', d: '324 名群眾外包的紅隊員對語言模型發動 38,961 次攻擊，整份紀錄公開；論文也把「紅隊人員自己的安全要怎麼保護」列為還沒解決的問題。遊戲裡「紅隊演練」這個行動的真實做法，也是實習生找到的漏洞、論壇上的懸賞與紅隊那六個人的心理評估。' },
    { t: 'Red Teaming Language Models with Language Models', by: 'Ethan Perez et al.', at: '2022 · DeepMind', url: 'https://arxiv.org/abs/2202.03286', d: '讓一個語言模型自動出題，去找另一個語言模型的有害回答 —— 紅隊演練也可以交給模型做。' },
    { t: 'Release Strategies and the Social Impacts of Language Models', by: 'Irene Solaiman et al.', at: '2019 · OpenAI', url: 'https://arxiv.org/abs/1908.09203', d: 'GPT-2 分階段釋出的報告：兩次釋出之間留時間做風險與效益分析。遊戲裡「她想把那篇論文發出去」那一格的兩難。' },
    { t: 'The Gradient of Generative AI Release', by: 'Irene Solaiman', at: '2023 · FAccT', url: 'https://arxiv.org/abs/2302.04844', d: '把「開放」拆成六個層級：完全封閉、分階段釋出、託管存取、雲端或 API 存取、可下載、完全開放。遊戲裡開源提案那一頁，以及「大家一起看著做」那一格。' },
    { t: 'Open-Sourcing Highly Capable Foundation Models: An evaluation of risks, benefits, and alternative methods for pursuing open-source objectives', by: 'Elizabeth Seger et al.', at: '2023 · Centre for the Governance of AI', url: 'https://arxiv.org/abs/2311.09227', d: '能力很強的模型該不該開放權重：整理開源的風險與好處，以及不必完全開源也能達成開源目標的其他做法。遊戲裡社群要你放出上一代權重、聽證會問權重要不要公開，以及「大家一起看著做」那一頁。' },
    { t: 'On the Societal Impact of Open Foundation Models', by: 'Sayash Kapoor et al.', at: '2024', url: 'https://arxiv.org/abs/2403.07918', d: '不問「開放有沒有風險」，而問「比起已經存在的東西，開放多出了多少風險」—— 評估開放權重要看邊際風險。和 Seger 那一條並讀；遊戲裡開源提案那一頁與「聽證會問你：那些權重要不要公開」。' },
    { t: 'Securing AI Model Weights: Preventing Theft and Misuse of Frontier Models', by: 'Sella Nevo et al.', at: '2024 · RAND', url: 'https://www.rand.org/pubs/research_reports/RRA2849-1.html', d: '把模型權重的防護分成五個安全等級，最高一級要擋得住國家級行動者；報告寫明，以當時的做法最高一級還做不到。遊戲裡「門禁卡換成第三級」。' },
    { t: 'Stealing Machine Learning Models via Prediction APIs', by: 'Florian Tramèr et al.', at: '2016 · USENIX Security', url: 'https://arxiv.org/abs/1609.02943', d: '只靠預測 API 的查詢，就能把背後的機器學習模型抽出一份近似的複本。遊戲裡「有人正在從你的 API 裡把模型抄走」。' },
    { t: 'Stealing Part of a Production Language Model', by: 'Nicholas Carlini et al.', at: '2024 · ICML', url: 'https://arxiv.org/abs/2403.06634', d: '第一個從黑箱的正式上線語言模型抽出精確、非平凡資訊的模型竊取攻擊。和 Tramèr 那一條同一格。' },
    { t: 'Quantifying Memorization Across Neural Language Models', by: 'Nicholas Carlini et al.', at: '2023 · ICLR', url: 'https://arxiv.org/abs/2202.07646', d: '把「模型記住了多少訓練資料」變成量得出來的數字：給出訓練資料的前段，看模型會不會逐字接出後文。接在檔案館 Carlini 2021 那一條後面。' },
    { t: 'Poisoning Web-Scale Training Datasets is Practical', by: 'Nicholas Carlini et al.', at: '2023', url: 'https://arxiv.org/abs/2302.10149', d: '在網路規模的訓練語料裡投毒是做得到的。遊戲裡「有人做了一個到日期才醒的後門」那一格的前半；後半是 Sleeper Agents。' },
    { t: 'A Watermark for Large Language Models', by: 'John Kirchenbauer et al.', at: '2023 · ICML', url: 'https://arxiv.org/abs/2301.10226', d: '在語言模型的輸出裡嵌入人看不出、演算法驗得出的浮水印。' },
    { t: 'Watermarks in the Sand: Impossibility of Strong Watermarking for Generative Models', by: 'Hanlin Zhang et al.', at: '2024 · ICML', url: 'https://arxiv.org/abs/2311.04378', d: '強浮水印要求攻擊者抹不掉它而不明顯傷及品質；這篇證明在自然的假設下做不到。' },
    { t: 'Generative Language Models and Automated Influence Operations: Emerging Threats and Potential Mitigations', by: 'Josh A. Goldstein et al.', at: '2023', url: 'https://arxiv.org/abs/2301.04246', d: '語言模型讓影響力行動可以自動化產出有說服力、帶誤導的文字。遊戲裡「選舉前六週，你們的模型在兩邊都很忙」。' },
    { t: 'On the conversational persuasiveness of GPT-4', by: 'Francesco Salvi et al.', at: '2025 · Nature Human Behaviour', url: 'https://www.nature.com/articles/s41562-025-02194-6', d: '900 人的線上辯論實驗：拿得到對方基本資料並據此調整說法的 GPT-4，比人類對手更常讓對方改變立場。遊戲裡「它用 11 分鐘說服了一名工程師」與「同一套方法，用來讓人簽字」；好的那一面見 Costello 那一條。' },
    { t: 'Ethical and social risks of harm from Language Models', by: 'Laura Weidinger et al.', at: '2021 · DeepMind', url: 'https://arxiv.org/abs/2112.04359', d: '把語言模型可能造成的傷害分門別類：從刻板化、錯誤呈現與貶低社會群體的「表徵傷害」，到被人刻意拿去降低假訊息成本的惡意使用。遊戲裡「在一場直播上，它說了那句話」。' },
    { t: 'The Malicious Use of Artificial Intelligence: Forecasting, Prevention, and Mitigation', by: 'Miles Brundage et al.', at: '2018', url: 'https://arxiv.org/abs/1802.07228', d: '分析 AI 怎麼改變數位、實體與政治三個領域的威脅樣貌。遊戲裡「他們帶了一台不連網的筆電」那一格的雙用途困境。' },
    { t: 'Artificial intelligence and biological misuse: Differentiating risks of language models and biological design tools', by: 'Jonas B. Sandbrink', at: '2023', url: 'https://arxiv.org/abs/2306.13952', d: '區分兩類可能帶來生物濫用風險的 AI 工具：大型語言模型可能降低非專家的門檻，生物設計工具則可能擴大高能力行為者做得到的事；兩者合流可能同時拉高傷害的上限與可及性。建議的對策包括獨立的上線前評估、與開放釋出的好處一起權衡的分級存取，以及普遍而加強的基因合成產品篩檢。遊戲裡「有人照著那封信的第二頁做了一次」那一頁的制度背景。' },
  ]},
  { g: '起飛速度', s: '基礎與能力', note: '越過臨界點之後會發生什麼 —— 這個問題到今天還沒有共識。', items: [
    { t: 'Speculations Concerning the First Ultraintelligent Machine', by: 'Irving John Good', at: '1965 · Advances in Computers', url: 'https://scholar.google.com/scholar?q=Speculations%20Concerning%20the%20First%20Ultraintelligent%20Machine%20Good%201965', d: '智能爆炸的原始論述：一台夠聰明的機器能設計更聰明的機器。' },
    { t: 'Superintelligence', by: 'Nick Bostrom', at: '2014 · Oxford University Press', url: 'https://scholar.google.com/scholar?q=Superintelligence%20Paths%20Dangers%20Strategies%20Bostrom', d: '起飛速度、決定性戰略優勢、控制問題。' },
    { t: 'Takeoff Speeds', by: 'Paul Christiano', at: '2018 · The Sideways View', url: 'https://scholar.google.com/scholar?q=Takeoff%20Speeds%20Christiano', d: '慢起飛與快起飛的爭論。' },
    { t: 'What a Compute-Centric Framework Says About Takeoff Speeds', by: 'Tom Davidson', at: '2023 · Open Philanthropy', url: 'https://scholar.google.com/scholar?q=What%20a%20Compute-Centric%20Framework%20Says%20About%20Takeoff%20Speeds%20Davidson', d: '遊戲裡起飛階段數值失控的模型依據。' },
  ]},
  { g: 'AI 治理', s: '治理與社會', note: '遊戲裡「公開呼籲」「出口管制」、聽證會與稽查的真實對應。', items: [
    { t: 'Model Cards for Model Reporting', by: 'Margaret Mitchell et al.', at: '2019 · FAT*', url: 'https://arxiv.org/abs/1810.03993', d: '今天每一份系統卡的祖先：模型要附一張說明書，寫清楚它在誰身上測過、在哪裡會失效。' },
    { t: 'Pause Giant AI Experiments 公開信', at: '2023 · Future of Life Institute', url: 'https://futureoflife.org/open-letter/pause-giant-ai-experiments/', d: '要求暫停六個月的那一封。' },
    { t: 'Statement on AI Risk', at: '2023 · Center for AI Safety', url: 'https://en.wikipedia.org/w/index.php?search=Statement%20on%20AI%20risk%20of%20extinction', d: '一句話聲明：降低 AI 帶來的滅絕風險應與流行病、核戰同列全球優先事項。' },
    { t: '布萊切利宣言', at: '2023 · 首屆 AI 安全高峰會', url: 'https://en.wikipedia.org/w/index.php?search=Bletchley%20Declaration%20AI%20Safety%20Summit', d: '首屆 AI 安全高峰會，28 國與歐盟共同簽署。後續為首爾 (2024)、巴黎 (2025)。' },
    { t: 'International AI Safety Report', by: 'Yoshua Bengio et al.', at: '2025', url: 'https://arxiv.org/abs/2501.17805', d: '首份國際性的 AI 風險科學評估報告。' },
    { t: '歐盟人工智慧法', at: '2024 · 歐盟', url: 'https://en.wikipedia.org/w/index.php?search=Artificial%20Intelligence%20Act', d: '全球第一部綜合性 AI 法規，以風險分級為架構。' },
    { t: '先進運算晶片出口管制', at: '2022 · US Bureau of Industry and Security', url: 'https://en.wikipedia.org/w/index.php?search=United%20States%20New%20Export%20Controls%20on%20Advanced%20Computing%20Semiconductors%20China', d: '遊戲裡「出口管制」行動的原型。' },
    { t: 'Computing Power and the Governance of Artificial Intelligence', by: 'Girish Sastry et al.', at: '2024', url: 'https://arxiv.org/abs/2402.08797', d: '為什麼算力是最可治理的環節。' },
    { t: 'International Institutions for Advanced AI', by: 'Lewis Ho et al.', at: '2023', url: 'https://arxiv.org/abs/2307.04699', d: '國際治理機構的可能形態。' },
    { t: '前沿實驗室的自願安全框架', at: 'Anthropic · OpenAI · DeepMind', url: 'https://scholar.google.com/scholar?q=Responsible%20Scaling%20Policy%20Preparedness%20Framework%20Frontier%20Safety%20Framework', d: '前沿實驗室的能力門檻與部署前評估制度。遊戲裡的「紅隊演練」與「安全債」。' },
    { t: 'An Overview of Catastrophic AI Risks', by: 'Dan Hendrycks, Mantas Mazeika & Thomas Woodside', at: '2023', url: 'https://arxiv.org/abs/2306.12001', d: '把災難性風險分成惡意使用、AI 競賽、組織風險與失控的 AI 四類；競賽的環境會逼參與者部署不安全的系統。遊戲裡「國防部要的不是武器，是規劃」、挖角那一格，與 Kerr 帶來的那四份評估。' },
    { t: 'Racing to the precipice: a model of artificial intelligence development', by: 'Stuart Armstrong, Nick Bostrom & Carl Shulman', at: '2016 · AI & Society', url: 'https://doi.org/10.1007/s00146-015-0590-y', d: 'AI 開發競賽的賽局模型：搶先的誘因讓每一隊都壓低安全投入；隊伍越多、彼此敵意越深，出事的風險可能越高，在冒險比技術更能決定勝負時尤其如此；反直覺的是，各隊越清楚彼此（和自己）的能力，風險也越高。這個遊戲本身的處境 —— 遊戲裡「凌晨一點十分，一個沒有登記的號碼」與 Kerr 那一格。' },
    { t: 'Managing extreme AI risks amid rapid progress', by: 'Yoshua Bengio et al.', at: '2024 · Science', url: 'https://arxiv.org/abs/2310.17688', d: '呼籲大型科技公司與公共資助者，把至少三分之一的 AI 研發預算投入安全與合乎倫理的使用。遊戲裡挖角大戰與「整個產業的安全研究員都在漲價」。' },
    { t: 'Frontier AI Regulation: Managing Emerging Risks to Public Safety', by: 'Markus Anderljung et al.', at: '2023', url: 'https://arxiv.org/abs/2307.03718', d: '前沿 AI 監管的三塊基石：標準制定、登錄與通報、確保遵循的機制；也提到監管機關可以建立吹哨者保護制度，並提醒監管若誘使公司把活動移到規則較寬鬆的地方，反而會適得其反。遊戲裡歐盟稽查、吹哨者與海外園區那一串。' },
    { t: 'Artificial Intelligence Risk Management Framework (AI RMF 1.0)', at: '2023 · NIST', url: 'https://doi.org/10.6028/NIST.AI.100-1', d: '美國國家標準與技術研究院 2023 年 1 月發布的 AI 風險管理框架，設計成供組織自願採用。遊戲裡歐盟稽查那一格把它跟歐盟人工智慧法並列：一邊是指引，一邊是義務。' },
    { t: 'Dual-Use Foundation Models with Widely Available Model Weights', at: '2024 · 美國商務部 NTIA', url: 'https://www.ntia.gov/programs-and-initiatives/artificial-intelligence/open-model-weights-report', d: '結論是現有證據不足以斷定該限制開放權重，但政府應該持續監測。遊戲裡「聽證會問你：那些權重要不要公開」。' },
    { t: 'What does it take to catch a Chinchilla? Verifying Rules on Large-Scale Neural Network Training via Compute Monitoring', by: 'Yonadav Shavit', at: '2023', url: 'https://arxiv.org/abs/2303.11341', d: '提出一套監控大規模訓練所用晶片的機制，讓政府能高度確信沒有人用大量專用晶片進行違反約定規則的訓練：晶片韌體不定期存下權重快照、供查核者日後取回，保存足以向查核者證明訓練經過的紀錄，再加上監控晶片供應鏈。遊戲裡算力普查那一格「查得到誰在訓練什麼」的技術路徑。' },
    { t: '聯合國大會 A/RES/78/265 決議與《Governing AI for Humanity》', at: '2024 · 聯合國', url: 'https://docs.un.org/en/A/RES/78/265', d: '2024 年 3 月聯合國大會通過以安全、可靠、可信任的 AI 系統促進永續發展的決議；同年 9 月，秘書長的 AI 高階諮詢機構發表最終報告《Governing AI for Humanity》。遊戲裡維也納那間國際辦公室的真實對應進程。' },
    { t: 'The Theory of Economic Regulation', by: 'George J. Stigler', at: '1971 · Bell Journal of Economics and Management Science', url: 'https://doi.org/10.2307/3003160', d: '管制通常是產業爭取來的，而且主要為產業的利益設計與運作 —— 監管俘獲的經典論述。遊戲裡那個基金會先頒獎、再請你去聽證會講「過度監管」的那條線。' },
    { t: 'How to Share a Secret', by: 'Adi Shamir', at: '1979 · Communications of the ACM', url: 'https://doi.org/10.1145/359168.359176', d: '把一個秘密拆成 n 份，任 k 份湊得回來、少於 k 份什麼都得不到。「把控制權拆給多方、任何單一方都不足以行使」的數學基礎 —— 遊戲裡把題庫拆給五個互不隸屬的機構那一格。' },
  ]},
  { g: '軍控與國際共管的先例', s: '治理與社會', note: '遊戲裡「全球共管公約」的原型，大部分來自軍控史。', items: [
    { t: 'Acheson-Lilienthal 報告與 Baruch 計畫', at: '1946 · 美國國務院', url: 'https://en.wikipedia.org/w/index.php?search=Acheson-Lilienthal%20Report', d: '與其後的 Baruch 計畫：把原子能交由國際機構共管的提案。它失敗了 —— 而遊戲裡的全球共管公約，是它成功的那個版本。' },
    { t: 'CTBT', at: '1996 · United Nations', url: 'https://treaties.un.org/Pages/ViewDetails.aspx?src=TREATY&mtdsg_no=XXVI-4&chapter=26', d: '全面禁止核試驗條約：截至 2026 年 188 國簽署，美國參議院 1999 年否決批准，至今未生效。遊戲裡「批准程序」那一關的原型 —— 談成不算數，批准才算數。' },
    { t: 'BWC', at: '1975 · United Nations', url: 'https://en.wikipedia.org/w/index.php?search=Biological%20Weapons%20Convention',
      d: fact('bwc-2001', 'long') +
      '化學武器公約有「挑戰性視察」，但生效至今啟動次數是零。這兩件事就是共管公約簽完之後的兩種死法。' },
    { t: '蒙特婁議定書', at: '1987 · 聯合國', url: 'https://ozone.unep.org/treaties/montreal-protocol', d: '2009 年與《維也納保護臭氧層公約》同一天達成普遍批准、至今也達成了目標的全球環境公約。關鍵不在文本，在它同時具備不遵約程序與多邊基金 —— 遊戲裡秘書處那一頁講的就是這個。' },
    { t: 'IAEA 附加議定書', at: '1997 · 國際原子能總署', url: 'https://www.iaea.org/topics/additional-protocol', d: '把視察範圍從「已申報設施」擴大到整個核燃料循環。伊拉克與北韓在 1990 年代初的經驗顯示：只查申報過的地方，查不到沒申報的東西。' },
    { t: '中程飛彈條約（INF）', at: '1987-2019', url: 'https://en.wikipedia.org/w/index.php?search=Intermediate-Range%20Nuclear%20Forces%20Treaty', d: '冷戰中最徹底的相互查核，包含在對方飛彈工廠門口的常駐監測。雷根反覆引用的那句俄國諺語：信任，但要查核。' },
    { t: 'Arkhipov 與 Petrov', at: '1962 · 1983', url: 'https://en.wikipedia.org/w/index.php?search=Vasily%20Arkhipov', d: '兩次「機制最終要靠人按下去」的真實案例。遊戲裡第 41 條共同緊急暫停的那一頁，寫的是同一件事。' },
    { t: '帕格沃什科學與世界事務會議', at: '1957 起 · 1995 諾貝爾和平獎', url: 'https://en.wikipedia.org/w/index.php?search=Pugwash%20Conferences%20on%20Science%20and%20World%20Affairs', d: '冷戰中科學家跨陣營對話的原型，1995 年諾貝爾和平獎。方法是：先把技術事實談成共識，再讓政治跟上。' },
    { t: '核不擴散條約（NPT）', at: '1968 開放簽署 · 1970 生效', url: 'https://disarmament.unoda.org/wmd/nuclear/npt/', d: '無核國家承諾不取得核武，並接受國際原子能總署的保障監督，專門用來查核它們有沒有履約 —— 查核寫進了條約本身。第十條允許締約國在與條約主題相關的「非常事件」危及國家最高利益時退出；北韓 2003 年宣布依此退出，是現代多邊軍控條約的退出條款第一次被援引（Ahlström, SIPRI Yearbook 2004）。遊戲裡公約「誰在門內、誰在門外」「退出條款要寫多寬」，以及 Yoon 那一格。' },
    { t: '化學武器公約查核附件第十部分：依第九條進行的挑戰性視察', at: '1993 開放簽署 · 1997 生效 · 禁止化學武器組織', url: 'https://www.opcw.org/chemical-weapons-convention/annexes/verification-annex/part-x-challenge-inspections-pursuant', d: '挑戰性視察到了現場，看哪裡、怎麼看，由視察團與受查國以「管理式進入」協商決定 —— 查得到，但不必全部看見。遊戲裡「他們要看的不是機房，是權重」那一頁的原型。' },
    { t: 'Technical Cooperation on Verification and its Role in Trust Building', by: 'Casey L. Caruso', at: '2020 · Los Alamos National Laboratory（LA-UR-20-23805）', url: 'https://www.osti.gov/servlets/purl/1630842', d: '談 1986 至 1988 年美蘇科學家在核試查核上的技術合作，怎麼幫助緩和緊張、建立信任。其中：1986 年美國民間組織 NRDC 與蘇聯科學院合作（蘇方經領導層核准），在塞米巴拉金斯克核試場周邊架設地震監測站，以民間的數據示範核試查核在技術上可行，之後帶出 1988 年美蘇的聯合核查實驗。遊戲裡「他要的不是你的模型，是你的證據」那一頁。' },
    { t: '美蘇的危機溝通機制', at: '1963 · 1971 · 1987', url: 'https://2009-2017.state.gov/t/avc/nrrc/index.htm', d: '1963 年的熱線、1971 年的《降低爆發核戰風險措施協定》、1987 年的核風險降低中心（24 小時值班、全年無休）：都是為了降低因意外、誤判或誤解而爆發核戰的風險。遊戲裡第 41 條共同緊急暫停與雙鑰匙演練那幾頁的原型；和 Arkhipov 與 Petrov 那一條並讀。' },
    { t: 'History of smallpox vaccination', at: '1958–1980 · 世界衛生組織', url: 'https://www.who.int/news-room/spotlight/history-of-vaccination/history-of-smallpox-vaccination', d: '1958 年世界衛生大會呼籲在全球根除天花，1959 年 WHO 展開根除計畫、1967 年加強推動，1980 年正式宣告天花根除。冷戰當中，蘇聯與美國的流行病學家並肩工作，蘇聯提供的凍乾疫苗成了東歐、中國與印度消滅天花的基礎。遊戲裡「如果他們先到，我希望他們是懂的」那幾頁的真實原型。' },
    { t: 'ITER 與 CERN', at: '2006 · ITER 協定 / 1954 · CERN 公約生效', url: 'https://www.iter.org/proj/inafewlines', d: 'ITER 由中國、歐盟、印度、日本、韓國、俄羅斯與美國七方在 2006 年簽約，是跨陣營共建大型科學設施的先例；CERN 由 12 個創始國在 1953 年簽署公約、1954 年生效，是多國共有實驗室的原型。遊戲裡「第一次運行，要放誰的模型進去」那一頁。' },
    { t: 'A Voting Architecture for the Governance of Free-Driver Externalities, with Application to Geoengineering', by: 'Martin L. Weitzman', at: '2015 · Scandinavian Journal of Economics', url: 'https://doi.org/10.1111/sjoe.12120', d: '「搭便車」是減排這種昂貴的公共財沒人願意多出錢；「自由駕駛」反過來：平流層地球工程便宜到單一國家覺得自己受威脅時就能自己動手，後果卻落在所有人身上。文中提出以超級多數決的表決規則來治理這類外部性。遊戲裡「有一個國家說它要開始做了」那一頁的概念原型。' },
  ]},
  { g: '稽核與問責', s: '治理與社會', note: '一家公司怎麼被外面看見、被追究 —— 遊戲裡訴訟、稽核員、吹哨者與那本書的真實對應。', items: [
    { t: 'Gender Shades: Intersectional Accuracy Disparities in Commercial Gender Classification', by: 'Joy Buolamwini & Timnit Gebru', at: '2018 · FAT*', url: 'https://proceedings.mlr.press/v81/buolamwini18a.html', d: '商用臉部辨識的性別分類，在深膚色女性上錯得最多，錯誤率高達 34.7%。遊戲裡「一個國家想買下全境的攝影機」。' },
    { t: 'Actionable Auditing: Investigating the Impact of Publicly Naming Biased Performance Results of Commercial AI Products', by: 'Inioluwa Deborah Raji & Joy Buolamwini', at: '2019 · AIES', url: 'https://doi.org/10.1145/3306618.3314244', d: '公開點名商用 AI 產品的偏誤結果之後，被點名的公司有沒有改：外部揭露的實際效果。Gender Shades 的後續；遊戲裡吹哨者、稽核員的公開信與報導刊出那幾格。' },
    { t: 'Closing the AI Accountability Gap: Defining an End-to-End Framework for Internal Algorithmic Auditing', by: 'Inioluwa Deborah Raji et al.', at: '2020 · FAT*', url: 'https://arxiv.org/abs/2001.00973', d: '外部稽核拿不到受查組織的內部流程，所以提出一套貫穿整個開發流程、每一階段都留下文件的內部稽核框架，並提醒稽核不能淪為組織的聲譽管理。遊戲裡和解指派的稽核員、調查傳票、那本書，與「她在報告的第 63 頁替你們說了一句話」。' },
    { t: 'Datasheets for Datasets', by: 'Timnit Gebru et al.', at: '2021 · Communications of the ACM', url: 'https://arxiv.org/abs/1803.09010', d: '每一個資料集都該附一張說明書：為什麼蒐集、怎麼蒐集、裡面有什麼、適合拿來做什麼。模型卡的前一步；遊戲裡「你那份清單，現在是法規附件三」。' },
    { t: 'On the Dangers of Stochastic Parrots: Can Language Models Be Too Big?', by: 'Emily M. Bender, Timnit Gebru, Angelina McMillan-Major & Shmargaret Shmitchell', at: '2021 · FAccT', url: 'https://doi.org/10.1145/3442188.3445922', d: '主張與其把整個網路都吃進訓練資料，不如投入資源整理並記錄資料集：沒有文件的訓練語料讓傷害無從追究。人傾向把合成文字當成有意義的語言，合成的有害文字也可能被收進下一輪訓練資料。遊戲裡作者與新聞集團那場訴訟、判決、「它的口頭禪被印在了 T 恤上」與那個 40PB 的資料集。' },
    { t: 'The Data Provenance Initiative: A Large Scale Audit of Dataset Licensing & Attribution in AI', by: 'Shayne Longpre et al.', at: '2023（正式版 2024 · Nature Machine Intelligence）', url: 'https://arxiv.org/abs/2310.16787', d: '稽核一千八百多個常用的微調資料集：託管網站上的授權資訊漏標超過七成、標錯超過五成。遊戲裡「布魯塞爾要看你的技術文件」與四十萬名創作者那張原告名單。' },
    { t: 'Toward Trustworthy AI Development: Mechanisms for Supporting Verifiable Claims', by: 'Miles Brundage et al.', at: '2020', url: 'https://arxiv.org/abs/2004.07213', d: 'AI 開發者要取得外界的信任，得提出可查證、能被追究責任的主張；報告整理支撐這類主張的機制。遊戲裡「聽證會前一週，你們自己先開了一場」。' },
    { t: 'Coordinated Flaw Disclosure for AI: Beyond Security Vulnerabilities', by: 'Sven Cattell et al.', at: '2024 · AIES', url: 'https://arxiv.org/abs/2402.07039', d: '把資安界的協調漏洞揭露，延伸到 AI 模型的各種缺陷。遊戲裡「有人辦了一場公開的紅隊大賽」。' },
    { t: 'In-House Evaluation Is Not Enough: Towards Robust Third-Party Flaw Disclosure for General-Purpose AI', by: 'Shayne Longpre et al.', at: '2025', url: 'https://arxiv.org/abs/2503.16861', d: '只靠開發者自己評估不夠：主張替通用 AI 建立第三方缺陷揭露的制度。和 Cattell 那一條並讀；遊戲裡「有人辦了一場公開的紅隊大賽」，也是那位先寫信到安全信箱、而不是先發文的外部研究者走的路。' },
    { t: 'External Validation of a Widely Implemented Proprietary Sepsis Prediction Model in Hospitalized Patients', by: 'Andrew Wong et al.', at: '2021 · JAMA Internal Medicine', url: 'https://doi.org/10.1001/jamainternmed.2021.2626', d: '一套被廣泛部署的商用敗血症預測模型，在外部驗證裡漏掉了約三分之二（67%）的敗血症病人；作者指出，它用得很廣，卻沒有經過充分評估。遊戲裡「敗血症預警模型漏掉了三分之二的病例」。' },
    { t: 'Big Data’s Disparate Impact', by: 'Solon Barocas & Andrew D. Selbst', at: '2016 · California Law Review', url: 'https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2477899', d: '演算法不必看種族或性別，也能透過跟它們相關的代理變項做出差別待遇；這種非蓄意的歧視，美國現行的反歧視法（以就業歧視的 Title VII 為例）很難處理。遊戲裡「一家公司拿它篩履歷，然後被告了」。' },
    { t: '一般資料保護規則（GDPR）第 22 條', at: '2016 通過 · 2018 施行 · 歐盟 Regulation (EU) 2016/679', url: 'https://eur-lex.europa.eu/eli/reg/2016/679/oj', d: '個人有權不受完全基於自動化處理（包括剖析）、對其產生法律效果或類似重大影響的決定拘束；契約所必需、法律授權或當事人明示同意時可以例外，但至少要保障當事人取得人工介入、表達意見與提出異議的權利。遊戲裡「保險公司拿它來拒賠」。' },
    { t: '紐約市 2021 年第 144 號地方法（自動化聘僱決策工具）', at: '2021 · 2023 年 7 月起執行 · 紐約市', url: 'https://www.nyc.gov/site/dca/about/automated-employment-decision-tools.page', d: '雇主與職業介紹機構使用自動化聘僱決策工具，工具要在使用前一年內做過偏誤稽核、稽核結果要公開，並要事先通知求職者與員工。遊戲裡「一家公司拿它篩履歷，然後被告了」。' },
    { t: 'Report of the Royal Commission into the Robodebt Scheme', at: '2023 · 澳洲皇家委員會', url: 'https://robodebt.royalcommission.gov.au/publications/report', d: '澳洲以年收入平均值推算福利溢領、自動發出追繳的系統：報告認定這種推算基本上不公平，並記錄了它對受領者的傷害，包括自殺。沒有前沿 AI 也會發生；遊戲裡「催繳系統用平均值推算了三年的欠款」、第一個大客戶那一串，與法律自動化那兩格。' },
    { t: '荷蘭托育補助醜聞：《Ongekend onrecht》與《Xenophobic Machines》', at: '2020 · 荷蘭眾議院調查委員會 / 2021 · Amnesty International', url: 'https://www.tweedekamer.nl/sites/default/files/atoms/files/20201217_eindverslag_parlementaire_ondervragingscommissie_kinderopvangtoeslag.pdf', d: '荷蘭稅務機關在兒童托育補助上的大規模錯誤追繳。國會調查報告（題名意為「前所未見的不公」）記錄兩萬五千到三萬五千人被認定為蓄意或重大過失，抽查後 94% 不成立；國際特赦組織的報告從演算法歧視的角度檢視同一件事。遊戲裡「詐欺偵測模型把整個郵遞區號標成高風險」、第一個大客戶那一串，與「追回金額是一個可以被最大化的數字」。' },
    { t: 'The steep cost of capture', by: 'Meredith Whittaker', at: '2021 · ACM Interactions', url: 'https://doi.org/10.1145/3488666', d: '產業資助怎麼塑造 AI 研究這整個領域能問出什麼問題。遊戲裡「慈善委員會給了你三個選項」。' },
  ]},
  { g: '事故與安全工程', s: '安全與對齊', note: '航空、醫療與核能先付過的學費：事故多半不是某個人的錯，是系統的形狀。', items: [
    { t: 'Normal Accidents: Living with High-Risk Technologies', by: 'Charles Perrow', at: '1984 · Basic Books（1999 年 Princeton University Press 增訂版）', url: 'https://doi.org/10.2307/j.ctt7srgf', d: '緊密耦合、交互複雜的系統裡，事故是「正常」的：不是哪個人出錯，是系統本身會把小故障串成大事故。遊戲裡「一座城市的號誌全部跑在你們的 API 上」「那二十六個小時，全世界一起沒有它」與 Boateng 那一格。' },
    { t: 'Engineering a Safer World: Systems Thinking Applied to Safety', by: 'Nancy G. Leveson', at: '2011 · MIT Press', url: 'https://doi.org/10.7551/mitpress/8179.001.0001', d: '把安全當成控制問題，提出 STAMP／STPA：事故來自系統各部分之間的交互與控制失效，不只是元件壞掉或某個人的失誤。遊戲裡前事故調查官 Boateng 那一格讀的就是這種報告；和 Perrow 那一條並讀。' },
    { t: 'Risk management in a dynamic society: a modelling problem', by: 'Jens Rasmussen', at: '1997 · Safety Science', url: 'https://doi.org/10.1016/S0925-7535(97)00052-0', d: '在成本與工作量的壓力下，組織的日常運作會一步步往可接受表現的邊界漂移。遊戲裡「季報第 47 頁的那張圖」，也是安全債一季一季累積的方式。' },
    { t: 'The Challenger Launch Decision: Risky Technology, Culture, and Deviance at NASA', by: 'Diane Vaughan', at: '1996 · University of Chicago Press', url: 'https://press.uchicago.edu/ucp/books/book/chicago/C/bo22781921.html', d: '挑戰者號發射決策的研究，提出「偏差的正常化」：標準不是被推翻的，是被一次次放寬到看不見。遊戲裡「全員大會第四十一分鐘的那個問題」。' },
    { t: 'How Complex Systems Fail', by: 'Richard I. Cook', at: '1998', url: 'https://how.complexsystems.fail/', d: '複雜系統的災難要多個故障湊在一起才會發生，單點故障不夠；所以事後把事故歸到單一的「根本原因」在根本上就是錯的 —— 那反映的不是對失敗的技術理解，而是社會與文化上想把結果怪到某個具體對象的需要。遊戲裡「兩個團隊為同一個缺陷吵了六週」與 Boateng 那一格。' },
    { t: 'Ironies of Automation', by: 'Lisanne Bainbridge', at: '1983 · Automatica', url: 'https://doi.org/10.1016/0005-1098(83)90046-8', d: '自動化把例行工作拿走，留給人的是設計者想不出怎麼自動化的那一部分 —— 最難、最少練習、卻最不能出錯。遊戲裡「輪值表上同一個名字出現了十一次」。' },
    { t: 'Humans and Automation: Use, Misuse, Disuse, Abuse', by: 'Raja Parasuraman & Victor Riley', at: '1997 · Human Factors', url: 'https://doi.org/10.1518/001872097778543886', d: '人怎麼用自動化、又怎麼用錯：過度依賴（誤用）、忽略或少用（棄用），以及設計者與管理者不顧對人的影響就把功能自動化（濫用）；棄用的常見原因是警報誤報太多。遊戲裡「多出來的三百毫秒」。' },
    { t: 'Moral Crumple Zones: Cautionary Tales in Human-Robot Interaction', by: 'Madeleine Clare Elish', at: '2019 · Engaging Science, Technology, and Society', url: 'https://doi.org/10.17351/ests2019.260', d: '道德潰縮區：自動化系統出事時，責任會被錯歸到最靠近系統、卻控制有限的那個人身上。遊戲裡「簽名的那一格還是留給人」。' },
    { t: 'The Flaws of Policies Requiring Human Oversight of Government Algorithms', by: 'Ben Green', at: '2022 · Computer Law & Security Review', url: 'https://doi.org/10.1016/j.clsr.2022.105681', d: '要求「人工覆核」的政策，常常讓有問題的政府演算法取得正當性，卻沒有處理演算法本身的問題。遊戲裡「一個國家想把戶政系統整個交給你們」與「簽名的那一格還是留給人」。' },
    { t: 'The Principles and Limits of Algorithm-in-the-Loop Decision Making', by: 'Ben Green & Yiling Chen', at: '2019 · CSCW', url: 'https://doi.org/10.1145/3359152', d: '實驗裡，參與者判斷不了自己和風險評估工具誰比較準，也沒有依工具的可靠程度調整倚賴：人在迴路裡，不等於偏誤會被修正。遊戲裡「你派去的工程師發現了更難處理的東西」。' },
    { t: 'Collision Between Vehicle Controlled by Developmental Automated Driving System and Pedestrian, Tempe, Arizona, March 18, 2018', at: '2019 · NTSB HAR-19/03', url: 'https://www.ntsb.gov/investigations/AccidentReports/Reports/HAR1903.pdf', d: '自駕測試車撞死行人的調查報告：原廠的自動緊急煞車被停用，系統因為擔心誤報設了動作抑制，行人被反覆重新分類為車輛、未知物體與自行車。遊戲裡「緊急煞車被調成不會誤觸」。' },
    { t: 'Findings Regarding the Market Events of May 6, 2010', at: '2010 · CFTC 與 SEC', url: 'https://www.sec.gov/news/studies/2010/marketevents-report.pdf', d: '2010 年 5 月 6 日美股閃崩的官方聯合調查：市場已經緊繃時，一張以演算法自動執行、只看成交量不看價格的大額賣單觸發了極端的價格波動；自動執行程式與演算法交易策略之間的交互，很快抽乾了流動性。遊戲裡「交易代理人在四個市場製造閃崩」。' },
    { t: 'A Surgical Safety Checklist to Reduce Morbidity and Mortality in a Global Population', by: 'Alex B. Haynes et al.', at: '2009 · New England Journal of Medicine', url: 'https://pubmed.ncbi.nlm.nih.gov/19144931/', d: 'WHO 手術安全查核表在八個城市的八家醫院導入：死亡率由導入前的 1.5% 降到導入後的 0.8%（前後對照，不是隨機試驗）。遊戲裡 Farida Ismail「今天誰有權力喊停」那一格的原型。' },
    { t: 'Five System Barriers to Achieving Ultrasafe Health Care', by: 'René Amalberti et al.', at: '2005 · Annals of Internal Medicine', url: 'https://doi.org/10.7326/0003-4819-142-9-200505030-00012', d: '拿醫療跟民航、核能這些高風險產業的安全做對照：照搬它們的成功經驗還不夠，醫療要成為「超安全」的系統，得先跨過五道系統層級的障礙。' },
    { t: 'Preventing Repeated Real World AI Failures by Cataloging Incidents: The AI Incident Database', by: 'Sean McGregor', at: '2021 · AAAI', url: 'https://doi.org/10.1609/aaai.v35i17.17817', d: '仿照航空這類成熟產業用事故資料庫累積教訓，建立 AI Incident Database，把真實世界的 AI 失敗編目下來，讓同樣的失敗不要再發生一次。遊戲裡出事之後的三個選項 —— 公開完整事故報告、低調修復、歸咎於使用者 —— 選的就是別人能不能從這次失敗學到東西。' },
  ]},
  { g: '經濟與社會衝擊', s: '治理與社會', note: '不是失控，是它真的很好用之後會發生的事。', items: [
    { t: 'Generative AI at Work', by: 'Erik Brynjolfsson et al.', at: '2023 · NBER', url: 'https://arxiv.org/abs/2304.11771', d: '客服生產力提升約 14%，對新手幫助最大。' },
    { t: 'The Simple Macroeconomics of AI', by: 'Daron Acemoglu', at: '2024 · Economic Policy', url: 'https://scholar.google.com/scholar?q=The%20Simple%20Macroeconomics%20of%20AI%20Acemoglu', d: '對總體效益的保守估計。' },
    { t: 'The Future of Employment', by: 'Carl Benedikt Frey & Michael A. Osborne', at: '2013 · Oxford Martin School', url: 'https://scholar.google.com/scholar?q=The%20Future%20of%20Employment%20How%20Susceptible%20Are%20Jobs%20to%20Computerisation', d: '自動化風險職業比例的經典估計。' },
    { t: 'The Global Expansion of AI Surveillance', by: 'Steven Feldstein', at: '2019 · Carnegie Endowment for International Peace', url: 'https://carnegieendowment.org/research/2019/09/the-global-expansion-of-ai-surveillance', d: '176 國裡至少 75 國在用 AI 做監控，先進民主國家也有過半數在用。遊戲裡「一個國家想買下全境的攝影機」那一格的現實背景。' },
    { t: 'Ghost Work: How to Stop Silicon Valley from Building a New Global Underclass', by: 'Mary L. Gray & Siddharth Suri', at: '2019 · Houghton Mifflin Harcourt', url: 'https://ghostwork.info/', d: '支撐 AI 與網路服務的隱形按件人力 —— 標註、審核、驗證 —— 在勞動平台上接案，孤立、不穩定，沒有回饋、沒有福利，也沒有明確的勞動法保障。遊戲裡「標註團隊想組工會」與「園區裡有三千個沒有名字的人」。' },
    { t: 'Behind the Screen: Content Moderation in the Shadows of Social Media', by: 'Sarah T. Roberts', at: '2019 · Yale University Press', url: 'https://yalebooks.yale.edu/book/9780300261479/behind-the-screen/', d: '商業內容審查員的工作條件與心理代價：每天看最糟的內容，讓其他人不必看。遊戲裡「紅隊那六個人的心理評估回來了」。' },
    { t: 'Alone Together: Why We Expect More from Technology and Less from Each Other', by: 'Sherry Turkle', at: '2011 · Basic Books', url: 'https://www.basicbooks.com/titles/sherry-turkle/alone-together/9780465093656/', d: '人對社交機器人與機器伴侶的情感依附，以及它對人際關係的影響。遊戲裡「有人把它設成了緊急聯絡人」。' },
    { t: 'Griefbots, Deadbots, Postmortem Avatars: on Responsible Applications of Generative AI in the Digital Afterlife Industry', by: 'Tomasz Hollanek & Katarzyna Nowaczyk-Basińska', at: '2024 · Philosophy & Technology', url: 'https://doi.org/10.1007/s13347-024-00744-w', d: '以「數位來世產業」為對象，主張重建逝者的服務要取得資料提供者與互動者雙方的同意。遊戲裡「有人用你們的 API 讓死者說話」。' },
    { t: 'Canaries in the Coal Mine? Six Facts about the Recent Employment Effects of Artificial Intelligence', by: 'Erik Brynjolfsson, Bharat Chandar & Ruyu Chen', at: '2025（2026 年 8 月修訂）· Stanford Digital Economy Lab', url: 'https://digitaleconomy.stanford.edu/app/uploads/2026/08/Canaries_August2026.pdf', d: 'ADP 薪資名冊資料：AI 曝險最高的職業裡，二十二到二十五歲工作者的就業相對下降（2025 年 8 月初版約 13%；2026 年 8 月修訂版資料到 2026 年 6 月，改成跟曝險較低的同齡人比，差 19%），資深工作者沒有同樣的落差；調整發生在就業人數，不在薪資。遊戲裡「今年的初階職缺，一個都沒有開」。' },
    { t: 'The China Syndrome: Local Labor Market Effects of Import Competition in the United States', by: 'David H. Autor, David Dorn & Gordon H. Hanson', at: '2013 · American Economic Review', url: 'https://doi.org/10.1257/aer.103.6.2121', d: '進口競爭帶來的就業衝擊，高度集中在特定的地方勞動市場，不是平均攤開。遊戲裡「舊廠那邊來了一封信」與「八百萬人在同一季失去工作」背後的那種衝擊。' },
    { t: 'Artificial Intelligence, Algorithmic Pricing, and Collusion', by: 'Emilio Calvano, Giacomo Calzolari, Vincenzo Denicolò & Sergio Pastorello', at: '2020 · American Economic Review', url: 'https://www.aeaweb.org/articles?id=10.1257/aer.20190623', d: '兩個獨立的 Q-learning 定價代理人，彼此不溝通，也會學會收高於競爭水準的價格，並用有限期的懲罰維持它。這在現行競爭法下很難認定為共謀，見 Ezrachi & Stucke《Virtual Competition》(2016)。遊戲裡「沒有人下過共謀的指令」那一格。' },
    { t: 'Mata v. Avianca, Inc.', at: '2023 · 紐約南區聯邦地方法院', url: 'https://www.courtlistener.com/docket/63107798/54/mata-v-avianca-inc/', d: '律師把聊天機器人編出來的判決寫進訴狀；法院對兩名律師與事務所處以五千美元制裁，並要他們致函每一位被冒名為虛構判決作者的法官。遊戲裡「他要寄信給每一位被虛構的法官」。' },
    { t: 'AI tutoring outperforms in-class active learning: an RCT introducing a novel research-based design in an authentic educational setting', by: 'Greg Kestin, Kelly Miller, Anna Klales, Timothy Milbourne & Gregorio Ponti', at: '2025 · Scientific Reports', url: 'https://www.nature.com/articles/s41598-025-97652-6', d: '大學物理課的隨機對照實驗：AI 家教組的學習增益中位數，超過課堂主動學習組的兩倍。遊戲裡「兩個標準差，這次是全部的小孩」那一格。' },
    { t: 'Generative AI without guardrails can harm learning: Evidence from high school mathematics', by: 'Hamsa Bastani et al.', at: '2025 · PNAS', url: 'https://doi.org/10.1073/pnas.2422633122', d: '學生用 AI 輔助練習時表現變好，但輔助拿掉之後，成績比從來沒用過的學生還差（GPT Base 組低 17%）。AI 家教那一格的另一面：認知外包。' },
    { t: 'AI can help humans find common ground in democratic deliberation', by: 'Michael Henry Tessler et al.', at: '2024 · Science', url: 'https://doi.org/10.1126/science.adq2852', d: 'Habermas Machine：由語言模型彙整各方意見、寫出群體陳述，幫立場不同的人找到共同立場；前身是 Bakker et al. (NeurIPS 2022) 微調語言模型，替偏好各異的人尋求共識。遊戲裡「它讓兩百個吵了十年的人坐了下來」那一格。' },
    { t: 'Durably reducing conspiracy beliefs through dialogues with AI', by: 'Thomas H. Costello, Gordon Pennycook & David G. Rand', at: '2024 · Science', url: 'https://pubmed.ncbi.nlm.nih.gov/39264999/', d: '和 AI 對話，能持久降低人對陰謀論的相信程度。遊戲裡說服力那一格好的那一面；壞的那一面見 Salvi et al.。' },
  ]},
  { g: '算力的物理代價', s: '基礎與能力', note: '算力落地要的電、水與電網 —— 遊戲裡基建那一串事件的真實對應。', items: [
    { t: 'Recalibrating global data center energy-use estimates', by: 'Eric Masanet et al.', at: '2020 · Science', url: 'https://doi.org/10.1126/science.aba3758', d: '重新估算全球資料中心的總用電：算力大幅成長，用電的增幅卻小得多，效率吃掉了大部分的成長。遊戲裡電網降載與園區公投那幾格。' },
    { t: 'Energy and AI', at: '2025 · 國際能源總署（IEA）', url: 'https://www.iea.org/reports/energy-and-ai', d: '資料中心 2024 年用電約 415 TWh（全球約 1.5%），估計 2030 年前增加一倍以上到約 945 TWh；變壓器、電纜等關鍵電網設備的等待時間三年內加倍。遊戲裡「每一瓦都省下來了」與「變壓器要等四十二個月」，也是「擴建算力叢集」寫成電力合約與變電站排期的原因。' },
    { t: 'The Coal Question', by: 'William Stanley Jevons', at: '1865', url: 'https://scholar.google.com/scholar?q=The%20Coal%20Question%20Jevons%201865', d: 'Jevons 悖論的出處：用煤的效率提高，煤的總用量反而上升。遊戲裡「每一瓦都省下來了」—— 省下來的每一瓦，都被更多的算力用掉。' },
    { t: 'Safety-first AI for autonomous data centre cooling and industrial control', by: 'Chris Gamble & Jim Gao', at: '2018 · DeepMind', url: 'https://deepmind.google/discover/blog/safety-first-ai-for-autonomous-data-centre-cooling-and-industrial-control/', d: '2016 年 DeepMind 與 Google 先做出冷卻的建議系統，由人照著建議操作；2018 年起改由 AI 直接控制多座 Google 資料中心的冷卻，平均穩定節能約 30%，操作員始終在監督、隨時可以退出 AI 控制；DeepMind 稱這是同類中第一個雲端控制系統。Jevons 那一條的另一面；遊戲裡「每一瓦都省下來了」與「它切斷了一條正在賺錢的線」。' },
    { t: 'Carbon-Aware Computing for Datacenters', by: 'Ana Radovanović et al.', at: '2023 · IEEE Transactions on Power Systems', url: 'https://arxiv.org/abs/2106.11750', d: '把可以挪時間的運算排到電網比較乾淨的時段；實際運行資料顯示，電網碳強度高的時候，它有效壓低了每小時的用電容量。遊戲裡「電網要你在傍晚六點降載」。' },
    { t: 'Analysis of the 2025/2026 RPM Base Residual Auction, Part G', by: 'Monitoring Analytics（PJM 獨立市場監督單位）', at: '2025', url: 'https://www.monitoringanalytics.com/reports/Reports/2025/IMM_Analysis_of_the_20252026_RPM_Base_Residual_Auction_Part_G_20250603_Revised.pdf', d: 'PJM 電網 2025/2026 年度容量拍賣的敏感度分析：若負載預測不計入既有與預測的資料中心負載（7,927 MW），拍賣總收入會少約九十三億美元，也就是少 63.5%；報告的結論是資料中心負載是容量價格飆高的主因，並建議新的資料中心自備新發電，以免衝擊其他用電戶。遊戲裡「電費帳單上多出來的那七十塊」。' },
    { t: 'Estimating the Carbon Footprint of BLOOM, a 176B Parameter Language Model', by: 'Alexandra Sasha Luccioni, Sylvain Viguier & Anne-Laure Ligozat', at: '2023 · JMLR', url: 'https://jmlr.org/papers/v24/23-0069.html', d: '量一個大型語言模型整個生命週期的能源與碳排：只算訓練時的動態用電約 24.7 噸二氧化碳當量，算進所有流程約 50.5 噸。' },
    { t: 'Making AI Less “Thirsty”: Uncovering and Addressing the Secret Water Footprint of AI Models', by: 'Pengfei Li, Jianyi Yang, Mohammad A. Islam & Shaolei Ren', at: '2023', url: 'https://arxiv.org/abs/2304.03271', d: '估算 AI 的直接與間接用水足跡，並指出資料中心的用水資料長期不公開。遊戲裡「取水許可的公聽會排在星期四」。' },
    { t: 'Atlas of AI: Power, Politics, and the Planetary Costs of Artificial Intelligence', by: 'Kate Crawford', at: '2021 · Yale University Press', url: 'https://yalebooks.yale.edu/book/9780300264630/atlas-of-ai/', d: 'AI 是一門開採的產業：從地底挖出的礦物、低薪資訊工作者的勞動，到每一個動作與表情裡取走的資料。雲端從來不在雲上；遊戲裡「那個低頻的嗡嗡聲」與三千個沒有名字的人。' },
  ]},
  { g: '文明尺度', s: '治理與社會', note: '把時間軸拉到夠遠之後，這件事該怎麼量。', items: [
    { t: 'Transmission of Information by Extraterrestrial Civilizations', by: 'Nikolai Kardashev', at: '1964 · Soviet Astronomy', url: 'https://scholar.google.com/scholar?q=Transmission%20of%20Information%20by%20Extraterrestrial%20Civilizations%20Kardashev', d: '依可支配能量把文明分級；二級文明能支配整顆恆星的輸出。' },
    { t: 'Search for Artificial Stellar Sources of Infrared Radiation', by: 'Freeman J. Dyson', at: '1960 · Science', url: 'https://scholar.google.com/scholar?q=Search%20for%20Artificial%20Stellar%20Sources%20of%20Infrared%20Radiation%20Dyson', d: '恆星能量收集結構的原始構想。' },
    { t: 'Expert Judgment on Markers to Deter Inadvertent Human Intrusion into the Waste Isolation Pilot Plant', by: 'Kathleen M. Trauth, Stephen C. Hora & Robert V. Guzowski', at: '1993 · Sandia National Laboratories（SAND92-1382）', url: 'https://www.osti.gov/biblio/10117359', d: '替核廢料處置場設計一萬年後的人也讀得懂的警告：「荊棘地景」與「這裡不是榮耀之地」都出自這份報告。遊戲裡「它算完十萬年，然後建議不要寫字」那一條線的原型。' },
    { t: 'Preservation of Records, Knowledge and Memory (RK&M) Across Generations: Final Report of the RK&M Initiative', at: '2020 · OECD 核能署', url: 'https://doi.org/10.1787/50292bbb-en', d: '2011 至 2018 年的國際計畫，整理出 35 種保存機制，結論是沒有任何單一機制撐得過所有時間尺度，要組合使用。遊戲裡「十一國委員會沒有採納那個建議」那一頁。' },
  ]},
];

/** 主題選單第一層的大類，照這個順序畫 */
export const SHELVES = [
  { name: '基礎與能力', note: '能力怎麼長出來，長到了哪裡。' },
  { name: '安全與對齊', note: '它做的是不是人要的，怎麼確認。' },
  { name: '治理與社會', note: '誰來管它，它會改變什麼。' },
];

const ORIGIN = '起點';
/* 標題列不超過 screenW：screenW 44 時灰字放不下，截掉尾巴 */
const refsHead = () => ['', titleRule('研究考據　' + C.gray +
  fit('這個遊戲的每個機制背後的真實文獻', screenW - 14) + C.reset), ''];
const groupItem = (i) => ({ label: REFS[i].g, hint: C.gray + ' ' + REFS[i].items.length + ' 篇' + C.reset, value: i });
/* REFS 裡 s 等於 shelf 的組的索引，照 REFS 的順序；shelf 是 undefined 就是人物頁與起點 */
const groupsIn = (shelf) => [...REFS.keys()].filter((i) => REFS[i].s === shelf);
const isPeople = (grp) => !grp.s && grp.g !== ORIGIN;

/* 主題選單的 select 參數：shelf 是 null 畫第一層，是大類名就畫那個大類的第二層 */
function refsMenu(shelf) {
  const head = { header: refsHead, allowQuit: true };
  const back = { label: '返回', value: -1 };
  if (shelf) {
    const sh = SHELVES.find((one) => one.name === shelf);
    return { ...head, title: sh.name, desc: [sh.note], items: [...groupsIn(sh.name).map(groupItem), back] };
  }
  const loose = groupsIn(undefined);
  return { ...head,
    title: '選擇主題',
    desc: ['所有數值模型與事件都有對應的公開研究。挑一個看看。'],
    items: [...loose.filter((i) => isPeople(REFS[i])).map(groupItem),
            ...loose.filter((i) => REFS[i].g === ORIGIN).map(groupItem),
            ...SHELVES.map((sh) => ({ label: sh.name, hint: C.gray + ' ' + groupsIn(sh.name).length + ' 類' + C.reset,
              tag: sh.note, value: sh.name })),
            back],
  };
}

/*
 * 條目頁畫的順序（複本）：at 裡第一個四位數年份由舊到新，沒有年份的排最後；人物頁照原順序。
 * sort 是穩定的，同年、或兩條都沒有年份（相減是 NaN，當 0），照 REFS 的順序。
 */
const yearOf = (it) => { const hit = String(it.at || '').match(/\d{4}/); return hit ? +hit[0] : Infinity; };
function refItems(grp) {
  const items = grp.items.slice();
  return isPeople(grp) ? items : items.sort((one, other) => (yearOf(one) - yearOf(other)) || 0);
}

/** 「研究考據」的畫面：玩家選一個主題，列出那一組文獻，看完回到選單。在第一層選「返回」或按 q 才結束。 */
export async function refsScreen() {
  syncW();
  let shelf = null;   // null 是第一層，否則是正在看的那個大類
  let at;             // 下一張選單的游標停在哪一項（select 的 start）
  for (;;) {
    const picked = await select({ ...refsMenu(shelf), start: at });
    if (picked === '__QUIT__' || picked === -1) {
      if (!shelf) return;
      at = shelf; shelf = null; continue;
    }
    if (typeof picked === 'string') { shelf = picked; at = undefined; continue; }
    at = picked;
    const grp = REFS[picked];
    const _prev = capBegin();
    out();
    out(titleRule(grp.g));
    out();
    if (grp.note) { out('  ' + C.Cyn + grp.note + C.reset); out(); }
    for (const it of refItems(grp)) {
      /*
       * 三行：標題（連結）、作者與出處、簡介。
       *
       * 第一行是標題，不是引用鍵：從「Vaswani et al. (2017)」讀不出這篇寫的是
       * 什麼，從《Attention Is All You Need》讀得出。作者、年份、期刊與 arXiv 編號
       * 合併成第二行 —— 靠右對齊會跑版（標題一長就把出處擠到下一行，
       * 長短不一），所以是第二行。
       *
       * by 可以是 null：條約、宣言、機構文件沒有第一作者，那一行整行不出現。
       */
      const id = (it.url && it.url.match(/arxiv\.org\/abs\/(.+)$/) || [])[1];
      const meta = [it.at, id ? 'arXiv:' + id : ''].filter(Boolean).join(' · ');
      /* 標題留完整的（那是查得到的那個名字），但顯示不下的時候砍掉冒號後的副標 ——
         副標通常是說明，而說明本來就在下面那幾行。還是太長才 fit()。 */
      let ti = it.t;
      if (displayWidth(ti) > screenW - 4) ti = ti.split(/[:：]/)[0].trim();
      if (displayWidth(ti) > screenW - 4) ti = fit(ti, screenW - 4);
      out('  ' + C.bold + C.Wht + link(it.url, ti) + C.reset);
      const sub = [it.by, meta].filter(Boolean).join(' · ');
      if (sub) out('  ' + C.gray + fit(sub, screenW - 4) + C.reset);
      for (const row of wrapRows(it.d, screenW - 8, '      ', C.reset)) out(row);
      out();
    }
    flush();
    const _lines = capEnd(_prev);
    await paged([''], _lines);
  }
}
