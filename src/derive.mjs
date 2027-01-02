import { levelOf, LEVELS } from './core/levels.mjs';
import { TL_STYLE } from './core/tables.mjs';
import { C, clamp, displayWidth, padL, pick, round0, round1, rule, screenW, strip, usd } from './core/util.mjs';

/* ═══════════ 衍生數值 ═══════════
 * 全遊戲的經濟與衍生數值都算在這裡，沒有第二處。
 *
 * 錢的部分是兩層，名字裡就分得出來：
 *   ⋯Inflation 那一層（eraInflation / spendInflation / revenueInflation /
 *   smallSpendInflation / giftInflation / wageInflation）是**當期物價指數**，
 *   無單位的倍率，eraInflation(5) = 1 是定義。
 *   price / wage / pay / repriceRun 那一層是**換算器**，把內容裡
 *   寫死的基準幣值乘上指數，變成玩家當下真正付得出去的美元。
 * 所以 wageInflation 回傳倍率、wage 回傳美元，是完全不同的兩件事。
 *
 * 其餘：進度曲線（gainDecay / GROWTH_PACE / trainBoost / tempoAt）、估值、就緒度與公信力、
 * 風險重算、名冊的加總與離職壓力、共管進度的加減（nudgeAccord），以及每一次改完狀態都要呼叫的 clampAll。
 */
/** 落差：能力減對齊，對齊比較高時是負數。傳 state 或一家對手都可以；要印在畫面上的用 gapPrinted。 */
export const gapOf = (state) => state.cap - state.align;
/**
 * 效果行裡共管那一段（含後面的頓號）：曙光計畫揭露之前，進度照加、字不提共管協議，那一段整段不印；這幾點是設計定的。
 * 揭露前加得到的四個來源（Bengio、Yoon、全球算力普查、隱藏事件那一通電話）讀它。
 */
export const accordPart = (state, accordGain) => (state.dawn.revealed ? '共管協議 +' + accordGain + '、' : '');
/**
 * 加分最多推到 96：推到 100 的那一下留給「推動全球共管協議」成功的那一擲。
 *
 * 呼叫這一支的有四種：談判桌上的事件（events.mjs 的 FIELDS.accord）、行動停滯的那 +3、
 * 傳奇科學家（+12 / +10 / +10）與歷史級金框（+7 / +8 / +4）。
 * 這四種要是各自寫 clamp(…, 0, 100)，一個傳奇科學家加入，
 * 簽不簽那一頁就在你沒按任何東西的時候彈出來。
 *
 * 扣分還是能扣到 0；storylines/accord.mjs 的 accordSign() 是保險絲，不是正常路線。
 */
export const nudgeAccord = (state, accordShift) => {
  const accord = state.accord || 0;
  state.accord = accordShift > 0 ? Math.max(accord, Math.min(96, accord + accordShift))
    : clamp(accord + accordShift, 0, 100);
  return state.accord;
};
/**
 * 畫面上印的對齊、落差與能力，一個數一支（儀表板、狀態條、結局頁、風險揭露頁都讀這三支）：
 *   alignPrinted  對齊夾在 100 以下
 *   gapPrinted    能力減夾過的對齊、夾在 0 以上：同一頁上「能力 102.2、對齊 100」，落差就是 2.2
 *   capPrinted    能力往下取到小數一位：99.95 印 99.9，跟等級（core/levels.mjs 的 levelOf 取整數位）
 *                 同一個方向，不會印成 100 配 L9；加 1e-9 是抵銷浮點把 0.8 存成 0.7999… 的那一點
 * 只影響印出來的字；gapOf、對齊本身、levelOf 與風險式照舊（對齊跑在能力前面的那一段，風險式照舊算，最多 -10）。
 */
export const alignPrinted = (state) => Math.min(100, state.align);
/** 畫面上印的落差：能力減對齊，對齊超過 100 的當 100 算；算出來是負數就回傳 0。 */
export const gapPrinted = (state) => Math.max(0, state.cap - alignPrinted(state));
/** 畫面上印的能力：無條件捨去到小數一位，99.95 印成 99.9。 */
export const capPrinted = (state) => Math.floor(state.cap * 10 + 1e-9) / 10;
/*
 * gainDecay：能力與對齊都採對數尺度 —— 同樣的投入，越往上換到的進度越少。
 *
 * ── 每級幾倍，以及為什麼貼在區間的下緣 ──
 *
 * 現實（查得到的數字，當對照）：
 *   · 每一代前沿模型的訓練算力約是前一代的 70 倍
 *     （GPT-2 → GPT-3 → GPT-4：4e21 → 3e23 → 2e25 FLOP）
 *   · 前沿訓練算力 2010~2024 年均成長 4~5 倍，近年領先實驗室接近 10 倍/年；
 *     Epoch AI 預測 2026 起減速到 3~4 倍/年，卡的是電力、資本與資料，不是晶片
 *   · 換成美元：GPT-3 → GPT-4 開發期的硬體攤提 $4M → $90M（Cottier 等，2025-02），一代約 20 倍
 *   · 遊戲的一級不對應現實的半代或一代：**每級 3~7 倍**是為了遊戲性定的
 *
 * 遊戲實際是每級 3.41~3.74 倍（量的是 eraInflation(cap)/gainDecay(cap) 在等級中心的逐級比），
 * 也就是貼在這個區間的下緣。現實的一代漲得比這快得多，慢下來的那一段有一部分本來就會被
 * 兩件事抵銷：演算法效率每年約 3 倍（同樣的能力越來越便宜），
 * 以及你的營收也在指數成長。再往上取也塞不進來 —— 每級 7 倍的話，
 * 走完十級就是 10^8.5，一場幾十季的遊戲裝不下那個數字。
 *
 * ── 注意這個數字不在這裡，它是 gainDecay × eraInflation ──
 *
 * gainDecay 自己每級只有 1.19~1.31 倍，eraInflation 自己每級 2.87 倍。
 * 真正的三倍半是「一點能力要花多少錢」，也就是 eraInflation(cap) / gainDecay(cap)
 * —— 改這裡之前先把兩條曲線一起算過，只看 gainDecay 會算錯一個數量級。
 *
 * ── 後段要變陡，不是變平 ──
 *
 * 50 以上的半衰期（26）比以下的（40）短，所以後段每級的成本比更高：
 * 前段 3.41 倍、後段 3.74 倍，跨過轉折的那一級（L4 → L5）是 3.57 倍。
 * 這是對著現實的：Epoch AI 指出的減速正好發生在後段，
 * 而且原因是電力、資本與資料的硬牆 —— 後段變平會跟現實反過來。
 */
/** 轉折點。整個專案在 cap 軸上的七個切點之一（`--levels` 印得出來） */
export const GAIN_DECAY_KNEE = 50;
/**
 * 報酬遞減的倍數：能力或對齊越高，同樣的投入換到的進度越少。
 * capOrAlign 是 0 回傳 1，到 50 為止每 40 點減半，50 以上每 26 點減半。
 */
export const gainDecay = (capOrAlign) => Math.pow(0.5,
  Math.min(Math.max(0, capOrAlign), GAIN_DECAY_KNEE) / 40 + Math.max(0, capOrAlign - GAIN_DECAY_KNEE) / 26);
/**
 * 對齊效率：答應長明的交易（兩種：把人或做法給出去、把評估給出去）扣的是這個，不直接扣對齊值 state.align（設計定的）。會遞減的對齊加法都乘它
 * —— 對齊研究、紅隊、安全研究鏈、事件裡照 gainDecay 給的、effect() 往上加的那一種 —— 一律寫成 alignDecay(state)，
 * 不直接寫 gainDecay(state.align)；面額寫死、不遞減的那幾筆（decay: false 與手寫的定值）不乘，對齊往下扣也不乘。
 * state.alignCut 是答應過的那幾筆扣的合計（0.1 是一成）；效率是 1 減掉它，到 ALIGN_EFF_FLOOR 為止。
 * 對手頁長明那一塊印它（rivals.mjs 的 cmEffRows）；test/contract/align-eff.test.mjs 檢查這一段與「對齊的加法只走這裡」。
 */
