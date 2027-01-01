import { AURELIAN_AFTERMATH, AURELIAN_EVENTS, AURELIAN_FOLLOWUPS, AURELIAN_WORDS } from './rival-aurelian.mjs';
import { AURELIAN_GONE3, AURELIAN_NEWS, AURELIAN_OS_REPLY, AURELIAN_VISITS } from './rival-aurelian.mjs';
import { CHANGMING_AFTERMATH, CHANGMING_EVENTS, CHANGMING_FOLLOWUPS } from './rival-changming.mjs';
import { CHANGMING_NEWS, CHANGMING_VISITS } from './rival-changming.mjs';
import { COVENANT_AFTERMATH, COVENANT_EVENTS, COVENANT_FOLLOWUPS } from './rival-covenant.mjs';
import { COVENANT_GONE3, COVENANT_NEWS, COVENANT_VISITS } from './rival-covenant.mjs';
import { HELION_AFTERMATH, HELION_EVENTS, HELION_FOLLOWUPS } from './rival-helion.mjs';
import { HELION_GONE3, HELION_NEWS, HELION_VISITS } from './rival-helion.mjs';

/* ═══════════ 四家對手的內容：組裝 ═══════════
 * 四家對手的字各放在自己的檔：rival-helion.mjs、rival-aurelian.mjs、rival-covenant.mjs、rival-changming.mjs。
 * 這一檔只組裝，把四家的檔接成讀者讀的名字：
 *   RIVAL_EVENTS / RIVAL_VISITS   升級格與拜訪格，驅動器（rivals.mjs 的 rivalEvent）直接讀
 *   RIVAL_FOLLOWUPS               升級格與拜訪格掛的後續，registry.mjs 併進 CHAIN_FOLLOWUPS
 *   RIVAL_NEWS                    對手動態，economy.mjs 的 rivalNews 抽
 *   RIVAL_GONE3                   第三級那一家解散那一季的那一句，economy.mjs 推
 *   RIVAL_OS_REPLY                完整開源那一季的回應，economy.mjs 的 osReplyNews 推
 *   RIVAL_AFTERMATH               結算頁（aftermath.mjs）的段落
 *   RIVAL_WORDS                   對手頁（rivals.mjs 的 rivalBlock）按家客製的 agg / care 句子
 * 相依只往下走：讀者 → 這一檔 → 四家的檔；rivals.mjs 另外直接從 rival-changming.mjs 拿 CM_L3_LEAD。
 * 家的檔只 import 格子自己用到的（events.mjs 的 effect、memory.mjs 的 chose／echo／markCount，
 * Heliacal 另外用 derive.mjs 的 leader）：
 * 不 import rivals.mjs、economy.mjs 或這一檔，那樣會成環；也不 import 另一家的檔，一家的字只在一家的檔。
 *
 * 分數、門檻表、鍊式、拜訪次數上限、冷卻都寫在驅動器裡；
 * 一格只宣告自己是哪一家的第幾級（升級格）或第幾次來訪（拜訪格），以及額外的閘門：
 *
 *   co      那一家的 key（newRivals() 給的：helion / changming / aurelian / covenant）
 *   lvl     升級格才有：演完升到第幾級。驅動器拿 co ＋ lvl 找格，同一組只取第一格
 *   n       拜訪格才有：那一家停在第二級時的第幾次來訪（1 或 2）。驅動器拿 co ＋ n 找格
 *   when    升級格選用，只放額外的閘門
 *   accept  第三級那一格要有：「答應」那個選項的索引。按了它才升級；按其他項不升，那一格也不再問
 *
 * 改對手數值的選項走 raw:，agg 一律經過 core/agg.mjs 的 pushAgg，care 經過只收加法的 pushCare。
 */

/** 升級格十二格：四家各三格，照 helion、aurelian、covenant、changming 接起來；test/contract/rival-pools.test.mjs 鎖著 id 的順序。 */
export const RIVAL_EVENTS = [...HELION_EVENTS, ...AURELIAN_EVENTS, ...COVENANT_EVENTS, ...CHANGMING_EVENTS];

/** 拜訪格八格：四家各兩格，家序同 RIVAL_EVENTS。 */
export const RIVAL_VISITS = [...HELION_VISITS, ...AURELIAN_VISITS, ...COVENANT_VISITS, ...CHANGMING_VISITS];

/** 升級格與拜訪格掛的後續，鍵等於 id；四家的表併成一張。 */
export const RIVAL_FOLLOWUPS = Object.assign(Object.create(null),
  HELION_FOLLOWUPS, AURELIAN_FOLLOWUPS, COVENANT_FOLLOWUPS, CHANGMING_FOLLOWUPS);

/**
 * 對手動態，鍵是家的 key，值是那一家的四層（索引是 state.rel 的 0~3）。
 * 第零層的每一句只在一家名下，也不跟任何一家第一～三層的句子重複，test/contract/rival-pools.test.mjs 鎖著；
 * 沒有一則是四家都能講的 —— 那樣等於池子其實只有一個，test/unit/news-repeat.test.mjs 鎖著這一條。
 * 鍵序是 helion、changming、aurelian、covenant：economy.mjs 的 RIVAL_NEWS_ANY 照這個順序攤平，rival-pools.test.mjs 鎖著。
 * 表用 Object.create(null)：拿 key 查表，普通物件會從 Object.prototype 查出 toString / constructor 這種函式來，
 * 而那不會當掉，只會抽到怪東西。
 */
export const RIVAL_NEWS = Object.assign(Object.create(null), {
  helion: HELION_NEWS,
  changming: CHANGMING_NEWS,
  aurelian: AURELIAN_NEWS,
  covenant: COVENANT_NEWS,
});

/** 持有第三級的那一家解散那一季推的一句，鍵是家的 key。長明不解散，沒有這一句。表用 Object.create(null)，理由同 RIVAL_NEWS。 */
export const RIVAL_GONE3 = Object.assign(Object.create(null), {
  helion: HELION_GONE3,
  aurelian: AURELIAN_GONE3,
  covenant: COVENANT_GONE3,
});

/** 選完整開源的那一季推的回應，鍵是家的 key，值是三格的陣列；目前只有 Antecessor。表用 Object.create(null)，理由同 RIVAL_NEWS。 */
export const RIVAL_OS_REPLY = Object.assign(Object.create(null), {
  aurelian: AURELIAN_OS_REPLY,
});

/**
 * 結算頁的段落，鍵是家的 key，值是那一家的 l3 四段與 l2 三段；層由 aftermath.mjs 的 ENDING_TIER 從結局查。
 * 鍵序同 RIVAL_NEWS，--audit 的結算頁掃描照這個順序走。
 */
export const RIVAL_AFTERMATH = Object.assign(Object.create(null), {
  helion: HELION_AFTERMATH,
  changming: CHANGMING_AFTERMATH,
  aurelian: AURELIAN_AFTERMATH,
  covenant: COVENANT_AFTERMATH,
});

/**
 * 對手頁按家客製的 agg / care 句子，只收有帶表的家；目前只有 Antecessor 帶。鍵是家的 key，值是 { agg: 四句, care: 四句 }，
 * 第 i 句對應通用表（rivals.mjs 的 AGG_WORDS / CARE_WORDS）的第 i 格，門檻照通用表。表用 Object.create(null)，理由同 RIVAL_NEWS。
 */
export const RIVAL_WORDS = Object.assign(Object.create(null), {
  aurelian: AURELIAN_WORDS,
});
