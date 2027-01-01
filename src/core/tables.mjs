import { C } from './util.mjs';

/* ═══════════ 查表 ═══════════
 * 這個檔只 import util.mjs。不呼叫規則層。
 * 裡面只放查表：常數、對照表、以及「拿一個數字（或一個開局的 key）去查一張表」的純函式。
 * 讀 state 的只有 stageOpened 一支（只看 state.osPicks 的長度），因為地位名字的每一個讀者都要它，
 * 其中儀表板是底層；其餘要讀 state 的東西不屬於這裡。
 *
 * 表要放在這裡，是因為 dashboard.mjs 被一大批模組 import，它是底層：
 * 它要的 AGI / stageName / moodWord / accordPhase 跟 derive.mjs 要的 TL_STYLE
 * 全都只是一張表，留在規則層的話底層就得反過來 import 上層 ——
 * 那幾條邊正是循環群組的骨架。
 *
 * 頂層會被查的東西一律寫成函式宣告，不寫 const 箭頭函式 ——
 * 循環 import 的模組在求值前 const 還在 TDZ，函式宣告在實例化階段就綁好了。
 */

/** 能力的終點。跨過這個數字就結束了，剩下的只是用什麼姿勢跨過去。 */
export const AGI = 100;

/** 時間線每一種記事的圖示、顏色與分類名。查不到的 kind 會退回 milestone。 */
export const TL_STYLE = {
  level:     { m: '⬆', c: C.Mag, n: '能力等級' },
  milestone: { m: '◆', c: C.Grn, n: '技術里程碑' },
  dark:      { m: '◆', c: C.Red, n: '技術里程碑' },
  incident:  { m: '✖', c: C.Red, n: '事故' },
  stage:     { m: '▲', c: C.Blu, n: '公司地位' },
  staff:     { m: '✚', c: C.Cyn, n: '人才' },
  leave:     { m: '↘', c: C.gray, n: '人才流失' },
  policy:    { m: '⚖', c: C.Cyn, n: '治理' },
  accord:    { m: '☰', c: C.Grn, n: '外交' },
  takeoff:   { m: '⚡', c: C.Mag, n: '起飛' },
  dawn:      { m: '⬢', c: C.Red, n: '國家計畫' },
  public:    { m: '☷', c: C.Yel, n: '公眾輿論' },
  legend:    { m: '★', c: C.gold, n: '傳奇' },
  rainbow:   { m: '✦', c: C.Mag, n: '★ 傳奇 ★' },
  historic:  { m: '★', c: C.gold, n: '歷史級事件' },
  crimson:   { m: '⬢', c: C.red, n: '歷史級事件' },
  safety:    { m: '◈', c: C.Cyn, n: '安全研究' },
  grace:     { m: '♡', c: C.Grn, n: '回報' },
  minor:     { m: '·', c: C.gray, n: '小事件' },
  chain:     { m: '↻', c: C.Yel, n: '連鎖事件' },
};

/**
 * 真實人物的虛構聲明，全遊戲只有這一句：整頁的畫面印成一行白字（screens.mjs 的 fictionRow）；
 * 時間線的一頁與季報的業界動態，裡面有帶 real 的條目就在頂上印成一行灰字（timeline.mjs、screens.mjs 的 reportScreen）。
 */
export const FICTION_LINE = '本遊戲中現實人物的對白與情節均屬虛構';

/**
 * 民意分數 → [顏色, 兩個字的形容詞]。六段，18 / 36 / 52 / 68 / 84 是邊界。
 * 回傳的是一組 [色碼, 詞]，呼叫端自己決定要不要上色。
 */
export function moodWord(mood) {
  if (mood < 18) return [C.Red + C.bold, '恐慌'];
  if (mood < 36) return [C.Red, '敵意'];
  if (mood < 52) return [C.Yel, '焦慮'];
  if (mood < 68) return [C.yel, '分歧'];
  if (mood < 84) return [C.grn, '期待'];
  return [C.Grn + C.bold, '狂熱'];
}

/**
 * 門檻跟 statureOf 的係數是同一次校準出來的，改一邊就要改另一邊：
 * 只調係數會讓七階整條位移，只調門檻會讓中段擠在一起。
 *
 * 校準量的是抵達季（固定種子 300 場，每季結束時的 state.stage），不是分數：
 *
 *        S1  S2  S3  S4  S5  S6      到過那一階的局裡，那一階真的辦過那一場的比例
 *         8  12  14  16  23  31      99.7 / 87 / 96 / 100 / 100 / 100 %
 *
 * 前三階刻意推得晚 —— 一家還沒做出東西的公司不該因為帳上有錢就變成
 * 「矽谷最熱的公司」。右邊那一欄要檢查：一階被跨過去，那一頁畫面就沒出現過。
 *
 * 門檻只在這一張。n 是共用那一組名字；按開局換的名字在下面的 STAGE_NAMES，讀名字一律走 stageName。
 */