export const ALIGN_EFF_FLOOR = 0.62;
/** 「對齊效率」印在畫面上的名稱，結算句與對手頁都讀這一個。 */
export const ALIGN_EFF_LABEL = '對齊效率';
/** 現在的對齊效率：1 減掉 state.alignCut，最低是 ALIGN_EFF_FLOOR。沒有答應過扣對齊效率的交易就是 1。 */
export const alignEff = (state) => Math.max(ALIGN_EFF_FLOOR, 1 - (state.alignCut || 0));
/** 對齊往上加的時候要乘的倍數：gainDecay(對齊) 乘對齊效率。會遞減的對齊加法都乘這個數。 */
export const alignDecay = (state) => gainDecay(state.align) * alignEff(state);
/**
 * 扣一筆對齊效率，回傳結算句那一段：'對齊效率 -10%'，量的是扣之前減扣之後、取整數百分比；一點都沒扣到（已在下限）
 * 印 ALIGN_EFF_FLOOR_WORD。對齊的解說頁演過之前（alignShown）回空字串，state 照扣 —— 跟 effect() 的對齊那一段同一道閘。
 * 只讀 state 與 cut、不抽亂數；呼叫端是 events/rival-changming.mjs 的 deal。
 */
export const ALIGN_EFF_FLOOR_WORD = '−0%（已在下限）';
/**
 * 扣對齊效率：把 cut（0.1 是一成）加進 state.alignCut。
 * 回傳要接進結算句的那一段字；對齊的解說頁還沒出現過，就回傳空字串。
 */
export function cutAlignEff(state, cut) {
  const was = alignEff(state);
  state.alignCut = (state.alignCut || 0) + cut;
  if (!alignShown(state)) return '';
  const drop = Math.round((was - alignEff(state)) * 100);
  return ALIGN_EFF_LABEL + ' ' + (drop > 0 ? '-' + drop + '%' : ALIGN_EFF_FLOOR_WORD);
}
/**
 * GROWTH_PACE：全局推進速度。這個數字控制的不只是遊戲長度，
 * 而是「你在每一個能力等級裡待得夠不夠久」——
 * 待得夠久，那一級的事件、協商與代價才有時間展開。
 */
export const GROWTH_PACE = 0.63;
/**
 * trainBoost：你的第一個模型跑得比後來每一個都快。
 * 不是因為你很強，是因為你還沒有任何東西可以弄壞。
 * 能力 20～60 另有一段訓練加成 +0.35（20～30 爬升、30～50 持平、50～60 收掉）：自己來的人不再送整段能力，
 * 中段那一段要你自己訓練出來。只有啟動大規模訓練（actions.mjs）與儀表板的估算（trainEst）讀它。
 */
export const trainBoost = (state) => 1 + Math.max(0, 24 - state.cap) * 0.030
  + 0.35 * clamp((state.cap - 20) / 10, 0, 1) * clamp((60 - state.cap) / 10, 0, 1);
/**
 * tempoAt：把「每一級停留多久」壓平。
 * 中期你的算力擴張得比邊際報酬遞減得還快，L2~L4 會一眨眼就過去；
 * 後期算力擴張不動了，L8 又會拖成泥巴。gainDecay 是單調的，修不了這種不平整 ——
 * 所以這條曲線單獨存在，它只做這一件事。
 * 跨進 L2 那一段是一條斜坡、不是斷崖：訓練效果分幾季慢慢降，不在一季裡掉一截；
 * test/contract/wage-legal.test.mjs 的 WL1 檢查那一段一路往下、一個能力點掉不到一成五。
 * 乘它的不只你的訓練：對齊（讀的是對齊值）、自主研究、對手與曙光計畫的成長都乘同一條，改轉折會一起動。
 */
export const TEMPO_PTS = [[0, 1.00], [9, 1.00], [12, 1.36], [16, 1.36], [26, 0.57], [32, 0.62],
                   [50, 0.68], [58, 0.95], [74, 1.00], [82, 1.00], [88, 1.25],
                   [94, 0.62], [100, 0.62]];
/** 能力或對齊到 capOrAlign 時，進度要乘的倍數：在 TEMPO_PTS 相鄰的兩點之間照比例算，超過最後一點讀最後一點。 */
export function tempoAt(capOrAlign) {
  capOrAlign = Math.max(0, capOrAlign);
  for (let i = 1; i < TEMPO_PTS.length; i++) {
    const from = TEMPO_PTS[i - 1], to = TEMPO_PTS[i];
    if (capOrAlign <= to[0]) return from[1] + (to[1] - from[1]) * ((capOrAlign - from[0]) / (to[0] - from[0]));
  }
  return TEMPO_PTS[TEMPO_PTS.length - 1][1];
}
/** 就緒度：對齊 ÷ 能力，0~1。結局判定的一半（endings.mjs 的 rd）。 */
export const readiness = (state) => clamp(state.align / Math.max(1, state.cap), 0, 1);
/*
 * 就緒度上不上畫面，看「對齊研究」在不在選單上。
 *
 * 它跟同一行的落差寫的是同一件事 —— 而落差已經被 riskShown 押到 L2。
 * 在那之前玩家沒有任何選項推得動它：訓練完看到 46%、規則書寫 52% 以下
 * 會親手結束一切，然後在選單上找不到安全那一欄。
 *
 * 門檻照 actions.mjs 那個 align.unlock 另寫了一份，兩邊對跑在
 * test/contract/align-reveal.test.mjs：按得到那一項的那一季，數字才出現。
 */
const ALIGN_LEVEL = 1;
/** 就緒度那一格畫不畫。 */
export const readinessShown = (state) => levelOf(state.cap) >= ALIGN_LEVEL;
/**
 * 對齊那個數字上不上畫面，看解說頁演過了沒有（safety.mjs 的 checkAlignUnlock）。
 *
 * 開局印出來的「對齊 4」沒有滿分、沒有故事、也沒有比較的對象 —— 兩位試玩者
 * 獨立說的都是「我是看到對手是 10 才反推出 4 很糟」。那一頁用一個真實的案例
 * 寫明「寫下來要它做的」跟「真正要的」差在哪，這個數字才有東西撐住。
 *
 * 接的是那一頁自己的那一次，不是等級：那一頁揭開的不是 0，是一個已經被事件
 * 推了好幾季的數字，而等級會掉回去、那一頁不會重演。
 */
export const alignShown = (state) => state.alignSeen;
/**
 * 安全債上不上結算句與儀表板，看風險揭露頁演過了沒有（safety.mjs 的 checkRiskReveal 記的 riskSeen）：
 * 那一頁寫明它是什麼之前，結算句不印那一段（減了 1 以上的那一筆另接 debtQuiet 那一句）、儀表板沒有那三個字。
 * 跟 alignShown 同一套：不印的只有字，state.debt 照樣加減。
 */
export const debtShown = (state) => state.riskSeen === true;
/* 安全債七十以下、五十以上那一段的顏色（256 色的橙；C 那一張表沒有橙） */
const DEBT_ORANGE = String.fromCharCode(27) + '[38;5;208m';
/**
 * 儀表板風險那一行「安全債」三個字的顏色（dashboard.mjs 的 riskRow；揭露頁演過才畫、不印數）：
 * 門檻是結局判定的那三道（endings.mjs：ALIGNED、NARROW、UNEASY 各要安全債低於 30、50、70），
 * 不到 30 綠、不到 50 黃、不到 70 橙、再上去紅。只讀 state.debt。
 */
export function debtTint(state) {
  const debt = state.debt;
  return debt < 30 ? C.Grn : debt < 50 ? C.Yel : debt < 70 ? DEBT_ORANGE : C.Red;
}
/**
 * 揭露頁演過之前、這一筆讓安全債減了 1 以上的那一句（減了卻一句都不提，玩家看不出那件事做了什麼）：接在那一則結算句後面，不帶數、
 * 不寫「安全債」—— 揭露頁那一句「結算句上也沒印」照樣成立。兩句照這一句印過幾次輪著印（state.debtQuietN：
 * 第一次印第一句、第二次第二句……；照季數的話，隔一季按一次的局永遠讀到同一句），不抽亂數。
 * 印的地方：events.mjs 的 ledgerOf（effect() 的帳）、actions.mjs 的對齊研究與紅隊演練，與 repriceRun（手寫結算句的
 * fx：debtDropText(…, state) 或 measuredLedger 記了那一筆、fx 自己沒印過，就接在回來的字最後；陣列另起一行），
 * 與 debtQuietTail（自己畫頁、不經過 repriceRun 的四處手寫結算句，接法同 repriceRun）。
 * 計數與記的那一筆（state.debtQuietDue）只給畫面用，模擬不讀。
 */
export const DEBT_QUIET = [
  '先做出來、之後再補的那一疊，薄了一點。',
  '這一季，團隊裡有幾個人睡得比較安穩。',
];
/* 印一次那一句：計數加一、記的那一筆清掉（這一筆的那一句已經印了，不再接到別處） */
function quietLine(state) {
  const times = state.debtQuietN || 0;
  state.debtQuietN = times + 1;
  delete state.debtQuietDue;
  return DEBT_QUIET[times % 2];
}
/** debtQuiet(state, 扣之前, 扣之後)：揭露前、減了 1 以上（揭露後 debtDropText 會印的那幾種）印那一句，其餘回空字串 */
export const debtQuiet = (state, debtWas, debtNow) =>
  (debtShown(state) || !debtDropText(debtWas, debtNow) ? '' : quietLine(state));
