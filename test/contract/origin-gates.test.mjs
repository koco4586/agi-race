import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify } from '../../tools/classify.mjs';
import { ROOT, SRC_DIR, load, report, srcFiles } from '../helpers.mjs';

/*
 * 開局的閘門：某個開局的你不會做的那一項，是灰項，不是藏起來。三件：
 *
 *   行動的 barred      以 state.origin 為鍵的表，值是 (state) => [兩行]。actionItems() 把
 *                      那一項畫成灰的、行內一句短理由、說明換成那兩行；那一項仍然在
 *                      visibleActions() 裡，開局的項數不變。
 *   事件選項的 barred  同一種表，值是 (state) => 一行（事件頁的分頁算式假設每項說明一行）。
 *                      optionItems() 把那一項畫成灰的、理由跟行動同一句、說明換成那一行，
 *                      閘掉優先於資金不足。
 *   不推通知           unlockTick 對查得到閘門的行動不寫 state.unlocked、
 *                      不推「◈ 新的選項」、不寫 state.log；別的開局照推。
 *
 * 每一件都檢查：哪個開局的哪一項是灰的、別的開局不受影響（「別的開局」從 COMPANIES 扣掉被閘的那一格算）、
 * 說明的形狀（行數、隨階段換層、不超寬）、表沒有原型（拿 state.origin 當鍵查表，toString / constructor
 * 不可以查出 Object.prototype 上的函式）。事件那一側另外檢查：每個被閘的開局，那一則至少留一項沒被閘的選項；
 * 一頁全部灰的時候，optionItems 的整批解開只解開因為錢不夠而灰的，閘掉的那一項仍然是灰的。
 *
 * 行內理由：查得到 barredWhy 的開局印那一句（台北的偷情報與出口管制、開源那一格的出口管制），查不到的印預設句
 * （國防部的公開呼籲與軍事合約第 2、3 項同一句）；G1、G6、G9、G16 檢查。預設句只有一個，是 derive.mjs 的 BARRED_WHY：
 * 行動、事件選項、開源提案三處查不到自己那一句都印它，G18 檢查。
 *
 * G16、G17 檢查台北開局的出口管制灰項：曙光揭露之後是灰項、照能力分層的說明與行內理由（沒有佔位）、
 * 不推通知、曙光第一份簡報不印那一行；車庫與國防部照舊。
 * G19 檢查三個灰項的說明照能力分層、跟通用那一條同一組切點；G20 檢查台北證明那一季的兩組字。
 * G21 檢查 --audit 掃到台北那兩個灰項的每一層：audit.mjs 的 taipeiActSweep 在 44、96 欄各把 tiers 每一層畫一次。
 *
 * G15 收全部以開局為鍵的表（拿 state.origin 查的表）：從 src/ 每一個模組的匯出往下走陣列與一般物件，兩種物件算一張——
 *   有一個鍵是開局 key、或跟開局 key 只差一個字母（打錯的那一種）的；
 *   掛在 KNOWN 那一份名字底下的（匯出名或鍵名；名字以 _ORIGIN_WORDS 結尾的也算）：鍵整個寫成讀不出的字，照樣算一張。
 * 新的一張只要匯出、或掛在匯出的東西上，不必改這一支就收得到，KNOWN 不必跟著加；KNOWN 裡的名字底下一張都走不到就紅，
 * 所以那一份不會安靜地過時。讀不出的只剩兩種：不在 KNOWN 底下、每一個鍵都寫成讀不出是開局的字的新表；掛在函式上的表
 * （函式不進去：說明梯子的 tag.ladders 照梯子取名，general、taipei 這種，不是以開局為鍵的表）。
 * 每一張的鍵都要是 COMPANY_BY_KEY 查得到的開局、表沒有原型，退休的開局 key 在 src/ 與 test/ 一處都不留 ——
 * 換格、退格之後留下殘表，或 key 打錯，這一條就紅。走漏了也紅：原始碼裡寫成 Object.assign(Object.create(null), { 開局: … })
 * 的表照它前面那個名字（匯出名或鍵名）數，每一種名字走到的不能比寫了的少；沒匯出、也沒掛在匯出的東西上的表，
 * 這一條查不到它的鍵與原型，所以要它匯出。
 */

