import { C, chance } from './core/util.mjs';
import { clampAll, repriceRun } from './derive.mjs';
import { choiceEvent, decideEvent, EC, emergencyFloor, followupKicker, weighted } from './events.mjs';
import { CHAINS, MINOR } from './events/event-pack-1.mjs';
import { CHAIN_FOLLOWUPS } from './events/followups.mjs';
import { chose } from './memory.mjs';
import { eventScreen } from './screens.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 每一季的事件 ═══════════
 * 玩家選完行動之後，loop.mjs 的 gameLoop 每一季依序呼叫這四支：
 *   minorEvent()     從 MINOR 抽一則小事件
 *   forcedChains()   從 CHAINS 直接演指定的關鍵事件，不靠機率；條件還沒成立就不演
 *   chainEvent()     從 CHAINS 抽一則連鎖事件的第一頁
 *   runPending()     演這一季到期的後續，內文在 CHAIN_FOLLOWUPS
 * 抽的時候只抽 inPool() 回傳 true 的那幾則。
 * 事件怎麼宣告、選項頁與抉擇頁怎麼演（effect、choiceEvent、decideEvent），在 events.mjs。
 */

/*
 * 事件的 after: ['id', ...] 宣告「這一頁讀得到那幾個選擇」。
 * 只要其中任何一個真的發生過，這一頁的權重就乘 5。
 *
 * 為什麼需要這個：小事件池有一百多則，一場只抽得到十五則上下（minorEvent 每季 44%，
 * 抽中之後冷卻一季），所以兩個特定事件先後都出現的機率很低。
 * 沒有這個加權，寫在 b 裡面那些「你當初怎麼選」的段落等於白寫。
 */
const afterBoost = (e, state) =>
  (e.after && e.after.some((id) => chose(state, id) >= 0)) ? 5 : 1;
const evWeight = (state) => (e) => (e.w || 1) * afterBoost(e, state);

/**
 * 小事件與連鎖起始頁進池的條件：這一場還沒演過、when 成立、能力還沒到 until。
 * until 是能力的上限，掛在小公司規模的故事上：能力 ≥ until 的那一季不進池；沒掛的沒有上限。
 * 跟 when 一樣每一季照當下的狀態判。
 */
export const inPool = (state, e) => !state.seen[e.id] && (!e.when || e.when(state)) &&
  (e.until === undefined || state.cap < e.until);

/**
 * 小事件，每季呼叫一次。不在冷卻的時候有 44% 的機率，從 MINOR 抽一則進得了池的（inPool），畫成一頁抉擇；
 * 抽到之後冷卻一季。
 */
export async function minorEvent(state) {
  if (state.minorCd > 0) { state.minorCd--; return; }
  if (!chance(0.44)) return;
  const pool = MINOR.filter((event) => inPool(state, event));
  if (!pool.length) return;
  const e = weighted(pool, evWeight(state));
  state.seen[e.id] = true;
  state.minorCd = 1;
  await choiceEvent(state, e, null, 'minor');
}

/** 有後續掛在上面的關鍵事件，不能因為機率抽不到就不演 */
export async function forcedChains(state) {
  const must = [{ id: 'paed_onc', at: 12, ok: () => state.cap >= 34 && state.stage >= 2 }];
  for (const forced of must) {
    if (state.seen[forced.id] || state.turn < forced.at || !forced.ok()) continue;
    const e = CHAINS.find((event) => event.id === forced.id);
    if (!e) continue;
    state.seen[e.id] = true;
    state.chainCd = 2;
    await choiceEvent(state, e, null, 'chain');
    return;
  }
}

/**
 * 連鎖事件的第一頁，每季呼叫一次。不在冷卻的時候有 30% 的機率，從 CHAINS 抽一則進得了池的（inPool），畫成一頁抉擇；
 * 抽到之後冷卻兩季。
 */
export async function chainEvent(state) {
  if (state.chainCd > 0) { state.chainCd--; return; }
  if (!chance(0.30)) return;
  const pool = CHAINS.filter((event) => inPool(state, event));
  if (!pool.length) return;
  const e = weighted(pool, evWeight(state));
  state.seen[e.id] = true;
  state.chainCd = 2;
  await choiceEvent(state, e, null, 'chain');
}

/** 到期的後續事件：你三年前的那個決定回來了 */
export async function runPending(state) {
  if (!state.pending.length) return;
  const due = state.pending.filter((queued) => queued.at <= state.turn);
  if (!due.length) return;
  state.pending = state.pending.filter((queued) => queued.at > state.turn);
  for (const queued of due) {
    const f = CHAIN_FOLLOWUPS[queued.id];
    if (!f) continue;
    /* 決定型（帶 decide）的先演抉擇頁：第一項就是 f.fx 那一支，無人值守按它、不抽亂數 */
    if (f.decide) { await decideEvent(state, f, queued.data, '後續'); continue; }
    if (f.opts) { await choiceEvent(state, f, queued.data, 'chain'); continue; }
    /* 帶 arrive 的（人物到來）先演抉擇頁：回 false 是婉拒，那一頁它自己演完了，這一筆就到這裡 */
    if (f.arrive && !(await f.arrive(state, queued.data))) continue;
    const title = typeof f.t === 'function' ? f.t(state, queued.data) : f.t;
    const before = state.money;
    /*
     * 扣款跟事件選項同一條曲線：帶 wage: true 的後續（買的是人的價碼）走 wageInflation（第四個參數 'wage'），
     * 其餘走 smallSpendInflation（true）；金框排出去的帳單也是
     */
    let fx = f.fx ? (repriceRun(state, () => f.fx(state, queued.data), '後續', f.wage ? 'wage' : true) || '') : '';
    fx += emergencyFloor(state, before);
    clampAll(state);
    tl(state, 'chain', title, fx, !!f.real);
    /*
     * body 原封不動傳下去 —— 它可以是 (state, data) => 陣列，渲染層自己會解開；kicker 照開局換字（followupKicker）。
     * 帶 arrive 的那一筆，抉擇頁已經演過 b，這一頁的內文是收下之後的 after
     */
    await eventScreen(state, {
      kicker: followupKicker(state, f) || '連鎖事件',
      gold: !!f.gold,
      title, body: f.arrive ? f.after : f.b,
      // 　／　是這個專案裡效果字串的分隔符，拆開來一行一句比較讀得下去
      fx: fx ? fx.split('　／　') : [],
      real: !!f.real,
      ref: f.ref,
      color: EC[f.color] || C.Yel,
    }, queued.data);
  }
}
