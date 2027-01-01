import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 結算句上的數：印夾過上下界的實際差；夾過之後差是 0、而被推的方向撞上上界或 0，印 LEDGER_ZERO 那一句（events.mjs 匯出的 top、floor）。
 *
 *   B1  帳照實際  同一季前面一則直接寫的效果把信任推到 102.7（季末才夾），這一則 effect({ trust: 9 })
 *                 當場夾回 100：結算句不准出現負的信任，印「公眾信任 ＋ LEDGER_ZERO.top」。
 *                 安全債 0 時宣告扣安全債，印「安全債 ＋ LEDGER_ZERO.floor」。手寫 fx 的 measuredLedger 同一套。
 *
 * 安全債等風險揭露頁演完才上結算句（不印字，數照算）是 debt-before-reveal.test.mjs 的 B2 檢查的。
 * 字不寫死在這裡：比的是 events.mjs 匯出的 LEDGER_ZERO。
 * 這一檔不呼叫 enableAuto()：只讀 fx 的回傳字串與 state。
 */

const { LEDGER_ZERO, effect, measuredLedger } = await import('../../src/events.mjs');

/* 結算句裡「公眾信任 -2.7」那種一段。字元類裡的 - 放第一個，不然那是一整段範圍。 */
const TRUST_DOWN = /公眾信任\s*[-−]/;

test('B1 帳照實際：前後夾進上下界再算差，差是 0 而撞上上界或下界 0 印 LEDGER_ZERO 那一句', async () => {
  assert.ok(LEDGER_ZERO.top && LEDGER_ZERO.floor, 'LEDGER_ZERO 的兩句有一句是空的');

  const over = await makeState({ trust: 102.7, riskSeen: true });
  const txt = effect({ trust: 9 })(over, {});
  assert.equal(over.trust, 100, '施加照舊當場夾到 100');
  assert.doesNotMatch(txt, TRUST_DOWN, `一件好事印成負的：${txt}`);
  assert.equal(txt, '公眾信任 ' + LEDGER_ZERO.top, '信任 102.7 再加 9、當場夾回 100：結算句該印頂到上界的那一句');

  const hand = await makeState({ trust: 102.7, riskSeen: true });
  const handWas = { ...hand };
  hand.trust += 9;
  assert.equal(measuredLedger(hand, ['trust'], handWas), '公眾信任 ' + LEDGER_ZERO.top, '手寫的那一套沒跟上');
  const down = await makeState({ trust: 102.7, riskSeen: true });
  const downWas = { ...down };
  down.trust -= 5;
  assert.equal(measuredLedger(down, ['trust'], downWas), '公眾信任 -2.3', '往下的那一邊要印季末夾過之後真的少掉的量');

  const floor = await makeState({ debt: 0, riskSeen: true });
  const line = effect({ debt: -9, board: -3 })(floor, {});
  assert.equal(floor.debt, 0, '安全債 0 再扣 9，該停在 0');
  assert.equal(line, '安全債 ' + LEDGER_ZERO.floor + '、董事會信心 -3', '安全債 0 再扣：結算句該印到底的那一句，董事會照印');
  const handFloor = await makeState({ debt: 0, riskSeen: true });
  const floorWas = { ...handFloor };
  handFloor.debt = Math.max(0, handFloor.debt - 9);
  handFloor.board -= 3;
  assert.equal(measuredLedger(handFloor, ['debt', 'board'], floorWas), '安全債 ' + LEDGER_ZERO.floor + '、董事會信心 -3',
    '手寫的帳：安全債 0 再扣，該印到底的那一句，董事會照印');

  const mid = await makeState({ trust: 60, riskSeen: true });
  assert.equal(effect({ trust: 9 })(mid, {}), '公眾信任 +9', '沒撞到界的照舊印差');
  assert.throws(() => measuredLedger(mid, ['trsut'], { trsut: 1 }), /不存在的欄位/, '欄名寫錯（trsut）該丟「不存在的欄位」');
  assert.throws(() => measuredLedger(mid, ['trust'], {}), /施加之前的值/, '沒給施加之前的值該丟「施加之前的值」');
});