/* 那一句接在 txt 最後：陣列多一行；字串前面有字、結尾不是「。」先收一個「。」（withQuiet 與 debtQuietTail 共用） */
function joinQuiet(txt, line) {
  if (Array.isArray(txt)) return [...txt, line];
  return (txt && !txt.endsWith('。') ? txt + '。' : txt) + line;
}
/*
 * repriceRun 跑完 fx 那一刻（txt 是換算過的回傳）：fx 裡手寫的 debtDropText(…, state) 記了那一筆，而 fx 自己沒經
 * ledgerOf 印過那一句（計數還是 times0），就把那一句接在最後（joinQuiet）。
 * 回傳的不是字串也不是陣列就原樣回；記的那一筆一律清掉。
 */
function withQuiet(state, txt, times0) {
  if (!state.debtQuietDue) return txt;
  delete state.debtQuietDue;
  if ((state.debtQuietN || 0) !== times0) return txt;
  if (!Array.isArray(txt) && typeof txt !== 'string') return txt;
  return joinQuiet(txt, quietLine(state));
}
/**
 * debtQuietTail(state, txt, 扣之前, 扣之後)：不經過 repriceRun、自己畫頁的四處手寫結算句用它接那一句 ——
 * economy.mjs 的 graceSave、storylines/accord.mjs 的 stopSelf、storylines/opensource.mjs 開源提案的全部開源與分級開放。
 * 揭露頁演過之前、這一筆讓安全債減了 1 以上：把 debtQuiet 那一句接在 txt 最後（joinQuiet），其餘原樣回。
 * 不抽亂數；揭露之後原樣回、一欄 state 都不動（揭露之前只動畫面用的 debtQuietN 與 debtQuietDue）。
 */
export function debtQuietTail(state, txt, debtWas, debtNow) {
  const line = debtQuiet(state, debtWas, debtNow);
  return line ? joinQuiet(txt, line) : txt;
}
/**
 * eraInflation：前沿的幣值。整套經濟都掛在這條指數上。
 *
 * 它不是憑感覺訂的。訓練一次前沿模型的成本，過去八年每年成長 2~3 倍（Epoch AI，2024-06，2025-01 更新）：
 *   GPT-4             約 $40M~$78M      （Epoch AI 2025-02 版；AI Index 2024）
 *   GPT-4.5           最後一次訓練約 $386M（Epoch AI 估，至 2025-10）
 *   Grok 4            約 $490M          （Epoch AI，至 2025-09）
 *   Amodei 公開說過   2026 年前後一個模型 $10B（2024-04 的 NYT 訪談）
 *   星際之門          先投入 $100B、四年 $500B（OpenAI，2025-01-21）；遊戲裡的第一期寫 $120B
 *   OpenAI 算力承諾   八年約 $1.4T（至 2025-11）
 *
 * 每一級要對上一個真實的錨，而錨要放對位置：L9 是遞迴自我改進之後的
 * 長程策略體，「一個模型 $10B」還只是 L5 的量級，所以錨在 L5。
 * 錨放得太高，遊戲裡會看得見：星際之門的觸發門檻只有 cap 16（L1），
 * 玩家打到 L9 點一次「擴建算力叢集」卻追不上自己在 L1 簽下的那份合約。
 *
 * 分母 9.5 排出來的是（低端不動，eraInflation(5)=1 是定義）：
 *   L0  訓練  $46M    GPT-4 世代
 *   L1  訓練 $151M    GPT-4 與 Gemini Ultra 之間（$78M～$191M，AI Index 2024，至 2024-04）
 *   L2  訓練 $401M    GPT-4.5 最後一次訓練（約 $386M，Epoch AI 估，至 2025-10）
 *   L4  訓練 $2.0B
 *   L5  訓練  $10B    Amodei 說的 2026 前後
 *   L6  擴建  $69B
 *   L7  訓練 $123B    一次訓練超過星際之門第一期
 *   L8  擴建 $613B    一季的擴建超過星際之門四年的總額
 *   L9  擴建 $1.48T   一次點擊超過整個兆元計畫
 *
 * 而且它影響的不只是訓練：叢集、評估、律師、事故的善後、一個肯來的人，
 * 全部跟著同一個水位走。你越強，你想做的每一件事（包括好事）就越貴。
 *
 * 平衡不會因為抬高而跑掉：spendInflation 與 revenueInflation 同時乘上 eraInflation，
 * repriceRun 讓內容裡兩百多處寫死的金額也跟著換算 —— 比例是不變的。
 * 唯一真的改變的是「存下來的錢貶值得更快」，那正好是這件事該有的感覺。
 */
export const eraInflation = (cap) => Math.exp(Math.max(0, Math.min(100, cap) - 5) / 9.5);
/*
 * revenueCostRatio：營收對成本的比。
 * 新創有餘裕，前沿實驗室沒有 —— OpenAI 2025 年營收 $13.1B、
 * 營業虧損 $20.9B（外流的審計財報，2026-06 報導；OpenAI 沒有公布）。那不是意外，那是站在這個位置的常態。
 *
 * 兩個係數各影響一邊，而且要跟 eraInflation 一起看：物價每一季漲 23%，
 * 存下來的錢貶值得很快，係數一動緊繃度的雙峰就會塌成高原。
 * sin 項（0.42）撐的是中段的隆起，progress² 項（0.46）收的是終局的尾巴。
 * 前沿端的現實錨是 revenueCostRatio(92) = 0.54，跟 OpenAI 2025 那組數字同一個量級。
 */
const revenueCostRatio = (cap) => {
  const progress = clamp((cap - 5) / 87, 0, 1);
  // 新創有餘裕（中段最寬），越靠近前沿越薄 —— 而且薄得越來越快。
  return 1 + 0.42 * Math.sin(Math.PI * progress) - 0.46 * Math.pow(progress, 2.0);
};
/*
 * BASE：基準幣值。
 * 所有內容裡寫死的金額（$12M、$60M⋯）都是用「一家 2026 年新創」的尺度寫的。
 * 這個係數把整張表一次抬到真實世界的量級，所以那兩百多處數字一行都不用改 ——
 * repriceTxt 會在顯示的時候把它們換算好。
 */
const BASE = 3;
/** spendInflation：你要付的。算力越多，維持它的一切也越貴。 */
export const spendInflation = (state) => BASE * eraInflation(state.cap) * (1 + state.compute * 0.0025);
/** revenueInflation：你收得到的。跟著同一個水位，但乘上營收對成本的比（中段最大，越靠近前沿越小）。 */
export const revenueInflation = (state) => BASE * eraInflation(state.cap) * revenueCostRatio(state.cap);
/**
 * staffIncome：帶著 money 的研究員每季替你賺到的錢，當期幣值。
 * 傳入的是基準幣值（ROSTER 與 LEGENDS 的 m.money），整隊就傳 sum(state, 'money')。
 *
 * 入帳、名冊、招募與傳奇加入那一頁全部走這一支。少掉常數項 0.4 的話 cap 5
 * 就低報 18%；改用 giftInflation 換算的話 cap 62 會多報一倍 —— 兩種都不會
 * 讓任何東西變紅，只會讓同一筆錢在兩個畫面上是兩個數字。
 */
export const staffIncome = (state, money) => (money || 0) * (0.4 + revenueInflation(state) * 0.6);
/** 這一季的授權收入：每季都會進來的那一份。economy.mjs 的 settleCashflow 照它入帳，估值的營收那一塊讀它 */
export const licenseRevenue = (state) => (26 * clamp(state.stage / 2, 0, 1) + 6 * revenueInflation(state)) *
  (0.5 + state.trust / 120) * (1 + state.stage * 0.13);
/**
 * 估值。兩塊：授權收入的倍數，加上「你手上那個東西本身」值多少錢。
 *
 * ── 營收那一塊 ──
 * 只算每季都會進來的授權收入：近四季的平均（economy.mjs 季末結算的 licQ）乘四；開局那一季窗還空著，
 * 先算這一季會進來的那一筆（licenseRevenue）。推出產品的一次性進帳不算 —— 算進來的話它被乘上倍數，
 * 進帳那一季估值暴漲，在平均裡待滿一年、滑出去那一季又掉一截。儀表板那一格照舊印全部營收的近四季平均（revQ）。
 *
 * ── 倍數 ──
 * 前沿實驗室被定價的從來不是現在的營收，是「如果這條路走得通，它會值多少」。
 * 那個期望值隨能力上升得比線性快，所以這裡是 (cap/100)^2.2，不是 cap × 常數 ——
 * 線性的話能力 30 到 100 只差 1.2 倍，等於說市場不在乎你手上的東西有多強。
 *
 * 現實的錨（2025）：OpenAI 年化約 $13B、報導估值 $500B 級 → 約 38 倍；
 * Anthropic 的估值在 2026 年內被推到兆美元的量級，倍數落在 50~65 之間。
 * 而在這個遊戲的終局，你已經到了 AGI —— 倍數沒有理由比 2026 年的前沿低。
 *
 * ── 那個東西本身 ──
 * SSI 在零營收、零產品的情況下是 $32B。越靠近前沿，這一塊越重，
 * 所以係數也跟著能力走，不是固定的 260。
 */