export const STAGES = [
  { n: '沒有人在乎的小公司', at: 0 },
  { n: '科技媒體開始寫你們', at: 16 },
  { n: '矽谷最熱的公司',     at: 27 },
  { n: '矽谷的中心',         at: 37 },
  { n: '國家級戰略資產',     at: 48 },
  { n: '世界經濟的樞紐',     at: 66 },
  { n: '人類文明的中心',     at: 84 },
];

/**
 * 開局變體表（*_ORIGIN_WORDS、PACK3_SEASON、STAGE_BODY、STAGE_NAMES）裡台北那一格寫 SAME：讀通用版是有意的，不是漏了
 * （車庫與國防部讀通用版是規則：通用版就是照美國寫的）。值是 null，查表的那幾支「查不到讀原字」照舊接原字；
 * 每一張表 hangzhou 有的鍵 taipei 也要有，或寫 SAME（origin-words.test.mjs 的 H15 檢查）
 */
export const SAME = null;

/**
 * 公司地位七階按開局換的名字，鍵是開局的 key（state.origin），沒有原型；值是七個名字，順序對 STAGES 的七階。
 * 開源那一格看的是「誰在用你」：最後一階不是中心，是大家共有。台北那一組不用「矽谷」，最後一階回到這座島。
 * 查不到的開局讀 STAGES 的 n。
 */
export const STAGE_NAMES = Object.assign(Object.create(null), {
  hangzhou: ['沒人看好的團隊', '值得一試的選項', '開源社群的寵兒', '業界的預設選項',
    '家喻戶曉的名字', '世界各地的日常', '人類的公共財'],
  taipei: ['沒人在乎的新創', '有人留意的團隊', '學生的第一志願', '島上的黑馬',
    '國家隊的一員', '整座島的託付', '與島同在的名字'],
});

/**
 * 還沒答過開源提案時，某幾階換一個名字。鍵是開局的 key（沒有原型），值是 { 階: 名字 }。
 * 開源那一格的第 2 階：答過一次開源提案之後才是 STAGE_NAMES 那一個（「開源社群的寵兒」）。
 */
export const STAGE_NAMES_UNOPENED = Object.assign(Object.create(null), {
  hangzhou: { 2: '社群裡的熟面孔' },
});

/** 這一局答過開源提案沒有：state.osPicks 有一筆以上。不看 osCount —— 它在開源提案那一頁畫之前就加一了。 */
export function stageOpened(state) {
  return !!(state.osPicks && state.osPicks.length);
}

/**
 * 開局 key 的第 i 階叫什麼。opened 是 false（還沒答過開源提案）而且 STAGE_NAMES_UNOPENED 查得到那一階，回那一個；
 * 其餘 STAGE_NAMES 查得到讀那一組，查不到（含 key 是 null、undefined）讀 STAGES[i].n。
 * 讀者照 stageOpened(state) 傳第三個參數；不傳等於答過。
 */
export function stageName(key, i, opened = true) {
  const unopened = opened ? null : STAGE_NAMES_UNOPENED[key];
  if (unopened && unopened[i]) return unopened[i];
  const names = STAGE_NAMES[key];
  return names ? names[i] : STAGES[i].n;
}

/**
 * 共管協議的四個階段（外加「已簽署」）。at 是進度門檻，win / fail 是
 * 那一階談成與談砸的敘述池 —— 同一個進度區間裡的每一次推進共用同一池。
 * 表是由高到低排的，accordPhase() 取第一個 accord >= at 的，所以順序有意義。
 */
