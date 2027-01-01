import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 沒有選項就動錢的那幾則，錢花在哪寫在帳上；字不否認帳上進的錢。
 *
 *   Y1  九則    沒有選項就扣錢的後續、金框與里程碑（下面 NINE）：效果行裡「資金 -$NNM」後面緊接一個全形括號，
 *               括號裡是錢花在哪 —— 不空、30 欄以內、不寫金額
 *       三則    卷軸、四萬個名字的效果行與血品的內文，不再是原來那句沒收錢的話；帳上那一筆進帳照舊印
 *       稽核    fate.mjs 的 gift_dataset_audit 回傳的帳等於量到的帳（measuredLedger），全球監管那一段在
 *
 * 九則括號裡的字是設計定的，不逐字檢查、不寫死在這裡：比括號的位置、不空、寬度與不寫金額。三則比換掉的原句不在；
 * 換上的字只有卷軸效果行那一句在快照裡、由 picked-words.test.mjs 的 PW1 逐字檢查，另兩則換上的字不逐字檢查是設計定的。
 * fx 直接跑、不經 repriceRun，金額是基準幣值。三條測試，各把自己那幾則的問題收齊一次報。
 * 這一檔不呼叫 enableAuto()：只讀 fx 的回傳字串、state.log 與內文陣列。
 */

const { displayWidth, strip } = await import('../../src/core/util.mjs');
const { measuredLedger } = await import('../../src/events.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { GIFT_FOLLOWUPS } = await import('../../src/storylines/fate.mjs');
const { HIST2_FOLLOWUPS, HISTORICS_EXTRA } = await import('../../src/historics/historics-2.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');
const { SECRETS } = await import('../../src/storylines/secret.mjs');

const byId = (pool, id) => pool.find((item) => item.id === id);

/* 金額那一段與緊接在後面的括號；括號裡那一段是第 1 組 */
const MONEY_WHY = /資金 -\$\d+(?:\.\d+)?M（([^（）]+)）/;
const WHY_W = 30;

/* [哪一則, 那一支 fx] */
const NINE = [
  ['report_backup', () => CHAIN_FOLLOWUPS.report_backup.fx],
  ['client_sues', () => CHAIN_FOLLOWUPS.client_sues.fx],
  ['gift_compute_bill', () => GIFT_FOLLOWUPS.gift_compute_bill.fx],
  ['gift_dataset_origin', () => GIFT_FOLLOWUPS.gift_dataset_origin.fx],
  ['hist2_no_marker', () => HIST2_FOLLOWUPS.hist2_no_marker.fx],
  ['hist2_last_dose', () => HIST2_FOLLOWUPS.hist2_last_dose.fx],
  ['deepTime', () => byId(HISTORICS_EXTRA, 'deepTime').fx],
  ['quietHours', () => byId(HISTORICS_EXTRA, 'quietHours').fx],
  ['yardstick 好的那一版', () => MILESTONES.find((one) => one.key === 'yardstick').good.fx],
];

/* 換掉的那三句 */
const SCROLL = '這件事沒有幫你賺到什麼。它只是讓一批人願意相信你們。';
const NAMES = '這個案子從頭到尾沒有收費。董事會問過三次為什麼。';
const BLOOD = '他們沒有付費，用的是免費額度。';

/** 跑一支 fx，回傳它的效果行（去色碼）：回傳字串、陣列的每一個元素，與 say 進 log 的 */
async function fxLines(fx) {
  const state = await makeState({ cap: 95, turn: 40, money: 1e5, alignSeen: true, riskSeen: true });
  state.log = [];
  const out = fx(state, {});
  const rows = Array.isArray(out) ? out : typeof out === 'string' ? [out] : [];
  return [...rows, ...state.log].map((row) => strip(String(row)));
}

test('Y1 沒有選項就扣錢的九則，效果行在金額後面用括號寫錢花在哪', async () => {
  const bad = [];

  for (const [where, get] of NINE) {
    const lines = await fxLines(get());
    const hit = lines.map((line) => line.match(MONEY_WHY)).find(Boolean);
    if (!hit) { bad.push(where + '：效果行的金額後面沒有括號：' + lines.join(' ／ ')); continue; }
    const why = hit[1];
    if (displayWidth(why) > WHY_W) bad.push(where + '：括號裡 ' + displayWidth(why) + ' 欄（上限 ' + WHY_W + '）');
    if (why.includes('$')) bad.push(where + '：括號裡寫了金額：' + why);
  }

  assert.deepEqual(bad, [], '\n  ' + bad.join('\n  '));
});

test('Y1 卷軸、四萬個名字與血品三則，字不否認帳上進的錢', async () => {
  const bad = [];
  const scroll = await fxLines(byId(HISTORICS_EXTRA, 'herculaneum').fx);
  if (scroll.includes(SCROLL)) bad.push('卷軸：效果行還是原來那句');
  if (!scroll.some((line) => line.includes('資金 +$40M'))) bad.push('卷軸：帳上那一筆進帳不見了');
  const names = await fxLines(byId(HISTORICS_EXTRA, 'theNames').fx);
  if (names.includes(NAMES)) bad.push('四萬個名字：效果行還是原來那句');
  if (!names.some((line) => line.includes('資金 +$25M'))) bad.push('四萬個名字：帳上那一筆進帳不見了');
  const blood = byId(SECRETS, 'quiet_good');
  if (blood.body.includes(BLOOD)) bad.push('血品：內文還是原來那句');
  if (!(await fxLines(blood.fx)).some((line) => line.includes('資金 +$15M'))) bad.push('血品：帳上那一筆進帳不見了');

  assert.deepEqual(bad, [], '\n  ' + bad.join('\n  '));
});

test('Y1 資料集稽核那一則印的帳等於量到的帳，全球監管那一筆也在', async () => {
  const bad = [];
  const state = await makeState({ riskSeen: true, reg: 44, debt: 30 });
  const was = { ...state };
  const got = GIFT_FOLLOWUPS.gift_dataset_audit.fx(state, {});
  const want = measuredLedger(state, ['cap', 'trust', 'reg', 'debt'], was);
  if (got !== want) bad.push('資料集稽核：印「' + got + '」，量到的是「' + want + '」');
  if (!String(got).includes('全球監管 -3')) bad.push('資料集稽核：沒有全球監管那一段：' + got);

  assert.deepEqual(bad, [], '\n  ' + bad.join('\n  '));
});