export const valuation = (state) => {
  const arr = Math.max(0, state.licQ || licenseRevenue(state)) * 4;
  const mult = 14 + Math.pow(clamp(state.cap, 0, 100) / 100, 2.2) * 40 + state.trust * 0.05;
  const tech = eraInflation(state.cap) * (260 + clamp(state.cap, 0, 100) * 2.6) *
               (1 + state.talent / 80) * (0.55 + state.trust / 140);
  return arr * mult + tech;
};
/** 現金流分類帳（只給平衡測試用） */
export const acct = (state, k, amount) => {
  if (state.acct) state.acct[k] = (state.acct[k] || 0) + amount;
  return amount;
};
/** 內容裡寫的基準金額換成這一季的價錢（百萬美元）：乘 spendInflation，四捨五入到整數。這一支不扣錢，要扣用 pay()。 */
export const price = (state, base) => round0(base * spendInflation(state));
/** 一次訓練的價碼。很多地方拿它當「這一季有沒有錢」的尺度。 */
export const trainCost = (state) => price(state, 15);
/** 台北那一格接受到第幾期（0／1／2；storylines/taipei.mjs 寫 state.taipeiPhase）；別的開局一律 0 */
export const taipeiPhaseOf = (state) => (state.origin === 'taipei' ? state.taipeiPhase || 0 : 0);
/**
 * 台北那一格的第 0～1 級：訓練打七折（taipeiTrainOff 的第一段）與訓練、募資那兩項讀台北那兩層說明（actions.mjs）
 * 是同一個判斷。第 2 級那一段折扣不讀這一支：說明從第 2 級起讀原本那一條
 */
export const taipeiEarly = (state) => state.origin === 'taipei' && levelOf(state.cap) <= 1;
/* 台北那一格的訓練折扣分兩段收：第 0～1 級 0.7、第 2 級 0.85，第 3 級起原價（兩段的折扣與從哪一級換段都是作者定的數） */
const TAIPEI_TRAIN_OFF = 0.7;
const TAIPEI_TRAIN_OFF_L2 = 0.85;
/*
 * 這一季訓練價碼的折扣：台北那一格第 0～1 級 TAIPEI_TRAIN_OFF、第 2 級 TAIPEI_TRAIN_OFF_L2，第 3 級起與別的開局 1。
 * 七折一次收掉的話，跨進第 2 級那一季光折扣就讓價碼跳 1.43 倍；分兩段收，跨進第 2、3 級各跳 1.21、1.18 倍
 * （物價跟著能力漲的那一段另算，eraInflation）
 */
const taipeiTrainOff = (state) => {
  if (state.origin !== 'taipei') return 1;
  if (taipeiEarly(state)) return TAIPEI_TRAIN_OFF;
  return levelOf(state.cap) === 2 ? TAIPEI_TRAIN_OFF_L2 : 1;
};
/**
 * 啟動大規模訓練的實際價碼：trainCost 乘 taipeiTrainOff（是 1 的時候就等於 trainCost）。訓練的選單價與實扣、
 * 儀表板（資金變紅的兩處、「一次訓練」、這帶來那一行）讀它；trainCost 本身不動，它是「這一季有沒有錢」的尺。
 */
export const trainPrice = (state) => {
  const off = taipeiTrainOff(state);
  return off === 1 ? trainCost(state) : round0(trainCost(state) * off);
};
/** 行動的當期價碼：有 costOf() 的走它，否則用寫死的 cost */
export const costOf = (state, action) => (action.costOf ? action.costOf(state) : action.cost) || 0;
/**
 * 灰項那一列「✗」後面的預設句：開局閘掉的那一項查不到自己那一句（行動與事件選項的 barredWhy、開源提案的 OS_BARRED_WHY）
 * 就印它。loop.mjs 的 actionItems、events.mjs 的 optionItems、storylines/opensource.mjs 的 openSourcePage 三處讀這一個。
 */
export const BARRED_WHY = '（佔位）';
/** 行動選單那一項的價與短說明。hint 可以是 (state) => 字（招募研究員在台北那一格證明之前換一句） */
export const actionHint = (action, state) => {
  const cost = costOf(state, action);
  const hint = typeof action.hint === 'function' ? action.hint(state) : action.hint;
  return C.gray + padL(cost ? usd(cost) : '', 7) + '  ' + C.reset + hint;
};
/** 人才對訓練效率的乘數 */
export const talentMul = (state) => 0.70 + (state.talent / 100) * 0.65;
/**
 * 付行動的錢：base 照 price() 換算，從 state.money 扣掉。回傳扣了多少；不檢查錢夠不夠。
 * 跑模擬時（有 state.acct）另外記進 state.acct['行動']。
 */
export const pay = (state, base) => { const cost = price(state, base); state.money -= cost; acct(state, '行動', -cost);
                                      return cost; };
/*
 * 連鎖的蓋章。chainMark() 是在 fn() 裡面跑的，那一刻 money 還是基準幣值 ——
 * 所以「玩家實際付了多少」只有換算完才知道，金額是回頭蓋上去的。
 * 幾季之後那則後續回來找你的時候，它印的就是當年帳上真的扣掉的那個數字。
 *
 * 只蓋淨支出：進帳型的選項付出去的是 0，回呼寫「你花了」對不上敘事。
 * 沒蓋到的連鎖 data 就是 {}，文案那一端要有不帶數字的寫法。
 */
function stampPaid(state, from, paid) {
  const pending = state.pending || [];
  for (let i = from; i < pending.length; i++) {
    if (pending[i].data && typeof pending[i].data.t0 === 'number') pending[i].data.paid = paid;
  }
}
/**
 * repriceRun：跑一段事件效果，把它裡面寫死的金額（用「開局那個等級」的幣值寫的）
 * 換算成當下的價碼，連同摘要字串一起改 —— 玩家看到的數字永遠是他真正付的那個。
 * 同一位教授，在 L2 和在 L8 開出來的數字不一樣。
 * 支出走哪一條看 mild：true 是 smallSpendInflation（事件選項、自動結算的後續）；
 * 'wage' 是 wageInflation（掛 wage: true 的事件選項與後續，events.mjs 的 optionCurve 與 quarter-events.mjs 的 runPending 給）；
 * 不帶的是沒有選項、直接結算的那幾條（金框、傳奇、輿論、安全鏈、隱藏事件），走 giftInflation ——
 * 玩家沒有機會拒絕的錢，扣的跟同一類事件送的是同一個量級。進帳一律走 giftInflation。
 * 里程碑在 milestones.mjs 照同一條自己換算。
 * 揭露頁演過之前、fx 裡手寫的 debtDropText(…, state) 減了 1 以上：跑完把 debtQuiet 那一句接在回來的字最後
 * （withQuiet）；跑之前先清掉別處留下的那一筆，不接到不相干的頁上。
 */
export function repriceRun(state, fn, tag, mild) {
  const k = mild === 'wage' ? wageInflation(state) : mild ? smallSpendInflation(state) : giftInflation(state);
  const m0 = state.money;
  const q0 = (state.pending || []).length;
  delete state.debtQuietDue;
  const times0 = state.debtQuietN || 0;
  const out = fn();
  const moneyShift = state.money - m0;
  // 進帳打折跟漲 —— 所以你越大，同一筆禮物就越不算什麼。這是故意的。
  const kk = moneyShift < 0 ? k : giftInflation(state);
  state.money = m0 + moneyShift * kk;
  if (moneyShift < 0) stampPaid(state, q0, -moneyShift * kk);
  acct(state, tag || '事件', state.money - m0);
  return withQuiet(state, Array.isArray(out) ? out.map((text) => repriceTxt(text, kk)) : repriceTxt(out, kk), times0);
}
/**
 * wageInflation：人的價碼。它走的是跟 spendInflation 不一樣的曲線。
 *
 * 算力的成本每年翻兩三倍，因為你買的是更多晶片，而晶片可以一直加。
 * 薪水不會，因為那是人 —— 能做那件事的人不會指數成長，而且一個人一年
 * 就是一年。所以人不能掛在整條 eraInflation 曲線上 —— 那樣
 * 名冊開價最高的那一位（荒川健司）到 L9 的價碼會是一次完整訓練的好幾倍，
 * 而且從開局就是。
 *
 * 現實的錨：一次前沿訓練是幾億美元（Grok 4 約 $490M，Epoch AI，至 2025-09）——
 * 人再貴也只是訓練的零頭，而不是反過來。
 *
 * eraInflation^0.30 讓最頂那一位從 $255M（開局）走到 $4.5B（AGI 前夕）——
 * 那時候一次訓練是 $886B，所以他還是零頭，而且零得更徹底：
 * 到了那個時候只剩幾個人做得到這件事，大家一起搶，所以會漲，
 * 但不會漲成一座資料中心。
 *
 * 事件選項買的是人的時間、少數幾個人、一件固定的東西時，選項上掛 wage: true，扣款也走這一條
 * （repriceRun 的 mild 是 'wage'）：同一筆基準在 cap 50 約是零花錢那一條的十分之一、cap 80 約四十八分之一。
 * 律師費、和解金、違約金、判決賠償那一類（人與法律的錢）也掛，選項與自動結算的後續都是；
 * 名單在 test/contract/wage-legal.test.mjs。
 */