export const ACCORD_PHASES = [
  { at: 100, n: '已簽署',
    win: ['競賽結束了，計畫開始了。'],
    fail: ['—'] },
  { at: 75, n: '批准程序',
    win: [
      '他們的國會以四十三票對十一票通過了授權案。你們這邊還在吵。',
      '兩邊同時公布了締約方名單。上面有你不敢相信會同意的名字。',
      '最後一個技術附件通過了：緊急暫停的觸發門檻，用的是雙方共同的量表。',
      '爭端解決機制寫進去了 —— 而且不是「協商解決」這種空話，是有時限的。',
      '生效條款定案：需要八個締約方，且必須包含所有已申報的前沿算力持有者。',
    ],
    fail: [
      '他們的議會把批准案排到了明年。沒有人說不會過，也沒有人說會。',
      '一位資深參議員說：我不投票給一份我讀不懂的技術附件。他是對的。',
      '一個締約方的批准案送進了憲法法院，開庭的日子還沒排出來。',
      '《全面禁止核試驗條約》的幽靈在每一場聽證會上：簽了，然後沒批准。',
    ] },
  { at: 50, n: '查核附件',
    win: [
      '他們同意接受聯合觀察員進入一座（只有一座）訓練設施。',
      '雙方接受了同一套算力申報格式。這比聽起來難得多。',
      '無預警視察寫進了草案，但每年只有兩次，而且要提前二十四小時。',
      '兩邊的評估團隊交叉驗證了同一個模型，結論只差 1.8 個百分點。',
      '他們主動提出在自己的機房裝設遠端監測封條 —— 條件是你們也裝。',
    ],
    fail: [
      '他們要求先看你們的模型權重。你的董事會拒絕了。',
      '一份草案在最後一刻被擋下，因為「主權不容稽核」。',
      '「挑戰性視察」四個字卡了兩輪。化武公約裡也有這四個字，啟動次數是零。',
      '算力申報的門檻談不攏：他們要 10^26，你們要 10^25，差了十倍。',
    ] },
  { at: 25, n: '框架草案',
    win: [
      '雙方的技術團隊坐在同一張桌子上，逐項核對評估方法。',
      '兩邊都承認了同一件事：誰先失控，誰都活不了。',
      '協議草案第 3 條：能力申報、評估互認、以及一個共同的緊急暫停機制。',
      '「負責任、誠實、有用」這三個詞，雙方的文本寫成了同一個意思。',
      '他們接受了「前沿系統」的定義。一年前他們說這個詞本身就是干涉內政。',
    ],
    fail: [
      '兩邊的法律定義對不上：你說的「誠實」，在他們的文件裡是另一個詞。',
      '草案的第一段就卡住了：他們不接受把自己的計畫寫進「同一份文件」。',
      '有人問：如果對方作弊怎麼辦？沒有人有答案，會議就散了。',
    ] },
  { at: 0, n: '後渠道接觸',
    win: [
      '他們的首席科學家私下說了一句：我們也不想死。',
      '會面安排在第三國，沒有議程、沒有紀錄、沒有任何一方承認它發生過。',
      '兩個從來沒見過面的人，在同一個問題上算出了同一個數字。',
      '他們帶來的不是外交官，是工程師。這是一個訊號，而且是好的那種。',
      '有人在那張桌子上用了「我們」這個字，而且指的是全部的人。',
    ],
    fail: [
      '對方的代表沒有出現。沒有解釋，也沒有道歉。',
      '你們的國安單位在會前一天發了一份備忘錄，內容是不要去。',
      '他們聽完之後說：等你們先停下來，我們再談停下來的事。',
      '一場非正式晚餐開到一半就結束了，因為有人提到了不該提的地方。',
    ] },
];

/** 進度 → 那個進度落在哪一階。表是降冪的，取第一個符合的。 */
export function accordPhase(accord) {
  return ACCORD_PHASES.find((phase) => accord >= phase.at) || ACCORD_PHASES[ACCORD_PHASES.length - 1];
}

/**
 * 那份 40PB 資料集的來源稽核（storylines/fate.mjs 的 gift_dataset 選稽核那一支）寫到的三件事，各一句：
 *   pages    報告幾頁、結論幾頁        verdict  結論（哪幾成能用、哪些子集不能碰）
 *   origin   公司最早那批語料的來歷（每一局都成立）
 * 稽核結果頁（fate.mjs）、集體訴訟那一則（events/event-pack-1.mjs）、布魯塞爾與創作者訴訟那兩則
 * （events/event-pack-2.mjs）讀同一份：每一句自己一個內文元素，pages 可以接在前一句同一個元素後面。
 * test/contract/same-page.test.mjs 的 S4 檢查。
 */
export const AUDIT_40PB = Object.freeze({
  pages: '報告有四十頁，結論只有一頁。',
  verdict: '六成來源合法、可以用；其餘四成落在十一個子集裡，授權範圍不明，不能碰。',
  origin: '最早那批語料是創業頭一年買進的，購買紀錄還在，授權範圍當時沒有寫清楚。',
});
