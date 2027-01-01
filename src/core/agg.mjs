/* ═══════════ 對手的激進度 agg 與審慎度 care 的界 ═══════════
 * 對手 agg 加減一筆的那一支 pushAgg，與它的上界 AGG_MAX、下界 AGG_FLOOR；
 * 對手 care 的上界 CARE_MAX 與只收加法的 pushCare。只讀寫傳進來的那一家，不讀 state。
 */

/**
 * pushAgg 的上界。既有的 agg *= 寫入都不夾，量到的局中最高（每季 tickRivals 之後讀）：
 * normal 種子 1~600 是 1.601（終局 1.50）；種子 1~100 的 easy 1.32、hard 1.74、brutal 2.11，
 * hard 有 11 場、brutal 有 38 場超過 1.60。
 */
export const AGG_MAX = 1.60;
/**
 * pushAgg 往下推的下限，取的是現在遊戲整場最低的那個值：共管不簽、協定、維持協定疊起來，
 * 也不會把一家壓得比它更低。agg *= 的寫入不經過 pushAgg，沒有這個下限。
 */
export const AGG_FLOOR = 0.45;
/**
 * 對手的 agg 加減一筆。推高的結果夾在 max(AGG_MAX, 現值)：已經在 AGG_MAX 之上的一家，
 * 推高一筆不會被拉回 AGG_MAX。往下推的結果夾在 min(現值, max(AGG_FLOOR, 推完))：
 * 推過 AGG_FLOOR 就停在它，已經低於它的一家不拉回。
 */
export function pushAgg(rival, delta) {
  if (delta < 0) rival.agg = Math.min(rival.agg, Math.max(AGG_FLOOR, rival.agg + delta));
  else rival.agg = Math.min(Math.max(AGG_MAX, rival.agg), rival.agg + delta);
}
/**
 * 對手審慎度 care 的上界。economy.mjs 的 rivalEcho 把 care 夾到它；業界安全協定第一次簽成乘上去的那一筆
 * 不超過它（已經高於它的不拉回）。
 */
export const CARE_MAX = 3.0;
/**
 * 對手的 care 加一筆（交易那幾筆用，只收加法：同一家重複觸發時乘法會複利）。
 * 結果夾在 max(CARE_MAX, 現值)：已經在 CARE_MAX 之上的一家，加一筆不會被拉回 CARE_MAX。
 */
export function pushCare(rival, delta) {
  rival.care = Math.min(Math.max(CARE_MAX, rival.care), rival.care + delta);
}