export const wageInflation = (state) => BASE * Math.pow(eraInflation(state.cap), 0.30);
/** 人的價碼（百萬美元）：base 乘 wageInflation，四捨五入到整數。同一個 base，能力越高，wage() 比 price() 便宜越多。 */
export const wage = (state, base) => round0(base * wageInflation(state));
/**
 * 付招募的錢：base 照 wage() 換算，從 state.money 扣掉。回傳扣了多少；不檢查錢夠不夠。
 * 跑模擬時（有 state.acct）另外記進 state.acct['招募']。
 */
export const payWage = (state, base) => { const cost = wage(state, base); state.money -= cost;
                                          acct(state, '招募', -cost);
                                          return cost; };
/**
 * 請 candidate 來要付多少錢（百萬美元）：他的 cost 照 wage() 換算。mul 是折扣，不給就是原價；
 * Jeff Dean 當顧問的期間（state.deanSiphon）再打七折。
 */
export const hireCost = (state, candidate, mul) =>
  wage(state, candidate.cost * (mul || 1) * (state.deanSiphon ? 0.7 : 1));
/**
 * smallSpendInflation：事件選項沒掛 wage 的那種花費 —— 罰款、禁令的損失、算力、電力、整間公司的事；
 * 自動結算的後續帳單（quarter-events.mjs 的 runPending，金框排出去的也是；掛 wage: true 的那幾則走 wageInflation）也走它。
 * 跟著漲，但漲得比物價慢：同一筆基準佔一次訓練的比例，時代越後面越小。
 * 開局（cap 5）是 1 倍、cap 50 約 42 倍、cap 96 約 1,930 倍。
 */
export const smallSpendInflation = (state) => BASE * Math.pow(eraInflation(state.cap), 0.79);
/**
 * giftInflation：一次性的餽贈、獎金、里程碑分紅；沒有選項、直接結算的那幾條扣的錢也走它
 * （repriceRun 不帶 mild 的那一條、里程碑）—— 扣的跟送的是同一個量級。
 * 它跟漲，但打了折 —— 所以你越大，同一筆禮物就越不算什麼。
 * （完全不跟漲的話，後期整批內容會失去意義：在 $886B 一次訓練的年代，
 *   一筆 $60M 的獎金等於零。）
 *
 * 指數 0.79 是「金框不要變成帳單」和「兩峰的緊繃度不掉下去」之間量出來的落點（--sim 300）：
 * 緊繃 13%/7%、L8 24%、L9 43%、UNITED 42%、RIVAL_DOOM 28%。
 * 推到 0.83 會讓終局的餽贈對物價比回到設計水位，但量下去太鬆
 * （緊繃掉到 12%、付不出訓練掉到 6%，L8 掉到 22%），所以停在 0.79。
 * --sim 300 現金流那一行的「金框」是 +$198B，金框站在餽贈那一側。
 */
export const giftInflation = (state) => BASE * Math.pow(eraInflation(state.cap) * revenueCostRatio(state.cap), 0.79);
/** 把字裡寫死的金額（例如「$12M」）乘上 k，改成 usd() 的寫法。k 是 1、或 text 不是字串時原樣回傳。 */
export const repriceTxt = (text, k) => (typeof text !== 'string' || k === 1) ? text :
  text.replace(/\$(\d+(?:\.\d+)?)M/g, (match, amount) => usd(+amount * k));

/**
 * 風險組 —— 風險、安全債、落差這三個數字，在 L2 之前不給看，也只累積一半。
 *
 * 斷崖就在 L2：事故率 L0 0%、L1 3%、L2 67%。在那之前這三個數字幾乎沒有後果，
 * 而專門用來壓它們的紅隊演練同樣是 levelOf(cap) >= 2 才解鎖 ——
 * 印出來只是讓人焦慮。跨過去的那一季由 safety.mjs 的 checkRiskReveal 一次攤開。
 */
export const RISK_LEVEL = 2;
/**
 * 揭露過了沒有：風險與落差上不上儀表板、安全債全不全額入帳，都看這一支。
 *
 * 揭露是單向的。攤開那一頁寫的是「從今天起常駐」與「從現在起全額」，而能力
 * 掉得下來（事件裡有 cap -0.6 ~ -5 的選項），只看 levelOf 的話玩家會看到兩欄
 * 自己消失、帳自己回到砍半，而那一頁已經寫過相反的話了。所以看 riskSeen。
 */
export const riskShown = (state) => state.riskSeen || levelOf(state.cap) >= RISK_LEVEL;
/* 安全債的累積係數：L2 之前只算一半。只有下面那一支在用。 */
const debtScale = (state) => (riskShown(state) ? 1 : 0.5);

/**
 * 整季的安全債結算：L2 之前，這一季的**淨增**只有一半進帳（扣除那一側不打折）。
 *
 * 收在整季的淨增上，不是收在每一個加安全債的地方：內容池裡幾百個 fx 各自寫
 * state.debt +=，逐一乘係數的話結算句寫的數字就不再是它實際改的量。
 * 每一句結算在它被印出來的那一刻都還是真的，這一支是季末另外一個系統
 * ——跟 tickEconomy 的 0.97 衰減、名冊的 debtCut 同一類——再動它一次。
 */
export function settleDebt(state, before) {
  if (state.debt > before) state.debt = before + (state.debt - before) * debtScale(state);
  return state.debt;
}

/**
 * 這一刻的風險：落差（夾在 -10 以上）×1.35 加安全債 ×0.90，夾在 0~100。只讀，不寫 state.risk、不抽亂數；
 * 紅隊演練判第 41 頁那一個發現讀它（actions.mjs），拿的是演練減了安全債、加了對齊之後的值。
 */
export function riskOf(state) {
  const gap = Math.max(-10, gapOf(state));
  return clamp(gap * 1.35 + state.debt * 0.90, 0, 100);
}

/** 風險是衍生值，不要直接寫 state.risk —— 它由落差與安全債算出來：這一支把這一刻的 riskOf 寫進 state.risk。 */
export function recomputeRisk(state) {
  state.risk = riskOf(state);
  return state.risk;
}
/** 風險（0～100）換成 [色碼, 詞]，從「穩定」到「失控邊緣」共六檔。儀表板用它印玩家、對手與曙光計畫的風險。 */
export function riskWord(risk) {
  if (risk < 15) return [C.Grn, '穩定'];
  if (risk < 32) return [C.grn, '可控'];
  if (risk < 50) return [C.Yel, '緊繃'];
  if (risk < 68) return [C.yel, '危險'];
  if (risk < 84) return [C.Red, '臨界'];
  return [C.Red + C.bold, '失控邊緣'];
}
/**
 * 曙光計畫在聯合監測裡的風險：照對手那一條（economy.mjs 的 tickRivals），它沒有安全債那一項 ——
 * 能力超出對齊的部分 ×1.25、能力 ×0.12，夾 0~100。只讀。dashboard.mjs 的 dawnCell 與 accord.mjs 的 watchDawn 讀。
 */