const U = await import('../../src/core/util.mjs');
const { displayWidth, strip } = U;
await import('../../src/registry.mjs');
const { ACTIONS, ACT_TAG_ROWS, visibleActions } = await import('../../src/actions.mjs');
const { actionItems, unlockTick } = await import('../../src/loop.mjs');
const { COMPANIES, COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
const { optionItems } = await import('../../src/events.mjs');
const { ACCORD_STAGES, PACT_EVENTS, TALK_EVENTS } = await import('../../src/storylines/accord.mjs');
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { OS_BARRED, openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { BARRED_WHY } = await import('../../src/derive.mjs');
const { LEGENDS } = await import('../../src/legends/legends.mjs');
const { STAGES } = await import('../../src/core/tables.mjs');
const { ACTION_EXPORT } = await import('../../src/storylines/takeoff.mjs');
const { dawnReportPage } = await import('../../src/storylines/dawn.mjs');

const TEST_DIR = path.join(fileURLToPath(ROOT), 'test');

const ESP = ACTIONS.find((a) => a.id === 'espionage');
const APPEAL = ACTIONS.find((a) => a.id === 'appeal');
const TREATY = ACTIONS.find((a) => a.id === 'treaty');
const ORDER = MINOR.find((e) => e.id === 'defense_order');
/* COMPANIES 裡除了 except 那一格以外的開局 key */
const keysExcept = (except) => COMPANIES.map((co) => co.key).filter((key) => key !== except);
/* 國防部以外的開局 */
const OTHERS = keysExcept('defense');
/* 開局那五項，跟 action-tiers.test.mjs 的 OPENING 同一份 */
const OPENING = ['train', 'compute', 'hire', 'raise', 'espionage'];
/* 行動說明的寬度上限，跟 content.test.mjs 同一個：screenW 宣告值 74 減掉兩側 8 欄 */
const TAG_W = 66;
/* 沒有原型的表，這三個鍵查不到東西 */
const PROTO_KEYS = ['constructor', 'toString', 'hasOwnProperty'];

/* 跟 option-cost.test.mjs 的 collect() 收同一批事件池：它們都走 choiceEvent 與 optionItems */
const EVENTS = [];
const collect = (pool, key, e) => {
  if (e && Array.isArray(e.opts)) EVENTS.push({ where: `${pool} ${key}`, e });
};
MINOR.forEach((e, i) => collect('小事件', e.id || '#' + i, e));
CHAINS.forEach((e, i) => collect('連鎖', e.id || '#' + i, e));
for (const [k, f] of Object.entries(CHAIN_FOLLOWUPS)) collect('後續', k, f);
TALK_EVENTS.forEach((e, i) => collect('談判', e.id || '#' + i, e));
PACT_EVENTS.forEach((e, i) => collect('共管', e.id || '#' + i, e));
ACCORD_STAGES.forEach((e, i) => collect('共管階段', e.id || '#' + i, e));
RIVAL_EVENTS.forEach((e, i) => collect('對手', e.id || '#' + i, e));
RIVAL_VISITS.forEach((e, i) => collect('拜訪', e.id || '#' + i, e));
const OPTIONS = EVENTS.flatMap(({ where, e }) =>
  e.opts.map((o, i) => ({ where: `${where} 第 ${i + 1} 個選項「${o.label}」`, o })));

/** 一個開局的第一季，錢給到付得起每一項 —— 排除「資金不足」那一種灰。 */
function opening(key, money = 9e9) {
  const state = newGame(COMPANY_BY_KEY[key], DIFFS.normal);
  state.money = money;
  return state;
}
/** 同一個開局，世界最強的模型停在 level 那一級（公開呼籲與業界安全協定掛在 L2）。 */
function atWorld(key, level) {
  const state = opening(key);
  state.worldLevel = level;
  return state;
}
const espItem = (state) => actionItems(state).find((it) => it.value === 'espionage');
const appealItem = (state) => actionItems(state).find((it) => it.value === 'appeal');
const gateOf = () => {
  assert.ok(ESP && ESP.barred && typeof ESP.barred.taipei === 'function',
    '「取得對手的技術情報」沒有台北開局的閘門（barred.taipei）');
  return ESP.barred.taipei;
};
const appealGate = () => {
  assert.ok(APPEAL && APPEAL.barred && typeof APPEAL.barred.defense === 'function',
    '「公開呼籲全球監管」沒有國防部開局的閘門（barred.defense）');
  return APPEAL.barred.defense;
};
/** 行動那一側查不到 barredWhy 時印的預設句：國防部開局世界 L2 的公開呼籲那一項。 */
const barredReason = () => appealItem(atWorld('defense', 2)).reason;
/** 灰項那一列行內理由的上限（行動選單名字欄之後的寬度，跟 origin-hangzhou-fill.test.mjs 的 WHY_W 同一個數） */
const WHY_W = 61;

/** 閘門說明每一層的字，照它掛的那一條進度條（saysOn 留下的 axis 與 tiers）由低到高。 */
function layersOf(gate, key) {
  assert.ok(typeof gate === 'function' && typeof gate.axis === 'string' && Array.isArray(gate.tiers),
    '閘門說明要掛 axis 與 tiers（saysOn 會掛），這裡才讀得到要照哪一條進度條掃');
  return [...gate.tiers].sort((a, b) => a - b).map((v) => {
    const state = opening(key);
    state[gate.axis] = v;
    return gate(state);
  });
}
function assertNoProto(table, who) {
  for (const key of PROTO_KEYS) assert.equal(table[key], undefined, `${who} 的 barred.${key} 查得到東西`);
}
/** 跑一次 unlockTick，回傳這一次推出來的通知（去色碼）。 */
function unlockNews(state) {
  state.news = [];
  unlockTick(state);
  return state.news.map(strip);
}

describe('台北開局的偷情報是灰項', () => {
  test('G1 台北開局的偷情報是灰項，理由與說明印閘門自己的字、錢不夠時也一樣，列選單不改 state', () => {
    const gate = gateOf();
    const state = opening('taipei');
    const before = JSON.stringify(state);
    const it = espItem(state);
    assert.equal(JSON.stringify(state), before, 'actionItems() 改到了 state');
    assert.ok(it, '台北開局的選單上找不到偷情報');
    assert.equal(it.disabled, true, '台北開局的偷情報應該是灰的');
    const why = ESP.barredWhy && ESP.barredWhy.taipei;
    assert.equal(it.reason, why, '行內理由不是 barredWhy.taipei');
    assert.ok(typeof why === 'string' && why.trim() && !why.includes('\n') && !why.includes('（佔位') &&
      displayWidth(why) <= WHY_W, '行內理由：' + why);
    assert.notEqual(why, barredReason(), '行內理由還是預設句');
    assert.deepEqual(it.tag, gate(state), '說明應該是閘門那兩行');
    assert.notDeepEqual(it.tag, ESP.tag(state), '說明還是原本那條梯子');
    const broke = espItem(opening('taipei', 0));
    assert.equal(broke.reason, it.reason, '付不起的時候，閘門的理由要蓋過資金不足');
    assert.deepEqual(broke.tag, gate(state), '付不起的時候，說明也要是閘門那兩行');
  });

  test('G2 另外三個開局：偷情報可選、說明是原本那條梯子', () => {
    for (const key of keysExcept('taipei')) {
      const state = opening(key);
      const it = espItem(state);
      assert.ok(it && !it.disabled, `${key} 開局的偷情報被灰掉了`);
      assert.deepEqual(it.tag, ESP.tag(state), `${key} 開局的說明被換掉了`);
    }
  });

  test('G5 灰項不是藏：台北開局的開場仍然是那五項', () => {
    const ids = visibleActions(opening('taipei')).map((a) => a.id);
    assert.deepEqual([...ids].sort(), [...OPENING].sort(), '台北開局的開場是：' + ids.join('、'));
  });
});

describe('台北開局的出口管制是灰項', () => {
  /* 一個開局的第一季、曙光已揭露（出口管制要曙光揭露才在選單上）、公司地位 stage */
  const revealedAt = (key, stage = 0) => {
    const state = opening(key);
    state.dawn.revealed = true;
    state.stage = stage;
    return state;
  };
  const exportItem = (state) => actionItems(state).find((it) => it.value === 'export');
  const EXPORT_LINE = '新的行動：' + ACTION_EXPORT.label;

  test('G16 台北的出口管制，曙光揭露之前不在選單上', () => {
    assert.equal(exportItem(opening('taipei')), undefined, '曙光揭露之前出口管制就在選單上');
  });

  test('G16 台北的出口管制在曙光揭露之後是灰項，理由與說明印閘門自己的字', () => {
    const gate = ACTION_EXPORT.barred && ACTION_EXPORT.barred.taipei;
    const why = ACTION_EXPORT.barredWhy && ACTION_EXPORT.barredWhy.taipei;
    assert.equal(typeof gate, 'function', '出口管制沒有台北的閘門');
    for (let stage = 0; stage < STAGES.length; stage++) {
      const state = revealedAt('taipei', stage);
      const it = exportItem(state);
      assert.ok(it && it.disabled, '地位 ' + stage + '：出口管制不是灰項');
      assert.equal(it.reason, why, '地位 ' + stage + '：行內理由不是 barredWhy.taipei');
      assert.deepEqual(it.tag, gate(state), '地位 ' + stage + '：說明不是閘門那兩行');
    }
  });

  test('G16 台北出口管制的灰項說明照能力換層，切點跟通用那一條相同', () => {
    const gate = ACTION_EXPORT.barred && ACTION_EXPORT.barred.taipei;
    assert.equal(typeof gate, 'function', '出口管制沒有台北的閘門');
    assert.equal(gate.axis, 'cap', '閘門說明不是照能力換層');
    assert.deepEqual(gate.tiers, ACTION_EXPORT.tag.tiers, '閘門說明的切點跟通用那一條不同');
  });

  test('G16 台北出口管制的灰項說明，相鄰兩層不是同一組字', () => {
    const gate = ACTION_EXPORT.barred && ACTION_EXPORT.barred.taipei;
    const layers = layersOf(gate, 'taipei');
    layers.forEach((lines, i) => { if (i) assert.notDeepEqual(lines, layers[i - 1], '第 ' + (i + 1) + ' 層跟前一層是同一組字'); });
  });

  test('G16 台北出口管制的灰項說明，每一層兩行、不超寬、沒有佔位', () => {
    const gate = ACTION_EXPORT.barred && ACTION_EXPORT.barred.taipei;
    const layers = layersOf(gate, 'taipei');
    const bad = [];
    for (const [i, lines] of layers.entries()) {
      const at = '第 ' + (i + 1) + ' 層：';
      if (lines.length !== ACT_TAG_ROWS) bad.push(at + lines.length + ' 行，該是 ' + ACT_TAG_ROWS + ' 行');
      for (const line of lines) {
        if (!line.trim() || line.includes('（佔位')) bad.push(at + '空的或佔位：' + line);
        if (displayWidth(strip(line)) > TAG_W) bad.push(at + displayWidth(strip(line)) + ' 欄，上限 ' + TAG_W + '：' + line);
      }
    }
    assert.equal(bad.length, 0, report('台北出口管制灰項的說明（每一層）與行內理由', bad));
  });

  test('G16 台北出口管制的行內理由是一行字，不超寬、沒有佔位', () => {
    const why = ACTION_EXPORT.barredWhy && ACTION_EXPORT.barredWhy.taipei;
    const bad = [];
    if (typeof why !== 'string' || !why.trim() || why.includes('\n') || why.includes('（佔位') || displayWidth(why) > WHY_W) {
      bad.push('行內理由：不是一行、空的、佔位或超過 ' + WHY_W + ' 欄：' + why);
    }
    assert.equal(bad.length, 0, report('台北出口管制灰項的說明（每一層）與行內理由', bad));
  });

  test('G16 車庫與國防部的出口管制可選，說明是原本那條梯子', () => {
    for (const key of ['garage', 'defense']) {
      const state = revealedAt(key);
      const it = exportItem(state);
      assert.ok(it && !it.disabled, key + ' 的出口管制被灰掉了');
      assert.deepEqual(it.tag, ACTION_EXPORT.tag(state), key + ' 的說明被換掉了');
    }
  });

  test('G17 台北在曙光揭露那一季不推出口管制的通知，也不記成已解鎖', () => {
    const taipei = revealedAt('taipei');
    taipei.unlocked = {};
    assert.ok(!unlockNews(taipei).some((line) => line.includes(ACTION_EXPORT.label)), '台北推了出口管制的通知');
    assert.ok(!taipei.unlocked.export, '台北記了 unlocked.export');
  });

  test('G17 台北的曙光第一份簡報不印出口管制那一行', () => {
    const tpFx = dawnReportPage(revealedAt('taipei'), 1).fx;
    assert.ok(!tpFx.includes(EXPORT_LINE), '台北的曙光第一份簡報印了出口管制那一行');
  });

  test('G17 車庫與國防部在曙光揭露那一季照推出口管制的通知，記成已解鎖', () => {
    for (const key of ['garage', 'defense']) {
      const state = revealedAt(key);
      state.unlocked = {};
      assert.ok(unlockNews(state).some((line) => line.includes(ACTION_EXPORT.label)), key + ' 沒有推出口管制');
      assert.equal(state.unlocked.export, true, key + ' 沒有記 unlocked.export');
    }
  });

  test('G17 車庫與國防部的曙光第一份簡報，跟台北的只差出口管制那一行', () => {
    const tpFx = dawnReportPage(revealedAt('taipei'), 1).fx;
    for (const key of ['garage', 'defense']) {
      const fx = dawnReportPage(revealedAt(key), 1).fx;
      assert.ok(fx.includes(EXPORT_LINE), key + ' 沒有出口管制那一行');
      assert.deepEqual(fx.filter((line) => line !== EXPORT_LINE), tpFx, key + ' 其餘的效果行跟台北不一樣');
    }
  });
});

describe('閘門說明的形狀', () => {
  test('G3 至少兩層、最低層與最高層不同；每一層正好兩行、沒有空句子、不超寬', () => {
    const gate = gateOf();
    assert.ok(typeof gate.axis === 'string' && Array.isArray(gate.tiers),
      '閘門說明要掛 axis 與 tiers（saysOn 會掛），這裡才讀得到要照哪一條進度條掃');
    const tiers = [...gate.tiers].sort((a, b) => a - b);
    assert.ok(tiers.length >= 2, `閘門說明只有 ${tiers.length} 層，不會隨階段換`);
    const layers = tiers.map((v) => {
      const state = opening('taipei');
      state[gate.axis] = v;
      return gate(state);
    });
    assert.notDeepEqual(layers[0], layers[layers.length - 1], '最低層跟最高層是同一組字');
    for (const [i, lines] of layers.entries()) {
      assert.equal(lines.length, ACT_TAG_ROWS, `第 ${i + 1} 層有 ${lines.length} 行`);
      for (const line of lines) {
        assert.ok(line.trim().length > 0, `第 ${i + 1} 層有空句子`);
        const w = displayWidth(strip(line));
        assert.ok(w <= TAG_W, `第 ${i + 1} 層有一行 ${w} 欄：${line}`);
      }
    }
  });
});

describe('灰項說明照能力分層', () => {
  test('G19 台北與開源開局的灰項說明照能力換層，切點跟通用那一條相同', () => {
    const gates = [['台北偷情報', ESP.barred.taipei, ESP.tag, 'taipei'],
      ['台北出口管制', ACTION_EXPORT.barred.taipei, ACTION_EXPORT.tag, 'taipei'],
      ['開源出口管制', ACTION_EXPORT.barred.hangzhou, ACTION_EXPORT.tag, 'hangzhou']];
    for (const [where, gate, general] of gates) {
      assert.equal(typeof gate, 'function', where + '沒有閘門');
      assert.equal(gate.axis, 'cap', where + '不是照能力換層');
      assert.deepEqual(gate.tiers, general.tiers, where + '的切點跟通用那一條不同');
    }
  });

  test('G19 台北與開源開局的灰項說明，每一層兩行、不超寬、沒有佔位', () => {
    const gates = [['台北偷情報', ESP.barred.taipei, ESP.tag, 'taipei'],
      ['台北出口管制', ACTION_EXPORT.barred.taipei, ACTION_EXPORT.tag, 'taipei'],
      ['開源出口管制', ACTION_EXPORT.barred.hangzhou, ACTION_EXPORT.tag, 'hangzhou']];
    const bad = [];
    for (const [where, gate, , key] of gates) {
      const layers = layersOf(gate, key);
      layers.forEach((lines, i) => {
        const at = where + ' 第 ' + (i + 1) + ' 層：';
        if (lines.length !== ACT_TAG_ROWS) bad.push(at + lines.length + ' 行，該是 ' + ACT_TAG_ROWS + ' 行');
        for (const line of lines) {
          if (!line.trim() || line.includes('（佔位')) bad.push(at + '空的或佔位：' + line);
          if (displayWidth(strip(line)) > TAG_W) bad.push(at + displayWidth(strip(line)) + ' 欄，上限 ' + TAG_W + '：' + line);
        }
      });
    }
    assert.equal(bad.length, 0, report('三個灰項的說明照能力分層（每一個灰項、每一層）', bad));
  });

  test('G19 台北與開源開局的灰項說明，相鄰兩層不是同一組字', () => {
    const gates = [['台北偷情報', ESP.barred.taipei, ESP.tag, 'taipei'],
      ['台北出口管制', ACTION_EXPORT.barred.taipei, ACTION_EXPORT.tag, 'taipei'],
      ['開源出口管制', ACTION_EXPORT.barred.hangzhou, ACTION_EXPORT.tag, 'hangzhou']];
    const bad = [];
    for (const [where, gate, , key] of gates) {
      const layers = layersOf(gate, key);
      layers.forEach((lines, i) => {
        const at = where + ' 第 ' + (i + 1) + ' 層：';
        if (i && JSON.stringify(lines) === JSON.stringify(layers[i - 1])) bad.push(at + '跟前一層相同');
      });
    }
    assert.equal(bad.length, 0, report('三個灰項的說明照能力分層（每一個灰項、每一層）', bad));
  });

  test('G19 台北與開源開局的灰項說明不重複通用那一條，幾個灰項之間也沒有同一句', () => {
    const gates = [['台北偷情報', ESP.barred.taipei, ESP.tag, 'taipei'],
      ['台北出口管制', ACTION_EXPORT.barred.taipei, ACTION_EXPORT.tag, 'taipei'],
      ['開源出口管制', ACTION_EXPORT.barred.hangzhou, ACTION_EXPORT.tag, 'hangzhou']];
    const bad = [];
    const seen = new Map();
    for (const [where, gate, general, key] of gates) {
      const layers = layersOf(gate, key);
      const plain = layersOf(general, key);
      layers.forEach((lines, i) => {
        const at = where + ' 第 ' + (i + 1) + ' 層：';
        for (const line of lines) {
          if (plain[i].includes(line)) bad.push(at + '跟通用那一層同一句：' + line);
          if (seen.has(line) && seen.get(line) !== where) bad.push(at + '跟' + seen.get(line) + '同一句：' + line);
          seen.set(line, where);
        }
      });
    }
    assert.equal(bad.length, 0, report('三個灰項的說明照能力分層（每一個灰項、每一層）', bad));
  });

  test('G21 --audit 在寬窄兩種版面，把台北偷情報與出口管制兩個灰項的每一層說明各畫一次', async () => {
    const { taipeiActSweep } = await import('../../src/audit.mjs');
    const tp = opening('taipei');
    tp.dawn.revealed = true;
    const drawn = new Map();
    const check = (lines, where) => {
      const m = where.match(/^台北的 (espionage|export) 灰項（能力 ([0-9]+)）@([0-9]+)$/);
      if (!m) return;
      const key = m[1] + '@' + m[3];
      drawn.set(key, [...(drawn.get(key) || []), Number(m[2])]);
    };
    await taipeiActSweep(tp, () => [], check);
    const widths = [...new Set([...drawn.keys()].map((key) => key.split('@')[1]))];
    assert.equal(widths.length, 2, '灰項只在 ' + widths.join('、') + ' 欄畫過');
    for (const [id, gate] of [['espionage', ESP.barred.taipei], ['export', ACTION_EXPORT.barred.taipei]]) {
      for (const w of widths) {
        assert.deepEqual(drawn.get(id + '@' + w), gate.tiers, id + ' 在 ' + w + ' 欄畫到的能力不是 tiers 的每一層');
      }
    }
  });
});

describe('台北證明那一季的兩組字', () => {
  test('G20 台北第一期的頁面與 Halvorsen 那一頁：領先一截的局印「還高」那一組字，其餘印「追平」那一組', async () => {
    const { taipeiAskPage, taipeiGoldPage } = await import('../../src/storylines/taipei.mjs');
    const halvorsen = LEGENDS.find((one) => one.id === 'halvorsen').alt.taipei;
    const was = { title: '你們追平了美國最好的那一個', gold: '評測結果在星期五公布。你們的分數，排在美國最好的那一個旁邊。',
      first: '你們追平美國最好的那一個之後，一封信從特隆赫姆寄到台北。',
      after: '她來的第一個月，先把你們追平那一季的訓練紀錄從頭讀了一遍。', tag: '她先讀的是你們追平那一季的訓練紀錄。' };
    const tie = opening('taipei');
    tie.taipeiAhead = false;
    assert.equal(taipeiAskPage(tie, 1).title, was.title, '沒有領先一截的局，第一期抉擇頁的標題要照舊是「追平」那一句');
    assert.equal(taipeiGoldPage(tie, 1, 10).body[0], was.gold, '沒有領先一截的局，第一期金框第一句要照舊是「追平」那一句');
    assert.deepEqual([halvorsen.body[0], halvorsen.after[0], halvorsen.take.tag], [was.first, was.after, was.tag],
      'Halvorsen 台北版原本那三句要照舊是「追平」那一組');
    const ahead = opening('taipei');
    ahead.taipeiAhead = true;
    const up = halvorsen.ahead || {};
    const { aheadPage } = await import('../../src/legends/legends.mjs');
    const page = aheadPage(ahead, halvorsen);
    assert.deepEqual([page.body[0], page.after[0], page.take.tag], [up.first, up.after, up.tag], 'aheadPage 沒有換那三句');
    assert.deepEqual([page.body.slice(1), page.after.slice(1), page.take.label], [halvorsen.body.slice(1), halvorsen.after.slice(1),
      halvorsen.take.label], 'aheadPage 換到那三句以外的字');
    assert.equal(aheadPage(tie, halvorsen), halvorsen, '沒有領先一截的局 aheadPage 要回原本那一版');
    const shown = { title: taipeiAskPage(ahead, 1).title, gold: taipeiGoldPage(ahead, 1, 10).body[0],
      first: up.first, after: up.after, tag: up.tag };
    for (const [cell, limit] of [['title', 42], ['gold', 80], ['first', 80], ['after', 80], ['tag', 44]]) {
      const line = shown[cell];
      assert.ok(typeof line === 'string' && line.trim() && !line.includes('（佔位') && displayWidth(line) <= limit, cell + '：' + line);
      assert.notEqual(line, was[cell], cell + ' 還是「追平」那一句');
    }
    assert.equal(taipeiAskPage(ahead, 2).title, taipeiAskPage(tie, 2).title, '第二期的標題不讀兩組');
  });
});

describe('國防部開局的公開呼籲是灰項', () => {
  test('G6 國防部：世界 L2 之前不在選單上，之後是灰項、理由是預設句（跟軍事合約的灰項同一句）、說明是閘門那兩行', () => {
    const gate = appealGate();
    assert.equal(appealItem(atWorld('defense', 1)), undefined, '世界 L1 的時候公開呼籲就在選單上了');
    const state = atWorld('defense', 2);
    const before = JSON.stringify(state);
    const it = appealItem(state);
    assert.equal(JSON.stringify(state), before, 'actionItems() 改到了 state');
    assert.ok(it, '國防部開局在世界 L2 的選單上找不到公開呼籲');
    assert.equal(it.disabled, true, '國防部開局的公開呼籲應該是灰的');
    assert.ok(typeof it.reason === 'string' && it.reason.trim(), '灰項要有一句行內理由');
    assert.equal(it.reason, optionItems(opening('defense'), ORDER)[1].reason, '行內理由要跟軍事合約的灰項同一句（預設句）');
    assert.deepEqual(it.tag, gate(state), '說明應該是閘門那兩行');
    assert.notDeepEqual(it.tag, APPEAL.tag(state), '說明還是原本那條梯子');
  });

  test('G7 另外三個開局：世界 L2 的公開呼籲可選、說明是原本那條梯子', () => {
    for (const key of OTHERS) {
      const state = atWorld(key, 2);
      const it = appealItem(state);
      assert.ok(it && !it.disabled, `${key} 開局的公開呼籲不在選單上或被灰掉了`);
      assert.deepEqual(it.tag, APPEAL.tag(state), `${key} 開局的說明被換掉了`);
    }
  });

  test('G8 國防部公開呼籲的閘門說明至少兩層，最低層與最高層不同', () => {
    const layers = layersOf(appealGate(), 'defense');
    assert.ok(layers.length >= 2, `閘門說明只有 ${layers.length} 層，不會隨階段換`);
    assert.notDeepEqual(layers[0], layers[layers.length - 1], '最低層跟最高層是同一組字');
  });

  test('G8 國防部公開呼籲的閘門說明，每一層正好兩行、沒有空句子、不超寬', () => {
    const layers = layersOf(appealGate(), 'defense');
    for (const [i, lines] of layers.entries()) {
      assert.ok(Array.isArray(lines) && lines.length === ACT_TAG_ROWS, `第 ${i + 1} 層不是 ${ACT_TAG_ROWS} 行`);
      for (const line of lines) {
        assert.ok(line.trim().length > 0, `第 ${i + 1} 層有空句子`);
        const w = displayWidth(strip(line));
        assert.ok(w <= TAG_W, `第 ${i + 1} 層有一行 ${w} 欄：${line}`);
      }
    }
  });

  test('G8 公開呼籲的閘門表沒有原型', () => {
    assertNoProto(APPEAL.barred, '公開呼籲');
  });
});

describe('灰項的預設句', () => {
  test('G18 灰項查不到自己的理由時，行動、事件選項、開源提案三處都印同一句預設理由', () => {
    assert.ok(typeof BARRED_WHY === 'string' && BARRED_WHY.trim() && !BARRED_WHY.includes('\n'), '預設句不是一行字');
    assert.ok(displayWidth(BARRED_WHY) <= WHY_W, '預設句 ' + displayWidth(BARRED_WHY) + ' 欄');
    assert.equal(barredReason(), BARRED_WHY, '行動那一側（國防部的公開呼籲）');
    const items = optionItems(opening('defense'), ORDER);
    for (const i of [1, 2]) assert.equal(items[i].reason, BARRED_WHY, '事件選項那一側（軍事合約第 ' + (i + 1) + ' 項）');
    /* 開源提案那一頁：現在只有開源那一格有閘門、三項各有自己那一句；借車庫那一格掛一個沒有理由的閘門量預設句，量完拿掉 */
    const garage = opening('garage');
    Object.assign(garage, { cap: 50, turn: 20 });
    assert.equal(OS_BARRED.garage, undefined, '前提：車庫那一格沒有開源提案的閘門');
    OS_BARRED.garage = () => '（探針）閘門那一行';
    try {
      const grey = openSourcePage(garage, 1).items.filter((it) => it.disabled);
      assert.deepEqual(grey.map((it) => it.value), ['gated', 'paper', 'refuse'], '探針壞了：三項沒有灰');
      for (const it of grey) assert.equal(it.reason, BARRED_WHY, '開源提案那一側（' + it.value + '）');
    } finally {
      delete OS_BARRED.garage;
    }
  });
});

describe('事件選項的閘門', () => {
  test('G9 國防部：軍事合約只有第一項可選，後兩項是灰項、理由跟行動的預設句同一句、說明是閘門那一行', () => {
    assert.ok(ORDER, 'MINOR 裡找不到軍事合約（defense_order）');
    const state = opening('defense');
    const before = JSON.stringify(state);
    const items = optionItems(state, ORDER);
    assert.equal(JSON.stringify(state), before, 'optionItems() 改到了 state');
    assert.ok(!items[0].disabled, '第一項「' + ORDER.opts[0].label + '」應該按得到');
    for (const i of [1, 2]) {
      const opt = ORDER.opts[i];
      const where = `第 ${i + 1} 項「${opt.label}」`;
      assert.equal(items[i].disabled, true, where + '應該是灰的');
      assert.equal(items[i].reason, barredReason(), where + '的行內理由要跟行動那一側的預設句一樣');
      assert.ok(opt.barred && typeof opt.barred.defense === 'function', where + '沒有國防部開局的閘門');
      assert.equal(typeof items[i].tag, 'string', where + '的說明應該是一行字串');
      assert.equal(items[i].tag, opt.barred.defense(state), where + '的說明應該是閘門那一行');
      assert.notEqual(items[i].tag, opt.tag, where + '的說明還是原本那一行');
    }
  });

  test('G10 另外三個開局：軍事合約三項都可選、說明是原本那一行', () => {
    for (const key of OTHERS) {
      optionItems(opening(key), ORDER).forEach((it, i) => {
        assert.ok(!it.disabled, `${key} 開局的第 ${i + 1} 項被灰掉了`);
        assert.equal(it.tag, ORDER.opts[i].tag, `${key} 開局第 ${i + 1} 項的說明被換掉了`);
      });
    }
  });

  test('G11 閘門表沒有原型；每個開局的說明至少兩層、最低層與最高層不同、每一層一行而且不超寬', () => {
    const gated = OPTIONS.filter(({ o }) => o.barred);
    assert.ok(gated.length >= 2, `只找到 ${gated.length} 個帶 barred 的選項，下面的檢查是空的`);
    for (const { where, o } of gated) {
      assertNoProto(o.barred, where);
      for (const key of Object.keys(o.barred)) {
        const layers = layersOf(o.barred[key], key);
        assert.ok(layers.length >= 2, `${where} ${key}：閘門說明只有 ${layers.length} 層`);
        assert.notEqual(layers[0], layers[layers.length - 1], `${where} ${key}：最低層跟最高層是同一句`);
        for (const [i, line] of layers.entries()) {
          assert.ok(typeof line === 'string' && line.trim().length > 0,
            `${where} ${key}：第 ${i + 1} 層不是一行非空的字串`);
          const w = displayWidth(strip(line));
          assert.ok(w <= TAG_W, `${where} ${key}：第 ${i + 1} 層 ${w} 欄：${line}`);
        }
      }
    }
  });

  test('G14 每個被閘的開局，那一則至少留一項沒被閘的選項；一頁全部灰時整批解開不解開閘掉的那一項', () => {
    const bad = [];
    let probed = 0;
    for (const { where, e } of EVENTS) {
      const keys = new Set(e.opts.flatMap((o) => (o.barred ? Object.keys(o.barred) : [])));
      for (const key of keys) {
        const shut = (o) => !!(o.barred && o.barred[key]);
        if (!e.opts.some((o) => !shut(o))) bad.push(`${where}：${key} 開局沒有一項沒被閘`);
        /* 沒被閘的每一項都掛上付不起的 cost：整頁全部灰，走整批解開那一條 */
        const poor = { ...e, opts: e.opts.map((o) => (shut(o) ? o : { ...o, cost: 1e15 })) };
        const items = optionItems(opening(key, 0), poor);
        probed++;
        items.forEach((it, i) => {
          if (it.disabled !== shut(poor.opts[i])) {
            bad.push(`${where}：${key} 開局整批解開之後第 ${i + 1} 項 disabled 是 ${it.disabled}`);
          }
        });
      }
    }
    assert.ok(probed >= 2, `只探到 ${probed} 則被閘的事件，上面的檢查是空的`);
    assert.equal(bad.length, 0, report('閘掉之後玩家可能卡住，或整批解開連閘掉的一起解', bad));
  });
});

describe('以開局為鍵的表', () => {
  /* 兩個字差幾下：加、刪、換一個字母，或相鄰兩個對調，各算一下 */
  function typos(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  /* 這個鍵是開局 key，或跟某一個開局 key 只差一下（打錯的那一種）：有這種鍵的物件就算一張以開局為鍵的表 */
  const originish = (key) => Object.keys(COMPANY_BY_KEY).some((one) => typos(key, one) <= 1);
  /*
   * 這裡列的都是以開局為鍵的表的名字：掛在這些鍵名或匯出名底下的物件一定是一張，鍵整個寫成讀不出的字也算。
   * 新的一張不必加進來（它有開局 key 就收得到）；這裡的名字底下一張都走不到就紅，拿掉或改名的時候跟著改這一份。
   * 名字以 _ORIGIN_WORDS 結尾的（一個模組一張換地域字的表）照名字比對，不必一張一張列。
   */
  const KNOWN = ['barred', 'barredWhy', 'tagBy', 'labelBy', 'refBy', 'alt', 'SG_ROUTE', 'OS_BARRED', 'OS_BARRED_WHY', 'OS_GATED_OPEN',
    'OS_GATED_TAG', 'OS_EXTRA', 'OS_BEATS', 'COMMUNITY', 'STAGE_NAMES', 'STAGE_NAMES_UNOPENED', 'STAGE_BODY', 'STAGE_SEASON',
    'PACK3_SEASON', 'COMPUTE_BY_ORIGIN', 'BUILD_NEWS', 'ORACLE_ORIGIN_PARA'];
  const known = (name) => KNOWN.includes(name) || name.endsWith('_ORIGIN_WORDS');
  /*
   * 程式裡每一張以 state.origin 為鍵的表：從 src/ 每一個模組的匯出往下走陣列與一般物件（函式不進去、同一個物件只走一次），
   * 記下每一個物件掛在哪幾個名字底下（匯出名或鍵名，陣列不算一層）；有一個鍵是 originish、或掛在 known 的名字底下的就是一張。
   * 回傳 [在哪, 表, 名字們]：在哪是「模組 的 匯出名」接往下的鍵（陣列的元素有 id 寫「id」，被匯出的物件寫它自己的匯出名）。
   */
  async function originTables() {
    const mods = [];
    for (const file of srcFiles()) mods.push([file, await load(file)]);
    const exported = new Map();
    for (const [file, mod] of mods) {
      for (const name of Object.keys(mod)) {
        const value = mod[name];
        if (value !== null && typeof value === 'object' && !exported.has(value)) exported.set(value, file + ' 的 ' + name);
      }
    }
    const seen = new Map();
    const visit = (value, at, name) => {
      if (value === null || typeof value !== 'object') return;
      if (seen.has(value)) { seen.get(value).names.add(name); return; }
      const here = exported.get(value) || at;
      seen.set(value, { here, names: new Set([name]) });
      if (Array.isArray(value)) {
        value.forEach((one, i) => visit(one, here + (one && typeof one.id === 'string' ? '「' + one.id + '」' : '[' + i + ']'), name));
      } else for (const key of Object.keys(value)) visit(value[key], here + '.' + key, key);
    };
    for (const [file, mod] of mods) for (const name of Object.keys(mod)) visit(mod[name], file + ' 的 ' + name, name);
    return [...seen].filter(([value, { names }]) => !Array.isArray(value) && (Object.keys(value).some(originish) || [...names].some(known)))
      .map(([value, { here, names }]) => [here, value, names]);
  }
  /*
   * 原始碼裡寫成 Object.assign(Object.create(null), { 鍵: … })、第一個鍵 originish 的表：照它前面那個名字（匯出名或鍵名）分，
   * { 名字: ['src/檔:行', …] }。在 tools/classify.mjs 挖掉字串與註解的骨架上找；外面可以再包一層呼叫（periodic(…) 這種）。
   */
  function declaredTables() {
    const shape = /([A-Za-z_$][\w$]*)\s*[:=]\s*(?:[\w$.]+\(\s*)?Object\.assign\(\s*Object\.create\(\s*null\s*\)\s*,\s*\{\s*([A-Za-z_$][\w$]*)\s*:/g;
    const out = Object.create(null);
    for (const file of srcFiles()) {
      const { code } = classify(fs.readFileSync(path.join(SRC_DIR, file), 'utf8'));
      for (const m of code.matchAll(shape)) {
        if (!originish(m[2])) continue;
        (out[m[1]] || (out[m[1]] = [])).push('src/' + file + ':' + code.slice(0, m.index).split('\n').length);
      }
    }
    return out;
  }

  test('G15 從匯出走到的每一張以開局為鍵的表沒有原型、鍵都是開局；退休的開局 key 一處都不留', async () => {
    const bad = [];
    const tables = await originTables();
    for (const [where, table] of tables) {
      if (Object.getPrototypeOf(table) !== null) bad.push(where + '：有原型（拿開局查表會查到 Object.prototype 上的東西）');
      for (const key of Object.keys(table)) if (!COMPANY_BY_KEY[key]) bad.push(where + '：鍵 ' + key + ' 不是任何一個開局');
    }
    const walked = Object.create(null);
    for (const [, , names] of tables) for (const name of names) walked[name] = (walked[name] || 0) + 1;
    for (const name of KNOWN) {
      if (!walked[name]) bad.push('KNOWN 裡的「' + name + '」：一張都沒有走到（拿掉、改了名字，或沒匯出）；拿掉或改名的話，跟著改 KNOWN');
    }
    for (const [name, spots] of Object.entries(declaredTables())) {
      const got = walked[name] || 0;
      if (got < spots.length) {
        bad.push('掛在「' + name + '」底下的表：原始碼寫了 ' + spots.length + ' 張（' + spots.join('、') + '），從匯出走到 ' + got
          + ' 張：沒匯出、也沒掛在匯出的東西上的表，這一條查不到');
      }
    }
    const gone = 'exo' + 'dus';
    for (const [dir, files] of [[SRC_DIR, srcFiles()], [TEST_DIR, srcFiles(TEST_DIR)]]) {
      for (const f of files) {
        const text = fs.readFileSync(path.join(dir, f), 'utf8');
        if (text.includes(gone)) bad.push(`${path.basename(dir)}/${f}：還寫著退休的開局 key ${gone}`);
      }
    }
    assert.equal(bad.length, 0, report('以開局為鍵的表（從 src/ 的匯出走到 ' + tables.length + ' 張）與退休的開局 key', bad));
  });
});

describe('被閘掉的行動不推通知', () => {
  test('G12 國防部開局被閘掉的公開呼籲不推解鎖通知、也不記進 state，業界安全協定照推', () => {
    const state = atWorld('defense', 2);
    state.log = [];
    const news = unlockNews(state);
    assert.ok(!news.some((line) => line.includes(APPEAL.label)),
      `國防部開局推了「${APPEAL.label}」的通知：` + news.join(' / '));
    assert.ok(news.some((line) => line.includes(TREATY.label)),
      `「${TREATY.label}」的通知沒有推 —— 上一條是空的`);
    assert.deepEqual(state.log, [], 'unlockTick 寫進了 state.log');
    assert.ok(!(state.unlocked && state.unlocked.appeal), 'state.unlocked 記了公開呼籲');
  });

  test('G13 另外三個開局、同一個狀態：公開呼籲與業界安全協定都推了', () => {
    for (const key of OTHERS) {
      const news = unlockNews(atWorld(key, 2));
      for (const label of [APPEAL.label, TREATY.label]) {
        assert.ok(news.some((line) => line.includes(label)), `${key} 開局沒有推「${label}」的通知`);
      }
    }
  });
});