export function dawnRisk(dawn) {
  return clamp(Math.max(0, dawn.cap - dawn.align) * 1.25 + dawn.cap * 0.12, 0, 100);
}
/** 曙光計畫在不在聯合監測裡：簽約中，而且談判那一則國防豁免選了頂回去（state.dawnWatch）。只讀。 */
export const dawnWatched = (state) => !!state.united && !!state.dawnWatch;
/** 監管拖慢每一家，但對「能力遠超過對齊」的公司拖得更狠 */
export function regDrag(reg, cap, align, takeoff) {
  const gap = Math.max(0, cap - align);
  const drag = clamp((reg / 100) * (0.38 + gap / 120), 0, 0.70);
  return takeoff ? drag * 0.30 : drag;   // 法案還在處理上一個等級的問題
}
/**
 * 公信力：你說的話有多少份量。低於 38（或能力還沒到 L4），「推動全球共管協議」會整個從選單上消失，
 * 招募名單的 tier 3/4 也跟著關掉 —— 所以它不只是一個數字，它是兩條路的開關。
 *
 * 扣最兇的一直是事故，而遊戲的另一邊同時在獎勵玩家公開它們：incidents.mjs 的「公開完整事故報告」
 * 會 openReports++，傳奇招募、磐石集團、瑞德的德行分都讀那個計數。這裡也讀，事故分三種扣：
 *
 *   公開過的          min(事故, 公開) 件，一件扣 1.5
 *   里程碑帶來的      msIncidents 件，一件扣 3 —— 能力里程碑壞的那一版自帶的事故，那一頁沒有公開的選單，
 *                     不算公開也不算藏（milestones.mjs 的 checkMilestones 記；這一項扣的數是作者定的數）
 *   其餘（沒公開的）  事故 − 公開 − 里程碑 件（不低於 0），一件扣 4
 *
 * 事故還是事故 —— 折抵不折到零 —— 但把根因分析、日誌與評估失效的地方交出去、讓監管機關拿它來管你，
 * 不該跟把同一件事壓在某個人的硬碟裡算同一筆。掩蓋維持 6，它仍然是最重的那一項。
 * 印給玩家看的那兩行在 actions.mjs 的 credibilityLines，test/contract/credibility-text.test.mjs 檢查兩邊對得上。
 */
export function credibility(state) {
  const ms = state.msIncidents || 0;
  return clamp(state.trust * 0.6 + state.align * 0.5
    - Math.max(0, state.incidents - (state.openReports || 0) - ms) * 4
    - Math.min(state.incidents, state.openReports || 0) * 1.5
    - ms * 3
    - state.coverups * 6, 0, 100);
}
/** 現在能力最高的那一家：{ name, cap, me }，me 為真就是玩家。一樣高時算玩家；解散的對手與曙光計畫不算。 */
export function leader(state) {
  let best = { name: state.company, cap: state.cap, me: true };
  for (const rival of state.rivals)
    if (rival.alive && rival.cap > best.cap) best = { name: rival.name, cap: rival.cap, me: false };
  return best;
}
/** 現在這一季的日期，寫成「2026 年 Q1」。一局結束之後要印最後玩過的那一季，用 lastPlayedDate。 */
export const gameDate = (state) => state.year + ' 年 Q' + state.q;
/**
 * 已經推進到下一季的 state（季末先 advance 再 checkEnd），印最後玩過的那一季，格式跟 gameDate 一樣：
 * q 是 1 就是前一年 Q4；turn 是 0 還沒玩過任何一季，照 gameDate。結局頁與結束之後的時間線頁首讀它。
 */
export const lastPlayedDate = (state) => (!state.turn ? gameDate(state)
  : state.q === 1 ? (state.year - 1) + ' 年 Q4' : state.year + ' 年 Q' + (state.q - 1));

/** 名冊的加總：sum 是整隊某一欄的和，staffCap / staffAlign 是訓練與對齊研究的乘數。顧問照算，跟研究員一樣 */
export const sum = (state, k) => state.staff.reduce((total, member) => total + (member[k] || 0), 0);
/** 名冊給訓練的倍數：1 加上名冊裡每個人的 cap，名冊是空的就是 1。 */
export const staffCap = (state) => 1 + sum(state, 'cap');
/** 名冊給對齊研究的倍數：1 加上名冊裡每個人的 align，名冊是空的就是 1。 */
export const staffAlign = (state) => 1 + sum(state, 'align');
/** 名冊裡的研究員：沒有 advisor 的那幾位，照名冊順序。畫面上的研究員清單與人數讀它 */
export const researchers = (state) => state.staff.filter((member) => !member.advisor);
/** 名冊裡的顧問：帶 advisor 的真實人物，照名冊順序。名冊頁的顧問那一段讀它 */
export const advisors = (state) => state.staff.filter((member) => member.advisor);

/**
 * 離職：他們不會吵，只會走 —— 而且會走去對手那裡。
 * strainParts 是團隊道德壓力的五項：爭議決策（sins）、掩蓋（coverups）、事故餘溫（heat）、就緒度（readiness）、
 * 風險（risk）。離職頁引哪一句讀最大的那一項（roster.mjs 的 resignLine）。
 */
export function strainParts(state) {
  return {
    sins: state.sins * 1.0,
    coverups: state.coverups * 1.6,
    heat: state.heat * 0.9,
    /* 就緒度 L1 起才上畫面（readinessShown）：在那之前玩家看不到、也推不動它，這一項不算 */
    readiness: (readinessShown(state) ? 1 : 0) * (readiness(state) < 0.52 ? 2.2 : readiness(state) < 0.66 ? 1.0 : 0),
    risk: state.risk > 70 ? 1.5 : 0,
  };
}
/** 團隊道德壓力：strainParts 五項照上面的順序由左加到右（換了相加的順序，浮點的和不再逐位元相同，模擬跟著變） */
export function strainOf(state) {
  const part = strainParts(state);
  return part.sins + part.coverups + part.heat + part.readiness + part.risk;
}

/* 這兩個估算式照 train / deploy 的實際公式算；推出產品那一次另外乘 0.9～1.15 的亂數，這裡不乘，
   所以「這帶來」那一行寫的是約數 */
const trainEst = (state) => (3.1 + Math.pow(state.compute, 0.42) * 0.92) * talentMul(state) * staffCap(state) *
                        (1 - regDrag(state.reg, state.cap, state.align, state.takeoff)) *
                        gainDecay(state.cap) * GROWTH_PACE * trainBoost(state) * tempoAt(state.cap);
const deployEst = (state) => 27 * revenueInflation(state) * (0.55 + state.trust / 130) * (1 + state.stage * 0.13);
const dstr = (value, unit, good) => {
  if (value === undefined || Math.abs(value) < 0.05) return C.gray + '±0' + (unit || '') + C.reset;
  const up = value > 0;
  const tint = (good === false ? !up : up) ? C.Grn : C.Red;
  return tint + (up ? '+' : '') + round1(value) + (unit || '') + C.reset;
};

/** 玩家自己的模型現在在 L7 以上、起飛已經開始；L7 跟 takeoff.mjs 的 TAKEOFF 是同一條線 */
export const loopClosed = (state) => state.takeoff && levelOf(state.cap) >= 7;

/**
 * recap：貼在選單正上方，讓玩家每一季都直接看到
 * 「我的 AI 現在做得到什麼」以及「這一季的投資換到了什麼」。
 */
export function recapLines(state) {
  const lines = [];
  const lv = levelOf(state.cap);
  const delta = state.deltaQ;
  const toNext = Math.max(0, (lv + 1) * 10 - state.cap);
  lines.push(rule('╌'));
  const nameBit = state.modelName ? C.gold + C.bold + state.modelName + C.reset + C.gray + ' · ' + C.reset : '';
  const lvBit = C.Mag + C.bold + LEVELS[lv].n + C.reset;
  const room = screenW - 11 - displayWidth(strip(nameBit)) - displayWidth(strip(lvBit)) - 2;
  const desc = displayWidth(LEVELS[lv].d) > room
    ? LEVELS[lv].d.slice(0, Math.max(0, Math.floor(room / 2) - 1)) + '…'
    : LEVELS[lv].d;
  lines.push('  ' + C.gray + '現在的它 ' + C.reset + nameBit + lvBit + C.gray + '  ' + desc + C.reset);
  /*
   * 自己的模型在 L7 以上、起飛已經開始才印這一句；能力掉回 L6 走訓練那一支。
   * 成長率有多少已經不是你的，由同一個畫面上 dashboard.mjs 迴圈閉合那一行寫（有一部分，比例在上升）
   */
  if (loopClosed(state)) {
    lines.push('  ' + C.gray + '這帶來   ' + C.reset + C.Mag + C.bold +
               '⚡ 它正在讓自己變強。' + C.reset);
  } else {
    /* 推出產品那一段 L1 起才印，跟選單的推出產品同一個門檻；估算不含那一次的亂數，寫成約數 */
    const sell = lv >= 1 ? C.gray + '　推出產品一次約可換 ' + C.reset + C.Grn + usd(deployEst(state)) + C.reset : '';
    lines.push('  ' + C.gray + '這帶來   ' + C.reset +
               '訓練一次約 ' + C.Mag + '+' + round1(trainEst(state)) + C.reset +
               C.gray + '（' + usd(trainPrice(state)) + '）' + C.reset +
               sell +
               C.gray + '　距 L' + (lv + 1) + ' 約 ' + Math.max(1, Math.ceil(toNext / Math.max(0.5, trainEst(state)))) +
               ' 次訓練' + C.reset);
  }
  /* 「上一季」那一欄只印上一季記下的那一筆：時間線最後一筆不是上一季的（連著幾季沒事）就不印。
     時間線只記年季（timeline.mjs 的 tl），比年季 */
  const last = state.timeline.length ? state.timeline[state.timeline.length - 1] : null;
  const recent = last && last.y * 4 + last.q === state.year * 4 + state.q - 1 ? last : null;
  const st = recent ? (TL_STYLE[recent.kind] || TL_STYLE.milestone) : null;
  const dean = state.deanSiphon && state.deanQuip ? deanLine(state.deanQuip) : '';
  if (dean) lines.push(dean);
  /* 對齊還沒揭開的季度連它的差額都不印 —— 那一欄空著，這裡卻在報它動了多少 */
  const alignDelta = alignShown(state) ? C.gray + '  對齊 ' + C.reset + dstr(delta && delta.align) : '';
  lines.push('  ' + C.gray + '上一季   ' + C.reset +
             C.gray + '能力 ' + C.reset + dstr(delta && delta.cap) + alignDelta +
             C.gray + '  信任 ' + C.reset + dstr(delta && delta.trust) +
             (recent ? C.gray + '　│　' + st.c + st.m + ' ' + C.reset + C.gray +
                       (displayWidth(recent.text) > 30 ? recent.text.slice(0, 15) + '…' : recent.text) + C.reset : ''));
  return lines;
}

/**
 * 儀表板「Dean 說」的語錄：只收 Jeff Dean 在現實世界中公開說過、查得到出處的話，一句一筆 ——
 * zh 譯句、en 原文、venue 場合（畫面用的短名）、date 日期、url 連結，每一筆帶連結。
 * 畫面只印譯句與灰字出處「—— 場合，年份」（年份是 date 裡第一個四位數），原文與連結只在資料裡。
 * 每季只抽一次並存在 state.deanQuip，否則畫面重繪時會一直跳。
 */
export const DEAN_QUOTES = [
  { zh: '我們學到最重要的一課，是簡單設計的價值。',
    en: 'The most important lesson we learned is the value of simple designs.',
    venue: 'OSDI 論文',
    date: '2006-11-08 03:00 台北（原 2006-11-07 11:00 PST）',
    url: 'https://www.usenix.org/legacy/event/osdi06/tech/chang/chang.pdf' },
  { zh: '小團隊能打造出數億人使用的系統',
    en: 'Small teams can create systems used by hundreds of millions',
    venue: 'WSDM 演講',
    date: '2009-02-09（論文集刊出日）',
    url: 'https://static.googleusercontent.com/media/research.google.com/en//people/jeff/WSDM09-keynote.pdf' },
  { zh: '做實驗是否容易，極為重要',
    en: 'Ease of experimentation hugely important',
    venue: 'WSDM 演講',
    date: '2009-02-09（論文集刊出日）',
    url: 'https://static.googleusercontent.com/media/research.google.com/en//people/jeff/WSDM09-keynote.pdf' },
  { zh: '週轉更快 => 實驗更多 => 進步更多',
    en: 'faster turnaround => more exps => more improvement',
    venue: 'WSDM 演講',
    date: '2009-02-09（論文集刊出日）',
    url: 'https://static.googleusercontent.com/media/research.google.com/en//people/jeff/WSDM09-keynote.pdf' },
  { zh: '別只為了蓋基礎設施而蓋基礎設施',
    en: "Don't build infrastructure just for its own sake",
    venue: 'LADIS 演講',
    date: '2009-10-11 22:30 台北（原 2009-10-11 08:30 MDT）',
    url: 'https://www.cs.cornell.edu/projects/ladis2009/talks/dean-keynote-ladis2009.pdf' },
  { zh: '重要的是別試圖對所有人面面俱到',
    en: 'Important not to try to be all things to all people',
    venue: 'LADIS 演講',
    date: '2009-10-11 22:30 台北（原 2009-10-11 08:30 MDT）',
    url: 'https://www.cs.cornell.edu/projects/ladis2009/talks/dean-keynote-ladis2009.pdf' },
  { zh: '確保規模變動 10 倍或 20 倍時，你的設計依然可行',
    en: 'Ensure your design works if scale changes by 10X or 20X',
    venue: 'LADIS 演講',
    date: '2009-10-11 22:30 台北（原 2009-10-11 08:30 MDT）',
    url: 'https://www.cs.cornell.edu/projects/ladis2009/talks/dean-keynote-ladis2009.pdf' },
  { zh: '要擔心變異！',
    en: 'Worry about variance!',
    venue: 'LADIS 演講',
    date: '2009-10-11 22:30 台北（原 2009-10-11 08:30 MDT）',
    url: 'https://www.cs.cornell.edu/projects/ladis2009/talks/dean-keynote-ladis2009.pdf' },
  { zh: '寧可給使用者有限的功能，也不要給錯誤頁面',
    en: 'Better to give users limited functionality than an error page',
    venue: 'LADIS 演講',
    date: '2009-10-11 22:30 台北（原 2009-10-11 08:30 MDT）',
    url: 'https://www.cs.cornell.edu/projects/ladis2009/talks/dean-keynote-ladis2009.pdf' },
  { zh: '你的系統變慢或行為異常時，你查得出原因嗎？',
    en: 'If your system is slow or misbehaving, can you figure out why?',
    venue: 'LADIS 演講',
    date: '2009-10-11 22:30 台北（原 2009-10-11 08:30 MDT）',
    url: 'https://www.cs.cornell.edu/projects/ladis2009/talks/dean-keynote-ladis2009.pdf' },
  { zh: '把龐大複雜的系統拆成許多服務！',
    en: 'Break large complex systems down into many services!',
    venue: '史丹佛演講',
    date: '2010-11-11 08:15 台北（原 2010-11-10 16:15 PST）',
    url: 'https://web.stanford.edu/class/ee380/Abstracts/101110-slides.pdf' },
  { zh: '如果你不知道發生了什麼，就做不出像樣的粗估！',
    en: "If you don't know what's going on, you can't do decent back-of-the-envelope calculations!",
    venue: '史丹佛演講',
    date: '2010-11-11 08:15 台北（原 2010-11-10 16:15 PST）',
    url: 'https://web.stanford.edu/class/ee380/Abstracts/101110-slides.pdf' },
  { zh: '好玩又有趣的時代就在我們前方！',
    en: 'Fun and interesting times are ahead of us!',
    venue: '史丹佛演講',
    date: '2010-11-11 08:15 台北（原 2010-11-10 16:15 PST）',
    url: 'https://web.stanford.edu/class/ee380/Abstracts/101110-slides.pdf' },
  { zh: '「耐心門檻」：沒有人想為一個結果等超過幾天或一週',
    en: '"Patience threshold": No one wants to wait more than a few days or a week for a result',
    venue: 'NIPS 工作坊',
    date: '2014-12-12 23:30 台北（原 2014-12-12 10:30 EST）',
    url: 'https://stanford.edu/~rezab/nips2014workshop/slides/jeff.pdf' },
  { zh: '許多程式有大量可調的命令列旗標，通常沒從預設值改過',
    en: 'Many programs have huge numbers of tunable command-line flags, usually not changed from their defaults',
    venue: 'NIPS 工作坊',
    date: '2017-12-08',
    url: 'http://learningsys.org/nips17/assets/slides/dean-nips17.pdf' },
  { zh: '我只是不喜歡炒作還沒完成的東西。',
    en: "I just don't like to hype things that aren't done yet.",
    venue: '播客訪談',
    date: '2025-02-13 03:56 台北（原 2025-02-12 19:56 UTC）',
    url: 'https://www.dwarkesh.com/p/jeff-dean-and-noam-shazeer' },
  { zh: '我真的很享受一頭栽進新事物，看看我們能做到什麼。',
    en: 'I really enjoy diving into new things and seeing what we can do.',
    venue: '播客訪談',
    date: '2025-02-13 03:56 台北（原 2025-02-12 19:56 UTC）',
    url: 'https://www.dwarkesh.com/p/jeff-dean-and-noam-shazeer' },
  { zh: '這讓你們能一起做到任何一個人單獨都做不到的事。',
    en: 'It enables you to collectively do something that none of you could do individually.',
    venue: '播客訪談',
    date: '2025-02-13 03:56 台北（原 2025-02-12 19:56 UTC）',
    url: 'https://www.dwarkesh.com/p/jeff-dean-and-noam-shazeer' },
];

/* 「Dean 說」那一行的出處：場合，接日期裡第一個四位數（年份） */
const deanSource = (quote) => quote.venue + '，' + (String(quote.date).match(/\d{4}/) || [''])[0];

/*
 * 儀表板「Dean 說」那一行：譯句接灰字出處「—— 場合，年份」，不帶虛構聲明（這是他說過的話）。
 * 真人說過的話不截：當下的寬度放不下整句加出處（右邊留兩欄），
 * 這一季就不印這一行，回傳空字串 —— recap 少一行，dashboard.mjs 的 header 照少一行的優先序排。
 */
/* 譯句自己以引號開頭的那一句（例：「耐心門檻」：…）外面不再包一層引號（設計定的） */
function deanLine(quote) {
  const zh = String(quote.zh);
  const said = (zh.startsWith('「') ? zh : '「' + zh + '」') + ' —— ' + deanSource(quote);
  if (displayWidth('  Dean 說  ' + said) > screenW - 2) return '';
  return '  ' + C.gold + 'Dean 說  ' + C.reset + C.gray + said + C.reset;
}
/**
 * 他不在場的時候，別人怎麼談他。
 * 「Jeff Dean facts」是 Google 員工仿照 Chuck Norris 笑話寫的真實迷因；
 * 這裡的版本是遊戲裡的工程師在講，不是敘述者在陳述事實。
 */
export const DEAN_LORE = [
  '新人訓練的投影片多了一頁，標題是「不要跟 Dean 比誰先看完日誌」。',
  '那兩頁改法，有人從主管的牆上影印了一份，貼到茶水間。上週有人把它裱框了。',
  '實習生們在賭誰能先找到一個他沒注意到的效能問題。目前零人。',
  '內部維基開了一頁「Dean 定律」。第一條：先量，再改，不要反過來。',
  '有人說他寫的程式碼不需要註解，因為讀起來就是註解。他說那叫偷懶。',
  '週會從九十分鐘變成二十五分鐘。沒有人記得是誰改的流程。',
  '有工程師堅稱他看過 Dean 用 git blame 追到自己十九年前的 commit，然後說：那時候我是錯的。',
  '兩家對手的招募信同時出現了同一句話：我們這裡也很有挑戰性。',
];
/**
 * 這一季的「Dean 說」：從 DEAN_QUOTES 抽一筆（不看局面），回傳的是那一筆，存進 state.deanQuip。抽法照 pickFresh：
 * 亂數抽一下、位置跟 pick 一樣，念過的往後找、整池念完才重來（鍵是譯句）。不傳 state 的呼叫端照 pick 抽一筆。
 */
export function pickDeanQuip(state) {
  if (!state) return pick(DEAN_QUOTES);
  return pickFresh(state, 'deanSays', DEAN_QUOTES, { key: (quote) => quote.zh, cycle: true });
}

/**
 * 同一句用過不再抽（設計定的）：照 pick 抽一下亂數、落在同一個位置；抽到唸過的那一句就往後找第一句還沒唸過的，
 * 整池都唸過回 undefined（呼叫端不推）。state.lineSeen 記「池名:句子」（key 給句子的鍵，預設是句子本身）；
 * ok 篩掉這一季不能抽的（還是佔一個位置，亂數照樣抽）；reuse 為真時整池都唸過就回抽到的那一句（事故一定要有一則）；
 * cycle 為真時整池都唸過就清掉這一池的旗標、從抽到的那個位置重來（economy.mjs 的 rivalNews 同一個做法），
 * 所以一池念完一輪才會重印；at 給了就不抽亂數、從那個位置開始找（照季數輪的那幾句）。
 * 亂數的次數與位置跟 pick 一模一樣（at 那一種一下都不抽），十個數字不動。隨機抽字串一律走這一支：
 * 由 test/contract/news-once.test.mjs 的 O4（不准直接 pick 字串陣列）與 O5（一局裡同一句不重印）檢查。
 */
export function pickFresh(state, pool, lines, opts = {}) {
  const { key = (line) => line, ok = () => true, reuse = false, cycle = false, at } = opts;
  const seen = state.lineSeen || (state.lineSeen = Object.create(null));
  const start = at === undefined ? pick(lines.map((line, i) => i)) : at % lines.length;
  let first;
  for (let k = 0; k < lines.length; k++) {
    const line = lines[(start + k) % lines.length];
    if (!ok(line)) continue;
    if (first === undefined) first = line;
    const id = pool + ':' + key(line);
    if (!seen[id]) { seen[id] = true; return line; }
  }
  if (cycle && first !== undefined) {
    for (const line of lines) delete seen[pool + ':' + key(line)];
    seen[pool + ':' + key(first)] = true;
    return first;
  }
  return reuse ? (first === undefined ? lines[start] : first) : undefined;
}

/**
 * 刻意照季數或次數輪、一局會重印的句子（研究代理人、機櫃交付、起飛句尾、簽約後對手推進、磐石又交付、居民抗議）。
 * periodic(池) 在池子上寫 periodic: true（不列舉的屬性：Object.keys、JSON 與逐一比對照舊）並登記進 PERIODIC，
 * 回傳同一個池子；池子是字串陣列，或值是字串陣列的表（鍵是開局或對手）。
 * test/contract/news-once.test.mjs 的 O5 白名單只讀這一份，不另外列。
 */
export const PERIODIC = [];
/** 標一池週期句、登記進 PERIODIC，回傳同一個池子（模組頂層呼叫） */
export function periodic(pool) {
  Object.defineProperty(pool, 'periodic', { value: true });
  PERIODIC.push(pool);
  return pool;
}

/** 把一行結算訊息排進這一季的報告 */
export function say(state, txt, color) { state.log.push((color || '') + txt + C.reset); }

/**
 * 結算句裡安全債那一段：扣之前減扣之後，不到 1 回傳空字串（呼叫端連分隔符一起不接），1 以上取一位小數。
 * 傳了 state、而風險揭露頁還沒演過（debtShown 為假）也回空字串；那時候減了 1 以上就記一筆（state.debtQuietDue），
 * repriceRun 跑完 fx 把 debtQuiet 那一句接在回來的字最後（不經過 repriceRun 的呼叫端，下一次 repriceRun 開跑先清掉）。
 * 不傳 state 照印、不記。
 */
export function debtDropText(debtWas, debtNow, state) {
  if (state && !debtShown(state)) {
    if (debtWas - debtNow >= 1) state.debtQuietDue = true;
    return '';
  }
  return debtWas - debtNow < 1 ? '' : '安全債 -' + round1(debtWas - debtNow);
}

/**
 * 欄位的上下界只寫這一份：[下界, 上界]，沒有上界的是 Infinity；鍵是 state 上的欄名（沒有原型）。讀它的四處：
 *   events.mjs 的 FIELDS（結算句的「+0（已滿）」「−0（已是 0）」看它；沒有上界的欄，FIELDS 不寫 max）、
 *   這一檔的 clampAll（季末收邊）、economy.mjs 對手動態之後那一次監管的夾、accord.mjs 公約履約那十一處夾。
 * 公約履約不在 clampAll 裡：accord.mjs 每一次動它當場就夾。clampAll 的界等於 FIELDS 的界由 dash-bounds.test 的 B4 檢查。
 */
export const BOUNDS = Object.assign(Object.create(null), {
  talent: [0, 100], trust: [0, 100], mood: [0, 100], reg: [0, 100], board: [0, 100],
  debt: [0, Infinity], cap: [0, Infinity], align: [0, Infinity], compute: [1, Infinity],
  pact: [0, 100],
});

/** 每次改動數值之後都要收一次邊界；界讀 BOUNDS（一欄一行，那一欄讀它自己的鍵） */
export function clampAll(state) {
  state.trust = clamp(state.trust, ...BOUNDS.trust);
  state.reg = clamp(state.reg, ...BOUNDS.reg);
  /* 內容裡上百處直接寫 state.mood -= 6，沒有人收尾 —— 邊界只收在這一行 */
  state.mood = clamp(state.mood, ...BOUNDS.mood);
  state.board = clamp(state.board, ...BOUNDS.board);
  state.talent = clamp(state.talent, ...BOUNDS.talent);
  state.align = clamp(state.align, ...BOUNDS.align);
  state.cap = clamp(state.cap, ...BOUNDS.cap);
  state.debt = clamp(state.debt, ...BOUNDS.debt);
  state.compute = clamp(state.compute, ...BOUNDS.compute);
  /* 共管協議推到過的最高值：儀表板那一行讀它，推過的進度回到 0 照畫、不整行消失 */
  state.accordPeak = Math.max(state.accordPeak || 0, state.accord || 0);
}
